import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  QrCode,
  ScanLine,
  Send,
  StopCircle,
  Wifi,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {Lang} from '../data/i18n';
import {PickedFile} from '../data/models';

interface QrStudioModalProps {
  open: boolean;
  lang: Lang;
  studioImages: PickedFile[];
  onClose: () => void;
  onAddFileToStudio: (file: File) => void;
  onOpenInDownloader?: (url: string) => void;
  onShowToast?: (msg: string) => void;
}

type QrTab = 'generate' | 'scan';
type QrContentMode = 'text' | 'wifi' | 'contact';

export const QrStudioModal: React.FC<QrStudioModalProps> = ({
  open,
  lang,
  studioImages,
  onClose,
  onAddFileToStudio,
  onOpenInDownloader,
  onShowToast,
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
  const [qrSize, setQrSize] = useState<number>(512);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrSvg, setQrSvg] = useState<string>('');
  const [qrError, setQrError] = useState<string>('');

  // Scan state
  const [scanResult, setScanResult] = useState<string>('');
  const [scanError, setScanError] = useState<string>('');
  const [copiedResult, setCopiedResult] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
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

  const payloadString = (() => {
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

  useEffect(() => {
    if (!open || tab !== 'generate') return;
    if (!payloadString) {
      setQrDataUrl('');
      setQrSvg('');
      setQrError('');
      return;
    }
    let alive = true;
    Promise.all([
      QRCode.toDataURL(payloadString, {
        width: qrSize,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {dark: qrFg, light: qrBg},
      }),
      QRCode.toString(payloadString, {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {dark: qrFg, light: qrBg},
      }),
    ])
      .then(([pngUrl, svgStr]) => {
        if (!alive) return;
        setQrDataUrl(pngUrl);
        setQrSvg(svgStr);
        setQrError('');
      })
      .catch(() => {
        if (!alive) return;
        setQrDataUrl('');
        setQrSvg('');
        setQrError(isTr ? 'Metin QR kod kapasitesini aşıyor.' : 'Content exceeds QR capacity.');
      });
    return () => {
      alive = false;
    };
  }, [open, tab, payloadString, qrSize, qrFg, qrBg, isTr]);

  const decodeQrFromBlob = async (blob: Blob) => {
    setScanError('');
    setScanResult('');
    try {
      const imgUrl = URL.createObjectURL(blob);
      let img: HTMLImageElement;
      try {
        img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('decode'));
          el.src = imgUrl;
        });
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

  const startCameraScan = async () => {
    setScanError('');
    setScanResult('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError(isTr ? 'Bu tarayıcıda kamera erişimi desteklenmiyor.' : 'Camera access not supported here.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: {ideal: 'environment'}},
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', {willReadFrequently: true});

        const tick = () => {
          if (!streamRef.current || !videoRef.current) return;
          const v = videoRef.current;
          if (v.readyState >= 2 && v.videoWidth > 0 && ctx) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, canvas.width, canvas.height, {inversionAttempts: 'dontInvert'});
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
      setScanError(isTr ? 'Kamera izni verilmedi veya kamera bulunamadı.' : 'Camera permission denied or unavailable.');
      stopCamera();
    }
  };

  const downloadDataUrl = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    downloadDataUrl(qrDataUrl, `morph-qr-${Date.now()}.png`);
    onShowToast?.(isTr ? 'QR PNG indirildi.' : 'QR PNG downloaded.');
  };

  const handleDownloadSvg = () => {
    if (!qrSvg) return;
    const blob = new Blob([qrSvg], {type: 'image/svg+xml;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    downloadDataUrl(url, `morph-qr-${Date.now()}.svg`);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    onShowToast?.(isTr ? 'QR SVG indirildi.' : 'QR SVG downloaded.');
  };

  const handleSendToStudio = async () => {
    if (!qrDataUrl) return;
    const res = await fetch(qrDataUrl);
    const blob = await res.blob();
    const file = new File([blob], `morph-qr-${Date.now()}.png`, {type: 'image/png'});
    onAddFileToStudio(file);
    onShowToast?.(isTr ? 'QR kod Stüdyo kuyruğuna eklendi.' : 'QR code added to Studio.');
    onClose();
  };

  const handleCopyScan = async () => {
    if (!scanResult) return;
    try {
      await navigator.clipboard.writeText(scanResult);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = scanResult;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedResult(true);
    window.setTimeout(() => setCopiedResult(false), 1800);
  };

  const isScanUrl = /^https?:\/\/\S+$/i.test(scanResult.trim());

  if (!open) return null;

  return (
    <div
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

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={handleDownloadPng}
                  className="morph-accent-btn flex min-h-[44px] min-w-[90px] flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  disabled={!qrSvg}
                  onClick={handleDownloadSvg}
                  className="flex min-h-[44px] min-w-[90px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  <span>SVG</span>
                </button>
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={() => void handleSendToStudio()}
                  className="flex min-h-[44px] min-w-[90px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  <span>{isTr ? 'Stüdyo' : 'Studio'}</span>
                </button>
              </div>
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

              {cameraActive && (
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
                </div>
              )}

              {scanError && (
                <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs font-semibold text-[var(--danger)]">
                  {scanError}
                </div>
              )}

              {scanResult && (
                <div className="space-y-3 rounded-2xl border border-[var(--accent)]/40 bg-[var(--inset)] p-4">
                  <p className="text-[11px] font-bold text-[var(--accent-text)]">
                    {isTr ? 'Okunan QR İçeriği' : 'Decoded QR Content'}
                  </p>
                  <p className="font-mono-num break-all text-xs leading-relaxed text-[var(--ink)]">
                    {scanResult}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyScan()}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                    >
                      {copiedResult ? (
                        <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-4 w-4 text-[var(--accent-text)]" />
                      )}
                      <span>{copiedResult ? (isTr ? 'Kopyalandı' : 'Copied') : isTr ? 'Kopyala' : 'Copy'}</span>
                    </button>
                    {isScanUrl && onOpenInDownloader && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenInDownloader(scanResult.trim());
                          onClose();
                        }}
                        className="morph-accent-btn flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                      >
                        <ExternalLink className="h-4 w-4" />
                        <span>{isTr ? 'İndiricide Aç' : 'Open Downloader'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
