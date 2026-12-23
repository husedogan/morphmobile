import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Flashlight,
  FlashlightOff,
  Image as ImageIcon,
  Mail,
  Phone,
  QrCode,
  ScanLine,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  StopCircle,
  SwitchCamera,
  Trash2,
  Upload,
  User,
  Wifi,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {Lang} from '../data/i18n';
import {PickedFile} from '../data/models';
import {auditUrlSecurity} from '../engine/fileInspector';
import {saveExportItems} from '../engine/libraryDb';
import {saveOrDownloadBlob, shareNativeOrWebBlob} from '../engine/nativeBridge';
import {
  QrModuleStyle,
  renderStylizedQrCanvas,
  renderStylizedQrSvg,
  renderWifiGuestCardCanvas,
} from '../engine/qrStylizer';
import {useModalFocusTrap} from '../utils/focusTrap';

export type QrEccLevel = 'L' | 'M' | 'Q' | 'H';

interface QrStudioModalProps {
  open: boolean;
  lang: Lang;
  studioImages: PickedFile[];
  onClose: () => void;
  onAddFileToStudio: (file: File) => void;
  onOpenInDownloader?: (url: string) => void;
  onShowToast?: (msg: string) => void;
  // [Roadmap Stage 1 #13 & Stage 3C] Optional export bridge & default ECC preference
  onExportBlob?: (blob: Blob, name: string, mime: string, tool: string) => void | Promise<void>;
  defaultEcc?: QrEccLevel;
  showSecurityShield?: boolean;
}

type QrTab = 'generate' | 'scan';
type QrContentMode = 'text' | 'wifi' | 'contact' | 'batch';

// [Roadmap Stage 3C] Smart QR payload parser types & helpers
type ParsedQrPayload =
  | {
      kind: 'wifi';
      ssid: string;
      security: string;
      password: string;
      hidden: boolean;
    }
  | {
      kind: 'vcard';
      fullName: string;
      phone: string;
      email: string;
      org: string;
      raw: string;
    }
  | {
      kind: 'tel';
      phone: string;
      href: string;
    }
  | {
      kind: 'mailto';
      address: string;
      subject: string;
      body: string;
      href: string;
    }
  | {
      kind: 'url';
      url: string;
    }
  | {
      kind: 'text';
      text: string;
    };

function unescapeWifiField(val: string): string {
  return val.replace(/\\([\\;,:"])/g, '$1');
}

function parseWifiPayload(raw: string): Extract<ParsedQrPayload, {kind: 'wifi'}> | null {
  const body = raw.replace(/^WIFI:/i, '');
  const fields: Record<string, string> = {};
  let current = '';
  let escaped = false;
  const parts: string[] = [];

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (escaped) {
      current += '\\' + ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === ';') {
      if (current) parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current) parts.push(current);

  for (const part of parts) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    const key = part.slice(0, colon).trim().toUpperCase();
    const val = unescapeWifiField(part.slice(colon + 1));
    fields[key] = val;
  }

  const ssid = fields.S ?? '';
  if (!ssid && !fields.P && !fields.T) return null;
  return {
    kind: 'wifi',
    ssid,
    security: fields.T || (fields.P ? 'WPA' : 'nopass'),
    password: fields.P || '',
    hidden: /^(true|1|yes)$/i.test((fields.H || '').trim()),
  };
}

function parseVcardPayload(raw: string): Extract<ParsedQrPayload, {kind: 'vcard'}> {
  // Unfold folded lines per RFC 6350
  const unfolded = raw.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  let fn = '';
  let nFormatted = '';
  let phone = '';
  let email = '';
  let org = '';

  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const propKey = line.slice(0, colon).split(';')[0].trim().toUpperCase();
    const val = line.slice(colon + 1).trim();
    if (!val) continue;
    if (propKey === 'FN' && !fn) {
      fn = val;
    } else if (propKey === 'N' && !nFormatted) {
      const segs = val.split(';').map((s) => s.trim());
      const combined = [segs[3], segs[1], segs[2], segs[0], segs[4]].filter(Boolean).join(' ');
      nFormatted = combined || val.replace(/;/g, ' ').trim();
    } else if (propKey === 'TEL' && !phone) {
      phone = val;
    } else if (propKey === 'EMAIL' && !email) {
      email = val;
    } else if (propKey === 'ORG' && !org) {
      org = val.split(';').filter(Boolean).join(' · ');
    }
  }

  return {
    kind: 'vcard',
    fullName: fn || nFormatted,
    phone,
    email,
    org,
    raw,
  };
}

function parseMailtoPayload(raw: string): Extract<ParsedQrPayload, {kind: 'mailto'}> {
  const withoutScheme = raw.replace(/^mailto:/i, '');
  const qIdx = withoutScheme.indexOf('?');
  const addrPart = qIdx >= 0 ? withoutScheme.slice(0, qIdx) : withoutScheme;
  const queryPart = qIdx >= 0 ? withoutScheme.slice(qIdx + 1) : '';
  let address = addrPart.trim();
  try {
    address = decodeURIComponent(address);
  } catch {
    // Keep raw address if malformed URI encoding
  }
  const params = new URLSearchParams(queryPart);
  return {
    kind: 'mailto',
    address,
    subject: params.get('subject') || '',
    body: params.get('body') || '',
    href: raw.trim(),
  };
}

function parseQrPayload(raw: string): ParsedQrPayload {
  const trimmed = raw.trim();
  if (/^WIFI:/i.test(trimmed)) {
    const wifi = parseWifiPayload(trimmed);
    if (wifi) return wifi;
  }
  if (/^BEGIN:VCARD/i.test(trimmed)) {
    return parseVcardPayload(trimmed);
  }
  if (/^tel:/i.test(trimmed)) {
    const rawPhone = trimmed.replace(/^tel:/i, '').trim();
    let phone = rawPhone;
    try {
      phone = decodeURIComponent(rawPhone);
    } catch {
      // Keep raw phone
    }
    return {
      kind: 'tel',
      phone,
      href: `tel:${phone.replace(/\s+/g, '')}`,
    };
  }
  if (/^mailto:/i.test(trimmed)) {
    return parseMailtoPayload(trimmed);
  }
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    return {kind: 'url', url: trimmed};
  }
  return {kind: 'text', text: raw};
}

// [Roadmap Stage 1 #13] Direct base64-to-Blob decoder so PNG downloads never depend on fetch(dataUrl) or <a download="data:...">
function dataUrlToBlob(dataUrl: string, fallbackMime = 'image/png'): Blob {
  const comma = dataUrl.indexOf(',');
  const header = comma >= 0 ? dataUrl.slice(0, comma) : '';
  const body = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], {type: mime});
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('image_load_failed'));
    el.src = src;
  });
}

