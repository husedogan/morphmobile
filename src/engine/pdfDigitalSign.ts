/**
 * [Roadmap PDF-10 + PDF-03] Lazy-loaded PKCS#12 (.p12/.pfx) cryptographic PDF signing
 * and PDF/A-2b XMP conformance metadata engine.
 *
 * - Dynamically imports `node-forge` and `pdf-lib` ONLY when invoked (0 KB initial load).
 * - Parses `.p12`/`.pfx` strictly in memory; passwords and private keys are never persisted.
 */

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
    commonName: String(cnAttr?.value ?? 'Unknown Signer'),
    issuer: String(issuerCnAttr?.value ?? 'Self-Signed'),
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

  const utf8Cn = forge.util.encodeUtf8(cn);
  const utf8Org = forge.util.encodeUtf8(org);
  const attrs = [
    {name: 'commonName', value: utf8Cn, valueTagClass: forge.asn1.Type.UTF8},
    {name: 'organizationName', value: utf8Org, valueTagClass: forge.asn1.Type.UTF8},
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

function findAsciiSequence(haystack: Uint8Array, needle: string): number {
  const nLen = needle.length;
  const nBytes = new Uint8Array(nLen);
  for (let i = 0; i < nLen; i++) nBytes[i] = needle.charCodeAt(i);

  outer: for (let i = 0; i <= haystack.length - nLen; i++) {
    for (let j = 0; j < nLen; j++) {
      if (haystack[i + j] !== nBytes[j]) continue outer;
    }
    return i;
  }
  return -1;
}

/**
 * Cryptographically signs a PDF with a detached PKCS#7 (CMS SHA-256) signature embedded in
 * an `/AcroForm` + `/Sig` dictionary (`/SubFilter /adbe.pkcs7.detached`).
 * Optionally embeds PDF/A-2b XMP conformance metadata (`PDF-03`).
 */
export async function signPdfWithPkcs12(
  pdfBytes: Uint8Array,
  p12Bytes: Uint8Array,
  password: string,
  options?: PdfSignOptions
): Promise<PdfSignResult> {
  const [forge, pdfLib] = await Promise.all([loadForge(), import('pdf-lib')]);
  const {PDFDocument, PDFName, PDFString, PDFHexString, PDFNumber, PDFArray} = pdfLib;

  const {certs, leafCert, privateKey, summary} = extractPkcs12Objects(forge, p12Bytes, password);
  if (!privateKey) {
    throw new Error('The provided PKCS#12 file does not contain a private signing key.');
  }

  const pdfDoc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  if (pdfDoc.getPageCount() === 0) {
    pdfDoc.addPage();
  }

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

  const firstPage = pdfDoc.getPage(0);
  const widgetDict = pdfDoc.context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Widget'),
    FT: PDFName.of('Sig'),
    Rect: [0, 0, 0, 0],
    V: sigRef,
    T: PDFString.of(`MorphSig_${Date.now()}`),
    F: PDFNumber.of(4),
    P: firstPage.ref,
  });
  const widgetRef = pdfDoc.context.register(widgetDict);

  // Attach widget annotation to page 0
  const existingAnnots = firstPage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (existingAnnots) {
    existingAnnots.push(widgetRef);
  } else {
    firstPage.node.set(PDFName.of('Annots'), pdfDoc.context.obj([widgetRef]));
  }

  // Attach AcroForm to catalog
  const existingAcro = pdfDoc.catalog.lookupMaybe(PDFName.of('AcroForm'), pdfLib.PDFDict);
  if (existingAcro) {
    const fields = existingAcro.lookupMaybe(PDFName.of('Fields'), PDFArray);
    if (fields) {
      fields.push(widgetRef);
    } else {
      existingAcro.set(PDFName.of('Fields'), pdfDoc.context.obj([widgetRef]));
    }
    existingAcro.set(PDFName.of('SigFlags'), PDFNumber.of(3));
  } else {
    const acroRef = pdfDoc.context.register(
      pdfDoc.context.obj({
        Fields: [widgetRef],
        SigFlags: PDFNumber.of(3),
      })
    );
    pdfDoc.catalog.set(PDFName.of('AcroForm'), acroRef);
  }

  const saved = new Uint8Array(await pdfDoc.save({useObjectStreams: false}));

  // Locate placeholder ByteRange and Contents hex block
  const byteRangeStart = findAsciiSequence(saved, BYTERANGE_PLACEHOLDER_TOKEN);
  if (byteRangeStart < 0) {
    throw new Error('Could not locate PDF /ByteRange placeholder.');
  }
  const contentsMarker = `<${zeroHex}>`;
  const contentsStart = findAsciiSequence(saved, contentsMarker);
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
