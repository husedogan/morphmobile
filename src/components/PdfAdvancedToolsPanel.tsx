import React, {useEffect, useRef, useState} from 'react';
import {MorphTabBar} from './MorphTabBar';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Crop,
  FileDiff,
  FileText,
  Hash,
  KeyRound,
  ListTree,
  Loader2,
  Minimize2,
  Paperclip,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {useModalFocusTrap} from '../utils/focusTrap';
import type {Pkcs12CertSummary, SignatureVerificationResult} from '../engine/pdfDigitalSign';
import type {PdfMetadataInfo, PdfPageDiffSummary} from '../engine/pdfPostProcess';
import type {PdfOutlineNode} from '../engine/pdfOutline';

export interface PdfAdvancedToolsPanelProps {
  open: boolean;
  file: File | Blob | null;
  fileName: string;
  lang: Lang;
  onClose: () => void;
  onExportPdf: (blob: Blob, name: string, label: string) => void;
  onToast?: (msg: string) => void;
}

type AdvTab = 'bates' | 'crop' | 'meta' | 'attach' | 'compare' | 'booklet' | 'outline' | 'compress' | 'sign';

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function updateOutlineTree(
  nodes: PdfOutlineNode[],
  id: string,
  updater: (node: PdfOutlineNode) => PdfOutlineNode | null
): PdfOutlineNode[] {
  const out: PdfOutlineNode[] = [];
  for (const n of nodes) {
    if (n.id === id) {
      const updated = updater(n);
      if (updated) out.push(updated);
    } else {
      out.push({
        ...n,
        children: updateOutlineTree(n.children, id, updater),
      });
    }
  }
  return out;
}

