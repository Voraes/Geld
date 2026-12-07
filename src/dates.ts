// Funções puras de data e parcelamento (testadas em test/dates.test.ts)

/** Data de hoje (YYYY-MM-DD) no fuso informado. */
export function hoje(timeZone: string, agora: Date = new Date()): string {
  // en-CA formata como YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
}

export function diaDaSemana(timeZone: string, agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone, weekday: "long" }).format(agora);
}

/** Soma `n` meses a um mês YYYY-MM. */
export function somaMeses(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  const ano = Math.floor(total / 12);
  const mm = (total % 12) + 1;
  return `${ano}-${String(mm).padStart(2, "0")}`;
}

export interface InfoCartao {
  dia_fechamento: number | null;
  dia_vencimento: number | null;
}

/**
 * Mês (YYYY-MM) em que a 1ª parcela é paga.
 * - Crédito com fechamento/vencimento conhecidos: compra feita a partir do dia
 *   de fechamento entra na fatura seguinte; se o vencimento é "antes" do
 *   fechamento no calendário (ex.: fecha 28, vence 5), a fatura vence no mês seguinte ao fechamento.
 * - Crédito sem dados do cartão: assume que paga no mês seguinte à compra.
 * - Qualquer outra forma: paga no próprio mês da compra.
 */
export function mesPrimeiraParcela(
  dataCompra: string,
  formaPagamento: string,
  cartao: InfoCartao | null,
): string {
  const mesCompra = dataCompra.slice(0, 7);
  if (formaPagamento !== "credito") return mesCompra;
  if (!cartao?.dia_fechamento) return somaMeses(mesCompra, 1);

  const dia = Number(dataCompra.slice(8, 10));
  const fech = cartao.dia_fechamento;
  const venc = cartao.dia_vencimento ?? fech + 7;
  const mesFechamento = dia < fech ? mesCompra : somaMeses(mesCompra, 1);
  return venc > fech ? mesFechamento : somaMeses(mesFechamento, 1);
}

/** Divide um valor em N parcelas em centavos exatos (o resto vai na 1ª). */
export function dividirValor(total: number, n: number): number[] {
  const centavos = Math.round(total * 100);
  const base = Math.floor(centavos / n);
  const resto = centavos - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i === 0 ? resto : 0)) / 100);
}

export interface Parcela {
  numero: number;
  total_parcelas: number;
  valor: number;
  mes_referencia: string;
}

export function gerarParcelas(
  valorTotal: number,
  numParcelas: number,
  dataCompra: string,
  formaPagamento: string,
  cartao: InfoCartao | null,
): Parcela[] {
  const n = Math.max(1, Math.floor(numParcelas));
  const primeiro = mesPrimeiraParcela(dataCompra, formaPagamento, cartao);
  return dividirValor(valorTotal, n).map((valor, i) => ({
    numero: i + 1,
    total_parcelas: n,
    valor,
    mes_referencia: somaMeses(primeiro, i),
  }));
}

/** Aceita só SELECT/WITH de uma instrução, sem nada que escreva no banco. */
export function sqlSomenteLeitura(sql: string): boolean {
  const s = sql.trim().replace(/;\s*$/, "");
  if (s.includes(";")) return false;
  if (!/^(select|with)\b/i.test(s)) return false;
  return !/\b(insert|update|delete|drop|alter|create|replace|attach|detach|pragma|vacuum|reindex)\b/i.test(s);
}

/** Compara números de WhatsApp ignorando o "9" extra de celulares brasileiros. */
export function mesmoNumero(a: string, b: string): boolean {
  const norm = (n: string) => {
    const d = n.replace(/\D/g, "");
    return d.startsWith("55") && d.length === 13 ? d.slice(0, 4) + d.slice(5) : d;
  };
  return norm(a) === norm(b);
}
