/**
 * src/engine/pdfCompress.ts
 * P8: Real PDF Shrink / Compress engine — inspects embedded `/Resources /XObject` `/Subtype /Image`
 * streams, skips alpha-masked (`SMask` / `Mask`) images so transparency never turns black,
 * downscales & recompresses oversized opaque images to JPEG (`/DCTDecode`), and replaces the
 * stream at the original `PDFRef` without breaking cross-references or touching text layers.
 */
import {
  PDFArray,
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

/**
 * K-6: Returns true if the image dictionary has a non-standard `/Decode` array
 * (e.g. inverted `[1 0]` grayscale or CMYK `[1 0 1 0 1 0 1 0]`) that would invert/corrupt colors on re-encode.
 */
function hasNonStandardDecode(dict: PDFDict, expectedComponents: number): boolean {
  if (!dict.has(PDFName.of('Decode'))) return false;
  const dec = dict.lookup(PDFName.of('Decode'));
  if (!(dec instanceof PDFArray) || dec.size() !== expectedComponents * 2) return true;
  for (let i = 0; i < expectedComponents; i++) {
    const dMin = dec.lookup(i * 2);
    const dMax = dec.lookup(i * 2 + 1);
    if (!(dMin instanceof PDFNumber) || !(dMax instanceof PDFNumber)) return true;
    if (dMin.asNumber() !== 0 || dMax.asNumber() !== 1) return true;
  }
  return false;
}

/**
 * K-6: Inspects JPEG SOF0/SOF1/SOF2 frame header to read the encoded channel count (1=Gray, 3=RGB/YCbCr, 4=CMYK).
 */
function detectJpegComponents(bytes: Uint8Array): number | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let pos = 2;
  while (pos + 3 < bytes.length) {
    while (pos < bytes.length && bytes[pos] !== 0xff) pos++;
    while (pos < bytes.length && bytes[pos] === 0xff) pos++;
    if (pos >= bytes.length) break;
    const marker = bytes[pos++];
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue; // standalone
    if (pos + 1 >= bytes.length) break;
    const segLen = (bytes[pos] << 8) | bytes[pos + 1];
    if (segLen < 2 || pos + segLen > bytes.length) break;
    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && segLen >= 8) {
      return bytes[pos + 7];
    }
    pos += segLen;
  }
  return null;
}

function releaseCanvas(canvas: OffscreenCanvas | HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore detached canvas cleanup errors
  }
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
      let dst: OffscreenCanvas | HTMLCanvasElement | null = null;
      try {
        dst = makeCanvas(targetWidth, targetHeight);
        const ctx = dst.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
        if (!ctx) return null;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(bmp, 0, 0, targetWidth, targetHeight);
        return await canvasToJpeg(dst, quality);
      } finally {
        // O-8: Always release temporary canvas buffer & bitmap memory
        releaseCanvas(dst);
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
    let dstCanvas: OffscreenCanvas | HTMLCanvasElement | null = null;
    try {
      const srcCtx = srcCanvas.getContext('2d') as
        | CanvasRenderingContext2D
        | OffscreenCanvasRenderingContext2D
        | null;
      if (!srcCtx) return null;
      srcCtx.putImageData(new ImageData(rgba, width, height), 0, 0);

      if (targetWidth === width && targetHeight === height) {
        return await canvasToJpeg(srcCanvas, quality);
      }

      dstCanvas = makeCanvas(targetWidth, targetHeight);
      const dstCtx = dstCanvas.getContext('2d') as
        | CanvasRenderingContext2D
        | OffscreenCanvasRenderingContext2D
        | null;
      if (!dstCtx) return null;
      dstCtx.drawImage(srcCanvas as CanvasImageSource, 0, 0, targetWidth, targetHeight);
      return await canvasToJpeg(dstCanvas, quality);
    } finally {
      // O-8: Release both source and destination temporary canvases
      releaseCanvas(dstCanvas);
      releaseCanvas(srcCanvas);
    }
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

      // K-6: Validate ColorSpace and /Decode for BOTH DCTDecode and Flate/Raw images.
      // Reject DeviceCMYK, ICCBased, Indexed, Separation, and inverted/non-standard /Decode arrays.
      const csName = getColorSpaceName(dict);
      if (csName !== 'DeviceRGB' && csName !== 'DeviceGray') {
        imagesSkipped++;
        continue;
      }
      const srcComponents = csName === 'DeviceGray' ? 1 : 3;
      if (hasNonStandardDecode(dict, srcComponents)) {
        imagesSkipped++;
        continue;
      }

      let jpegBytes: Uint8Array | null = null;
      if (isDct) {
        // Double-check SOF header on JPEG payloads so mislabeled CMYK JPEGs are never mangled
        const srcJpegChannels = detectJpegComponents(rawContents);
        if (srcJpegChannels !== null && srcJpegChannels !== 1 && srcJpegChannels !== 3) {
          imagesSkipped++;
          continue;
        }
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
        const kind = csName === 'DeviceRGB' ? 'rgb' : 'gray';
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

      // K-6: Detect actual output JPEG channel count; never bloat/convert a DeviceGray JPEG into 3-channel DeviceRGB
      const outChannels = detectJpegComponents(jpegBytes);
      if (isDct && csName === 'DeviceGray' && outChannels !== 1) {
        imagesSkipped++;
        continue;
      }
      const outColorSpace = outChannels === 1 ? 'DeviceGray' : 'DeviceRGB';

      const newDict = doc.context.obj({
        Type: PDFName.of('XObject'),
        Subtype: PDFName.of('Image'),
        Width: PDFNumber.of(targetWidth),
        Height: PDFNumber.of(targetHeight),
        ColorSpace: PDFName.of(outColorSpace),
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
  // O-7: Never return a larger PDF than the input, even if some images were processed
  const grewOrSame = saved.byteLength >= inputBytes.byteLength;
  const finalBytes = grewOrSame ? inputBytes : saved;

  return {
    bytes: finalBytes,
    originalBytes: inputBytes.byteLength,
    compressedBytes: finalBytes.byteLength,
    imagesProcessed: grewOrSame ? 0 : imagesProcessed,
    imagesSkipped,
  };
}
