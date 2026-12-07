import type Anthropic from "@anthropic-ai/sdk";
import type { Env } from "./env";
import { gerarParcelas, hoje, sqlSomenteLeitura, type InfoCartao } from "./dates";

export const CATEGORIAS = [
  "Supermercado",
  "Alimentação fora", // restaurante, lanche, delivery, iFood
  "Transporte", // uber, gasolina, ônibus, estacionamento
  "Moradia", // aluguel, condomínio, manutenção
  "Contas", // luz, água, gás, internet, celular
  "Saúde", // farmácia, consulta, plano
  "Lazer", // bar, cinema, show, rolê
  "Compras", // roupa, eletrônico, casa
  "Assinaturas", // streaming, apps, academia
  "Educação",
  "Pets",
  "Viagem",
  "Presentes",
  "Cuidados pessoais", // cabelo, cosméticos
  "Outros",
] as const;

const FORMAS = ["credito", "debito", "pix", "dinheiro", "boleto", "outro"] as const;

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "registrar_gasto",
    description:
      "Registra um gasto. Use sempre que o usuário contar que gastou/pagou/comprou algo. " +
      "valor é o TOTAL da compra (se for 3x de 100, valor=300 e parcelas=3). " +
      "Se ele disser só o valor da parcela ('3x de 100'), multiplique.",
    input_schema: {
      type: "object",
      properties: {
        descricao: { type: "string", description: "Curta e clara, ex.: 'iFood - pizza', 'Uber pro trabalho'" },
        valor: { type: "number", description: "Valor total em reais" },
        categoria: { type: "string", enum: [...CATEGORIAS] },
        forma_pagamento: { type: "string", enum: [...FORMAS], description: "Se não souber, use 'outro'" },
        cartao: { type: "string", description: "Nome do cartão (só para crédito/débito), ex.: 'Nubank'" },
        parcelas: { type: "integer", minimum: 1, description: "Número de parcelas (padrão 1)" },
        data: { type: "string", description: "YYYY-MM-DD. Padrão: hoje. Converta 'ontem', 'sexta' etc." },
        observacao: { type: "string" },
      },
      required: ["descricao", "valor", "categoria", "forma_pagamento"],
    },
  },
  {
    name: "editar_gasto",
    description: "Corrige um gasto já registrado (pelo id). Envie só os campos que mudam.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "integer" },
        descricao: { type: "string" },
        valor: { type: "number" },
        categoria: { type: "string", enum: [...CATEGORIAS] },
        forma_pagamento: { type: "string", enum: [...FORMAS] },
        cartao: { type: "string" },
        parcelas: { type: "integer", minimum: 1 },
        data: { type: "string" },
        observacao: { type: "string" },
      },
      required: ["id"],
    },
  },
  {
    name: "apagar_gasto",
    description: "Apaga um gasto (e suas parcelas) pelo id.",
    input_schema: {
      type: "object",
      properties: { id: { type: "integer" } },
      required: ["id"],
    },
  },
  {
    name: "listar_gastos",
    description: "Lista gastos por data da compra, com filtros opcionais. Útil para achar ids e mostrar detalhes.",
    input_schema: {
      type: "object",
      properties: {
        de: { type: "string", description: "YYYY-MM-DD" },
        ate: { type: "string", description: "YYYY-MM-DD" },
        categoria: { type: "string" },
        cartao: { type: "string" },
        busca: { type: "string", description: "Texto contido na descrição" },
        limite: { type: "integer", description: "Padrão 20" },
      },
    },
  },
  {
    name: "resumo",
    description:
      "Totais agrupados num período. visao='compra' soma pela data da compra (o que ele GASTOU no período, " +
      "parcelado conta inteiro na data da compra). visao='pagamento' soma o que SAI do bolso no mês " +
      "(parcelas e faturas que vencem naquele mês). Para 'quanto gastei em X' use 'compra'.",
    input_schema: {
      type: "object",
      properties: {
        de: { type: "string", description: "YYYY-MM-DD" },
        ate: { type: "string", description: "YYYY-MM-DD" },
        agrupar_por: { type: "string", enum: ["categoria", "forma_pagamento", "cartao", "dia", "mes", "nada"] },
        visao: { type: "string", enum: ["compra", "pagamento"] },
        categoria: { type: "string", description: "Filtra por uma categoria" },
      },
      required: ["de", "ate", "agrupar_por", "visao"],
    },
  },
  {
    name: "parcelamentos",
    description:
      "Mostra as compras parceladas que ainda têm parcelas a pagar (a partir do mês atual) e quanto " +
      "está comprometido em cada mês futuro.",
    input_schema: {
      type: "object",
      properties: { cartao: { type: "string" } },
    },
  },
  {
    name: "fatura",
    description: "Itens e total da fatura de cartão de crédito que vence no mês informado.",
    input_schema: {
      type: "object",
      properties: {
        mes: { type: "string", description: "YYYY-MM (mês de vencimento)" },
        cartao: { type: "string", description: "Se omitido, mostra todos os cartões" },
      },
      required: ["mes"],
    },
  },
  {
    name: "salvar_cartao",
    description:
      "Cadastra ou atualiza um cartão. Dia de fechamento e vencimento fazem as compras caírem na fatura certa.",
    input_schema: {
      type: "object",
      properties: {
        nome: { type: "string" },
        dia_fechamento: { type: "integer", minimum: 1, maximum: 31 },
        dia_vencimento: { type: "integer", minimum: 1, maximum: 31 },
        limite: { type: "number" },
      },
      required: ["nome"],
    },
  },
  {
    name: "listar_cartoes",
    description: "Lista os cartões cadastrados.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "consulta_sql",
    description:
      "Consulta livre SOMENTE LEITURA (um SELECT, SQLite) para perguntas que as outras ferramentas não " +
      "cobrem (ex.: maior gasto do ano, média por semana, comparar meses). Tabelas:\n" +
      "cartoes(id, nome, dia_fechamento, dia_vencimento, limite)\n" +
      "gastos(id, descricao, valor_total, categoria, forma_pagamento, cartao_id, num_parcelas, data 'YYYY-MM-DD', observacao)\n" +
      "parcelas(id, gasto_id, numero, total_parcelas, valor, mes_referencia 'YYYY-MM')\n" +
      "Limite os resultados (LIMIT 50).",
    input_schema: {
      type: "object",
      properties: { sql: { type: "string" } },
      required: ["sql"],
    },
  },
];

