"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Check,
  Clock,
  FileText,
  KeyRound,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { AuditLogList } from "@/components/AuditLogList";
import { DashboardShell } from "@/components/DashboardShell";
import { NotificationsPanel } from "@/components/NotificationsPanel";
import { RecordTable } from "@/components/RecordTable";
import { StatCard } from "@/components/StatCard";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/hooks/useAuth";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api";
import type {
  AccessGrantDto,
  AccessRequestDto,
  AccessScope,
  AuditLogDto,
  DoctorDirectoryItem,
  MedicalRecordDto,
  NotificationDto,
} from "@/types/ehr";

interface PatientSummaryResponse {
  profile: {
    id: string;
    opaqueId: string;
    bloodGroup: string | null;
    gender: string | null;
  };
  stats: {
    recordCount: number;
    activeGrantCount: number;
    pendingRequestCount: number;
    unreadNotificationCount: number;
  };
}

export default function PatientDashboardPage() {
  const { user } = useAuth();

  const [summary, setSummary] = useState<PatientSummaryResponse | null>(null);
  const [records, setRecords] = useState<MedicalRecordDto[]>([]);
  const [requests, setRequests] = useState<AccessRequestDto[]>([]);
  const [grants, setGrants] = useState<AccessGrantDto[]>([]);
  const [doctors, setDoctors] = useState<DoctorDirectoryItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Direct grant form
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [grantScope, setGrantScope] = useState<AccessScope>("ALL_RECORDS");
  const [selectedRecordId, setSelectedRecordId] = useState("");
  const [durationDays, setDurationDays] = useState(30);
  const [granting, setGranting] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const [
        summaryData,
        recordsData,
        requestsData,
        grantsData,
        doctorsData,
        auditData,
        notifData,
      ] = await Promise.all([
        apiGet<PatientSummaryResponse>("/patients/me"),
        apiGet<{ items: MedicalRecordDto[] }>("/records?limit=50"),
        apiGet<{ items: AccessRequestDto[] }>("/access-requests?limit=50"),
        apiGet<{ items: AccessGrantDto[] }>("/access-grants?limit=50"),
        apiGet<{ doctors: DoctorDirectoryItem[] }>("/doctors"),
        apiGet<{ items: AuditLogDto[] }>("/audit-logs?limit=25"),
        apiGet<{ items: NotificationDto[]; unreadCount: number }>(
          "/notifications?limit=20",
        ),
      ]);

      setError(null);
      setSummary(summaryData);
      setRecords(recordsData.items);
      setRequests(requestsData.items);
      setGrants(grantsData.items);
      setDoctors(doctorsData.doctors);
      setAuditLogs(auditData.items);
      setNotifications(notifData.items);
      setUnreadCount(notifData.unreadCount);

      if (doctorsData.doctors.length > 0) {
        setSelectedDoctorId((prev) => prev || doctorsData.doctors[0].id);
      }
      if (recordsData.items.length > 0) {
        setSelectedRecordId((prev) => prev || recordsData.items[0].id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load dashboard data",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role !== "PATIENT") return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadDashboard();
    });
    return () => {
      active = false;
    };
  }, [loadDashboard, user?.role]);

  const handleRequestDecision = async (
    requestId: string,
    decision: "approve" | "reject",
  ) => {
    setError(null);
    setActionMessage(null);
    try {
      await apiPatch(`/access-requests/${requestId}/${decision}`, {});
      setActionMessage(
        decision === "approve"
          ? "Access request approved and synchronized."
          : "Access request rejected.",
      );
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to process request",
      );
    }
  };

  const handleCreateGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctorId) return;
    setGranting(true);
    setError(null);
    setActionMessage(null);
    try {
      await apiPost("/access-grants", {
        doctorId: selectedDoctorId,
        scope: grantScope,
        ...(grantScope === "SPECIFIC_RECORD"
          ? { recordId: selectedRecordId }
          : {}),
        durationDays,
      });
      setActionMessage("Access permission granted to doctor.");
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to grant access",
      );
    } finally {
      setGranting(false);
    }
  };

  const handleRevokeGrant = async (grantId: string) => {
    setError(null);
    setActionMessage(null);
    try {
      await apiDelete(`/access-grants/${grantId}`);
      setActionMessage("Access grant revoked immediately.");
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to revoke access grant",
      );
    }
  };

  const pendingRequests = requests.filter((r) => r.status === "PENDING");

  return (
    <DashboardShell
      allowedRole="PATIENT"
      title="Patient Health Vault"
      subtitle="Inspect your encrypted medical records, verify cryptographic integrity, and manage doctor permissions."
    >
      {summary && (
        <div className="mb-6 rounded-xl border border-teal-200 bg-white px-4 py-3 text-xs text-slate-700">
          Your Non-PII Opaque Identifier:{" "}
          <span className="font-mono font-semibold text-teal-800">
            {summary.profile.opaqueId}
          </span>{" "}
          (share this identifier with verified clinicians when requesting
          record access)
        </div>
      )}

      {error && (
        <div className="mb-6 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {actionMessage && (
        <div className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {actionMessage}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Medical Records"
          value={summary?.stats.recordCount ?? 0}
          icon={<FileText className="h-5 w-5" />}
        />
        <StatCard
          label="Active Access Grants"
          value={summary?.stats.activeGrantCount ?? 0}
          icon={<KeyRound className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Requests"
          value={summary?.stats.pendingRequestCount ?? 0}
          icon={<Clock className="h-5 w-5" />}
        />
        <StatCard
          label="Unread Notifications"
          value={unreadCount}
          icon={<Bell className="h-5 w-5" />}
        />
      </div>

      {loading ? (
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading health vault...
        </div>
      ) : (
        <div className="mt-8 space-y-8">
          <section>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">
              Your Medical Records
            </h2>
            <RecordTable records={records} allowDownload={true} />
          </section>

          <section className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-slate-900">
                  Pending Access Requests ({pendingRequests.length})
                </h2>
                {pendingRequests.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">
                    No pending access requests from clinicians.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {pendingRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-center"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {req.doctor.user.fullName} ·{" "}
                            <span className="font-normal text-slate-600">
                              {req.doctor.hospital.name}
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600">
                            Scope: {req.scope.replaceAll("_", " ")}
                            {req.record ? ` (${req.record.title})` : ""} ·{" "}
                            {req.requestedDurationDays} days
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            Purpose: {req.purpose}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleRequestDecision(req.id, "approve")
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleRequestDecision(req.id, "reject")
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-slate-900">
                  Grant Access to a Verified Doctor
                </h2>
                {doctors.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">
                    No verified doctors are registered yet.
                  </p>
                ) : (
                  <form
                    onSubmit={handleCreateGrant}
                    className="mt-4 grid gap-4 sm:grid-cols-2"
                  >
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Doctor
                      </label>
                      <select
                        value={selectedDoctorId}
                        onChange={(e) => setSelectedDoctorId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        {doctors.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.user.fullName} ({d.specialization} ·{" "}
                            {d.hospital.name})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Scope
                      </label>
                      <select
                        value={grantScope}
                        onChange={(e) =>
                          setGrantScope(e.target.value as AccessScope)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="ALL_RECORDS">All Records</option>
                        <option
                          value="SPECIFIC_RECORD"
                          disabled={records.length === 0}
                        >
                          Specific Record
                        </option>
                      </select>
                    </div>

                    {grantScope === "SPECIFIC_RECORD" && records.length > 0 && (
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700">
                          Target Record
                        </label>
                        <select
                          value={selectedRecordId}
                          onChange={(e) => setSelectedRecordId(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          {records.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Duration (days)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={durationDays}
                        onChange={(e) =>
                          setDurationDays(Number(e.target.value) || 30)
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={granting}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        {granting ? "Granting..." : "Grant Access"}
                      </button>
                    </div>
                  </form>
                )}

                <h3 className="mt-6 text-sm font-semibold text-slate-900">
                  Access Grants (Active &amp; Historical)
                </h3>
                {grants.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No access grants issued yet.
                  </p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                      <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Doctor</th>
                          <th className="px-3 py-2">Scope</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Expires</th>
                          <th className="px-3 py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {grants.map((g) => (
                          <tr key={g.id}>
                            <td className="px-3 py-2 font-medium text-slate-800">
                              {g.doctor.user.fullName}
                              <span className="block font-normal text-slate-500">
                                {g.doctor.hospital.name}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {g.scope.replaceAll("_", " ")}
                              {g.record ? ` (${g.record.title})` : ""}
                            </td>
                            <td className="px-3 py-2">
                              <StatusBadge status={g.status} />
                            </td>
                            <td className="px-3 py-2 text-slate-500">
                              {new Date(g.expiresAt).toLocaleDateString()}
                            </td>
                            <td className="px-3 py-2 text-right">
                              {g.status === "ACTIVE" && (
                                <button
                                  type="button"
                                  onClick={() => handleRevokeGrant(g.id)}
                                  className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Revoke
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div>
              <NotificationsPanel
                notifications={notifications}
                unreadCount={unreadCount}
                onMarkRead={loadDashboard}
              />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">
              Recent Activity &amp; Audit History
            </h2>
            <AuditLogList logs={auditLogs} />
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
