# Do Pix à cota em 60 segundos

> **Hacklab Glina 2026 · Desafio 08**

Uma pessoa entra só com o e-mail, paga com Pix (simulado) e recebe **cotas tokenizadas de um fundo** em menos de 60 segundos, sem ver carteira, gás ou seed phrase. Depois pode resgatar as cotas assinando uma mensagem em português.

## Por que importa

O brasileiro já confia no Pix, mas a maioria ainda não investe. O Cota em 60s usa o hábito que a pessoa já tem (pagar com Pix) para chegar ao que ela ainda não tem (um investimento), sem nenhuma das barreiras de um app de blockchain.

| O problema em números | Fonte |
|---|---|
| **107,7 milhões** de brasileiros de 16 anos ou mais (**64%**) não tinham nenhum investimento financeiro em 2025. | [ANBIMA e Datafolha, Raio X do Investidor, p. 21](https://www.anbima.com.br/data/files/BE/05/B0/55/1EABD91008E6DAD9F82BA2A8/Raio-X-do-Investidor-9-edicao.pdf#page=21) |
| **77%** das pessoas de 50 a 59 anos e **51%** das de mais de 60 anos já usavam Pix em dezembro de 2025. | [Banco Central, Relatório de Gestão do Pix, p. 20](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/relatorio_de_gestao_pix/relatorio_gestao_pix_2026.pdf#page=20) |
| **67%** dos brasileiros de 65 anos ou mais não tinham investimentos financeiros em 2025. | [ANBIMA e Datafolha, p. 70](https://www.anbima.com.br/data/files/BE/05/B0/55/1EABD91008E6DAD9F82BA2A8/Raio-X-do-Investidor-9-edicao.pdf#page=70) |
| O Pix chegou a **154 milhões** de usuários pessoas físicas em outubro de 2026, **89%** da população adulta. | [Banco Central, via Agência Gov](https://agenciagov.ebc.com.br/noticias/202611/pix-celebra-6-anos-como-motor-de-inclusao-e-eficiencia-financeira-em-todo-o-brasil/) |
| **12,4%** dos brasileiros de 16 anos ou mais (**20,765 milhões** de pessoas, na projeção) declararam fraude em app bancário ou Pix nos 12 meses anteriores. | [FBSP e Datafolha, 2026, p. 23–24](https://forumseguranca.org.br/wp-content/uploads/2026/05/os-gatilhos-da-inseguranca-relatorio-completo-2026.pdf#page=23) |

### Cada barreira, e o que o app faz com ela

| Barreira | O que a pesquisa mostra | O que o Cota em 60s faz |
|---|---|---|
| Processo complicado e falta de conhecimento | **41%** dos respondentes já desistiram de investir por causa dos termos ou do processo ([datatudo/meutudo](https://meutudo.com.br/blog/datatudo/pesquisa-perfil-geracional-investidor/), amostra não informada). Entre quem nunca investiu, **20%** apontam falta de conhecimento como principal barreira ([Serasa e Opinion Box](https://www.serasa.com.br/imprensa/investidores-resgatam-aplicacoes-pagar-dividas-serasa/)). | Quatro telas, sem jargão, com cronômetro na tela: do login à cota em menos de 60 s (11,0 s medidos no celular). |
| "Preciso de muito dinheiro para começar" | Entre os 55+, **31%** acreditavam precisar de mais de R$ 2.000 para começar ([datatudo/meutudo](https://meutudo.com.br/blog/datatudo/pesquisa-perfil-geracional-investidor/)). | Começa com **R$ 10** (1 cota). |
| Frase de recuperação (seed phrase) | **56,6%** de 643 usuários com experiência em cripto não reconheceram uma frase de recuperação ([Eleshin et al., ACM CHI 2025](https://www.sauvikdas.com/uploads/paper/pdf/63/pdf.pdf#page=5)). | A carteira é criada em segundo plano. A pessoa nunca vê frase, chave, gás ou a palavra "blockchain". |
| Interface de blockchain difícil | Num estudo brasileiro com 47 participantes, uma interface simplificada (login por e-mail ou passkey, sem etapas de carteira nem taxas) elevou a conclusão de tarefas de **76% para 89%** ([Martins, Santos e Ferreira, SBC 2026](https://journals-sol.sbc.org.br/index.php/reic/article/download/7238/3936)). A idade média foi de 24,6 anos. | É a mesma abordagem: e-mail ou biometria, carteira invisível, gás pago pelo servidor. |
| Medo de golpe | **28,9%** citam medo de golpes ou fraudes ao pensar em investir ([Folha de S.Paulo](https://www1.folha.uol.com.br/mercado/2026/07/brasileiros-tem-interesse-em-investir-mas-medo-de-perder-dinheiro-pesa-na-decisao.shtml), fonte secundária). **8 de 8** organizações que mediram phishing relataram menos ataques após adotar passkeys ([FIDO Alliance, p. 8](https://fidoalliance.org/wp-content/uploads/2026/10/Passkey-Index-October-2026.pdf#page=8)). | Login por passkey, que só funciona no domínio verdadeiro do site. No resgate, a mensagem em português aparece **antes** de assinar. |
| "Meu dinheiro está mesmo lá?" | Golpes por falsa central atingem **34%** dos 45–59 anos e **35%** dos 60+ que já sofreram golpe ou tentativa ([Observatório Febraban, p. 64](https://cmsarquivos.febraban.org.br/Arquivos/documentos/PDF/OBSERVATO%CC%81RIO_FEBRABAN_JULHO_2025.pdf#page=64)). | **Recibo que se prova sozinho** (QR que confere direto na rede, sem confiar em nós) e **prova de lastro** pública. |

**Limites dos dados.** As pesquisas do Banco Central e da ANBIMA usam bases e faixas etárias diferentes. Não encontramos uma estimativa nacional de quantas pessoas 50+ usam Pix **e** não investem, medida nas mesmas pessoas. "Menos de 60 segundos" é a meta do protótipo. Numa operação real, a confirmação do Pix, a definição do valor da cota e o registro da titularidade são etapas distintas, que seguem o regulamento do fundo e as regras da CVM ([Resolução 175, arts. 14–19](https://conteudo.cvm.gov.br/cvm_institucional/export/sites/cvm/legislacao/resolucoes/anexos/100/resol175consolid_Atualizacao247.pdf#page=20), [Resolução 30](https://conteudo.cvm.gov.br/legislacao/resolucoes/resol030.html) e [Resolução 50](https://conteudo.cvm.gov.br/legislacao/resolucoes/resol050.html)).

📚 **Pesquisa completa**, com 39 dados, fontes primárias e referências ABNT: [docs/pesquisa-impacto.md](docs/pesquisa-impacto.md)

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
- **Login sem senha:** código de 6 dígitos de uso único, ou biometria (passkey: digital ou rosto, conforme o aparelho).
- **Recibo que se prova sozinho:** QR no recibo; o navegador de quem escaneia confere direto na rede, sem passar pela nossa API.
- **Prova de lastro ao vivo:** cotas lidas do contrato × valor da cota comparadas com o saldo da custódia. Divergência aparece na tela, nunca é escondida.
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
