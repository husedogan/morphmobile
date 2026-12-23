/**
 * src/engine/pdfCompress.ts
 * P8: Real PDF Shrink / Compress engine — inspects embedded `/Resources /XObject` `/Subtype /Image`
 * streams, skips alpha-masked (`SMask` / `Mask`) images so transparency never turns black,
 * downscales & recompresses oversized opaque images to JPEG (`/DCTDecode`), and replaces the
 * stream at the original `PDFRef` without breaking cross-references or touching text layers.
 */
import {
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
} from 'pdf-lib';

export interface PdfCompressOptions {
  /** Maximum width or height in pixels for embedded images (default 1600). */
  maxDim?: number;
  /** JPEG quality 0.3..0.95 (default 0.72). */
  quality?: number;
  /** Minimum source image stream bytes before recompressing (default 12 KB). */
  minStreamBytes?: number;
  /**
   * Optional custom image encoder (useful in Node.js test environments where DOM/OffscreenCanvas
   * is unavailable). Receives raw encoded JPEG bytes or decoded RGB/Gray pixels + metadata.
   */
  encodeToJpeg?: (input: {
    kind: 'jpeg' | 'rgb' | 'gray';
    bytes: Uint8Array;
    width: number;
    height: number;
    targetWidth: number;
    targetHeight: number;
    quality: number;
  }) => Promise<Uint8Array | null>;
}

export interface PdfCompressReport {
  bytes: Uint8Array;
  originalBytes: number;
  compressedBytes: number;
  imagesProcessed: number;
  imagesSkipped: number;
}

function getNumber(dict: PDFDict, key: string): number {
  const obj = dict.lookup(PDFName.of(key));
  return obj instanceof PDFNumber ? obj.asNumber() : 0;
}

function getFilterNames(dict: PDFDict): string[] {
  const f = dict.lookup(PDFName.of('Filter'));
  if (!f) return [];
  if (f instanceof PDFName) return [f.decodeText()];
  if (typeof (f as unknown as {size?: () => number; lookup?: (i: number) => unknown}).size === 'function') {
    const arr = f as unknown as {size: () => number; lookup: (i: number) => unknown};
    const out: string[] = [];
    for (let i = 0; i < arr.size(); i++) {
      const item = arr.lookup(i);
      if (item instanceof PDFName) out.push(item.decodeText());
    }
    return out;
  }
  return [];
}

function getColorSpaceName(dict: PDFDict): string {
  const cs = dict.lookup(PDFName.of('ColorSpace'));
  if (cs instanceof PDFName) return cs.decodeText();
  return '';
}

async function defaultBrowserEncodeToJpeg(input: {
  kind: 'jpeg' | 'rgb' | 'gray';
  bytes: Uint8Array;
  width: number;
  height: number;
  targetWidth: number;
  targetHeight: number;
  quality: number;
}): Promise<Uint8Array | null> {
  const {kind, bytes, width, height, targetWidth, targetHeight, quality} = input;
  const hasOffscreen = typeof OffscreenCanvas !== 'undefined';
  const hasDom = typeof document !== 'undefined';
  if (!hasOffscreen && !hasDom) return null;

  const makeCanvas = (w: number, h: number) => {
    if (hasOffscreen) return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };

  const canvasToJpeg = async (
    canvas: OffscreenCanvas | HTMLCanvasElement,
    q: number
  ): Promise<Uint8Array | null> => {
    if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
      const blob = await canvas.convertToBlob({type: 'image/jpeg', quality: q});
      return new Uint8Array(await blob.arrayBuffer());
    }
    const htmlCanvas = canvas as HTMLCanvasElement;
    const blob = await new Promise<Blob | null>((resolve) =>
      htmlCanvas.toBlob((b) => resolve(b), 'image/jpeg', q)
    );
    if (!blob) return null;
    return new Uint8Array(await blob.arrayBuffer());
  };

  try {
    if (kind === 'jpeg') {
      if (typeof createImageBitmap !== 'function') return null;
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const bmp = await createImageBitmap(new Blob([copy], {type: 'image/jpeg'}));
      try {
        const dst = makeCanvas(targetWidth, targetHeight);
        const ctx = dst.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
        if (!ctx) return null;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(bmp, 0, 0, targetWidth, targetHeight);
        return await canvasToJpeg(dst, quality);
      } finally {
        bmp.close();
      }
    }

    // Raw decoded RGB or Grayscale pixel buffer
    const rgba = new Uint8ClampedArray(width * height * 4);
    if (kind === 'rgb') {
      if (bytes.length < width * height * 3) return null;
      for (let i = 0, p = 0; i < width * height; i++, p += 3) {
        const o = i * 4;
        rgba[o] = bytes[p];
        rgba[o + 1] = bytes[p + 1];
        rgba[o + 2] = bytes[p + 2];
        rgba[o + 3] = 255;
      }
    } else {
      if (bytes.length < width * height) return null;
      for (let i = 0; i < width * height; i++) {
        const v = bytes[i];
        const o = i * 4;
        rgba[o] = v;
        rgba[o + 1] = v;
        rgba[o + 2] = v;
        rgba[o + 3] = 255;
      }
    }

    const srcCanvas = makeCanvas(width, height);
    const srcCtx = srcCanvas.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!srcCtx) return null;
    srcCtx.putImageData(new ImageData(rgba, width, height), 0, 0);

    if (targetWidth === width && targetHeight === height) {
      return await canvasToJpeg(srcCanvas, quality);
    }

    const dstCanvas = makeCanvas(targetWidth, targetHeight);
    const dstCtx = dstCanvas.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!dstCtx) return null;
    dstCtx.drawImage(srcCanvas as CanvasImageSource, 0, 0, targetWidth, targetHeight);
    return await canvasToJpeg(dstCanvas, quality);
  } catch {
    return null;
  }
}

