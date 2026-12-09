"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, ShieldCheck } from "lucide-react";
import { getDashboardPath, useAuth } from "@/hooks/useAuth";

export function SiteNavbar() {
  const { user, logout, loading } = useAuth();
  const router = useRouter();

  const handleLogout = async () => {
    await logout();
    router.push("/login");
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <Link
            href="/"
            className="flex items-center gap-2 text-base font-semibold text-slate-900"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span>MedChain EHR</span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <Link href="/about" className="transition hover:text-slate-900">
              Platform
            </Link>
            <Link href="/security" className="transition hover:text-slate-900">
              Security &amp; Privacy
            </Link>
            <Link
              href="/hospital/apply"
              className="transition hover:text-slate-900"
            >
              Hospital Onboarding
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {!loading && user ? (
            <>
              <Link
                href={getDashboardPath(user.role)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-800 transition hover:bg-slate-100"
              >
                Dashboard
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-teal-700 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-teal-800"
              >
                Patient Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
