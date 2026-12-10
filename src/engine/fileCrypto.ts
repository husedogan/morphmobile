/**
 * Offline Web Crypto AES-256-GCM File Vault (.morphlock)
 * Binary format (v1):
 *   [0..7]   Magic ASCII "MRPHL01\0" (8 bytes)
 *   [8..23]  Random PBKDF2 salt (16 bytes)
 *   [24..35] Random AES-GCM IV (12 bytes)
 *   [36..39] PBKDF2 iterations uint32 BE (210000)
 *   [40..]   AES-256-GCM ciphertext + 16-byte auth tag of payload:
 *              [0..3]  metadata JSON byte length (uint32 BE)
 *              [4..4+M-1] UTF-8 JSON { name, mime, size, createdAt }
 *              [4+M..] original raw file bytes
 */

const MAGIC = new Uint8Array([0x4d, 0x52, 0x50, 0x48, 0x4c, 0x30, 0x31, 0x00]); // "MRPHL01\0"
const HEADER_LEN = 8 + 16 + 12 + 4;
const PBKDF2_ITERATIONS = 210_000;

export function isMorphLockFileName(name: string): boolean {
  return /\.morphlock$/i.test(name.trim());
}

async function deriveAesKey(password: string, salt: Uint8Array, iterations: number, usage: KeyUsage[]): Promise<CryptoKey> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API bu ortamda kullanılamıyor (HTTPS/localhost gerekli).');
  }
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const saltBuf = new Uint8Array(salt).buffer as ArrayBuffer;
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuf,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    {name: 'AES-GCM', length: 256},
    false,
    usage
  );
}

export async function encryptFileToMorphLock(
  file: Blob,
  originalName: string,
  originalMime: string,
  password: string
): Promise<{name: string; blob: Blob}> {
  if (!password || password.length < 6) {
    throw new Error('Şifreleme parolası en az 6 karakter olmalıdır.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt, PBKDF2_ITERATIONS, ['encrypt']);

  const metaJson = new TextEncoder().encode(
    JSON.stringify({
      name: originalName,
      mime: originalMime || 'application/octet-stream',
      size: file.size,
      createdAt: Date.now(),
    })
  );
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const plaintext = new Uint8Array(4 + metaJson.byteLength + rawBytes.byteLength);
  new DataView(plaintext.buffer).setUint32(0, metaJson.byteLength, false);
  plaintext.set(metaJson, 4);
  plaintext.set(rawBytes, 4 + metaJson.byteLength);

  const cipherBuf = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, plaintext);
  const cipherBytes = new Uint8Array(cipherBuf);

  const out = new Uint8Array(HEADER_LEN + cipherBytes.byteLength);
  out.set(MAGIC, 0);
  out.set(salt, 8);
  out.set(iv, 24);
  new DataView(out.buffer).setUint32(36, PBKDF2_ITERATIONS, false);
  out.set(cipherBytes, HEADER_LEN);

  const outName = originalName.endsWith('.morphlock') ? originalName : `${originalName}.morphlock`;
  return {
    name: outName,
    blob: new Blob([out], {type: 'application/octet-stream'}),
  };
}

export async function decryptMorphLockFile(
  file: Blob,
  fallbackName: string,
  password: string
): Promise<{name: string; mime: string; blob: Blob}> {
  if (!password) {
    throw new Error('Şifre çözmek için parolayı girin.');
  }
  const all = new Uint8Array(await file.arrayBuffer());
  if (all.byteLength <= HEADER_LEN + 20) {
    throw new Error('Geçersiz veya bozuk .morphlock dosyası.');
  }
  for (let i = 0; i < MAGIC.length; i++) {
    if (all[i] !== MAGIC[i]) {
      throw new Error('Bu dosya Morph (.morphlock) AES-256-GCM biçiminde değil.');
    }
  }
  const salt = all.slice(8, 24);
  const iv = all.slice(24, 36);
  const iterations = new DataView(all.buffer, all.byteOffset, all.byteLength).getUint32(36, false);
  const safeIters = Math.max(10_000, Math.min(1_000_000, iterations || PBKDF2_ITERATIONS));
  const cipherBytes = all.slice(HEADER_LEN);

  const key = await deriveAesKey(password, salt, safeIters, ['decrypt']);
  let plainBuf: ArrayBuffer;
  try {
    plainBuf = await crypto.subtle.decrypt({name: 'AES-GCM', iv}, key, cipherBytes);
  } catch {
    throw new Error('Parola yanlış veya dosya bütünlüğü bozulmuş.');
  }

  const plain = new Uint8Array(plainBuf);
  if (plain.byteLength < 4) {
    throw new Error('Çözülen içerik okunamadı.');
  }
  const metaLen = new DataView(plain.buffer, plain.byteOffset, plain.byteLength).getUint32(0, false);
  if (metaLen <= 0 || 4 + metaLen > plain.byteLength) {
    throw new Error('Dosya üst verisi bozuk.');
  }
  const metaText = new TextDecoder().decode(plain.slice(4, 4 + metaLen));
  const meta = JSON.parse(metaText) as {name?: string; mime?: string};
  const payload = plain.slice(4 + metaLen);
  const restoredName = (meta.name || fallbackName.replace(/\.morphlock$/i, '') || 'decrypted.bin').trim();
  const restoredMime = meta.mime || 'application/octet-stream';

  return {
    name: restoredName,
    mime: restoredMime,
    blob: new Blob([payload], {type: restoredMime}),
  };
}
