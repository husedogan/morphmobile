import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Download, FileSpreadsheet, Plus, Save, X} from 'lucide-react';
import {Lang} from '../data/i18n';
import {PickedFile} from '../data/models';
import {extractStructuredRows} from '../engine/officeOps';
import {useModalFocusTrap} from '../utils/focusTrap';
import {
  SpreadsheetSheet,
  colIndexToLetter,
  createEmptySheet,
  evaluateSheetCell,
  exportSheetToXlsxBytes,
  importSheetFromXlsxBytes,
  sheetFromCsv,
  sheetFromRows,
  sheetToCsv,
  toCellRef,
} from '../engine/spreadsheetEngine';

export interface SpreadsheetEditorModalProps {
  open: boolean;
  file?: File | Blob | null;
  fileName?: string;
  lang: Lang;
  onClose: () => void;
  onSaveExport?: (blob: Blob, name: string) => void;
}

export const SpreadsheetEditorModal: React.FC<SpreadsheetEditorModalProps> = ({
  open,
  file,
  fileName = 'tablo.xlsx',
  lang,
  onClose,
  onSaveExport,
}) => {
  const isTr = lang === 'tr';
  const [sheet, setSheet] = useState<SpreadsheetSheet>(() => createEmptySheet(16, 8));
  const [selectedRef, setSelectedRef] = useState('A1');
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    setLoadError('');
    if (!file) {
      setSheet(createEmptySheet(16, 8));
      setSelectedRef('A1');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const lower = fileName.toLowerCase();
        if (lower.endsWith('.xlsx')) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const loaded = await importSheetFromXlsxBytes(bytes);
          if (!cancelled) setSheet(loaded);
        } else if (lower.endsWith('.ods') || lower.endsWith('.xls')) {
          const ext = lower.endsWith('.ods') ? 'ods' : 'xls';
          const mime = file.type || 'application/octet-stream';
          const tempPicked: PickedFile = {
            id: 'sheet_editor_import',
            file: file instanceof File ? file : new File([file], fileName, {type: mime}),
            name: fileName,
            baseName: fileName.replace(/\.[^.]+$/, ''),
            ext,
            size: file.size,
            mime,
            kind: 'document',
          };
          const rows = await extractStructuredRows(tempPicked);
          if (!cancelled) setSheet(sheetFromRows(rows));
        } else {
          const text = await file.text();
          if (!cancelled) setSheet(sheetFromCsv(text));
        }
      } catch (err) {
        if (!cancelled) {
          setSheet(createEmptySheet(16, 8));
          setLoadError(
            err instanceof Error && err.message
              ? err.message
              : isTr
                ? 'Tablo dosyası bozuk veya desteklenmiyor. Boş tablo açıldı.'
                : 'Spreadsheet file is corrupt or unsupported. Opened an empty sheet.'
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, file, fileName, isTr]);

  const rawFormula = sheet.cells[selectedRef] ?? '';
  const evaluatedSelected = useMemo(
    () => evaluateSheetCell(sheet, selectedRef),
    [sheet, selectedRef]
  );

  if (!open) return null;

  const updateCell = (ref: string, value: string) => {
    setSheet((prev) => {
      const nextCells = {...prev.cells};
      if (value === '') delete nextCells[ref];
      else nextCells[ref] = value;
      return {...prev, cells: nextCells};
    });
  };

  const baseName = fileName.replace(/\.(xlsx|xls|ods|csv|tsv)$/i, '') || 'tablo';

  const handleExport = async (kind: 'xlsx' | 'csv') => {
    setSaving(true);
    try {
      if (kind === 'csv') {
        const csv = sheetToCsv(sheet, true);
        const blob = new Blob([csv], {type: 'text/csv;charset=utf-8'});
        onSaveExport?.(blob, `${baseName}_edited.csv`);
      } else {
        const bytes = await exportSheetToXlsxBytes(sheet);
        const blob = new Blob([new Uint8Array(bytes)], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        onSaveExport?.(blob, `${baseName}_edited.xlsx`);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Tablo Düzenleyici' : 'Spreadsheet Editor'}
      className="fixed inset-0 z-[88] flex items-center justify-center bg-black/80 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[100dvh] w-full max-w-4xl flex-col overflow-hidden bg-[var(--surface)] shadow-2xl sm:h-[90dvh] sm:rounded-3xl sm:border sm:border-[var(--line)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3.5 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            <span className="truncate text-sm font-bold text-[var(--ink)]">{fileName}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleExport('csv')}
              className="flex h-8 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-[11px] font-bold text-[var(--ink)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleExport('xlsx')}
              className="morph-accent-btn flex h-8 items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold"
            >
              <Save className="h-3.5 w-3.5" />
              <span>XLSX</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isTr ? 'Kapat' : 'Close'}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Load Error Banner */}
        {loadError && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3.5 py-2 text-xs font-semibold text-[var(--danger)]">
            <span className="min-w-0 flex-1">{loadError}</span>
            <button
              type="button"
              onClick={() => setLoadError('')}
              aria-label={isTr ? 'Hata mesajını kapat' : 'Dismiss error'}
              className="shrink-0 rounded-lg px-1.5 py-0.5 text-[11px] font-bold hover:bg-[var(--danger)]/15"
            >
              ×
            </button>
          </div>
        )}

        {/* Formula Bar */}
        <div className="flex items-center gap-2 border-b border-[var(--line)] bg-[var(--inset)] px-3 py-2">
          <span className="font-mono-num flex h-8 min-w-[46px] items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs font-bold text-[var(--accent-text)]">
            {selectedRef}
          </span>
          <input
            value={rawFormula}
            onChange={(e) => updateCell(selectedRef, e.target.value)}
            placeholder={isTr ? 'Değer veya formül (=SUM(A1:A5), =IF(...))' : 'Value or formula (=SUM(A1:A5), =IF(...))'}
            className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 font-mono text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
          {rawFormula.startsWith('=') && (
            <span className="font-mono-num shrink-0 rounded-lg bg-[var(--accent)]/12 px-2 py-1 text-[11px] font-bold text-[var(--accent-text)]">
              = {evaluatedSelected}
            </span>
          )}
        </div>

        {/* Grid */}
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-[var(--inset)]">
              <tr>
                <th className="w-10 border border-[var(--line)] px-2 py-1.5 text-[10px] font-bold text-[var(--muted)]">#</th>
                {Array.from({length: sheet.cols}, (_, c) => (
                  <th
                    key={c}
                    className="min-w-[92px] border border-[var(--line)] px-2 py-1.5 text-[10px] font-bold text-[var(--muted)]"
                  >
                    {colIndexToLetter(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({length: sheet.rows}, (_, r) => (
                <tr key={r}>
                  <td className="border border-[var(--line)] bg-[var(--inset)] px-2 py-1 text-center font-mono text-[10px] font-bold text-[var(--muted)]">
                    {r + 1}
                  </td>
                  {Array.from({length: sheet.cols}, (_, c) => {
                    const ref = toCellRef(r, c);
                    const active = selectedRef === ref;
                    const display = active ? sheet.cells[ref] ?? '' : evaluateSheetCell(sheet, ref);
                    return (
                      <td
                        key={ref}
                        onClick={() => setSelectedRef(ref)}
                        className={`border border-[var(--line)] p-0 ${
                          active ? 'ring-2 ring-inset ring-[var(--accent)] bg-[var(--accent)]/8' : ''
                        }`}
                      >
                        <input
                          value={display}
                          onFocus={() => setSelectedRef(ref)}
                          onChange={(e) => updateCell(ref, e.target.value)}
                          className="h-8 w-full bg-transparent px-2 text-xs text-[var(--ink)] outline-none"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer quick row/col add */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-[11px]">
          <span className="text-[var(--muted)]">
            {isTr ? 'Formüller: SUM, AVG, MIN, MAX, COUNT, IF, ROUND, CONCAT' : 'Formulas: SUM, AVG, MIN, MAX, COUNT, IF, ROUND, CONCAT'}
          </span>
          <button
            type="button"
            onClick={() => setSheet((prev) => ({...prev, rows: prev.rows + 5}))}
            className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 font-bold text-[var(--ink)]"
          >
            <Plus className="h-3 w-3" />
            <span>{isTr ? '+5 Satır' : '+5 Rows'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
