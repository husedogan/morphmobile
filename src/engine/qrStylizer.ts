// [V-01] Artistic/Parametric QR Stylizer & Printable Wi-Fi Guest Card renderer (uses existing `qrcode` package)
import QRCode from 'qrcode';
import type {Lang} from '../data/i18n';

export type QrModuleStyle = 'square' | 'rounded' | 'dots';

export interface QrStyleOptions {
  size: number;
  margin?: number;
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
  fg: string;
  bg: string;
  gradientTo?: string;
  moduleStyle?: QrModuleStyle;
  circularEyes?: boolean;
}

export interface WifiGuestCardOptions {
  ssid: string;
  password?: string;
  security: 'WPA' | 'WEP' | 'nopass';
  lang: Lang;
  fg?: string;
  bg?: string;
  gradientTo?: string;
  moduleStyle?: QrModuleStyle;
  circularEyes?: boolean;
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function isFinderCell(row: number, col: number, count: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= count - 7;
  const inBottomLeft = row >= count - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function drawFinderEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  moduleSize: number,
  circular: boolean,
  bg: string
): void {
  const eyeSize = moduleSize * 7;
  const innerCutSize = moduleSize * 5;
  const coreSize = moduleSize * 3;
  const outerR = circular ? eyeSize * 0.44 : moduleSize * 0.4;
  const cutR = circular ? innerCutSize * 0.42 : moduleSize * 0.25;
  const coreR = circular ? coreSize * 0.5 : moduleSize * 0.2;

  drawRoundRect(ctx, x, y, eyeSize, eyeSize, outerR);
  ctx.fill();

  const prevStyle = ctx.fillStyle;
  ctx.fillStyle = bg;
  drawRoundRect(ctx, x + moduleSize, y + moduleSize, innerCutSize, innerCutSize, cutR);
  ctx.fill();

  ctx.fillStyle = prevStyle;
  drawRoundRect(ctx, x + moduleSize * 2, y + moduleSize * 2, coreSize, coreSize, coreR);
  ctx.fill();
}

export function renderStylizedQrCanvas(
  canvas: HTMLCanvasElement,
  payload: string,
  options: QrStyleOptions
): void {
  const size = Math.max(128, Math.round(options.size));
  const marginModules = options.margin ?? 2;
  const ecc = options.errorCorrectionLevel ?? 'M';
  const moduleStyle = options.moduleStyle ?? 'square';
  const circularEyes = Boolean(options.circularEyes);
  const bg = options.bg || '#FFFFFF';
  const fg = options.fg || '#111827';
  const gradientTo = options.gradientTo?.trim() || '';

  const qr = QRCode.create(payload, {errorCorrectionLevel: ecc});
  const count = qr.modules.size;
  const totalModules = count + marginModules * 2;
  const moduleSize = size / totalModules;
  const offset = marginModules * moduleSize;

  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Foreground fill (solid or diagonal gradient)
  if (gradientTo && gradientTo.toLowerCase() !== fg.toLowerCase()) {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, fg);
    grad.addColorStop(1, gradientTo);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = fg;
  }

  // Draw data modules
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (!qr.modules.get(row, col)) continue;
      if (isFinderCell(row, col, count)) continue;

      const x = offset + col * moduleSize;
      const y = offset + row * moduleSize;

      if (moduleStyle === 'dots') {
        const cx = x + moduleSize / 2;
        const cy = y + moduleSize / 2;
        const r = moduleSize * 0.44;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (moduleStyle === 'rounded') {
        const pad = moduleSize * 0.05;
        drawRoundRect(
          ctx,
          x + pad,
          y + pad,
          moduleSize - pad * 2,
          moduleSize - pad * 2,
          moduleSize * 0.34
        );
        ctx.fill();
      } else {
        // Slight sub-pixel bleed prevents hairline seams on fractional module sizes
        ctx.fillRect(x, y, moduleSize + 0.35, moduleSize + 0.35);
      }
    }
  }

  // Draw the three finder eyes
  const eyePositions: Array<[number, number]> = [
    [offset, offset],
    [offset + (count - 7) * moduleSize, offset],
    [offset, offset + (count - 7) * moduleSize],
  ];

  const useRoundedEyes = circularEyes || moduleStyle !== 'square';
  for (const [ex, ey] of eyePositions) {
    if (useRoundedEyes) {
      drawFinderEye(ctx, ex, ey, moduleSize, circularEyes, bg);
    } else {
      // Standard crisp square eye
      const prevStyle: string | CanvasGradient | CanvasPattern = ctx.fillStyle;
      ctx.fillRect(ex, ey, moduleSize * 7, moduleSize * 7);
      ctx.fillStyle = bg;
      ctx.fillRect(ex + moduleSize, ey + moduleSize, moduleSize * 5, moduleSize * 5);
      ctx.fillStyle = prevStyle;
      ctx.fillRect(ex + moduleSize * 2, ey + moduleSize * 2, moduleSize * 3, moduleSize * 3);
    }
  }
}

