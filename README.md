# Nexus · Cota em 60s

**Hacklab Glina 2026 · Desafio 08 · Do Pix à cota em 60 segundos**

O Cota em 60s usa um gesto conhecido, pagar com Pix, para explicar um primeiro investimento. A pessoa pode entrar sem conta na demo ou usar o login por e-mail, simula um Pix de **R$ 10 por cota** e acompanha a emissão até receber um comprovante verificável na Base Sepolia. A carteira é criada em segundo plano. Para resgatar, a pessoa lê e confirma uma autorização em português.

**[Abrir a plataforma](https://cota-em-60s.vercel.app/)** · **[Abrir o app](https://cota-em-60s.vercel.app/app/)** · **[Assistir ao pitch](https://youtu.be/mzi2dn5prMA)** · **[Assistir à demonstração](https://youtu.be/oTs2j6-LNzU)** · **[Conferir um recibo](https://cota-em-60s.vercel.app/app/?verificar=qVo1e4XrcOdDCJWt0ndIGkmJ5XbTRXF2&tx=0x88a266a41a9d5f92cc6b626a5b33b09d8f289a049c65a935b3cee70bed083bbf)** · **[Ver a prova de lastro](https://cota-em-60s.vercel.app/app/?lastro=1)** · **[Ver o código no GitHub](https://github.com/miguelsenai2024/Hackathon)** <!-- segredo-publico-de-teste -->

> **Ambiente de demonstração.** Pix, devolução, custódia financeira e pagamento de resgate são simulados. Os registros on-chain usam tokens de teste. Quando a API está indisponível e o app oferece o modo de teste local, a jornada é simulada no navegador e não grava transações na blockchain.

## Para a banca

| Critério | Onde conferir |
| --- | --- |
| **Impacto** | [Problema, público e fontes](#problema-e-impacto) |
| **Criatividade** | [Carteira em segundo plano, recibo verificável e transparência](#como-funciona) |
| **Validação** | [Evidência na rede e tempo medido](#evidências-da-demo), [resultados dos testes](#testes) e [limites do protótipo](#escopo-e-viabilidade) |
| **Relevância** | [Roteiro de uso](#experimente-a-demo), [arquitetura](#arquitetura) e [guia oficial do Desafio 08](https://hacklabglina.com/assets/recursos/08-guia.md) |
| **Apresentação** | [Vídeo do pitch no YouTube](https://youtu.be/mzi2dn5prMA) · [Demonstração da plataforma](https://youtu.be/oTs2j6-LNzU) · [Evidências da demo](#evidências-da-demo) · [Documentação Técnica – HackLab Equipe Nexus](docs/Documentacao_Tecnica_HackLab_Equipe_Nexus.pdf)

## Problema e impacto

Quem nunca investiu precisa decidir quanto colocar, entender o que recebeu e saber como resgatar. A primeira experiência fica mais difícil quando também exige instalar uma carteira, guardar uma frase de recuperação e aprender a pagar taxas de rede. A proposta do Nexus é usar o Pix como ponto de partida e mostrar, em português, o que acontece com cada operação.

| Dado | Fonte |
| --- | --- |
| **107,7 milhões de brasileiros de 16 anos ou mais (64%)** estavam no grupo sem investimentos financeiros da pesquisa de 2025. | [ANBIMA e Datafolha, Raio X do Investidor Brasileiro, 9ª ed., p. 21](https://www.anbima.com.br/data/files/BE/05/B0/55/1EABD91008E6DAD9F82BA2A8/Raio-X-do-Investidor-9-edicao.pdf#page=21) |
| **148,13 milhões de pessoas físicas** fizeram ou receberam pelo menos um Pix em dezembro de 2025. | [Banco Central, Relatório de Gestão do Pix 2023–2025, p. 19](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/relatorio_de_gestao_pix/relatorio_gestao_pix_2026.pdf#page=19) |
| Em dezembro de 2025, o uso do Pix alcançava **77% das pessoas de 50 a 59 anos** e **51%** na faixa que o relatório chama de **mais de 60 anos**. | [Banco Central, Relatório de Gestão do Pix 2023–2025, gráfico 2.3.3](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/relatorio_de_gestao_pix/relatorio_gestao_pix_2026.pdf#page=20) |
| **20%** dos entrevistados que nunca investiram apontaram falta de conhecimento como principal barreira. A pesquisa ouviu **995 pessoas** no total em outubro de 2025. | [Serasa e Opinion Box, pesquisa sobre investimentos](https://www.serasa.com.br/imprensa/investidores-resgatam-aplicacoes-pagar-dividas-serasa/) |

O público prioritário é quem já usa Pix e quer entender o primeiro investimento. O enunciado parte do caso de uma pessoa de 55 anos com iPhone e sem carteira cripto. As pesquisas usam bases e faixas etárias diferentes, e o alcance do produto ainda depende de validação com o público. [Enunciado oficial](https://hacklabglina.com/#do-pix-a-cota-em-60-segundos) · [Pesquisa de impacto, metodologia e referências](docs/pesquisa-impacto.md).

## Experimente a demo

1. Abra o [app](https://cota-em-60s.vercel.app/app/) e selecione **Entrar sem conta**. Se aparecer a tela de boas-vindas, clique primeiro em **Começar agora**. Não precisa cadastrar e-mail nem usar dados pessoais.
2. Escolha **Investir**, selecione **R$ 10** e clique em **Continuar** para gerar o Pix. Use **Pagar no app do banco (demo)** e acompanhe o cronômetro até a confirmação.
3. Abra o investimento no **Extrato** para ver o comprovante. Se houver registro na Base Sepolia, use a opção de verificar o recibo ou abra a transação no explorador. Na demo local, o comprovante é apenas simulado.
4. Em **Resgatar**, selecione uma cota, leia a autorização e confirme. Depois, confira no extrato o resgate e o pagamento simulado.
5. Na engrenagem **Configurações**, abra **Bastidores** para acompanhar os cenários de teste e **Transparência** para conferir a prova de lastro. Em dispositivo compatível, você também pode cadastrar uma passkey para os próximos acessos.

**Se o servidor não responder:** o **Entrar sem conta** espera até 10 segundos. Depois disso, abre a demo simulada no navegador com a faixa "Demo simulada · sem registro na blockchain" no topo da tela.

**Se a testnet falhar:** use o [recibo de exemplo](https://cota-em-60s.vercel.app/app/?verificar=qVo1e4XrcOdDCJWt0ndIGkmJ5XbTRXF2&tx=0x88a266a41a9d5f92cc6b626a5b33b09d8f289a049c65a935b3cee70bed083bbf) para conferir uma emissão já registrada na Base Sepolia. No **modo de teste local**, a jornada acontece só no navegador: o recibo é simulado e não há nova transação na blockchain. Nenhum pagamento é real. [Rodar localmente](#rodar-localmente) · [Estado da API](https://cota-em-60s-api.onrender.com/saude). <!-- segredo-publico-de-teste -->

O [tour e os testes de segurança](https://cota-em-60s.vercel.app/sobre/) ficam em uma página separada.

## Como funciona

- **Investimento.** A API cria a cobrança e valida o aviso de pagamento simulado. Um identificador único, a trava da cobrança, uma fila persistente e a checagem do contrato mantêm uma emissão por pagamento. O worker grava o hash antes do envio e consulta a rede antes de tentar novamente.
- **Recibo verificável.** O comprovante liga a cobrança ao hash da transação. Quem abre o QR pode conferir a emissão diretamente na rede pelo navegador, sem depender da API do Nexus.
- **Prova de lastro.** A tela compara a quantidade de cotas lida no contrato, multiplicada pelo valor unitário, com o saldo da custódia simulada. Uma diferença aparece como divergência na tela.
- **Resgate.** Depois da confirmação da pessoa, o servidor usa a carteira mantida para assinar a autorização no padrão EIP-712 e paga o gás. Um verificador confere a queima e os dados da operação antes de liberar o Pix simulado. A passkey autentica a conta.

## Evidências da demo

| Evidência | O que demonstra |
| --- | --- |
| **14 s em um teste da equipe em 05/12/2026** | Acesso sem conta, Pix simulado, recebimento da cota e abertura do recibo na demo. É uma medição pontual, não uma garantia de tempo. |
| **Cerca de 14 s** em uma tomada gravada em 02/12/2026 | Do envio do pedido de código no login até a confirmação da cota no cronômetro. A tomada usou a aplicação local conectada à Base Sepolia e Pix simulado. O tempo varia com a rede e o ritmo de uso. |
| **1 CGLD emitida na Base Sepolia** | Transação de 02/12/2026 confirmada no bloco **66297575**. O explorador permite conferir a emissão da cota de teste. [Ver transação no Blockscout](https://base-sepolia.blockscout.com/tx/0x88a266a41a9d5f92cc6b626a5b33b09d8f289a049c65a935b3cee70bed083bbf). <!-- segredo-publico-de-teste --> |
| **4 CGLD resgatadas na Base Sepolia** | A queima registrada em 27/11/2026 pertence a um teste anterior ao pitch. O pagamento em reais foi simulado. [Ver transação no Blockscout](https://base-sepolia.blockscout.com/tx/0x8e95eaec30fa67a0aa5895cf992d63986d49c7ac8d1c0c4c1e0824456e5c11af). <!-- segredo-publico-de-teste --> |
| **Pitch de 2 min 59,6 s** | Apresenta o problema e mostra a aplicação em uso dentro dos três minutos do evento. O roteiro acima permite reproduzir a jornada. **[Assistir ao pitch no YouTube](https://youtu.be/mzi2dn5prMA)** |

## Arquitetura

```mermaid
flowchart LR
    U["Navegador · React e Vite"] --> A["API · Express e TypeScript"]
    A --> B["PostgreSQL ou PGlite"]
    B --> W["Worker de emissão e resgate"]
    W --> C["Contrato CotaFundo · Base Sepolia"]
    U -->|"Verificação do recibo e saldo de cotas"| C
```

| Pasta | Responsabilidade |
| --- | --- |
| [`web/`](web/) | Login, investimento, resgate, extrato, recibo e telas de auditoria. React, Vite e SimpleWebAuthn. |
| [`api/`](api/) | Sessões, simulador Pix, worker, reconciliação, custódia simulada e verificação de resgates. Node.js, Express, PostgreSQL/PGlite e ethers. |
| [`contracts/`](contracts/) | Contrato ERC-20 de demonstração. Solidity, OpenZeppelin e Hardhat. |
| [`docs/`](docs/) | Pesquisa de impacto, referências e a [revisão do nível difícil](docs/nivel-dificil-e-carteira.md). |
| [`reference/`](reference/) | Referência visual usada no desenvolvimento. Não faz parte do build. |
| [`scripts/`](scripts/) | Ferramentas de manutenção, como a verificação de segredos antes do commit. |

O build da web é gerado em `web/dist/`. As saídas e o cache do Hardhat são gerados em `contracts/artifacts/` e `contracts/cache/`. Essas pastas não entram no Git.

A confirmação no banco e o registro on-chain ocorrem em etapas. A API registra a confirmação e agenda a emissão no banco. O worker acompanha a transação separadamente e reconcilia o resultado em caso de falha.

## Rodar localmente

Use Git e **Node.js 22.18 ou superior**. O modo local padrão usa PGlite e uma rede simulada em memória. Ele permite percorrer a jornada sem configurar Postgres, Docker ou um provedor de blockchain.

```bash
git clone https://github.com/miguelsenai2024/Hackathon.git
cd Hackathon/api
npm ci
npm run setup
npm run dev
```

Abra outro terminal na raiz do repositório clonado e inicie a interface.

```bash
cd web
npm ci
npm run dev
```

Acesse [localhost:3000](http://localhost:3000) para a página inicial ou [localhost:3000/app/](http://localhost:3000/app/) para o app, e repita o roteiro. A [saúde da API](http://localhost:3001/saude) fica na porta 3001. Para verificar transações no explorador, use a demo pública ou configure a Base Sepolia. O guia também cobre execução com o contrato no Hardhat local. [Guia completo](GUIA_COMPLETO.md).

## Testes

### Testes do repositório

Execute os comandos a partir da raiz do projeto. Os testes da API criam um banco PGlite isolado e usam a rede simulada. Os testes do contrato rodam em uma rede local temporária do Hardhat. Mantenha `TEST_DATABASE_URL` vazia para usar o banco isolado.

```bash
npm --prefix api ci
npm --prefix api test
npm --prefix api run typecheck

npm --prefix contracts ci
npm --prefix contracts test

npm --prefix web ci
npm --prefix web run build
```

| Verificação | O que cobre | Resultado em 05/12/2026 |
| --- | --- | --- |
| [API](api/test/) | Investimento, resgate, passkeys, avisos repetidos, reconciliação, devoluções, custódia, limites e acesso sem conta com a rede fora do ar. | **78 passaram** |
| [Contrato](contracts/test/) | Emissão, duplicidade, assinatura de resgate, validade e permissões. | **12 passaram** |
| Tipos da API e da web, build da web | Checagem TypeScript e compilação do front-end. | **Passaram** |
| Jornada local via HTTP, rede simulada | Acesso sem conta, Pix simulado de R$ 10 com aviso repetido (1 emissão), recibo, resgate com 8 checagens antes do pagamento simulado, extrato e lastro. | **Passou** |
| Jornada local via HTTP, contrato no Hardhat local | O mesmo roteiro com o `CotaFundo` numa rede local. Sem gás, novas compras foram pausadas e o acesso sem conta continuou funcionando. Com o RPC fora do ar, o Pix pago ficou como atrasado, sem sucesso falso. | **Passou** |
| Interface no navegador | Compra e resgate com o servidor. Servidor sem resposta, ou que responde `200` e para no meio do corpo, abre a demo simulada em ~10 s, com aviso e sem hash de transação. Corpo cortado, HTML ou resposta sem token também abrem a demo simulada. | **Passou** |

Execução sobre o commit `5e7b4cc` com os ajustes locais de 05/12/2026, Node.js `24.19.0`, banco PGlite isolado e sem acesso ao banco ou à carteira da demo pública. A build da web concluiu com aviso de tamanho do pacote.

### Testes em Bastidores

Na tela **Bastidores**, cada cenário mostra o resultado e a linha do tempo. A confirmação normal, a notificação duplicada e a rajada de dez avisos devem produzir **uma emissão por cobrança**. Os casos de aviso inválido ou antigo devem manter a cobrança sem emissão. Divergência de valor e pagamento após o vencimento devem registrar uma devolução simulada e manter o saldo de cotas sem alteração.

## Escopo e viabilidade

- **Pagamentos e custódia.** A demo usa valores fictícios. Uma oferta real exigiria integração com um provedor de pagamento, custódia financeira, controles operacionais e aderência às regras aplicáveis ao fundo. [CVM, Resolução 175](https://conteudo.cvm.gov.br/legislacao/resolucoes/resol175.html).
- **Acesso à carteira.** A API guarda a chave da carteira cifrada. A passkey protege o acesso à conta. Recuperar a carteira depende dos dados e da chave de cifra do servidor. O caminho proposto para uma carteira controlada pelo usuário, com passkey, gás patrocinado e recuperação por guardiões, está em [nível difícil e carteira](docs/nivel-dificil-e-carteira.md).
- **Validação com o público.** A gravação e as suítes mostram o comportamento do protótipo. Um piloto com pessoas 50+ pode medir conclusão sem ajuda, tempo até o recibo e entendimento do valor e do resgate.

## Referências técnicas

- [Glina · Guia oficial do Desafio 08](https://hacklabglina.com/assets/recursos/08-guia.md)
- [Banco Central · Especificação da API Pix](https://github.com/bacen/pix-api)
- [W3C · WebAuthn](https://www.w3.org/TR/webauthn-2/)
- [Ethereum · ERC-20](https://eips.ethereum.org/EIPS/eip-20) e [EIP-712](https://eips.ethereum.org/EIPS/eip-712)
- [Base · Identificação da Base Sepolia](https://docs.base.org/base-chain/api-reference/ethereum-json-rpc-api/eth_chainId)
- [OpenZeppelin · Controle de acesso dos contratos](https://docs.openzeppelin.com/contracts/5.x/access-control)

## Equipe, uso de IA e licença

Projeto da **equipe Nexus**, formada por Miguel Oliveira de Almeida, Marcello Benevides, Lucas Souza da Silva e João Gabriel Floriano Olimpio. A equipe usou IA como apoio na pesquisa, na elaboração de testes e em trechos de código. O código é distribuído sob a [licença MIT](LICENSE).
