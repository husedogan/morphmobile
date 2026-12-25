// [OF-01, OF-03, OF-04, N-03, N-05, N-06]
// Document Find/Replace + Stats, Ordered PPTX Reader, Unified Privacy Metadata Inspector,
// Password Strength + Multi-File MorphLock AES-256-GCM Container, and Batch QR-to-ZIP Generator

import JSZip from 'jszip';
import {PDFDocument} from 'pdf-lib';

// ============================================================================
// OF-01 & OF-04: Plain Text / Markdown / Code Find & Replace + Stats
// ============================================================================

export interface FindReplaceOptions {
  caseSensitive?: boolean;
  wholeWord?: boolean;
  replaceAll?: boolean;
}

export interface FindReplaceResult {
  output: string;
  matchCount: number;
  replacedCount: number;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function findReplaceText(
  source: string,
  query: string,
  replacement: string,
  options?: FindReplaceOptions
): FindReplaceResult {
  if (!query) return {output: source, matchCount: 0, replacedCount: 0};
  const escaped = escapeRegExp(query);
  const pattern = options?.wholeWord ? `\\b${escaped}\\b` : escaped;
  const countRe = new RegExp(pattern, options?.caseSensitive ? 'g' : 'gi');
  const matches = source.match(countRe);
  const matchCount = matches ? matches.length : 0;
  if (matchCount === 0) return {output: source, matchCount: 0, replacedCount: 0};

  const replaceFlags = `${options?.replaceAll === false ? '' : 'g'}${options?.caseSensitive ? '' : 'i'}`;
  const replaceRe = new RegExp(pattern, replaceFlags);
  const output = source.replace(replaceRe, () => replacement);
  return {
    output,
    matchCount,
    replacedCount: options?.replaceAll === false ? 1 : matchCount,
  };
}

export interface DocumentStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  lines: number;
  readingTimeMin: number;
}

export function countDocumentStats(text: string): DocumentStats {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const lines = text ? text.split(/\r?\n/).length : 0;
  const characters = text.length;
  const charactersNoSpaces = text.replace(/\s/g, '').length;
  const readingTimeMin = Math.max(1, Math.ceil(words / 200));
  return {words, characters, charactersNoSpaces, lines, readingTimeMin};
}

// ============================================================================
// OF-03: Ordered PPTX Slide Reader (parses ppt/presentation.xml + rels)
// ============================================================================

export interface PptxSlideCard {
  slideNumber: number;
  path: string;
  title: string;
  paragraphs: string[];
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export async function extractOrderedPptxSlides(pptxBytes: Uint8Array): Promise<PptxSlideCard[]> {
  const zip = await JSZip.loadAsync(pptxBytes);
  const orderedPaths: string[] = [];

  const presXml = await zip.file('ppt/presentation.xml')?.async('string');
  const relsXml = await zip.file('ppt/_rels/presentation.xml.rels')?.async('string');

  if (presXml && relsXml) {
    const ridToTarget = new Map<string, string>();
    const relRe = /<Relationship\b[^>]*>/g;
    let m: RegExpExecArray | null;
    while ((m = relRe.exec(relsXml)) !== null) {
      const tag = m[0];
      const idM = /Id="([^"]+)"/.exec(tag);
      const tgtM = /Target="([^"]+)"/.exec(tag);
      if (idM && tgtM) {
        const cleanTarget = tgtM[1].replace(/^\/+/, '');
        ridToTarget.set(idM[1], cleanTarget.startsWith('ppt/') ? cleanTarget : `ppt/${cleanTarget}`);
      }
    }

    const sldIdRe = /<p:sldId\b[^>]*r:id="([^"]+)"[^>]*\/?>/g;
    while ((m = sldIdRe.exec(presXml)) !== null) {
      const path = ridToTarget.get(m[1]);
      if (path && zip.file(path)) orderedPaths.push(path);
    }
  }

  // Fallback to numeric slide sorting if presentation.xml lacked explicit list
  if (orderedPaths.length === 0) {
    const fallback = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
      .sort((a, b) => {
        const na = parseInt(/slide(\d+)\.xml/i.exec(a)?.[1] || '0', 10);
        const nb = parseInt(/slide(\d+)\.xml/i.exec(b)?.[1] || '0', 10);
        return na - nb;
      });
    orderedPaths.push(...fallback);
  }

  const cards: PptxSlideCard[] = [];
  for (let i = 0; i < orderedPaths.length; i++) {
    const path = orderedPaths[i];
    const xml = await zip.file(path)?.async('string');
    if (!xml) continue;
    const paragraphs: string[] = [];
    const pBlocks = xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) ?? [];
    for (const pb of pBlocks) {
      const texts: string[] = [];
      const tRe = /<a:t[^>]*>([\s\S]*?)<\/a:t>/g;
      let tm: RegExpExecArray | null;
      while ((tm = tRe.exec(pb)) !== null) {
        texts.push(decodeXmlEntities(tm[1]));
      }
      const joined = texts.join('').trim();
      if (joined) paragraphs.push(joined);
    }
    cards.push({
      slideNumber: i + 1,
      path,
      title: paragraphs[0] || `Slide ${i + 1}`,
      paragraphs: paragraphs.slice(1),
    });
  }
  return cards;
}

