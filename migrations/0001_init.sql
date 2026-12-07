-- Cartões de crédito (dia de fechamento/vencimento servem para saber em qual fatura cai cada compra)
CREATE TABLE cartoes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  nome           TEXT NOT NULL UNIQUE COLLATE NOCASE,
  dia_fechamento INTEGER,
  dia_vencimento INTEGER,
  limite         REAL,
  criado_em      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Cada compra/gasto registrado (o valor é o TOTAL da compra, mesmo se parcelada)
CREATE TABLE gastos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  descricao       TEXT NOT NULL,
  valor_total     REAL NOT NULL,
  categoria       TEXT NOT NULL,
  forma_pagamento TEXT NOT NULL,          -- credito | debito | pix | dinheiro | boleto | outro
  cartao_id       INTEGER REFERENCES cartoes(id),
  num_parcelas    INTEGER NOT NULL DEFAULT 1,
  data            TEXT NOT NULL,          -- YYYY-MM-DD (data da compra)
  observacao      TEXT,
  criado_em       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_gastos_data ON gastos(data);
CREATE INDEX idx_gastos_categoria ON gastos(categoria);

-- Quando cada pedaço do gasto pesa no bolso (1 linha para à vista, N para parcelado).
-- mes_referencia = mês em que a parcela é paga (mês de vencimento da fatura, no crédito).
CREATE TABLE parcelas (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  gasto_id       INTEGER NOT NULL REFERENCES gastos(id) ON DELETE CASCADE,
  numero         INTEGER NOT NULL,
  total_parcelas INTEGER NOT NULL,
  valor          REAL NOT NULL,
  mes_referencia TEXT NOT NULL            -- YYYY-MM
);
CREATE INDEX idx_parcelas_mes ON parcelas(mes_referencia);
CREATE INDEX idx_parcelas_gasto ON parcelas(gasto_id);

-- Memória curta da conversa (para entender "na verdade foi 50")
CREATE TABLE historico (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  papel     TEXT NOT NULL,                -- user | assistant
  conteudo  TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- O WhatsApp às vezes reenvia o mesmo webhook; isso evita registrar gasto duplicado
CREATE TABLE mensagens_processadas (
  wa_id     TEXT PRIMARY KEY,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
