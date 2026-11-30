import { type FormEvent, useState } from "react";
import { browserSupportsWebAuthn, startAuthentication } from "@simplewebauthn/browser";
import { api, definirToken, ErroApi } from "../api";
import { jornada } from "../jornada";
import { Aviso } from "../componentes/Aviso";

/**
 * Entrar com e-mail (código de 6 dígitos) ou passkey.
 * O cronômetro da jornada começa no primeiro toque: "Continuar" ou "Entrar com biometria".
 * Na primeira entrada a conta (e a carteira, por baixo) é criada sem a pessoa perceber.
 */
export function Entrar({ aoEntrar }: { aoEntrar: () => void }) {
  const [email, setEmail] = useState("");
  const [desafio, setDesafio] = useState<{ id: string; aviso: string; demo?: string } | null>(null);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const passkey = browserSupportsWebAuthn();

  const tentar = async (fn: () => Promise<void>) => {
    setErro("");
    setOcupado(true);
    try {
      await fn();
    } catch (e) {
      // não entrou: a jornada não começou de verdade, então o cronômetro volta a zero
      jornada.zerar();
      // NotAllowedError: a pessoa fechou a janela OU o aparelho não tem passkey deste site
      // (o navegador não diz qual dos dois, de propósito, por privacidade)
      if ((e as Error).name === "NotAllowedError")
        setErro(
          "Não encontramos biometria cadastrada para este site neste aparelho. Na primeira vez, entre com o e-mail; depois é só ativar na sua conta.",
        );
      else setErro(e instanceof ErroApi ? e.message : "Não deu certo. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  const pedirCodigo = (ev: FormEvent) => {
    ev.preventDefault();
    jornada.iniciar();
    tentar(async () => {
      const r = await api.pedirCodigo(email.trim());
      setDesafio({ id: r.desafio_id, aviso: r.mensagem, demo: r.codigo_demo });
      setCodigo(r.codigo_demo ?? "");
    });
  };

  const verificar = (ev: FormEvent) => {
    ev.preventDefault();
    tentar(async () => {
      const r = await api.verificarCodigo(desafio!.id, codigo.trim());
      definirToken(r.token);
      aoEntrar();
    });
  };

  const entrarComPasskey = () => {
    jornada.iniciar();
    tentar(async () => {
      const { desafio_id, opcoes } = await api.opcoesLoginPasskey();
      const resposta = await startAuthentication({ optionsJSON: opcoes });
      const r = await api.entrarComPasskey(desafio_id, resposta);
      definirToken(r.token);
      aoEntrar();
    });
  };

  if (desafio) {
    return (
      <section className="cartao">
        <h1>Digite o código</h1>
        <p className="suave">Enviamos um código de 6 dígitos para <strong>{email.trim()}</strong>.</p>
        {desafio.demo && (
          <Aviso tipo="atencao">
            Demonstração: sem envio de e-mail, o código aparece aqui. Já preenchemos para você.
          </Aviso>
        )}
        <form onSubmit={verificar} className="formulario">
          <label htmlFor="codigo">Código</label>
          <input
            id="codigo"
            className="campo codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoFocus
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
          />
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <button className="botao" disabled={ocupado || codigo.length !== 6}>
            {ocupado ? "Entrando…" : "Entrar"}
          </button>
          <button type="button" className="link" onClick={() => setDesafio(null)}>
            Usar outro e-mail
          </button>
        </form>
      </section>
    );
  }

  return (
    <>
      <section className="heroi">
        <p className="sobretitulo">Fundo Glina Demo</p>
        <h1>Do Pix à sua cota em menos de um minuto.</h1>
        <p>Sem senha, sem aplicativo novo, sem termos difíceis. Você entra com o e-mail, paga com Pix e pronto.</p>
        <ul className="vantagens">
          <li>1 cota = R$ 10,00</li>
          <li>Resgate quando quiser</li>
          <li>Recibo de tudo</li>
        </ul>
      </section>

      <section className="cartao">
        <form onSubmit={pedirCodigo} className="formulario">
          <label htmlFor="email">Seu e-mail</label>
          <input
            id="email"
            className="campo"
            type="email"
            autoComplete="email"
            placeholder="voce@exemplo.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <button className="botao" disabled={ocupado}>
            {ocupado ? "Um instante…" : "Continuar"}
          </button>
        </form>
        {passkey && (
          <>
            <div className="ou">ou</div>
            <button type="button" className="botao secundario" onClick={entrarComPasskey} disabled={ocupado}>
              Entrar com biometria
            </button>
          </>
        )}
        <p className="suave pequeno centro">
          {passkey && "A biometria (digital ou rosto) funciona depois do primeiro acesso com e-mail. "}O cronômetro começa quando
          você toca em Continuar.
        </p>
      </section>
    </>
  );
}
