/**
 * [Roadmap PDF-10 + PDF-03] Lazy-loaded PKCS#12 (.p12/.pfx) cryptographic PDF signing
 * and PDF/A-2b XMP conformance metadata engine.
 *
 * - Dynamically imports `node-forge` and `pdf-lib` ONLY when invoked (0 KB initial load).
 * - Parses `.p12`/`.pfx` strictly in memory; passwords and private keys are never persisted.
 */
import type {PDFRef as PdfLibRef} from 'pdf-lib';

export interface Pkcs12CertSummary {
  commonName: string;
  issuer: string;
  serialNumber: string;
  validFrom: string;
  validTo: string;
  sha256Fingerprint: string;
  hasPrivateKey: boolean;
}

export interface PdfSignOptions {
  reason?: string;
  location?: string;
  contactInfo?: string;
  embedPdfA2b?: boolean;
}

export interface PdfSignResult {
  signedPdfBytes: Uint8Array;
  certInfo: Pkcs12CertSummary;
  byteRange: [number, number, number, number];
  signatureHexLength: number;
  pdfA2bEmbedded: boolean;
}

const SIGNATURE_PLACEHOLDER_BYTES = 8192; // 16384 hex characters reserved for PKCS#7 CMS DER
const BYTERANGE_PLACEHOLDER_TOKEN = '0 /********** /********** /**********';

async function loadForge() {
  const mod = await import('node-forge');
  return (mod.default ?? mod) as typeof import('node-forge');
}

function uint8ToBinaryString(bytes: Uint8Array): string {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return out;
}

function formatPdfDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `D:${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * O-5 / O-6: Safely decodes a node-forge X.509 attribute string (UTF-8 bytes stored as Latin-1 binary string,
 * or raw PrintableString/ISO-8859-1 bytes from external certificates that would throw URI malformed on decodeUtf8).
 */
function decodeForgeString(
  forge: typeof import('node-forge'),
  val: unknown,
  fallback: string
): string {
  if (val === undefined || val === null || val === '') return fallback;
  const raw = String(val);
  try {
    return forge.util.decodeUtf8(raw);
  } catch {
    return raw;
  }
}

/**
 * K-5: Builds a spec-compliant minimal ICC v2.1 sRGB RGB display (`mntr`) profile (ISO 15076-1 / ISO 19005-2 §6.2.4)
 * with required header (`acsp`, D50 PCS) and 9 matrix-shaper tags (`desc`, `cprt`, `wtpt`, `rXYZ`, `gXYZ`, `bXYZ`, `rTRC`, `gTRC`, `bTRC`).
 */
function buildMinimalSrgbIccProfile(): Uint8Array {
  const writeU32 = (buf: Uint8Array, off: number, val: number) => {
    buf[off] = (val >>> 24) & 0xff;
    buf[off + 1] = (val >>> 16) & 0xff;
    buf[off + 2] = (val >>> 8) & 0xff;
    buf[off + 3] = val & 0xff;
  };
  const writeU16 = (buf: Uint8Array, off: number, val: number) => {
    buf[off] = (val >>> 8) & 0xff;
    buf[off + 1] = val & 0xff;
  };
  const writeAscii = (buf: Uint8Array, off: number, text: string) => {
    for (let i = 0; i < text.length; i++) buf[off + i] = text.charCodeAt(i) & 0x7f;
  };
  const s15Fixed16 = (x: number) => Math.round(x * 65536) >>> 0;
  const pad4 = (n: number) => (n + 3) & ~3;

  const makeXyzTag = (x: number, y: number, z: number): Uint8Array => {
    const out = new Uint8Array(20);
    writeAscii(out, 0, 'XYZ ');
    writeU32(out, 8, s15Fixed16(x));
    writeU32(out, 12, s15Fixed16(y));
    writeU32(out, 16, s15Fixed16(z));
    return out;
  };
  const makeDescTag = (label: string): Uint8Array => {
    const asciiLen = label.length + 1;
    // 'desc' (4) + reserved (4) + asciiCount (4) + ascii + unicodeLang (4) + unicodeCount (4) + scriptCode (2) + macCount (1) + macStr (67)
    const out = new Uint8Array(pad4(12 + asciiLen + 78));
    writeAscii(out, 0, 'desc');
    writeU32(out, 8, asciiLen);
    writeAscii(out, 12, label);
    return out;
  };
  const makeTextTag = (label: string): Uint8Array => {
    const out = new Uint8Array(pad4(8 + label.length + 1));
    writeAscii(out, 0, 'text');
    writeAscii(out, 8, label);
    return out;
  };
  const makeGammaTrcTag = (gamma: number): Uint8Array => {
    // 'curv' (4) + reserved (4) + count=1 (4) + u8Fixed8 gamma (2) + pad (2)
    const out = new Uint8Array(16);
    writeAscii(out, 0, 'curv');
    writeU32(out, 8, 1);
    writeU16(out, 12, Math.round(gamma * 256));
    return out;
  };

  const descData = makeDescTag('sRGB IEC61966-2.1');
  const cprtData = makeTextTag('Public Domain');
  const wtptData = makeXyzTag(0.9642, 1.0, 0.8249);
  const rXyzData = makeXyzTag(0.43607, 0.22249, 0.01392);
  const gXyzData = makeXyzTag(0.38515, 0.71687, 0.09708);
  const bXyzData = makeXyzTag(0.14307, 0.06061, 0.7141);
  const trcData = makeGammaTrcTag(2.2);

  const uniqueBlocks = [descData, cprtData, wtptData, rXyzData, gXyzData, bXyzData, trcData];
  const tagCount = 9;
  const headerSize = 128;
  const tagTableSize = 4 + tagCount * 12;
  let cursor = headerSize + tagTableSize;
  const offsets: number[] = [];
  for (const blk of uniqueBlocks) {
    offsets.push(cursor);
    cursor += pad4(blk.length);
  }
  const totalSize = cursor;
  const icc = new Uint8Array(totalSize);

  // 128-byte ICC v2.1 header
  writeU32(icc, 0, totalSize);
  writeAscii(icc, 4, '    ');
  writeU32(icc, 8, 0x02100000); // v2.1.0
  writeAscii(icc, 12, 'mntr');
  writeAscii(icc, 16, 'RGB ');
  writeAscii(icc, 20, 'XYZ ');
  writeU16(icc, 24, 2024);
  writeU16(icc, 26, 1);
  writeU16(icc, 28, 1);
  writeAscii(icc, 36, 'acsp');
  writeAscii(icc, 40, 'APPL');
  writeU32(icc, 64, 0); // Perceptual
  writeU32(icc, 68, s15Fixed16(0.9642));
  writeU32(icc, 72, s15Fixed16(1.0));
  writeU32(icc, 76, s15Fixed16(0.8249));

  // Tag directory (9 entries)
  const tagEntries: Array<[string, number, number]> = [
    ['desc', offsets[0], descData.length],
    ['cprt', offsets[1], cprtData.length],
    ['wtpt', offsets[2], wtptData.length],
    ['rXYZ', offsets[3], rXyzData.length],
    ['gXYZ', offsets[4], gXyzData.length],
    ['bXYZ', offsets[5], bXyzData.length],
    ['rTRC', offsets[6], trcData.length],
    ['gTRC', offsets[6], trcData.length],
    ['bTRC', offsets[6], trcData.length],
  ];
  writeU32(icc, headerSize, tagEntries.length);
  for (let i = 0; i < tagEntries.length; i++) {
    const [sig, off, sz] = tagEntries[i];
    const base = headerSize + 4 + i * 12;
    writeAscii(icc, base, sig);
    writeU32(icc, base + 4, off);
    writeU32(icc, base + 8, sz);
  }
  for (let i = 0; i < uniqueBlocks.length; i++) {
    icc.set(uniqueBlocks[i], offsets[i]);
  }
  return icc;
}

function extractPkcs12Objects(
  forge: typeof import('node-forge'),
  p12Bytes: Uint8Array,
  password: string
) {
  const p12Der = uint8ToBinaryString(p12Bytes);
  const p12Asn1 = forge.asn1.fromDer(p12Der);
  const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, password);

  const certBags = p12.getBags({bagType: forge.pki.oids.certBag})[forge.pki.oids.certBag] ?? [];
  const keyBags =
    p12.getBags({bagType: forge.pki.oids.pkcs8ShroudedKeyBag})[forge.pki.oids.pkcs8ShroudedKeyBag] ??
    [];
  const plainKeyBags = p12.getBags({bagType: forge.pki.oids.keyBag})[forge.pki.oids.keyBag] ?? [];

  const certs = certBags
    .map((b) => b.cert)
    .filter((c): c is import('node-forge').pki.Certificate => Boolean(c));
  const keyBag = keyBags[0] ?? plainKeyBags[0] ?? null;
  const privateKey = keyBag?.key ?? null;

  if (certs.length === 0) {
    throw new Error('No X.509 certificate found inside the PKCS#12 file.');
  }

  // Match leaf certificate to privateKey via localKeyId bag attribute, then RSA modulus, then non-CA cert
  const keyLocalId = keyBag?.attributes?.localKeyId?.[0];
  let leafCert: import('node-forge').pki.Certificate | undefined;
  if (keyLocalId) {
    leafCert = certBags.find((b) => b.cert && b.attributes?.localKeyId?.[0] === keyLocalId)?.cert;
  }
  if (!leafCert && privateKey) {
    const privN = (privateKey as {n?: {equals?: (other: unknown) => boolean}}).n;
    if (privN && typeof privN.equals === 'function') {
      leafCert = certs.find((c) => {
        const pubN = (c.publicKey as {n?: unknown} | undefined)?.n;
        return Boolean(pubN && privN.equals?.(pubN));
      });
    }
  }
  if (!leafCert) {
    leafCert = certs.find((c) => {
      const bc = c.getExtension('basicConstraints') as {cA?: boolean} | null;
      return !bc?.cA;
    });
  }
  leafCert = leafCert ?? certs[0];
  const cnAttr = leafCert.subject.getField('CN');
  const issuerCnAttr = leafCert.issuer.getField('CN');
  const certDer = forge.asn1.toDer(forge.pki.certificateToAsn1(leafCert)).getBytes();
  const md = forge.md.sha256.create();
  md.update(certDer);
  const fpHex = md.digest().toHex().toUpperCase().match(/.{1,2}/g)?.join(':') ?? '';

  const summary: Pkcs12CertSummary = {
    commonName: decodeForgeString(forge, cnAttr?.value, 'Unknown Signer'),
    issuer: decodeForgeString(forge, issuerCnAttr?.value, 'Self-Signed'),
    serialNumber: leafCert.serialNumber || '',
    validFrom: leafCert.validity.notBefore.toISOString(),
    validTo: leafCert.validity.notAfter.toISOString(),
    sha256Fingerprint: fpHex,
    hasPrivateKey: Boolean(privateKey),
  };

  return {certs, leafCert, privateKey, summary};
}

/**
 * Inspects a password-protected `.p12`/`.pfx` file purely in memory and returns certificate metadata.
 */
export async function inspectPkcs12Certificate(
  p12Bytes: Uint8Array,
  password: string
): Promise<Pkcs12CertSummary> {
  const forge = await loadForge();
  const {summary} = extractPkcs12Objects(forge, p12Bytes, password);
  return summary;
}

/**
 * Generates a local self-signed RSA-2048 X.509 certificate packaged as a `.p12` PKCS#12 bundle.
 * Useful for testing or personal internal document signing without external CA dependencies.
 */
export async function generateSelfSignedPkcs12(options: {
  commonName: string;
  organization?: string;
  password: string;
  validDays?: number;
}): Promise<Uint8Array> {
  const forge = await loadForge();
  const cn = options.commonName.trim() || 'MorphMobile Signer';
  const org = options.organization?.trim() || 'MorphMobile Local';
  const validDays = Math.max(1, Math.min(3650, options.validDays ?? 365));

  const keys = forge.pki.rsa.generateKeyPair({bits: 2048, e: 0x10001});
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = String(Date.now());
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + validDays * 86_400_000);

  const attrs = [
    {name: 'commonName', value: cn, valueTagClass: forge.asn1.Type.UTF8},
    {name: 'organizationName', value: org, valueTagClass: forge.asn1.Type.UTF8},
  ] as unknown as import('node-forge').pki.CertificateField[];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    {name: 'basicConstraints', cA: false},
    {name: 'keyUsage', digitalSignature: true, nonRepudiation: true},
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], options.password, {
    algorithm: '3des',
    friendlyName: cn.replace(/[^\x20-\x7E]/g, '_') || 'MorphMobile Signer',
  });
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  const out = new Uint8Array(p12Der.length);
  for (let i = 0; i < p12Der.length; i++) {
    out[i] = p12Der.charCodeAt(i);
  }
  return out;
}

function buildPdfA2bXmpPacket(title: string): string {
  const nowIso = new Date().toISOString();
  const safeTitle = escapeXml(title || 'Document');
  return [
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '  <rdf:Description rdf:about=""',
    '    xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"',
    '    xmlns:dc="http://purl.org/dc/elements/1.1/"',
    '    xmlns:xmp="http://ns.adobe.com/xap/1.0/">',
    '   <pdfaid:part>2</pdfaid:part>',
    '   <pdfaid:conformance>B</pdfaid:conformance>',
    `   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${safeTitle}</rdf:li></rdf:Alt></dc:title>`,
    `   <xmp:ModifyDate>${nowIso}</xmp:ModifyDate>`,
    '   <xmp:CreatorTool>MorphMobile Local PDF Signer</xmp:CreatorTool>',
    '  </rdf:Description>',
    ' </rdf:RDF>',
    '</x:xmpmeta>',
    '<?xpacket end="w"?>',
  ].join('\n');
}

function findLastAsciiSequence(haystack: Uint8Array, needle: string): number {
  const nLen = needle.length;
  const nBytes = new Uint8Array(nLen);
  for (let i = 0; i < nLen; i++) nBytes[i] = needle.charCodeAt(i);

  outer: for (let i = haystack.length - nLen; i >= 0; i--) {
    for (let j = 0; j < nLen; j++) {
      if (haystack[i + j] !== nBytes[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function findPrevStartXref(bytes: Uint8Array): number | null {
  // Scan tail (last 4096 bytes) for `startxref <offset> %%EOF`
  const tailStart = Math.max(0, bytes.length - 4096);
  let tail = '';
  for (let i = tailStart; i < bytes.length; i++) {
    tail += String.fromCharCode(bytes[i]);
  }
  const matches = [...tail.matchAll(/startxref\s+(\d+)\s+%%EOF/g)];
  if (matches.length === 0) return null;
  const val = parseInt(matches[matches.length - 1][1], 10);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function asciiBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

function serializePdfObjectBytes(obj: {sizeInBytes: () => number; copyBytesInto: (buf: Uint8Array, offset: number) => number}): Uint8Array {
  const buf = new Uint8Array(obj.sizeInBytes());
  obj.copyBytesInto(buf, 0);
  return buf;
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Cryptographically signs a PDF with a detached PKCS#7 (CMS SHA-256) signature embedded in
 * an `/AcroForm` + `/Sig` dictionary (`/SubFilter /adbe.pkcs7.detached`).
 * - O-4: Automatically appends a true PDF incremental update when signing an already-signed PDF so
 *   earlier signatures' `/ByteRange` digests remain 100% intact.
 * - K-5: When `embedPdfA2b` is enabled, embeds both uncompressed PDF/A-2b XMP and an sRGB ICC
 *   `/OutputIntents` entry (ISO 19005-2 §6.2.4).
 */
export async function signPdfWithPkcs12(
  pdfBytes: Uint8Array,
  p12Bytes: Uint8Array,
  password: string,
  options?: PdfSignOptions
): Promise<PdfSignResult> {
  const [forge, pdfLib] = await Promise.all([loadForge(), import('pdf-lib')]);
  const {PDFDocument, PDFDict, PDFName, PDFRef, PDFString, PDFHexString, PDFNumber, PDFArray} = pdfLib;

  const {certs, leafCert, privateKey, summary} = extractPkcs12Objects(forge, p12Bytes, password);
  if (!privateKey) {
    throw new Error('The provided PKCS#12 file does not contain a private signing key.');
  }

  const pdfDoc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  if (pdfDoc.getPageCount() === 0) {
    pdfDoc.addPage();
  }

  // O-4: Detect whether this PDF already has existing signature field(s) and a classic startxref offset
  const existingAcroPre = pdfDoc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  const existingFieldsPre = existingAcroPre?.lookupMaybe(PDFName.of('Fields'), PDFArray);
  let hasPriorSignature = false;
  if (existingFieldsPre) {
    for (let i = 0; i < existingFieldsPre.size(); i++) {
      const fDict = existingFieldsPre.lookupMaybe(i, PDFDict);
      if (!fDict) continue;
      const vDict = fDict.lookupMaybe(PDFName.of('V'), PDFDict);
      if (vDict && (fDict.lookup(PDFName.of('FT')) === PDFName.of('Sig') || vDict.has(PDFName.of('ByteRange')))) {
        hasPriorSignature = true;
        break;
      }
    }
  }
  const prevStartXref = hasPriorSignature ? findPrevStartXref(pdfBytes) : null;
  const useIncremental = hasPriorSignature && prevStartXref !== null && pdfDoc.context.trailerInfo.Root instanceof PDFRef;

  const incrementalEntries: Array<{ref: PdfLibRef; obj: {sizeInBytes: () => number; copyBytesInto: (buf: Uint8Array, offset: number) => number}}> = [];
  let catalogTouched = false;

  let pdfA2bEmbedded = false;
  if (options?.embedPdfA2b) {
    const xmpStr = buildPdfA2bXmpPacket(pdfDoc.getTitle() || 'Signed Document');
    const xmpBytes = new TextEncoder().encode(xmpStr);
    // ISO 19005-2 (PDF/A-2b) requires XMP Metadata streams to be uncompressed
    const metaStream = pdfDoc.context.stream(xmpBytes, {
      Type: PDFName.of('Metadata'),
      Subtype: PDFName.of('XML'),
    });
    const metaRef = pdfDoc.context.register(metaStream);
    pdfDoc.catalog.set(PDFName.of('Metadata'), metaRef);
    incrementalEntries.push({ref: metaRef, obj: metaStream});
    catalogTouched = true;

    // K-5: ISO 19005-2 §6.2.4 requires `/OutputIntents` with a valid ICC DestOutputProfile
    if (!pdfDoc.catalog.has(PDFName.of('OutputIntents'))) {
      const srgbIccBytes = buildMinimalSrgbIccProfile();
      const iccStream = pdfDoc.context.flateStream(srgbIccBytes, {
        N: PDFNumber.of(3),
      });
      const iccRef = pdfDoc.context.register(iccStream);
      const outputIntentDict = pdfDoc.context.obj({
        Type: PDFName.of('OutputIntent'),
        S: PDFName.of('GTS_PDFA1'),
        OutputConditionIdentifier: PDFString.of('sRGB'),
        RegistryName: PDFString.of('http://www.color.org'),
        Info: PDFString.of('sRGB IEC61966-2.1'),
        DestOutputProfile: iccRef,
      });
      const oiRef = pdfDoc.context.register(outputIntentDict);
      pdfDoc.catalog.set(PDFName.of('OutputIntents'), pdfDoc.context.obj([oiRef]));
      incrementalEntries.push({ref: iccRef, obj: iccStream}, {ref: oiRef, obj: outputIntentDict});
    }
    pdfA2bEmbedded = true;
  }

  const zeroHex = '00'.repeat(SIGNATURE_PLACEHOLDER_BYTES);
  const sigDictMap: Record<string, unknown> = {
    Type: PDFName.of('Sig'),
    Filter: PDFName.of('Adobe.PPKLite'),
    SubFilter: PDFName.of('adbe.pkcs7.detached'),
    ByteRange: PDFArray.withContext(pdfDoc.context),
    Contents: PDFHexString.of(zeroHex),
    Reason: PDFHexString.fromText(options?.reason?.trim() || 'Digitally signed locally'),
    M: PDFString.of(formatPdfDate(new Date())),
    Name: PDFHexString.fromText(summary.commonName),
  };
  if (options?.location?.trim()) {
    sigDictMap.Location = PDFHexString.fromText(options.location.trim());
  }
  if (options?.contactInfo?.trim()) {
    sigDictMap.ContactInfo = PDFHexString.fromText(options.contactInfo.trim());
  }

  const sigDict = pdfDoc.context.obj(sigDictMap as Record<string, never>);
  // Store a fixed-width placeholder array string by placing 4 sentinel numbers via PDFName tokens
  const byteRangeArr = pdfDoc.context.obj([
    PDFNumber.of(0),
    PDFName.of('**********'),
    PDFName.of('**********'),
    PDFName.of('**********'),
  ]);
  sigDict.set(PDFName.of('ByteRange'), byteRangeArr);
  const sigRef = pdfDoc.context.register(sigDict);
  incrementalEntries.push({ref: sigRef, obj: sigDict});

  const firstPage = pdfDoc.getPage(0);
  const widgetDict = pdfDoc.context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Widget'),
    FT: PDFName.of('Sig'),
    Rect: [0, 0, 0, 0],
    V: sigRef,
    T: PDFString.of(`MorphSig_${Date.now()}_${Math.floor(Math.random() * 1000)}`),
    F: PDFNumber.of(4),
    P: firstPage.ref,
  });
  const widgetRef = pdfDoc.context.register(widgetDict);
  incrementalEntries.push({ref: widgetRef, obj: widgetDict});

  // Attach widget annotation to page 0
  const rawAnnotsVal = firstPage.node.get(PDFName.of('Annots'));
  const existingAnnots = firstPage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (existingAnnots) {
    existingAnnots.push(widgetRef);
    if (rawAnnotsVal instanceof PDFRef) {
      incrementalEntries.push({ref: rawAnnotsVal, obj: existingAnnots});
    } else {
      incrementalEntries.push({ref: firstPage.ref, obj: firstPage.node});
    }
  } else {
    firstPage.node.set(PDFName.of('Annots'), pdfDoc.context.obj([widgetRef]));
    incrementalEntries.push({ref: firstPage.ref, obj: firstPage.node});
  }

  // Attach AcroForm to catalog
  const rawAcroVal = pdfDoc.catalog.get(PDFName.of('AcroForm'));
  const existingAcro = pdfDoc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (existingAcro) {
    const rawFieldsVal = existingAcro.get(PDFName.of('Fields'));
    const fields = existingAcro.lookupMaybe(PDFName.of('Fields'), PDFArray);
    if (fields) {
      fields.push(widgetRef);
      if (rawFieldsVal instanceof PDFRef) {
        incrementalEntries.push({ref: rawFieldsVal, obj: fields});
      }
    } else {
      existingAcro.set(PDFName.of('Fields'), pdfDoc.context.obj([widgetRef]));
    }
    existingAcro.set(PDFName.of('SigFlags'), PDFNumber.of(3));
    if (rawAcroVal instanceof PDFRef) {
      incrementalEntries.push({ref: rawAcroVal, obj: existingAcro});
    } else {
      catalogTouched = true;
    }
  } else {
    const acroDict = pdfDoc.context.obj({
      Fields: [widgetRef],
      SigFlags: PDFNumber.of(3),
    });
    const acroRef = pdfDoc.context.register(acroDict);
    pdfDoc.catalog.set(PDFName.of('AcroForm'), acroRef);
    incrementalEntries.push({ref: acroRef, obj: acroDict});
    catalogTouched = true;
  }

  let saved: Uint8Array;
  if (useIncremental && prevStartXref !== null) {
    const rootRef = pdfDoc.context.trailerInfo.Root as PdfLibRef;
    if (catalogTouched) {
      incrementalEntries.push({ref: rootRef, obj: pdfDoc.catalog});
    }

    // Deduplicate entries by objectNumber (keep latest) and sort ascending for clean xref subsections
    const byObjNum = new Map<number, {ref: PdfLibRef; obj: {sizeInBytes: () => number; copyBytesInto: (buf: Uint8Array, offset: number) => number}}>();
    for (const ent of incrementalEntries) {
      byObjNum.set(ent.ref.objectNumber, ent);
    }
    const sortedEntries = Array.from(byObjNum.values()).sort((a, b) => a.ref.objectNumber - b.ref.objectNumber);

    let maxObjNum = pdfDoc.context.largestObjectNumber;
    for (const ent of sortedEntries) {
      if (ent.ref.objectNumber > maxObjNum) maxObjNum = ent.ref.objectNumber;
    }
    const newSize = maxObjNum + 1;

    const chunks: Uint8Array[] = [pdfBytes, asciiBytes('\n')];
    let byteOffset = pdfBytes.length + 1;
    const xrefOffsets = new Map<number, number>();

    for (const ent of sortedEntries) {
      xrefOffsets.set(ent.ref.objectNumber, byteOffset);
      const header = asciiBytes(`${ent.ref.objectNumber} ${ent.ref.generationNumber} obj\n`);
      const body = serializePdfObjectBytes(ent.obj);
      const footer = asciiBytes('\nendobj\n');
      chunks.push(header, body, footer);
      byteOffset += header.length + body.length + footer.length;
    }

    const xrefStartOffset = byteOffset;
    const xrefLines: string[] = ['xref'];
    let idx = 0;
    while (idx < sortedEntries.length) {
      const startObj = sortedEntries[idx].ref.objectNumber;
      let runEnd = idx;
      while (
        runEnd + 1 < sortedEntries.length &&
        sortedEntries[runEnd + 1].ref.objectNumber === sortedEntries[runEnd].ref.objectNumber + 1
      ) {
        runEnd++;
      }
      const runLen = runEnd - idx + 1;
      xrefLines.push(`${startObj} ${runLen}`);
      for (let k = idx; k <= runEnd; k++) {
        const ref = sortedEntries[k].ref;
        const off = xrefOffsets.get(ref.objectNumber) ?? 0;
        xrefLines.push(
          `${String(off).padStart(10, '0')} ${String(ref.generationNumber).padStart(5, '0')} n `
        );
      }
      idx = runEnd + 1;
    }

    const trailerParts: string[] = [
      `/Size ${newSize}`,
      `/Root ${rootRef.objectNumber} ${rootRef.generationNumber} R`,
      `/Prev ${prevStartXref}`,
    ];
    if (pdfDoc.context.trailerInfo.Info instanceof PDFRef) {
      const infoRef = pdfDoc.context.trailerInfo.Info;
      trailerParts.push(`/Info ${infoRef.objectNumber} ${infoRef.generationNumber} R`);
    }
    if (pdfDoc.context.trailerInfo.ID) {
      trailerParts.push(`/ID ${pdfDoc.context.trailerInfo.ID.toString()}`);
    }

    const trailerStr =
      `${xrefLines.join('\n')}\n` +
      `trailer\n<< ${trailerParts.join(' ')} >>\n` +
      `startxref\n${xrefStartOffset}\n%%EOF\n`;
    chunks.push(asciiBytes(trailerStr));
    saved = concatUint8Arrays(chunks);
  } else {
    saved = new Uint8Array(await pdfDoc.save({useObjectStreams: false}));
  }

  // Locate the newly written (last) placeholder ByteRange and Contents hex block
  const byteRangeStart = findLastAsciiSequence(saved, BYTERANGE_PLACEHOLDER_TOKEN);
  if (byteRangeStart < 0) {
    throw new Error('Could not locate PDF /ByteRange placeholder.');
  }
  const contentsMarker = `<${zeroHex}>`;
  const contentsStart = findLastAsciiSequence(saved, contentsMarker);
  if (contentsStart < 0) {
    throw new Error('Could not locate PDF /Contents signature placeholder.');
  }

  const beforeLen = contentsStart;
  const afterStart = contentsStart + contentsMarker.length;
  const afterLen = saved.length - afterStart;
  const byteRange: [number, number, number, number] = [0, beforeLen, afterStart, afterLen];

  const actualByteRangeStr = `${byteRange[0]} ${byteRange[1]} ${byteRange[2]} ${byteRange[3]}`;
  if (actualByteRangeStr.length > BYTERANGE_PLACEHOLDER_TOKEN.length) {
    throw new Error('PDF file too large for ByteRange placeholder width.');
  }
  const paddedByteRange = actualByteRangeStr.padEnd(BYTERANGE_PLACEHOLDER_TOKEN.length, ' ');
  for (let i = 0; i < paddedByteRange.length; i++) {
    saved[byteRangeStart + i] = paddedByteRange.charCodeAt(i);
  }

  // Build signed byte range buffer (everything outside `<...>`)
  const signedBuf = new Uint8Array(beforeLen + afterLen);
  signedBuf.set(saved.subarray(0, beforeLen), 0);
  signedBuf.set(saved.subarray(afterStart), beforeLen);

  // Create detached PKCS#7 CMS signature via node-forge
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(uint8ToBinaryString(signedBuf), 'raw');
  for (const cert of certs) {
    p7.addCertificate(cert);
  }
  p7.addSigner({
    key: privateKey as import('node-forge').pki.rsa.PrivateKey,
    certificate: leafCert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      {
        type: forge.pki.oids.contentType,
        value: forge.pki.oids.data,
      },
      {
        type: forge.pki.oids.messageDigest,
      },
      {
        type: forge.pki.oids.signingTime,
        value: new Date() as unknown as string,
      },
    ],
  });
  p7.sign({detached: true});

  const rawDer = forge.asn1.toDer(p7.toAsn1()).getBytes();
  const sigHex = forge.util.bytesToHex(rawDer).toUpperCase();
  const maxHexLen = SIGNATURE_PLACEHOLDER_BYTES * 2;
  if (sigHex.length > maxHexLen) {
    throw new Error('Generated PKCS#7 signature exceeds reserved PDF placeholder size.');
  }

  const paddedSigHex = sigHex.padEnd(maxHexLen, '0');
  const hexWriteStart = contentsStart + 1; // skip opening '<'
  for (let i = 0; i < paddedSigHex.length; i++) {
    saved[hexWriteStart + i] = paddedSigHex.charCodeAt(i);
  }

  return {
    signedPdfBytes: saved,
    certInfo: summary,
    byteRange,
    signatureHexLength: sigHex.length,
    pdfA2bEmbedded,
  };
}

/* ---------------- P4: Cryptographic PDF Signature Verification ---------------- */

export interface SignatureVerificationResult {
  fieldName: string;
  signerCN: string;
  issuerCN: string;
  digestOk: boolean;
  signatureOk: boolean;
  certChainOk: boolean;
  expired: boolean;
  signedAt: string;
  reason?: string;
  location?: string;
  digestAlgorithm: string;
  byteRange?: [number, number, number, number];
  error?: string;
}

function decodePdfDictText(obj: unknown, PDFHexStringCtor: unknown, PDFStringCtor: unknown): string {
  if (!obj) return '';
  if (typeof PDFHexStringCtor === 'function' && obj instanceof (PDFHexStringCtor as new () => unknown)) {
    try {
      return (obj as {decodeText: () => string}).decodeText();
    } catch {
      return (obj as {asString: () => string}).asString();
    }
  }
  if (typeof PDFStringCtor === 'function' && obj instanceof (PDFStringCtor as new () => unknown)) {
    try {
      return (obj as {decodeText: () => string}).decodeText();
    } catch {
      return (obj as {asString: () => string}).asString();
    }
  }
  return String(obj);
}

function formatIsoFromPdfDate(raw: string): string {
  const m = raw.match(/^D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?/);
  if (!m) return raw;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4] || '00'}:${m[5] || '00'}:${m[6] || '00'}Z`;
}

