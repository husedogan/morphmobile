/**
 * src/engine/pdfOutline.ts
 * P6: Hierarchical PDF Bookmarks / Outlines (TOC) reader, writer, and automatic heading extractor.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFRef,
  PDFString,
} from 'pdf-lib';

export interface PdfOutlineNode {
  id: string;
  title: string;
  page: number; // 1-based page number
  children: PdfOutlineNode[];
}

function decodeTitle(obj: unknown): string {
  if (!obj) return '';
  if (obj instanceof PDFHexString) {
    try {
      return obj.decodeText();
    } catch {
      return obj.asString();
    }
  }
  if (obj instanceof PDFString) {
    try {
      return obj.decodeText();
    } catch {
      return obj.asString();
    }
  }
  return String(obj);
}

/** O-11: Builds a lookup map of named destinations from both catalog `/Dests` dict and `/Names /Dests` name tree. */
function buildNamedDestsMap(doc: PDFDocument): Map<string, unknown> {
  const map = new Map<string, unknown>();

  // 1. PDF 1.1 catalog `/Dests` dictionary
  const directDests = doc.catalog.lookupMaybe(PDFName.of('Dests'), PDFDict);
  if (directDests) {
    for (const [k, v] of directDests.entries()) {
      const name = k.decodeText();
      map.set(name, v);
    }
  }

  // 2. PDF 1.2+ catalog `/Names /Dests` name tree
  const namesDict = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  const destsTree = namesDict?.lookupMaybe(PDFName.of('Dests'), PDFDict);
  if (destsTree) {
    const visited = new Set<PDFDict>();
    const walkTree = (node: PDFDict, depth = 0) => {
      if (depth > 32 || visited.has(node)) return;
      visited.add(node);
      const namesArr = node.lookupMaybe(PDFName.of('Names'), PDFArray);
      if (namesArr) {
        for (let i = 0; i + 1 < namesArr.size(); i += 2) {
          const rawKey = doc.context.lookup(namesArr.get(i));
          const keyStr =
            rawKey instanceof PDFName
              ? rawKey.decodeText()
              : decodeTitle(rawKey);
          if (keyStr) {
            map.set(keyStr, namesArr.get(i + 1));
          }
        }
      }
      const kidsArr = node.lookupMaybe(PDFName.of('Kids'), PDFArray);
      if (kidsArr) {
        for (let i = 0; i < kidsArr.size(); i++) {
          const child = doc.context.lookupMaybe(kidsArr.get(i), PDFDict);
          if (child) walkTree(child, depth + 1);
        }
      }
    };
    walkTree(destsTree);
  }

  return map;
}

function resolveDestPageNumber(
  doc: PDFDocument,
  destObj: unknown,
  pageRefMap: Map<string, number>,
  namedDests: Map<string, unknown>
): number {
  let dest = destObj;
  if (dest instanceof PDFRef) {
    dest = doc.context.lookup(dest);
  }
  // O-11: Resolve named destinations (`PDFName`, `PDFString`, `PDFHexString`)
  if (dest instanceof PDFName || dest instanceof PDFString || dest instanceof PDFHexString) {
    const destName = dest instanceof PDFName ? dest.decodeText() : decodeTitle(dest);
    let resolved = namedDests.get(destName);
    if (resolved instanceof PDFRef) {
      resolved = doc.context.lookup(resolved);
    }
    if (resolved instanceof PDFDict) {
      resolved = resolved.lookup(PDFName.of('D'));
    }
    dest = resolved;
  } else if (dest instanceof PDFDict) {
    dest = dest.lookup(PDFName.of('D'));
  }

  if (dest instanceof PDFArray && dest.size() > 0) {
    const first = dest.get(0);
    if (first instanceof PDFRef) {
      const found = pageRefMap.get(first.toString());
      if (found) return found;
    } else if (first instanceof PDFNumber) {
      return Math.max(1, Math.min(doc.getPageCount(), first.asNumber() + 1));
    }
  }
  return 1;
}