// ---------------------------------------------------------------------------

type Input = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const dataValida = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

interface CartaoRow extends InfoCartao {
  id: number;
  nome: string;
}

async function acharOuCriarCartao(env: Env, nome: string | undefined): Promise<CartaoRow | null> {
  if (!nome) return null;
  const existente = await env.DB.prepare("SELECT * FROM cartoes WHERE nome = ?").bind(nome).first<CartaoRow>();
  if (existente) return existente;
  return env.DB.prepare("INSERT INTO cartoes (nome) VALUES (?) RETURNING *").bind(nome).first<CartaoRow>();
}

async function gravarParcelas(
  env: Env,
  gastoId: number,
  valor: number,
  numParcelas: number,
  data: string,
  forma: string,
  cartao: CartaoRow | null,
) {
  const parcelas = gerarParcelas(valor, numParcelas, data, forma, cartao);
  const stmt = env.DB.prepare(
    "INSERT INTO parcelas (gasto_id, numero, total_parcelas, valor, mes_referencia) VALUES (?, ?, ?, ?, ?)",
  );
  await env.DB.batch([
    env.DB.prepare("DELETE FROM parcelas WHERE gasto_id = ?").bind(gastoId),
    ...parcelas.map((p) => stmt.bind(gastoId, p.numero, p.total_parcelas, p.valor, p.mes_referencia)),
  ]);
  return parcelas;
}

function resumoParcelas(parcelas: ReturnType<typeof gerarParcelas>) {
  if (parcelas.length === 1) return { paga_em: parcelas[0].mes_referencia };
  return {
    parcelas: `${parcelas.length}x de ~R$ ${parcelas[parcelas.length - 1].valor.toFixed(2)}`,
    primeira_em: parcelas[0].mes_referencia,
    ultima_em: parcelas[parcelas.length - 1].mes_referencia,
  };
}

