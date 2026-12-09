import crypto from "node:crypto";
import { getFileEncryptionKey } from "../config/env.js";

const AES_ALGORITHM = "aes-256-gcm";
const GCM_IV_LENGTH = 12;

export function computeSha256Hex(data: Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export function generateOpaqueBytes32Hex(): string {
  return `0x${crypto.randomBytes(32).toString("hex")}`;
}

export function encryptBufferAes256Gcm(plaintext: Buffer): {
  ciphertext: Buffer;
  ivHex: string;
  authTagHex: string;
} {
  const key = getFileEncryptionKey();
  const iv = crypto.randomBytes(GCM_IV_LENGTH);
  const cipher = crypto.createCipheriv(AES_ALGORITHM, key, iv);

  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext,
    ivHex: iv.toString("hex"),
    authTagHex: authTag.toString("hex"),
  };
}

export function decryptBufferAes256Gcm(
  ciphertext: Buffer,
  ivHex: string,
  authTagHex: string,
): Buffer {
  const key = getFileEncryptionKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");

  const decipher = crypto.createDecipheriv(AES_ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