export const PdfAdvancedToolsPanel: React.FC<PdfAdvancedToolsPanelProps> = ({
  open,
  file,
  fileName,
  lang,
  onClose,
  onExportPdf,
  onToast,
}) => {
  const isTr = lang === 'tr';
  const [tab, setTab] = useState<AdvTab>('bates');
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Bates & Header/Footer (PDF-04)
  const [batesPrefix, setBatesPrefix] = useState('DOC-');
  const [batesStart, setBatesStart] = useState(1);
  const [batesDigits, setBatesDigits] = useState(4);
  const [batesPos, setBatesPos] = useState<'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'>('bottom-right');
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('');

  // Crop margins in pt (PDF-04 & P-05)
  const [cropTop, setCropTop] = useState(20);
  const [cropRight, setCropRight] = useState(20);
  const [cropBottom, setCropBottom] = useState(20);
  const [cropLeft, setCropLeft] = useState(20);
  const [autoCropPad, setAutoCropPad] = useState(12);

  // Metadata (PDF-05)
  const [meta, setMeta] = useState<Omit<PdfMetadataInfo, 'pageCount'>>({
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
    producer: '',
  });
  const [keywordsText, setKeywordsText] = useState('');

  // Attachments & Embedded Images (PDF-06)
  const [attachments, setAttachments] = useState<Array<{name: string; size: number}>>([]);
  const [embeddedImageCount, setEmbeddedImageCount] = useState(0);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);

  // Compare (PDF-01)
  const [compareFile, setCompareFile] = useState<File | null>(null);
  const [diffResult, setDiffResult] = useState<PdfPageDiffSummary[] | null>(null);

  // Digital Signature (.p12/.pfx PKCS#7) + PDF/A-2b (PDF-10 + PDF-03)
  const [p12Bytes, setP12Bytes] = useState<Uint8Array | null>(null);
  const p12BytesRef = useRef<Uint8Array | null>(null);
  const [p12FileName, setP12FileName] = useState('');
  const [p12Password, setP12Password] = useState('');
  const [signReason, setSignReason] = useState('Approved & Signed');
  const [signLocation, setSignLocation] = useState('');
  const [embedPdfA2b, setEmbedPdfA2b] = useState(true);
  const [certSummary, setCertSummary] = useState<Pkcs12CertSummary | null>(null);
  const [selfSignCn, setSelfSignCn] = useState('MorphMobile Signer');
  const [sigVerifications, setSigVerifications] = useState<SignatureVerificationResult[] | null>(null);
  const [sigChecked, setSigChecked] = useState(false);

  // P6: Hierarchical Bookmarks / Outline (TOC)
  const [docPageCount, setDocPageCount] = useState(1);
  const [outlines, setOutlines] = useState<PdfOutlineNode[]>([]);
  const [newOutlineTitle, setNewOutlineTitle] = useState('');
  const [newOutlinePage, setNewOutlinePage] = useState(1);

  // P8: Real PDF Shrink / Compress
  const [compressQuality, setCompressQuality] = useState<0.55 | 0.72 | 0.85>(0.72);
  const [compressMaxDim, setCompressMaxDim] = useState<1024 | 1600 | 2048>(1600);
  const [compressReport, setCompressReport] = useState<{
    originalBytes: number;
    compressedBytes: number;
    imagesProcessed: number;
    imagesSkipped: number;
  } | null>(null);

  const [panelStatus, setPanelStatus] = useState<string | null>(null);

  const clearP12Material = () => {
    if (p12BytesRef.current) {
      p12BytesRef.current.fill(0);
      p12BytesRef.current = null;
    }
    setP12Bytes(null);
    setP12Password('');
    setP12FileName('');
    setCertSummary(null);
  };

  useEffect(() => {
    if (!open) {
      clearP12Material();
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (p12BytesRef.current) {
        p12BytesRef.current.fill(0);
        p12BytesRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!open || !file) return;
    let cancelled = false;
    (async () => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const [mod, outlineMod] = await Promise.all([
          import('../engine/pdfPostProcess'),
          import('../engine/pdfOutline'),
        ]);
        const [m, att, imgs, existingOutlines] = await Promise.all([
          mod.getPdfMetadata(bytes),
          mod.listPdfAttachments(bytes),
          mod.extractPdfEmbeddedImages(bytes),
          outlineMod.readPdfOutlines(bytes).catch(() => []),
        ]);
        if (!cancelled) {
          setDocPageCount(Math.max(1, m.pageCount || 1));
          setMeta({
            title: m.title,
            author: m.author,
            subject: m.subject,
            keywords: m.keywords,
            creator: m.creator,
            producer: m.producer,
          });
          setKeywordsText(m.keywords);
          setAttachments(att);
          setEmbeddedImageCount(imgs.length);
          setOutlines(existingOutlines);
          setSigVerifications(null);
          setSigChecked(false);
          setCompressReport(null);
          setPanelStatus(null);
        }
      } catch {
        // Ignore read error on encrypted/non-standard docs
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, file]);

  if (!open || !file) return null;

  const baseName = fileName.replace(/\.pdf$/i, '') || 'document';

  const getBytes = async () => new Uint8Array(await file.arrayBuffer());

  const runBatesAndHeader = async () => {
    setBusy(true);
    try {
      const mod = await import('../engine/pdfPostProcess');
      let out: Uint8Array = await getBytes();
      if (batesPrefix.trim() || batesDigits > 0) {
        out = await mod.addBatesNumbers(out, {
          prefix: batesPrefix,
          start: Math.max(0, batesStart),
          digits: Math.max(2, Math.min(8, batesDigits)),
          position: batesPos,
        });
      }
      if (headerText.trim() || footerText.trim()) {
        out = await mod.addPdfHeaderFooter(out, {
          header: headerText.trim() || undefined,
          footer: footerText.trim() || undefined,
        });
      }
      onExportPdf(new Blob([new Uint8Array(out)], {type: 'application/pdf'}), `${baseName}_bates.pdf`, 'PDF Bates/Header');
      onToast?.(isTr ? 'Bates / üst-alt bilgi uygulandı' : 'Bates / header-footer applied');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : isTr ? 'İşlem başarısız' : 'Operation failed');
    } finally {
      setBusy(false);
    }
  };

  const runCrop = async () => {
    setBusy(true);
    try {
      const mod = await import('../engine/pdfPostProcess');
      const out = await mod.cropPdfPages(await getBytes(), {
        top: Math.max(0, cropTop),
        right: Math.max(0, cropRight),
        bottom: Math.max(0, cropBottom),
        left: Math.max(0, cropLeft),
      });
      onExportPdf(new Blob([new Uint8Array(out)], {type: 'application/pdf'}), `${baseName}_cropped.pdf`, 'PDF Crop');
      onToast?.(isTr ? 'Sayfa kenarları kırpıldı' : 'Page margins cropped');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : isTr ? 'Kırpma başarısız' : 'Crop failed');
    } finally {
      setBusy(false);
    }
  };

  const runAutoCrop = async () => {
    setBusy(true);
    try {
      const mod = await import('../engine/pdfPostProcess');
      const outBlob = await mod.autoCropPdfWhitespace(file, Math.max(0, autoCropPad));
      onExportPdf(outBlob, `${baseName}_autocrop.pdf`, isTr ? 'Otomatik Kırpma' : 'Auto-Crop');
      onToast?.(isTr ? 'Beyaz kenar boşlukları otomatik kırpıldı' : 'Whitespace margins auto-cropped');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : isTr ? 'Otomatik kırpma başarısız' : 'Auto-crop failed');
    } finally {
      setBusy(false);
    }
  };

  const runNormalizePageSize = async (preset: 'A4' | 'Letter') => {
    setBusy(true);
    try {
      const mod = await import('../engine/pdfPostProcess');
      const outBlob = await mod.normalizePdfPageSize(file, preset);
      onExportPdf(outBlob, `${baseName}_${preset}.pdf`, `PDF ${preset}`);
      onToast?.(
        isTr
          ? `Tüm sayfalar ${preset} boyutuna ölçeklendi`
          : `All pages normalized to uniform ${preset}`
      );
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : isTr ? 'Boyut eşitleme başarısız' : 'Page size normalization failed');
    } finally {
      setBusy(false);
    }
  };

  const runRemoveBlankPages = async () => {
    setBusy(true);
    try {
      const mod = await import('../engine/pdfPostProcess');
      const res = await mod.removeBlankPdfPages(file);
      if (res.removedPages.length === 0) {
        onToast?.(isTr ? 'Boş sayfa bulunamadı' : 'No blank pages detected');
        return;
      }
      onExportPdf(res.blob, `${baseName}_temiz.pdf`, isTr ? 'Boş Sayfa Temizle' : 'Remove Blank Pages');
      onToast?.(
        isTr
          ? `${res.removedPages.length} boş sayfa kaldırıldı (${res.keptCount} sayfa kaldı)`
          : `Removed ${res.removedPages.length} blank page(s) (${res.keptCount} kept)`
      );
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : isTr ? 'Boş sayfalar temizlenemedi' : 'Blank page removal failed');
    } finally {
      setBusy(false);
    }
  };

  const runMetaSave = async () => {
    setBusy(true);
    try {
      const mod = await import('../engine/pdfPostProcess');
      const out = await mod.setPdfMetadata(await getBytes(), {
        ...meta,
        keywords: keywordsText,
      });
      onExportPdf(new Blob([new Uint8Array(out)], {type: 'application/pdf'}), `${baseName}_meta.pdf`, 'PDF Metadata');
      onToast?.(isTr ? 'PDF üstverisi güncellendi' : 'PDF metadata updated');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : isTr ? 'Üstveri kaydedilemedi' : 'Could not save metadata');
    } finally {
      setBusy(false);
    }
  };

  const runAttach = async () => {
    if (pendingFiles.length === 0) return;
    setBusy(true);
    try {
      const mod = await import('../engine/pdfPostProcess');
      const items = await Promise.all(
        pendingFiles.map(async (f) => ({
          name: f.name,
          bytes: new Uint8Array(await f.arrayBuffer()),
          mimeType: f.type || 'application/octet-stream',
        }))
      );
      const out = await mod.attachFilesToPdf(await getBytes(), items);
      onExportPdf(new Blob([new Uint8Array(out)], {type: 'application/pdf'}), `${baseName}_ekli.pdf`, 'PDF Attachments');
      setPendingFiles([]);
      onToast?.(isTr ? 'Dosyalar PDF içine gömüldü' : 'Files embedded into PDF');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : isTr ? 'Ek gömülemedi' : 'Could not attach files');
    } finally {
      setBusy(false);
    }
  };

  const runCompare = async () => {
    if (!compareFile) return;
    setBusy(true);
    try {
      const pdfjsLib = await import('pdfjs-dist');
      const {ensurePdfWorker} = await import('../engine/pdfOps');
      await ensurePdfWorker();
      const extractPages = async (blob: Blob): Promise<string[]> => {
        const loadingTask = pdfjsLib.getDocument({data: new Uint8Array(await blob.arrayBuffer())});
        try {
          const doc = await loadingTask.promise;
          const texts: string[] = [];
          const maxP = Math.min(doc.numPages, 60);
          for (let p = 1; p <= maxP; p++) {
            const pg = await doc.getPage(p);
            try {
              const content = await pg.getTextContent();
              texts.push(content.items.map((it) => ('str' in it ? it.str : '')).join('\n'));
            } finally {
              pg.cleanup();
            }
          }
          doc.cleanup();
          return texts;
        } finally {
          loadingTask.destroy().catch(() => {});
        }
      };
      const [pagesA, pagesB] = await Promise.all([extractPages(file), extractPages(compareFile)]);
      const mod = await import('../engine/pdfPostProcess');
      setDiffResult(mod.comparePdfTextPages(pagesA, pagesB).diffs);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : isTr ? 'Karşılaştırma başarısız' : 'Compare failed');
    } finally {
      setBusy(false);
    }
  };

  const runBooklet = async () => {
    setBusy(true);
    try {
      const mod = await import('../engine/pdfPostProcess');
      const out = await mod.createBookletPdf(await getBytes());
      onExportPdf(new Blob([new Uint8Array(out)], {type: 'application/pdf'}), `${baseName}_kitapcik.pdf`, 'PDF Booklet');
      onToast?.(isTr ? 'Kitapçık (Booklet) PDF oluşturuldu' : 'Booklet PDF generated');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : isTr ? 'Kitapçık oluşturulamadı' : 'Booklet failed');
    } finally {
      setBusy(false);
    }
  };

  const runInspectP12 = async (bytesOverride?: Uint8Array, pwOverride?: string) => {
    const src = bytesOverride ?? p12Bytes;
    const pw = pwOverride ?? p12Password;
    if (!src) return;
    setBusy(true);
    try {
      const mod = await import('../engine/pdfDigitalSign');
      const info = await mod.inspectPkcs12Certificate(src, pw);
      setCertSummary(info);
      onToast?.(isTr ? `Sertifika doğrulandı: ${info.commonName}` : `Certificate verified: ${info.commonName}`);
    } catch (err) {
      setCertSummary(null);
      onToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Sertifika okunamadı (parola yanlış olabilir).'
            : 'Could not read certificate (check password).'
      );
    } finally {
      setBusy(false);
    }
  };

  const runGenerateSelfSigned = async () => {
    setBusy(true);
    try {
      const mod = await import('../engine/pdfDigitalSign');
      const pw = p12Password || 'morph-local';
      const generated = await mod.generateSelfSignedPkcs12({
        commonName: selfSignCn.trim() || 'MorphMobile Signer',
        password: pw,
      });
      if (p12BytesRef.current) p12BytesRef.current.fill(0);
      p12BytesRef.current = generated;
      setP12Bytes(generated);
      setP12FileName('morph-self-signed.p12');
      setP12Password(pw);
      const info = await mod.inspectPkcs12Certificate(generated, pw);
      setCertSummary(info);
      onToast?.(
        isTr
          ? 'Kişisel test .p12 sertifikası bellekte oluşturuldu.'
          : 'Self-signed .p12 certificate generated in memory.'
      );
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : isTr ? 'Sertifika üretilemedi.' : 'Could not generate certificate.');
    } finally {
      setBusy(false);
    }
  };

  const runDigitalSign = async () => {
    if (!p12Bytes) return;
    setBusy(true);
    try {
      const mod = await import('../engine/pdfDigitalSign');
      const res = await mod.signPdfWithPkcs12(await getBytes(), p12Bytes, p12Password, {
        reason: signReason,
        location: signLocation,
        embedPdfA2b,
      });
      setCertSummary(res.certInfo);
      onExportPdf(
        new Blob([new Uint8Array(res.signedPdfBytes)], {type: 'application/pdf'}),
        `${baseName}_imzali.pdf`,
        'PDF PKCS#7 İmza'
      );
      onToast?.(
        isTr
          ? `PDF kriptografik olarak imzalandı (${res.certInfo.commonName}).`
          : `PDF cryptographically signed (${res.certInfo.commonName}).`
      );
      clearP12Material();
    } catch (err) {
      onToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Dijital imzalama başarısız.'
            : 'Digital signing failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const runVerifySignatures = async () => {
    setBusy(true);
    setPanelStatus(null);
    try {
      const mod = await import('../engine/pdfDigitalSign');
      const results = await mod.verifyPdfSignatures(await getBytes());
      setSigVerifications(results);
      setSigChecked(true);
      setPanelStatus(
        results.length === 0
          ? isTr
            ? 'Bu PDF üzerinde dijital imza bulunamadı.'
            : 'No digital signatures found in this PDF.'
          : isTr
            ? `${results.length} dijital imza doğrulandı.`
            : `Verified ${results.length} digital signature(s).`
      );
    } catch (err) {
      setPanelStatus(
        err instanceof Error
          ? err.message
          : isTr
            ? 'İmza doğrulaması tamamlanamadı.'
            : 'Signature verification failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const runAutoOutlines = async () => {
    setBusy(true);
    setPanelStatus(null);
    try {
      const mod = await import('../engine/pdfOutline');
      const generated = await mod.generateAutoOutlinesFromPages(await getBytes());
      if (generated.length === 0) {
        setPanelStatus(
          isTr
            ? 'Otomatik başlık bulunamadı; manuel yer imi ekleyebilirsiniz.'
            : 'No headings detected automatically; you can add bookmarks manually.'
        );
      } else {
        setOutlines(generated);
        setPanelStatus(
          isTr
            ? `${generated.length} başlık otomatik tespit edildi.`
            : `Auto-detected ${generated.length} heading(s).`
        );
      }
    } catch (err) {
      setPanelStatus(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Otomatik içindekiler üretilemedi.'
            : 'Could not auto-generate outlines.'
      );
    } finally {
      setBusy(false);
    }
  };

  const runSaveOutlines = async () => {
    setBusy(true);
    setPanelStatus(null);
    try {
      const mod = await import('../engine/pdfOutline');
      const out = await mod.writePdfOutlines(await getBytes(), outlines);
      onExportPdf(
        new Blob([new Uint8Array(out)], {type: 'application/pdf'}),
        `${baseName}_icindekiler.pdf`,
        isTr ? 'PDF İçindekiler' : 'PDF Outlines'
      );
      setPanelStatus(
        isTr
          ? 'İçindekiler (yer imleri) PDF dosyasına kaydedildi.'
          : 'Bookmarks / outlines saved into PDF.'
      );
    } catch (err) {
      setPanelStatus(
        err instanceof Error
          ? err.message
          : isTr
            ? 'İçindekiler kaydedilemedi.'
            : 'Could not save outlines.'
      );
    } finally {
      setBusy(false);
    }
  };

  const runCompressPdf = async () => {
    setBusy(true);
    setPanelStatus(null);
    try {
      const mod = await import('../engine/pdfCompress');
      const res = await mod.compressPdfBytes(await getBytes(), {
        maxDim: compressMaxDim,
        quality: compressQuality,
      });
      setCompressReport({
        originalBytes: res.originalBytes,
        compressedBytes: res.compressedBytes,
        imagesProcessed: res.imagesProcessed,
        imagesSkipped: res.imagesSkipped,
      });
      onExportPdf(
        new Blob([new Uint8Array(res.bytes)], {type: 'application/pdf'}),
        `${baseName}_kucuk.pdf`,
        isTr ? 'PDF Küçültme' : 'PDF Shrink'
      );
      const savedPct =
        res.originalBytes > 0
          ? Math.max(0, Math.round(((res.originalBytes - res.compressedBytes) / res.originalBytes) * 100))
          : 0;
      setPanelStatus(
        isTr
          ? `Küçültüldü: ${formatByteSize(res.originalBytes)} → ${formatByteSize(res.compressedBytes)} (%${savedPct} tasarruf)`
          : `Shrunk: ${formatByteSize(res.originalBytes)} → ${formatByteSize(res.compressedBytes)} (${savedPct}% saved)`
      );
    } catch (err) {
      setPanelStatus(
        err instanceof Error
          ? err.message
          : isTr
            ? 'PDF küçültülemedi.'
            : 'Could not shrink PDF.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddOutlineRoot = () => {
    const title = newOutlineTitle.trim();
    if (!title) return;
    const page = Math.max(1, Math.min(docPageCount, Number(newOutlinePage) || 1));
    setOutlines((prev) => [
      ...prev,
      {id: `ol-${Date.now()}-${prev.length}`, title, page, children: []},
    ]);
    setNewOutlineTitle('');
  };

  const renderOutlineItems = (nodes: PdfOutlineNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => (
      <div key={node.id} className="space-y-1.5" style={{paddingLeft: depth > 0 ? `${Math.min(3, depth) * 14}px` : undefined}}>
        <div className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-1.5">
          <input
            value={node.title}
            onChange={(e) =>
              setOutlines((prev) =>
                updateOutlineTree(prev, node.id, (n) => ({...n, title: e.target.value}))
              )
            }
            aria-label={isTr ? 'Yer imi başlığı' : 'Bookmark title'}
            className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
          />
          <input
            type="number"
            min={1}
            max={docPageCount}
            value={node.page}
            onChange={(e) => {
              const p = Math.max(1, Math.min(docPageCount, Number(e.target.value) || 1));
              setOutlines((prev) => updateOutlineTree(prev, node.id, (n) => ({...n, page: p})));
            }}
            aria-label={isTr ? 'Hedef sayfa' : 'Target page'}
            className="h-9 w-14 shrink-0 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-1.5 text-center font-mono-num text-xs text-[var(--ink)]"
          />
          {depth < 2 && (
            <button
              type="button"
              onClick={() =>
                setOutlines((prev) =>
                  updateOutlineTree(prev, node.id, (n) => ({
                    ...n,
                    children: [
                      ...n.children,
                      {
                        id: `ol-${Date.now()}-${n.children.length}`,
                        title: isTr ? 'Alt Başlık' : 'Subheading',
                        page: n.page,
                        children: [],
                      },
                    ],
                  }))
                )
              }
              title={isTr ? 'Alt başlık ekle' : 'Add child item'}
              aria-label={isTr ? 'Alt başlık ekle' : 'Add child item'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOutlines((prev) => updateOutlineTree(prev, node.id, () => null))}
            title={isTr ? 'Başlığı sil' : 'Delete item'}
            aria-label={isTr ? 'Başlığı sil' : 'Delete item'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-rose-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
        {node.children.length > 0 && renderOutlineItems(node.children, depth + 1)}
      </div>
    ));

  const TABS: Array<{id: AdvTab; icon: React.ComponentType<{className?: string}>; tr: string; en: string}> = [
    {id: 'bates', icon: Hash, tr: 'Numara', en: 'Number'},
    {id: 'crop', icon: Crop, tr: 'Kırp', en: 'Crop'},
    {id: 'meta', icon: Tag, tr: 'Üstveri', en: 'Meta'},
    {id: 'outline', icon: ListTree, tr: 'İçindekiler', en: 'Outline'},
    {id: 'compress', icon: Minimize2, tr: 'Küçült', en: 'Shrink'},
    {id: 'attach', icon: Paperclip, tr: 'Ekler', en: 'Files'},
    {id: 'compare', icon: FileDiff, tr: 'Fark', en: 'Diff'},
    {id: 'booklet', icon: BookOpen, tr: 'Kitapçık', en: 'Booklet'},
    {id: 'sign', icon: ShieldCheck, tr: 'İmza', en: 'Sign'},
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[82] flex items-end justify-center bg-black/70 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            <span className="truncate text-sm font-bold text-[var(--ink)]">
              {isTr ? 'Gelişmiş PDF Araçları' : 'Advanced PDF Tools'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-[var(--line)] px-3 py-2">
          <MorphTabBar<AdvTab>
            ariaLabel={isTr ? 'Gelişmiş PDF araç sekmeleri' : 'Advanced PDF tool tabs'}
            idPrefix="pdf-adv"
            activeId={tab}
            onChange={(id) => setTab(id)}
            dense
            items={TABS.map((item) => ({
              id: item.id,
              label: isTr ? item.tr : item.en,
              Icon: item.icon,
            }))}
          />
        </div>

        {panelStatus && (
          <div className="border-b border-[var(--line)] bg-[var(--inset)] px-4 py-1.5 text-[11px] font-semibold text-[var(--ink)]">
            {panelStatus}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          {tab === 'bates' && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--muted)]">{isTr ? 'Önek' : 'Prefix'}</span>
                  <input
                    value={batesPrefix}
                    onChange={(e) => setBatesPrefix(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs text-[var(--ink)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--muted)]">{isTr ? 'Başlangıç' : 'Start'}</span>
                  <input
                    type="number"
                    min={0}
                    value={batesStart}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setBatesStart(Number.isNaN(v) ? 0 : Math.max(0, v));
                    }}
                    className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs text-[var(--ink)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--muted)]">{isTr ? 'Basamak' : 'Digits'}</span>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={batesDigits}
                    onChange={(e) => setBatesDigits(Number(e.target.value) || 4)}
                    className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs text-[var(--ink)]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['bottom-right', 'bottom-left', 'top-right', 'top-left'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setBatesPos(pos)}
                    className={`h-9 rounded-xl border text-[11px] font-semibold ${
                      batesPos === pos
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
              <input
                value={headerText}
                onChange={(e) => setHeaderText(e.target.value)}
                placeholder={isTr ? 'Üst bilgi (isteğe bağlı, {page}/{total})' : 'Header text (optional, {page}/{total})'}
                className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
              />
              <input
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                placeholder={isTr ? 'Alt bilgi (isteğe bağlı, {page}/{total})' : 'Footer text (optional, {page}/{total})'}
                className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void runBatesAndHeader()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>{isTr ? 'Bates & Başlık Uygula' : 'Apply Bates & Headers'}</span>
              </button>
            </>
          )}

          {tab === 'crop' && (
            <>
              {/* [P-05] Auto-Crop Whitespace */}
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-2">
                <p className="text-[11px] font-bold text-[var(--ink)]">
                  {isTr ? 'Otomatik Boşluk Kırpma' : 'Auto-Crop Whitespace'}
                </p>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                    <span>{isTr ? 'Pay (pt)' : 'Pad (pt)'}</span>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={autoCropPad}
                      onChange={(e) => setAutoCropPad(Math.max(0, Number(e.target.value) || 0))}
                      className="h-9 w-16 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAutoCrop()}
                    className="morph-accent-btn flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:opacity-45"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crop className="h-3.5 w-3.5" />}
                    <span>{isTr ? 'Otomatik Kırp' : 'Auto-Crop'}</span>
                  </button>
                </div>
              </div>

              {/* [P-05] Uniform Page Size (A4 / Letter) */}
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-2">
                <p className="text-[11px] font-bold text-[var(--ink)]">
                  {isTr ? 'Tek Tip Sayfa Boyutu (Ölçekle ve Ortala)' : 'Uniform Page Size (Scale & Center)'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runNormalizePageSize('A4')}
                    className="flex h-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-45"
                  >
                    {isTr ? 'A4 Yap (595×842)' : 'Normalize A4'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runNormalizePageSize('Letter')}
                    className="flex h-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-45"
                  >
                    {isTr ? 'Letter Yap (612×792)' : 'Normalize Letter'}
                  </button>
                </div>
              </div>

              {/* [P-04] Blank-Page Remover */}
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold text-[var(--ink)]">
                  {isTr ? 'Boş Sayfaları Temizle' : 'Remove Blank Pages'}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runRemoveBlankPages()}
                  className="flex h-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--accent-text)] hover:border-[var(--accent)] disabled:opacity-45"
                >
                  {isTr ? 'Boşları Sil' : 'Remove Blanks'}
                </button>
              </div>

              <p className="text-[11px] text-[var(--muted)]">
                {isTr ? 'Manuel kenar kırpma boşlukları (pt):' : 'Manual margins to trim from each page (pt):'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  {label: isTr ? 'Üst' : 'Top', val: cropTop, set: setCropTop},
                  {label: isTr ? 'Alt' : 'Bottom', val: cropBottom, set: setCropBottom},
                  {label: isTr ? 'Sol' : 'Left', val: cropLeft, set: setCropLeft},
                  {label: isTr ? 'Sağ' : 'Right', val: cropRight, set: setCropRight},
                ].map((f) => (
                  <label key={f.label} className="space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--muted)]">{f.label} (pt)</span>
                    <input
                      type="number"
                      min={0}
                      max={300}
                      value={f.val}
                      onChange={(e) => f.set(Number(e.target.value) || 0)}
                      className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs text-[var(--ink)]"
                    />
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runCrop()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crop className="h-4 w-4" />}
                <span>{isTr ? 'Kenarları Kırp ve Kaydet' : 'Crop Margins & Save'}</span>
              </button>
            </>
          )}

          {tab === 'meta' && (
            <>
              {[
                {k: 'title' as const, tr: 'Başlık', en: 'Title'},
                {k: 'author' as const, tr: 'Yazar', en: 'Author'},
                {k: 'subject' as const, tr: 'Konu', en: 'Subject'},
                {k: 'creator' as const, tr: 'Oluşturucu', en: 'Creator'},
              ].map((field) => (
                <label key={field.k} className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--muted)]">{isTr ? field.tr : field.en}</span>
                  <input
                    value={meta[field.k]}
                    onChange={(e) => setMeta((prev) => ({...prev, [field.k]: e.target.value}))}
                    className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
                  />
                </label>
              ))}
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-[var(--muted)]">
                  {isTr ? 'Anahtar Kelimeler (virgülle)' : 'Keywords (comma-separated)'}
                </span>
                <input
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runMetaSave()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>{isTr ? 'Üstveriyi Kaydet' : 'Save Metadata'}</span>
              </button>
            </>
          )}

          {tab === 'attach' && (
            <>
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-1.5">
                <p className="text-[11px] font-bold text-[var(--ink)]">
                  {isTr ? `Mevcut Ekler (${attachments.length})` : `Existing Attachments (${attachments.length})`}
                </p>
                {attachments.length === 0 ? (
                  <p className="text-[11px] text-[var(--muted)]">{isTr ? 'Gömülü dosya yok.' : 'No embedded files.'}</p>
                ) : (
                  attachments.map((att, idx) => (
                    <div key={`${att.name}-${idx}`} className="flex items-center justify-between text-[11px] text-[var(--ink)]">
                      <span className="truncate">{att.name}</span>
                      <span className="text-[var(--muted)]">{att.size} B</span>
                    </div>
                  ))
                )}
              </div>
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-[var(--ink)]">
                    {isTr
                      ? `Gömülü Orijinal Görseller (${embeddedImageCount})`
                      : `Embedded Original Images (${embeddedImageCount})`}
                  </p>
                  <button
                    type="button"
                    disabled={busy || embeddedImageCount === 0}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const mod = await import('../engine/pdfPostProcess');
                        const imgs = await mod.extractPdfEmbeddedImages(await getBytes());
                        if (imgs.length === 0) {
                          onToast?.(isTr ? 'Gömülü görsel bulunamadı.' : 'No embedded images found.');
                          return;
                        }
                        if (imgs.length === 1) {
                          const one = imgs[0];
                          const ab = one.bytes.buffer.slice(one.bytes.byteOffset, one.bytes.byteOffset + one.bytes.byteLength) as ArrayBuffer;
                          onExportPdf(new Blob([ab], {type: one.mime}), one.name, isTr ? 'PDF Görsel' : 'PDF Image');
                          return;
                        }
                        const JSZip = (await import('jszip')).default;
                        const zip = new JSZip();
                        for (const img of imgs) zip.file(img.name, img.bytes);
                        const zipBlob = await zip.generateAsync({type: 'blob'});
                        onExportPdf(zipBlob, `${baseName}-images.zip`, isTr ? 'PDF Görselleri (ZIP)' : 'PDF Images (ZIP)');
                      } catch (err) {
                        onToast?.(err instanceof Error ? err.message : String(err));
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--ink)] disabled:opacity-40"
                  >
                    {isTr ? 'Görselleri Ayıkla' : 'Extract Images'}
                  </button>
                </div>
              </div>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--inset)] py-3 text-xs font-semibold text-[var(--ink)]">
                <Upload className="h-4 w-4 text-[var(--accent-text)]" />
                <span>
                  {pendingFiles.length > 0
                    ? `${pendingFiles.length} ${isTr ? 'dosya seçildi' : 'files selected'}`
                    : isTr
                      ? 'PDF’e Gömülecek Dosya Seç'
                      : 'Choose Files to Embed'}
                </span>
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => setPendingFiles(Array.from(e.target.files ?? []))}
                />
              </label>
              <button
                type="button"
                disabled={busy || pendingFiles.length === 0}
                onClick={() => void runAttach()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
                <span>{isTr ? 'Ekleri Göm ve Kaydet' : 'Embed Attachments & Save'}</span>
              </button>
            </>
          )}

          {tab === 'compare' && (
            <>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--inset)] py-3 text-xs font-semibold text-[var(--ink)]">
                <FileDiff className="h-4 w-4 text-[var(--accent-text)]" />
                <span className="truncate px-2">
                  {compareFile ? compareFile.name : isTr ? '2. PDF Dosyasını Seç' : 'Select Second PDF'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    setCompareFile(e.target.files?.[0] ?? null);
                    setDiffResult(null);
                  }}
                />
              </label>
              <button
                type="button"
                disabled={busy || !compareFile}
                onClick={() => void runCompare()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDiff className="h-4 w-4" />}
                <span>{isTr ? 'Metin Farklarını Karşılaştır' : 'Compare Text Differences'}</span>
              </button>
              {diffResult && (
                <div className="space-y-2">
                  {diffResult.map((pg) => (
                    <div key={pg.page} className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-[var(--ink)]">{isTr ? `Sayfa ${pg.page}` : `Page ${pg.page}`}</span>
                        <span className={!pg.equal ? 'text-amber-500' : 'text-emerald-500'}>
                          {!pg.equal
                            ? `+${pg.addedLines.length} / -${pg.removedLines.length}`
                            : isTr ? 'Eşit' : 'Identical'}
                        </span>
                      </div>
                      {pg.addedLines.slice(0, 3).map((l: string, i: number) => (
                        <p key={`a-${i}`} className="mt-1 truncate text-[10px] text-emerald-500">+ {l}</p>
                      ))}
                      {pg.removedLines.slice(0, 3).map((l: string, i: number) => (
                        <p key={`r-${i}`} className="mt-0.5 truncate text-[10px] text-rose-400">- {l}</p>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'booklet' && (
            <>
              <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                {isTr
                  ? 'Sayfaları A4 yatay kağıda 2’şerli kitapçık (saddle-stitch) düzeninde sıralar. Eksik sayfalar otomatik boş sayfa ile 4’ün katına tamamlanır.'
                  : 'Imposes pages in saddle-stitch 2-up landscape booklet order, automatically padding to a multiple of 4.'}
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runBooklet()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4" />}
                <span>{isTr ? 'Kitapçık PDF Oluştur' : 'Generate Booklet PDF'}</span>
              </button>
            </>
          )}

          {tab === 'outline' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-[var(--muted)]">
                  {isTr
                    ? `PDF yer imleri / içindekiler ağacı (${docPageCount} sayfa)`
                    : `PDF bookmarks / table of contents (${docPageCount} pages)`}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAutoOutlines()}
                  className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-2.5 text-[11px] font-bold text-[var(--accent-text)] disabled:opacity-45"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{isTr ? 'Otomatik Üret' : 'Auto-TOC'}</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  value={newOutlineTitle}
                  onChange={(e) => setNewOutlineTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddOutlineRoot();
                  }}
                  placeholder={isTr ? 'Yeni bölüm başlığı…' : 'New section heading…'}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
                />
                <input
                  type="number"
                  min={1}
                  max={docPageCount}
                  value={newOutlinePage}
                  onChange={(e) =>
                    setNewOutlinePage(Math.max(1, Math.min(docPageCount, Number(e.target.value) || 1)))
                  }
                  aria-label={isTr ? 'Sayfa numarası' : 'Page number'}
                  className="h-10 w-16 shrink-0 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2 text-center font-mono-num text-xs text-[var(--ink)]"
                />
                <button
                  type="button"
                  onClick={handleAddOutlineRoot}
                  disabled={!newOutlineTitle.trim()}
                  className="flex h-10 shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isTr ? 'Ekle' : 'Add'}</span>
                </button>
              </div>

              <div className="space-y-2">
                {outlines.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--inset)] py-4 text-center text-[11px] text-[var(--muted)]">
                    {isTr
                      ? 'Henüz yer imi yok. Yukarıdan ekleyin veya Otomatik Üret’e dokunun.'
                      : 'No bookmarks yet. Add one above or tap Auto-TOC.'}
                  </p>
                ) : (
                  renderOutlineItems(outlines)
                )}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void runSaveOutlines()}
                className="morph-accent-btn flex h-11 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-45"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>{isTr ? 'İçindekileri PDF’e Kaydet' : 'Save Bookmarks to PDF'}</span>
              </button>
            </>
          )}

          {tab === 'compress' && (
            <>
              <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                {isTr
                  ? 'PDF içindeki gömülü görselleri yeniden boyutlandırıp JPEG olarak sıkıştırır; metin katmanı ve şeffaf maskeli görseller bozulmadan korunur.'
                  : 'Downscales and JPEG-recompresses embedded opaque images while preserving crisp vector text and transparent alpha masks.'}
              </p>

              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-[var(--ink)]">
                  {isTr ? 'Görsel Kalitesi' : 'Image Quality'}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      {q: 0.55 as const, tr: 'Maks. Küçült (%55)', en: 'Max Shrink (55%)'},
                      {q: 0.72 as const, tr: 'Dengeli (%72)', en: 'Balanced (72%)'},
                      {q: 0.85 as const, tr: 'Yüksek (%85)', en: 'High (85%)'},
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.q}
                      type="button"
                      onClick={() => setCompressQuality(item.q)}
                      className={`min-h-[42px] rounded-xl border px-2 text-[11px] font-bold ${
                        compressQuality === item.q
                          ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                      }`}
                    >
                      {isTr ? item.tr : item.en}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-[var(--ink)]">
                  {isTr ? 'Maksimum Görsel Çözünürlüğü' : 'Max Image Dimension'}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {([1024, 1600, 2048] as const).map((dim) => (
                    <button
                      key={dim}
                      type="button"
                      onClick={() => setCompressMaxDim(dim)}
                      className={`min-h-[42px] rounded-xl border px-2 font-mono-num text-[11px] font-bold ${
                        compressMaxDim === dim
                          ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                      }`}
                    >
                      {dim} px
                    </button>
                  ))}
                </div>
              </div>

              {compressReport && (
                <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-1 text-[11px]">
                  <div className="flex items-center justify-between font-bold text-[var(--ink)]">
                    <span>{isTr ? 'Boyut Sonucu' : 'Size Result'}</span>
                    <span className="font-mono-num">
                      {formatByteSize(compressReport.originalBytes)} → {formatByteSize(compressReport.compressedBytes)}
                    </span>
                  </div>
                  <p className="text-[var(--muted)]">
                    {isTr
                      ? `İşlenen görsel: ${compressReport.imagesProcessed} · Korunan/atlanan: ${compressReport.imagesSkipped}`
                      : `Images recompressed: ${compressReport.imagesProcessed} · Preserved/skipped: ${compressReport.imagesSkipped}`}
                  </p>
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => void runCompressPdf()}
                className="morph-accent-btn flex h-11 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-45"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Minimize2 className="h-4 w-4" />}
                <span>{isTr ? 'PDF Küçült ve Kaydet' : 'Shrink PDF & Save'}</span>
              </button>
            </>
          )}

          {tab === 'sign' && (
            <>
              {/* P4: Cryptographic Signature Verification Card */}
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-[var(--ink)]">
                    {isTr ? 'Mevcut PDF İmzalarını Doğrula' : 'Verify Existing PDF Signatures'}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runVerifySignatures()}
                    className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-3 text-[11px] font-bold text-[var(--accent-text)] disabled:opacity-45"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                    <span>{isTr ? 'İmzaları Doğrula' : 'Verify Signatures'}</span>
                  </button>
                </div>

                {sigChecked && sigVerifications && sigVerifications.length === 0 && (
                  <p className="text-[11px] text-[var(--muted)]">
                    {isTr ? 'Bu PDF dosyasında kriptografik imza alanı bulunmadı.' : 'No cryptographic signature fields found in this PDF.'}
                  </p>
                )}

                {sigVerifications && sigVerifications.length > 0 && (
                  <div className="space-y-2">
                    {sigVerifications.map((sig, idx) => {
                      const valid = sig.digestOk && sig.signatureOk;
                      return (
                        <div
                          key={`${sig.fieldName}-${idx}`}
                          className={`rounded-xl border p-2.5 text-[11px] space-y-1 ${
                            valid
                              ? 'border-emerald-500/40 bg-emerald-500/10'
                              : 'border-rose-500/40 bg-rose-500/10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 truncate font-bold text-[var(--ink)]">
                              {valid ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                              ) : (
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                              )}
                              <span className="truncate">{sig.signerCN}</span>
                            </span>
                            <span className={`shrink-0 font-bold ${valid ? 'text-emerald-500' : 'text-rose-500'}`}>
                              {valid
                                ? isTr
                                  ? 'Bütünlük Tam'
                                  : 'Valid'
                                : isTr
                                  ? 'Bozulmuş / Geçersiz'
                                  : 'Invalid / Tampered'}
                            </span>
                          </div>
                          <p className="truncate text-[10.5px] text-[var(--muted)]">
                            {isTr ? 'Sağlayıcı:' : 'Issuer:'} {sig.issuerCN} · {sig.digestAlgorithm}
                            {sig.expired ? (isTr ? ' · Süresi Dolmuş' : ' · Expired') : ''}
                          </p>
                          <p className="truncate text-[10.5px] font-medium text-[var(--muted)]">
                            {isTr ? 'Sertifika Zinciri:' : 'Certificate Chain:'}{' '}
                            <span className={sig.certChainOk ? 'text-emerald-500' : 'text-amber-500'}>
                              {sig.certChainOk
                                ? isTr
                                  ? 'Güvenilir'
                                  : 'Trusted'
                                : isTr
                                  ? 'Güvenilir değil / self-signed'
                                  : 'Untrusted / self-signed'}
                            </span>
                          </p>
                          {(sig.signedAt || sig.reason) && (
                            <p className="truncate text-[10.5px] text-[var(--muted)]">
                              {[sig.signedAt ? sig.signedAt.slice(0, 19).replace('T', ' ') : '', sig.reason]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                          {sig.error && <p className="text-[10.5px] font-medium text-rose-400">{sig.error}</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                {isTr
                  ? 'PKCS#12 (.p12 / .pfx) sertifikası ile gerçek kriptografik PKCS#7/CMS PDF imzası ekler. Parola ve özel anahtar yalnızca bellekte tutulur, kaydedilmez.'
                  : 'Embeds a cryptographic PKCS#7/CMS detached signature using a .p12/.pfx certificate purely in memory (never stored).'}
              </p>

              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--inset)] py-2.5 text-xs font-semibold text-[var(--ink)]">
                <KeyRound className="h-4 w-4 text-[var(--accent-text)]" />
                <span className="truncate px-2">
                  {p12FileName || (isTr ? '.p12 veya .pfx Sertifika Seç' : 'Choose .p12 or .pfx Certificate')}
                </span>
                <input
                  type="file"
                  accept=".p12,.pfx,application/x-pkcs12"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const u8 = new Uint8Array(await f.arrayBuffer());
                    if (p12BytesRef.current) p12BytesRef.current.fill(0);
                    p12BytesRef.current = u8;
                    setP12Bytes(u8);
                    setP12FileName(f.name);
                    setCertSummary(null);
                    e.target.value = '';
                  }}
                />
              </label>

              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={p12Password}
                  onChange={(e) => setP12Password(e.target.value)}
                  placeholder={isTr ? 'Sertifika parolası' : 'Certificate password'}
                  className="h-9 min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
                />
                <button
                  type="button"
                  disabled={busy || !p12Bytes}
                  onClick={() => void runInspectP12()}
                  className="h-9 shrink-0 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] disabled:opacity-40"
                >
                  {isTr ? 'Doğrula' : 'Verify'}
                </button>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5 space-y-2">
                <p className="text-[10.5px] font-semibold text-[var(--muted)]">
                  {isTr ? 'Sertifikan yok mu? Yerel test (.p12) üret:' : 'No certificate? Generate a local self-signed .p12:'}
                </p>
                <div className="flex items-center gap-2">
                  <input
                    value={selfSignCn}
                    onChange={(e) => setSelfSignCn(e.target.value)}
                    placeholder={isTr ? 'İmzalayan adı (CN)' : 'Signer name (CN)'}
                    className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runGenerateSelfSigned()}
                    className="h-8 shrink-0 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-2.5 text-[11px] font-bold text-[var(--accent-text)]"
                  >
                    {isTr ? 'Test .p12 Üret' : 'Create Test .p12'}
                  </button>
                </div>
              </div>

              {certSummary && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-[11px] space-y-0.5">
                  <p className="truncate font-bold text-emerald-400">
                    {certSummary.commonName} · {certSummary.issuer}
                  </p>
                  <p className="font-mono text-[10px] text-[var(--muted)] truncate">
                    SHA-256: {certSummary.sha256Fingerprint}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={signReason}
                  onChange={(e) => setSignReason(e.target.value)}
                  placeholder={isTr ? 'İmza nedeni' : 'Sign reason'}
                  className="h-9 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs text-[var(--ink)]"
                />
                <input
                  value={signLocation}
                  onChange={(e) => setSignLocation(e.target.value)}
                  placeholder={isTr ? 'Konum (isteğe bağlı)' : 'Location (optional)'}
                  className="h-9 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs text-[var(--ink)]"
                />
              </div>

              <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-[11px] font-semibold text-[var(--ink)]">
                <span>{isTr ? 'PDF/A-2b Arşiv XMP Üstverisi Göm' : 'Embed PDF/A-2b Archival XMP Metadata'}</span>
                <input
                  type="checkbox"
                  checked={embedPdfA2b}
                  onChange={(e) => setEmbedPdfA2b(e.target.checked)}
                />
              </label>

              <button
                type="button"
                disabled={busy || !p12Bytes}
                onClick={() => void runDigitalSign()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                <span>{isTr ? 'PDF’i Kriptografik İmzala ve Kaydet' : 'Cryptographically Sign & Save PDF'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