function escapeXmlAttr(value: string): string {
  return value.replace(/[&"'<>]/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '"':
        return '&quot;';
      case "'":
        return '&apos;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      default:
        return ch;
    }
  });
}

export function renderStylizedQrSvg(payload: string, options: QrStyleOptions): string {
  const size = Math.max(128, Math.round(options.size));
  const marginModules = options.margin ?? 2;
  const ecc = options.errorCorrectionLevel ?? 'M';
  const moduleStyle = options.moduleStyle ?? 'square';
  const circularEyes = Boolean(options.circularEyes);
  const bg = escapeXmlAttr(options.bg || '#FFFFFF');
  const fg = escapeXmlAttr(options.fg || '#111827');
  const gradientTo = options.gradientTo?.trim() ? escapeXmlAttr(options.gradientTo.trim()) : '';

  const qr = QRCode.create(payload, {errorCorrectionLevel: ecc});
  const count = qr.modules.size;
  const totalModules = count + marginModules * 2;
  const moduleSize = size / totalModules;
  const offset = marginModules * moduleSize;

  const hasGradient = Boolean(gradientTo && gradientTo.toLowerCase() !== fg.toLowerCase());
  const fillRef = hasGradient ? 'url(#morph-qr-grad)' : fg;
  const fmt = (n: number) => Number(n.toFixed(2));

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" shape-rendering="geometricPrecision">`,
  ];

  if (hasGradient) {
    parts.push(
      `<defs><linearGradient id="morph-qr-grad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${fg}"/><stop offset="100%" stop-color="${gradientTo}"/></linearGradient></defs>`
    );
  }

  parts.push(`<rect x="0" y="0" width="${size}" height="${size}" fill="${bg}"/>`);

  // Data modules
  const shapes: string[] = [];
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (!qr.modules.get(row, col)) continue;
      if (isFinderCell(row, col, count)) continue;

      const x = offset + col * moduleSize;
      const y = offset + row * moduleSize;

      if (moduleStyle === 'dots') {
        const cx = fmt(x + moduleSize / 2);
        const cy = fmt(y + moduleSize / 2);
        const r = fmt(moduleSize * 0.44);
        shapes.push(`<circle cx="${cx}" cy="${cy}" r="${r}"/>`);
      } else if (moduleStyle === 'rounded') {
        const pad = moduleSize * 0.05;
        const w = fmt(moduleSize - pad * 2);
        const rx = fmt(moduleSize * 0.34);
        shapes.push(`<rect x="${fmt(x + pad)}" y="${fmt(y + pad)}" width="${w}" height="${w}" rx="${rx}" ry="${rx}"/>`);
      } else {
        const w = fmt(moduleSize + 0.25);
        shapes.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${w}" height="${w}"/>`);
      }
    }
  }

  parts.push(`<g fill="${fillRef}">${shapes.join('')}</g>`);

  // Three finder eyes
  const eyePositions: Array<[number, number]> = [
    [offset, offset],
    [offset + (count - 7) * moduleSize, offset],
    [offset, offset + (count - 7) * moduleSize],
  ];
  const useRoundedEyes = circularEyes || moduleStyle !== 'square';
  for (const [ex, ey] of eyePositions) {
    const eyeSize = moduleSize * 7;
    const cutSize = moduleSize * 5;
    const coreSize = moduleSize * 3;
    const outerR = useRoundedEyes ? (circularEyes ? eyeSize * 0.44 : moduleSize * 0.4) : 0;
    const cutR = useRoundedEyes ? (circularEyes ? cutSize * 0.42 : moduleSize * 0.25) : 0;
    const coreR = useRoundedEyes ? (circularEyes ? coreSize * 0.5 : moduleSize * 0.2) : 0;
    const rxAttr = (r: number) => (r > 0 ? ` rx="${fmt(r)}" ry="${fmt(r)}"` : '');
    parts.push(
      `<rect x="${fmt(ex)}" y="${fmt(ey)}" width="${fmt(eyeSize)}" height="${fmt(eyeSize)}"${rxAttr(outerR)} fill="${fillRef}"/>`,
      `<rect x="${fmt(ex + moduleSize)}" y="${fmt(ey + moduleSize)}" width="${fmt(cutSize)}" height="${fmt(cutSize)}"${rxAttr(cutR)} fill="${bg}"/>`,
      `<rect x="${fmt(ex + moduleSize * 2)}" y="${fmt(ey + moduleSize * 2)}" width="${fmt(coreSize)}" height="${fmt(coreSize)}"${rxAttr(coreR)} fill="${fillRef}"/>`
    );
  }

  parts.push('</svg>');
  return parts.join('');
}