// ============================================================================
// N-03: Unified Offline Privacy & Metadata Inspector (JPEG EXIF/GPS + PDF + DOCX)
// ============================================================================

export interface PrivacyFinding {
  category: 'exif' | 'gps' | 'author' | 'pdf_meta' | 'comments' | 'embedded_files';
  severity: 'high' | 'medium' | 'low';
  labelTr: string;
  labelEn: string;
  detail: string;
}

export interface PrivacyInspectionReport {
  fileKind: 'jpeg' | 'pdf' | 'docx' | 'other';
  findings: PrivacyFinding[];
  riskLevel: 'clean' | 'medium' | 'high';
}

export async function scanPrivacyMetadata(
  bytes: Uint8Array,
  fileName: string
): Promise<PrivacyInspectionReport> {
  const lower = fileName.toLowerCase();
  const findings: PrivacyFinding[] = [];

  // 1. JPEG EXIF / GPS APP1 marker scan
  if ((bytes[0] === 0xff && bytes[1] === 0xd8) || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    const ascii = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
    if (ascii.includes('Exif\0\0')) {
      findings.push({
        category: 'exif',
        severity: 'medium',
        labelTr: 'EXIF Kamera Üstverisi',
        labelEn: 'EXIF Camera Metadata',
        detail: 'APP1 Exif segment present',
      });
    }
    if (ascii.includes('GPS') || ascii.includes('GPSInfo')) {
      findings.push({
        category: 'gps',
        severity: 'high',
        labelTr: 'GPS Konum Verisi Tespit Edildi',
        labelEn: 'GPS Location Metadata Detected',
        detail: 'GPS tags found inside image header',
      });
    }
    return finalizePrivacyReport('jpeg', findings);
  }

  // 2. PDF Info dictionary inspection
  if (lower.endsWith('.pdf') || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) {
    try {
      const doc = await PDFDocument.load(bytes, {ignoreEncryption: true});
      const author = doc.getAuthor();
      const creator = doc.getCreator();
      const producer = doc.getProducer();
      const title = doc.getTitle();
      if (author) {
        findings.push({
          category: 'author',
          severity: 'high',
          labelTr: 'PDF Yazar Adı',
          labelEn: 'PDF Author Name',
          detail: author,
        });
      }
      if (creator || producer || title) {
        findings.push({
          category: 'pdf_meta',
          severity: 'low',
          labelTr: 'PDF Belge Üstverisi',
          labelEn: 'PDF Document Metadata',
          detail: [title, creator, producer].filter(Boolean).join(' · '),
        });
      }
    } catch {
      // Encrypted or non-standard PDF
    }
    return finalizePrivacyReport('pdf', findings);
  }

  // 3. DOCX / XLSX / PPTX OOXML metadata & comments inspection
  if (lower.endsWith('.docx') || lower.endsWith('.xlsx') || lower.endsWith('.pptx')) {
    try {
      const zip = await JSZip.loadAsync(bytes);
      const coreXml = await zip.file('docProps/core.xml')?.async('string');
      if (coreXml) {
        const creator = /<dc:creator[^>]*>([^<]+)<\/dc:creator>/i.exec(coreXml)?.[1]?.trim();
        const lastModBy = /<cp:lastModifiedBy[^>]*>([^<]+)<\/cp:lastModifiedBy>/i.exec(coreXml)?.[1]?.trim();
        if (creator || lastModBy) {
          findings.push({
            category: 'author',
            severity: 'high',
            labelTr: 'Office Yazar / Son Düzenleyen',
            labelEn: 'Office Author / Last Modified By',
            detail: [creator, lastModBy].filter(Boolean).join(' / '),
          });
        }
      }
      const commentsXml = await zip.file('word/comments.xml')?.async('string');
      if (commentsXml && commentsXml.includes('<w:comment')) {
        findings.push({
          category: 'comments',
          severity: 'high',
          labelTr: 'Belge İçi Gizli Yorumlar',
          labelEn: 'Embedded Document Comments',
          detail: 'word/comments.xml contains review comments',
        });
      }
    } catch {
      // ignore invalid zip
    }
    return finalizePrivacyReport('docx', findings);
  }

  return finalizePrivacyReport('other', findings);
}

function finalizePrivacyReport(
  fileKind: PrivacyInspectionReport['fileKind'],
  findings: PrivacyFinding[]
): PrivacyInspectionReport {
  const riskLevel = findings.some((f) => f.severity === 'high')
    ? 'high'
    : findings.length > 0
      ? 'medium'
      : 'clean';
  return {fileKind, findings, riskLevel};
}

// ============================================================================
// N-05: Password Strength Estimator + Multi-File .morphlock (AES-256-GCM)
// ============================================================================

