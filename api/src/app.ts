import { randomUUID } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import { assinarWebhook } from "./cripto.ts";
import { linhaDoTempo } from "./eventos.ts";
import { entrarModoTeste, pedirCodigo, verificarCodigo } from "./login.ts";
import {
  type Ctx,
  ErroNegocio,
  consultarCobranca,
  criarCobranca,
  receberWebhookPix,
  usuarioDaSessao,
} from "./pagamentos.ts";
import { cadastrarPasskey, entrarComPasskey, opcoesCadastroPasskey, opcoesLoginPasskey } from "./passkeys.ts";
import { confirmarResgate, consultarResgate, minhaCarteira, previaResgate } from "./resgates.ts";
import { LIMITES, Limitador, limitar } from "./limites.ts";
import { criarGuardaGas, saude } from "./saude.ts";
import { extratoCustodia } from "./verificador.ts";
import { transparencia } from "./transparencia.ts";

type ReqAuth = Request & { usuario?: { id: string; email: string; carteira: string } };

export function criarApp(ctx: Ctx, urlInterna: () => string, limitador = new Limitador()) {
  const app = express();
  app.disable("x-powered-by");
  // atrás do proxy do Render/Vercel, o IP real do cliente vem no X-Forwarded-For
  app.set("trust proxy", ctx.config.trustProxy);
  const lim = (nome: keyof typeof LIMITES) => limitar(limitador, ctx.config, nome, LIMITES[nome]);
  const temGas = criarGuardaGas(ctx);

  // CORS_ORIGIN aceita várias origens separadas por vírgula (ex.: site local + site publicado).
  // O navegador só aceita UMA origem na resposta, então devolvemos a que pediu, se estiver na lista.
  const origens = ctx.config.corsOrigem.split(",").map((s) => s.trim()).filter(Boolean);
  app.use((req, res, next) => {
    const pedida = req.header("origin");
    const permitida = origens.includes("*") ? "*" : pedida && origens.includes(pedida) ? pedida : origens[0];
    if (permitida) res.setHeader("Access-Control-Allow-Origin", permitida);
    if (origens.length > 1) res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    // o navegador guarda a liberação por 10 min e não repete o OPTIONS antes de cada POST
    res.setHeader("Access-Control-Max-Age", "600");
    if (req.method === "OPTIONS") return void res.sendStatus(204);
    next();
  });

  // O webhook precisa do corpo BRUTO para conferir a assinatura byte a byte.
  app.post("/webhooks/pix", express.raw({ type: "*/*", limit: "16kb" }), async (req, res) => {
    const corpo = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
    const r = await receberWebhookPix(ctx, corpo, {
      timestamp: req.header("x-pix-timestamp"),
      assinatura: req.header("x-pix-assinatura"),
    });
    res.status(r.http).json(r.corpo);
  });

  app.use(express.json({ limit: "16kb" }));
  // limite geral por IP (o webhook do banco, acima, fica de fora)
  app.use(lim("geral"));

  // pública: só totais (sem e-mail nem carteira). O site confronta com o total lido direto da rede.
  app.get("/transparencia", async (_req, res) => {
    res.json(await transparencia(ctx));
  });

  // aquecimento: o site chama ao abrir, enquanto a pessoa lê a tela inicial.
  // Acorda o servidor e o banco (que dormem no plano gratuito) antes do login.
  app.get("/ping", async (_req, res) => {
    await ctx.db.query("SELECT 1");
    res.json({ ok: true });
  });

  app.get("/saude", async (_req, res) => {
    const s = await saude(ctx);
    res.status(s.ok ? 200 : 503).json(s);
  });

  // ---------------- Login ----------------
  // passo 1: e-mail → código de 6 dígitos (na demo, o código volta na resposta)
  app.post("/login", lim("pedirCodigo"), async (req, res) => {
    res.json(await pedirCodigo(ctx, req.body?.email));
  });

  // passo 2: código → token de sessão. Primeira vez cria a carteira em segundo plano.
  app.post("/login/verificar", lim("verificarLogin"), async (req, res) => {
    res.json(await verificarCodigo(ctx, req.body?.desafio_id, req.body?.codigo));
  });

  // modo de testes sem conta: entra direto com histórico pronto de cotas investidas
  app.post("/login/demo", lim("verificarLogin"), async (_req, res) => {
    res.json(await entrarModoTeste(ctx));
  });

  // login com passkey (Face ID/digital), sem e-mail
  app.post("/login/passkey/opcoes", lim("verificarLogin"), async (_req, res) => {
    res.json(await opcoesLoginPasskey(ctx));
  });

  app.post("/login/passkey/verificar", lim("verificarLogin"), async (req, res) => {
    res.json(await entrarComPasskey(ctx, req.body?.desafio_id, req.body?.resposta));
  });

  const autenticado = async (req: ReqAuth, res: Response, next: NextFunction) => {
    const token = req.header("authorization")?.replace(/^Bearer\s+/i, "");
    const u = await usuarioDaSessao(ctx, token);
    if (!u) return void res.status(401).json({ erro: "NAO_AUTENTICADO", mensagem: "Entre novamente para continuar." });
    req.usuario = u;
    next();
  };

  app.get("/eu", autenticado, async (req: ReqAuth, res) => {
    res.json({ email: req.usuario!.email });
  });

  app.post("/cobrancas", autenticado, lim("criarCobranca"), temGas, async (req: ReqAuth, res) => {
    res.status(201).json(await criarCobranca(ctx, req.usuario!.id, req.body?.valor_centavos));
  });

  app.get("/cobrancas/:txid", autenticado, async (req: ReqAuth, res) => {
    res.json(await consultarCobranca(ctx, String(req.params.txid), req.usuario!.id));
  });

  // tudo o que aconteceu com esse Pix, em ordem + resumo (avisos recebidos x emissões)
  app.get("/cobrancas/:txid/linha-do-tempo", autenticado, async (req: ReqAuth, res) => {
    const c = await consultarCobranca(ctx, String(req.params.txid), req.usuario!.id); // garante que é dono
    res.json({ txid: c.txid, estado: c.estado, ...(await linhaDoTempo(ctx.db, c.txid)) });
  });

  // ---------------- Passkey (cadastro, já logado) ----------------
  app.post("/passkeys/opcoes", autenticado, async (req: ReqAuth, res) => {
    res.json(await opcoesCadastroPasskey(ctx, req.usuario!));
  });

  app.post("/passkeys", autenticado, async (req: ReqAuth, res) => {
    res.status(201).json(await cadastrarPasskey(ctx, req.usuario!, req.body?.desafio_id, req.body?.resposta));
  });

  // ---------------- Carteira e resgate ----------------
  app.get("/carteira", autenticado, async (req: ReqAuth, res) => {
    res.json(await minhaCarteira(ctx, req.usuario!));
  });

  // passo 1: devolve a mensagem em português para a pessoa ler
  app.post("/resgates", autenticado, lim("resgate"), temGas, async (req: ReqAuth, res) => {
    res.status(201).json(await previaResgate(ctx, req.usuario!, req.body?.cotas));
  });

  // passo 2: a pessoa confirmou; a carteira dela assina e o resgate é enviado
  app.post("/resgates/:id/confirmar", autenticado, lim("resgate"), temGas, async (req: ReqAuth, res) => {
    res.json(await confirmarResgate(ctx, req.usuario!, String(req.params.id)));
  });

  app.get("/resgates/:id", autenticado, async (req: ReqAuth, res) => {
    res.json(await consultarResgate(ctx, req.usuario!, String(req.params.id)));
  });

  app.get("/resgates/:id/linha-do-tempo", autenticado, async (req: ReqAuth, res) => {
    const r = await consultarResgate(ctx, req.usuario!, String(req.params.id)); // garante que é dono
    res.json({ id: r.id, estado: r.estado, ...(await linhaDoTempo(ctx.db, r.id)) });
  });

  // ---------------- Simulador Pix (DEMO) ----------------
  // Faz o papel do banco: assina o aviso com o segredo e manda para /webhooks/pix por HTTP de verdade.
  if (ctx.config.demoSimulador) {
    // extrato da conta de custódia simulada + ordens de pagamento do verificador (auditoria da demo)
    app.get("/demo/custodia", autenticado, async (_req: ReqAuth, res) => {
      res.json(await extratoCustodia(ctx));
    });

    app.post("/demo/pix/:txid/pagar", autenticado, lim("simuladorPix"), async (req: ReqAuth, res) => {
      const c = await consultarCobranca(ctx, String(req.params.txid), req.usuario!.id);
      const cenario = String(req.body?.cenario ?? "normal");
      const evento = {
        id: `evt_${randomUUID()}`,
        txid: c.txid,
        valor_centavos: cenario === "valor_errado" ? c.valor_centavos - 100 : c.valor_centavos,
        pago_em: new Date(cenario === "vencida" ? new Date(c.vence_em).getTime() + 1000 : Date.now()).toISOString(),
      };
      const enviar = async (ev: object, o: { segredo?: string; tsDeslocS?: number } = {}) => {
        const corpo = JSON.stringify(ev);
        const ts = String(Math.floor(Date.now() / 1000) + (o.tsDeslocS ?? 0));
        const r = await fetch(urlInterna() + "/webhooks/pix", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Pix-Timestamp": ts,
            "X-Pix-Assinatura": assinarWebhook(o.segredo ?? ctx.config.webhookSecret, ts, corpo),
          },
          body: corpo,
        });
        return { http: r.status, ...(await r.json()) };
      };

      let respostas;
      switch (cenario) {
        case "normal":
        case "valor_errado":
        case "vencida":
          respostas = [await enviar(evento)];
          break;
        case "duplicado": // o mesmo aviso duas vezes
          respostas = [await enviar(evento), await enviar(evento)];
          break;
        case "rajada": // 10 avisos diferentes, ao mesmo tempo, do mesmo Pix
          respostas = await Promise.all(
            Array.from({ length: 10 }, () => enviar({ ...evento, id: `evt_${randomUUID()}` })),
          );
          break;
        case "assinatura_falsa":
          respostas = [await enviar(evento, { segredo: "segredo-do-golpista-segredo-do-golpista" })];
          break;
        case "replay": // aviso autêntico, mas "velho" (10 minutos atrás)
          respostas = [await enviar(evento, { tsDeslocS: -600 })];
          break;
        default:
          throw new ErroNegocio(400, "CENARIO_INVALIDO", "Cenário desconhecido.");
      }
      res.json({ cenario, respostas });
    });
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ErroNegocio) return void res.status(err.http).json({ erro: err.codigo, mensagem: err.message });
    if (err?.type === "entity.parse.failed") return void res.status(400).json({ erro: "JSON_INVALIDO" });
    console.error(err);
    res.status(500).json({ erro: "ERRO_INTERNO", mensagem: "Algo deu errado do nosso lado. Tente de novo." });
  });

  return app;
}
