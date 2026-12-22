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
  // [D-08] Optional rich metadata fields for full-text, tag & folder search
  tags?: string[];
  folderName?: string;
  tool?: string;
  notes?: string;
  summary?: string;
}

export type SearchMatchVia = 'title' | 'tag' | 'folder' | 'meta';

export interface SearchHit extends SearchableEntry {
  score: number;
  matchedVia?: SearchMatchVia;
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
    const normTags = normalizeTurkishSearch((entry.tags || []).join(' '));
    const normFolder = normalizeTurkishSearch(entry.folderName || '');
    const normMeta = normalizeTurkishSearch(
      [entry.tool || '', entry.notes || '', entry.summary || ''].filter(Boolean).join(' ')
    );
    const combined = `${normTitle} ${normSub} ${normKw} ${normTags} ${normFolder} ${normMeta}`.trim();

    if (!tokens.every((tok) => combined.includes(tok))) continue;

    let score = 10;
    let matchedVia: SearchMatchVia = 'title';
    if (normTitle === query) score += 100;
    else if (normTitle.startsWith(query)) score += 60;
    else if (normTitle.includes(query)) score += 35;
    else if (normFolder && tokens.every((tok) => normFolder.includes(tok))) {
      score += 26;
      matchedVia = 'folder';
    } else if (normTags && tokens.every((tok) => normTags.includes(tok))) {
      score += 24;
      matchedVia = 'tag';
    } else if (normKw.includes(query)) {
      score += 20;
      matchedVia = 'meta';
    } else if (normMeta && tokens.some((tok) => normMeta.includes(tok))) {
      score += 18;
      matchedVia = 'meta';
    } else if (normTags && tokens.some((tok) => normTags.includes(tok))) {
      score += 16;
      matchedVia = 'tag';
    } else if (normFolder && tokens.some((tok) => normFolder.includes(tok))) {
      score += 16;
      matchedVia = 'folder';
    } else if (!tokens.every((tok) => normTitle.includes(tok))) {
      matchedVia = 'meta';
    }

    // Slight priority to tools over settings/files on exact tie
    if (entry.kind === 'tool') score += 4;
    else if (entry.kind === 'library') score += 2;

    hits.push({...entry, score, matchedVia});
  }

  hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return hits.slice(0, limit);
}