export interface PasswordStrengthReport {
  score: 0 | 1 | 2 | 3 | 4;
  entropyBits: number;
  labelTr: string;
  labelEn: string;
}

export function estimatePasswordStrength(password: string): PasswordStrengthReport {
  if (!password) {
    return {score: 0, entropyBits: 0, labelTr: 'Boş', labelEn: 'Empty'};
  }
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(password)) pool += 32;
  const entropyBits = Math.round(password.length * Math.log2(Math.max(2, pool)));

  if (entropyBits < 28 || password.length < 6) {
    return {score: 1, entropyBits, labelTr: 'Zayıf', labelEn: 'Weak'};
  }
  if (entropyBits < 45) {
    return {score: 2, entropyBits, labelTr: 'Orta', labelEn: 'Fair'};
  }
  if (entropyBits < 65) {
    return {score: 3, entropyBits, labelTr: 'Güçlü', labelEn: 'Strong'};
  }
  return {score: 4, entropyBits, labelTr: 'Çok Güçlü', labelEn: 'Very Strong'};
}

const MORPHLOCK_MAGIC = new Uint8Array([0x4d, 0x4c, 0x4b, 0x32]); // "MLK2"

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {name: 'PBKDF2', salt: salt as BufferSource, iterations: 120000, hash: 'SHA-256'},
    baseKey,
    {name: 'AES-GCM', length: 256},
    false,
    ['encrypt', 'decrypt']
  );
}

/** Packs multiple files into a ZIP and encrypts with AES-256-GCM + PBKDF2-SHA256 */
export async function packMultiFileMorphLock(
  files: Array<{name: string; bytes: Uint8Array}>,
  password: string
): Promise<Uint8Array> {
  if (!password || password.length < 4) {
    throw new Error('Şifreleme parolası en az 4 karakter olmalıdır.');
  }
  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.name, f.bytes);
  }
  const zipBytes = await zip.generateAsync({type: 'uint8array', compression: 'DEFLATE'});
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const cipher = new Uint8Array(
    await globalThis.crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, zipBytes as BufferSource)
  );

  const out = new Uint8Array(4 + 16 + 12 + cipher.byteLength);
  out.set(MORPHLOCK_MAGIC, 0);
  out.set(salt, 4);
  out.set(iv, 20);
  out.set(cipher, 32);
  return out;
}

export async function unpackMultiFileMorphLock(
  lockedBytes: Uint8Array,
  password: string
): Promise<Array<{name: string; bytes: Uint8Array}>> {
  if (lockedBytes.byteLength < 36) throw new Error('Invalid MorphLock archive');
  for (let i = 0; i < 4; i++) {
    if (lockedBytes[i] !== MORPHLOCK_MAGIC[i]) {
      throw new Error('Unsupported MorphLock header');
    }
  }
  const salt = lockedBytes.slice(4, 20);
  const iv = lockedBytes.slice(20, 32);
  const cipher = lockedBytes.slice(32);
  const key = await deriveAesKey(password, salt);
  const plainBuf = await globalThis.crypto.subtle.decrypt({name: 'AES-GCM', iv}, key, cipher);
  const zip = await JSZip.loadAsync(new Uint8Array(plainBuf));
  const results: Array<{name: string; bytes: Uint8Array}> = [];
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    results.push({name, bytes: await entry.async('uint8array')});
  }
  return results;
}

// ============================================================================
// N-06: Batch QR Code Generator (List/CSV -> ZIP of SVG/PNG QR files)
// ============================================================================

export async function generateBatchQrZip(
  entries: Array<{label: string; payload: string}>,
  options?: {
    errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
    width?: number;
    color?: {dark?: string; light?: string};
  }
): Promise<{zipBytes: Uint8Array; count: number}> {
  const QRCode = await import('qrcode');
  const zip = new JSZip();
  const ecc = options?.errorCorrectionLevel ?? 'M';
  const width = options?.width ?? 512;
  const color = options?.color;
  const manifestLines: string[] = ['index,label,filename,payload'];

  let count = 0;
  for (let i = 0; i < entries.length; i++) {
    const payload = entries[i].payload.trim();
    if (!payload) continue;
    count += 1;
    const safeLabel = (entries[i].label || `qr_${count}`)
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 48);
    const filename = `${String(count).padStart(3, '0')}_${safeLabel}.svg`;
    const svg = await QRCode.toString(payload, {
      type: 'svg',
      errorCorrectionLevel: ecc,
      width,
      margin: 2,
      ...(color ? {color} : {}),
    });
    zip.file(filename, svg);
    manifestLines.push(`${count},"${safeLabel}","${filename}","${payload.replace(/"/g, '""')}"`);
  }
  zip.file('manifest.csv', '\uFEFF' + manifestLines.join('\n'));
  const zipBytes = await zip.generateAsync({type: 'uint8array', compression: 'DEFLATE'});
  return {zipBytes, count};
}
