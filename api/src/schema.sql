-- Esquema do back-end. Idempotente: pode rodar várias vezes.
-- Dinheiro SEMPRE em centavos inteiros.

CREATE TABLE IF NOT EXISTS usuarios (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE NOT NULL,
  carteira      TEXT NOT NULL,             -- endereço público
  chave_cifrada TEXT NOT NULL,             -- chave privada cifrada com AES-256-GCM
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessoes (
  token_hash  TEXT PRIMARY KEY,            -- sha256 do token; o token em si nunca é gravado
  usuario_id  UUID NOT NULL REFERENCES usuarios(id),
  expira_em   TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS cobrancas (
  txid           TEXT PRIMARY KEY,         -- id do Pix: a chave da idempotência
  usuario_id     UUID NOT NULL REFERENCES usuarios(id),
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos > 0),
  cotas          INTEGER NOT NULL CHECK (cotas > 0),
  estado         TEXT NOT NULL CHECK (estado IN (
                   'COBRANCA_CRIADA', 'PAGAMENTO_CONFIRMADO', 'EMISSAO_ENVIADA',
                   'EMISSAO_ATRASADA', 'EMISSAO_CONFIRMADA', 'EMISSAO_FALHOU',
                   'VENCIDA', 'VALOR_DIVERGENTE')),
  vence_em       TIMESTAMPTZ NOT NULL,
  iniciado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),  -- início do cronômetro
  pago_em        TIMESTAMPTZ,
  confirmado_em  TIMESTAMPTZ,                         -- fim do cronômetro
  tx_hash        TEXT,
  erro           TEXT,
  atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Todo webhook autêntico fica registrado. PRIMARY KEY no id do evento = repetido é ignorado.
CREATE TABLE IF NOT EXISTS webhooks_recebidos (
  id           TEXT PRIMARY KEY,
  txid         TEXT NOT NULL,
  corpo        JSONB NOT NULL,
  resultado    TEXT,
  recebido_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Webhooks com assinatura inválida, replay ou formato errado. Nunca mexem em cobranças.
CREATE TABLE IF NOT EXISTS webhooks_rejeitados (
  id           BIGSERIAL PRIMARY KEY,
  motivo       TEXT NOT NULL,
  corpo        TEXT,
  recebido_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lista de tarefas de emissão. UNIQUE(txid) = no máximo uma tarefa por pagamento.
CREATE TABLE IF NOT EXISTS outbox (
  id                    BIGSERIAL PRIMARY KEY,
  txid                  TEXT UNIQUE NOT NULL REFERENCES cobrancas(txid),
  status                TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (status IN (
                          'PENDENTE', 'PROCESSANDO', 'FALHOU', 'CONFIRMADA', 'MORTA')),
  tentativas            INTEGER NOT NULL DEFAULT 0,
  reservado_em          TIMESTAMPTZ,
  proxima_tentativa_em  TIMESTAMPTZ,
  ultimo_erro           TEXT,
  criado_em             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS outbox_status_idx ON outbox (status);
CREATE INDEX IF NOT EXISTS cobrancas_usuario_idx ON cobrancas (usuario_id);

-- Resgates: a pessoa lê a mensagem em português, confirma, e a carteira dela assina (EIP-712).
CREATE TABLE IF NOT EXISTS resgates (
  id             UUID PRIMARY KEY,
  usuario_id     UUID NOT NULL REFERENCES usuarios(id),
  cotas          INTEGER NOT NULL CHECK (cotas > 0),
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos > 0),
  mensagem       TEXT NOT NULL,                 -- exatamente o texto assinado
  prazo          TIMESTAMPTZ NOT NULL,          -- depois disso a assinatura não vale
  estado         TEXT NOT NULL CHECK (estado IN (
                   'AGUARDANDO_CONFIRMACAO', 'ENVIADO', 'CONFIRMADO', 'FALHOU', 'EXPIRADO')),
  assinatura     TEXT,
  tx_hash        TEXT,
  erro           TEXT,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmado_em  TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS resgates_usuario_idx ON resgates (usuario_id, estado);

-- Login por código de 6 dígitos. O código nunca é gravado: só um HMAC dele.
CREATE TABLE IF NOT EXISTS desafios_login (
  id           UUID PRIMARY KEY,
  email        TEXT NOT NULL,
  codigo_hash  TEXT NOT NULL,
  expira_em    TIMESTAMPTZ NOT NULL,
  tentativas   INTEGER NOT NULL DEFAULT 0,
  usado_em     TIMESTAMPTZ,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS desafios_login_email_idx ON desafios_login (email, criado_em);

-- Passkeys (Face ID / digital) cadastradas por usuário.
CREATE TABLE IF NOT EXISTS passkeys (
  id          TEXT PRIMARY KEY,               -- credential id (base64url)
  usuario_id  UUID NOT NULL REFERENCES usuarios(id),
  chave_publica TEXT NOT NULL,                -- COSE, base64url
  contador    BIGINT NOT NULL DEFAULT 0,
  transportes TEXT,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  usado_em    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS passkeys_usuario_idx ON passkeys (usuario_id);

-- Desafios WebAuthn (uso único, expiram em 5 min).
CREATE TABLE IF NOT EXISTS desafios_passkey (
  id          UUID PRIMARY KEY,
  tipo        TEXT NOT NULL CHECK (tipo IN ('REGISTRO', 'LOGIN')),
  usuario_id  UUID REFERENCES usuarios(id),
  desafio     TEXT NOT NULL,
  expira_em   TIMESTAMPTZ NOT NULL,
  usado_em    TIMESTAMPTZ
);

-- Linha do tempo de cada pagamento/resgate (para auditoria e para a demo).
CREATE TABLE IF NOT EXISTS eventos (
  id       BIGSERIAL PRIMARY KEY,
  ref      TEXT NOT NULL,                     -- txid do Pix ou id do resgate
  evento   TEXT NOT NULL,
  detalhe  JSONB NOT NULL DEFAULT '{}'::jsonb,
  em       TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS eventos_ref_idx ON eventos (ref, id);

-- Devoluções: dinheiro que entrou mas não pôde virar cota (valor diferente ou Pix pago depois do vencimento).
-- Nesta demo a devolução é SIMULADA (não há Pix de verdade), mas fica registrada e aparece para a pessoa.
CREATE TABLE IF NOT EXISTS devolucoes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  txid            TEXT UNIQUE NOT NULL REFERENCES cobrancas(txid),  -- no máximo uma devolução por Pix
  id_evento       TEXT NOT NULL,
  valor_centavos  INTEGER NOT NULL CHECK (valor_centavos > 0),      -- o que a pessoa REALMENTE pagou
  motivo          TEXT NOT NULL CHECK (motivo IN ('VALOR_DIVERGENTE', 'PAGO_APOS_VENCIMENTO')),
  estado          TEXT NOT NULL DEFAULT 'DEVOLVIDA_SIMULADA',
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===================== Conta de custódia simulada e verificador de resgates =====================

-- Conta bloqueada não resgata (regra de elegibilidade do verificador).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS bloqueado BOOLEAN NOT NULL DEFAULT false;

-- Valor da cota ao longo do tempo. O verificador usa o valor VIGENTE no momento do resgate na rede.
CREATE TABLE IF NOT EXISTS valor_cota (
  vigente_desde  TIMESTAMPTZ PRIMARY KEY,
  centavos       INTEGER NOT NULL CHECK (centavos > 0)
);
INSERT INTO valor_cota (vigente_desde, centavos) VALUES ('2026-01-01T00:00:00Z', 1000) ON CONFLICT DO NOTHING;

-- Extrato da conta de custódia (o dinheiro em reais, fora da rede). Saldo = entradas - saídas.
-- UNIQUE(tipo, ref): o mesmo Pix/resgate nunca gera dois lançamentos (idempotência).
CREATE TABLE IF NOT EXISTS custodia_movimentos (
  id              BIGSERIAL PRIMARY KEY,
  tipo            TEXT NOT NULL CHECK (tipo IN ('ENTRADA_PIX', 'SAIDA_DEVOLUCAO', 'SAIDA_RESGATE')),
  ref             TEXT NOT NULL,                 -- txid do Pix ou id do resgate
  valor_centavos  INTEGER NOT NULL CHECK (valor_centavos > 0),
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tipo, ref)
);

-- Lançamentos de pagamentos feitos antes desta tabela existir (roda uma vez; depois não faz nada).
INSERT INTO custodia_movimentos (tipo, ref, valor_centavos, criado_em)
  SELECT 'ENTRADA_PIX', txid, valor_centavos, COALESCE(pago_em, atualizado_em) FROM cobrancas
  WHERE estado IN ('PAGAMENTO_CONFIRMADO', 'EMISSAO_ENVIADA', 'EMISSAO_ATRASADA', 'EMISSAO_CONFIRMADA', 'EMISSAO_FALHOU')
ON CONFLICT (tipo, ref) DO NOTHING;
INSERT INTO custodia_movimentos (tipo, ref, valor_centavos, criado_em)
  SELECT 'ENTRADA_PIX', txid, valor_centavos, criado_em FROM devolucoes
ON CONFLICT (tipo, ref) DO NOTHING;
INSERT INTO custodia_movimentos (tipo, ref, valor_centavos, criado_em)
  SELECT 'SAIDA_DEVOLUCAO', txid, valor_centavos, criado_em FROM devolucoes
ON CONFLICT (tipo, ref) DO NOTHING;

-- Ordens de pagamento de resgate: decisão do verificador, com TODAS as checagens (trilha de auditoria).
-- Uma ordem por resgate e por transação: rodar o verificador de novo nunca paga duas vezes.
CREATE TABLE IF NOT EXISTS ordens_pagamento (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resgate_id           UUID UNIQUE NOT NULL REFERENCES resgates(id),
  tx_hash              TEXT UNIQUE NOT NULL,
  titular              TEXT NOT NULL,
  cotas                INTEGER NOT NULL,
  valor_centavos       INTEGER NOT NULL,
  valor_cota_centavos  INTEGER,
  bloco                BIGINT,
  estado               TEXT NOT NULL CHECK (estado IN ('PAGA_SIMULADA', 'RECUSADA')),
  motivo               TEXT,
  verificacoes         JSONB NOT NULL,
  criado_em            TIMESTAMPTZ NOT NULL DEFAULT now()
);
