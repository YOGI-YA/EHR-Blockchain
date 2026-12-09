# Blockchain-Based Electronic Health Record (EHR) Sharing System

A privacy-preserving, hybrid Electronic Health Record (EHR) sharing research prototype built as a `pnpm` monorepo with **Next.js 16**, **Express.js**, **Prisma 7 (Neon PostgreSQL)**, **AES-256-GCM + SHA-256 off-chain storage**, and **Solidity / Hardhat (`EHRRegistry`)**.

---

## Architecture Overview

This platform separates **data confidentiality** from **tamper-evident integrity verification**:

1. **PostgreSQL + Prisma 7 (`backend/`)**: Stores normalized relational entities (`User`, `PatientProfile`, `Hospital`, `HospitalAdminProfile`, `DoctorProfile`, `MedicalRecord`, `AccessRequest`, `AccessGrant`, `Session`, `AuditLog`, `Notification`).
2. **Encrypted Off-Chain Storage (`backend/src/services/storage.service.ts`)**: Encrypts uploaded medical documents using **AES-256-GCM** (per-file 12-byte random IV + authentication tag) before persistence via a `StorageProvider` abstraction (`LocalEncryptedStorage`, designed for S3-compatible swapping).
3. **Blockchain Smart Contract (`blockchain/contracts/EHRRegistry.sol`)**: Registers only opaque `bytes32` identifiers (`recordId`, `documentHash`, `patientRef`, `hospitalRef`, `doctorRef`) and emits tamper-evident events (`RecordRegistered`, `AccessGranted`, `AccessRevoked`). **No medical documents, plaintext hashes with PII, or personal identifiers are ever stored on-chain.**
4. **Backend Policy Enforcement (`backend/`)**: Independently authenticates HTTP-only `ehr_session` cookies, validates session-bound CSRF headers (`x-csrf-token`), enforces RBAC (`PATIENT`, `DOCTOR`, `HOSPITAL_ADMIN`), verifies consent grants (DB + on-chain cross-check when enabled), decrypts documents inside the backend, and re-verifies SHA-256 hashes before delivery.
5. **Web Interface (`frontend/`)**: Next.js 16 App Router dashboards for Patients, Doctors, and Hospital Administrators.

---

## Monorepo Structure

```text
ehr-blockchain/
├── frontend/      # Next.js 16 + React 19 + Tailwind CSS v4 + Ethers.js v6
├── backend/       # Express 5 + TypeScript + Prisma 7 + Argon2id + AES-256-GCM
├── blockchain/    # Hardhat + Solidity 0.8.24 (EHRRegistry) + TypeChain
├── EVALUATION.md  # Security, performance, gas, and architectural evaluation
└── pnpm-workspace.yaml
```

---

## Prerequisites & Setup

- **Node.js**: v20+ (verified on v24.19.0)
- **pnpm**: v10+ (`corepack pnpm`)
- **PostgreSQL**: Neon PostgreSQL (or compatible PostgreSQL 15+)

### 1. Install Dependencies

From `ehr-blockchain/`:

```bash
corepack pnpm install
```

### 2. Configure Environment Variables

Copy the `.env.example` files and fill in real values (never commit `.env` files):

