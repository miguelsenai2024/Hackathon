# web · o site da jornada

Vite + React + TypeScript. Fala com a API da pasta [`../api`](../api).

```powershell
npm install
npm run dev
```

Abre em http://localhost:3000, a origem que a API aceita por padrão (`CORS_ORIGIN` e passkey).
Para apontar para outra API, crie `web/.env` a partir de `.env.example` e mude `VITE_API_URL`.

## Telas

| Tela | O que faz |
|---|---|
| Entrar | E-mail → código de 6 dígitos (na demo o código já vem preenchido) ou biometria (passkey: digital ou rosto, conforme o aparelho). **O cronômetro começa aqui.** |
| Investir | Escolhe o valor, mostra o QR de demonstração e o botão que faz o papel do banco. Acompanha as 4 etapas e só mostra sucesso quando a API diz `EMISSAO_CONFIRMADA`. **O cronômetro para no recibo.** |
| Recibo | Tempo da jornada inteira (medido no navegador) e do trecho Pix → cota (medido no servidor), id do pagamento, valor, cotas e, em "Detalhes técnicos", rede, hash e linha do tempo. |
| Minha conta | Saldo, histórico, limites do dia e cadastro de passkey. |
| Resgatar | Mostra a mensagem em português **antes** de assinar; só depois de "Li e autorizo" o resgate é enviado. Mostra as 8 conferências do verificador. |
| Recibo verificável | Link público `/?verificar=<txid>&tx=<hash>` (QR no recibo). O navegador confere **direto na rede**, sem passar pela API: a transação deu certo, foi no contrato oficial, tem o evento `CotaEmitida` com `keccak256("pix:" + txid)` e o contrato marca o Pix como usado. Recibo adulterado aparece como "não confere". |
| Transparência | `/?lastro`: prova de lastro ao vivo. Lê o total de cotas direto do contrato e compara com o saldo da custódia (rota pública `GET /transparencia` da API, só totais). Se não bater, mostra a divergência; nunca esconde. |
| Compartilhar | Botão no recibo que manda o comprovante com o link de verificação pelo WhatsApp. |
| Bastidores | Roda ao vivo os 7 cenários do simulador (aviso repetido, 10 avisos simultâneos, assinatura falsa, replay, valor errado, vencido) e compara com o resultado esperado. |

Cada teste dos Bastidores cria um Pix. Com os limites ligados, cada pessoa pode criar 10 Pix por hora; para ensaiar o vídeo localmente, use `LIMITES=off` no `api/.env`.
