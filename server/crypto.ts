import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./db.js";

let cachedKey: Buffer | null = null;
let cachedKeySource: string | null = null;

const KNOWN_PLACEHOLDER_KEYS = new Set([
  "replace-with-32-byte-random-secret-key",
  "changeme",
  "placeholder",
]);

export function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.RENDER === "true" ||
    process.env.BRIEFREADY_CLOUD_DEPLOYMENT === "true"
  );
}

/**
 * Validates BRIEFREADY_ENCRYPTION_KEY in production so startup fails immediately
 * instead of generating an ephemeral .master.key on container disk.
 */
export function validateEncryptionKeyConfig(): void {
  const envKey = (process.env.BRIEFREADY_ENCRYPTION_KEY || "").trim();
  const inProd = isProductionRuntime();

  if (envKey.length >= 32 && !KNOWN_PLACEHOLDER_KEYS.has(envKey.toLowerCase())) {
    return;
  }

  if (inProd) {
    if (!envKey) {
      throw new Error(
        "Missing BRIEFREADY_ENCRYPTION_KEY: production requires a secret key of at least 32 characters."
      );
    }
    if (KNOWN_PLACEHOLDER_KEYS.has(envKey.toLowerCase())) {
      throw new Error(
        "Invalid BRIEFREADY_ENCRYPTION_KEY: replace the example placeholder with a real random secret of at least 32 characters."
      );
    }
    throw new Error(
      "Invalid BRIEFREADY_ENCRYPTION_KEY: production requires at least 32 characters."
    );
  }
}

function getMasterKey(): Buffer {
  const envKey = (process.env.BRIEFREADY_ENCRYPTION_KEY || "").trim();
  if (envKey.length >= 32 && !KNOWN_PLACEHOLDER_KEYS.has(envKey.toLowerCase())) {
    if (cachedKey && cachedKeySource === `env:${envKey}`) {
      return cachedKey;
    }
    cachedKey = crypto.createHash("sha256").update(envKey).digest();
    cachedKeySource = `env:${envKey}`;
    return cachedKey;
  }

  validateEncryptionKeyConfig();

  if (cachedKey && cachedKeySource === "file") {
    return cachedKey;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const keyFile = path.join(DATA_DIR, ".master.key");
  if (fs.existsSync(keyFile)) {
    const hex = fs.readFileSync(keyFile, "utf8").trim();
    cachedKey = Buffer.from(hex, "hex");
    cachedKeySource = "file";
    return cachedKey;
  }

  const generated = crypto.randomBytes(32);
  fs.writeFileSync(keyFile, generated.toString("hex"), { mode: 0o600 });
  cachedKey = generated;
  cachedKeySource = "file";
  return cachedKey;
}

export function resetMasterKeyCacheForTest(): void {
  cachedKey = null;
  cachedKeySource = null;
}

export function encryptSecret(plaintext: string): {
  encrypted: string;
  iv: string;
  authTag: string;
} {
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return {
    encrypted: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
  };
}

export function decryptSecret(
  encryptedB64: string,
  ivB64: string,
  authTagB64: string
): string {
  const key = getMasterKey();
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64")
  );
  decipher.setAuthTag(Buffer.from(authTagB64, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
