import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { env, getStorageConfig } from "../config/env.js";

export type StorageProviderKind = "LOCAL" | "IPFS_KUBO" | "IPFS_PINATA";

export interface StoredObjectResult {
  storageKey: string;
  provider: StorageProviderKind;
  ipfsCid: string | null;
}

export interface StorageProvider {
  putEncryptedObject(
    ciphertext: Buffer,
    hintKey?: string,
  ): Promise<StoredObjectResult>;
  getEncryptedObject(
    storageKey: string,
    providerHint?: string,
  ): Promise<Buffer>;
  deleteObject(storageKey: string, providerHint?: string): Promise<void>;
}

const CID_REGEX = /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{50,})$/;

function assertValidCid(cid: string): string {
  const trimmed = cid.trim();
  if (!CID_REGEX.test(trimmed)) {
    throw new Error("Invalid IPFS CID format");
  }
  return trimmed;
}

export class LocalEncryptedStorage implements StorageProvider {
  private readonly rootDir: string;

  constructor(rootDir = env.STORAGE_ROOT_DIR) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(storageKey: string): string {
    if (!/^[a-zA-Z0-9._-]+$/.test(storageKey)) {
      throw new Error("Invalid storage key format");
    }
    const targetPath = path.resolve(this.rootDir, storageKey);
    if (
      targetPath !== this.rootDir &&
      !targetPath.startsWith(`${this.rootDir}${path.sep}`)
    ) {
      throw new Error("Resolved storage path escapes root directory");
    }
    return targetPath;
  }

  async putEncryptedObject(
    ciphertext: Buffer,
    hintKey?: string,
  ): Promise<StoredObjectResult> {
    await fs.mkdir(this.rootDir, { recursive: true });
    const storageKey = hintKey ?? `${crypto.randomUUID()}.enc`;
    const filePath = this.resolveSafePath(storageKey);
    await fs.writeFile(filePath, ciphertext);
    return {
      storageKey,
      provider: "LOCAL",
      ipfsCid: null,
    };
  }

  async getEncryptedObject(storageKey: string): Promise<Buffer> {
    const filePath = this.resolveSafePath(storageKey);
    return fs.readFile(filePath);
  }

  async deleteObject(storageKey: string): Promise<void> {
    const filePath = this.resolveSafePath(storageKey);
    await fs.rm(filePath, { force: true });
  }
}

export class KuboIpfsStorage implements StorageProvider {
  private buildAuthHeaders(): Record<string, string> {
    const { ipfsApiAuth } = getStorageConfig();
    return ipfsApiAuth ? { Authorization: ipfsApiAuth } : {};
  }

  async putEncryptedObject(ciphertext: Buffer): Promise<StoredObjectResult> {
    const { ipfsApiUrl } = getStorageConfig();
    const formData = new FormData();
    const blob = new Blob([Uint8Array.from(ciphertext)], {
      type: "application/octet-stream",
    });
    formData.append("file", blob, `${crypto.randomUUID()}.enc`);

    const response = await fetch(`${ipfsApiUrl}/api/v0/add?pin=true`, {
      method: "POST",
      headers: this.buildAuthHeaders(),
      body: formData,
    });

    if (!response.ok) {
      throw new Error(
        `Kubo IPFS upload failed (${response.status} ${response.statusText})`,
      );
    }

    const payload = (await response.json()) as { Hash?: string };
    if (!payload.Hash) {
      throw new Error("Kubo IPFS response missing CID Hash");
    }

    const cid = assertValidCid(payload.Hash);
    return {
      storageKey: cid,
      provider: "IPFS_KUBO",
      ipfsCid: cid,
    };
  }

  async getEncryptedObject(storageKey: string): Promise<Buffer> {
    const { ipfsApiUrl } = getStorageConfig();
    const cid = assertValidCid(storageKey);

    const response = await fetch(
      `${ipfsApiUrl}/api/v0/cat?arg=${encodeURIComponent(cid)}`,
      {
        method: "POST",
        headers: this.buildAuthHeaders(),
      },
    );

    if (!response.ok) {
      throw new Error(
        `Kubo IPFS retrieval failed (${response.status} ${response.statusText})`,
      );
    }

    return Buffer.from(await response.arrayBuffer());
  }

