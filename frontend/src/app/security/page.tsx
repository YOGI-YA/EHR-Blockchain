import { AlertTriangle, FileCheck2, KeyRound, Lock } from "lucide-react";
import { SiteNavbar } from "@/components/SiteNavbar";

export default function SecurityPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <SiteNavbar />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-8">
          <h1 className="text-3xl font-semibold text-slate-900">
            Security &amp; Privacy Architecture
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            This prototype separates confidentiality controls from integrity
            verification so neither off-chain storage compromise nor public
            ledger inspection exposes sensitive medical data.
          </p>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-5">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <Lock className="h-4 w-4 text-teal-700" />
                Confidentiality (Encryption at Rest &amp; RBAC)
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Confidentiality ensures unauthorized parties cannot read medical
                documents. Files are encrypted with AES-256-GCM using a unique
                12-byte IV per file before touching disk, keys stay strictly on
                the backend, and every retrieval is gated by server-side RBAC
                and active consent grants.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 p-5">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <FileCheck2 className="h-4 w-4 text-teal-700" />
                Data Integrity (SHA-256 + Blockchain)
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Integrity ensures any post-upload alteration is detected. The
                original plaintext SHA-256 digest is stored with an opaque
                bytes32 identifier on the EHRRegistry contract. Downloads and
                checks recompute the digest and block delivery if hashes differ
                or if on-chain anchoring is missing.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 p-5">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <KeyRound className="h-4 w-4 text-teal-700" />
                Authentication &amp; Session Hardening
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Passwords are hashed with Argon2id. Sessions use opaque random
                tokens stored as SHA-256 hashes in PostgreSQL, delivered via
                HttpOnly SameSite=Lax cookies, paired with session-bound CSRF
                headers, Zod validation, and rate limiting.
              </p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-5">
              <div className="flex items-center gap-2 font-semibold text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                Research Prototype Scope &amp; Disclaimer
              </div>
              <p className="mt-2 text-sm text-amber-900/80">
                Designed strictly with synthetic/de-identified data for
                academic evaluation. Technical security controls alone do not
                constitute legal or regulatory compliance (such as DISHA, DPDP
                Act, or HIPAA) without formal governance and infrastructure
                audits.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
