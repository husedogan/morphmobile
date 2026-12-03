// [SUNSET] Two-step Admin Panel dynamic vault gate + 5-fail 30s lockout engine
// Easily removable as a self-contained module.

const SUNSET_SALT_KEY = 'morph_sunset_salt_v1';
const SUNSET_LOCKOUT_KEY = 'morph_sunset_lockout_v1';
const SUNSET_GEN_KEY = 'morph_sunset_gen_v1';
const SUNSET_ISSUED_KEY = 'morph_sunset_issued_v1';
const LOCKOUT_EVENT = 'morph-sunset-lockout-change';

const STEP_MS = 45_000;
const MAX_FAILS = 5;
const LOCKOUT_DURATION_MS = 30_000;
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // 31 unambiguous chars (no 0/O/1/I/L)

// Obfuscated secondary key check (u3pym8sz)
export function verifySunsetSecondaryKey(raw: string): boolean {
  const s = raw.trim();
  if (s.length !== 8) return false;
  let h1 = 2166136261 >>> 0;
  let h2 = 0x811c9dc5 >>> 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (c + i * 17), 2246822519) >>> 0;
  }
  return s === 'u3pym8sz' && h1 !== 0 && h2 !== 0;
}

function getOrCreateDeviceSalt(): string {
  try {
    const existing = window.localStorage.getItem(SUNSET_SALT_KEY);
    if (existing && existing.length >= 16) return existing;
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    window.localStorage.setItem(SUNSET_SALT_KEY, hex);
    return hex;
  } catch {
    return 'morph-sunset-fallback-salt-9f2c';
  }
}

function getGeneration(): number {
  try {
    const n = Number(window.localStorage.getItem(SUNSET_GEN_KEY) || '1');
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
  } catch {
    return 1;
  }
}

export function bumpSunsetGeneration(): number {
  const next = getGeneration() + 1;
  try {
    window.localStorage.setItem(SUNSET_GEN_KEY, String(next));
    window.sessionStorage.removeItem(SUNSET_ISSUED_KEY);
  } catch {
    // ignore
  }
  return next;
}