async function computeDigestHex(
  forge: typeof import('node-forge'),
  data: Uint8Array,
  alg: 'SHA-256' | 'SHA-1' | 'SHA-384' | 'SHA-512'
): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const copy = new Uint8Array(data.byteLength);
      copy.set(data);
      const buf = await crypto.subtle.digest(alg, copy);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toLowerCase();
    } catch {
      // Fallback to node-forge
    }
  }
  const md =
    alg === 'SHA-1'
      ? forge.md.sha1.create()
      : alg === 'SHA-384'
        ? forge.md.sha384.create()
        : alg === 'SHA-512'
          ? forge.md.sha512.create()
          : forge.md.sha256.create();
  md.update(uint8ToBinaryString(data), 'raw');
  return md.digest().toHex().toLowerCase();
}

export interface VerifyPdfSignaturesOptions {
  /**
   * Optional list of trusted root CA certificates (PEM strings).
   * K-4 strict policy: `certChainOk` is `true` ONLY when the ordered certificate chain verifies
   * against an explicit trusted root CA store; self-signed or unknown-root chains return `false`.
   */
  trustedRootPems?: string[];
}

/**
 * Verifies embedded PKCS#7 / CMS digital signatures inside a PDF (`/AcroForm /Fields` with `/FT /Sig`).
 * Validates ByteRange document digest integrity, authenticated-attribute cryptographic signature,
 * and X.509 certificate validity / chain purely on-device.
 */