// [Roadmap Stage 3C] Embed centered white-padded rounded logo into generated QR SVG
function embedLogoInQrSvg(svgStr: string, logoDataUrl: string, fallbackSize: number): string {
  const vbMatch = svgStr.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/i);
  const vbSize = vbMatch ? Number(vbMatch[1]) || fallbackSize : fallbackSize;
  const box = Number((vbSize * 0.22).toFixed(3));
  const x = Number(((vbSize - box) / 2).toFixed(3));
  const pad = Number((box * 0.14).toFixed(3));
  const rx = Number((box * 0.2).toFixed(3));
  const imgSize = Number((box - pad * 2).toFixed(3));
  const imgX = Number((x + pad).toFixed(3));
  const innerRx = Number((rx * 0.6).toFixed(3));
  const safeHref = logoDataUrl.replace(/"/g, '&quot;');

  const overlayMarkup =
    `<defs><clipPath id="morph-qr-logo-clip"><rect x="${imgX}" y="${imgX}" width="${imgSize}" height="${imgSize}" rx="${innerRx}" /></clipPath></defs>` +
    `<rect x="${x}" y="${x}" width="${box}" height="${box}" rx="${rx}" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="${Number((vbSize * 0.004).toFixed(3))}" />` +
    `<image href="${safeHref}" x="${imgX}" y="${imgX}" width="${imgSize}" height="${imgSize}" preserveAspectRatio="xMidYMid meet" clip-path="url(#morph-qr-logo-clip)" />`;

  return svgStr.replace(/<\/svg>\s*$/i, `${overlayMarkup}</svg>`);
}

const ECC_OPTIONS: ReadonlyArray<{id: QrEccLevel; pct: string}> = [
  {id: 'L', pct: '7%'},
  {id: 'M', pct: '15%'},
  {id: 'Q', pct: '25%'},
  {id: 'H', pct: '30%'},
];

const CAMERA_SCAN_MAX_DIM = 720;
const CAMERA_SCAN_INTERVAL_MS = 120;

