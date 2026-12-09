import path from "node:path";

const parsePositiveInt = (value: string | undefined, fallback: number): number => {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? "development",
  PORT: parsePositiveInt(process.env.PORT, 5000),
  FRONTEND_URL: process.env.FRONTEND_URL ?? "http://localhost:3000",
  SESSION_TTL_HOURS: parsePositiveInt(process.env.SESSION_TTL_HOURS, 24),
  INVITE_TTL_HOURS: parsePositiveInt(process.env.INVITE_TTL_HOURS, 48),
  LOGIN_MAX_ATTEMPTS: parsePositiveInt(process.env.LOGIN_MAX_ATTEMPTS, 5),
  LOGIN_LOCKOUT_MINUTES: parsePositiveInt(process.env.LOGIN_LOCKOUT_MINUTES, 15),
  COOKIE_SECURE:
    process.env.COOKIE_SECURE === "true" ||
    process.env.NODE_ENV === "production",
  STORAGE_ROOT_DIR: path.resolve(
    process.cwd(),
    process.env.STORAGE_ROOT_DIR ?? "./storage",
  ),
  MAX_UPLOAD_BYTES:
    parsePositiveInt(process.env.MAX_UPLOAD_MB, 10) * 1024 * 1024,
  BLOCKCHAIN_ENABLED: process.env.BLOCKCHAIN_ENABLED === "true",
  BLOCKCHAIN_RPC_URL:
    process.env.BLOCKCHAIN_RPC_URL ?? "http://127.0.0.1:8545",
  EHR_REGISTRY_ADDRESS: process.env.EHR_REGISTRY_ADDRESS ?? "",
  BLOCKCHAIN_SIGNER_PRIVATE_KEY:
    process.env.BLOCKCHAIN_SIGNER_PRIVATE_KEY ?? "",
  EMAIL_WEBHOOK_URL: process.env.EMAIL_WEBHOOK_URL ?? "",
} as const;

export function getStorageConfig() {
  const driver =
    process.env.STORAGE_DRIVER === "ipfs" ? ("ipfs" as const) : ("local" as const);
  const ipfsProvider =
    process.env.IPFS_PROVIDER === "pinata"
      ? ("pinata" as const)
      : ("kubo" as const);

  return {
    driver,
    ipfsProvider,
    ipfsApiUrl: (
      process.env.IPFS_API_URL ?? "http://127.0.0.1:5001"
    ).replace(/\/+$/, ""),
    ipfsApiAuth: process.env.IPFS_API_AUTH ?? "",
    ipfsGatewayUrl: (
      process.env.IPFS_GATEWAY_URL ?? "https://gateway.pinata.cloud/ipfs"
    ).replace(/\/+$/, ""),
    pinataJwt: process.env.PINATA_JWT ?? "",
  };
}

export function getFileEncryptionKey(): Buffer {
  const hex = process.env.FILE_ENCRYPTION_KEY;
  if (!hex || !/^[a-fA-F0-9]{64}$/.test(hex)) {
    throw new Error(
      "FILE_ENCRYPTION_KEY must be configured as a 64-character hex string (32 bytes).",
    );
  }
  return Buffer.from(hex, "hex");
}

export function validateProductionConfig(): void {
  if (env.NODE_ENV !== "production") return;

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required in production.");
  }
  getFileEncryptionKey();
  if (!env.COOKIE_SECURE) {
    throw new Error("COOKIE_SECURE must be true in production.");
  }
  if (!env.FRONTEND_URL.startsWith("https://")) {
    throw new Error("FRONTEND_URL must use HTTPS in production.");
  }

  const storage = getStorageConfig();
  if (
    storage.driver === "ipfs" &&
    storage.ipfsProvider === "pinata" &&
    !storage.pinataJwt
  ) {
    throw new Error(
      "PINATA_JWT is required when STORAGE_DRIVER=ipfs and IPFS_PROVIDER=pinata.",
    );
  }
}
