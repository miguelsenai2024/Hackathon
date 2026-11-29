# Guia completo · Do Pix à cota em 60 segundos

Este guia explica como instalar, configurar o `.env`, criar as contas necessárias, rodar e testar o projeto. No final está a referência técnica (rotas, estados, garantias e testes).

## Sumário

1. [Pré-requisitos](#1-pré-requisitos)
2. [Clonar e ativar o verificador de segredos](#2-clonar-e-ativar-o-verificador-de-segredos)
3. [Os três modos de rodar](#3-os-três-modos-de-rodar)
4. [Modo A: rede falsa (mais rápido)](#4-modo-a-rede-falsa-mais-rápido)
5. [Modo B: blockchain local (Hardhat)](#5-modo-b-blockchain-local-hardhat)
6. [Modo C: Base Sepolia (rede de teste pública)](#6-modo-c-base-sepolia-rede-de-teste-pública)
7. [Banco Postgres de verdade (opcional)](#7-banco-postgres-de-verdade-opcional)
8. [Todas as variáveis do `api/.env`](#8-todas-as-variáveis-do-apienv)
9. [Testes automáticos](#9-testes-automáticos)
10. [Testar a jornada na mão (PowerShell)](#10-testar-a-jornada-na-mão-powershell)
11. [Problemas comuns](#11-problemas-comuns)
12. [Referência técnica](#referência-técnica)

---

## 1. Pré-requisitos

| Ferramenta | Versão | Link |
|---|---|---|
| Node.js | **22.18 ou mais nova** (roda TypeScript direto, sem build) | https://nodejs.org/pt-br/download |
| Git | qualquer recente | https://git-scm.com/downloads |
| PowerShell | o do Windows já serve | — |

Confira:

```powershell
node -v
```

```powershell
git --version
```

Não precisa de Docker nem de Postgres instalado.

---

## 2. Clonar e ativar o verificador de segredos

```powershell
git clone https://github.com/miguelsenai2024/Hackathon.git
```

```powershell
cd Hackathon
```

Ative uma vez o hook que barra commits com chave privada ou `.env`:

```powershell
git config core.hooksPath .githooks
```

Para varrer o repositório inteiro a qualquer momento:

```powershell
node scripts/verificar-segredos.mjs --tudo
```

> ⚠️ Os arquivos `.env` **nunca** vão para o Git. Só os `.env.example` são versionados.

---

## 3. Os três modos de rodar

| Modo | Blockchain | Precisa de conta? | Quando usar |
|---|---|---|---|
| **A. Rede falsa** | em memória, dentro da API | não | desenvolver e rodar os testes |
| **B. Hardhat local** | nó local na porta 8545 | não | ver o contrato de verdade funcionando, sem internet |
| **C. Base Sepolia** | rede de teste pública | sim (RPC + faucet) | demo pública, com link no explorador |

Quem decide o modo é o `RPC_URL` do `api/.env`: vazio = rede falsa; preenchido = rede real.

---

## 4. Modo A: rede falsa (mais rápido)

```powershell
cd api
```

```powershell
npm install
```

O `setup` cria o `api/.env` a partir do `.env.example` e gera `PIX_WEBHOOK_SECRET` e `WALLET_ENCRYPTION_KEY`. Ele nunca sobrescreve um valor que você já preencheu.

```powershell
npm run setup
```

```powershell
npm run dev
```

A API sobe em `http://localhost:3001`. Confira:

```powershell
Invoke-RestMethod http://localhost:3001/saude
```

Pule para a [seção 10](#10-testar-a-jornada-na-mão-powershell) para testar a jornada.

---

## 5. Modo B: blockchain local (Hardhat)

### Terminal 1: o nó local (deixe aberto)

```powershell
cd contracts
```

```powershell
npm install
```

```powershell
npm run node
```

O nó imprime 20 contas de teste com `Private Key`. Essas chaves são públicas e só valem nesta rede local. A **Account #0** é a que publica o contrato.

### Terminal 2: publicar o contrato e subir a API

```powershell
cd contracts
```

```powershell
npm run deploy:local
```

Ele imprime duas linhas, `CONTRACT_ADDRESS=...` e `CONTRACT_DEPLOY_BLOCK=...`. Agora configure a API:

```powershell
cd ..\api
```

```powershell
npm install
```

```powershell
npm run setup
```

Abra o `api/.env` e preencha:

```env
REDE=hardhat-local
RPC_URL=http://127.0.0.1:8545
CONTRACT_ADDRESS=<o endereço que o deploy imprimiu>
CONTRACT_DEPLOY_BLOCK=<o bloco que o deploy imprimiu>
MINTER_PRIVATE_KEY=<a Private Key da Account #0 do Terminal 1>
EXPLORER_TX_URL=
```

```powershell
npm run dev
```

> Dica: se você alterna entre local e Base Sepolia, guarde cada versão num arquivo (`.env.hardhat-local`, `.env.base-sepolia`) e copie a que quiser por cima do `.env`. Todos os `.env.*` já são ignorados pelo Git.
>
> ```powershell
> Copy-Item .env.hardhat-local .env -Force
> ```

Se reiniciar o `npm run node`, a rede local começa do zero: rode o `deploy:local` de novo e atualize `CONTRACT_ADDRESS`. Apague também a pasta `api/.pgdata` para o banco não lembrar de transações que não existem mais.

---

## 6. Modo C: Base Sepolia (rede de teste pública)

### 6.1 Contas que você precisa

| Conta | Para quê | Link |
|---|---|---|
| **Alchemy** (grátis) | URL de RPC da Base Sepolia e faucet | https://dashboard.alchemy.com/signup |
| **Faucet de ETH de teste** | gás para publicar o contrato e emitir cotas | https://www.alchemy.com/faucets/base-sepolia ou https://portal.cdp.coinbase.com/products/faucet |
| **BaseScan** (não precisa de conta) | ver as transações | https://sepolia.basescan.org |

Sem Alchemy, dá para usar o RPC público `https://sepolia.base.org`, mas ele tem limite de pedidos mais baixo.

### 6.2 Pegar a URL de RPC na Alchemy

1. Entre em https://dashboard.alchemy.com e clique em **Create new app**.
2. Escolha a rede **Base** → **Base Sepolia**.
3. Em **Endpoints**, copie a URL HTTPS. Ela tem o formato `https://base-sepolia.g.alchemy.com/v2/SUA_CHAVE`.

### 6.3 Criar a carteira do servidor

Essa carteira publica o contrato e emite as cotas. O script grava a chave em `contracts/.env` sem mostrá-la na tela, e mostra só o endereço público.

```powershell
cd contracts
```

```powershell
npm install
```

```powershell
npm run gerar-carteira
```

Abra o `contracts/.env` e preencha a RPC:

```env
BASE_SEPOLIA_RPC_URL=https://base-sepolia.g.alchemy.com/v2/SUA_CHAVE
DEPLOYER_PRIVATE_KEY=<já preenchido pelo gerar-carteira>
MINTER_ADDRESS=
```

### 6.4 Colocar ETH de teste

Cole o **endereço público** que o `gerar-carteira` mostrou num dos faucets da tabela acima. Uns **0,01 ETH** de teste bastam para muitas demos. Confira o saldo em `https://sepolia.basescan.org/address/SEU_ENDERECO`.

### 6.5 Publicar o contrato

```powershell
npm run deploy:base-sepolia
```

Ele imprime `CONTRACT_ADDRESS`, `CONTRACT_DEPLOY_BLOCK` e o link do contrato no BaseScan.

### 6.6 Configurar a API

```powershell
cd ..\api
```

```powershell
npm install
```

```powershell
npm run setup
```

No `api/.env`:

```env
REDE=base-sepolia
RPC_URL=https://base-sepolia.g.alchemy.com/v2/SUA_CHAVE
CONTRACT_ADDRESS=<do deploy>
CONTRACT_DEPLOY_BLOCK=<do deploy>
MINTER_PRIVATE_KEY=<o mesmo valor de DEPLOYER_PRIVATE_KEY do contracts/.env>
EXPLORER_TX_URL=https://sepolia.basescan.org/tx/
```

```powershell
npm run dev
```

`GET /saude` mostra o saldo de gás da carteira do servidor. Abaixo de `GAS_BLOQUEIO_WEI`, a API para de aceitar novos Pix e resgates.

> 🔐 Guarde uma cópia do `contracts/.env` e da `WALLET_ENCRYPTION_KEY` num gerenciador de senhas. Sem a `WALLET_ENCRYPTION_KEY`, as carteiras dos usuários gravadas no banco não podem mais ser abertas.

---

## 7. Banco Postgres de verdade (opcional)

Sem `DATABASE_URL`, a API usa o PGlite gravando em `api/.pgdata`. Para usar um Postgres hospedado:

1. Crie uma conta grátis no **Neon**: https://neon.tech (ou **Supabase**: https://supabase.com).
2. Crie um projeto e copie a *connection string*.
3. No `api/.env`:

```env
# cole a connection string do Neon/Supabase (termina com ?sslmode=require)
DATABASE_URL=postgres://...
```

O schema (`api/src/schema.sql`) é aplicado sozinho quando a API sobe.

### Publicar a API (opcional)

No **Render** (https://render.com): crie um *Web Service* apontando para este repositório, com *Root Directory* `api`, *Build Command* `npm install` e *Start Command* `npm start`. Copie as variáveis do seu `.env` para o painel **Environment**, com estas diferenças:

- gere `PIX_WEBHOOK_SECRET` e `WALLET_ENCRYPTION_KEY` **novos** (não reaproveite os locais);
- `TRUST_PROXY=1`;
- `CORS_ORIGIN`, `WEBAUTHN_RP_ID` e `WEBAUTHN_ORIGENS` com o domínio do site.

Para gerar um segredo de 64 caracteres hex:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 8. Todas as variáveis do `api/.env`

| Variável | Padrão | O que faz |
|---|---|---|
| `PORT` | `3001` | Porta da API |
| `CORS_ORIGIN` | `http://localhost:3000` | Site que pode chamar a API |
| `DATABASE_URL` | vazio | Vazio = PGlite local. Preenchido = Postgres (Neon/Supabase) |
| `PGLITE_DIR` | `./.pgdata` | Pasta do banco embutido |
| `PIX_WEBHOOK_SECRET` | gerado pelo `setup` | Segredo HMAC-SHA256 dos avisos do Pix |
| `WALLET_ENCRYPTION_KEY` | gerado pelo `setup` | Chave AES-256 (64 hex) que cifra as carteiras dos usuários |
| `REDE` | `base-sepolia` | Nome da rede (aparece no `/saude`) |
| `RPC_URL` | vazio | Vazio = rede falsa em memória |
| `CONTRACT_ADDRESS` | vazio | Endereço do `CotaFundo` |
| `CONTRACT_DEPLOY_BLOCK` | `0` | Bloco do deploy (a leitura de eventos começa nele) |
| `MINTER_PRIVATE_KEY` | vazio | Chave da carteira do servidor (emite cotas e paga o gás) |
| `EXPLORER_TX_URL` | BaseScan | Prefixo do link do comprovante |
| `DEMO_SIMULADOR` | `true` | Liga as rotas `/demo/...` (simulador do Pix) |
| `WORKER_EMBUTIDO` | `true` | Roda o worker no mesmo processo. `false` = rode `npm run worker` à parte |
| `LOGIN_CODIGO_NA_TELA` | vazio (= `DEMO_SIMULADOR`) | Devolve o código de login na resposta (não há envio de e-mail) |
| `WEBAUTHN_RP_ID` | `localhost` | Domínio da passkey, sem `https` e sem porta |
| `WEBAUTHN_ORIGENS` | vazio (= `CORS_ORIGIN`) | Origens aceitas pela passkey, separadas por vírgula |
| `GAS_MINIMO_WEI` | `20000000000000` | Abaixo disso, `/saude` mostra alerta |
| `GAS_BLOQUEIO_WEI` | `5000000000000` | Abaixo disso, recusa novos Pix e resgates |
| `LOGS` | `on` | `off` = sem logs no console |
| `TRUST_PROXY` | vazio | `1` atrás de proxy (Render/Vercel) |
| `LIMITES` | `on` | `off` desliga os limites de pedidos (só teste de carga) |
| `LIMITE_DIARIO_INVESTIMENTO_CENTAVOS` | `1000000` | R$ 10.000/dia por pessoa |
| `LIMITE_DIARIO_RESGATE_CENTAVOS` | `500000` | R$ 5.000/dia por pessoa |

Variáveis do `contracts/.env` (só para o deploy na Base Sepolia): `BASE_SEPOLIA_RPC_URL`, `DEPLOYER_PRIVATE_KEY` e `MINTER_ADDRESS` (opcional; vazio = a própria carteira do deploy).

---

## 9. Testes automáticos

### API (rede falsa + PGlite, não precisa configurar nada)

```powershell
cd api
```

```powershell
npm test
```

Checagem de tipos:

```powershell
npm run typecheck
```

Para testar concorrência num Postgres real (⚠️ **apaga o schema `public`** desse banco, use um banco descartável):

```powershell
$env:TEST_DATABASE_URL = "postgres://..."; npm test
```

### Contrato

```powershell
cd contracts
```

```powershell
npm test
```

---

## 10. Testar a jornada na mão (PowerShell)

Com a API rodando (qualquer modo), abra outro terminal. Cada bloco é um comando: cole, aperte Enter e espere terminar.

```powershell
$api = "http://localhost:3001"
```

**Login** (passo 1: pede o código; na demo ele vem em `codigo_demo`):

```powershell
$login = Invoke-RestMethod -Method Post -Uri "$api/login" -ContentType "application/json" -Body (@{ email = "teste@exemplo.com" } | ConvertTo-Json)
```

**Login** (passo 2: confere o código e recebe o token):

```powershell
$sessao = Invoke-RestMethod -Method Post -Uri "$api/login/verificar" -ContentType "application/json" -Body (@{ desafio_id = $login.desafio_id; codigo = $login.codigo_demo } | ConvertTo-Json)
```

```powershell
$h = @{ Authorization = "Bearer $($sessao.token)" }
```

**Criar o Pix** de 1 cota (R$ 10,00):

```powershell
$pix = Invoke-RestMethod -Method Post -Uri "$api/cobrancas" -Headers $h -ContentType "application/json" -Body (@{ valor_centavos = 1000 } | ConvertTo-Json)
```

**Pagar com o simulador:**

```powershell
Invoke-RestMethod -Method Post -Uri "$api/demo/pix/$($pix.txid)/pagar" -Headers $h -ContentType "application/json" -Body (@{ cenario = "normal" } | ConvertTo-Json)
```

**Ver o estado** (espere uns 5 segundos; deve chegar em `EMISSAO_CONFIRMADA` com recibo):

```powershell
Invoke-RestMethod -Uri "$api/cobrancas/$($pix.txid)" -Headers $h
```

**Ver a carteira:**

```powershell
Invoke-RestMethod -Uri "$api/carteira" -Headers $h
```

**Linha do tempo** (prova de que nada duplicou):

```powershell
Invoke-RestMethod -Uri "$api/cobrancas/$($pix.txid)/linha-do-tempo" -Headers $h | ConvertTo-Json -Depth 6
```

### Cenários de ataque

Crie um Pix novo (comando "Criar o Pix" acima) e troque o `cenario` no comando de pagar por um destes:

| Cenário | O que simula | Resultado esperado |
|---|---|---|
| `normal` | Pagamento comum | 1 emissão |
| `duplicado` | O banco manda o mesmo aviso duas vezes | 1 emissão |
| `rajada` | 10 avisos ao mesmo tempo | 1 emissão |
| `assinatura_falsa` | Aviso com HMAC errado | Recusado, cobrança não muda |
| `replay` | Aviso antigo reenviado | Recusado |
| `valor_errado` | Pagou valor diferente | Nenhuma cota, devolução registrada |
| `vencida` | Pago depois do vencimento | Nenhuma cota, devolução registrada |

### Resgate

Peça o resgate de 1 cota (devolve a mensagem em português que será assinada):

```powershell
$res = Invoke-RestMethod -Method Post -Uri "$api/resgates" -Headers $h -ContentType "application/json" -Body (@{ cotas = 1 } | ConvertTo-Json)
```

```powershell
$res.mensagem_para_assinar
```

Confirme (a carteira assina em EIP-712 e o back-end paga o gás):

```powershell
Invoke-RestMethod -Method Post -Uri "$api/resgates/$($res.id)/confirmar" -Headers $h
```

```powershell
Invoke-RestMethod -Uri "$api/resgates/$($res.id)" -Headers $h | ConvertTo-Json -Depth 6
```

Extrato da custódia simulada:

```powershell
Invoke-RestMethod -Uri "$api/demo/custodia" -Headers $h | ConvertTo-Json -Depth 6
```

---

## 11. Problemas comuns

| Sintoma | Causa e solução |
|---|---|
| `SyntaxError` ou erro ao importar `.ts` | Node antigo. Instale o 22.18+ |
| `429 Too Many Requests` | Bateu num limite de pedidos. Espere o tempo do `Retry-After` ou use `LIMITES=off` só em teste local |
| `503` ao criar Pix | Pouco ETH na carteira do servidor. Pegue mais no faucet |
| `Deployer sem ETH` no deploy | A carteira do `contracts/.env` está sem saldo na Base Sepolia |
| Emissão presa em `EMISSAO_ATRASADA` no modo local | O nó Hardhat foi reiniciado. Rode o `deploy:local` de novo, atualize `CONTRACT_ADDRESS` e apague `api/.pgdata` |
| `nonce too low` | Outra cópia da API ou do worker usa a mesma carteira. Deixe só uma rodando |
| Passkey não funciona | `WEBAUTHN_RP_ID` e `WEBAUTHN_ORIGENS` precisam bater com o domínio do site |
| Commit bloqueado pelo hook | O verificador achou um segredo ou `.env`. Tire o arquivo do commit |

---

# Referência técnica

### Contrato (`contracts/`)
`CotaFundo.sol`: ERC-20 OpenZeppelin com cotas inteiras. Só o back-end (`MINTER_ROLE`) emite, e `pagamentoProcessado[paymentId]` impede que um Pix emita duas vezes. O resgate exige a assinatura do titular sobre uma mensagem em português (EIP-712, com nonce e prazo). Qualquer um pode enviar a transação, então o back-end paga o gás.

```powershell
cd contracts
npm install
npm test               # 12 testes
npm run node           # blockchain local (deixe aberto)
npm run deploy:local   # em outro terminal: imprime CONTRACT_ADDRESS e CONTRACT_DEPLOY_BLOCK
```
Para a Base Sepolia, preencha `contracts/.env` (veja `.env.example`) e rode `npm run deploy:base-sepolia`.

### Rotas
| Rota | O que faz |
|---|---|
| `GET /saude` | Banco, rede e saldo de gás da carteira do servidor, com `alerta` quando está acabando. |
| `POST /login` `{email}` | Passo 1: gera um código de 6 dígitos (vale 5 min). **Não devolve token.** Na demo (`LOGIN_CODIGO_NA_TELA`) o código vem em `codigo_demo`, porque não há envio de e-mail de verdade. |
| `POST /login/verificar` `{desafio_id, codigo}` | Passo 2: confere o código (uso único, 5 tentativas) e devolve `token`. Na primeira vez cria a carteira em segundo plano. |
| `POST /login/passkey/opcoes` → `POST /login/passkey/verificar` `{desafio_id, resposta}` | Entrar com Face ID/digital, sem e-mail. `opcoes` vai para `navigator.credentials.get()` (no front, `@simplewebauthn/browser`). |
| `POST /passkeys/opcoes` → `POST /passkeys` `{desafio_id, resposta}` | Já logado: cadastrar a passkey do aparelho. `opcoes` vai para `navigator.credentials.create()`. |
| `GET /cobrancas/:txid/linha-do-tempo` | Tudo o que aconteceu com o Pix, em ordem, com milissegundos, e um `resumo` (avisos recebidos × aceitos × emissões). Feito para mostrar no vídeo que nada duplicou. |
| `GET /resgates/:id/linha-do-tempo` | O mesmo para um resgate. |
| `POST /cobrancas` `{valor_centavos}` | Cria o Pix (1 cota = R$ 10,00, vence em 10 min). Cronômetro começa aqui. |
| `GET /cobrancas/:txid` | Estado, mensagem em português, etapa (1–4) e recibo (só quando confirmado). |
| `POST /webhooks/pix` | Aviso do banco. Cabeçalhos `X-Pix-Timestamp` e `X-Pix-Assinatura` = HMAC-SHA256(`timestamp.corpo`). |
| `POST /demo/pix/:txid/pagar` `{cenario}` | Simulador: `normal`, `duplicado`, `rajada`, `assinatura_falsa`, `replay`, `valor_errado`, `vencida`. |
| `GET /carteira` | Cotas que a pessoa tem (lidas do contrato), quantas pode resgatar agora e o histórico de investimentos e resgates. |
| `POST /resgates` `{cotas}` | Passo 1 do resgate: devolve `mensagem_para_assinar` em português (cotas, valor, e-mail, validade de 10 min). Nada é queimado ainda. |
| `POST /resgates/:id/confirmar` | Passo 2: a carteira da pessoa assina a mensagem (EIP-712), o back-end envia e paga o gás. Confirmar duas vezes não queima duas vezes. |
| `GET /resgates/:id` | Estado do resgate; recibo só em `CONFIRMADO`. O campo `pagamento` (`EM_VERIFICACAO`, `PAGA_SIMULADA` ou `RECUSADA`) traz as 8 checagens do verificador. |
| `GET /demo/custodia` | Extrato da conta de custódia simulada (saldo, movimentos) e ordens de pagamento do verificador. |

Estados do resgate: `AGUARDANDO_CONFIRMACAO → ENVIADO → CONFIRMADO`, ou `FALHOU` (as cotas continuam com a pessoa) e `EXPIRADO`. O depósito via Pix do valor resgatado é simulado. O link `comprovante_url` só aparece na Base Sepolia; na rede falsa e na blockchain local ele vem `null`.

### Login e segurança da conta
- **Código de 6 dígitos:** só saber o e-mail de alguém não dá acesso à conta. O código vale 5 min e uma vez só, aceita até 5 tentativas e tem limite de 5 códigos por e-mail a cada 15 min. No banco fica só um HMAC do código, não o código.
- **Passkey (WebAuthn):** depois do primeiro login, a pessoa cadastra o Face ID ou a digital e passa a entrar sem e-mail. A chave privada nunca sai do aparelho; o servidor guarda só a pública. O servidor recusa: passkey falsificada, resposta vinda de site falso (phishing), resposta reaproveitada, desafio vencido e aparelho clonado (contador que volta para trás). Configure `WEBAUTHN_RP_ID` (domínio do site) e `WEBAUTHN_ORIGENS`.
- **Limitação da demo:** não enviamos e-mail de verdade. Em produção, `LOGIN_CODIGO_NA_TELA=false` e o código iria por um provedor de e-mail.

### Proteção da demo pública
**Limites de pedidos** (por IP e por pessoa). Uma pessoa de verdade nunca esbarra neles, mas um script em loop para logo. Passou do limite: `429` com `Retry-After` e mensagem em português.

| O quê | Por IP | Por pessoa |
|---|---|---|
| Qualquer rota (menos o webhook do banco) | 300/min | — |
| Pedir código de login | 10 a cada 15 min | 5 por e-mail a cada 15 min |
| Conferir código / passkey | 30 a cada 15 min | 5 tentativas por código |
| Criar Pix | 20/h | 10/h |
| Simulador do Pix | 40/h | 20/h |
| Resgate | 20/h | 10/h |

Os limites ficam em memória (um processo só). Com várias instâncias, a troca seria por Redis. Atrás do proxy do Render, use `TRUST_PROXY=1`, senão todo mundo aparece com o mesmo IP.

**Guarda de gás.** Se o ETH da carteira do servidor cair abaixo de `GAS_BLOQUEIO_WEI`, a API recusa **novos** Pix e resgates com `503` e uma mensagem sem jargão. Os Pix que **já foram pagos** continuam sendo emitidos com a reserva que sobrou. Ninguém paga e fica sem cota.

**Fila única da carteira do servidor.** Emissões (worker) e resgates (API) usam a mesma carteira. Se duas transações fossem montadas ao mesmo tempo, pegariam o mesmo número de sequência (nonce) e uma seria recusada. Por isso preparar → gravar o hash → transmitir roda em fila (`db.comTrava`). No Postgres, a fila usa `pg_advisory_xact_lock`, que vale até com a API e o worker em processos separados e funciona atrás do pooler do Neon. A API também guarda o próximo nonce na memória, porque o RPC às vezes devolve um valor atrasado logo depois de um envio. E só aceita "transação já conhecida" se a rede conhece aquele hash exato. Testado na Base Sepolia: uma emissão e um resgate disparados no mesmo instante saíram com nonces 6 e 7, os dois com sucesso.

### Limite diário de movimentação
Cada pessoa pode investir até **R$ 10.000 por dia** e resgatar até **R$ 5.000 por dia**. O dia é o de São Paulo e o limite renova à meia-noite. Valores configuráveis: `LIMITE_DIARIO_INVESTIMENTO_CENTAVOS` e `LIMITE_DIARIO_RESGATE_CENTAVOS`.
- **O que conta:** Pix pagos ou ainda válidos, e resgates em andamento, confirmados ou aguardando confirmação.
- **O que não conta:** Pix vencido, Pix com valor errado (foi devolvido) e pedido de resgate expirado.
- **Ao mesmo tempo:** dois pedidos simultâneos não furam o limite juntos, porque a conta da pessoa fica travada enquanto o limite é conferido.
- **Mensagem clara:** "Seu limite diário de investimento é R$ 10.000,00. Hoje você ainda pode investir R$ 4.000,00."
- **Na carteira:** `GET /carteira` mostra `limites_hoje` (limite, usado e disponível).

Em produção, o mesmo limite iria **também no contrato**, numa conta inteligente controlada pela passkey. Assim nem o servidor conseguiria passar dele.

### Conta de custódia e verificador de resgates (a ponte com o dinheiro fora da rede)
O dinheiro em reais fica numa **conta de custódia simulada**: um extrato com entradas e saídas, na tabela `custodia_movimentos`.
- **Pix aceito:** vira uma entrada, na **mesma transação do banco** que confirma o pagamento.
- **Devolução:** vira uma entrada e uma saída.
- **Resgate:** vira uma saída, mas **só depois do verificador**.

O **verificador** (`api/src/verificador.ts`) não confia no nosso banco: ele lê a **prova na rede**, o recibo e o evento `CotaResgatada`. O pagamento só é liberado se **todas** estas regras passarem. Mesmas entradas, mesma decisão:

| # | Regra | Como confere |
|---|---|---|
| 1 | Transação confirmada no contrato oficial | Status do recibo e endereço de quem emitiu o evento |
| 2 | Exatamente um resgate na transação | Conta os eventos `CotaResgatada` |
| 3 | É a pessoa dona do pedido (**cotista certo**) | Titular do evento = carteira da pessoa |
| 4 | A assinatura confere com a titular | Refaz a verificação EIP-712 fora do contrato |
| 5 | Quantidade e mensagem são as do pedido | Compara o evento com o pedido gravado |
| 6 | **Cotista elegível** | Conta ativa (não bloqueada) e não resgata mais do que recebeu |
| 7 | **Valor pela cota vigente** | Valor da cota (tabela `valor_cota`) na **hora do bloco** × quantidade |
| 8 | Saldo na custódia | Entradas − saídas ≥ pagamento |

- **Aprovado:** a ordem `PAGA_SIMULADA` e a saída da custódia são gravadas **juntas**.
- **Reprovado:** a ordem fica `RECUSADA`, nenhum real sai, e a pessoa vê "pagamento retido para análise".
- **Rede fora do ar na conferência:** não paga e não recusa; tenta de novo.
- **Idempotente:** uma ordem por resgate e por transação (`UNIQUE`). Conferir de novo, consultar várias vezes ou rodar a varredura nunca paga duas vezes.
- **Recuperação:** se o servidor cair entre a queima das cotas e o pagamento, o worker varre a cada 5 s os resgates confirmados sem ordem.
- **Trilha de auditoria:** cada ordem guarda as 8 checagens com o detalhe. A linha do tempo do resgate mostra `VERIFICACAO_NA_REDE` e `PAGAMENTO_LIBERADO_SIMULADO` (ou `PAGAMENTO_RETIDO`). O extrato fica em `GET /demo/custodia`.

### O que é atômico, e o que não é
Pix e blockchain **não compartilham uma transação**. Não existe "commit" que valha nos dois ao mesmo tempo. Por isso separamos assim:

| Junto, numa transação só do Postgres (tudo ou nada) | Não é atômico, e por isso é reconciliado |
|---|---|
| Aviso do banco registrado + cobrança paga + tarefa de emissão na outbox + entrada na custódia | Emissão das cotas na rede (o worker tenta, confere e tenta de novo) |
| Devolução + entrada e saída na custódia | Queima das cotas no resgate (a transação na rede) |
| Ordem de pagamento do resgate + saída da custódia | O "Pix de saída" em si (simulado) |
| Pedido de resgate + conferência do limite diário | |

Como as duas pontas se reencontram:
- **Emissão:** o hash é gravado antes de transmitir. Ao recomeçar, o worker pergunta à rede pelo hash e pelo `pagamentoProcessado`, e só emite de novo se as duas respostas forem "não".
- **Resgate:** a queima acontece primeiro. O pagamento só sai depois que o verificador vê a queima confirmada na rede. Se algo cair no meio, a varredura termina o serviço.

Na rede, o contrato garante a sua parte: **emissão única por Pix** e **resgate só com a assinatura do titular**. A **liquidação atômica de verdade** (cotas e reais tokenizados trocando de mãos na mesma transação da rede) é o próximo passo e não está implementada.

### Perda de acesso
| Situação | O que acontece |
|---|---|
| Perdeu ou trocou o celular (a passkey sumiu) | Entra com o **código de 6 dígitos** no e-mail e cadastra uma passkey nova no aparelho novo. As cotas não se perdem, porque a carteira não fica no celular. |
| Esqueceu a senha | Não existe senha. |
| Perdeu o acesso ao **e-mail** | **Limitação desta versão:** não há recuperação automática. Em produção seria atendimento com verificação de identidade, ou guardiões numa conta inteligente. |
| Alguém roubou o celular | Sem o rosto ou a digital, a passkey não funciona. Pelo código, precisa do e-mail. Os limites diários reduzem o estrago. |
| O servidor perdeu o banco | As cotas continuam na rede, no endereço da pessoa. Mas, como a chave da carteira fica cifrada no servidor, **o backup do banco e da `WALLET_ENCRYPTION_KEY` é essencial**. É o custo da custódia no servidor, explicado abaixo. |

### Custódia da carteira (por que o servidor guarda a chave nesta versão)
Hoje a carteira de cada pessoa é criada pelo servidor e a chave fica **cifrada (AES-256-GCM)** no banco, com a chave de cifra só no ambiente do servidor. É custódia pelo servidor, como num banco ou numa corretora, e foi a escolha para a jornada caber em menos de 60 s sem a pessoa instalar nada.

O que já limita esse poder:
- **Ninguém resgata sem autorização registrada:** o contrato só queima cotas com uma assinatura EIP-712 sobre a mensagem em português, e essa mensagem fica gravada na rede.
- **O servidor só emite cotas para pagamentos confirmados** (`MINTER_ROLE` e `pagamentoProcessado`).
- **A passkey protege o acesso à conta**, mas não controla a carteira.

Como seria em produção: a passkey passaria a controlar a carteira (carteira inteligente ERC-4337 com validação de assinatura P-256 / RIP-7212, ou um provedor de carteira embutida). O servidor deixaria de ter a chave: a pessoa assinaria o resgate com o rosto ou a digital, e o servidor só pagaria o gás (paymaster).

### Logs e linha do tempo
Cada passo importante gera **uma linha JSON no console** e uma linha na tabela `eventos`, com o `txid` (ou o id do resgate):
- `COBRANCA_CRIADA`
- `WEBHOOK` (com o resultado: aceito, ignorado ou repetido)
- `EMISSAO_ENVIADA`
- `EMISSAO_ATRASADA`
- `RECONCILIACAO`
- `EMISSAO_CONFIRMADA` (com `duracao_ms`)
- `RESGATE_*`

Para filtrar no console: `npm run dev | Select-String <txid>`. A rota `/cobrancas/:txid/linha-do-tempo` mostra a mesma coisa organizada. Webhooks com assinatura inválida não entram na linha do tempo, para um golpista não sujar o histórico de ninguém; eles ficam em `webhooks_rejeitados`.

`GET /saude` mostra o saldo de ETH da carteira do servidor. Abaixo de `GAS_MINIMO_WEI`, ela devolve um `alerta` e o console avisa a cada 5 minutos.

### Estados da cobrança
`COBRANCA_CRIADA → PAGAMENTO_CONFIRMADO → EMISSAO_ENVIADA → EMISSAO_CONFIRMADA`
Falhas: `VENCIDA` · `VALOR_DIVERGENTE` · `EMISSAO_ATRASADA` (rede instável, o sistema tenta de novo) · `EMISSAO_FALHOU` (após 10 tentativas, precisa de uma pessoa).
O recibo só aparece em `EMISSAO_CONFIRMADA`.

**Devolução: dinheiro que entrou mas não pode virar cota.** Valor diferente do combinado, ou Pix pago depois do vencimento: nenhuma cota é emitida, e na mesma transação do banco fica registrada uma devolução do valor que **realmente** entrou (tabela `devolucoes`, no máximo uma por Pix). A resposta de `GET /cobrancas/:txid` traz o campo `devolucao` e uma mensagem que diz o que aconteceu, por exemplo: "Recebemos R$ 99,00, mas o combinado era R$ 100,00. Nenhuma cota foi emitida e devolvemos R$ 99,00 para a conta de onde o Pix saiu." Nesta demo **a devolução é simulada**, e a resposta diz isso (`aviso`).

**"Vencida" na tela não é a palavra final.** Se alguém abre o Pix depois do vencimento, a tela mostra `VENCIDA`, mas quem decide é o aviso do banco. Se o aviso chega atrasado dizendo que o pagamento foi **antes** do vencimento, as cotas saem normalmente. Se foi depois, o dinheiro é devolvido. Antes dessa correção, esse aviso atrasado era ignorado em silêncio.

### Como garantimos que não duplica (4 travas)
1. Id do evento é `PRIMARY KEY` em `webhooks_recebidos`: o mesmo aviso é ignorado.
2. A cobrança é travada (`FOR UPDATE`) e só sai de `COBRANCA_CRIADA` uma vez.
3. `outbox.txid` é `UNIQUE`: no máximo uma tarefa de emissão por Pix.
4. O contrato guarda `pagamentoProcessado[paymentId]` e reverte se repetir.

Webhooks com assinatura falsa, replay ou formato inválido vão para `webhooks_rejeitados` e **nunca** alteram uma cobrança.

### Reconciliação
Pix e blockchain não são uma transação única. O banco é a fonte da verdade do pagamento; a rede é conferida até bater. O worker:
1. assina a transação, **grava o hash** e só então transmite;
2. ao (re)começar uma tarefa, primeiro pergunta à rede: o hash gravado confirmou? o contrato já processou esse `paymentId`?
3. só emite se as duas respostas forem "não". Tarefas presas por um worker que caiu são retomadas após 60 s.

### Testes (`npm test`)
Caminho feliz · webhook duplicado · 10 webhooks simultâneos · assinatura falsa · replay · valor divergente · vencida · queda antes e depois de transmitir · contrato já processado · rede fora do ar · fora de ordem · txid inexistente/malformado.
Resgate: caminho feliz · confirmar duas vezes ao mesmo tempo · saldo insuficiente · pedido expirado · rede fora do ar · resgate de outra pessoa (404) · cotas já em resgate.
Login: código certo/errado · uso único · bloqueio após 5 erros · expiração · limite por e-mail · código de outro desafio.
Passkey (com um autenticador WebAuthn em software, sem navegador): cadastro e login · chave falsificada · site falso (phishing) · resposta reaproveitada · desafio vencido · cadastro na conta dos outros · aparelho clonado.
Linha do tempo e `/saude`: rajada com 10 avisos = 1 emissão · atraso e recuperação · alerta de gás.
Custódia e verificador: Pix entra e resgate verificado sai · idempotência (conferir várias vezes ou varrer não paga duas vezes) · queda depois da queima, com a varredura terminando o pagamento · pagamento retido quando: evento de outra carteira, quantidade ou mensagem adulterada, valor fora da cota vigente, cota que mudou antes do bloco, conta bloqueada, custódia sem saldo, evento de outro contrato · rede fora do ar na conferência · extrato sem lançamento duplicado.
Limite diário: até o limite e a mensagem com quanto sobra · Pix vencido ou devolvido não consome · renova no dia seguinte · dois pedidos simultâneos não furam · limite de resgate e carteira · pedido expirado devolve o limite.
Devoluções: valor diferente · pago depois do vencimento · tela "vencida" mas pago a tempo (emite) · tela "vencida" e pago depois (devolve) · aviso repetido não devolve duas vezes · Pix certo não devolve.
Proteções (por HTTP de verdade): login em loop barrado no 11º pedido · limite de Pix por pessoa · limite do simulador · gás crítico recusa novos Pix mas honra os já pagos · fila única: emissões e resgates simultâneos com zero sobreposição. O teste da fila foi conferido com a fila desligada, e aí ele acusa o problema.

Para testar concorrência em Postgres real: `TEST_DATABASE_URL=postgres://... npm test` (**apaga o schema `public`** desse banco).

