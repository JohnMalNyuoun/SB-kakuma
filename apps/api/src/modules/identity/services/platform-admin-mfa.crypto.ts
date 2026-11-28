import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual
} from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;

function decodeBase64Url(value: string): Buffer | undefined {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return undefined;
  }
  const decoded = Buffer.from(value, "base64url");
  return decoded.toString("base64url") === value ? decoded : undefined;
}

export function generateTotpSecret(): string {
  const bytes = randomBytes(20);
  let bits = 0;
  let value = 0;
  let encoded = "";

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      encoded += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    encoded += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return encoded;
}

function decodeBase32(value: string): Buffer | undefined {
  const normalized = value.replace(/[\s=-]/g, "").toUpperCase();
  if (
    normalized.length < 16 ||
    !/^[A-Z2-7]+$/.test(normalized)
  ) {
    return undefined;
  }

  let bits = 0;
  let buffer = 0;
  const bytes: number[] = [];
  for (const character of normalized) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index < 0) {
      return undefined;
    }
    buffer = (buffer << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function encryptTotpSecret(secret: string, key: Uint8Array): string {
  if (key.byteLength !== 32) {
    throw new Error("Platform Admin MFA encryption key is invalid.");
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final()
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url")
  ].join(".");
}

export function decryptTotpSecret(
  encryptedSecret: string,
  key: Uint8Array
): string {
  if (key.byteLength !== 32) {
    throw new Error("Platform Admin MFA encryption key is invalid.");
  }
  const [version, ivValue, tagValue, ciphertextValue] =
    encryptedSecret.split(".");
  if (
    version !== "v1" ||
    !ivValue ||
    !tagValue ||
    !ciphertextValue
  ) {
    throw new Error("Stored Platform Admin MFA data is invalid.");
  }

  const iv = decodeBase64Url(ivValue);
  const tag = decodeBase64Url(tagValue);
  const ciphertext = decodeBase64Url(ciphertextValue);
  if (
    !iv ||
    iv.byteLength !== 12 ||
    !tag ||
    tag.byteLength !== 16 ||
    !ciphertext
  ) {
    throw new Error("Stored Platform Admin MFA data is invalid.");
  }

  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final()
    ]).toString("utf8");
  } catch {
    throw new Error("Stored Platform Admin MFA data cannot be decrypted.");
  }
}

function createTotp(secret: string, step: number): string | undefined {
  const secretBytes = decodeBase32(secret);
  if (!secretBytes || !Number.isSafeInteger(step) || step < 0) {
    return undefined;
  }

  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", secretBytes).update(counter).digest();
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    (((digest[offset + 1] ?? 0) & 0xff) << 16) |
    (((digest[offset + 2] ?? 0) & 0xff) << 8) |
    ((digest[offset + 3] ?? 0) & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

export function createTotpCode(secret: string, now: Date): string | undefined {
  const step = Math.floor(now.getTime() / 1000 / TOTP_PERIOD_SECONDS);
  return createTotp(secret, step);
}

export function verifyTotpCode(
  secret: string,
  code: string,
  now: Date
): number | undefined {
  if (!/^\d{6}$/.test(code)) {
    return undefined;
  }

  const currentStep = Math.floor(
    now.getTime() / 1000 / TOTP_PERIOD_SECONDS
  );
  const supplied = Buffer.from(code);
  for (const step of [currentStep - 1, currentStep, currentStep + 1]) {
    const expectedCode = createTotp(secret, step);
    if (
      expectedCode &&
      timingSafeEqual(supplied, Buffer.from(expectedCode))
    ) {
      return step;
    }
  }
  return undefined;
}

export function createRecoveryCode(): string {
  return randomBytes(10).toString("base64url").toUpperCase();
}

export function hashRecoveryCode(
  code: string,
  key: Uint8Array
): string {
  const normalized = code.replace(/[\s-]/g, "").toUpperCase();
  return createHmac("sha256", key).update(normalized).digest("hex");
}

export function createAuthenticatorUri(
  email: string,
  secret: string
): string {
  const label = encodeURIComponent(`SkillBridge:${email}`);
  const parameters = new URLSearchParams({
    secret,
    issuer: "SkillBridge",
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS)
  });
  return `otpauth://totp/${label}?${parameters.toString()}`;
}
