"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Clock,
  FileText,
  Search,
  Send,
  Users,
} from "lucide-react";
import { AuditLogList } from "@/components/AuditLogList";
import { DashboardShell } from "@/components/DashboardShell";
import { NotificationsPanel } from "@/components/NotificationsPanel";
import { RecordTable } from "@/components/RecordTable";
import { RecordUploadForm } from "@/components/RecordUploadForm";
import { StatCard } from "@/components/StatCard";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/hooks/useAuth";
import { apiGet, apiPost } from "@/lib/api";
import type {
  AccessRequestDto,
  AuditLogDto,
  MedicalRecordDto,
  NotificationDto,
} from "@/types/ehr";

interface DoctorSummaryResponse {
  profile: {
    id: string;
    specialization: string;
    licenseNumber: string;
    verificationStatus: string;
    canUploadRecords: boolean;
    hospital: { id: string; name: string };
  };
  stats: {
    accessiblePatientCount: number;
    activeGrantCount: number;
    pendingRequestsCount: number;
    unreadNotificationCount: number;
  };
}

interface AccessiblePatientItem {
  patientId: string;
  opaqueId: string;
  fullName: string;
  email: string;
  bloodGroup: string | null;
  grantCount: number;
}

interface SearchedPatient {
  patientId: string;
  opaqueId: string;
  fullName: string;
  email: string;
}

export default function DoctorDashboardPage() {
  const { user } = useAuth();

  const [summary, setSummary] = useState<DoctorSummaryResponse | null>(null);
  const [patients, setPatients] = useState<AccessiblePatientItem[]>([]);
  const [records, setRecords] = useState<MedicalRecordDto[]>([]);
  const [requests, setRequests] = useState<AccessRequestDto[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Patient search & access request
  const [identifier, setIdentifier] = useState("");
  const [foundPatient, setFoundPatient] = useState<SearchedPatient | null>(
    null,
  );
  const [purpose, setPurpose] = useState("");
  const [durationDays, setDurationDays] = useState(30);
  const [requesting, setRequesting] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const [
        summaryData,
        patientsData,
        recordsData,
        requestsData,
        auditData,
        notifData,
      ] = await Promise.all([
        apiGet<DoctorSummaryResponse>("/doctors/me"),
        apiGet<{ patients: AccessiblePatientItem[] }>("/doctors/patients"),
        apiGet<{ items: MedicalRecordDto[] }>("/records?limit=50"),
        apiGet<{ items: AccessRequestDto[] }>("/access-requests?limit=50"),
        apiGet<{ items: AuditLogDto[] }>("/audit-logs?limit=25"),
        apiGet<{ items: NotificationDto[]; unreadCount: number }>(
          "/notifications?limit=20",
        ),
      ]);

      setError(null);
      setSummary(summaryData);
      setPatients(patientsData.patients);
      setRecords(recordsData.items);
      setRequests(requestsData.items);
      setAuditLogs(auditData.items);
      setNotifications(notifData.items);
      setUnreadCount(notifData.unreadCount);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load doctor dashboard",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role !== "DOCTOR") return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadDashboard();
    });
    return () => {
      active = false;
    };
  }, [loadDashboard, user?.role]);

  const handleSearchPatient = async () => {
    if (identifier.trim().length < 3) {
      setError("Enter a valid patient email or opaque ID.");
      return;
    }
    setError(null);
    setMessage(null);
    try {
      const data = await apiGet<{ patient: SearchedPatient }>(
        `/doctors/patients/search?identifier=${encodeURIComponent(identifier.trim())}`,
      );
      setFoundPatient(data.patient);
    } catch (err) {
      setFoundPatient(null);
      setError(err instanceof Error ? err.message : "Patient not found");
    }
  };

  const handleRequestAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!foundPatient) return;
    setRequesting(true);
    setError(null);
    setMessage(null);
    try {
      await apiPost("/access-requests", {
        patientId: foundPatient.patientId,
        scope: "ALL_RECORDS",
        purpose: purpose.trim(),
        requestedDurationDays: durationDays,
      });
      setMessage(`Access request sent to ${foundPatient.fullName}.`);
      setPurpose("");
      setFoundPatient(null);
      setIdentifier("");
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to submit access request",
      );
    } finally {
      setRequesting(false);
    }
  };

  return (
    <DashboardShell
      allowedRole="DOCTOR"
      title="Clinician Portal"
      subtitle={
        summary
          ? `${summary.profile.specialization} · ${summary.profile.hospital.name} (License: ${summary.profile.licenseNumber})`
          : "Access approved patient records and request patient consent."
      }
    >
      {error && (
        <div className="mb-6 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {message}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Accessible Patients"
          value={summary?.stats.accessiblePatientCount ?? 0}
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          label="Approved Records"
          value={records.length}
          icon={<FileText className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Requests"
          value={summary?.stats.pendingRequestsCount ?? 0}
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
          Loading clinician portal...
        </div>
      ) : (
        <div className="mt-8 space-y-8">
          <section className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-slate-900">
                  Request Access to Patient Records
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Look up a patient by exact email or opaque identifier to
                  submit a consent request.
                </p>

                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Patient email or opaque ID"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleSearchPatient}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
                  >
                    <Search className="h-4 w-4" />
                    Find Patient
                  </button>
                </div>

                {foundPatient && (
                  <form
                    onSubmit={handleRequestAccess}
                    className="mt-4 space-y-3 rounded-lg border border-teal-200 bg-teal-50/40 p-4"
                  >
                    <p className="text-xs font-medium text-teal-900">
                      Patient: {foundPatient.fullName} ({foundPatient.email})
                    </p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-medium text-slate-700">
                          Clinical Purpose
                        </label>
                        <input
                          type="text"
                          required
                          minLength={5}
                          value={purpose}
                          onChange={(e) => setPurpose(e.target.value)}
                          placeholder="e.g., Cardiology consultation review"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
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
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={requesting}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      {requesting ? "Sending..." : "Submit Access Request"}
                    </button>
                  </form>
                )}
              </div>

              {summary?.profile.canUploadRecords && (
                <RecordUploadForm onUploaded={loadDashboard} />
              )}
            </div>

            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Accessible Patients ({patients.length})
                </h3>
                {patients.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No active patient grants yet.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2 text-xs">
                    {patients.map((p) => (
                      <li
                        key={p.patientId}
                        className="rounded-lg border border-slate-100 bg-slate-50 p-2.5"
                      >
                        <p className="font-semibold text-slate-800">
                          {p.fullName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {p.opaqueId}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <NotificationsPanel
                notifications={notifications}
                unreadCount={unreadCount}
                onMarkRead={loadDashboard}
              />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">
              Approved Patient Records
            </h2>
            <RecordTable
              records={records}
              allowDownload={true}
              showPatientColumn={true}
            />
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">
              Submitted Access Requests
            </h2>
            {requests.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                No access requests submitted yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Patient</th>
                      <th className="px-4 py-3">Scope</th>
                      <th className="px-4 py-3">Purpose</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Requested</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {requests.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {r.patient.user.fullName}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {r.scope.replaceAll("_", " ")}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {r.purpose}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {new Date(r.requestedAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">
              Your Access History
            </h2>
            <AuditLogList logs={auditLogs} />
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