- `backend/.env` (from [backend/.env.example](file:///c:/Users/Yogender/Desktop/web3/ehr-blockchain/backend/.env.example)):
  - `DATABASE_URL` and `DIRECT_URL` (Neon PostgreSQL connection strings)
  - `FILE_ENCRYPTION_KEY` (64 hex characters / 32 bytes for AES-256-GCM)
  - `STORAGE_DRIVER` (`local` or `ipfs`): when set to `ipfs`, configure `IPFS_PROVIDER=kubo` (`IPFS_API_URL=http://127.0.0.1:5001`) or `IPFS_PROVIDER=pinata` (`PINATA_JWT`, `IPFS_GATEWAY_URL`). Only AES-256-GCM ciphertext is ever sent to IPFS.
  - `FRONTEND_URL=http://localhost:3000`
  - `SEED_DEFAULT_PASSWORD` (for seeding synthetic demo hospitals/admins/doctors)
  - `BLOCKCHAIN_ENABLED=true|false`, `BLOCKCHAIN_RPC_URL=http://127.0.0.1:8545`, `EHR_REGISTRY_ADDRESS`, `BLOCKCHAIN_SIGNER_PRIVATE_KEY`
- `frontend/.env.local` (from [frontend/.env.example](file:///c:/Users/Yogender/Desktop/web3/ehr-blockchain/frontend/.env.example)):
  - `NEXT_PUBLIC_API_BASE_URL=http://localhost:5000/api`

### 3. Database Migration & Production Operator / Dev Seeding

```bash
cd backend
corepack pnpm exec prisma migrate deploy
corepack pnpm exec prisma generate
```

- **Production Super Admin Bootstrap** (creates or updates an operator `SUPER_ADMIN` account from environment variables without exposing any public admin signup):
  ```bash
  # Set SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD, and SUPER_ADMIN_NAME in backend/.env
  corepack pnpm run admin:bootstrap
  ```
- **Optional Development/Demo Seed** (creates synthetic hospitals, admins, and doctors):
  ```bash
  corepack pnpm run db:seed
  ```

### Production Onboarding & Access Lifecycle

1. **Hospitals**: Institutions submit an application at `/hospital/apply` (`POST /api/hospitals/apply`, creating a `PENDING` hospital) or are onboarded directly by a `SUPER_ADMIN` on `/admin/dashboard` (`POST /api/admin/hospitals`).
2. **Verification & Invite Activation**: Once a `SUPER_ADMIN` verifies a hospital (`PATCH /api/admin/hospitals/:id/verify`), a single-use SHA-256-hashed activation link is issued to the designated Hospital Administrator (`/activate?token=...` -> `POST /api/auth/accept-invite`) so they set their own password.
3. **Doctors**: Verified Hospital Administrators invite clinicians on `/hospital/dashboard` (`POST /api/hospitals/:id/doctors`) without setting passwords on their behalf. Suspending a doctor or hospital immediately revokes all active database `Session` records.

---

## Running Locally

### 1. Start Local Hardhat Network & Deploy `EHRRegistry` (Optional for Blockchain Anchoring)

```bash
cd blockchain
corepack pnpm run node
```

In a second terminal:

```bash
cd blockchain
corepack pnpm run deploy:local
```

Copy the deployed contract address into `backend/.env` (`EHR_REGISTRY_ADDRESS`), set `BLOCKCHAIN_ENABLED=true`, and set `BLOCKCHAIN_SIGNER_PRIVATE_KEY` to a local Hardhat registrar account key.

### 2. Start Backend API (`http://localhost:5000`)

```bash
cd backend
corepack pnpm run dev
```

### 3. Start Frontend (`http://localhost:3000`)

```bash
cd frontend
corepack pnpm run dev
```

---

## Running Tests & Benchmarks

### Smart Contracts (`blockchain/`)

```bash
cd blockchain
corepack pnpm run compile
corepack pnpm test
corepack pnpm exec hardhat run scripts/benchmark.ts
```

### Backend (`backend/`)

```bash
cd backend
corepack pnpm run typecheck
corepack pnpm test
corepack pnpm exec tsx scripts/benchmark-crypto.ts
```

### Frontend (`frontend/`)

```bash
cd frontend
corepack pnpm run typecheck
corepack pnpm run lint
corepack pnpm test
corepack pnpm run build
```

---

## Key API Endpoints

- **Auth**: `POST /api/auth/register` (patient-only), `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Patients**: `GET /api/patients/me`, `PATCH /api/patients/me`, `GET /api/patients/:id`
- **Doctors**: `GET /api/doctors`, `GET /api/doctors/me`, `GET /api/doctors/patients`, `GET /api/doctors/patients/search?identifier=...`
- **Hospitals**: `GET /api/hospitals`, `GET /api/hospitals/:id`, `PATCH /api/hospitals/:id`, `GET /api/hospitals/:id/doctors`, `POST /api/hospitals/:id/doctors`, `PATCH /api/hospitals/:id/doctors/:doctorId`
- **Records**: `POST /api/records`, `GET /api/records`, `GET /api/records/:id`, `GET /api/records/:id/verify`, `GET /api/records/:id/download`, `POST /api/records/:id/anchor`
- **Access Control**: `POST /api/access-requests`, `GET /api/access-requests`, `PATCH /api/access-requests/:id/approve`, `PATCH /api/access-requests/:id/reject`, `GET /api/access-grants`, `POST /api/access-grants`, `DELETE /api/access-grants/:id`
- **Audit & Notifications**: `GET /api/audit-logs`, `GET /api/notifications`, `PATCH /api/notifications/:id/read`
