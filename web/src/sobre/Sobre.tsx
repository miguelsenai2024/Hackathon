import { useEffect, useState } from "react";
import { TestesAoVivo } from "./TestesAoVivo";
import { Tour } from "./Tour";

const LINKS = {
  app: "/app/",
  lastro: "/app/?lastro=1",
  // hash de transação pública na Base Sepolia (recibo de exemplo do README), não é chave
  recibo:
    "/app/?verificar=qVo1e4XrcOdDCJWt0ndIGkmJ5XbTRXF2&tx=0x88a266a41a9d5f92cc6b626a5b33b09d8f289a049c65a935b3cee70bed083bbf", // segredo-publico-de-teste
  github: "https://github.com/miguelsenai2024/Hackathon",
};

const NAV = [
  { href: "#problema", rotulo: "Problema" },
  { href: "#como-funciona", rotulo: "Como funciona" },
  { href: "#tour", rotulo: "O app" },
  { href: "#seguranca", rotulo: "Segurança" },
  { href: "#testes", rotulo: "Testes ao vivo" },
  { href: "#transparencia", rotulo: "Transparência" },
];

function Marca() {
  return (
    <a className="marca" href="#topo" aria-label="Nexus, início da página">
      <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill="#0f2a1a" />
        <path d="M20 34l8 8 16-18" fill="none" stroke="#3cf06a" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>
        Nexus <em>Cota em 60s</em>
      </span>
    </a>
  );
}

function Seta() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function Cabecalho() {
  const [rolou, setRolou] = useState(false);
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const f = () => setRolou(scrollY > 12);
    f();
    addEventListener("scroll", f, { passive: true });
    return () => removeEventListener("scroll", f);
  }, []);
  return (
    <header className={`topo${rolou ? " rolou" : ""}${aberto ? " aberto" : ""}`}>
      <div className="conteiner topo-linha">
        <Marca />
        <nav className="topo-nav" aria-label="Seções">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} onClick={() => setAberto(false)}>
              {n.rotulo}
            </a>
          ))}
        </nav>
        <a className="btn btn-primario btn-p" href={LINKS.app}>
          Abrir o app <Seta />
        </a>
        <button className="topo-menu" type="button" aria-label="Abrir menu" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
          <span />
          <span />
        </button>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="hero" id="topo">
      <div className="hero-brilho" aria-hidden="true" />
      <div className="conteiner hero-grade">
        <div className="hero-texto">
          <p className="pilula">
            <span className="ponto" /> Hacklab Glina 2026 · Desafio 08
          </p>
          <h1>
            Do Pix à cota
            <br />
            em <span className="destaque">60 segundos.</span>
          </h1>
          <p className="hero-sub">
            O Nexus usa um gesto que mais de 148 milhões de brasileiros já fazem, <strong>pagar com Pix</strong>, como porta de
            entrada para o primeiro investimento. Sem instalar carteira, sem frase de recuperação e com um recibo que
            qualquer pessoa confere na rede.
          </p>
          <div className="hero-acoes">
            <a className="btn btn-primario" href={LINKS.app}>
              Experimentar o app <Seta />
            </a>
            <a className="btn btn-fantasma" href="#testes">
              Rodar os testes ao vivo
            </a>
          </div>
          <dl className="hero-numeros">
            <div>
              <dt>8,8 s</dt>
              <dd>do Pix à cota, medido na Base Sepolia</dd>
            </div>
            <div>
              <dt>R$ 10</dt>
              <dd>por cota: dá para começar pequeno</dd>
            </div>
            <div>
              <dt>7 de 7</dt>
              <dd>cenários de falha com o resultado esperado</dd>
            </div>
          </dl>
        </div>

        <div className="hero-visual" aria-hidden="true">
          <div className="aparelho aparelho-hero aparelho-tras">
            <div className="aparelho-tela">
              <img src="/sobre/04-inicio.jpg" alt="" width={375} height={812} />
            </div>
          </div>
          <div className="aparelho aparelho-hero">
            <div className="aparelho-tela">
              <img src="/sobre/07-confirmado.jpg" alt="" width={375} height={812} />
            </div>
          </div>
          <div className="flutuante flutuante-a">
            <span className="flutuante-icone">✓</span>
            <div>
              <strong>Recibo autêntico</strong>
              <span>conferido direto na rede</span>
            </div>
          </div>
          <div className="flutuante flutuante-b">
            <span className="mono">PIX → CGLD</span>
            <strong>10 cotas emitidas</strong>
          </div>
        </div>
      </div>
    </section>
  );
}

