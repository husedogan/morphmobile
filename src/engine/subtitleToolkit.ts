// [CV-01] Complete Offline Subtitle Toolkit: SRT <-> VTT <-> ASS <-> SBV + time shift/scale/wrap

export type SubtitleFormat = 'srt' | 'vtt' | 'ass' | 'sbv';

export interface SubtitleCue {
  id: number;
  startMs: number;
  endMs: number;
  text: string;
}

function pad(n: number, len = 2): string {
  return String(Math.max(0, Math.floor(n))).padStart(len, '0');
}

export function formatSrtTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const h = Math.floor(clamped / 3600000);
  const m = Math.floor((clamped % 3600000) / 60000);
  const s = Math.floor((clamped % 60000) / 1000);
  const rem = clamped % 1000;
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(rem, 3)}`;
}

export function formatVttTime(ms: number): string {
  return formatSrtTime(ms).replace(',', '.');
}

export function formatAssTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const h = Math.floor(clamped / 3600000);
  const m = Math.floor((clamped % 3600000) / 60000);
  const s = Math.floor((clamped % 60000) / 1000);
  const cs = Math.floor((clamped % 1000) / 10);
  return `${h}:${pad(m)}:${pad(s)}.${pad(cs)}`;
}

export function formatSbvTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const h = Math.floor(clamped / 3600000);
  const m = Math.floor((clamped % 3600000) / 60000);
  const s = Math.floor((clamped % 60000) / 1000);
  const rem = clamped % 1000;
  return `${h}:${pad(m)}:${pad(s)}.${pad(rem, 3)}`;
}

export function parseTimestampToMs(raw: string): number | null {
  const clean = raw.trim();
  const full = /^(\d+):(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/.exec(clean);
  if (full) {
    const h = Number(full[1]);
    const m = Number(full[2]);
    const s = Number(full[3]);
    const fracRaw = full[4];
    const fracMs =
      fracRaw.length === 1
        ? Number(fracRaw) * 100
        : fracRaw.length === 2
          ? Number(fracRaw) * 10
          : Number(fracRaw);
    return ((h * 60 + m) * 60 + s) * 1000 + fracMs;
  }
  const short = /^(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/.exec(clean);
  if (short) {
    const m = Number(short[1]);
    const s = Number(short[2]);
    const fracRaw = short[3];
    const fracMs =
      fracRaw.length === 1
        ? Number(fracRaw) * 100
        : fracRaw.length === 2
          ? Number(fracRaw) * 10
          : Number(fracRaw);
    return (m * 60 + s) * 1000 + fracMs;
  }
  return null;
}

export function detectSubtitleFormat(raw: string, fileName?: string): SubtitleFormat {
  const ext = (fileName || '').split('.').pop()?.toLowerCase();
  if (ext === 'vtt') return 'vtt';
  if (ext === 'ass' || ext === 'ssa') return 'ass';
  if (ext === 'sbv') return 'sbv';
  if (ext === 'srt') return 'srt';

  const head = raw.trimStart();
  if (head.startsWith('WEBVTT')) return 'vtt';
  if (/\[Script Info\]/i.test(head) || /^Dialogue:/m.test(head)) return 'ass';
  if (/^\d+:\d{2}:\d{2}\.\d{3},\d+:\d{2}:\d{2}\.\d{3}/m.test(head)) return 'sbv';
  return 'srt';
}

export function parseSubtitles(raw: string, format?: SubtitleFormat): SubtitleCue[] {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const fmt = format ?? detectSubtitleFormat(normalized);

  if (fmt === 'ass') {
    const cues: SubtitleCue[] = [];
    const lines = normalized.split('\n');
    let id = 1;
    for (const line of lines) {
      if (!line.startsWith('Dialogue:')) continue;
      const body = line.slice('Dialogue:'.length).trim();
      // Dialogue: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text...
      const parts = body.split(',');
      if (parts.length < 10) continue;
      const startMs = parseTimestampToMs(parts[1]);
      const endMs = parseTimestampToMs(parts[2]);
      if (startMs === null || endMs === null) continue;
      const text = parts
        .slice(9)
        .join(',')
        .replace(/\{[^}]*\}/g, '')
        .replace(/\\N/g, '\n')
        .replace(/\\n/g, '\n')
        .trim();
      if (text) {
        cues.push({id: id++, startMs, endMs: Math.max(startMs, endMs), text});
      }
    }
    return cues;
  }

  if (fmt === 'sbv') {
    const blocks = normalized.split(/\n{2,}/);
    const cues: SubtitleCue[] = [];
    let id = 1;
    for (const block of blocks) {
      const lines = block.split('\n').map((l) => l.trimEnd());
      if (lines.length < 2) continue;
      const timeParts = lines[0].split(',');
      if (timeParts.length !== 2) continue;
      const startMs = parseTimestampToMs(timeParts[0]);
      const endMs = parseTimestampToMs(timeParts[1]);
      if (startMs === null || endMs === null) continue;
      const text = lines.slice(1).join('\n').trim();
      if (text) cues.push({id: id++, startMs, endMs: Math.max(startMs, endMs), text});
    }
    return cues;
  }

  // SRT & VTT share arrow-separated cue blocks
  const cleaned = fmt === 'vtt' ? normalized.replace(/^WEBVTT[^\n]*\n+/i, '') : normalized;
  const blocks = cleaned.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  let id = 1;
  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l, idx) => !(idx === 0 && l.trim().startsWith('NOTE')));
    if (lines.length === 0) continue;
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx < 0) continue;
    const [rawStart, rawEndRest] = lines[arrowIdx].split('-->');
    if (!rawStart || !rawEndRest) continue;
    const rawEnd = rawEndRest.trim().split(/\s+/)[0];
    const startMs = parseTimestampToMs(rawStart);
    const endMs = parseTimestampToMs(rawEnd);
    if (startMs === null || endMs === null) continue;
    const text = lines
      .slice(arrowIdx + 1)
      .join('\n')
      .replace(/<\/?[^>]+>/g, '')
      .trim();
    if (text) {
      cues.push({id: id++, startMs, endMs: Math.max(startMs, endMs), text});
    }
  }
  return cues;
}

export function serializeSubtitles(
  cues: SubtitleCue[],
  format: SubtitleFormat,
  options?: {styleName?: string; fontName?: string; fontSize?: number}
): string {
  if (format === 'vtt') {
    const body = cues
      .map((c) => `${formatVttTime(c.startMs)} --> ${formatVttTime(c.endMs)}\n${c.text}`)
      .join('\n\n');
    return `WEBVTT\n\n${body}\n`;
  }

  if (format === 'sbv') {
    return (
      cues
        .map((c) => `${formatSbvTime(c.startMs)},${formatSbvTime(c.endMs)}\n${c.text}`)
        .join('\n\n') + '\n'
    );
  }

  if (format === 'ass') {
    const fontName = options?.fontName || 'Arial';
    const fontSize = options?.fontSize || 42;
    const styleName = options?.styleName || 'Default';
    const header = [
      '[Script Info]',
      'ScriptType: v4.00+',
      'PlayResX: 1920',
      'PlayResY: 1080',
      '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      `Style: ${styleName},${fontName},${fontSize},&H00FFFFFF,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,2,1,2,30,30,45,1`,
      '',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ];
    const events = cues.map((c) => {
      const escaped = c.text.replace(/\r?\n/g, '\\N');
      return `Dialogue: 0,${formatAssTime(c.startMs)},${formatAssTime(c.endMs)},${styleName},,0,0,0,,${escaped}`;
    });
    return [...header, ...events].join('\n') + '\n';
  }

  // SRT default
  return (
    cues
      .map((c, idx) => `${idx + 1}\n${formatSrtTime(c.startMs)} --> ${formatSrtTime(c.endMs)}\n${c.text}`)
      .join('\n\n') + '\n'
  );
}

export function shiftCues(cues: SubtitleCue[], deltaMs: number): SubtitleCue[] {
  return cues.map((c) => {
    const nextStart = Math.max(0, Math.round(c.startMs + deltaMs));
    const duration = Math.max(100, c.endMs - c.startMs);
    const nextEnd = Math.max(nextStart + 100, Math.round(c.endMs + deltaMs));
    return {
      ...c,
      startMs: nextStart,
      endMs: nextStart === 0 && c.startMs + deltaMs < 0 ? Math.max(100, nextEnd) : Math.max(nextStart + Math.min(duration, 100), nextEnd),
    };
  });
}

export function scaleCues(cues: SubtitleCue[], speedFactor: number): SubtitleCue[] {
  const safeFactor = Number.isFinite(speedFactor) && speedFactor > 0.1 ? speedFactor : 1;
  return cues.map((c) => {
    const startMs = Math.max(0, Math.round(c.startMs * safeFactor));
    const endMs = Math.max(startMs + 100, Math.round(c.endMs * safeFactor));
    return {...c, startMs, endMs};
  });
}

export function wrapCueLines(text: string, maxCharsPerLine = 42): string {
  const cap = Math.max(12, maxCharsPerLine);
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return '';
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= cap) {
      cur += ' ' + w;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.join('\n');
}

export function splitCuesByMaxChars(cues: SubtitleCue[], maxCharsPerLine = 42): SubtitleCue[] {
  return cues.map((c) => ({...c, text: wrapCueLines(c.text, maxCharsPerLine)}));
}

export function convertSubtitles(
  raw: string,
  targetFormat: SubtitleFormat,
  options?: {sourceFormat?: SubtitleFormat; shiftMs?: number; speedFactor?: number; maxCharsPerLine?: number}
): {output: string; cueCount: number; detectedSource: SubtitleFormat} {
  const detectedSource = options?.sourceFormat ?? detectSubtitleFormat(raw);
  let cues = parseSubtitles(raw, detectedSource);
  if (options?.shiftMs) cues = shiftCues(cues, options.shiftMs);
  if (options?.speedFactor && options.speedFactor !== 1) cues = scaleCues(cues, options.speedFactor);
  if (options?.maxCharsPerLine) cues = splitCuesByMaxChars(cues, options.maxCharsPerLine);
  return {
    output: serializeSubtitles(cues, targetFormat),
    cueCount: cues.length,
    detectedSource,
  };
}

export interface SubtitleTimingAudit {
  overlapCount: number;
  maxCps: number;
  highCpsCount: number;
  highCpsCueIds: number[];
  repairedCues: SubtitleCue[];
}

export function auditSubtitleTiming(cues: SubtitleCue[], maxCpsThreshold = 20): SubtitleTimingAudit {
  if (cues.length === 0) {
    return {overlapCount: 0, maxCps: 0, highCpsCount: 0, highCpsCueIds: [], repairedCues: []};
  }

  const sorted = cues
    .map((c, idx) => ({
      id: c.id || idx + 1,
      startMs: Math.max(0, Math.round(c.startMs)),
      endMs: Math.max(Math.round(c.startMs) + 100, Math.round(c.endMs)),
      text: c.text,
    }))
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  const repairedCues: SubtitleCue[] = [];
  let overlapCount = 0;

  for (let i = 0; i < sorted.length; i++) {
    const cur = {...sorted[i]};
    if (repairedCues.length > 0) {
      const prev = repairedCues[repairedCues.length - 1];
      if (cur.startMs < prev.endMs) {
        overlapCount += 1;
        const minGap = 10;
        const trimmedPrevEnd = cur.startMs - minGap;
        if (trimmedPrevEnd >= prev.startMs + 100) {
          prev.endMs = trimmedPrevEnd;
        } else {
          cur.startMs = prev.endMs + minGap;
          cur.endMs = Math.max(cur.startMs + 100, cur.endMs);
        }
      }
    }
    cur.id = i + 1;
    repairedCues.push(cur);
  }

  let maxCps = 0;
  const highCpsCueIds: number[] = [];
  for (const c of repairedCues) {
    const charCount = c.text.replace(/\r?\n/g, '').trim().length;
    const durationSec = Math.max(0.25, (c.endMs - c.startMs) / 1000);
    const cps = charCount / durationSec;
    if (cps > maxCps) maxCps = cps;
    if (cps > maxCpsThreshold) {
      highCpsCueIds.push(c.id);
    }
  }

  return {
    overlapCount,
    maxCps: Math.round(maxCps * 10) / 10,
    highCpsCount: highCpsCueIds.length,
    highCpsCueIds,
    repairedCues,
  };
}

export function mergeDualSubtitles(
  primaryText: string,
  secondaryText: string,
  format: 'srt' | 'ass' = 'srt'
): {output: string; cueCount: number; matchedCount: number; audit: SubtitleTimingAudit} {
  const primaryRaw = parseSubtitles(primaryText);
  const secondaryCues = parseSubtitles(secondaryText).sort((a, b) => a.startMs - b.startMs);
  const audit = auditSubtitleTiming(primaryRaw);
  const primaryCues = audit.repairedCues;

  let matchedCount = 0;
  const paired = primaryCues.map((p) => {
    const pMid = (p.startMs + p.endMs) / 2;
    let bestOverlap = 0;
    const overlapping: SubtitleCue[] = [];
    for (const s of secondaryCues) {
      const ov = Math.min(p.endMs, s.endMs) - Math.max(p.startMs, s.startMs);
      if (ov > 0) {
        overlapping.push(s);
        if (ov > bestOverlap) bestOverlap = ov;
      }
    }

    let secondaryLine = '';
    if (overlapping.length > 0) {
      secondaryLine = overlapping.map((s) => s.text.replace(/\r?\n/g, ' ').trim()).filter(Boolean).join(' ');
    } else if (secondaryCues.length > 0) {
      // Fallback: nearest cue within 2.5s window
      let nearest: SubtitleCue | null = null;
      let nearestDist = 2500;
      for (const s of secondaryCues) {
        const sMid = (s.startMs + s.endMs) / 2;
        const dist = Math.abs(sMid - pMid);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearest = s;
        }
      }
      if (nearest) {
        secondaryLine = nearest.text.replace(/\r?\n/g, ' ').trim();
      }
    }

    if (secondaryLine) matchedCount += 1;
    return {
      cue: p,
      primary: p.text.trim(),
      secondary: secondaryLine,
    };
  });

  if (format === 'ass') {
    const header = [
      '[Script Info]',
      'ScriptType: v4.00+',
      'PlayResX: 1920',
      'PlayResY: 1080',
      '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      'Style: Primary,Arial,44,&H00FFFFFF,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,2.2,1,2,40,40,48,1',
      'Style: Secondary,Arial,36,&H008CE6FF,&H000000FF,&H00000000,&H64000000,0,1,0,0,100,100,0,0,1,2,1,8,40,40,36,1',
      '',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ];
    const events: string[] = [];
    for (const item of paired) {
      const start = formatAssTime(item.cue.startMs);
      const end = formatAssTime(item.cue.endMs);
      events.push(`Dialogue: 0,${start},${end},Primary,,0,0,0,,${item.primary.replace(/\r?\n/g, '\\N')}`);
      if (item.secondary) {
        events.push(`Dialogue: 1,${start},${end},Secondary,,0,0,0,,${item.secondary.replace(/\r?\n/g, '\\N')}`);
      }
    }
    return {
      output: [...header, ...events].join('\n') + '\n',
      cueCount: primaryCues.length,
      matchedCount,
      audit,
    };
  }

  const srtCues: SubtitleCue[] = paired.map((item, idx) => ({
    ...item.cue,
    id: idx + 1,
    text: item.secondary ? `${item.primary}\n${item.secondary}` : item.primary,
  }));

  return {
    output: serializeSubtitles(srtCues, 'srt'),
    cueCount: primaryCues.length,
    matchedCount,
    audit,
  };
}