function escapeWifiField(s: string): string {
  return s.replace(/([\\;,:"])/g, '\\$1');
}

function drawWifiIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  color: string
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';

  const radii = [18, 34, 50];
  radii.forEach((r, idx) => {
    ctx.lineWidth = 7 - idx * 0.6;
    ctx.beginPath();
    ctx.arc(cx, cy + 16, r, Math.PI * 1.23, Math.PI * 1.77);
    ctx.stroke();
  });

  ctx.beginPath();
  ctx.arc(cx, cy + 16, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function renderWifiGuestCardCanvas(options: WifiGuestCardOptions): HTMLCanvasElement {
  const isTr = options.lang === 'tr';
  const ssid = options.ssid.trim();
  const password = options.security === 'nopass' ? '' : (options.password ?? '');
  const fg = options.fg || '#0F172A';
  const bg = options.bg || '#FFFFFF';
  const gradientTo = options.gradientTo?.trim() || '#2563EB';
  const moduleStyle = options.moduleStyle ?? 'rounded';

  const payload = `WIFI:T:${options.security};S:${escapeWifiField(ssid)};P:${escapeWifiField(password)};;`;

  const cardW = 900;
  const cardH = 1220;
  const canvas = document.createElement('canvas');
  canvas.width = cardW;
  canvas.height = cardH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Outer sheet background
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, cardW, cardH);

  // Printable cut border
  ctx.save();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  drawRoundRect(ctx, 28, 28, cardW - 56, cardH - 56, 36);
  ctx.stroke();
  ctx.restore();

  // Inner card surface
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundRect(ctx, 64, 64, cardW - 128, cardH - 128, 32);
  ctx.fill();
  ctx.restore();

  // Subtle top accent bar
  const barGrad = ctx.createLinearGradient(64, 64, cardW - 64, 64);
  barGrad.addColorStop(0, fg);
  barGrad.addColorStop(1, gradientTo);
  ctx.fillStyle = barGrad;
  drawRoundRect(ctx, 64, 64, cardW - 128, 16, 8);
  ctx.fill();

  // Wi-Fi icon
  drawWifiIcon(ctx, cardW / 2, 162, gradientTo || fg);

  // Heading
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.font = '800 44px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(isTr ? 'MİSAFİR WI-FI' : 'GUEST WI-FI', cardW / 2, 248);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(
    isTr ? 'Kameranızla tarayarak anında bağlanın' : 'Scan with your camera to connect instantly',
    cardW / 2,
    290
  );

  // QR container
  const qrBoxSize = 510;
  const qrBoxX = (cardW - qrBoxSize) / 2;
  const qrBoxY = 332;
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 3;
  drawRoundRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 28);
  ctx.fill();
  ctx.stroke();

  const qrCanvas = document.createElement('canvas');
  renderStylizedQrCanvas(qrCanvas, payload, {
    size: 462,
    margin: 2,
    errorCorrectionLevel: 'M',
    fg,
    bg,
    gradientTo: options.gradientTo,
    moduleStyle,
    circularEyes: options.circularEyes ?? true,
  });
  ctx.drawImage(qrCanvas, qrBoxX + 24, qrBoxY + 24);

  // Details panel
  const infoX = 128;
  const infoY = 890;
  const infoW = cardW - 256;
  const infoH = 186;
  ctx.fillStyle = '#F1F5F9';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  drawRoundRect(ctx, infoX, infoY, infoW, infoH, 22);
  ctx.fill();
  ctx.stroke();

  // SSID row
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = '700 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(isTr ? 'AĞ ADI (SSID)' : 'NETWORK (SSID)', infoX + 32, infoY + 46);

  ctx.fillStyle = '#0F172A';
  ctx.font = '800 30px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(ssid.slice(0, 28) || '—', infoX + 32, infoY + 86);

  // Security badge on right
  const secLabel = options.security === 'nopass' ? (isTr ? 'Şifresiz' : 'Open') : options.security;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = '700 20px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(secLabel, infoX + infoW - 32, infoY + 46);

  // Divider
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(infoX + 32, infoY + 108);
  ctx.lineTo(infoX + infoW - 32, infoY + 108);
  ctx.stroke();

  // Password row
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = '700 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(isTr ? 'PAROLA' : 'PASSWORD', infoX + 32, infoY + 140);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 26px ui-monospace, SFMono-Regular, Menlo, monospace';
  const passDisplay =
    options.security === 'nopass'
      ? isTr
        ? '(Şifresiz ağ)'
        : '(Open network)'
      : password.slice(0, 32) || '—';
  ctx.fillText(passDisplay, infoX + 32, infoY + 172);

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 17px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(
    isTr ? 'Kesikli çizgiden keserek yazdırabilirsiniz · Morph' : 'Cut along dashed border to print · Morph',
    cardW / 2,
    1122
  );

  return canvas;
}