function Problema() {
  return (
    <section className="secao" id="problema">
      <div className="conteiner">
        <div className="secao-cabeca">
          <p className="rotulo">O problema</p>
          <h2>A barreira para investir não é o dinheiro. É o caminho.</h2>
          <p>
            Quem nunca investiu precisa decidir quanto colocar, entender o que recebeu e saber como resgatar. Quando o
            primeiro passo ainda exige carteira, frase de recuperação e taxa de rede, a maioria desiste antes de começar.
          </p>
        </div>
        <div className="dados">
          <article className="dado">
            <strong>107,7 mi</strong>
            <p>de brasileiros com 16 anos ou mais (64%) não têm investimentos financeiros.</p>
            <a href="https://www.anbima.com.br/data/files/BE/05/B0/55/1EABD91008E6DAD9F82BA2A8/Raio-X-do-Investidor-9-edicao.pdf#page=21" target="_blank" rel="noreferrer">
              ANBIMA e Datafolha, Raio X do Investidor 2025
            </a>
          </article>
          <article className="dado">
            <strong>148,13 mi</strong>
            <p>de pessoas físicas fizeram ou receberam pelo menos um Pix em dezembro de 2025.</p>
            <a href="https://www.bcb.gov.br/content/estabilidadefinanceira/pix/relatorio_de_gestao_pix/relatorio_gestao_pix_2026.pdf#page=19" target="_blank" rel="noreferrer">
              Banco Central, Relatório de Gestão do Pix
            </a>
          </article>
          <article className="dado">
            <strong>77%</strong>
            <p>das pessoas de 50 a 59 anos já usam Pix. O público do desafio já sabe dar o primeiro passo.</p>
            <a href="https://www.bcb.gov.br/content/estabilidadefinanceira/pix/relatorio_de_gestao_pix/relatorio_gestao_pix_2026.pdf#page=20" target="_blank" rel="noreferrer">
              Banco Central, gráfico 2.3.3
            </a>
          </article>
        </div>
        <blockquote className="persona">
          <p>
            “Tenho 55 anos, uso iPhone e pago tudo com Pix. Nunca tive carteira cripto e não quero decorar 24 palavras para
            investir R$ 10.”
          </p>
          <cite>A pessoa do enunciado do Desafio 08, e para quem o Nexus foi desenhado.</cite>
        </blockquote>
      </div>
    </section>
  );
}

const PASSOS = [
  {
    t: "Entra com o e-mail",
    d: "Código de 6 dígitos ou biometria. A carteira na rede é criada em segundo plano, com a chave cifrada no servidor.",
    tag: "E-mail · Passkey",
  },
  {
    t: "Paga com Pix",
    d: "Escolhe o valor em reais e paga o QR Code. Cada cobrança tem um txid único, a base para uma só emissão.",
    tag: "R$ 10 por cota",
  },
  {
    t: "A cota é registrada",
    d: "O aviso do banco é conferido (assinatura, prazo e valor) e o worker emite as cotas no contrato ERC-20.",
    tag: "Base Sepolia",
  },
  {
    t: "Recibo que se prova",
    d: "Um QR Code leva a uma conferência feita pelo navegador direto na rede, sem depender do nosso servidor.",
    tag: "Verificável",
  },
];

function ComoFunciona() {
  return (
    <section className="secao secao-alt" id="como-funciona">
      <div className="conteiner">
        <div className="secao-cabeca">
          <p className="rotulo">Como funciona</p>
          <h2>Quatro passos, e a pessoa só vê dois deles.</h2>
          <p>A complexidade de blockchain fica do lado de cá. Do lado da pessoa, é um Pix e um recibo.</p>
        </div>
        <ol className="passos">
          {PASSOS.map((p, i) => (
            <li key={p.t} className="passo">
              <span className="passo-n">{i + 1}</span>
              <span className="passo-tag">{p.tag}</span>
              <h3>{p.t}</h3>
              <p>{p.d}</p>
            </li>
          ))}
        </ol>
        <div className="resgate-linha">
          <strong>E para sair?</strong> No resgate, a pessoa lê uma autorização em português (“Autorizo o resgate de 1 cota…”).
          O servidor assina no padrão EIP-712, paga o gás, queima as cotas e só libera o Pix depois de conferir a queima na rede.
        </div>
      </div>
    </section>
  );
}