/**
 * Reads hierarchical PDF bookmarks (`/Outlines`) into a clean tree of `{id, title, page, children}`.
 */
export async function readPdfOutlines(
  pdfBytes: Uint8Array | ArrayBuffer
): Promise<PdfOutlineNode[]> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const outlinesRoot = doc.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict);
  if (!outlinesRoot) return [];

  const pageRefMap = new Map<string, number>();
  const pages = doc.getPages();
  for (let i = 0; i < pages.length; i++) {
    pageRefMap.set(pages[i].ref.toString(), i + 1);
  }
  const namedDests = buildNamedDestsMap(doc);

  let seq = 0;
  const visited = new Set<string>();

  const walkLevel = (firstRef: unknown, depth: number): PdfOutlineNode[] => {
    if (depth > 8) return [];
    const nodes: PdfOutlineNode[] = [];
    let currentRef = firstRef;
    let guard = 0;
    while (currentRef instanceof PDFRef && guard < 1000) {
      guard++;
      const refKey = currentRef.toString();
      if (visited.has(refKey)) break;
      visited.add(refKey);

      const item = doc.context.lookupMaybe(currentRef, PDFDict);
      if (!item) break;

      const title = decodeTitle(item.lookup(PDFName.of('Title'))).trim() || `Section ${seq + 1}`;
      let pageNum = 1;
      const directDest = item.get(PDFName.of('Dest'));
      if (directDest) {
        pageNum = resolveDestPageNumber(doc, directDest, pageRefMap, namedDests);
      } else {
        const action = item.lookupMaybe(PDFName.of('A'), PDFDict);
        if (action) {
          const s = action.lookup(PDFName.of('S'));
          if (s === PDFName.of('GoTo')) {
            const d = action.get(PDFName.of('D'));
            if (d) pageNum = resolveDestPageNumber(doc, d, pageRefMap, namedDests);
          }
        }
      }

      const firstChild = item.get(PDFName.of('First'));
      const children = firstChild instanceof PDFRef ? walkLevel(firstChild, depth + 1) : [];

      seq++;
      nodes.push({
        id: `ol-${seq}`,
        title,
        page: Math.max(1, Math.min(Math.max(1, pages.length), pageNum)),
        children,
      });

      currentRef = item.get(PDFName.of('Next'));
    }
    return nodes;
  };

  const firstTop = outlinesRoot.get(PDFName.of('First'));
  return firstTop instanceof PDFRef ? walkLevel(firstTop, 0) : [];
}

/**
 * Writes a hierarchical bookmark tree into the PDF catalog's `/Outlines` and sets `/PageMode /UseOutlines`.
 * Passing an empty array clears `/Outlines`.
 */
