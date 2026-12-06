const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "if", "in",
  "into", "is", "it", "no", "not", "of", "on", "or", "such", "that", "the",
  "their", "then", "there", "these", "they", "this", "to", "was", "will", "with",
  "would", "could", "should", "what", "which", "who", "whom", "how", "why",
  "when", "where", "from", "have", "has", "had", "were", "been", "being",
  "we", "our", "you", "your", "i", "my", "me", "he", "his", "him", "she", "her",
  "they", "them", "its", "about", "can", "did", "do", "does", "done", "all",
  "more", "most", "other", "some", "than", "too", "very", "just", "also",
]);

function normalizeToken(token: string): string {
  if (token.length <= 3) return token;
  if (token.endsWith("ies") && token.length > 5) return `${token.slice(0, -3)}y`;
  if (token.endsWith("ing") && token.length > 6) return token.slice(0, -3);
  if (token.endsWith("ed") && token.length > 5) return token.slice(0, -2);
  if (token.endsWith("es") && token.length > 5) return token.slice(0, -2);
  if (token.endsWith("s") && !token.endsWith("ss") && token.length > 4) {
    return token.slice(0, -1);
  }
  return token;
}

export function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  const result: string[] = [];
  for (const raw of matches) {
    if (STOPWORDS.has(raw)) continue;
    const norm = normalizeToken(raw);
    if (norm.length >= 2 && !STOPWORDS.has(norm)) {
      result.push(norm);
    }
  }
  return result;
}

export function computeIdf(tokenLists: string[][]): {
  idf: Record<string, number>;
  avgDocLength: number;
} {
  const N = tokenLists.length;
  if (N === 0) return { idf: {}, avgDocLength: 0 };

  const df = new Map<string, number>();
  let totalLength = 0;

  for (const tokens of tokenLists) {
    totalLength += tokens.length;
    const unique = new Set(tokens);
    for (const term of unique) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const idf: Record<string, number> = {};
  for (const [term, freq] of df.entries()) {
    // Standard Robertson-Sparck Jones BM25 IDF with smoothing
    idf[term] = Math.log(1 + (N - freq + 0.5) / (freq + 0.5));
  }

  return {
    idf,
    avgDocLength: totalLength / N,
  };
}

export function scoreBm25(
  queryTokens: string[],
  docTokens: string[],
  idf: Record<string, number>,
  avgDocLength: number,
  k1 = 1.5,
  b = 0.75,
): number {
  if (queryTokens.length === 0 || docTokens.length === 0 || avgDocLength <= 0) {
    return 0;
  }

  const tfMap = new Map<string, number>();
  for (const token of docTokens) {
    tfMap.set(token, (tfMap.get(token) ?? 0) + 1);
  }

  const uniqueQuery = new Set(queryTokens);
  const docLenRatio = docTokens.length / avgDocLength;
  let score = 0;

  for (const term of uniqueQuery) {
    const termIdf = idf[term];
    if (!termIdf) continue;
    const tf = tfMap.get(term) ?? 0;
    if (tf === 0) continue;

    const numerator = tf * (k1 + 1);
    const denominator = tf + k1 * (1 - b + b * docLenRatio);
    score += termIdf * (numerator / denominator);
  }

  return score;
}