function SecaoTour() {
  return (
    <section className="secao" id="tour">
      <div className="conteiner">
        <div className="secao-cabeca">
          <p className="rotulo">O app, tela por tela</p>
          <h2>Cada detalhe tem um motivo.</h2>
          <p>Prints reais da demonstração. Passe o mouse nas áreas demarcadas ou nos itens ao lado para ver o que cada uma faz.</p>
        </div>
        <Tour />
      </div>
    </section>
  );
}

const GARANTIAS = [
  { t: "Uma emissão por pagamento", d: "txid único, trava da cobrança no banco, fila persistente e checagem no contrato: quatro camadas contra cota duplicada." },
  { t: "Aviso do banco assinado", d: "Todo webhook precisa de assinatura HMAC válida e de um horário recente. Falsos e reenviados são recusados." },
  { t: "Valor e prazo conferidos", d: "Pagou diferente ou depois do vencimento? Nenhuma cota é emitida e o valor é devolvido automaticamente." },
  { t: "Resiliente a quedas", d: "O hash da transação é gravado antes do envio. Se a rede cair, o worker reconcilia antes de tentar de novo." },
  { t: "Resgate com consentimento", d: "Autorização legível em português, assinada em EIP-712, com validade curta. Nada acontece sem o “Li e autorizo”." },
  { t: "Freios da demo pública", d: "Limites por IP e por pessoa, teto diário de movimentação e guarda de gás que pausa novos Pix antes de faltar." },
];

