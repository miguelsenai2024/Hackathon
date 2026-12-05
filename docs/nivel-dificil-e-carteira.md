# Nível difícil: o que já existe e o caminho para a carteira do usuário

Revisão feita em 05/12/2026 sobre o código local (base `5e7b4cc` + ajustes desta revisão), comparando com o [enunciado do Desafio 08](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf?v=3#page=22) e com o [guia oficial](https://hacklabglina.com/assets/recursos/08-guia.md). Uma função só foi considerada pronta quando o código e um teste a confirmam. O README sozinho não bastou.

## 1. Situação frente ao enunciado

| Item do enunciado | Situação | Onde está a prova |
| --- | --- | --- |
| Login por e-mail ou passkey, sem frase de recuperação | **Existe** | `api/src/login.ts`, `api/src/passkeys.ts`, testes `login.test.ts` e `passkeys.test.ts` |
| Carteira em segundo plano | **Existe, mas custodiada pelo servidor** | `cripto.ts` cria a EOA no primeiro login e o banco guarda a chave cifrada (AES-256-GCM). A pessoa não controla a chave |
| Pix simulado com webhook idempotente | **Existe** | HMAC + janela anti-replay, trava por cobrança, outbox `UNIQUE(txid)`, `pagamentoProcessado` no contrato. Testes `pagamentos.test.ts` e `protecoes.test.ts` |
| Mensagem em português antes da assinatura | **Existe** | Texto EIP-712 com quantidade, valor e destino. Mas quem assina é o servidor, depois do "Li e autorizo" |
| Recibo com valor, cotas e onde conferir | **Existe** | Recibo com hash e QR. A verificação no navegador lê a rede direto |
| Falhas: pagamento não confirmado, rede indisponível, webhook repetido | **Existe** | Testes E2, G1, D1/D2, `pagamentos.test.ts`. Teste manual desta revisão: RPC fora do ar fica em `EMISSAO_ATRASADA`, nunca vira sucesso |
| **Difícil · limites** | **Existe** | Limite diário por pessoa (R$ 10.000 investir, R$ 5.000 resgatar, dia de São Paulo) em `pagamentos.ts:164` e `resgates.ts:114`, teste `limites-diarios.test.ts`. Também há limite de pedidos por IP e usuário (`limites.ts`) |
| **Difícil · ponte com a custódia (pagamento só após validação on-chain)** | **Existe** | `verificador.ts`: 8 checagens na prova on-chain antes de liberar o Pix de saída simulado. A ordem e a saída da custódia ficam na mesma transação do banco, e `ordens_pagamento` guarda cada checagem (trilha de auditoria). Testes `custodia.test.ts` |
| **Difícil · recuperação de acesso** | **Parcial** | O acesso à conta se recupera por e-mail. A carteira "se recupera" porque o servidor tem a chave, o que é o oposto de controle pelo usuário. Não há guardiões |
| **Difícil · liquidação atômica com testes de concorrência** | **Parcial (tratado como extra)** | Concorrência testada: rajada de 10 avisos, fila única do nonce, logins simultâneos (D3). Cada lado é atômico (banco numa transação, rede numa transação), mas Pix e blockchain não fecham numa transação única. O elo é a reconciliação |
| Usuário no controle da carteira | **Falta** | Ver seção 2 |

### Achados desta revisão

- **"Entrar sem conta" travava.** No servidor, o primeiro acesso emitia 3 cotas na rede antes de responder, esperando até 30 s por emissão. Também marcava a cobrança como confirmada sem conferir o resultado da rede. Sem gás, o login falhava. O histórico agora entra pela outbox e o worker o emite como qualquer Pix. Testes D1 a D3 em `api/test/demo-login.test.ts`.
- **O front-end esperava sem limite.** As chamadas agora têm tempo máximo. O "Entrar sem conta" espera até 10 s e abre a demo local com uma faixa fixa "Demo simulada · sem registro na blockchain". A demo local não inventa mais hashes de transação e a Transparência não acusa divergência falsa.
- **Conta de visitante compartilhada.** Todo mundo que entra sem conta usa a mesma conta `visitante@glina.demo`. Duas pessoas da banca ao mesmo tempo veem e resgatam as cotas uma da outra. Não foi alterado: decisão da equipe.
- **Divergência de lastro observada pelo João (77 na rede × 83 no registro em 04/12).** A origem não foi confirmada. Uma hipótese a checar é o caminho antigo do histórico de visitante, que marcava `EMISSAO_CONFIRMADA` sem olhar o resultado da rede. Para confirmar, compare em modo leitura as cobranças `EMISSAO_CONFIRMADA` com os eventos `CotaEmitida` do contrato por `paymentId`.

## 2. Proposta: carteira controlada pelo usuário com passkey

Hoje a passkey prova quem é a pessoa, mas o servidor guarda a chave e assina. O objetivo é que **só o aparelho da pessoa consiga autorizar um resgate**, sem seed phrase e sem ETH na mão dela.

### Peças

1. **Conta inteligente por pessoa, com a passkey como dona.** O endereço é calculado com CREATE2 no cadastro (endereço contrafactual), então as cotas podem ser emitidas para ele antes de a conta existir na rede. A verificação P-256/WebAuthn on-chain usa o precompile RIP-7212 da Base. Opções conhecidas: Coinbase Smart Wallet, Safe com módulo WebAuthn, ou as bibliotecas P256/WebAuthn do OpenZeppelin 5.x. Confira a versão antes de adotar.
2. **Contrato `CotaFundo` v2 aceitando ERC-1271.** O `resgatar` atual só aceita ECDSA de EOA (`ECDSA.tryRecover`). Na v2, use `SignatureChecker.isValidSignatureNow`, que aceita EOA e conta inteligente. O resto do contrato (emissão idempotente, nonce, prazo, mensagem em português) continua igual. A v1 já está publicada e é imutável, então a v2 é um novo deploy.
3. **Assinatura no navegador.** A tela mostra o texto em português e só então chama a passkey, com o desafio WebAuthn igual ao hash EIP-712 do resgate. O servidor recebe uma assinatura que ele **não consegue produzir**.
4. **Gás patrocinado, em duas etapas.**
   - *Etapa 1, sem infraestrutura nova:* o servidor continua como relayer. Ele envia `resgatar(...)` com a assinatura da pessoa e paga o gás, como já faz hoje. Implanta a conta pela factory no primeiro uso. A pessoa nunca vê gás, e o servidor não tem poder de assinar por ela.
   - *Etapa 2, ERC-4337:* bundler + paymaster na Base Sepolia (provedor de paymaster ou um paymaster próprio). A política só patrocina chamadas a `CotaFundo.resgatar` e respeita o limite diário. Isso tira o servidor do caminho crítico de envio.
5. **Recuperação por guardiões.**
   - Primeira linha: passkey sincronizada (iCloud Keychain/Google Password Manager) cobre a troca de celular.
   - Guardiões: 2 de 3 entre (a) uma segunda passkey da própria pessoa, (b) uma pessoa de confiança indicada por ela e (c) a Nexus como guardiã **com atraso de 48 h**, aviso por e-mail e cancelamento por qualquer dona atual. A Nexus sozinha nunca troca a dona.
   - A recuperação troca a dona da conta. As cotas não se movem.
6. **Migração das contas atuais.** O CGLD é um ERC-20 transferível. Para cada usuário existente, o servidor faz uma última `transfer` da EOA custodiada para a conta inteligente. Depois, apaga a chave cifrada daquela EOA. O verificador passa a comparar o titular com o endereço da conta inteligente.

### O que muda no servidor

- Para de criar e cifrar chaves de usuário (`WALLET_ENCRYPTION_KEY` deixa de ser necessária para novos usuários).
- Continua com a chave do minter, só para emitir. Recomendação: mover para um KMS.
- O verificador de resgates continua igual, mas com o titular sendo a conta inteligente.

### Testes a acrescentar

- Contrato v2: resgate com assinatura ERC-1271 válida, inválida, reutilizada (nonce) e vencida. Uma EOA continua funcionando.
- Recuperação: 2 de 3 guardiões trocam a dona. A Nexus sozinha não troca. O atraso de 48 h pode ser cancelado.
- API: o servidor não consegue resgatar sem a assinatura da pessoa (a rota recusa sem assinatura).
- Paymaster (etapa 2): recusa chamada fora da política e acima do limite diário.

### Fora do escopo para fechar a entrega

**Liquidação em uma única transação (extra).** Exigiria o lado em reais na rede, por exemplo um token de liquidação em BRL de teste. O `resgatar` queimaria a cota e pagaria o token na mesma transação (entrega contra pagamento). Com Pix real isso não é possível: Pix e blockchain não compartilham transação. O modelo atual de verificar a prova on-chain, pagar uma vez com `UNIQUE` e reconciliar é o que se aplica ao caso Pix.