export const QrStudioModal: React.FC<QrStudioModalProps> = ({
  open,
  lang,
  studioImages,
  onClose,
  onAddFileToStudio,
  onOpenInDownloader,
  onShowToast,
  onExportBlob,
  defaultEcc,
  showSecurityShield = false,
}) => {
  const isTr = lang === 'tr';
  const [tab, setTab] = useState<QrTab>('generate');
  const [contentMode, setContentMode] = useState<QrContentMode>('text');

  // Generate state
  const [textVal, setTextVal] = useState('https://');
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [wifiSec, setWifiSec] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [qrFg, setQrFg] = useState('#111827');
  const [qrBg, setQrBg] = useState('#FFFFFF');
  const [qrGradientOn, setQrGradientOn] = useState(false);
  const [qrGradientTo, setQrGradientTo] = useState('#2563EB');
  const [qrModuleStyle, setQrModuleStyle] = useState<QrModuleStyle>('square');
  const [qrCircularEyes, setQrCircularEyes] = useState(false);
  const [qrSize, setQrSize] = useState<number>(512);
  // [Roadmap Stage 3C] ECC selector & Center Logo Overlay state
  const [eccLevel, setEccLevel] = useState<QrEccLevel>(defaultEcc ?? 'M');
  const [logoDataUrl, setLogoDataUrl] = useState<string>('');
  const [logoName, setLogoName] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrSvg, setQrSvg] = useState<string>('');
  const [qrError, setQrError] = useState<string>('');
  const [exporting, setExporting] = useState(false);
  const [batchQrLines, setBatchQrLines] = useState('');
  const [batchQrBusy, setBatchQrBusy] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Scan state
  const [scanResult, setScanResult] = useState<string>('');
  const [scanError, setScanError] = useState<string>('');
  const [copiedField, setCopiedField] = useState<string>('');
  const [showWifiPass, setShowWifiPass] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  // [Roadmap Stage 3C] Torch & Front/Back Camera state
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const cameraSessionRef = useRef(0);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  useModalFocusTrap(dialogRef, open);

  // Sync ECC level with defaultEcc preference when modal opens without a logo
  useEffect(() => {
    if (open && !logoDataUrl) {
      setEccLevel(defaultEcc ?? 'M');
    }
  }, [open, defaultEcc, logoDataUrl]);

  const stopCamera = useCallback(() => {
    cameraSessionRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stopCamera();
    };
  }, [open, onClose, stopCamera]);

  useEffect(() => {
    if (tab !== 'scan') stopCamera();
  }, [tab, stopCamera]);

  useEffect(() => {
    setShowWifiPass(false);
    setCopiedField('');
  }, [scanResult]);

  const payloadString = (() => {
    if (contentMode === 'batch') return '';
    if (contentMode === 'text') return textVal.trim();
    if (contentMode === 'wifi') {
      if (!wifiSsid.trim()) return '';
      const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
      return `WIFI:T:${wifiSec};S:${esc(wifiSsid.trim())};P:${wifiSec === 'nopass' ? '' : esc(wifiPass)};;`;
    }
    if (!contactName.trim() && !contactPhone.trim() && !contactEmail.trim()) return '';
    return [
      'BEGIN:VCARD',
      'VERSION:3.0',
      contactName.trim() ? `FN:${contactName.trim()}` : '',
      contactPhone.trim() ? `TEL:${contactPhone.trim()}` : '',
      contactEmail.trim() ? `EMAIL:${contactEmail.trim()}` : '',
      'END:VCARD',
    ]
      .filter(Boolean)
      .join('\n');
  })();

  // [Roadmap Stage 3C] Generate QR PNG (with optional rounded white-padded center logo) & SVG
  useEffect(() => {
    if (!open || tab !== 'generate') return;
    if (!payloadString) {
      setQrDataUrl('');
      setQrSvg('');
      setQrError('');
      return;
    }
    let alive = true;

    const renderQr = async () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = qrSize;
        canvas.height = qrSize;

        const useStylizer =
          qrModuleStyle !== 'square' || qrCircularEyes || (qrGradientOn && Boolean(qrGradientTo));
        if (useStylizer) {
          renderStylizedQrCanvas(canvas, payloadString, {
            size: qrSize,
            margin: 2,
            errorCorrectionLevel: eccLevel,
            fg: qrFg,
            bg: qrBg,
            gradientTo: qrGradientOn ? qrGradientTo : undefined,
            moduleStyle: qrModuleStyle,
            circularEyes: qrCircularEyes,
          });
        } else {
          await QRCode.toCanvas(canvas, payloadString, {
            width: qrSize,
            margin: 2,
            errorCorrectionLevel: eccLevel,
            color: {dark: qrFg, light: qrBg},
          });
        }

        if (logoDataUrl) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            try {
              const logoImg = await loadHtmlImage(logoDataUrl);
              const boxSize = Math.round(qrSize * 0.22);
              const boxX = Math.round((qrSize - boxSize) / 2);
              const boxY = Math.round((qrSize - boxSize) / 2);
              const pad = Math.max(4, Math.round(boxSize * 0.14));
              const radius = Math.max(6, Math.round(boxSize * 0.2));

              ctx.save();
              drawRoundedRectPath(ctx, boxX, boxY, boxSize, boxSize, radius);
              ctx.fillStyle = '#FFFFFF';
              ctx.fill();
              ctx.lineWidth = Math.max(1, Math.round(qrSize * 0.004));
              ctx.strokeStyle = '#E5E7EB';
              ctx.stroke();

              const innerSize = Math.max(8, boxSize - pad * 2);
              const innerX = boxX + pad;
              const innerY = boxY + pad;
              drawRoundedRectPath(ctx, innerX, innerY, innerSize, innerSize, Math.max(3, Math.round(radius * 0.6)));
              ctx.clip();

              const imgW = logoImg.naturalWidth || innerSize;
              const imgH = logoImg.naturalHeight || innerSize;
              const fit = Math.min(innerSize / imgW, innerSize / imgH);
              const drawW = imgW * fit;
              const drawH = imgH * fit;
              const drawX = innerX + (innerSize - drawW) / 2;
              const drawY = innerY + (innerSize - drawH) / 2;
              ctx.drawImage(logoImg, drawX, drawY, drawW, drawH);
              ctx.restore();
            } catch {
              // Keep base QR if logo decode fails
            }
          }
        }

        const rawSvg = useStylizer
          ? renderStylizedQrSvg(payloadString, {
              size: qrSize,
              margin: 2,
              errorCorrectionLevel: eccLevel,
              fg: qrFg,
              bg: qrBg,
              gradientTo: qrGradientOn ? qrGradientTo : undefined,
              moduleStyle: qrModuleStyle,
              circularEyes: qrCircularEyes,
            })
          : await QRCode.toString(payloadString, {
              type: 'svg',
              width: qrSize,
              margin: 2,
              errorCorrectionLevel: eccLevel,
              color: {dark: qrFg, light: qrBg},
            });

        const finalSvg = logoDataUrl ? embedLogoInQrSvg(rawSvg, logoDataUrl, qrSize) : rawSvg;
        const finalPngUrl = canvas.toDataURL('image/png');

        if (!alive) return;
        setQrDataUrl(finalPngUrl);
        setQrSvg(finalSvg);
        setQrError('');
      } catch {
        if (!alive) return;
        setQrDataUrl('');
        setQrSvg('');
        setQrError(isTr ? 'Metin QR kod kapasitesini aşıyor.' : 'Content exceeds QR capacity.');
      }
    };

    void renderQr();
    return () => {
      alive = false;
    };
  }, [open, tab, payloadString, qrSize, qrFg, qrBg, qrGradientOn, qrGradientTo, qrModuleStyle, qrCircularEyes, eccLevel, logoDataUrl, isTr]);

  // [Roadmap Stage 3C] Center logo upload handler (downscales to crisp max 256px PNG & recommends ECC H)
  const handlePickLogo = async (file: File) => {
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await loadHtmlImage(objUrl);
      const maxDim = 256;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.drawImage(img, 0, 0, w, h);
      const normalizedDataUrl = c.toDataURL('image/png');
      setLogoDataUrl(normalizedDataUrl);
      setLogoName(file.name);
      if (eccLevel !== 'H') {
        setEccLevel('H');
        onShowToast?.(
          isTr
            ? 'Logo eklendi — okunabilirlik için hata düzeltme H (%30) seçildi.'
            : 'Logo added — switched error correction to H (30%) for reliability.'
        );
      } else {
        onShowToast?.(isTr ? 'Orta logo eklendi.' : 'Center logo added.');
      }
    } catch {
      onShowToast?.(isTr ? 'Logo görseli okunamadı.' : 'Unable to read logo image.');
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  };

  const handleRemoveLogo = () => {
    setLogoDataUrl('');
    setLogoName('');
  };

  const decodeQrFromBlob = async (blob: Blob) => {
    setScanError('');
    setScanResult('');
    try {
      const imgUrl = URL.createObjectURL(blob);
      let img: HTMLImageElement;
      try {
        img = await loadHtmlImage(imgUrl);
      } finally {
        URL.revokeObjectURL(imgUrl);
      }

      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) throw new Error('canvas');
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const found = jsQR(imageData.data, w, h, {inversionAttempts: 'attemptBoth'});
      if (found?.data) {
        setScanResult(found.data);
      } else {
        setScanError(isTr ? 'Bu görselde QR kod bulunamadı.' : 'No QR code detected in this image.');
      }
    } catch {
      setScanError(isTr ? 'Görsel okunamadı.' : 'Unable to read image.');
    }
  };

  // [Roadmap Stage 3C] Optimized camera scan: max 720px downscale, ~120ms throttle, attemptBoth inversion, Torch & Front/Back switch
  const startCameraScan = async (requestedFacing?: 'environment' | 'user') => {
    const activeFacing = requestedFacing ?? facingMode;
    stopCamera();
    const sessionId = ++cameraSessionRef.current;
    setScanError('');
    setScanResult('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError(isTr ? 'Bu tarayıcıda kamera erişimi desteklenmiyor.' : 'Camera access not supported here.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: {ideal: activeFacing}},
        audio: false,
      });
      if (sessionId !== cameraSessionRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setCameraActive(true);

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
        try {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {torch?: boolean};
          setTorchSupported(Boolean(caps?.torch));
        } catch {
          setTorchSupported(false);
        }
      } else {
        setTorchSupported(false);
      }
      setTorchOn(false);

      rafRef.current = requestAnimationFrame(() => {
        if (sessionId !== cameraSessionRef.current) return;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        let lastScanMs = 0;

        const tick = () => {
          if (sessionId !== cameraSessionRef.current || !streamRef.current || !videoRef.current) return;
          const now = performance.now();
          const v = videoRef.current;
          if (now - lastScanMs >= CAMERA_SCAN_INTERVAL_MS && v.readyState >= 2 && v.videoWidth > 0 && ctx) {
            lastScanMs = now;
            const vw = v.videoWidth;
            const vh = v.videoHeight;
            const scale = Math.min(1, CAMERA_SCAN_MAX_DIM / Math.max(vw, vh));
            const cw = Math.max(1, Math.round(vw * scale));
            const ch = Math.max(1, Math.round(vh * scale));
            if (canvas.width !== cw || canvas.height !== ch) {
              canvas.width = cw;
              canvas.height = ch;
            }
            ctx.drawImage(v, 0, 0, cw, ch);
            const imgData = ctx.getImageData(0, 0, cw, ch);
            const code = jsQR(imgData.data, cw, ch, {inversionAttempts: 'attemptBoth'});
            if (code?.data) {
              setScanResult(code.data);
              stopCamera();
              onShowToast?.(isTr ? 'QR kod okundu.' : 'QR code scanned.');
              return;
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      });
    } catch {
      if (sessionId !== cameraSessionRef.current) return;
      setScanError(isTr ? 'Kamera izni verilmedi veya kamera bulunamadı.' : 'Camera permission denied or unavailable.');
      stopCamera();
    }
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{torch: next} as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      onShowToast?.(isTr ? 'Flaş bu kamerada değiştirilemedi.' : 'Unable to toggle flashlight on this camera.');
    }
  };

  const handleSwitchCamera = () => {
    const nextFacing: 'environment' | 'user' = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (cameraActive) {
      void startCameraScan(nextFacing);
    }
  };

  // [Roadmap Stage 1 #13] Real Blob export saving to both Library & Device Downloads on Android/Web
  const exportQrBlob = async (blob: Blob, filename: string, mime: string, label: string) => {
    if (exporting) return;
    setExporting(true);
    try {
      if (onExportBlob) {
        await onExportBlob(blob, filename, mime, 'QR Studio');
        onShowToast?.(isTr ? `QR ${label} kaydedildi.` : `QR ${label} saved.`);
        return;
      }
      try {
        await saveExportItems([
          {
            id: `qr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: filename,
            mime,
            size: blob.size,
            createdAt: Date.now(),
            tool: 'QR Studio',
            blob,
          },
        ]);
      } catch {
        // Library persistence failed (e.g. quota); still complete download/save below
      }
      const mode = await saveOrDownloadBlob(blob, filename, true);
      onShowToast?.(
        mode === 'saved'
          ? isTr
            ? `QR ${label} İndirilenler ve Kitaplığa kaydedildi.`
            : `QR ${label} saved to Downloads & Library.`
          : isTr
            ? `QR ${label} indirildi ve Kitaplığa eklendi.`
            : `QR ${label} downloaded & added to Library.`
      );
    } catch {
      onShowToast?.(isTr ? `QR ${label} kaydedilemedi.` : `Failed to save QR ${label}.`);
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!qrDataUrl) return;
    const blob = dataUrlToBlob(qrDataUrl, 'image/png');
    await exportQrBlob(blob, `morph-qr-${Date.now()}.png`, 'image/png', 'PNG');
  };

  const handleDownloadSvg = async () => {
    if (!qrSvg) return;
    const blob = new Blob([qrSvg], {type: 'image/svg+xml;charset=utf-8'});
    await exportQrBlob(blob, `morph-qr-${Date.now()}.svg`, 'image/svg+xml', 'SVG');
  };

  // [V-01] 1-tap printable Wi-Fi Guest Card PNG export
  const handleDownloadWifiCard = async () => {
    if (!wifiSsid.trim() || exporting) return;
    try {
      const cardCanvas = renderWifiGuestCardCanvas({
        ssid: wifiSsid.trim(),
        password: wifiPass,
        security: wifiSec,
        lang,
        fg: qrFg,
        bg: qrBg,
        gradientTo: qrGradientOn ? qrGradientTo : undefined,
        moduleStyle: qrModuleStyle === 'square' ? 'rounded' : qrModuleStyle,
        circularEyes: qrCircularEyes,
      });
      const dataUrl = cardCanvas.toDataURL('image/png');
      const blob = dataUrlToBlob(dataUrl, 'image/png');
      const safeSsid = wifiSsid.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 24) || 'guest';
      await exportQrBlob(blob, `morph-wifi-card-${safeSsid}.png`, 'image/png', isTr ? 'Wi-Fi Kartı' : 'Wi-Fi Card');
    } catch {
      onShowToast?.(isTr ? 'Wi-Fi kartı oluşturulamadı.' : 'Failed to generate Wi-Fi card.');
    }
  };

  // [Roadmap Stage 1 #13] Native/Web Share button via shareNativeOrWebBlob
  const handleShareQr = async () => {
    if (!qrDataUrl || exporting) return;
    setExporting(true);
    try {
      const blob = dataUrlToBlob(qrDataUrl, 'image/png');
      const filename = `morph-qr-${Date.now()}.png`;
      const outcome = await shareNativeOrWebBlob(blob, filename, 'image/png');
      if (outcome === 'downloaded') {
        onShowToast?.(isTr ? 'Paylaşım desteklenmiyor; QR PNG indirildi.' : 'Share unsupported; QR PNG downloaded.');
      }
    } catch {
      onShowToast?.(isTr ? 'QR paylaşılamadı.' : 'Failed to share QR.');
    } finally {
      setExporting(false);
    }
  };

  const handleSendToStudio = async () => {
    if (!qrDataUrl) return;
    const blob = dataUrlToBlob(qrDataUrl, 'image/png');
    const file = new File([blob], `morph-qr-${Date.now()}.png`, {type: 'image/png'});
    onAddFileToStudio(file);
    onShowToast?.(isTr ? 'QR kod Stüdyo kuyruğuna eklendi.' : 'QR code added to Studio.');
    onClose();
  };

  const copyTextValue = async (text: string, fieldKey: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedField(fieldKey);
    window.setTimeout(() => {
      setCopiedField((cur) => (cur === fieldKey ? '' : cur));
    }, 1800);
  };

  const handleDownloadVcf = async (vcard: Extract<ParsedQrPayload, {kind: 'vcard'}>) => {
    try {
      const safeStem = (vcard.fullName || 'contact')
        .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_')
        .trim()
        .slice(0, 48) || 'contact';
      const blob = new Blob([vcard.raw], {type: 'text/vcard;charset=utf-8'});
      await saveOrDownloadBlob(blob, `${safeStem}.vcf`, true);
      onShowToast?.(isTr ? 'Kişi kartı (.vcf) kaydedildi.' : 'Contact card (.vcf) saved.');
    } catch {
      onShowToast?.(isTr ? 'Kişi kartı kaydedilemedi.' : 'Failed to save contact card.');
    }
  };

  const parsedScan = useMemo<ParsedQrPayload | null>(
    () => (scanResult ? parseQrPayload(scanResult) : null),
    [scanResult]
  );

  // [U-02] Security audit on decoded/scanned QR text
  const scanSecurityAudit = useMemo(
    () => (scanResult ? auditUrlSecurity(scanResult) : null),
    [scanResult]
  );

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'QR Kod Stüdyosu' : 'QR Code Studio'}
      className="fixed inset-0 z-[85] flex items-end justify-center bg-black/65 px-safe backdrop-blur-sm sm:items-center sm:p-4"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-[var(--line)] sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)]">
              <QrCode className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-base font-extrabold text-[var(--ink)]">
                {isTr ? 'QR Kod Stüdyosu' : 'QR Code Studio'}
              </h3>
              <p className="truncate text-xs text-[var(--muted)]">
                {isTr ? 'Çevrimdışı QR oluşturma ve okuma' : 'Offline QR generation & scanning'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label={isTr ? 'Kapat' : 'Close'}
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="border-b border-[var(--line)] px-5 py-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTab('generate')}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border text-xs font-bold transition-colors ${
                tab === 'generate'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <QrCode className="h-4 w-4 shrink-0" />
              <span>{isTr ? 'QR Oluştur' : 'Generate QR'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('scan')}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border text-xs font-bold transition-colors ${
                tab === 'scan'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <ScanLine className="h-4 w-4 shrink-0" />
              <span>{isTr ? 'QR Oku / Tara' : 'Scan QR'}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5 pb-[calc(var(--morph-safe-bottom)+1.25rem)] sm:pb-5">
          {tab === 'generate' ? (
            <>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    {id: 'text', label: isTr ? 'Metin / Link' : 'Text / URL'},
                    {id: 'wifi', label: 'Wi-Fi'},
                    {id: 'contact', label: isTr ? 'Kişi Kartı' : 'Contact'},
                    {id: 'batch', label: isTr ? 'Toplu ZIP' : 'Batch ZIP'},
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setContentMode(m.id)}
                    className={`min-h-[44px] min-w-[92px] flex-1 rounded-xl border px-2.5 text-xs font-bold break-normal transition-colors ${
                      contentMode === m.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {contentMode === 'batch' && (
                <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                  <p className="text-xs text-[var(--muted)]">
                    {isTr
                      ? 'Her satıra bir bağlantı/metin veya "etiket,değer" (CSV) yazın. Tümü tek ZIP içinde SVG QR + manifest.csv olarak indirilir.'
                      : 'Enter one URL/text per line or "label,value" CSV rows. All QR codes export as one ZIP with SVG files + manifest.csv.'}
                  </p>
                  <textarea
                    rows={5}
                    value={batchQrLines}
                    onChange={(e) => setBatchQrLines(e.target.value)}
                    placeholder={
                      isTr
                        ? 'urun_1,https://ornek.com/1\nurun_2,https://ornek.com/2'
                        : 'item_1,https://example.com/1\nitem_2,https://example.com/2'
                    }
                    className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 font-mono text-xs text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    disabled={batchQrBusy || !batchQrLines.trim()}
                    onClick={async () => {
                      setBatchQrBusy(true);
                      try {
                        const entries = batchQrLines
                          .split(/\r?\n/)
                          .map((l) => l.trim())
                          .filter(Boolean)
                          .map((line, i) => {
                            const comma = line.indexOf(',');
                            if (comma > 0 && !line.slice(0, comma).includes('://')) {
                              return {
                                label: line.slice(0, comma).trim(),
                                payload: line.slice(comma + 1).trim(),
                              };
                            }
                            return {label: `qr_${i + 1}`, payload: line};
                          })
                          .filter((e) => e.payload.length > 0);
                        if (entries.length === 0) return;
                        const {generateBatchQrZip} = await import('../engine/docOfficeExtras');
                        const {zipBytes, count} = await generateBatchQrZip(entries, {
                          errorCorrectionLevel: eccLevel,
                          width: qrSize,
                          color: {dark: qrFg, light: qrBg},
                        });
                        const ab = zipBytes.buffer.slice(
                          zipBytes.byteOffset,
                          zipBytes.byteOffset + zipBytes.byteLength
                        ) as ArrayBuffer;
                        const blob = new Blob([ab], {type: 'application/zip'});
                        const zipName = `morph-batch-qr-${count}.zip`;
                        if (onExportBlob) {
                          await onExportBlob(blob, zipName, 'application/zip', 'batch_qr_zip');
                        } else {
                          const {saveOrDownloadBlob} = await import('../engine/nativeBridge');
                          await saveOrDownloadBlob(blob, zipName);
                        }
                        onShowToast?.(
                          isTr
                            ? `${count} adet QR kod ZIP olarak oluşturuldu.`
                            : `Generated ${count} QR code(s) as ZIP.`
                        );
                      } catch {
                        onShowToast?.(isTr ? 'Toplu QR ZIP oluşturulamadı.' : 'Batch QR ZIP failed.');
                      } finally {
                        setBatchQrBusy(false);
                      }
                    }}
                    className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-40"
                  >
                    <span>
                      {batchQrBusy
                        ? isTr
                          ? 'ZIP Hazırlanıyor...'
                          : 'Building ZIP...'
                        : isTr
                          ? 'Toplu QR ZIP İndir'
                          : 'Download Batch QR ZIP'}
                    </span>
                  </button>
                </div>
              )}

              {contentMode === 'text' && (
                <textarea
                  rows={3}
                  value={textVal}
                  onChange={(e) => setTextVal(e.target.value)}
                  placeholder={isTr ? 'Bağlantı veya metin yazın' : 'Enter URL or text'}
                  className="w-full resize-none rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              )}

              {contentMode === 'wifi' && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
                    <Wifi className="h-4 w-4 text-[var(--accent-text)]" />
                    <span>{isTr ? 'Kablosuz Ağ Bilgileri' : 'Wi-Fi Network Details'}</span>
                  </div>
                  <input
                    type="text"
                    value={wifiSsid}
                    onChange={(e) => setWifiSsid(e.target.value)}
                    placeholder={isTr ? 'Ağ Adı (SSID)' : 'Network Name (SSID)'}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    {(['WPA', 'WEP', 'nopass'] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setWifiSec(sec)}
                        className={`min-h-[44px] rounded-xl border text-xs font-bold ${
                          wifiSec === sec
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                        }`}
                      >
                        {sec === 'nopass' ? (isTr ? 'Şifresiz' : 'Open') : sec}
                      </button>
                    ))}
                  </div>
                  {wifiSec !== 'nopass' && (
                    <input
                      type="text"
                      value={wifiPass}
                      onChange={(e) => setWifiPass(e.target.value)}
                      placeholder={isTr ? 'Wi-Fi Parolası' : 'Wi-Fi Password'}
                      className="min-h-[44px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  )}
                </div>
              )}

              {contentMode === 'contact' && (
                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder={isTr ? 'Ad Soyad' : 'Full Name'}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder={isTr ? 'Telefon' : 'Phone'}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder={isTr ? 'E-posta' : 'Email'}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              )}

              {/* Style & Size Row */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <label className="flex min-h-[44px] min-w-0 cursor-pointer items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-semibold text-[var(--ink)]">
                  <span>{isTr ? 'Kod' : 'Ink'}</span>
                  <input
                    type="color"
                    value={qrFg}
                    onChange={(e) => setQrFg(e.target.value)}
                    className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
                <label className="flex min-h-[44px] min-w-0 cursor-pointer items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-semibold text-[var(--ink)]">
                  <span>{isTr ? 'Zemin' : 'Bg'}</span>
                  <input
                    type="color"
                    value={qrBg}
                    onChange={(e) => setQrBg(e.target.value)}
                    className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
                <select
                  value={qrSize}
                  onChange={(e) => setQrSize(Number(e.target.value))}
                  aria-label={isTr ? 'Çözünürlük' : 'Resolution'}
                  className="font-mono-num col-span-2 min-h-[44px] min-w-0 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none sm:col-span-1"
                >
                  <option value={256}>256 px</option>
                  <option value={512}>512 px</option>
                  <option value={1024}>1024 px</option>
                </select>
              </div>

              {/* [V-01] Artistic / Parametric QR Style Pills */}
              {contentMode !== 'batch' && (
                <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        {id: 'square' as const, tr: 'Kare', en: 'Square'},
                        {id: 'rounded' as const, tr: 'Yuvarlak', en: 'Rounded'},
                        {id: 'dots' as const, tr: 'Nokta', en: 'Dots'},
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setQrModuleStyle(st.id)}
                        className={`min-h-[38px] rounded-xl border px-2 text-xs font-bold transition-colors ${
                          qrModuleStyle === st.id
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {isTr ? st.tr : st.en}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={qrCircularEyes}
                      onClick={() => setQrCircularEyes((v) => !v)}
                      className={`min-h-[36px] flex-1 rounded-xl border px-2.5 text-[11px] font-bold transition-colors ${
                        qrCircularEyes
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {isTr ? 'Yuvarlak Gözler' : 'Round Eyes'}
                    </button>
                    <button
                      type="button"
                      aria-pressed={qrGradientOn}
                      onClick={() => setQrGradientOn((v) => !v)}
                      className={`min-h-[36px] flex-1 rounded-xl border px-2.5 text-[11px] font-bold transition-colors ${
                        qrGradientOn
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {isTr ? 'Gradyan Renk' : 'Gradient Ink'}
                    </button>
                    {qrGradientOn && (
                      <label className="flex h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2 text-[11px] font-semibold text-[var(--ink)]">
                        <span>{isTr ? 'Bitiş' : 'End'}</span>
                        <input
                          type="color"
                          value={qrGradientTo}
                          onChange={(e) => setQrGradientTo(e.target.value)}
                          className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* [Roadmap Stage 3C] Error Correction Level (L / M / Q / H) & Center Logo Overlay */}
              <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    <span>{isTr ? 'Hata Düzeltme (ECC)' : 'Error Correction (ECC)'}</span>
                  </div>
                  {contentMode !== 'batch' && logoDataUrl && eccLevel !== 'H' && (
                    <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                      {isTr ? 'Logo için H önerilir' : 'H recommended for logo'}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {ECC_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEccLevel(opt.id)}
                      className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 text-xs font-bold transition-colors ${
                        eccLevel === opt.id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <span>{opt.id}</span>
                      <span className="font-mono-num text-[10px] opacity-75">{opt.pct}</span>
                    </button>
                  ))}
                </div>

                {/* Center Logo Overlay Picker (single-QR modes only) */}
                {contentMode !== 'batch' && (
                  <>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handlePickLogo(f);
                        e.target.value = '';
                      }}
                    />
                    <div className="flex items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5">
                      <div className="flex min-w-0 items-center gap-2">
                        {logoDataUrl ? (
                          <img
                            src={logoDataUrl}
                            alt={logoName || 'Logo'}
                            className="h-8 w-8 shrink-0 rounded-lg border border-[var(--line)] bg-white object-contain p-0.5"
                          />
                        ) : (
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]">
                            <ImageIcon className="h-3.5 w-3.5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[var(--ink)]">
                            {logoDataUrl
                              ? logoName || (isTr ? 'Orta Logo Aktif' : 'Center Logo Active')
                              : isTr
                                ? 'Orta Logo (İsteğe Bağlı)'
                                : 'Center Logo (Optional)'}
                          </p>
                          <p className="truncate text-[10px] text-[var(--muted)]">
                            {isTr ? 'PNG ve SVG çıktısına gömülür' : 'Embedded in both PNG & SVG'}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => logoInputRef.current?.click()}
                          className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                        >
                          <Upload className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                          <span>{logoDataUrl ? (isTr ? 'Değiştir' : 'Change') : isTr ? 'Logo Ekle' : 'Add Logo'}</span>
                        </button>
                        {logoDataUrl && (
                          <button
                            type="button"
                            onClick={handleRemoveLogo}
                            aria-label={isTr ? 'Logoyu Kaldır' : 'Remove Logo'}
                            title={isTr ? 'Logoyu Kaldır' : 'Remove Logo'}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--danger)] transition-colors hover:border-[var(--danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {contentMode !== 'batch' && (
                <>
                  {/* Live QR Preview */}
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="QR Code"
                        className="h-52 w-52 rounded-xl border border-[var(--line)] bg-white object-contain p-1.5 shadow-sm"
                      />
                    ) : (
                      <p className="py-10 text-xs text-[var(--muted)]">
                        {qrError || (isTr ? 'QR önizleme için içerik girin.' : 'Enter content to preview QR.')}
                      </p>
                    )}
                  </div>

                  {/* [Roadmap Stage 1 #13] Action Buttons: PNG, SVG, Share & Studio */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <button
                      type="button"
                      disabled={!qrDataUrl || exporting}
                      onClick={() => void handleDownloadPng()}
                      className="morph-accent-btn flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      <span>PNG</span>
                    </button>
                    <button
                      type="button"
                      disabled={!qrSvg || exporting}
                      onClick={() => void handleDownloadSvg()}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                      <span>SVG</span>
                    </button>
                    <button
                      type="button"
                      disabled={!qrDataUrl || exporting}
                      onClick={() => void handleShareQr()}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                    >
                      <Share2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                      <span>{isTr ? 'Paylaş' : 'Share'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!qrDataUrl}
                      onClick={() => void handleSendToStudio()}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                    >
                      <Send className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                      <span>{isTr ? 'Stüdyo' : 'Studio'}</span>
                    </button>
                  </div>

                  {/* [V-01] 1-tap Printable Wi-Fi Guest Card PNG */}
                  {contentMode === 'wifi' && (
                    <button
                      type="button"
                      disabled={!wifiSsid.trim() || exporting}
                      onClick={() => void handleDownloadWifiCard()}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent)]/50 bg-[var(--accent-soft)] px-3 text-xs font-bold text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                    >
                      <Wifi className="h-4 w-4 shrink-0" />
                      <span>{isTr ? 'Wi-Fi Kartı İndir (PNG)' : 'Download Wi-Fi Card (PNG)'}</span>
                    </button>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <input
                ref={scanInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void decodeQrFromBlob(f);
                  e.target.value = '';
                }}
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => (cameraActive ? stopCamera() : void startCameraScan())}
                  className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition-colors ${
                    cameraActive
                      ? 'border-[var(--danger)]/50 bg-[var(--danger)]/12 text-[var(--danger)]'
                      : 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  }`}
                >
                  {cameraActive ? <StopCircle className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                  <span>
                    {cameraActive
                      ? isTr
                        ? 'Kamerayı Durdur'
                        : 'Stop Camera'
                      : isTr
                        ? 'Kamerayla Tara'
                        : 'Scan Camera'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => scanInputRef.current?.click()}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                >
                  <ImageIcon className="h-4 w-4 text-[var(--accent-text)]" />
                  <span>{isTr ? 'Görselden Oku' : 'From Image'}</span>
                </button>
              </div>

              {studioImages.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[var(--muted)]">
                    {isTr ? 'Stüdyodaki Görsellerden Tara' : 'Scan from Studio Images'}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {studioImages.slice(0, 4).map((img) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => void decodeQrFromBlob(img.file)}
                        className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-left text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                      >
                        <ScanLine className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                        <span className="truncate">{img.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* [Roadmap Stage 3C] Camera Viewport with Torch & Front/Back Switcher */}
              {cameraActive && (
                <div className="space-y-2">
                  <div className="relative overflow-hidden rounded-2xl border border-[var(--accent)]/50 bg-black">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="aspect-[4/3] w-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="h-44 w-44 rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                    </div>
                    <div className="absolute right-2.5 bottom-2.5 left-2.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleSwitchCamera}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/25 bg-black/65 px-3 text-xs font-bold text-white backdrop-blur-sm transition-colors hover:bg-black/80"
                      >
                        <SwitchCamera className="h-4 w-4 shrink-0" />
                        <span>
                          {facingMode === 'environment'
                            ? isTr
                              ? 'Ön Kamera'
                              : 'Front Cam'
                            : isTr
                              ? 'Arka Kamera'
                              : 'Rear Cam'}
                        </span>
                      </button>
                      {torchSupported && (
                        <button
                          type="button"
                          onClick={() => void handleToggleTorch()}
                          aria-pressed={torchOn}
                          className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold backdrop-blur-sm transition-colors ${
                            torchOn
                              ? 'border-amber-400/80 bg-amber-500/85 text-black'
                              : 'border-white/25 bg-black/65 text-white hover:bg-black/80'
                          }`}
                        >
                          {torchOn ? (
                            <FlashlightOff className="h-4 w-4 shrink-0" />
                          ) : (
                            <Flashlight className="h-4 w-4 shrink-0" />
                          )}
                          <span>{torchOn ? (isTr ? 'Flaşı Kapat' : 'Flash Off') : isTr ? 'Flaş' : 'Flash'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {scanError && (
                <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs font-semibold text-[var(--danger)]">
                  {scanError}
                </div>
              )}

              {/* [Roadmap Stage 3C] Smart Action Cards for Wi-Fi, vCard, Tel, Mailto & URL */}
              {parsedScan && (
                <div className="space-y-3 rounded-2xl border border-[var(--accent)]/40 bg-[var(--inset)] p-4">
                  {/* [U-02] Security Shield Warning Badge */}
                  {showSecurityShield && scanSecurityAudit && !scanSecurityAudit.safe && (
                    <div
                      role="alert"
                      className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] leading-snug ${
                        scanSecurityAudit.severity === 'danger'
                          ? 'border-rose-500/45 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                          : 'border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="font-bold">
                          {scanSecurityAudit.severity === 'danger'
                            ? isTr
                              ? 'Güvenlik Uyarısı: Tehlikeli QR İçeriği'
                              : 'Security Warning: Dangerous QR Content'
                            : isTr
                              ? 'Dikkat: Şüpheli Bağlantı / İçerik'
                              : 'Caution: Suspicious Link / Content'}
                        </p>
                        <p className="opacity-90">{scanSecurityAudit.warnings.join(' · ')}</p>
                      </div>
                    </div>
                  )}
                  {parsedScan.kind === 'wifi' && (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--accent-text)]">
                          <Wifi className="h-4 w-4 shrink-0" />
                          <span>{isTr ? 'Wi-Fi Ağı Algılandı' : 'Wi-Fi Network Detected'}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--ink)]">
                            {parsedScan.security === 'nopass'
                              ? isTr
                                ? 'Şifresiz'
                                : 'Open'
                              : parsedScan.security}
                          </span>
                          {parsedScan.hidden && (
                            <span className="rounded-md border border-amber-500/40 bg-amber-500/12 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                              {isTr ? 'Gizli Ağ' : 'Hidden'}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--muted)]">SSID</span>
                          <span className="break-words text-right font-bold text-[var(--ink)]">
                            {parsedScan.ssid || '—'}
                          </span>
                        </div>
                        {parsedScan.password && (
                          <div className="flex items-center justify-between gap-2 border-t border-[var(--line)] pt-2">
                            <span className="text-[var(--muted)]">{isTr ? 'Parola' : 'Password'}</span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono-num break-words font-bold text-[var(--ink)]">
                                {showWifiPass ? parsedScan.password : '••••••••'}
                              </span>
                              <button
                                type="button"
                                onClick={() => setShowWifiPass((v) => !v)}
                                aria-label={
                                  showWifiPass
                                    ? isTr
                                      ? 'Parolayı Gizle'
                                      : 'Hide Password'
                                    : isTr
                                      ? 'Parolayı Göster'
                                      : 'Show Password'
                                }
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
                              >
                                {showWifiPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {parsedScan.password && (
                          <button
                            type="button"
                            onClick={() => void copyTextValue(parsedScan.password, 'wifi-pass')}
                            className="morph-accent-btn flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                          >
                            {copiedField === 'wifi-pass' ? (
                              <Check className="h-4 w-4" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                            <span>
                              {copiedField === 'wifi-pass'
                                ? isTr
                                  ? 'Parola Kopyalandı'
                                  : 'Password Copied'
                                : isTr
                                  ? 'Parolayı Kopyala'
                                  : 'Copy Password'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void copyTextValue(parsedScan.ssid, 'wifi-ssid')}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                        >
                          {copiedField === 'wifi-ssid' ? (
                            <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-4 w-4 text-[var(--accent-text)]" />
                          )}
                          <span>
                            {copiedField === 'wifi-ssid'
                              ? isTr
                                ? 'SSID Kopyalandı'
                                : 'SSID Copied'
                              : isTr
                                ? 'SSID Kopyala'
                                : 'Copy SSID'}
                          </span>
                        </button>
                      </div>
                    </>
                  )}

                  {parsedScan.kind === 'vcard' && (
                    <>
                      <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--accent-text)]">
                        <User className="h-4 w-4 shrink-0" />
                        <span>{isTr ? 'Kişi Kartı (vCard)' : 'Contact Card (vCard)'}</span>
                      </div>
                      <div className="space-y-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
                        {parsedScan.fullName && (
                          <p className="break-words text-sm font-extrabold text-[var(--ink)]">
                            {parsedScan.fullName}
                          </p>
                        )}
                        {parsedScan.org && (
                          <p className="break-words text-[var(--muted)]">{parsedScan.org}</p>
                        )}
                        {parsedScan.phone && (
                          <p className="font-mono-num break-words text-[var(--ink)]">
                            <span className="font-sans text-[var(--muted)]">{isTr ? 'Tel: ' : 'Tel: '}</span>
                            {parsedScan.phone}
                          </p>
                        )}
                        {parsedScan.email && (
                          <p className="break-words text-[var(--ink)]">
                            <span className="text-[var(--muted)]">{isTr ? 'E-posta: ' : 'Email: '}</span>
                            {parsedScan.email}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleDownloadVcf(parsedScan)}
                          className="morph-accent-btn flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                        >
                          <Download className="h-4 w-4" />
                          <span>{isTr ? '.vcf İndir' : 'Download .vcf'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyTextValue(parsedScan.raw, 'vcard-copy')}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                        >
                          {copiedField === 'vcard-copy' ? (
                            <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-4 w-4 text-[var(--accent-text)]" />
                          )}
                          <span>
                            {copiedField === 'vcard-copy'
                              ? isTr
                                ? 'Kopyalandı'
                                : 'Copied'
                              : isTr
                                ? 'Kopyala'
                                : 'Copy'}
                          </span>
                        </button>
                      </div>
                    </>
                  )}

                  {parsedScan.kind === 'tel' && (
                    <>
                      <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--accent-text)]">
                        <Phone className="h-4 w-4 shrink-0" />
                        <span>{isTr ? 'Telefon Numarası' : 'Phone Number'}</span>
                      </div>
                      <p className="font-mono-num break-words rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold text-[var(--ink)]">
                        {parsedScan.phone}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={parsedScan.href}
                          className="morph-accent-btn flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                        >
                          <Phone className="h-4 w-4" />
                          <span>{isTr ? 'Ara' : 'Dial'}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => void copyTextValue(parsedScan.phone, 'tel-copy')}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                        >
                          {copiedField === 'tel-copy' ? (
                            <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-4 w-4 text-[var(--accent-text)]" />
                          )}
                          <span>
                            {copiedField === 'tel-copy'
                              ? isTr
                                ? 'Kopyalandı'
                                : 'Copied'
                              : isTr
                                ? 'Kopyala'
                                : 'Copy'}
                          </span>
                        </button>
                      </div>
                    </>
                  )}

                  {parsedScan.kind === 'mailto' && (
                    <>
                      <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--accent-text)]">
                        <Mail className="h-4 w-4 shrink-0" />
                        <span>{isTr ? 'E-posta Adresi' : 'Email Message'}</span>
                      </div>
                      <div className="space-y-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
                        <p className="break-words font-bold text-[var(--ink)]">{parsedScan.address}</p>
                        {parsedScan.subject && (
                          <p className="break-words text-[var(--muted)]">
                            <span className="font-semibold text-[var(--ink)]">
                              {isTr ? 'Konu: ' : 'Subject: '}
                            </span>
                            {parsedScan.subject}
                          </p>
                        )}
                        {parsedScan.body && (
                          <p className="line-clamp-3 break-words text-[var(--muted)]">{parsedScan.body}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={parsedScan.href}
                          className="morph-accent-btn flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                        >
                          <Mail className="h-4 w-4" />
                          <span>{isTr ? 'E-posta Aç' : 'Open Mail'}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => void copyTextValue(parsedScan.address || parsedScan.href, 'mail-copy')}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                        >
                          {copiedField === 'mail-copy' ? (
                            <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-4 w-4 text-[var(--accent-text)]" />
                          )}
                          <span>
                            {copiedField === 'mail-copy'
                              ? isTr
                                ? 'Kopyalandı'
                                : 'Copied'
                              : isTr
                                ? 'Kopyala'
                                : 'Copy'}
                          </span>
                        </button>
                      </div>
                    </>
                  )}

                  {parsedScan.kind === 'url' && (
                    <>
                      <p className="text-[11px] font-bold text-[var(--accent-text)]">
                        {isTr ? 'Bağlantı Algılandı' : 'URL Detected'}
                      </p>
                      <p className="font-mono-num break-words text-xs leading-relaxed text-[var(--ink)]">
                        {parsedScan.url}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void copyTextValue(parsedScan.url, 'url-copy')}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                        >
                          {copiedField === 'url-copy' ? (
                            <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-4 w-4 text-[var(--accent-text)]" />
                          )}
                          <span>
                            {copiedField === 'url-copy'
                              ? isTr
                                ? 'Kopyalandı'
                                : 'Copied'
                              : isTr
                                ? 'Kopyala'
                                : 'Copy'}
                          </span>
                        </button>
                        <a
                          href={parsedScan.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                        >
                          <ExternalLink className="h-4 w-4 text-[var(--accent-text)]" />
                          <span>{isTr ? 'Bağlantıyı Aç' : 'Open URL'}</span>
                        </a>
                        {onOpenInDownloader && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenInDownloader(parsedScan.url);
                              onClose();
                            }}
                            className="morph-accent-btn flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold sm:flex-1"
                          >
                            <Download className="h-4 w-4" />
                            <span>{isTr ? 'İndiricide Aç' : 'Open Downloader'}</span>
                          </button>
                        )}
                      </div>
                    </>
                  )}

                  {parsedScan.kind === 'text' && (
                    <>
                      <p className="text-[11px] font-bold text-[var(--accent-text)]">
                        {isTr ? 'Okunan QR İçeriği' : 'Decoded QR Content'}
                      </p>
                      <p className="font-mono-num break-words text-xs leading-relaxed text-[var(--ink)]">
                        {parsedScan.text}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void copyTextValue(parsedScan.text, 'raw-copy')}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                        >
                          {copiedField === 'raw-copy' ? (
                            <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-4 w-4 text-[var(--accent-text)]" />
                          )}
                          <span>
                            {copiedField === 'raw-copy'
                              ? isTr
                                ? 'Kopyalandı'
                                : 'Copied'
                              : isTr
                                ? 'Kopyala'
                                : 'Copy'}
                          </span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
