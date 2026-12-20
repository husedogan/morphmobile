// [DS-01, DS-02, DS-03, DS-05, DS-06, DS-07, EX-02]
// Offline Layered Graphic Design Engine: Brand Kit, Snap Guides, Magic Resize, SVG Shapes, Slide->PDF, JSON Template Share

import {PDFDocument, StandardFonts, rgb} from 'pdf-lib';

export type DesignLayerKind = 'text' | 'shape' | 'image';
export type DesignShapeKind = 'rect' | 'circle' | 'pill' | 'star' | 'badge' | 'line' | 'arrow';
export type MagicResizeMode = 'reflow' | 'scale' | 'pad';

export interface DesignLayer {
  id: string;
  kind: DesignLayerKind;
  name: string;
  x: number; // px in canvas space
  y: number;
  width: number;
  height: number;
  rotation?: number;
  opacity?: number;
  locked?: boolean;
  hidden?: boolean;
  // Text properties
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  letterSpacing?: number;
  lineHeight?: number;
  textAlign?: 'left' | 'center' | 'right';
  color?: string;
  // Shape properties
  shape?: DesignShapeKind;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  borderRadius?: number;
  // Image properties
  imageDataUrl?: string;
  // Brand kit binding
  brandRole?: 'primary' | 'secondary' | 'accent' | 'text' | 'surface';
}

export interface DesignPage {
  id: string;
  name: string;
  background: string;
  layers: DesignLayer[];
}

export interface DesignDocument {
  schemaVersion: 1;
  id: string;
  title: string;
  width: number;
  height: number;
  pages: DesignPage[];
  updatedAt: number;
}

export interface BrandKit {
  id: string;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  surfaceColor: string;
  textColor: string;
  headingFont: string;
  bodyFont: string;
  logoDataUrl?: string;
}

export const DEFAULT_BRAND_KIT: BrandKit = {
  id: 'default_brand',
  name: 'Morph Clean',
  primaryColor: '#0F172A',
  secondaryColor: '#334155',
  accentColor: '#3B82F6',
  surfaceColor: '#F8FAFC',
  textColor: '#0F172A',
  headingFont: 'Inter, system-ui, sans-serif',
  bodyFont: 'Inter, system-ui, sans-serif',
};

export interface CanvasSizePreset {
  id: string;
  labelTr: string;
  labelEn: string;
  width: number;
  height: number;
}

export const CANVAS_SIZE_PRESETS: CanvasSizePreset[] = [
  {id: 'ig_post', labelTr: 'Instagram Gönderi (1:1)', labelEn: 'Instagram Post (1:1)', width: 1080, height: 1080},
  {id: 'ig_story', labelTr: 'Story / Reels (9:16)', labelEn: 'Story / Reels (9:16)', width: 1080, height: 1920},
  {id: 'yt_thumb', labelTr: 'YouTube Kapak (16:9)', labelEn: 'YouTube Thumbnail (16:9)', width: 1280, height: 720},
  {id: 'slide_16_9', labelTr: 'Sunum Slaytı (16:9)', labelEn: 'Presentation Slide (16:9)', width: 1920, height: 1080},
  {id: 'a4_portrait', labelTr: 'A4 Afiş / Belge', labelEn: 'A4 Poster / Flyer', width: 1240, height: 1754},
  {id: 'biz_card', labelTr: 'Kartvizit', labelEn: 'Business Card', width: 1050, height: 600},
];

// ============================================================================
// DS-01: Smart Snap Guide Solver
// ============================================================================

export interface SnapResult {
  x: number;
  y: number;
  guidesX: number[];
  guidesY: number[];
}

