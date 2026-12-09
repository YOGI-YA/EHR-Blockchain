# System Evaluation & Research Analysis

## 1. Experimental Environment

- **OS & Runtime**: Windows (Node.js `v24.19.0`, TypeScript `5.9.x`)
- **Database**: Neon PostgreSQL (`neondb`, Prisma ORM `7.10.1`)
- **Blockchain**: Local Hardhat EVM (`chainId: 31337`, Solidity `0.8.24`, optimizer enabled `runs: 200`, Ethers.js `6.13.5`)
- **Dataset**: Synthetic, non-PII test records and payloads (`10 KB`, `250 KB`, `1 MB`, `5 MB`).

---

## 2. Confidentiality vs. Data Integrity

| Property | Mechanism Used | What It Protects Against |
| :--- | :--- | :--- |
| **Confidentiality** | **AES-256-GCM** off-chain encryption (96-bit random IV per file, backend-only 256-bit key) + **Argon2id** auth + HTTP-only cookies + CSRF + RBAC | Prevents unauthorized database readers, storage bucket compromises, or public blockchain observers from reading medical documents or identifying patients. |
| **Data Integrity** | **SHA-256** digest of original plaintext + **AES-GCM authTag** + on-chain `EHRRegistry` `bytes32` anchoring (`registerRecord`, `verifyRecordHash`) | Detects any bit-level tampering in off-chain ciphertext or database metadata. Downloads are aborted (`422 INTEGRITY_VERIFICATION_FAILED`) if recomputed hashes diverge, and records are never marked `VERIFIED` if blockchain anchoring/RPC is unavailable (`VERIFICATION_UNAVAILABLE`). |

---

## 3. Security & Access-Control Verification

Automated tests across [blockchain/test/EHRRegistry.test.ts](file:///c:/Users/Yogender/Desktop/web3/ehr-blockchain/blockchain/test/EHRRegistry.test.ts), `backend/tests/*.test.ts`, and `frontend/tests/*.test.tsx` verify:

1. **Privilege Escalation Prevention**: Client-submitted `role` values during `POST /api/auth/register` are stripped and hardcoded to `PATIENT`; the registration UI exposes no role selector.
2. **IDOR & Cross-Hospital Isolation**: Patients cannot access other patients' profiles/records/notifications (`403`); hospital admins cannot view/provision doctors in other hospitals (`403`) or download/decrypt patient documents (`403`).
3. **Consent Enforcement & Revocation**: Doctors without an active, non-expired `AccessGrant` (or whose `SPECIFIC_RECORD` grant targets a different record) are denied (`403 ACCESS_DENIED`). Once revoked via `DELETE /api/access-grants/:id`, subsequent downloads fail immediately, and on-chain `hasAccess(...)` mismatches also block delivery.
4. **Tamper Detection**: Flipping 1 byte in stored off-chain ciphertext triggers `VERIFICATION_FAILED` on `/verify` and `422 INTEGRITY_VERIFICATION_FAILED` on `/download`.
5. **Partial Failure Reconciliation**: Simulated RPC failure during upload sets record status to `CHAIN_FAILED` (`blockchainTxHash: null`) instead of `ACTIVE`, allowing idempotent retry via `POST /api/records/:id/anchor`.

---

## 4. Measured Cryptographic Performance (`backend/scripts/benchmark-crypto.ts`)

Averaged over 10 iterations per payload size using Node.js `crypto` (`sha256` and `aes-256-gcm`):

| Payload Size | SHA-256 Avg (ms) | AES-256-GCM Encrypt Avg (ms) | AES-256-GCM Decrypt Avg (ms) |
| :--- | ---: | ---: | ---: |
| **10 KB** | 0.032 | 0.176 | 0.108 |
| **250 KB** | 0.192 | 0.721 | 0.585 |
| **1 MB** | 0.812 | 3.376 | 3.019 |
| **5 MB** | 3.519 | 12.614 | 11.627 |

**Observation**: Symmetric AES-256-GCM encryption/decryption and SHA-256 hashing add `< 13 ms` even for 5 MB medical files, demonstrating negligible overhead compared to network/database I/O.

---

## 5. Smart Contract Gas & Latency (`blockchain/scripts/benchmark.ts`)

Measured on local Hardhat EVM (`iterations = 5`, Solidity `0.8.24`, optimizer `200` runs):

| Smart Contract Operation | Avg Gas Used | Avg Local Confirmation (ms) |
| :--- | ---: | ---: |
| `EHRRegistry` Deployment (one-time) | 670,976 | 12.05 |
| `registerRecord(...)` | 118,217 | 3.20 |
| `grantAccess(...)` | 50,504 | 3.24 |
| `revokeAccess(...)` | 32,639 | 3.14 |
| View Read (`verifyRecordHash` / `hasAccess`) | 0 (off-chain RPC) | 2.42 |

---

## 6. Centralized vs. Blockchain-Assisted Workflow Comparison

- **Centralized-Only Workflow**: Lower write latency (PostgreSQL round-trip only, no transaction confirmation wait or gas fee) and simpler partial-failure recovery, **but** relies solely on database operator trust—a privileged DBA or compromised backend could silently alter document hashes or access logs.
- **Hybrid Blockchain-Assisted Workflow (Implemented)**: Keeps large files, queries, and fast filtering off-chain in PostgreSQL + encrypted storage while anchoring compact 32-byte proofs and consent transitions on-chain. On public/L2 EVM networks, transaction confirmation adds block-time latency (`seconds` vs. local Hardhat's `~3.2 ms`) and gas cost, which is why the prototype uses `PENDING_CHAIN` / `CHAIN_FAILED` state tracking and idempotent `/anchor` reconciliation rather than blocking user data safety on immediate RPC finality.

---

## 7. Limitations & Regulatory Context (India)

- **Custodial Key Management**: File encryption keys and the registrar signing key reside in server environment variables. Production deployments should use a KMS/HSM (envelope encryption with per-record DEKs) and optionally patient-owned wallets/EIP-712 signatures.
- **On-Chain Event Metadata**: Although no PII is stored on-chain, repeated interactions under the same `bytes32` patient/doctor reference could allow linkability analysis on a public ledger; private/permissioned chains or rotating per-grant pseudonyms mitigate this further.
- **Regulatory Note**: This is an academic research prototype evaluated with synthetic data. Implementation of technical security controls does **not** automatically confer legal compliance under India's **Digital Personal Data Protection Act (DPDP Act, 2023)**, **ABDM/DISHA healthcare data guidelines**, or international frameworks such as HIPAA; formal legal review, DPO governance, consent-artifact standardization, and clinical infrastructure audits are required before real-world use.
