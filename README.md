# Do Pix à cota em 60 segundos

> **Hacklab Glina 2026 · Desafio 08**

Uma pessoa entra só com o e-mail, paga com Pix (simulado) e recebe **cotas tokenizadas de um fundo** em menos de 60 segundos, sem ver carteira, gás ou seed phrase. Depois pode resgatar as cotas assinando uma mensagem em português.

## O que tem aqui

| Pasta | O quê |
|---|---|
| [`web/`](web) | Site (Vite + React + TypeScript): login, Pix com QR de demonstração, cronômetro da jornada, recibo, resgate e a tela **Bastidores** com os testes de segurança ao vivo |
| [`api/`](api) | API em Node + TypeScript: login (código por e-mail e passkey), Pix com webhook idempotente, worker de emissão, resgate, custódia simulada e verificador |
| [`contracts/`](contracts) | Contrato `CotaFundo.sol` (ERC-20 OpenZeppelin) com Hardhat |
| [`scripts/`](scripts) | Verificador que impede commitar chave privada ou `.env` |

## Destaques

- **Nada duplica:** 4 travas (id do aviso, trava da cobrança, outbox `UNIQUE` e `pagamentoProcessado` no contrato). 10 webhooks iguais ao mesmo tempo resultam em 1 emissão.
- **Webhook seguro:** HMAC-SHA256 com timestamp; assinatura falsa e replay são recusados.
- **Reconciliação:** o hash é gravado antes de transmitir, e o worker confere a rede antes de tentar de novo.
- **Resgate com assinatura do titular** (EIP-712), e o back-end paga o gás.
- **Verificador de resgates:** 8 checagens lidas da rede antes de liberar o pagamento simulado.
- **Login sem senha:** código de 6 dígitos de uso único, ou passkey (Face ID/digital).
- **Proteções da demo pública:** limites por IP e por pessoa, limite diário de movimentação e guarda de gás.

## Rodar rápido (sem blockchain, sem banco)

Requer **Node 22.18+**. Sem configurar nada, a API usa Postgres embutido (PGlite) e uma rede falsa em memória.

```powershell
cd api
npm install
npm run setup
npm run dev
```

Em outro terminal, o site (abre em http://localhost:3000):

```powershell
cd web
npm install
npm run dev
```

```powershell
cd api
npm test
```

```powershell
cd contracts
npm install
npm test
```

📘 **Guia completo** (configurar o `.env`, criar as contas, blockchain local, Base Sepolia e como testar cada fluxo): [GUIA_COMPLETO.md](GUIA_COMPLETO.md)

## Tecnologias

React 19 · Vite · Node.js 22 · TypeScript · Express 5 · PostgreSQL / PGlite · ethers v6 · SimpleWebAuthn · Solidity 0.8.28 · OpenZeppelin 5 · Hardhat · Base Sepolia

## Licença

[MIT](LICENSE)