async function registrarGasto(env: Env, i: Input) {
  const descricao = str(i.descricao);
  const valor = num(i.valor);
  if (!descricao || !valor || valor <= 0) return { erro: "descricao e valor (> 0) são obrigatórios" };
  const forma = FORMAS.includes(i.forma_pagamento as never) ? (i.forma_pagamento as string) : "outro";
  const categoria = str(i.categoria) ?? "Outros";
  const data = dataValida(i.data) ? (i.data as string) : hoje(env.TIMEZONE);
  const numParcelas = Math.max(1, Math.floor(num(i.parcelas) ?? 1));
  const cartao = await acharOuCriarCartao(env, str(i.cartao));

  const gasto = await env.DB.prepare(
    `INSERT INTO gastos (descricao, valor_total, categoria, forma_pagamento, cartao_id, num_parcelas, data, observacao)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(descricao, valor, categoria, forma, cartao?.id ?? null, numParcelas, data, str(i.observacao) ?? null)
    .first<{ id: number }>();
  const parcelas = await gravarParcelas(env, gasto!.id, valor, numParcelas, data, forma, cartao);

  const totalMes = await env.DB.prepare(
    "SELECT ROUND(SUM(valor_total), 2) AS total FROM gastos WHERE substr(data,1,7) = ?",
  )
    .bind(data.slice(0, 7))
    .first<{ total: number }>();
  const totalCategoriaMes = await env.DB.prepare(
    "SELECT ROUND(SUM(valor_total), 2) AS total FROM gastos WHERE substr(data,1,7) = ? AND categoria = ?",
  )
    .bind(data.slice(0, 7), categoria)
    .first<{ total: number }>();

  return {
    ok: true,
    id: gasto!.id,
    data,
    categoria,
    cartao: cartao?.nome,
    cartao_sem_fechamento_cadastrado: forma === "credito" && cartao && !cartao.dia_fechamento ? true : undefined,
    ...resumoParcelas(parcelas),
    total_gasto_no_mes: totalMes?.total,
    total_da_categoria_no_mes: totalCategoriaMes?.total,
  };
}

async function editarGasto(env: Env, i: Input) {
  const id = num(i.id);
  const atual = await env.DB.prepare("SELECT * FROM gastos WHERE id = ?").bind(id ?? -1).first<Record<string, any>>();
  if (!atual) return { erro: `gasto ${id} não encontrado` };

  const cartao =
    i.cartao !== undefined
      ? await acharOuCriarCartao(env, str(i.cartao))
      : atual.cartao_id
        ? await env.DB.prepare("SELECT * FROM cartoes WHERE id = ?").bind(atual.cartao_id).first<CartaoRow>()
        : null;
  const novo = {
    descricao: str(i.descricao) ?? atual.descricao,
    valor_total: num(i.valor) ?? atual.valor_total,
    categoria: str(i.categoria) ?? atual.categoria,
    forma_pagamento: FORMAS.includes(i.forma_pagamento as never) ? i.forma_pagamento : atual.forma_pagamento,
    cartao_id: cartao?.id ?? null,
    num_parcelas: Math.max(1, Math.floor(num(i.parcelas) ?? atual.num_parcelas)),
    data: dataValida(i.data) ? i.data : atual.data,
    observacao: i.observacao !== undefined ? (str(i.observacao) ?? null) : atual.observacao,
  };
  await env.DB.prepare(
    `UPDATE gastos SET descricao=?, valor_total=?, categoria=?, forma_pagamento=?, cartao_id=?, num_parcelas=?, data=?, observacao=?
     WHERE id=?`,
  )
    .bind(...Object.values(novo), id)
    .run();
  const parcelas = await gravarParcelas(
    env,
    id!,
    novo.valor_total,
    novo.num_parcelas,
    novo.data as string,
    novo.forma_pagamento as string,
    cartao,
  );
  return { ok: true, id, ...novo, cartao: cartao?.nome, ...resumoParcelas(parcelas) };
}

async function apagarGasto(env: Env, i: Input) {
  const id = num(i.id) ?? -1;
  const gasto = await env.DB.prepare("SELECT id, descricao, valor_total, data FROM gastos WHERE id = ?")
    .bind(id)
    .first();
  if (!gasto) return { erro: `gasto ${id} não encontrado` };
  await env.DB.batch([
    env.DB.prepare("DELETE FROM parcelas WHERE gasto_id = ?").bind(id),
    env.DB.prepare("DELETE FROM gastos WHERE id = ?").bind(id),
  ]);
  return { ok: true, apagado: gasto };
}

async function listarGastos(env: Env, i: Input) {
  const where: string[] = [];
  const binds: unknown[] = [];
  if (dataValida(i.de)) (where.push("g.data >= ?"), binds.push(i.de));
  if (dataValida(i.ate)) (where.push("g.data <= ?"), binds.push(i.ate));
  if (str(i.categoria)) (where.push("g.categoria = ? COLLATE NOCASE"), binds.push(str(i.categoria)));
  if (str(i.cartao)) (where.push("c.nome = ? COLLATE NOCASE"), binds.push(str(i.cartao)));
  if (str(i.busca)) (where.push("g.descricao LIKE ?"), binds.push(`%${str(i.busca)}%`));
  const limite = Math.min(100, Math.max(1, num(i.limite) ?? 20));
  const { results } = await env.DB.prepare(
    `SELECT g.id, g.data, g.descricao, g.valor_total AS valor, g.categoria, g.forma_pagamento,
            c.nome AS cartao, g.num_parcelas AS parcelas
     FROM gastos g LEFT JOIN cartoes c ON c.id = g.cartao_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY g.data DESC, g.id DESC LIMIT ?`,
  )
    .bind(...binds, limite)
    .all();
  return { quantidade: results.length, gastos: results };
}

async function resumo(env: Env, i: Input) {
  if (!dataValida(i.de) || !dataValida(i.ate)) return { erro: "de/ate precisam ser YYYY-MM-DD" };
  const pagamento = i.visao === "pagamento";
  const grupos: Record<string, string> = {
    categoria: "g.categoria",
    forma_pagamento: "g.forma_pagamento",
    cartao: "COALESCE(c.nome, '(sem cartão)')",
    dia: pagamento ? "p.mes_referencia" : "g.data",
    mes: pagamento ? "p.mes_referencia" : "substr(g.data,1,7)",
    nada: "'total'",
  };
  const grupo = grupos[i.agrupar_por as string] ?? grupos.categoria;
  const valor = pagamento ? "p.valor" : "g.valor_total";
  const from = pagamento
    ? "parcelas p JOIN gastos g ON g.id = p.gasto_id LEFT JOIN cartoes c ON c.id = g.cartao_id"
    : "gastos g LEFT JOIN cartoes c ON c.id = g.cartao_id";
  const where = pagamento
    ? "p.mes_referencia BETWEEN substr(?,1,7) AND substr(?,1,7)"
    : "g.data BETWEEN ? AND ?";
  const binds: unknown[] = [i.de, i.ate];
  let filtro = "";
  if (str(i.categoria)) ((filtro = " AND g.categoria = ? COLLATE NOCASE"), binds.push(str(i.categoria)));

  const { results } = await env.DB.prepare(
    `SELECT ${grupo} AS grupo, ROUND(SUM(${valor}), 2) AS total, COUNT(*) AS itens
     FROM ${from} WHERE ${where}${filtro}
     GROUP BY grupo ORDER BY total DESC`,
  )
    .bind(...binds)
    .all<{ grupo: string; total: number; itens: number }>();
  const total = Math.round(results.reduce((s, r) => s + r.total, 0) * 100) / 100;
  return {
    visao: pagamento ? "pagamento (o que vence/sai do bolso no período)" : "compra (data da compra)",
    periodo: `${i.de} a ${i.ate}`,
    total,
    grupos: results.map((r) => ({ ...r, pct: total ? Math.round((r.total / total) * 1000) / 10 : 0 })),
  };
}

async function parcelamentos(env: Env, i: Input) {
  const mesAtual = hoje(env.TIMEZONE).slice(0, 7);
  const binds: unknown[] = [mesAtual];
  let filtro = "";
  if (str(i.cartao)) ((filtro = " AND c.nome = ? COLLATE NOCASE"), binds.push(str(i.cartao)));

  const { results: compras } = await env.DB.prepare(
    `SELECT g.id, g.descricao, c.nome AS cartao, g.valor_total, g.num_parcelas,
            MIN(p.numero) AS proxima_parcela, COUNT(*) AS parcelas_restantes,
            ROUND(SUM(p.valor), 2) AS falta_pagar, MAX(p.mes_referencia) AS ultima_em,
            ROUND(MAX(p.valor), 2) AS valor_parcela
     FROM parcelas p JOIN gastos g ON g.id = p.gasto_id LEFT JOIN cartoes c ON c.id = g.cartao_id
     WHERE g.num_parcelas > 1 AND p.mes_referencia >= ?${filtro}
     GROUP BY g.id ORDER BY ultima_em DESC`,
  )
    .bind(...binds)
    .all();
  const { results: porMes } = await env.DB.prepare(
    `SELECT p.mes_referencia AS mes, ROUND(SUM(p.valor), 2) AS total
     FROM parcelas p JOIN gastos g ON g.id = p.gasto_id LEFT JOIN cartoes c ON c.id = g.cartao_id
     WHERE g.num_parcelas > 1 AND p.mes_referencia >= ?${filtro}
     GROUP BY mes ORDER BY mes LIMIT 24`,
  )
    .bind(...binds)
    .all();
  const totalFalta = compras.reduce((s, r: any) => s + r.falta_pagar, 0);
  return {
    compras_parceladas_ativas: compras,
    comprometido_por_mes: porMes,
    total_que_falta_pagar: Math.round(totalFalta * 100) / 100,
  };
}

async function fatura(env: Env, i: Input) {
  const mes = str(i.mes);
  if (!mes || !/^\d{4}-\d{2}$/.test(mes)) return { erro: "mes precisa ser YYYY-MM" };
  const binds: unknown[] = [mes];
  let filtro = "";
  if (str(i.cartao)) ((filtro = " AND c.nome = ? COLLATE NOCASE"), binds.push(str(i.cartao)));
  const { results } = await env.DB.prepare(
    `SELECT COALESCE(c.nome, '(cartão não informado)') AS cartao, g.id, g.data, g.descricao,
            p.numero || '/' || p.total_parcelas AS parcela, p.valor
     FROM parcelas p JOIN gastos g ON g.id = p.gasto_id LEFT JOIN cartoes c ON c.id = g.cartao_id
     WHERE g.forma_pagamento = 'credito' AND p.mes_referencia = ?${filtro}
     ORDER BY cartao, g.data`,
  )
    .bind(...binds)
    .all<{ cartao: string; valor: number }>();
  const totais: Record<string, number> = {};
  for (const r of results) totais[r.cartao] = Math.round(((totais[r.cartao] ?? 0) + r.valor) * 100) / 100;
  return { mes_vencimento: mes, total_por_cartao: totais, itens: results.slice(0, 80) };
}

async function salvarCartao(env: Env, i: Input) {
  const nome = str(i.nome);
  if (!nome) return { erro: "nome obrigatório" };
  const row = await env.DB.prepare(
    `INSERT INTO cartoes (nome, dia_fechamento, dia_vencimento, limite) VALUES (?, ?, ?, ?)
     ON CONFLICT(nome) DO UPDATE SET
       dia_fechamento = COALESCE(excluded.dia_fechamento, dia_fechamento),
       dia_vencimento = COALESCE(excluded.dia_vencimento, dia_vencimento),
       limite = COALESCE(excluded.limite, limite)
     RETURNING *`,
  )
    .bind(nome, num(i.dia_fechamento) ?? null, num(i.dia_vencimento) ?? null, num(i.limite) ?? null)
    .first<CartaoRow>();

  // Recalcula em qual fatura caem as compras desse cartão
  if (row?.dia_fechamento) {
    const { results } = await env.DB.prepare(
      "SELECT id, valor_total, num_parcelas, data, forma_pagamento FROM gastos WHERE cartao_id = ?",
    )
      .bind(row.id)
      .all<{ id: number; valor_total: number; num_parcelas: number; data: string; forma_pagamento: string }>();
    for (const g of results) {
      await gravarParcelas(env, g.id, g.valor_total, g.num_parcelas, g.data, g.forma_pagamento, row);
    }
  }
  return { ok: true, cartao: row };
}

async function listarCartoes(env: Env) {
  const { results } = await env.DB.prepare("SELECT * FROM cartoes ORDER BY nome").all();
  return { cartoes: results };
}

async function consultaSql(env: Env, i: Input) {
  const sql = str(i.sql);
  if (!sql || !sqlSomenteLeitura(sql)) return { erro: "Só é permitido um único SELECT (somente leitura)." };
  const { results } = await env.DB.prepare(sql).all();
  return { linhas: results.slice(0, 100), truncado: results.length > 100 || undefined };
}

export async function executarFerramenta(env: Env, nome: string, input: Input): Promise<unknown> {
  switch (nome) {
    case "registrar_gasto":
      return registrarGasto(env, input);
    case "editar_gasto":
      return editarGasto(env, input);
    case "apagar_gasto":
      return apagarGasto(env, input);
    case "listar_gastos":
      return listarGastos(env, input);
    case "resumo":
      return resumo(env, input);
    case "parcelamentos":
      return parcelamentos(env, input);
    case "fatura":
      return fatura(env, input);
    case "salvar_cartao":
      return salvarCartao(env, input);
    case "listar_cartoes":
      return listarCartoes(env);
    case "consulta_sql":
      return consultaSql(env, input);
    default:
      return { erro: `ferramenta desconhecida: ${nome}` };
  }
}
