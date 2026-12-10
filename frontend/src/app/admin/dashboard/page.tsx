"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Building2,
  CheckCircle2,
  Clock,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import { AuditLogList } from "@/components/AuditLogList";
import { DashboardShell } from "@/components/DashboardShell";
import { StatCard } from "@/components/StatCard";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/hooks/useAuth";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import type {
  AuditLogDto,
  HospitalDto,
  HospitalVerificationStatus,
} from "@/types/ehr";

export default function SuperAdminDashboardPage() {
  const { user } = useAuth();

  const [hospitals, setHospitals] = useState<HospitalDto[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [invitePreview, setInvitePreview] = useState<string | null>(null);

  // Direct hospital onboarding form
  const [hospitalName, setHospitalName] = useState("");
  const [registrationCode, setRegistrationCode] = useState("");
  const [address, setAddress] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [adminFullName, setAdminFullName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const [hospData, auditData] = await Promise.all([
        apiGet<{ hospitals: HospitalDto[] }>("/admin/hospitals"),
        apiGet<{ items: AuditLogDto[] }>("/admin/audit-logs?limit=30"),
      ]);
      setError(null);
      setHospitals(hospData.hospitals);
      setAuditLogs(auditData.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load governance portal",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role !== "SUPER_ADMIN") return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadDashboard();
    });
    return () => {
      active = false;
    };
  }, [loadDashboard, user?.role]);

  const handleOnboardHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setMessage(null);
    setInvitePreview(null);
    try {
      const res = await apiPost<{
        hospital: HospitalDto;
        invitation: { previewUrl?: string };
      }>("/admin/hospitals", {
        hospitalName,
        registrationCode,
        address,
        contactEmail,
        contactPhone,
        adminFullName,
        adminEmail,
      });
      setMessage(`Onboarded "${res.hospital.name}" and invited administrator.`);
      setInvitePreview(res.invitation.previewUrl ?? null);
      setHospitalName("");
      setRegistrationCode("");
      setAddress("");
      setContactEmail("");
      setContactPhone("");
      setAdminFullName("");
      setAdminEmail("");
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to onboard hospital",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyHospital = async (
    hospitalId: string,
    verificationStatus: HospitalVerificationStatus,
  ) => {
    setError(null);
    setMessage(null);
    setInvitePreview(null);
    try {
      const res = await apiPatch<{
        hospital: HospitalDto;
        invitation?: { previewUrl?: string };
      }>(`/admin/hospitals/${hospitalId}/verify`, { verificationStatus });
      setMessage(
        `Hospital "${res.hospital.name}" marked ${verificationStatus}.`,
      );
      setInvitePreview(res.invitation?.previewUrl ?? null);
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to update hospital verification",
      );
    }
  };

  const pendingCount = hospitals.filter(
    (h) => h.verificationStatus === "PENDING",
  ).length;
  const verifiedCount = hospitals.filter(
    (h) => h.verificationStatus === "VERIFIED",
  ).length;

  return (
    <DashboardShell
      allowedRole="SUPER_ADMIN"
      title="Platform Governance Portal"
      subtitle="Verify institutional hospital applications, onboard hospitals via activation invites, and review platform audit events."
    >
      {error && (
        <div className="mb-6 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {message}
          {invitePreview && (
            <div className="mt-2 rounded border border-emerald-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 break-all">
              Dev Activation Link: {invitePreview}
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Hospitals"
          value={hospitals.length}
          icon={<Building2 className="h-5 w-5" />}
        />
        <StatCard
          label="Verified Hospitals"
          value={verifiedCount}
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Applications"
          value={pendingCount}
          icon={<Clock className="h-5 w-5" />}
        />
        <StatCard
          label="Audit Events"
          value={auditLogs.length}
          icon={<Activity className="h-5 w-5" />}
        />
      </div>

      {loading ? (
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading platform governance data...
        </div>
      ) : (
        <div className="mt-8 space-y-8">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-semibold text-slate-900">
              Onboard Verified Hospital &amp; Invite Admin
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Creates a verified hospital and emails a single-use activation
              link to its administrator (no shared passwords).
            </p>

            <form
              onSubmit={handleOnboardHospital}
              className="mt-4 grid gap-3 sm:grid-cols-3"
            >
              <input
                type="text"
                required
                value={hospitalName}
                onChange={(e) => setHospitalName(e.target.value)}
                placeholder="Hospital Name"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={registrationCode}
                onChange={(e) => setRegistrationCode(e.target.value)}
                placeholder="Registration Code"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="Contact Phone"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="email"
                required
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="Hospital Contact Email"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Hospital Address"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
              />
              <input
                type="text"
                required
                value={adminFullName}
                onChange={(e) => setAdminFullName(e.target.value)}
                placeholder="Admin Full Name"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="email"
                required
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="Admin Email (for invite)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                {submitting ? "Onboarding..." : "Onboard & Invite Admin"}
              </button>
            </form>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">
              Registered &amp; Pending Hospitals
            </h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Hospital</th>
                    <th className="px-4 py-3">Reg. Code</th>
                    <th className="px-4 py-3">Admins</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {hospitals.map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{h.name}</p>
                        <p className="text-xs text-slate-500">{h.address}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {h.registrationCode}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {h.admins?.map((a) => (
                          <div key={a.id}>
                            {a.user.fullName} ({a.user.email}) ·{" "}
                            <span className="font-medium">
                              {a.user.activatedAt ? "Activated" : "Pending Invite"}
                            </span>
                          </div>
                        ))}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={h.verificationStatus ?? "PENDING"} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          {h.verificationStatus !== "VERIFIED" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleVerifyHospital(h.id, "VERIFIED")
                              }
                              className="rounded border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100"
                            >
                              Verify &amp; Invite
                            </button>
                          )}
                          {h.verificationStatus !== "SUSPENDED" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleVerifyHospital(h.id, "SUSPENDED")
                              }
                              className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                              Suspend
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">
              Platform Audit Log
            </h2>
            <AuditLogList logs={auditLogs} />
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
