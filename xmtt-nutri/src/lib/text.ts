/**
 * Normalização de texto para busca sem acento e sem diferenciar maiúsculas.
 */

export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();
}

export function tokens(query: string): string[] {
  return normalize(query).split(' ').filter(Boolean);
}

/**
 * Pontuação de relevância (maior = melhor); -1 quando algum termo não aparece.
 * Prioriza nome que começa com o primeiro termo e termos que iniciam palavras.
 */
export function matchScore(normalizedName: string, queryTokens: string[]): number {
  if (queryTokens.length === 0) return 0;
  let score = 0;
  const words = normalizedName.split(' ');
  for (const t of queryTokens) {
    const idx = normalizedName.indexOf(t);
    if (idx < 0) return -1;
    if (words.some((w) => w.startsWith(t))) score += 10;
    if (words.includes(t)) score += 5;
  }
  if (normalizedName.startsWith(queryTokens[0])) score += 25;
  // nomes mais curtos primeiro em empate ("Banana, prata" antes de "Banana, doce em barra")
  score -= Math.min(10, words.length);
  return score;
}

/** Primeira letra maiúscula. */
export function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Remove espaços duplicados e corta bordas. */
export function cleanName(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** "ao Almoço", "à Janta": artigo pelo gênero provável do primeiro nome da refeição. */
export function toMeal(name: string): string {
  const first = name.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  const feminine = /a$/.test(first) && first !== 'dia';
  return `${feminine ? 'à' : 'ao'} ${name.trim()}`;
}
