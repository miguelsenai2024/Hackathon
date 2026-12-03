import { useState } from "react";

/** Área demarcada no print, em % da tela (375 × 812). */
type Marca = { x: number; y: number; w: number; h: number; titulo: string; texto: string };
type Tela = { id: string; img: string; aba: string; titulo: string; resumo: string; marcas: Marca[] };

const TELAS: Tela[] = [
  {
    id: "boas-vindas",
    img: "/sobre/01-boas-vindas.jpg",
    aba: "Boas-vindas",
    titulo: "Uma promessa clara na primeira tela",
    resumo: "Antes de pedir qualquer dado, o app diz o que faz em uma frase.",
    marcas: [
      { x: 4, y: 60, w: 92, h: 26, titulo: "Proposta em português simples", texto: "Cotas de fundo com a velocidade de um Pix, usando só o e-mail. Sem jargão de investimento ou de cripto." },
      { x: 5, y: 88, w: 90, h: 8, titulo: "Um único caminho", texto: "Um botão, uma ação. Quem nunca investiu não precisa escolher entre dez opções." },
    ],
  },
  {
    id: "login",
    img: "/sobre/02-login.jpg",
    aba: "Entrar",
    titulo: "Entrar só com o e-mail",
    resumo: "Sem senha, sem frase de recuperação. A carteira na rede é criada em segundo plano.",
    marcas: [
      { x: 5, y: 47, w: 90, h: 11, titulo: "E-mail como identidade", texto: "A pessoa recebe um código de 6 dígitos (na demo, ele aparece na tela). Código de uso único, válido por 5 minutos." },
      { x: 5, y: 59, w: 90, h: 7.5, titulo: "Carteira criada sozinha", texto: "No primeiro acesso a API gera a carteira e guarda a chave cifrada. A pessoa nunca vê endereço nem chave." },
      { x: 5, y: 72, w: 90, h: 7.5, titulo: "Biometria (passkey)", texto: "Depois do primeiro acesso dá para entrar com Face ID ou digital, no padrão WebAuthn." },
    ],
  },
  {
    id: "verificado",
    img: "/sobre/03-verificado.jpg",
    aba: "Verificado",
    titulo: "O relógio começa a contar",
    resumo: "O cronômetro da jornada mede, ao vivo, quanto tempo leva do login até a cota.",
    marcas: [
      { x: 26, y: 0.8, w: 48, h: 4.8, titulo: "Cronômetro na Dynamic Island", texto: "Mede a jornada inteira em tempo real, a mesma métrica do desafio: do Pix à cota em 60 segundos." },
      { x: 10, y: 29, w: 80, h: 25, titulo: "Confirmação imediata", texto: "Conta pronta para investir. Nenhum formulário extra entre a pessoa e o primeiro investimento." },
    ],
  },
  {
    id: "inicio",
    img: "/sobre/04-inicio.jpg",
    aba: "Início",
    titulo: "Tudo o que importa em uma tela",
    resumo: "Saldo, cotas, duas ações e o histórico. Nada mais.",
    marcas: [
      { x: 10, y: 15.5, w: 78, h: 25, titulo: "Carteira de cartões", texto: "Saldo disponível para investir, em reais. Os cartões trocam de lugar com um toque." },
      { x: 30, y: 40.7, w: 40, h: 3, titulo: "Cotas que a pessoa tem", texto: "O número vem da conta da pessoa e bate com o que está registrado no contrato." },
      { x: 26, y: 44.8, w: 48, h: 12, titulo: "Investir e Resgatar", texto: "As duas únicas ações do produto, sempre no mesmo lugar." },
      { x: 3, y: 66, w: 94, h: 17, titulo: "Histórico com recibo", texto: "Cada aporte e resgate abre um detalhe com o recibo e o link para conferir na rede." },
    ],
  },
  {
    id: "valor",
    img: "/sobre/05-valor.jpg",
    aba: "Investir",
    titulo: "Escolher quanto, em reais",
    resumo: "A pessoa pensa em reais; o app traduz para cotas.",
    marcas: [
      { x: 4, y: 15, w: 92, h: 10.5, titulo: "Valor em destaque", texto: "O número grande é sempre em reais, a unidade que a pessoa conhece." },
      { x: 5, y: 27.3, w: 90, h: 5, titulo: "Atalhos de valor", texto: "R$ 10, 50, 100 e 500 com um toque, sem teclado." },
      { x: 5, y: 34.5, w: 90, h: 12, titulo: "Conversão transparente", texto: "R$ 10,00 por cota: quantas cotas o valor compra aparece antes de pagar." },
    ],
  },
  {
    id: "pix",
    img: "/sobre/06-pix.jpg",
    aba: "Pagar com Pix",
    titulo: "O gesto que todo mundo já conhece",
    resumo: "QR Code e copia-e-cola, como em qualquer cobrança Pix.",
    marcas: [
      { x: 5, y: 21.3, w: 90, h: 9, titulo: "4 etapas visíveis", texto: "Pix gerado → pagamento recebido → registrando suas cotas → cotas na conta. A pessoa sempre sabe onde está." },
      { x: 25, y: 40.5, w: 50, h: 28, titulo: "QR Code e copia-e-cola", texto: "Cobrança com txid único. É esse id que garante uma única emissão por pagamento." },
      { x: 28, y: 69, w: 44, h: 2.8, titulo: "Prazo explícito", texto: "Pix vencido não vira cota: o valor é devolvido (cenário testado abaixo)." },
      { x: 5, y: 73, w: 90, h: 12.5, titulo: "Banco simulado", texto: "Na demonstração, este botão faz o papel do banco e envia o aviso de pagamento assinado." },
    ],
  },
  {
    id: "confirmado",
    img: "/sobre/07-confirmado.jpg",
    aba: "Confirmado",
    titulo: "Cota na conta em segundos",
    resumo: "Medido nesta gravação: 8,8 s do Pix à cota, na Base Sepolia.",
    marcas: [
      { x: 26, y: 0.8, w: 48, h: 4.8, titulo: "Jornada encerrada", texto: "O cronômetro para e fica verde quando a cota está registrada na rede." },
      { x: 5, y: 57, w: 90, h: 24.6, titulo: "Resumo com tempos reais", texto: "Valor, quantidade, tempo total da jornada e tempo do Pix até a cota, medidos pela API." },
      { x: 5, y: 83.2, w: 90, h: 16.2, titulo: "Recibo que se prova sozinho", texto: "QR Code para qualquer pessoa conferir a emissão direto na rede, ou enviar pelo WhatsApp." },
    ],
  },
  {
    id: "recibo",
    img: "/sobre/08-recibo.jpg",
    aba: "Conferir recibo",
    titulo: "Não confie em nós: confira",
    resumo: "O navegador pergunta direto à rede pública, sem passar pelo servidor do Nexus.",
    marcas: [
      { x: 9, y: 33.8, w: 82, h: 10.6, titulo: "Veredito em uma linha", texto: "Recibo autêntico: quantas cotas, para qual Pix, em que momento." },
      { x: 9, y: 45.8, w: 82, h: 29, titulo: "4 checagens na rede", texto: "A operação existe, foi feita no contrato oficial, registra este Pix e este Pix não pode gerar cotas de novo." },
      { x: 9, y: 77, w: 82, h: 20, titulo: "Dados auditáveis", texto: "Bloco, carteira de destino e hash da operação, com link para o explorador." },
    ],
  },
  {
    id: "resgate",
    img: "/sobre/09-resgate.jpg",
    aba: "Resgatar",
    titulo: "Autorização que a pessoa consegue ler",
    resumo: "Nada de assinar um código hexadecimal: a mensagem é em português.",
    marcas: [
      { x: 5, y: 27.5, w: 90, h: 16.3, titulo: "Mensagem em português", texto: "Exatamente o texto que será assinado (EIP-712): quantas cotas, valor, conta de destino e prazo." },
      { x: 5, y: 44.8, w: 90, h: 2.6, titulo: "Validade curta", texto: "Se a pessoa não confirmar, nada acontece. A autorização expira sozinha." },
      { x: 5, y: 49.6, w: 90, h: 7, titulo: "Confirmação explícita", texto: "Só depois do “Li e autorizo” as cotas são queimadas e o Pix de resgate é liberado." },
    ],
  },
];

