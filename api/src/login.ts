import { createHmac, randomInt, randomUUID } from "node:crypto";
import { TRAVA_CARTEIRA, paymentIdDe } from "./chain.ts";
import { registrar } from "./eventos.ts";
import { type Ctx, ErroNegocio, entrarComEmail, valorCotaVigente } from "./pagamentos.ts";

const VALIDADE_CODIGO_S = 300;
const MAX_TENTATIVAS = 5;
/** No máximo N códigos por e-mail a cada 15 minutos (freia força bruta e spam). */
const MAX_CODIGOS_POR_JANELA = 5;

const agora = (ctx: Ctx) => (ctx.agora ? ctx.agora() : Date.now());

export function normalizarEmail(bruto: unknown) {
  const email = String(bruto ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new ErroNegocio(400, "EMAIL_INVALIDO", "Digite um e-mail válido.");
  }
  return email;
}

/** HMAC com a chave do servidor: mesmo vendo o banco, ninguém testa os 1 milhão de códigos offline. */
const hashCodigo = (ctx: Ctx, desafioId: string, codigo: string) =>
  createHmac("sha256", Buffer.from(ctx.config.walletKeyHex, "hex")).update(`login:${desafioId}:${codigo}`).digest("hex");

/**
 * Passo 1: a pessoa digita o e-mail e recebe um código de 6 dígitos.
 * Não existe envio de e-mail de verdade nesta demo: com LOGIN_CODIGO_NA_TELA o código volta na resposta.
 * A resposta é a mesma exista ou não a conta (não revela quem é cliente).
 */
export async function pedirCodigo(ctx: Ctx, emailBruto: unknown) {
  const email = normalizarEmail(emailBruto);
  const recentes = (
    await ctx.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM desafios_login WHERE email = $1 AND criado_em > $2",
      [email, new Date(agora(ctx) - 15 * 60 * 1000)],
    )
  ).rows[0].n;
  if (recentes >= MAX_CODIGOS_POR_JANELA) {
    throw new ErroNegocio(429, "MUITOS_CODIGOS", "Você pediu muitos códigos. Espere alguns minutos e tente de novo.");
  }

  const id = randomUUID();
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expiraEm = new Date(agora(ctx) + VALIDADE_CODIGO_S * 1000);
  await ctx.db.query(
    "INSERT INTO desafios_login (id, email, codigo_hash, expira_em, criado_em) VALUES ($1, $2, $3, $4, $5)",
    [id, email, hashCodigo(ctx, id, codigo), expiraEm, new Date(agora(ctx))],
  );
  return {
    desafio_id: id,
    expira_em: expiraEm,
    mensagem: ctx.config.loginCodigoNaTela
      ? "Demonstração: em vez de mandar por e-mail, mostramos o código aqui."
      : `Enviamos um código de 6 dígitos para ${email}.`,
    ...(ctx.config.loginCodigoNaTela ? { codigo_demo: codigo } : {}),
  };
}

/**
 * Passo 2: confere o código. Uso único, expira em 5 min, no máximo 5 tentativas.
 * O banco fica longe da API (outra região), então cada ida e volta custa caro:
 * a conferência é UM comando atômico (o UPDATE trava a linha) e conta + sessão são outro.
 */
export async function verificarCodigo(ctx: Ctx, desafioIdBruto: unknown, codigoBruto: unknown) {
  const desafioId = String(desafioIdBruto ?? "");
  const codigo = String(codigoBruto ?? "").replace(/\D/g, "");
  const invalido = () => new ErroNegocio(400, "CODIGO_INVALIDO", "Código inválido ou expirado. Peça um novo código.");
  if (!/^[0-9a-f-]{36}$/i.test(desafioId) || codigo.length !== 6) throw invalido();

  // O hash é um HMAC com a chave do servidor: quem tenta não consegue calcular hashes candidatos,
  // então comparar no banco não vaza nada útil por tempo de resposta.
  const d = (
    await ctx.db.query<{ email: string; ok: boolean; tentativas: number }>(
      `UPDATE desafios_login
          SET tentativas = tentativas + 1,
              usado_em = CASE WHEN codigo_hash = $2 THEN now() ELSE usado_em END
        WHERE id = $1 AND usado_em IS NULL AND expira_em >= $3 AND tentativas < $4
    RETURNING email, (codigo_hash = $2) AS ok, tentativas`,
      [desafioId, hashCodigo(ctx, desafioId, codigo), new Date(agora(ctx)), MAX_TENTATIVAS],
    )
  ).rows[0];

  if (!d) throw invalido();
  if (!d.ok) {
    const restantes = MAX_TENTATIVAS - d.tentativas;
    if (restantes <= 0) throw invalido();
    throw new ErroNegocio(
      400,
      "CODIGO_INCORRETO",
      `Código incorreto. ${restantes === 1 ? "Resta 1 tentativa" : `Restam ${restantes} tentativas`}.`,
    );
  }
  return entrarComEmail(ctx, d.email);
}

