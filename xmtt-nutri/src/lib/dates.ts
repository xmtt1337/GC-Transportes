/**
 * Datas do diário como texto local "AAAA-MM-DD". Conta feita ao meio-dia local para
 * não sofrer com horário de verão.
 */

const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const WEEKDAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function isISODate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toISODate(parseISODate(s)) === s;
}

export function todayISO(now: Date = new Date()): string {
  return toISODate(now);
}

export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Dias de `a` até `b` (b - a). */
export function diffDays(a: string, b: string): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}

/** "sábado, 6 de dezembro" (+ ano quando diferente do atual). */
export function formatLong(iso: string, now: Date = new Date()): string {
  const d = parseISODate(iso);
  const base = `${WEEKDAYS[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} de ${d.getFullYear()}`;
}

/** "sáb, 6 dez" */
export function formatShort(iso: string): string {
  const d = parseISODate(iso);
  return `${WEEKDAYS_SHORT[d.getDay()]}, ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

/** "06/12" */
export function formatDayMonth(iso: string): string {
  const d = parseISODate(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/** "06/12/2026" */
export function formatFull(iso: string): string {
  const d = parseISODate(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** "Hoje", "Ontem", "Amanhã" ou o dia da semana com inicial maiúscula. */
export function relativeDayLabel(iso: string, now: Date = new Date()): string {
  const delta = diffDays(todayISO(now), iso);
  if (delta === 0) return 'Hoje';
  if (delta === -1) return 'Ontem';
  if (delta === 1) return 'Amanhã';
  const w = WEEKDAYS[parseISODate(iso).getDay()];
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** "dezembro de 2026" */
export function monthLabel(year: number, month0: number): string {
  return `${MONTHS[month0]} de ${year}`;
}

export function monthShort(month0: number): string {
  return MONTHS_SHORT[month0];
}

/**
 * Grade do mês começando no domingo: semanas de 7 posições, `null` fora do mês.
 */
export function monthGrid(year: number, month0: number): (string | null)[][] {
  const first = new Date(year, month0, 1, 12);
  const daysInMonth = new Date(year, month0 + 1, 0, 12).getDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < first.getDay(); i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) cells.push(toISODate(new Date(year, month0, day, 12)));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Lista de datas de `from` a `to`, inclusive. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Minutos desde 00:00 para "HH:MM". */
export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function isValidTime(hhmm: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return false;
  return Number(m[1]) < 24 && Number(m[2]) < 60;
}

/** Normaliza "7:5", "0730", "7.30" → "07:30"; inválido → null. */
export function normalizeTime(text: string): string | null {
  const digits = text.replace(/[^\d]/g, '');
  let h: number;
  let m: number;
  if (/^\d{1,2}[:h.]\d{1,2}$/.test(text.trim())) {
    const [a, b] = text.trim().split(/[:h.]/);
    h = Number(a);
    m = Number(b);
  } else if (digits.length === 3 || digits.length === 4) {
    h = Number(digits.slice(0, digits.length - 2));
    m = Number(digits.slice(-2));
  } else if (digits.length === 1 || digits.length === 2) {
    h = Number(digits);
    m = 0;
  } else return null;
  if (h > 23 || m > 59) return null;
  return `${pad(h)}:${pad(m)}`;
}

/** Timestamp ISO para gravar no banco. */
export function nowStamp(): string {
  return new Date().toISOString();
}
