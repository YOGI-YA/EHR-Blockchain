import { ethers } from "ethers";
import { EHR_REGISTRY_ABI } from "../config/ehrRegistryAbi.js";
import { env } from "../config/env.js";

export type ChainWriteResult =
  | {
      status: "CONFIRMED";
      txHash: string;
      gasUsed: string;
    }
  | {
      status: "UNAVAILABLE" | "FAILED";
      reason: string;
    };

export type ChainVerifyResult =
  | {
      status: "CHECKED";
      exists: boolean;
      hashMatches: boolean;
      onChainHash: string;
    }
  | {
      status: "UNAVAILABLE";
      reason: string;
    };

export function toOpaqueBytes32(namespace: string, id: string): string {
  return ethers.keccak256(ethers.toUtf8Bytes(`${namespace}:${id}`));
}

export function sha256HexToBytes32(sha256Hex: string): string {
  const clean = sha256Hex.startsWith("0x") ? sha256Hex : `0x${sha256Hex}`;
  if (!/^0x[a-fA-F0-9]{64}$/.test(clean)) {
    throw new Error("Invalid SHA-256 hex digest for bytes32 conversion");
  }
  return clean.toLowerCase();
}

export class BlockchainService {
  private getContract(withSigner: boolean): ethers.Contract | null {
    if (!env.BLOCKCHAIN_ENABLED || !ethers.isAddress(env.EHR_REGISTRY_ADDRESS)) {
      return null;
    }

    const provider = new ethers.JsonRpcProvider(env.BLOCKCHAIN_RPC_URL);
    if (!withSigner) {
      return new ethers.Contract(
        env.EHR_REGISTRY_ADDRESS,
        EHR_REGISTRY_ABI,
        provider,
      );
    }

    if (!env.BLOCKCHAIN_SIGNER_PRIVATE_KEY) {
      return null;
    }

    const wallet = new ethers.Wallet(env.BLOCKCHAIN_SIGNER_PRIVATE_KEY, provider);
    return new ethers.Contract(
      env.EHR_REGISTRY_ADDRESS,
      EHR_REGISTRY_ABI,
      wallet,
    );
  }

  isConfigured(): boolean {
    return (
      env.BLOCKCHAIN_ENABLED &&
      ethers.isAddress(env.EHR_REGISTRY_ADDRESS) &&
      env.BLOCKCHAIN_SIGNER_PRIVATE_KEY.length > 0
    );
  }

  async registerRecord(params: {
    blockchainRecordId: string;
    sha256Hash: string;
    patientOpaqueId: string;
    hospitalId: string;
  }): Promise<ChainWriteResult> {
    const contract = this.getContract(true);
    if (!contract) {
      return {
        status: "UNAVAILABLE",
        reason: "Blockchain signer or registry contract is not configured",
      };
    }

    try {
      const tx = await contract.registerRecord(
        params.blockchainRecordId,
        sha256HexToBytes32(params.sha256Hash),
        toOpaqueBytes32("patient", params.patientOpaqueId),
        toOpaqueBytes32("hospital", params.hospitalId),
      );
      const receipt = await tx.wait();
      return {
        status: "CONFIRMED",
        txHash: receipt.hash,
        gasUsed: receipt.gasUsed?.toString() ?? "0",
      };
    } catch (error) {
      return {
        status: "FAILED",
        reason:
          error instanceof Error
            ? error.message
            : "Blockchain registration transaction failed",
      };
    }
  }

  async verifyRecord(
    blockchainRecordId: string,
    expectedSha256Hex: string,
  ): Promise<ChainVerifyResult> {
    const contract = this.getContract(false);
    if (!contract) {
      return {
        status: "UNAVAILABLE",
        reason: "Blockchain provider or registry contract is not configured",
      };
    }

    try {
      const [onChainHash, , , , , exists] =
        await contract.getRecord(blockchainRecordId);
      const expectedBytes32 = sha256HexToBytes32(expectedSha256Hex);
      return {
        status: "CHECKED",
        exists: Boolean(exists),
        hashMatches:
          Boolean(exists) &&
          String(onChainHash).toLowerCase() === expectedBytes32,
        onChainHash: String(onChainHash),
      };
    } catch (error) {
      return {
        status: "UNAVAILABLE",
        reason:
          error instanceof Error
            ? error.message
            : "Unable to query blockchain state",
      };
    }
  }

  async grantAccess(params: {
    patientOpaqueId: string;
    doctorId: string;
    blockchainRecordId?: string | null;
    expiresAt: Date;
  }): Promise<ChainWriteResult> {
    const contract = this.getContract(true);
    if (!contract) {
      return {
        status: "UNAVAILABLE",
        reason: "Blockchain signer or registry contract is not configured",
      };
    }

    try {
      const scopeRef = params.blockchainRecordId ?? ethers.ZeroHash;
      const expiresUnix = Math.floor(params.expiresAt.getTime() / 1000);
      const tx = await contract.grantAccess(
        toOpaqueBytes32("patient", params.patientOpaqueId),
        toOpaqueBytes32("doctor", params.doctorId),
        scopeRef,
        expiresUnix,
      );
      const receipt = await tx.wait();
      return {
        status: "CONFIRMED",
        txHash: receipt.hash,
        gasUsed: receipt.gasUsed?.toString() ?? "0",
      };
    } catch (error) {
      return {
        status: "FAILED",
        reason:
          error instanceof Error
            ? error.message
            : "Blockchain access grant transaction failed",
      };
    }
  }

  async revokeAccess(params: {
    patientOpaqueId: string;
    doctorId: string;
    blockchainRecordId?: string | null;
  }): Promise<ChainWriteResult> {
    const contract = this.getContract(true);
    if (!contract) {
      return {
        status: "UNAVAILABLE",
        reason: "Blockchain signer or registry contract is not configured",
      };
    }

    try {
      const scopeRef = params.blockchainRecordId ?? ethers.ZeroHash;
      const tx = await contract.revokeAccess(
        toOpaqueBytes32("patient", params.patientOpaqueId),
        toOpaqueBytes32("doctor", params.doctorId),
        scopeRef,
      );
      const receipt = await tx.wait();
      return {
        status: "CONFIRMED",
        txHash: receipt.hash,
        gasUsed: receipt.gasUsed?.toString() ?? "0",
      };
    } catch (error) {
      return {
        status: "FAILED",
        reason:
          error instanceof Error
            ? error.message
            : "Blockchain access revocation transaction failed",
      };
    }
  }

  async hasAccess(params: {
    patientOpaqueId: string;
    doctorId: string;
    blockchainRecordId?: string | null;
  }): Promise<{ available: boolean; hasAccess: boolean }> {
    const contract = this.getContract(false);
    if (!contract) {
      return { available: false, hasAccess: false };
    }

    try {
      const allowed = await contract.hasAccess(
        toOpaqueBytes32("patient", params.patientOpaqueId),
        toOpaqueBytes32("doctor", params.doctorId),
        params.blockchainRecordId ?? ethers.ZeroHash,
      );
      return { available: true, hasAccess: Boolean(allowed) };
    } catch {
      return { available: false, hasAccess: false };
    }
  }
}

export const blockchainService = new BlockchainService();