  async deleteObject(storageKey: string): Promise<void> {
    const { ipfsApiUrl } = getStorageConfig();
    const cid = assertValidCid(storageKey);

    await fetch(
      `${ipfsApiUrl}/api/v0/pin/rm?arg=${encodeURIComponent(cid)}`,
      {
        method: "POST",
        headers: this.buildAuthHeaders(),
      },
    );
  }
}

export class PinataIpfsStorage implements StorageProvider {
  private getRequiredJwt(): string {
    const { pinataJwt } = getStorageConfig();
    if (!pinataJwt) {
      throw new Error("PINATA_JWT must be configured for Pinata IPFS storage.");
    }
    return pinataJwt;
  }

  async putEncryptedObject(ciphertext: Buffer): Promise<StoredObjectResult> {
    const jwt = this.getRequiredJwt();
    const formData = new FormData();
    const blob = new Blob([Uint8Array.from(ciphertext)], {
      type: "application/octet-stream",
    });
    formData.append("file", blob, `${crypto.randomUUID()}.enc`);
    formData.append(
      "pinataMetadata",
      JSON.stringify({ name: "ehr-encrypted-record" }),
    );

    const response = await fetch(
      "https://api.pinata.cloud/pinning/pinFileToIPFS",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${jwt}`,
        },
        body: formData,
      },
    );

    if (!response.ok) {
      throw new Error(
        `Pinata IPFS upload failed (${response.status} ${response.statusText})`,
      );
    }

    const payload = (await response.json()) as { IpfsHash?: string };
    if (!payload.IpfsHash) {
      throw new Error("Pinata IPFS response missing IpfsHash");
    }

    const cid = assertValidCid(payload.IpfsHash);
    return {
      storageKey: cid,
      provider: "IPFS_PINATA",
      ipfsCid: cid,
    };
  }

  async getEncryptedObject(storageKey: string): Promise<Buffer> {
    const { ipfsGatewayUrl } = getStorageConfig();
    const cid = assertValidCid(storageKey);

    const response = await fetch(
      `${ipfsGatewayUrl}/${encodeURIComponent(cid)}`,
      { method: "GET" },
    );

    if (!response.ok) {
      throw new Error(
        `Pinata IPFS gateway retrieval failed (${response.status} ${response.statusText})`,
      );
    }

    return Buffer.from(await response.arrayBuffer());
  }

  async deleteObject(storageKey: string): Promise<void> {
    const jwt = this.getRequiredJwt();
    const cid = assertValidCid(storageKey);

    await fetch(
      `https://api.pinata.cloud/pinning/unpin/${encodeURIComponent(cid)}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${jwt}`,
        },
      },
    );
  }
}

class DelegatingStorageProvider implements StorageProvider {
  private readonly local = new LocalEncryptedStorage();
  private readonly kubo = new KuboIpfsStorage();
  private readonly pinata = new PinataIpfsStorage();

  private getActiveWriteProvider(): StorageProvider {
    const { driver, ipfsProvider } = getStorageConfig();
    if (driver === "ipfs") {
      return ipfsProvider === "pinata" ? this.pinata : this.kubo;
    }
    return this.local;
  }

  private getProviderForRecord(providerHint?: string): StorageProvider {
    if (providerHint === "IPFS_PINATA") return this.pinata;
    if (providerHint === "IPFS_KUBO") return this.kubo;
    if (providerHint === "LOCAL") return this.local;
    return this.getActiveWriteProvider();
  }

  putEncryptedObject(
    ciphertext: Buffer,
    hintKey?: string,
  ): Promise<StoredObjectResult> {
    if (hintKey) {
      return this.local.putEncryptedObject(ciphertext, hintKey);
    }
    return this.getActiveWriteProvider().putEncryptedObject(ciphertext);
  }

  getEncryptedObject(
    storageKey: string,
    providerHint?: string,
  ): Promise<Buffer> {
    return this.getProviderForRecord(providerHint).getEncryptedObject(storageKey);
  }

  deleteObject(storageKey: string, providerHint?: string): Promise<void> {
    return this.getProviderForRecord(providerHint).deleteObject(storageKey);
  }
}

export const storageProvider: StorageProvider = new DelegatingStorageProvider();