export function computeSnapPosition(
  moving: {x: number; y: number; width: number; height: number},
  others: Array<{x: number; y: number; width: number; height: number}>,
  canvasWidth: number,
  canvasHeight: number,
  threshold = 8
): SnapResult {
  const targetXs = [0, canvasWidth / 2, canvasWidth];
  const targetYs = [0, canvasHeight / 2, canvasHeight];
  for (const o of others) {
    targetXs.push(o.x, o.x + o.width / 2, o.x + o.width);
    targetYs.push(o.y, o.y + o.height / 2, o.y + o.height);
  }

  let bestX = moving.x;
  let bestDx = threshold + 1;
  const guidesX: number[] = [];

  const candX = [
    {edge: moving.x, offset: 0},
    {edge: moving.x + moving.width / 2, offset: -moving.width / 2},
    {edge: moving.x + moving.width, offset: -moving.width},
  ];
  for (const c of candX) {
    for (const tx of targetXs) {
      const d = Math.abs(c.edge - tx);
      if (d <= threshold && d < bestDx) {
        bestDx = d;
        bestX = Math.round(tx + c.offset);
        guidesX.length = 0;
        guidesX.push(tx);
      }
    }
  }

  let bestY = moving.y;
  let bestDy = threshold + 1;
  const guidesY: number[] = [];
  const candY = [
    {edge: moving.y, offset: 0},
    {edge: moving.y + moving.height / 2, offset: -moving.height / 2},
    {edge: moving.y + moving.height, offset: -moving.height},
  ];
  for (const c of candY) {
    for (const ty of targetYs) {
      const d = Math.abs(c.edge - ty);
      if (d <= threshold && d < bestDy) {
        bestDy = d;
        bestY = Math.round(ty + c.offset);
        guidesY.length = 0;
        guidesY.push(ty);
      }
    }
  }

  return {x: bestX, y: bestY, guidesX, guidesY};
}

// ============================================================================
// DS-02: Brand Kit Application
// ============================================================================

export function applyBrandKitToDocument(doc: DesignDocument, kit: BrandKit): DesignDocument {
  return {
    ...doc,
    updatedAt: Date.now(),
    pages: doc.pages.map((page) => ({
      ...page,
      background: kit.surfaceColor,
      layers: page.layers.map((layer) => {
        const next: DesignLayer = {...layer};
        if (layer.kind === 'text') {
          next.fontFamily = (layer.fontSize ?? 24) >= 36 ? kit.headingFont : kit.bodyFont;
          if (layer.brandRole === 'accent') next.color = kit.accentColor;
          else if (layer.brandRole === 'secondary') next.color = kit.secondaryColor;
          else if (layer.brandRole === 'primary') next.color = kit.primaryColor;
          else next.color = kit.textColor;
        } else if (layer.kind === 'shape') {
          if (layer.brandRole === 'accent') next.fill = kit.accentColor;
          else if (layer.brandRole === 'secondary') next.fill = kit.secondaryColor;
          else if (layer.brandRole === 'surface') next.fill = kit.surfaceColor;
          else next.fill = kit.primaryColor;
        }
        return next;
      }),
    })),
  };
}

// ============================================================================
// DS-03: Magic Resize (Reflow / Scale / Pad across any aspect ratio)
// ============================================================================

export function magicResizeDocument(
  doc: DesignDocument,
  targetWidth: number,
  targetHeight: number,
  mode: MagicResizeMode = 'reflow'
): DesignDocument {
  const newW = Math.max(64, Math.round(targetWidth));
  const newH = Math.max(64, Math.round(targetHeight));
  const sx = newW / Math.max(1, doc.width);
  const sy = newH / Math.max(1, doc.height);
  const uniform = Math.min(sx, sy);

  const pages = doc.pages.map((page) => ({
    ...page,
    layers: page.layers.map((layer) => {
      if (mode === 'pad') {
        const dx = Math.round((newW - doc.width) / 2);
        const dy = Math.round((newH - doc.height) / 2);
        return {...layer, x: layer.x + dx, y: layer.y + dy};
      }
      if (mode === 'scale') {
        const offX = (newW - doc.width * uniform) / 2;
        const offY = (newH - doc.height * uniform) / 2;
        return {
          ...layer,
          x: Math.round(layer.x * uniform + offX),
          y: Math.round(layer.y * uniform + offY),
          width: Math.max(16, Math.round(layer.width * uniform)),
          height: Math.max(16, Math.round(layer.height * uniform)),
          fontSize: layer.fontSize ? Math.max(10, Math.round(layer.fontSize * uniform)) : undefined,
        };
      }
      // 'reflow': preserve relative center position & scale text/shapes harmoniously without distortion
      const relCx = (layer.x + layer.width / 2) / Math.max(1, doc.width);
      const relCy = (layer.y + layer.height / 2) / Math.max(1, doc.height);
      const nextW =
        layer.kind === 'text'
          ? Math.min(newW - 40, Math.max(80, Math.round(layer.width * sx)))
          : Math.max(16, Math.round(layer.width * uniform));
      const nextH =
        layer.kind === 'text'
          ? Math.max(24, Math.round(layer.height * uniform))
          : Math.max(16, Math.round(layer.height * uniform));
      const clampedX = Math.max(0, Math.min(newW - nextW, Math.round(relCx * newW - nextW / 2)));
      const clampedY = Math.max(0, Math.min(newH - nextH, Math.round(relCy * newH - nextH / 2)));
      return {
        ...layer,
        x: clampedX,
        y: clampedY,
        width: nextW,
        height: nextH,
        fontSize: layer.fontSize ? Math.max(12, Math.round(layer.fontSize * uniform)) : undefined,
      };
    }),
  }));

  return {
    ...doc,
    width: newW,
    height: newH,
    pages,
    updatedAt: Date.now(),
  };
}