export async function writePdfOutlines(
  pdfBytes: Uint8Array | ArrayBuffer,
  tree: PdfOutlineNode[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const pages = doc.getPages();
  const pageCount = pages.length;

  if (!tree || tree.length === 0 || pageCount === 0) {
    doc.catalog.delete(PDFName.of('Outlines'));
    // D-1: Also clear /PageMode /UseOutlines when outlines are removed
    if (doc.catalog.lookup(PDFName.of('PageMode')) === PDFName.of('UseOutlines')) {
      doc.catalog.delete(PDFName.of('PageMode'));
    }
    return new Uint8Array(await doc.save({useObjectStreams: true}));
  }

  const ctx = doc.context;
  const rootDict = ctx.obj({Type: PDFName.of('Outlines')});
  const rootRef = ctx.register(rootDict);

  const buildLevel = (
    nodes: PdfOutlineNode[],
    parentRef: PDFRef
  ): {firstRef: PDFRef; lastRef: PDFRef; visibleCount: number} | null => {
    const valid = nodes.filter((n) => n && n.title.trim().length > 0);
    if (valid.length === 0) return null;

    const refs: PDFRef[] = [];
    const dicts: PDFDict[] = [];
    let totalVisible = 0;

    for (const node of valid) {
      const targetPageIdx = Math.max(0, Math.min(pageCount - 1, Math.round(node.page || 1) - 1));
      const targetPage = pages[targetPageIdx];
      const destArray = ctx.obj([targetPage.ref, PDFName.of('XYZ'), PDFNull, PDFNull, PDFNull]);
      // O-10: ISO 32000-1 Table 153 prohibits both /Dest and /A on the same outline item — write /Dest only
      const itemDict = ctx.obj({
        Title: PDFHexString.fromText(node.title.trim()),
        Parent: parentRef,
        Dest: destArray,
      });
      const itemRef = ctx.register(itemDict);
      refs.push(itemRef);
      dicts.push(itemDict);
      totalVisible += 1;

      if (node.children && node.children.length > 0) {
        const sub = buildLevel(node.children, itemRef);
        if (sub) {
          itemDict.set(PDFName.of('First'), sub.firstRef);
          itemDict.set(PDFName.of('Last'), sub.lastRef);
          itemDict.set(PDFName.of('Count'), PDFNumber.of(sub.visibleCount));
          totalVisible += sub.visibleCount;
        }
      }
    }

    for (let i = 0; i < dicts.length; i++) {
      if (i > 0) dicts[i].set(PDFName.of('Prev'), refs[i - 1]);
      if (i < dicts.length - 1) dicts[i].set(PDFName.of('Next'), refs[i + 1]);
    }

    return {
      firstRef: refs[0],
      lastRef: refs[refs.length - 1],
      visibleCount: totalVisible,
    };
  };

  const built = buildLevel(tree, rootRef);
  if (built) {
    rootDict.set(PDFName.of('First'), built.firstRef);
    rootDict.set(PDFName.of('Last'), built.lastRef);
    rootDict.set(PDFName.of('Count'), PDFNumber.of(built.visibleCount));
    doc.catalog.set(PDFName.of('Outlines'), rootRef);
    doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  }

  return new Uint8Array(await doc.save({useObjectStreams: true}));
}

/**
 * Generates an automatic outline (TOC) by picking the first prominent heading line on each page
 * using `pdfjs-dist` text item font height/transform metadata.
 */
export async function generateAutoOutlinesFromPages(
  pdfBytes: Uint8Array | ArrayBuffer,
  maxPages = 80
): Promise<PdfOutlineNode[]> {
  const bytes = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  const pdfjsLib = await import('pdfjs-dist');
  const {ensurePdfWorker} = await import('./pdfOps');
  await ensurePdfWorker();
  const task = pdfjsLib.getDocument({data: bytes.slice()});
  const pdf = await task.promise;
  const out: PdfOutlineNode[] = [];
  try {
    const count = Math.min(pdf.numPages, maxPages);
    for (let p = 1; p <= count; p++) {
      const page = await pdf.getPage(p);
      try {
        const tc = await page.getTextContent();
        type Candidate = {str: string; size: number; y: number};
        const candidates: Candidate[] = [];
        for (const raw of tc.items) {
          const item = raw as {str?: string; height?: number; transform?: number[]};
          const str = (item.str || '').replace(/\s+/g, ' ').trim();
          if (str.length < 3 || str.length > 120) continue;
          const t = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
          const size = Math.max(item.height || 0, Math.hypot(t[2] || 0, t[3] || 0));
          candidates.push({str, size, y: t[5] || 0});
        }
        if (candidates.length === 0) continue;
        const maxSize = Math.max(...candidates.map((c) => c.size));
        // Pick top-most line whose font size is close to page's largest heading size
        const prominent = candidates
          .filter((c) => c.size >= maxSize * 0.85)
          .sort((a, b) => b.y - a.y);
        const chosen = prominent[0] || candidates[0];
        if (chosen) {
          out.push({
            id: `auto-ol-${p}`,
            title: chosen.str.slice(0, 90),
            page: p,
            children: [],
          });
        }
      } finally {
        page.cleanup?.();
      }
    }
  } finally {
    await task.destroy().catch(() => {});
  }
  return out;
}