const EMAIL_VISITANTE = "visitante@glina.demo";
const HISTORICO_INICIAL_TESTE = [
  { sufixo: "01", cotas: 5, diasAtras: 5 },
  { sufixo: "02", cotas: 10, diasAtras: 3 },
  { sufixo: "03", cotas: 3, diasAtras: 1 },
] as const;

/**
 * Entra numa conta de demonstração pronta, sem precisar de e-mail ou código.
 * Na primeira vez, popula um histórico realista de cotas investidas (com emissão real na rede)
 * para que a pessoa possa explorar histórico, detalhes, resgate e novos investimentos imediatamente.
 */
export async function entrarModoTeste(ctx: Ctx) {
  const sessao = await entrarComEmail(ctx, EMAIL_VISITANTE);

  await ctx.db.comTrava("seed-visitante", async () => {
    const u = (
      await ctx.db.query<{ id: string; carteira: string }>(
        "SELECT id, carteira FROM usuarios WHERE email = $1",
        [EMAIL_VISITANTE],
      )
    ).rows[0];
    if (!u) return;

    const existentes = (
      await ctx.db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM cobrancas WHERE usuario_id = $1",
        [u.id],
      )
    ).rows[0].n;
    if (existentes > 0) return;

    const baseAgora = agora(ctx);
    const valorCota = await valorCotaVigente(ctx.db, new Date(baseAgora), ctx.config.valorCotaCentavos);

    for (const item of HISTORICO_INICIAL_TESTE) {
      const txid = `pix_demo_visitante_${item.sufixo}`;
      const valorCentavos = item.cotas * valorCota;
      const iniciadoEm = new Date(baseAgora - item.diasAtras * 24 * 60 * 60 * 1000);
      const pagoEm = new Date(iniciadoEm.getTime() + 4_000);
      const confirmadoEm = new Date(iniciadoEm.getTime() + 8_500);
      const venceEm = new Date(iniciadoEm.getTime() + ctx.config.validadeCobrancaS * 1000);

      const paymentId = paymentIdDe(txid);
      let txHash: string | null = null;

      if (await ctx.rede.jaEmitido(paymentId)) {
        txHash = await ctx.rede.hashDaEmissao(paymentId);
      } else {
        const tx = await ctx.db.comTrava(TRAVA_CARTEIRA, async () => {
          const preparada = await ctx.rede.prepararEmissao(paymentId, u.carteira, item.cotas);
          await ctx.rede.transmitir(preparada);
          return preparada;
        });
        await ctx.rede.aguardar(tx.hash, 30_000);
        txHash = tx.hash;
      }

      await ctx.db.query(
        `INSERT INTO cobrancas
           (txid, usuario_id, valor_centavos, cotas, estado, vence_em, iniciado_em, pago_em, confirmado_em, tx_hash, atualizado_em)
         VALUES ($1, $2, $3, $4, 'EMISSAO_CONFIRMADA', $5, $6, $7, $8, $9, $8)
         ON CONFLICT (txid) DO NOTHING`,
        [txid, u.id, valorCentavos, item.cotas, venceEm, iniciadoEm, pagoEm, confirmadoEm, txHash],
      );

      await ctx.db.query(
        `INSERT INTO custodia_movimentos (tipo, ref, valor_centavos, criado_em)
         VALUES ('ENTRADA_PIX', $1, $2, $3)
         ON CONFLICT (tipo, ref) DO NOTHING`,
        [txid, valorCentavos, pagoEm],
      );

      await registrar(ctx, txid, "EMISSAO_CONFIRMADA", { tx_hash: txHash, cotas: item.cotas, demo: true });
    }
  });

  return sessao;
}
