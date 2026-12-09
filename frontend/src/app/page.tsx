import Link from "next/link";
import {
  ArrowRight,
  Database,
  FileCheck2,
  Lock,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { SiteNavbar } from "@/components/SiteNavbar";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <SiteNavbar />

      <main className="flex-1">
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                Hybrid Off-Chain Encryption + On-Chain Integrity
              </div>
              <h1 className="mt-5 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
                Patient-Controlled Electronic Health Record Sharing
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-slate-600">
                MedChain EHR combines encrypted off-chain medical storage,
                backend-enforced role authorization, and tamper-evident
                Ethereum smart contract verification so patients control who
                accesses their medical records across hospitals.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/register"
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-teal-800"
                >
                  Create Patient Account
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50"
                >
                  Sign In to Portal
                </Link>
                <Link
                  href="/security"
                  className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-teal-800 transition hover:bg-teal-50"
                >
                  Security Architecture
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <Lock className="h-6 w-6 text-teal-700" />
              <h2 className="mt-4 text-base font-semibold text-slate-900">
                AES-256-GCM Confidentiality
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Medical documents are authenticated-encrypted on the server
                before off-chain persistence. No medical files or PII ever touch
                the blockchain.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <FileCheck2 className="h-6 w-6 text-teal-700" />
              <h2 className="mt-4 text-base font-semibold text-slate-900">
                SHA-256 Integrity Proofs
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Every uploaded record generates a cryptographic SHA-256 hash
                anchored to the EHRRegistry contract and re-verified on every
                retrieval.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <UserCheck className="h-6 w-6 text-teal-700" />
              <h2 className="mt-4 text-base font-semibold text-slate-900">
                Consent-First Access
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Patients review, approve, reject, or revoke clinician access
                grants scoped to all records or a specific document with
                expiration dates.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <Database className="h-6 w-6 text-teal-700" />
              <h2 className="mt-4 text-base font-semibold text-slate-900">
                Tamper-Evident Audit Trail
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Permission grants, revocations, and record registrations emit
                verifiable on-chain events alongside scoped PostgreSQL audit
                logs.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
        MedChain EHR Research Prototype · Synthetic &amp; de-identified test
        records only.
      </footer>
    </div>
  );
}
