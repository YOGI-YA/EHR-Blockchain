import crypto from "node:crypto";
import { performance } from "node:perf_hooks";
import {
  computeSha256Hex,
  decryptBufferAes256Gcm,
  encryptBufferAes256Gcm,
} from "../src/utils/crypto.js";

// Ensure a deterministic benchmark-only ephemeral key in memory when env is unset
if (!process.env.FILE_ENCRYPTION_KEY) {
  process.env.FILE_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
}

const PAYLOAD_SIZES = [
  { label: "10 KB", bytes: 10 * 1024 },
  { label: "250 KB", bytes: 250 * 1024 },
  { label: "1 MB", bytes: 1024 * 1024 },
  { label: "5 MB", bytes: 5 * 1024 * 1024 },
];

const ITERATIONS = 10;

console.log("=== AES-256-GCM & SHA-256 Benchmark (Synthetic Payloads) ===");

const results = PAYLOAD_SIZES.map(({ label, bytes }) => {
  const sample = crypto.randomBytes(bytes);

  let hashTotal = 0;
  let encTotal = 0;
  let decTotal = 0;

  for (let i = 0; i < ITERATIONS; i++) {
    const h0 = performance.now();
    computeSha256Hex(sample);
    hashTotal += performance.now() - h0;

    const e0 = performance.now();
    const { ciphertext, ivHex, authTagHex } = encryptBufferAes256Gcm(sample);
    encTotal += performance.now() - e0;

    const d0 = performance.now();
    decryptBufferAes256Gcm(ciphertext, ivHex, authTagHex);
    decTotal += performance.now() - d0;
  }

  return {
    payloadSize: label,
    sha256AvgMs: Number((hashTotal / ITERATIONS).toFixed(3)),
    encryptAes256GcmAvgMs: Number((encTotal / ITERATIONS).toFixed(3)),
    decryptAes256GcmAvgMs: Number((decTotal / ITERATIONS).toFixed(3)),
  };
});

console.table(results);