/**
 * Recompresses & downscales embedded opaque XObject images inside a PDF while keeping text layers
 * and `SMask` transparent images intact. Returns original bytes if recompression yields no savings.
 */
export async function compressPdfBytes(
  pdfBytes: Uint8Array | ArrayBuffer,
  options?: PdfCompressOptions
): Promise<PdfCompressReport> {
  const inputBytes = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  const maxDim = Math.max(64, Math.min(4096, Math.round(options?.maxDim ?? 1600)));
  const quality = Math.max(0.3, Math.min(0.95, options?.quality ?? 0.72));
  const minStreamBytes = Math.max(0, options?.minStreamBytes ?? 12 * 1024);
  const encoder = options?.encodeToJpeg ?? defaultBrowserEncodeToJpeg;

  const doc = await PDFDocument.load(inputBytes, {ignoreEncryption: true});
  const visitedRefs = new Set<string>();
  let imagesProcessed = 0;
  let imagesSkipped = 0;

  for (const page of doc.getPages()) {
    const resources = page.node.Resources();
    if (!resources) continue;
    const xObjectDict = resources.lookupMaybe(PDFName.of('XObject'), PDFDict);
    if (!xObjectDict) continue;

    for (const [, rawVal] of xObjectDict.entries()) {
      if (!(rawVal instanceof PDFRef)) continue;
      const refKey = rawVal.toString();
      if (visitedRefs.has(refKey)) continue;
      visitedRefs.add(refKey);

      const obj = doc.context.lookup(rawVal);
      if (!(obj instanceof PDFStream)) continue;
      const dict = obj.dict;
      if (dict.lookup(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;

      // Never overwrite transparent images (SMask / Mask) or 1-bit stencil image masks
      if (
        dict.has(PDFName.of('SMask')) ||
        dict.has(PDFName.of('Mask')) ||
        dict.lookup(PDFName.of('ImageMask'))
      ) {
        imagesSkipped++;
        continue;
      }

      const width = getNumber(dict, 'Width');
      const height = getNumber(dict, 'Height');
      const bpc = getNumber(dict, 'BitsPerComponent') || 8;
      if (width < 16 || height < 16 || bpc !== 8) {
        imagesSkipped++;
        continue;
      }

      const rawContents = obj.getContents();
      const filters = getFilterNames(dict);
      const isDct = filters.length === 1 && filters[0] === 'DCTDecode';
      const isFlateOrRaw =
        filters.length === 0 || (filters.length === 1 && filters[0] === 'FlateDecode');

      const scale = Math.min(1, maxDim / Math.max(width, height));
      const targetWidth = Math.max(1, Math.round(width * scale));
      const targetHeight = Math.max(1, Math.round(height * scale));
      const needsDownscale = targetWidth < width || targetHeight < height;

      if (rawContents.byteLength < minStreamBytes && !needsDownscale) {
        imagesSkipped++;
        continue;
      }

      let jpegBytes: Uint8Array | null = null;
      if (isDct) {
        jpegBytes = await encoder({
          kind: 'jpeg',
          bytes: rawContents,
          width,
          height,
          targetWidth,
          targetHeight,
          quality,
        });
      } else if (isFlateOrRaw) {
        const csName = getColorSpaceName(dict);
        const kind =
          csName === 'DeviceRGB' ? 'rgb' : csName === 'DeviceGray' ? 'gray' : null;
        if (!kind) {
          imagesSkipped++;
          continue;
        }
        try {
          const decoded =
            filters.length === 0
              ? rawContents
              : decodePDFRawStream(
                  obj instanceof PDFRawStream
                    ? obj
                    : ({dict, contents: rawContents} as PDFRawStream)
                ).decode();
          jpegBytes = await encoder({
            kind,
            bytes: decoded,
            width,
            height,
            targetWidth,
            targetHeight,
            quality,
          });
        } catch {
          imagesSkipped++;
          continue;
        }
      } else {
        imagesSkipped++;
        continue;
      }

      if (!jpegBytes || jpegBytes.byteLength === 0) {
        imagesSkipped++;
        continue;
      }
      // Only replace when we actually achieved meaningful size reduction
      if (jpegBytes.byteLength >= rawContents.byteLength * 0.95) {
        imagesSkipped++;
        continue;
      }

      const newDict = doc.context.obj({
        Type: PDFName.of('XObject'),
        Subtype: PDFName.of('Image'),
        Width: PDFNumber.of(targetWidth),
        Height: PDFNumber.of(targetHeight),
        ColorSpace: PDFName.of('DeviceRGB'),
        BitsPerComponent: PDFNumber.of(8),
        Filter: PDFName.of('DCTDecode'),
        Length: PDFNumber.of(jpegBytes.byteLength),
      });
      const newStream = PDFRawStream.of(newDict, jpegBytes);
      doc.context.assign(rawVal, newStream);
      imagesProcessed++;
    }
  }

  const saved = new Uint8Array(await doc.save({useObjectStreams: true}));
  const finalBytes =
    imagesProcessed === 0 && saved.byteLength >= inputBytes.byteLength ? inputBytes : saved;

  return {
    bytes: finalBytes,
    originalBytes: inputBytes.byteLength,
    compressedBytes: finalBytes.byteLength,
    imagesProcessed,
    imagesSkipped,
  };
}
