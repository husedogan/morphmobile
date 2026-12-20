/**
 * Pure offline JPEG EXIF & GPS metadata reader (IFD0, ExifIFD, GPS IFD).
 * Parses APP1 Exif headers in both Little-Endian (II) and Big-Endian (MM) byte orders.
 */

export interface ExifSummary {
  hasExif: boolean;
  camera?: string;
  lens?: string;
  software?: string;
  dateTaken?: string;
  exposure?: string;
  aperture?: string;
  iso?: string;
  focalLength?: string;
  orientation?: string;
  gps?: {
    latitude: number;
    longitude: number;
    altitudeM?: number;
    formatted: string;
    mapsUrl: string;
  };
  tagCount: number;
}

const ORIENTATION_LABELS: Record<number, string> = {
  1: 'Normal (0°)',
  2: 'Yatay Aynalı',
  3: '180°',
  4: 'Dikey Aynalı',
  5: '90° + Aynalı',
  6: '90° Saat Yönü',
  7: '270° + Aynalı',
  8: '270° Saat Yönü',
};

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  const end = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < end; i++) {
    const code = view.getUint8(i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) out += String.fromCharCode(code);
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, le: boolean, signed = false): number | null {
  if (offset < 0 || offset + 8 > view.byteLength) return null;
  const num = signed ? view.getInt32(offset, le) : view.getUint32(offset, le);
  const den = signed ? view.getInt32(offset + 4, le) : view.getUint32(offset + 4, le);
  if (!den) return null;
  return num / den;
}

interface RawIfdEntry {
  tag: number;
  type: number;
  count: number;
  valueOffset: number;
  inlineOffset: number;
}

function readIfd(view: DataView, tiffStart: number, ifdRelOffset: number, le: boolean): Map<number, RawIfdEntry> {
  const map = new Map<number, RawIfdEntry>();
  const dirOffset = tiffStart + ifdRelOffset;
  if (dirOffset < tiffStart || dirOffset + 2 > view.byteLength) return map;
  const entryCount = view.getUint16(dirOffset, le);
  const safeCount = Math.min(entryCount, 256);
  for (let i = 0; i < safeCount; i++) {
    const pos = dirOffset + 2 + i * 12;
    if (pos + 12 > view.byteLength) break;
    const tag = view.getUint16(pos, le);
    const type = view.getUint16(pos + 2, le);
    const count = view.getUint32(pos + 4, le);
    const valueOffset = view.getUint32(pos + 8, le);
    map.set(tag, {tag, type, count, valueOffset, inlineOffset: pos + 8});
  }
  return map;
}

function typeByteSize(type: number): number {
  switch (type) {
    case 1:
    case 2:
    case 6:
    case 7:
      return 1;
    case 3:
    case 8:
      return 2;
    case 4:
    case 9:
    case 11:
      return 4;
    case 5:
    case 10:
    case 12:
      return 8;
    default:
      return 1;
  }
}

function entryDataOffset(entry: RawIfdEntry, tiffStart: number): number {
  const totalBytes = entry.count * typeByteSize(entry.type);
  if (totalBytes <= 4) return entry.inlineOffset;
  return tiffStart + entry.valueOffset;
}

function getStringTag(view: DataView, tiffStart: number, entry?: RawIfdEntry): string | undefined {
  if (!entry || entry.count === 0) return undefined;
  const off = entryDataOffset(entry, tiffStart);
  const str = readAscii(view, off, Math.min(entry.count, 256));
  return str || undefined;
}

function getUintTag(view: DataView, tiffStart: number, le: boolean, entry?: RawIfdEntry): number | undefined {
  if (!entry) return undefined;
  const off = entryDataOffset(entry, tiffStart);
  if (entry.type === 1 && off + 1 <= view.byteLength) return view.getUint8(off);
  if (entry.type === 3 && off + 2 <= view.byteLength) return view.getUint16(off, le);
  if (entry.type === 4 && off + 4 <= view.byteLength) return view.getUint32(off, le);
  return undefined;
}

function getRationalTag(view: DataView, tiffStart: number, le: boolean, entry?: RawIfdEntry): number | undefined {
  if (!entry) return undefined;
  const off = entryDataOffset(entry, tiffStart);
  const val = readRational(view, off, le, entry.type === 10);
  return val !== null && Number.isFinite(val) ? val : undefined;
}

function readGpsDms(view: DataView, tiffStart: number, le: boolean, entry?: RawIfdEntry): number | null {
  if (!entry || entry.count < 3) return null;
  const off = entryDataOffset(entry, tiffStart);
  const deg = readRational(view, off, le, false);
  const min = readRational(view, off + 8, le, false);
  const sec = readRational(view, off + 16, le, false);
  if (deg === null || min === null || sec === null) return null;
  return deg + min / 60 + sec / 3600;
}

function formatExposure(sec: number): string {
  if (sec <= 0) return '';
  if (sec >= 1) return `${sec.toFixed(sec % 1 === 0 ? 0 : 1)} s`;
  const inv = Math.round(1 / sec);
  return inv > 0 ? `1/${inv} s` : `${sec.toFixed(4)} s`;
}

