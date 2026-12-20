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
// DS-07: Multi-Page Slide Deck -> PDF Export (pdf-lib)
// ============================================================================

export function hexToRgbTuple(hex?: string): [number, number, number] {
  let clean = (hex || '#000000').replace('#', '').trim();
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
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

export function isLightHexColor(hex?: string): boolean {
  const [r, g, b] = hexToRgbTuple(hex);
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.55;
}

function sanitizeWinAnsiText(text: string): string {
  return text
    .replace(/İ/g, 'I')
    .replace(/ı/g, 'i')
    .replace(/Ş/g, 'S')
    .replace(/ş/g, 's')
    .replace(/Ğ/g, 'G')
    .replace(/ğ/g, 'g')
    .replace(/₺/g, 'TL')
    .replace(/★/g, '*')
    .replace(/☆/g, '*')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/·/g, '-')
    .replace(/•/g, '*')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF\r\n\t]/g, '');
}

function drawRoundedRectCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) {
          lines.push(current);
          current = '';
        }
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            const next = chunk + ch;
            if (chunk && ctx.measureText(next).width > maxWidth) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk = next;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function loadCanvasImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((b) => resolve(b), 'image/png');
    } else {
      resolve(null);
    }
  });
  if (blob) {
    return new Uint8Array(await blob.arrayBuffer());
  }
  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function renderPageToPngBytes(
  page: DesignPage,
  docWidth: number,
  docHeight: number,
  ptW: number,
  ptH: number
): Promise<Uint8Array | null> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const pixelScale = 2;
  const cw = Math.max(1, Math.round(ptW * pixelScale));
  const ch = Math.max(1, Math.round(ptH * pixelScale));
  canvas.width = cw;
  canvas.height = ch;

  try {
    const sx = cw / Math.max(1, docWidth);
    const sy = ch / Math.max(1, docHeight);
    ctx.save();
    ctx.scale(sx, sy);

    ctx.fillStyle = page.background || '#FFFFFF';
    ctx.fillRect(0, 0, docWidth, docHeight);

    for (const layer of page.layers) {
      if (layer.hidden) continue;
      ctx.save();
      ctx.globalAlpha = layer.opacity ?? 1;

      if (layer.rotation) {
        const cx = layer.x + layer.width / 2;
        const cy = layer.y + layer.height / 2;
        ctx.translate(cx, cy);
        ctx.rotate((layer.rotation * Math.PI) / 180);
        ctx.translate(-cx, -cy);
      }

      if (layer.kind === 'shape') {
        ctx.fillStyle = layer.fill || '#3B82F6';
        if (layer.shape === 'circle') {
          ctx.beginPath();
          ctx.ellipse(
            layer.x + layer.width / 2,
            layer.y + layer.height / 2,
            layer.width / 2,
            layer.height / 2,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
        } else {
          const radius =
            layer.shape === 'pill'
              ? Math.min(layer.width, layer.height) / 2
              : (layer.borderRadius ?? 4);
          drawRoundedRectCanvas(ctx, layer.x, layer.y, layer.width, layer.height, radius);
          ctx.fill();
        }
        if (layer.stroke && layer.strokeWidth) {
          ctx.strokeStyle = layer.stroke;
          ctx.lineWidth = layer.strokeWidth;
          ctx.stroke();
        }
      } else if (layer.kind === 'image' && layer.imageDataUrl) {
        try {
          const img = await loadCanvasImage(layer.imageDataUrl);
          ctx.drawImage(img, layer.x, layer.y, layer.width, layer.height);
        } catch {
          // Skip broken image layer without aborting export
        }
      } else if (layer.kind === 'text' && layer.text) {
        const fontSize = layer.fontSize ?? 32;
        const fontWeight = layer.fontWeight === 'bold' ? '700' : '400';
        const fontFamily =
          layer.fontFamily || 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
        ctx.fillStyle = layer.color || '#0F172A';
        ctx.textBaseline = 'top';
        const align = layer.textAlign ?? 'left';
        ctx.textAlign = align;

        ctx.beginPath();
        ctx.rect(layer.x, layer.y, layer.width, layer.height);
        ctx.clip();

        const lineHeight = fontSize * (layer.lineHeight ?? 1.15);
        const lines = wrapCanvasText(ctx, layer.text, Math.max(1, layer.width));
        const drawX =
          align === 'center'
            ? layer.x + layer.width / 2
            : align === 'right'
              ? layer.x + layer.width
              : layer.x;

        for (let i = 0; i < lines.length; i++) {
          const drawY = layer.y + i * lineHeight;
          if (drawY > layer.y + layer.height) break;
          ctx.fillText(lines[i], drawX, drawY);
        }
      }

      ctx.restore();
    }

    ctx.restore();
    return await canvasToPngBytes(canvas);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function exportDesignDocToPdfBytes(doc: DesignDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();

  // Convert canvas px to PDF points (72 DPI standard)
  const ptScale = 792 / Math.max(1, Math.max(doc.width, doc.height));
  const ptW = Math.max(100, Math.round(doc.width * ptScale));
  const ptH = Math.max(100, Math.round(doc.height * ptScale));

  let fallbackFont: Awaited<ReturnType<typeof pdf.embedFont>> | null = null;
  let fallbackBoldFont: Awaited<ReturnType<typeof pdf.embedFont>> | null = null;

  for (const page of doc.pages) {
    const pdfPage = pdf.addPage([ptW, ptH]);

    const pngBytes = await renderPageToPngBytes(page, doc.width, doc.height, ptW, ptH);
    if (pngBytes) {
      const embeddedPng = await pdf.embedPng(pngBytes);
      pdfPage.drawImage(embeddedPng, {x: 0, y: 0, width: ptW, height: ptH});
      continue;
    }

    // Non-DOM fallback: WinAnsi-safe vector rendering
    if (!fallbackFont) fallbackFont = await pdf.embedFont(StandardFonts.Helvetica);
    if (!fallbackBoldFont) fallbackBoldFont = await pdf.embedFont(StandardFonts.HelveticaBold);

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
        const activeFont = layer.fontWeight === 'bold' ? fallbackBoldFont : fallbackFont;
        const safeText = sanitizeWinAnsiText(layer.text);
        if (!safeText) continue;
        let textX = lx;
        if (layer.textAlign === 'center' || layer.textAlign === 'right') {
          const measured = activeFont.widthOfTextAtSize(safeText.split('\n')[0] || '', fontSize);
          textX =
            layer.textAlign === 'center'
              ? lx + Math.max(0, (lw - measured) / 2)
              : lx + Math.max(0, lw - measured);
        }
        pdfPage.drawText(safeText, {
          x: textX,
          y: ly + lh - fontSize,
          size: fontSize,
          font: activeFont,
          color: rgb(tr, tg, tb),
          opacity: layer.opacity ?? 1,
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
