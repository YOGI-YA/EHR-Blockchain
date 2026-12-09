import { Building2, Stethoscope, User } from "lucide-react";
import { SiteNavbar } from "@/components/SiteNavbar";

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <SiteNavbar />

      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-8">
          <h1 className="text-3xl font-semibold text-slate-900">
            About the Platform
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            Traditional healthcare systems store medical records in isolated
            hospital silos. MedChain EHR demonstrates a hybrid architecture that
            keeps structured relational metadata in PostgreSQL, encrypted binary
            documents in off-chain storage, and cryptographic integrity and
            consent proofs on an Ethereum-compatible blockchain.
          </p>

          <h2 className="mt-8 text-xl font-semibold text-slate-900">
            Role-Separated Architecture
          </h2>

          <div className="mt-4 grid gap-5 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <User className="h-5 w-5 text-teal-700" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">
                Patient
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Owns health vault access. Reviews clinician requests, approves
                or revokes time-bounded permissions, verifies record integrity,
                and inspects audit history.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <Stethoscope className="h-5 w-5 text-teal-700" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">
                Doctor
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Provisioned by a verified hospital. Locates patients via exact
                email or opaque ID, requests access, views/downloads approved
                records, and uploads authorized records.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <Building2 className="h-5 w-5 text-teal-700" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">
                Hospital Administrator
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Manages hospital profile, provisions and verifies hospital
                doctors, uploads records, and monitors hospital audit activity
                without unrestricted access to patient files.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