export async function readImageExif(blob: Blob): Promise<ExifSummary> {
  const empty: ExifSummary = {hasExif: false, tagCount: 0};
  try {
    const slice = blob.slice(0, Math.min(blob.size, 256 * 1024));
    const buf = await slice.arrayBuffer();
    const view = new DataView(buf);
    if (view.byteLength < 12) return empty;
    // JPEG SOI 0xFFD8
    if (view.getUint16(0, false) !== 0xffd8) return empty;

    let offset = 2;
    while (offset + 4 < view.byteLength) {
      if (view.getUint8(offset) !== 0xff) {
        offset++;
        continue;
      }
      const marker = view.getUint8(offset + 1);
      if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const segLen = view.getUint16(offset + 2, false);
      if (segLen < 2 || offset + 2 + segLen > view.byteLength) break;

      if (marker === 0xe1 && segLen > 14) {
        // Check "Exif\0\0"
        const sig = readAscii(view, offset + 4, 4);
        if (sig === 'Exif' && view.getUint16(offset + 8, false) === 0x0000) {
          const tiffStart = offset + 10;
          const byteOrder = view.getUint16(tiffStart, false);
          const le = byteOrder === 0x4949;
          if (!le && byteOrder !== 0x4d4d) return empty;
          if (view.getUint16(tiffStart + 2, le) !== 42) return empty;
          const firstIfdOffset = view.getUint32(tiffStart + 4, le);

          const ifd0 = readIfd(view, tiffStart, firstIfdOffset, le);
          let tagCount = ifd0.size;

          const make = getStringTag(view, tiffStart, ifd0.get(0x010f));
          const model = getStringTag(view, tiffStart, ifd0.get(0x0110));
          const software = getStringTag(view, tiffStart, ifd0.get(0x0131));
          const dt0 = getStringTag(view, tiffStart, ifd0.get(0x0132));
          const orientNum = getUintTag(view, tiffStart, le, ifd0.get(0x0112));

          let camera: string | undefined;
          if (make && model) {
            camera = model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`;
          } else {
            camera = model || make;
          }

          let dateTaken = dt0;
          let exposure: string | undefined;
          let aperture: string | undefined;
          let iso: string | undefined;
          let focalLength: string | undefined;
          let lens: string | undefined;

          const exifPtr = getUintTag(view, tiffStart, le, ifd0.get(0x8769));
          if (exifPtr && exifPtr > 0) {
            const exifIfd = readIfd(view, tiffStart, exifPtr, le);
            tagCount += exifIfd.size;
            const dtOrig = getStringTag(view, tiffStart, exifIfd.get(0x9003));
            if (dtOrig) dateTaken = dtOrig;
            const expVal = getRationalTag(view, tiffStart, le, exifIfd.get(0x829a));
            if (expVal !== undefined) exposure = formatExposure(expVal);
            const fVal = getRationalTag(view, tiffStart, le, exifIfd.get(0x829d));
            if (fVal !== undefined && fVal > 0) aperture = `f/${fVal.toFixed(fVal % 1 === 0 ? 0 : 1)}`;
            const isoVal = getUintTag(view, tiffStart, le, exifIfd.get(0x8827));
            if (isoVal !== undefined && isoVal > 0) iso = `ISO ${isoVal}`;
            const focalVal = getRationalTag(view, tiffStart, le, exifIfd.get(0x920a));
            if (focalVal !== undefined && focalVal > 0) focalLength = `${Math.round(focalVal)} mm`;
            lens = getStringTag(view, tiffStart, exifIfd.get(0xa434));
          }

          let gps: ExifSummary['gps'];
          const gpsPtr = getUintTag(view, tiffStart, le, ifd0.get(0x8825));
          if (gpsPtr && gpsPtr > 0) {
            const gpsIfd = readIfd(view, tiffStart, gpsPtr, le);
            tagCount += gpsIfd.size;
            const latRef = getStringTag(view, tiffStart, gpsIfd.get(0x0001)) || 'N';
            const lonRef = getStringTag(view, tiffStart, gpsIfd.get(0x0003)) || 'E';
            const latRaw = readGpsDms(view, tiffStart, le, gpsIfd.get(0x0002));
            const lonRaw = readGpsDms(view, tiffStart, le, gpsIfd.get(0x0004));
            if (latRaw !== null && lonRaw !== null) {
              const latitude = (latRef.toUpperCase() === 'S' ? -1 : 1) * latRaw;
              const longitude = (lonRef.toUpperCase() === 'W' ? -1 : 1) * lonRaw;
              const altVal = getRationalTag(view, tiffStart, le, gpsIfd.get(0x0006));
              const altRef = getUintTag(view, tiffStart, le, gpsIfd.get(0x0005));
              const altitudeM = altVal !== undefined ? (altRef === 1 ? -altVal : altVal) : undefined;
              gps = {
                latitude,
                longitude,
                altitudeM: altitudeM !== undefined ? Math.round(altitudeM) : undefined,
                formatted: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
                mapsUrl: `https://maps.google.com/?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`,
              };
            }
          }

          return {
            hasExif: tagCount > 0,
            camera,
            lens,
            software,
            dateTaken,
            exposure,
            aperture,
            iso,
            focalLength,
            orientation: orientNum ? ORIENTATION_LABELS[orientNum] ?? `#${orientNum}` : undefined,
            gps,
            tagCount,
          };
        }
      }

      offset += 2 + segLen;
    }
  } catch {
    return empty;
  }
  return empty;
}