export function Tour() {
  const [indice, setIndice] = useState(0);
  const [marca, setMarca] = useState<number | null>(null);
  const tela = TELAS[indice];

  const ir = (i: number) => {
    setIndice((i + TELAS.length) % TELAS.length);
    setMarca(null);
  };

  return (
    <div className="tour">
      <div className="tour-abas" role="tablist" aria-label="Telas do app">
        {TELAS.map((t, i) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={i === indice}
            className={`tour-aba${i === indice ? " ativa" : ""}`}
            onClick={() => ir(i)}
          >
            <span className="tour-aba-n">{String(i + 1).padStart(2, "0")}</span>
            {t.aba}
          </button>
        ))}
      </div>

      <div className="tour-corpo">
        <div className="tour-palco">
          <button className="tour-seta" type="button" aria-label="Tela anterior" onClick={() => ir(indice - 1)}>
            ‹
          </button>
          <figure className="aparelho">
            <div className="aparelho-tela">
              <img key={tela.img} src={tela.img} alt={`Tela ${tela.aba} do app Nexus`} width={375} height={812} />
              {tela.marcas.map((m, i) => (
                <button
                  key={i}
                  type="button"
                  className={`demarcacao${marca === i ? " ativa" : ""}${marca !== null && marca !== i ? " apagada" : ""}`}
                  style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.w}%`, height: `${m.h}%` }}
                  onMouseEnter={() => setMarca(i)}
                  onMouseLeave={() => setMarca(null)}
                  onFocus={() => setMarca(i)}
                  onBlur={() => setMarca(null)}
                  aria-label={m.titulo}
                >
                  <span className="demarcacao-n">{i + 1}</span>
                </button>
              ))}
            </div>
          </figure>
          <button className="tour-seta" type="button" aria-label="Próxima tela" onClick={() => ir(indice + 1)}>
            ›
          </button>
        </div>

        <div className="tour-texto">
          <p className="rotulo">
            Tela {indice + 1} de {TELAS.length}
          </p>
          <h3>{tela.titulo}</h3>
          <p className="tour-resumo">{tela.resumo}</p>
          <ol className="tour-marcas">
            {tela.marcas.map((m, i) => (
              <li
                key={i}
                className={marca === i ? "ativa" : ""}
                onMouseEnter={() => setMarca(i)}
                onMouseLeave={() => setMarca(null)}
              >
                <span className="tour-marca-n">{i + 1}</span>
                <div>
                  <strong>{m.titulo}</strong>
                  <p>{m.texto}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
