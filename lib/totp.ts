import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import QRCode from "qrcode";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;

function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

function computeTotpAtCounter(secretKey: Buffer, counter: number): string {
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const hmac = createHmac("sha1", secretKey).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 10 ** TOTP_DIGITS;
  return String(otp).padStart(TOTP_DIGITS, "0");
}

export function verifyTotpCode(secretBase32: string, rawCode: string, window = 1): boolean {
  const code = rawCode.replace(/\s|-/g, "");
  if (!/^\d{6}$/.test(code)) return false;

  const key = base32Decode(secretBase32);
  if (key.length === 0) return false;

  const currentCounter = Math.floor(Date.now() / 1000 / TOTP_STEP_SECONDS);
  const codeBuf = Buffer.from(code, "utf8");

  for (let delta = -window; delta <= window; delta++) {
    const expected = computeTotpAtCounter(key, currentCounter + delta);
    const expectedBuf = Buffer.from(expected, "utf8");
    if (expectedBuf.length === codeBuf.length && timingSafeEqual(expectedBuf, codeBuf)) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(email: string, secretBase32: string, issuer = "EduFlex"): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const encIssuer = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encIssuer}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_STEP_SECONDS}`;
}

export async function generateTotpQrDataUrl(otpAuthUri: string): Promise<string> {
  return QRCode.toDataURL(otpAuthUri, {
    width: 220,
    margin: 2,
    errorCorrectionLevel: "M",
  });
}

function getPrimaryEncryptionKey(): Buffer {
  const seed =
    process.env.MFA_ENCRYPTION_KEY ||
    process.env.BETTER_AUTH_SECRET ||
    process.env.DATABASE_URL ||
    "eduflex-dev-mfa-fallback-key";
  return createHash("sha256").update(seed).digest();
}

function getLegacyEncryptionKey(): Buffer | null {
  if (!process.env.MFA_ENCRYPTION_KEY) return null;
  const legacySeed =
    process.env.BETTER_AUTH_SECRET ||
    process.env.DATABASE_URL ||
    "eduflex-dev-mfa-fallback-key";
  return createHash("sha256").update(legacySeed).digest();
}

export function encryptTotpSecret(secretBase32: string): string {
  const key = getPrimaryEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(secretBase32, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
}

function decryptWithKey(payload: string, key: Buffer): string {
  const parts = payload.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted TOTP secret payload.");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function decryptTotpSecret(payload: string): string {
  try {
    return decryptWithKey(payload, getPrimaryEncryptionKey());
  } catch (primaryErr) {
    // Graceful rotation: if MFA_ENCRYPTION_KEY was added after existing users enrolled, fall back to legacy derived key
    const legacyKey = getLegacyEncryptionKey();
    if (legacyKey) {
      return decryptWithKey(payload, legacyKey);
    }
    throw primaryErr;
  }
}

export function generateBackupCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = randomBytes(4).toString("hex").toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export function hashBackupCode(rawCode: string): string {
  const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return createHash("sha256").update(`eduflex-mfa-backup:${normalized}`).digest("hex");
}

export function consumeBackupCode(
  storedHashes: unknown,
  rawCode: string
): { matched: boolean; remainingHashes: string[] } {
  const list = Array.isArray(storedHashes)
    ? storedHashes.filter((h): h is string => typeof h === "string")
    : [];
  if (list.length === 0) return { matched: false, remainingHashes: list };

  const targetHash = hashBackupCode(rawCode);
  const targetBuf = Buffer.from(targetHash, "hex");
  let matchIndex = -1;

  for (let i = 0; i < list.length; i++) {
    try {
      const candidateBuf = Buffer.from(list[i], "hex");
      if (candidateBuf.length === targetBuf.length && timingSafeEqual(candidateBuf, targetBuf)) {
        matchIndex = i;
        break;
      }
    } catch {
      // ignore malformed hash entry
    }
  }

  if (matchIndex === -1) {
    return { matched: false, remainingHashes: list };
  }

  return {
    matched: true,
    remainingHashes: list.filter((_, idx) => idx !== matchIndex),
  };
}
