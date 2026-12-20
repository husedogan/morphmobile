// [UX-01] Global Search Engine with Turkish İ/ı & diacritic-tolerant ranking across Tools, Library, and Settings

export type SearchItemKind = 'tool' | 'library' | 'setting';

export interface SearchableEntry {
  id: string;
  kind: SearchItemKind;
  title: string;
  subtitle?: string;
  keywords?: string;
  badge?: string;
  payload?: unknown;
}

export interface SearchHit extends SearchableEntry {
  score: number;
}

/**
 * Normalizes Turkish uppercase/lowercase dotted & dotless I/İ/ı/i and strips diacritics
 * so "İNDİR", "indir", "IŞIK", "isik", "ŞİFRE", "sifre" all match accurately.
 */
export function normalizeTurkishSearch(input: string): string {
  return (input || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchGlobalEntries(
  entries: SearchableEntry[],
  rawQuery: string,
  options?: {limit?: number; kinds?: SearchItemKind[]}
): SearchHit[] {
  const limit = Math.max(1, options?.limit ?? 30);
  const allowedKinds = options?.kinds ? new Set(options.kinds) : null;
  const query = normalizeTurkishSearch(rawQuery);
  if (!query) {
    return entries
      .filter((e) => !allowedKinds || allowedKinds.has(e.kind))
      .slice(0, limit)
      .map((e) => ({...e, score: 1}));
  }

  const tokens = query.split(' ').filter(Boolean);
  const hits: SearchHit[] = [];

  for (const entry of entries) {
    if (allowedKinds && !allowedKinds.has(entry.kind)) continue;
    const normTitle = normalizeTurkishSearch(entry.title);
    const normSub = normalizeTurkishSearch(entry.subtitle || '');
    const normKw = normalizeTurkishSearch(entry.keywords || '');
    const combined = `${normTitle} ${normSub} ${normKw}`.trim();

    if (!tokens.every((tok) => combined.includes(tok))) continue;

    let score = 10;
    if (normTitle === query) score += 100;
    else if (normTitle.startsWith(query)) score += 60;
    else if (normTitle.includes(query)) score += 35;
    else if (normKw.includes(query)) score += 20;

    // Slight priority to tools over settings/files on exact tie
    if (entry.kind === 'tool') score += 4;
    else if (entry.kind === 'library') score += 2;

    hits.push({...entry, score});
  }

  hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return hits.slice(0, limit);
}
