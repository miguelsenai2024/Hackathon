import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** QR de DEMONSTRAÇÃO. O conteúdo não é um Pix válido e nenhum banco aceita. */
export function QrPix({ conteudo }: { conteudo: string }) {
  const [src, setSrc] = useState<string>();
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    QRCode.toDataURL(conteudo, { margin: 1, width: 360, color: { dark: "#0b3d2e", light: "#ffffff" } })
      .then(setSrc)
      .catch(() => setSrc(undefined));
  }, [conteudo]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(conteudo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      /* sem permissão de área de transferência: ignora */
    }
  };

  return (
    <div className="qr">
      {src ? <img src={src} alt="QR Code do Pix de demonstração" width={180} height={180} /> : <div className="qr-vazio" />}
      <span className="selo-demo">Demonstração: não é um Pix real</span>
      <button type="button" className="botao fantasma pequeno" onClick={copiar}>
        {copiado ? "Copiado!" : "Copiar código Pix"}
      </button>
    </div>
  );
}