function Seguranca() {
  return (
    <section className="secao secao-alt" id="seguranca">
      <div className="conteiner">
        <div className="secao-cabeca">
          <p className="rotulo">Segurança</p>
          <h2>Nenhuma falha vira sucesso silencioso.</h2>
          <p>
            É dinheiro de alguém. Por isso o sistema foi desenhado assumindo que o banco, a rede e a internet vão falhar, e
            cada falha tem um resultado definido e visível.
          </p>
        </div>
        <div className="garantias">
          {GARANTIAS.map((g, i) => (
            <article key={g.t} className="garantia">
              <span className="garantia-n">{String(i + 1).padStart(2, "0")}</span>
              <h3>{g.t}</h3>
              <p>{g.d}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function SecaoTestes() {
  return (
    <section className="secao" id="testes">
      <div className="conteiner">
        <div className="secao-cabeca">
          <p className="rotulo">
            <span className="ponto pulsando" /> Testes ao vivo
          </p>
          <h2>Não acredite na gente. Rode os testes.</h2>
          <p>
            Sete situações reais, do pagamento comum ao golpe. Em cada uma, você executa o teste em 3 etapas: gera um Pix de
            R$ 10, simula o banco do jeito do cenário e confere o resultado. Tudo roda na API e na Base Sepolia em tempo real,
            não é uma animação.
          </p>
        </div>
        <TestesAoVivo />
      </div>
    </section>
  );
}

function Transparencia() {
  return (
    <section className="secao secao-alt" id="transparencia">
      <div className="conteiner">
        <div className="secao-cabeca">
          <p className="rotulo">Transparência</p>
          <h2>Confiança que se confere.</h2>
          <p>Duas telas públicas, sem login, para qualquer pessoa auditar o Nexus usando a rede como fonte da verdade.</p>
        </div>
        <div className="confere">
          <article className="confere-card">
            <div className="confere-img">
              <img src="/sobre/08-recibo.jpg" alt="Tela de conferência de recibo com quatro checagens na rede" loading="lazy" />
            </div>
            <div className="confere-texto">
              <h3>Recibo verificável</h3>
              <p>
                O QR Code do comprovante abre uma conferência que o navegador faz direto na rede pública: a operação existe,
                foi feita no contrato oficial, registra aquele Pix e não pode ser reutilizada.
              </p>
              <a className="link" href={LINKS.recibo}>
                Conferir um recibo real <Seta />
              </a>
            </div>
          </article>
          <article className="confere-card">
            <div className="confere-lastro" aria-hidden="true">
              <div className="lastro-conta">
                <div>
                  <span>Cotas na rede</span>
                  <strong>N</strong>
                </div>
                <b>×</b>
                <div>
                  <span>Valor da cota</span>
                  <strong>R$ 10</strong>
                </div>
                <b>=</b>
                <div>
                  <span>Precisa existir</span>
                  <strong>em custódia</strong>
                </div>
              </div>
              <p className="mono">lido do contrato · atualizado a cada 10 s</p>
            </div>
            <div className="confere-texto">
              <h3>Prova de lastro ao vivo</h3>
              <p>
                A tela compara as cotas lidas diretamente do contrato, multiplicadas pelo valor da cota, com o saldo da conta
                de custódia. Qualquer diferença aparece em vermelho, na hora.
              </p>
              <a className="link" href={LINKS.lastro}>
                Ver a prova de lastro <Seta />
              </a>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

function Arquitetura() {
  return (
    <section className="secao" id="arquitetura">
      <div className="conteiner">
        <div className="secao-cabeca">
          <p className="rotulo">Por dentro</p>
          <h2>Arquitetura simples, com as partes certas separadas.</h2>
        </div>
        <div className="arquitetura">
          <div className="arq-caixa">
            <span className="arq-tipo">Navegador</span>
            <strong>App web</strong>
            <small>React · Vite · WebAuthn</small>
          </div>
          <span className="arq-seta" aria-hidden="true" />
          <div className="arq-caixa">
            <span className="arq-tipo">Servidor</span>
            <strong>API</strong>
            <small>Node · Express · TypeScript</small>
          </div>
          <span className="arq-seta" aria-hidden="true" />
          <div className="arq-caixa">
            <span className="arq-tipo">Dados</span>
            <strong>PostgreSQL</strong>
            <small>fila persistente · eventos</small>
          </div>
          <span className="arq-seta" aria-hidden="true" />
          <div className="arq-caixa">
            <span className="arq-tipo">Processo</span>
            <strong>Worker</strong>
            <small>emissão · resgate · reconciliação</small>
          </div>
          <span className="arq-seta" aria-hidden="true" />
          <div className="arq-caixa arq-rede">
            <span className="arq-tipo">Rede pública</span>
            <strong>Contrato CotaFundo</strong>
            <small>ERC-20 · Base Sepolia</small>
          </div>
        </div>
        <p className="arq-nota">
          O navegador também lê o contrato <strong>diretamente</strong> para conferir recibos e a prova de lastro, sem passar
          pela API.
        </p>

        <div className="escopo">
          <div>
            <h3>O que é real</h3>
            <ul>
              <li>Contrato e transações na Base Sepolia, conferíveis no explorador</li>
              <li>API, fila, worker e reconciliação rodando de verdade</li>
              <li>Login por código, passkeys e assinatura EIP-712</li>
              <li>75 testes da API e 12 do contrato passando</li>
            </ul>
          </div>
          <div>
            <h3>O que é simulado nesta demo</h3>
            <ul>
              <li>O banco: Pix, aviso de pagamento e devoluções</li>
              <li>A conta de custódia em reais</li>
              <li>O pagamento em reais do resgate</li>
              <li>Os tokens são de rede de teste, sem valor financeiro</li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

function Chamada() {
  return (
    <section className="chamada">
      <div className="conteiner chamada-caixa">
        <div>
          <h2>Veja a jornada inteira em menos de um minuto.</h2>
          <p>Use um e-mail fictício: o código aparece na tela. Invista R$ 10, receba o recibo e confira na rede.</p>
        </div>
        <div className="chamada-acoes">
          <a className="btn btn-primario" href={LINKS.app}>
            Abrir o app <Seta />
          </a>
          <a className="btn btn-fantasma" href={LINKS.github} target="_blank" rel="noreferrer">
            Ver o código
          </a>
        </div>
      </div>
    </section>
  );
}

function Rodape() {
  return (
    <footer className="rodape">
      <div className="conteiner rodape-grade">
        <div>
          <Marca />
          <p>
            Projeto da equipe Nexus para o Hacklab Glina 2026: Miguel Oliveira de Almeida, Marcello Benevides, Lucas Souza da
            Silva e João Gabriel Floriano Olimpio.
          </p>
        </div>
        <nav aria-label="Links">
          <a href={LINKS.app}>App</a>
          <a href="#testes">Testes ao vivo</a>
          <a href={LINKS.lastro}>Prova de lastro</a>
          <a href={LINKS.github} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
      </div>
      <p className="conteiner rodape-aviso">
        Ambiente de demonstração. Pix, devolução, custódia e pagamento de resgate são simulados; os registros na rede usam
        tokens de teste, sem valor financeiro. Código sob licença MIT.
      </p>
    </footer>
  );
}

export function Sobre() {
  return (
    <>
      <Cabecalho />
      <main>
        <Hero />
        <Problema />
        <ComoFunciona />
        <SecaoTour />
        <Seguranca />
        <SecaoTestes />
        <Transparencia />
        <Arquitetura />
        <Chamada />
      </main>
      <Rodape />
    </>
  );
}
