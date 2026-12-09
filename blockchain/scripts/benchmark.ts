import { performance } from "node:perf_hooks";
import { ethers } from "hardhat";

async function measureTx(
  label: string,
  fn: () => Promise<ethers.ContractTransactionResponse>,
) {
  const start = performance.now();
  const tx = await fn();
  const receipt = await tx.wait();
  const elapsedMs = performance.now() - start;
  return {
    operation: label,
    gasUsed: receipt?.gasUsed.toString() ?? "0",
    confirmationMs: Number(elapsedMs.toFixed(2)),
  };
}

async function main() {
  const Factory = await ethers.getContractFactory("EHRRegistry");
  const deployStart = performance.now();
  const registry = await Factory.deploy();
  const deployTx = registry.deploymentTransaction();
  const deployReceipt = deployTx ? await deployTx.wait() : null;
  const deployMs = performance.now() - deployStart;

  const patientRef = ethers.keccak256(ethers.toUtf8Bytes("patient:bench-1"));
  const hospitalRef = ethers.keccak256(ethers.toUtf8Bytes("hospital:bench-1"));
  const doctorRef = ethers.keccak256(ethers.toUtf8Bytes("doctor:bench-1"));
  const docHash = ethers.sha256(ethers.toUtf8Bytes("synthetic-ehr-payload"));

  const iterations = 5;
  const registerGas: bigint[] = [];
  const registerMs: number[] = [];
  const grantGas: bigint[] = [];
  const grantMs: number[] = [];
  const revokeGas: bigint[] = [];
  const revokeMs: number[] = [];

  for (let i = 0; i < iterations; i++) {
    const recordId = ethers.keccak256(ethers.toUtf8Bytes(`record-${i}`));
    const r1 = await measureTx("registerRecord", () =>
      registry.registerRecord(recordId, docHash, patientRef, hospitalRef),
    );
    registerGas.push(BigInt(r1.gasUsed));
    registerMs.push(r1.confirmationMs);

    const docRefIter = ethers.keccak256(ethers.toUtf8Bytes(`doctor-${i}`));
    const latestBlock = await ethers.provider.getBlock("latest");
    const expiresAt = (latestBlock?.timestamp ?? 0) + 86400;

    const r2 = await measureTx("grantAccess", () =>
      registry.grantAccess(patientRef, docRefIter, ethers.ZeroHash, expiresAt),
    );
    grantGas.push(BigInt(r2.gasUsed));
    grantMs.push(r2.confirmationMs);

    const r3 = await measureTx("revokeAccess", () =>
      registry.revokeAccess(patientRef, docRefIter, ethers.ZeroHash),
    );
    revokeGas.push(BigInt(r3.gasUsed));
    revokeMs.push(r3.confirmationMs);
  }

  const readStart = performance.now();
  await registry.verifyRecordHash(
    ethers.keccak256(ethers.toUtf8Bytes("record-0")),
    docHash,
  );
  await registry.hasAccess(
    patientRef,
    doctorRef,
    ethers.keccak256(ethers.toUtf8Bytes("record-0")),
  );
  const readMs = (performance.now() - readStart) / 2;

  const avgBigInt = (arr: bigint[]) =>
    (arr.reduce((a, b) => a + b, 0n) / BigInt(arr.length)).toString();
  const avgNum = (arr: number[]) =>
    Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2));

  console.log("=== EHRRegistry Smart Contract Benchmark (Hardhat EVM) ===");
  console.log(
    JSON.stringify(
      {
        deploy: {
          gasUsed: deployReceipt?.gasUsed.toString() ?? "0",
          confirmationMs: Number(deployMs.toFixed(2)),
        },
        registerRecordAvg: {
          gasUsed: avgBigInt(registerGas),
          confirmationMs: avgNum(registerMs),
        },
        grantAccessAvg: {
          gasUsed: avgBigInt(grantGas),
          confirmationMs: avgNum(grantMs),
        },
        revokeAccessAvg: {
          gasUsed: avgBigInt(revokeGas),
          confirmationMs: avgNum(revokeMs),
        },
        viewReadAvgMs: Number(readMs.toFixed(2)),
        iterations,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
