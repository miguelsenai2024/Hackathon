import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { linkVerificacao } from "../rede";
import { brl, cotasTxt, segundos } from "../formato";

/**
 * Comprovante que se prova sozinho: um QR que qualquer pessoa escaneia para conferir na rede,
 * e o envio pelo WhatsApp. Sem e-mail nem dados pessoais no link.
 */
export function Comprovante(p: {
  txid: string;
  txHash: string;
  cotas: number;
  valorCentavos: number;
  tempoMs: number | null;
}) {
  const link = linkVerificacao(p.txid, p.txHash);
  const [qr, setQr] = useState<string>();

  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 260, color: { dark: "#0c0c0c", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(undefined));
  }, [link]);

  const texto =
    `Investi ${brl(p.valorCentavos)} no Fundo Glina Demo: ${cotasTxt(p.cotas)}` +
    (p.tempoMs ? `, do Pix à cota em ${segundos(p.tempoMs)}` : "") +
    `. Qualquer pessoa pode conferir que é verdade, direto na rede: ${link}`;

  return (
    <div className="comprovante">
      {qr && <img src={qr} alt="QR para conferir este recibo na rede" width={88} height={88} />}
      <div className="comprovante-texto">
        <strong>Recibo que se prova sozinho</strong>
        <small>Quem escanear confere direto na rede pública, sem precisar confiar em nós.</small>
        <div className="comprovante-acoes">
          <a className="btn-secondary" href={link} target="_blank" rel="noreferrer">
            Conferir agora
          </a>
          <a
            className="btn-whatsapp"
            href={`https://wa.me/?text=${encodeURIComponent(texto)}`}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