export async function verifyPdfSignatures(
  pdfBytes: Uint8Array | ArrayBuffer,
  options?: VerifyPdfSignaturesOptions
): Promise<SignatureVerificationResult[]> {
  const rawBytes = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  const [forge, pdfLib] = await Promise.all([loadForge(), import('pdf-lib')]);
  const {PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFHexString, PDFString} = pdfLib;
  const trustedCaStore =
    options?.trustedRootPems && options.trustedRootPems.length > 0
      ? forge.pki.createCaStore(options.trustedRootPems)
      : null;

  const doc = await PDFDocument.load(rawBytes, {ignoreEncryption: true});
  const acro = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (!acro) return [];
  const fieldsArr = acro.lookupMaybe(PDFName.of('Fields'), PDFArray);
  if (!fieldsArr) return [];

  const sigFields: Array<{name: string; sigDict: typeof acro}> = [];

  const collectFields = (arr: typeof fieldsArr, parentName = '', depth = 0) => {
    if (depth > 8) return;
    for (let i = 0; i < arr.size(); i++) {
      const fieldDict = arr.lookupMaybe(i, PDFDict);
      if (!fieldDict) continue;
      const localName = decodePdfDictText(fieldDict.lookup(PDFName.of('T')), PDFHexString, PDFString);
      const fullName = parentName && localName ? `${parentName}.${localName}` : localName || parentName || `Sig_${sigFields.length + 1}`;
      const ft = fieldDict.lookup(PDFName.of('FT'));
      const vDict = fieldDict.lookupMaybe(PDFName.of('V'), PDFDict);
      if (vDict && (ft === PDFName.of('Sig') || vDict.has(PDFName.of('ByteRange')))) {
        sigFields.push({name: fullName, sigDict: vDict});
      }
      const kids = fieldDict.lookupMaybe(PDFName.of('Kids'), PDFArray);
      if (kids) collectFields(kids, fullName, depth + 1);
    }
  };

  collectFields(fieldsArr);
  if (sigFields.length === 0) return [];

  const results: SignatureVerificationResult[] = [];
  const now = new Date();

  for (const {name, sigDict} of sigFields) {
    const reason = decodePdfDictText(sigDict.lookup(PDFName.of('Reason')), PDFHexString, PDFString) || undefined;
    const location = decodePdfDictText(sigDict.lookup(PDFName.of('Location')), PDFHexString, PDFString) || undefined;
    const pdfM = decodePdfDictText(sigDict.lookup(PDFName.of('M')), PDFHexString, PDFString);
    const fallbackSignerName = decodePdfDictText(sigDict.lookup(PDFName.of('Name')), PDFHexString, PDFString) || 'Unknown Signer';

    const brArr = sigDict.lookupMaybe(PDFName.of('ByteRange'), PDFArray);
    if (!brArr || brArr.size() < 4) {
      results.push({
        fieldName: name,
        signerCN: fallbackSignerName,
        issuerCN: 'Unknown',
        digestOk: false,
        signatureOk: false,
        certChainOk: false,
        expired: false,
        signedAt: pdfM ? formatIsoFromPdfDate(pdfM) : '',
        reason,
        location,
        digestAlgorithm: 'UNKNOWN',
        error: 'Missing or invalid /ByteRange.',
      });
      continue;
    }

    const brVals: number[] = [];
    for (let i = 0; i < 4; i++) {
      const n = brArr.lookupMaybe(i, PDFNumber);
      brVals.push(n ? n.asNumber() : -1);
    }
    const [a, b, c, d] = brVals;
    const byteRange: [number, number, number, number] = [a, b, c, d];
    if (a < 0 || b < 0 || c < a + b || d < 0 || c + d > rawBytes.length) {
      results.push({
        fieldName: name,
        signerCN: fallbackSignerName,
        issuerCN: 'Unknown',
        digestOk: false,
        signatureOk: false,
        certChainOk: false,
        expired: false,
        signedAt: pdfM ? formatIsoFromPdfDate(pdfM) : '',
        reason,
        location,
        digestAlgorithm: 'UNKNOWN',
        byteRange,
        error: 'ByteRange exceeds PDF file bounds.',
      });
      continue;
    }

    const contentsObj = sigDict.lookup(PDFName.of('Contents'));
    let derBinary = '';
    if (contentsObj instanceof PDFHexString) {
      const hex = contentsObj.asString().replace(/\s+/g, '');
      derBinary = forge.util.hexToBytes(hex);
    } else if (contentsObj instanceof PDFString) {
      derBinary = contentsObj.asString();
    }

    if (!derBinary) {
      results.push({
        fieldName: name,
        signerCN: fallbackSignerName,
        issuerCN: 'Unknown',
        digestOk: false,
        signatureOk: false,
        certChainOk: false,
        expired: false,
        signedAt: pdfM ? formatIsoFromPdfDate(pdfM) : '',
        reason,
        location,
        digestAlgorithm: 'UNKNOWN',
        byteRange,
        error: 'Missing /Contents CMS signature payload.',
      });
      continue;
    }

    try {
      // Slice exact DER TLV envelope to discard trailing 0x00 placeholder padding in /Contents
      let exactDer = derBinary;
      if (derBinary.length >= 4 && derBinary.charCodeAt(0) === 0x30) {
        const lenByte = derBinary.charCodeAt(1);
        let totalLen = 0;
        if ((lenByte & 0x80) === 0) {
          totalLen = 2 + lenByte;
        } else {
          const numOctets = lenByte & 0x7f;
          if (numOctets > 0 && numOctets <= 4 && derBinary.length >= 2 + numOctets) {
            let bodyLen = 0;
            for (let k = 0; k < numOctets; k++) {
              bodyLen = (bodyLen << 8) | derBinary.charCodeAt(2 + k);
            }
            totalLen = 2 + numOctets + bodyLen;
          }
        }
        if (totalLen > 0 && totalLen <= derBinary.length) {
          exactDer = derBinary.slice(0, totalLen);
        }
      }
      const asn1 = forge.asn1.fromDer(exactDer);
      const p7 = forge.pkcs7.messageFromAsn1(asn1) as unknown as {
        certificates?: import('node-forge').pki.Certificate[];
        rawCapture?: {
          digestAlgorithm?: string;
          authenticatedAttributes?: import('node-forge').asn1.Asn1[];
          signature?: string;
          serial?: string;
        };
      };

      const certs = p7.certificates || [];
      const rawCapture = p7.rawCapture || {};

      // Identify digest algorithm
      let digestAlg: 'SHA-256' | 'SHA-1' | 'SHA-384' | 'SHA-512' = 'SHA-256';
      if (rawCapture.digestAlgorithm) {
        const oid = forge.asn1.derToOid(rawCapture.digestAlgorithm);
        if (oid === forge.pki.oids.sha1) digestAlg = 'SHA-1';
        else if (oid === forge.pki.oids.sha384) digestAlg = 'SHA-384';
        else if (oid === forge.pki.oids.sha512) digestAlg = 'SHA-512';
        else digestAlg = 'SHA-256';
      }

      // Build signed payload from ByteRange [a..a+b) + [c..c+d)
      const signedPayload = new Uint8Array(b + d);
      signedPayload.set(rawBytes.subarray(a, a + b), 0);
      signedPayload.set(rawBytes.subarray(c, c + d), b);
      const computedDigestHex = await computeDigestHex(forge, signedPayload, digestAlg);

      // Extract messageDigest & signingTime from authenticatedAttributes
      let expectedDigestHex = '';
      let attrSigningTime = '';
      const authAttrs = rawCapture.authenticatedAttributes || [];
      for (const attr of authAttrs) {
        const seq = Array.isArray(attr.value) ? (attr.value as import('node-forge').asn1.Asn1[]) : [];
        if (seq.length < 2) continue;
        const attrOid = forge.asn1.derToOid(String(seq[0].value || ''));
        const setVals = Array.isArray(seq[1].value) ? (seq[1].value as import('node-forge').asn1.Asn1[]) : [];
        if (attrOid === forge.pki.oids.messageDigest && setVals[0]) {
          expectedDigestHex = forge.util.bytesToHex(String(setVals[0].value || '')).toLowerCase();
        } else if (attrOid === forge.pki.oids.signingTime && setVals[0]) {
          attrSigningTime = String(setVals[0].value || '');
        }
      }

      const digestOk = expectedDigestHex.length > 0 && computedDigestHex === expectedDigestHex;

      // Match leaf certificate by signer serial or first non-CA cert
      const signerSerialHex = rawCapture.serial
        ? forge.util.bytesToHex(rawCapture.serial).replace(/^0+/, '').toLowerCase()
        : '';
      let leafCert = certs.find(
        (cert) =>
          signerSerialHex &&
          (cert.serialNumber || '').replace(/^0+/, '').toLowerCase() === signerSerialHex
      );
      if (!leafCert) {
        leafCert =
          certs.find((cert) => {
            const bc = cert.getExtension('basicConstraints') as {cA?: boolean} | null;
            return !bc?.cA;
          }) || certs[0];
      }

      // Verify cryptographic RSA signature over authenticatedAttributes SET when possible
      let signatureOk = digestOk;
      if (leafCert && rawCapture.signature && authAttrs.length > 0) {
        try {
          const attrSetAsn1 = forge.asn1.create(
            forge.asn1.Class.UNIVERSAL,
            forge.asn1.Type.SET,
            true,
            authAttrs
          );
          const attrDer = forge.asn1.toDer(attrSetAsn1).getBytes();
          const md =
            digestAlg === 'SHA-1'
              ? forge.md.sha1.create()
              : digestAlg === 'SHA-384'
                ? forge.md.sha384.create()
                : digestAlg === 'SHA-512'
                  ? forge.md.sha512.create()
                  : forge.md.sha256.create();
          md.update(attrDer, 'raw');
          const pubKey = leafCert.publicKey as import('node-forge').pki.rsa.PublicKey;
          if (pubKey && typeof pubKey.verify === 'function') {
            signatureOk = pubKey.verify(md.digest().getBytes(), rawCapture.signature);
          }
        } catch {
          signatureOk = false;
        }
      }

      // K-4: Strict X.509 chain verification.
      // Never trust the PDF's own untrusted embedded certificates as a CA store.
      // Order leaf -> intermediate(s) -> root and verify ONLY against an explicit trusted root store;
      // self-signed or unknown-root certificates strictly return certChainOk = false.
      const expired = leafCert
        ? now < leafCert.validity.notBefore || now > leafCert.validity.notAfter
        : true;
      let certChainOk = false;
      if (leafCert && trustedCaStore) {
        try {
          const orderedChain: import('node-forge').pki.Certificate[] = [leafCert];
          const remaining = certs.filter((c) => c !== leafCert);
          let current = leafCert;
          while (remaining.length > 0) {
            const idx = remaining.findIndex((cand) => {
              try {
                return current.isIssuer(cand);
              } catch {
                return false;
              }
            });
            if (idx < 0) break;
            const issuerCert = remaining.splice(idx, 1)[0];
            orderedChain.push(issuerCert);
            current = issuerCert;
          }
          certChainOk = Boolean(forge.pki.verifyCertificateChain(trustedCaStore, orderedChain));
        } catch {
          certChainOk = false;
        }
      }

      const cnVal = leafCert?.subject.getField('CN')?.value;
      const issuerVal = leafCert?.issuer.getField('CN')?.value;
      const signerCN = decodeForgeString(forge, cnVal, fallbackSignerName);
      const issuerCN = decodeForgeString(forge, issuerVal, 'Self-Signed');

      results.push({
        fieldName: name,
        signerCN,
        issuerCN,
        digestOk,
        signatureOk: digestOk && signatureOk,
        certChainOk,
        expired,
        signedAt: pdfM ? formatIsoFromPdfDate(pdfM) : attrSigningTime,
        reason,
        location,
        digestAlgorithm: digestAlg,
        byteRange,
      });
    } catch (err) {
      results.push({
        fieldName: name,
        signerCN: fallbackSignerName,
        issuerCN: 'Unknown',
        digestOk: false,
        signatureOk: false,
        certChainOk: false,
        expired: false,
        signedAt: pdfM ? formatIsoFromPdfDate(pdfM) : '',
        reason,
        location,
        digestAlgorithm: 'UNKNOWN',
        byteRange,
        error: err instanceof Error ? err.message : 'Failed to parse PKCS#7 signature.',
      });
    }
  }

  return results;
}