// ============================================================================
// DS-07: Multi-Page Slide Deck -> Vector PDF Export (pdf-lib)
// ============================================================================

function hexToRgbTuple(hex?: string): [number, number, number] {
  const clean = (hex || '#000000').replace('#', '').trim();
  if (clean.length !== 6) return [0.06, 0.09, 0.16];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 0,
    Number.isFinite(b) ? b : 0,
  ];
}

export async function exportDesignDocToPdfBytes(doc: DesignDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdf.embedFont(StandardFonts.HelveticaBold);

  // Convert canvas px to PDF points (72 DPI standard: 1px ~ 0.5pt keeps slides crisp and standard size)
  const ptScale = 792 / Math.max(1, Math.max(doc.width, doc.height));
  const ptW = Math.max(100, Math.round(doc.width * ptScale));
  const ptH = Math.max(100, Math.round(doc.height * ptScale));

  for (const page of doc.pages) {
    const pdfPage = pdf.addPage([ptW, ptH]);
    const [bgR, bgG, bgB] = hexToRgbTuple(page.background);
    pdfPage.drawRectangle({x: 0, y: 0, width: ptW, height: ptH, color: rgb(bgR, bgG, bgB)});

    for (const layer of page.layers) {
      if (layer.hidden) continue;
      const lx = layer.x * ptScale;
      const lw = layer.width * ptScale;
      const lh = layer.height * ptScale;
      const ly = ptH - (layer.y + layer.height) * ptScale;

      if (layer.kind === 'shape') {
        const [fr, fg, fb] = hexToRgbTuple(layer.fill || '#3B82F6');
        if (layer.shape === 'circle') {
          pdfPage.drawEllipse({
            x: lx + lw / 2,
            y: ly + lh / 2,
            xScale: lw / 2,
            yScale: lh / 2,
            color: rgb(fr, fg, fb),
            opacity: layer.opacity ?? 1,
          });
        } else {
          pdfPage.drawRectangle({
            x: lx,
            y: ly,
            width: lw,
            height: lh,
            color: rgb(fr, fg, fb),
            opacity: layer.opacity ?? 1,
          });
        }
      } else if (layer.kind === 'text' && layer.text) {
        const [tr, tg, tb] = hexToRgbTuple(layer.color || '#0F172A');
        const fontSize = Math.max(6, (layer.fontSize ?? 32) * ptScale);
        // Strip non-WinAnsi chars safely when using StandardFonts fallback
        const safeText = layer.text
          .replace(/İ/g, 'I')
          .replace(/ı/g, 'i')
          .replace(/Ş/g, 'S')
          .replace(/ş/g, 's')
          .replace(/Ğ/g, 'G')
          .replace(/ğ/g, 'g');
        pdfPage.drawText(safeText, {
          x: lx,
          y: ly + lh - fontSize,
          size: fontSize,
          font: layer.fontWeight === 'bold' ? boldFont : font,
          color: rgb(tr, tg, tb),
          maxWidth: lw,
        });
      }
    }
  }

  return new Uint8Array(await pdf.save());
}

// ============================================================================
// EX-02: Offline JSON Template Export / Import (zero cloud required)
// ============================================================================

export function serializeDesignTemplateJson(doc: DesignDocument): string {
  return JSON.stringify({app: 'MorphDesign', ...doc}, null, 2);
}

export function parseDesignTemplateJson(raw: string): DesignDocument | null {
  try {
    const parsed = JSON.parse(raw) as Partial<DesignDocument> & {app?: string};
    if (!parsed || parsed.app !== 'MorphDesign' || !Array.isArray(parsed.pages) || parsed.pages.length === 0) {
      return null;
    }
    return {
      schemaVersion: 1,
      id: parsed.id || `doc_${Date.now()}`,
      title: String(parsed.title || 'Imported Design'),
      width: Math.max(64, Number(parsed.width) || 1080),
      height: Math.max(64, Number(parsed.height) || 1080),
      pages: parsed.pages,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}