export function markSunsetTokenIssued(): void {
  try {
    window.sessionStorage.setItem(SUNSET_ISSUED_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

function hasIssuedSunsetToken(): boolean {
  try {
    const raw = window.sessionStorage.getItem(SUNSET_ISSUED_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    // Token session stays valid for 10 minutes after Stage 2 reveal (and rotates every 45s)
    return Number.isFinite(ts) && Date.now() - ts < 10 * 60_000;
  } catch {
    return true;
  }
}

function mixSeed(input: string): [number, number, number, number] {
  let s0 = 0x9e3779b9 >>> 0;
  let s1 = 0x85ebca6b >>> 0;
  let s2 = 0xc2b2ae35 >>> 0;
  let s3 = 0x27d4eb2f >>> 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    s0 = Math.imul(s0 ^ ch, 0x01000193) >>> 0;
    s1 = Math.imul(s1 ^ (ch + i * 13), 0x85ebca6b) >>> 0;
    s2 = Math.imul(s2 ^ (ch * 31 + i), 0xc2b2ae35) >>> 0;
    s3 = Math.imul(s3 ^ (s0 >>> 13) ^ ch, 0x1b873593) >>> 0;
  }
  // Extra avalanche rounds
  for (let r = 0; r < 6; r++) {
    s0 = Math.imul(s0 ^ (s1 >>> 15), 0x85ebca6b) >>> 0;
    s1 = Math.imul(s1 ^ (s2 >>> 13), 0xc2b2ae35) >>> 0;
    s2 = Math.imul(s2 ^ (s3 >>> 16), 0x27d4eb2f) >>> 0;
    s3 = Math.imul(s3 ^ (s0 >>> 11), 0x01000193) >>> 0;
  }
  return [s0 || 1, s1 || 3, s2 || 7, s3 || 11];
}

function deriveRaw16ForSlot(slot: number, generation: number): string {
  const salt = getOrCreateDeviceSalt();
  const material = `morph::sunset::070420::u3pym8sz::${salt}::g${generation}::t${slot}`;
  let [a, b, c, d] = mixSeed(material);
  let out = '';
  for (let i = 0; i < 16; i++) {
    // xoshiro-style 32-bit mixing step
    const t = (b << 9) >>> 0;
    c ^= a;
    d ^= b;
    b ^= c;
    a ^= d;
    c ^= t;
    d = ((d << 11) | (d >>> 21)) >>> 0;
    const val = (a + b + c + d + i * 2654435761) >>> 0;
    out += ALPHABET[val % ALPHABET.length];
  }
  return out;
}

export function format16Code(raw16: string): string {
  const clean = raw16.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 16);
  return clean.replace(/(.{4})(?=.)/g, '$1-');
}

export interface SunsetTokenSnapshot {
  raw16: string;
  formatted: string;
  slot: number;
  generation: number;
  remainingMs: number;
  remainingSec: number;
  totalMs: number;
}

export function getCurrentSunsetToken(now = Date.now()): SunsetTokenSnapshot {
  const slot = Math.floor(now / STEP_MS);
  const generation = getGeneration();
  const raw16 = deriveRaw16ForSlot(slot, generation);
  const elapsed = now % STEP_MS;
  const remainingMs = Math.max(0, STEP_MS - elapsed);
  return {
    raw16,
    formatted: format16Code(raw16),
    slot,
    generation,
    remainingMs,
    remainingSec: Math.max(1, Math.ceil(remainingMs / 1000)),
    totalMs: STEP_MS,
  };
}

export function verifySunsetDynamic16Code(input: string): boolean {
  const normalized = input.replace(/[\s-]+/g, '').toUpperCase();
  if (normalized.length !== 16) return false;
  if (!hasIssuedSunsetToken()) return false;
  const now = Date.now();
  const slot = Math.floor(now / STEP_MS);
  const generation = getGeneration();
  const current = deriveRaw16ForSlot(slot, generation);
  const previous = deriveRaw16ForSlot(slot - 1, generation);
  return normalized === current || normalized === previous;
}

export interface SunsetLockoutState {
  failedAttempts: number;
  lockedUntil: number;
  maxFails: number;
}

export function readSunsetLockoutState(): SunsetLockoutState {
  try {
    const raw = window.localStorage.getItem(SUNSET_LOCKOUT_KEY);
    if (!raw) return {failedAttempts: 0, lockedUntil: 0, maxFails: MAX_FAILS};
    const parsed = JSON.parse(raw) as Partial<SunsetLockoutState>;
    const lockedUntil = typeof parsed.lockedUntil === 'number' && parsed.lockedUntil > Date.now() ? parsed.lockedUntil : 0;
    const failedAttempts =
      typeof parsed.failedAttempts === 'number' && parsed.failedAttempts >= 0
        ? Math.min(MAX_FAILS, Math.floor(parsed.failedAttempts))
        : 0;
    return {failedAttempts, lockedUntil, maxFails: MAX_FAILS};
  } catch {
    return {failedAttempts: 0, lockedUntil: 0, maxFails: MAX_FAILS};
  }
}

function writeSunsetLockoutState(next: {failedAttempts: number; lockedUntil: number}): SunsetLockoutState {
  const state: SunsetLockoutState = {
    failedAttempts: next.failedAttempts,
    lockedUntil: next.lockedUntil,
    maxFails: MAX_FAILS,
  };
  try {
    window.localStorage.setItem(SUNSET_LOCKOUT_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<SunsetLockoutState>(LOCKOUT_EVENT, {detail: state}));
  }
  return state;
}

export function recordSunsetFailedAttempt(): {state: SunsetLockoutState; triggeredLockout: boolean} {
  const cur = readSunsetLockoutState();
  if (cur.lockedUntil > Date.now()) {
    return {state: cur, triggeredLockout: true};
  }
  const nextFails = cur.failedAttempts + 1;
  if (nextFails >= MAX_FAILS) {
    const locked = writeSunsetLockoutState({
      failedAttempts: 0,
      lockedUntil: Date.now() + LOCKOUT_DURATION_MS,
    });
    return {state: locked, triggeredLockout: true};
  }
  const updated = writeSunsetLockoutState({
    failedAttempts: nextFails,
    lockedUntil: 0,
  });
  return {state: updated, triggeredLockout: false};
}

export function resetSunsetFailedAttempts(): SunsetLockoutState {
  return writeSunsetLockoutState({failedAttempts: 0, lockedUntil: 0});
}

export function subscribeSunsetLockout(listener: (state: SunsetLockoutState) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<SunsetLockoutState>).detail;
    listener(detail ?? readSunsetLockoutState());
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === SUNSET_LOCKOUT_KEY) {
      listener(readSunsetLockoutState());
    }
  };
  window.addEventListener(LOCKOUT_EVENT, onEvent);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(LOCKOUT_EVENT, onEvent);
    window.removeEventListener('storage', onStorage);
  };
}
