"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Building2,
  FileText,
  Mail,
  Stethoscope,
  UserPlus,
} from "lucide-react";
import { AuditLogList } from "@/components/AuditLogList";
import { DashboardShell } from "@/components/DashboardShell";
import { RecordTable } from "@/components/RecordTable";
import { RecordUploadForm } from "@/components/RecordUploadForm";
import { StatCard } from "@/components/StatCard";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/hooks/useAuth";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import type {
  AuditLogDto,
  DoctorVerificationStatus,
  HospitalDoctorItem,
  HospitalDto,
  MedicalRecordDto,
} from "@/types/ehr";

export default function HospitalDashboardPage() {
  const { user } = useAuth();
  const hospitalId = user?.hospitalAdminProfile?.hospitalId;

  const [hospital, setHospital] = useState<HospitalDto | null>(null);
  const [doctors, setDoctors] = useState<HospitalDoctorItem[]>([]);
  const [records, setRecords] = useState<MedicalRecordDto[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [invitePreview, setInvitePreview] = useState<string | null>(null);

  // Invite-based doctor provisioning form (no admin-chosen password)
  const [docName, setDocName] = useState("");
  const [docEmail, setDocEmail] = useState("");
  const [docSpec, setDocSpec] = useState("");
  const [docLicense, setDocLicense] = useState("");
  const [canUpload, setCanUpload] = useState(true);
  const [creatingDoc, setCreatingDoc] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!hospitalId) return;
    try {
      const [hospData, docsData, recordsData, auditData] = await Promise.all([
        apiGet<{ hospital: HospitalDto }>(`/hospitals/${hospitalId}`),
        apiGet<{ doctors: HospitalDoctorItem[] }>(
          `/hospitals/${hospitalId}/doctors`,
        ),
        apiGet<{ items: MedicalRecordDto[] }>("/records?limit=50"),
        apiGet<{ items: AuditLogDto[] }>("/audit-logs?limit=30"),
      ]);
      setError(null);
      setHospital(hospData.hospital);
      setDoctors(docsData.doctors);
      setRecords(recordsData.items);
      setAuditLogs(auditData.items);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load hospital dashboard",
      );
    } finally {
      setLoading(false);
    }
  }, [hospitalId]);

  useEffect(() => {
    if (user?.role !== "HOSPITAL_ADMIN" || !hospitalId) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadDashboard();
    });
    return () => {
      active = false;
    };
  }, [hospitalId, loadDashboard, user?.role]);

  const handleProvisionDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hospitalId) return;
    setCreatingDoc(true);
    setError(null);
    setMessage(null);
    setInvitePreview(null);
    try {
      const res = await apiPost<{
        invitation: { previewUrl?: string };
      }>(`/hospitals/${hospitalId}/doctors`, {
        fullName: docName,
        email: docEmail,
        specialization: docSpec,
        licenseNumber: docLicense,
        canUploadRecords: canUpload,
      });
      setMessage(
        `Activation invitation issued for ${docName} (${docEmail}). They will set their own password.`,
      );
      setInvitePreview(res.invitation.previewUrl ?? null);
      setDocName("");
      setDocEmail("");
      setDocSpec("");
      setDocLicense("");
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to invite doctor",
      );
    } finally {
      setCreatingDoc(false);
    }
  };

  const handleReissueInvite = async (docId: string) => {
    if (!hospitalId) return;
    setError(null);
    setMessage(null);
    setInvitePreview(null);
    try {
      const res = await apiPost<{ invitation: { previewUrl?: string } }>(
        `/hospitals/${hospitalId}/doctors/${docId}/reissue-invite`,
      );
      setMessage("Fresh activation invitation issued.");
      setInvitePreview(res.invitation.previewUrl ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reissue invitation",
      );
    }
  };

  const handleToggleDoctorUpload = async (doc: HospitalDoctorItem) => {
    if (!hospitalId) return;
    setError(null);
    try {
      await apiPatch(`/hospitals/${hospitalId}/doctors/${doc.id}`, {
        canUploadRecords: !doc.canUploadRecords,
      });
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update doctor",
      );
    }
  };

  const handleStatusChange = async (
    docId: string,
    verificationStatus: DoctorVerificationStatus,
  ) => {
    if (!hospitalId) return;
    setError(null);
    try {
      await apiPatch(`/hospitals/${hospitalId}/doctors/${docId}`, {
        verificationStatus,
      });
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update doctor status",
      );
    }
  };

  return (
    <DashboardShell
      allowedRole="HOSPITAL_ADMIN"
      title={hospital ? hospital.name : "Hospital Administration"}
      subtitle={
        hospital
          ? `Reg. Code: ${hospital.registrationCode} · ${hospital.address} · ${hospital.contactEmail}`
          : "Manage associated doctors, monitor encrypted uploads, and review hospital audit activity."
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
          {invitePreview && (
            <div className="mt-2 rounded border border-emerald-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 break-all">
              Dev Activation Link: {invitePreview}
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Hospital Code"
          value={hospital?.registrationCode ?? "—"}
          icon={<Building2 className="h-5 w-5" />}
        />
        <StatCard
          label="Associated Doctors"
          value={doctors.length}
          icon={<Stethoscope className="h-5 w-5" />}
        />
        <StatCard
          label="Hospital Record Uploads"
          value={records.length}
          hint="Metadata monitoring only"
          icon={<FileText className="h-5 w-5" />}
        />
        <StatCard
          label="Audit Events"
          value={auditLogs.length}
          icon={<Activity className="h-5 w-5" />}
        />
      </div>

      {loading ? (
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading hospital dashboard...
        </div>
      ) : (
        <div className="mt-8 space-y-8">
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-semibold text-slate-900">
                Invite Hospital Doctor
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Doctors receive a single-use activation link to set their own
                credentials securely.
              </p>

              <form
                onSubmit={handleProvisionDoctor}
                className="mt-4 grid gap-3 sm:grid-cols-2"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={docName}
                    onChange={(e) => setDocName(e.target.value)}
                    placeholder="Dr. Priya Menon"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={docEmail}
                    onChange={(e) => setDocEmail(e.target.value)}
                    placeholder="doctor@hospital.org"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Specialization
                  </label>
                  <input
                    type="text"
                    required
                    value={docSpec}
                    onChange={(e) => setDocSpec(e.target.value)}
                    placeholder="Cardiology"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    License Number
                  </label>
                  <input
                    type="text"
                    required
                    value={docLicense}
                    onChange={(e) => setDocLicense(e.target.value)}
                    placeholder="MCI-2026-001"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={canUpload}
                      onChange={(e) => setCanUpload(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700"
                    />
                    Authorize medical record uploads
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={creatingDoc}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    {creatingDoc ? "Sending Invite..." : "Invite Doctor"}
                  </button>
                </div>
              </form>
            </div>

            <RecordUploadForm onUploaded={loadDashboard} />
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">
              Associated Doctors
            </h2>
            {doctors.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                No doctors provisioned for this hospital yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Doctor</th>
                      <th className="px-4 py-3">Specialization</th>
                      <th className="px-4 py-3">License</th>
                      <th className="px-4 py-3">Account</th>
                      <th className="px-4 py-3">Verification</th>
                      <th className="px-4 py-3">Upload</th>
                      <th className="px-4 py-3 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {doctors.map((d) => (
                      <tr key={d.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {d.user.fullName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {d.user.email}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {d.specialization}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {d.licenseNumber}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {d.user.activatedAt ? "Activated" : "Pending Invite"}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            status={
                              d.verificationStatus === "VERIFIED"
                                ? "VERIFIED_DOCTOR"
                                : d.verificationStatus
                            }
                          />
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => handleToggleDoctorUpload(d)}
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              d.canUploadRecords
                                ? "border border-teal-200 bg-teal-50 text-teal-800"
                                : "border border-slate-200 bg-slate-100 text-slate-600"
                            }`}
                          >
                            {d.canUploadRecords ? "Allowed" : "Disabled"}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-2">
                            {!d.user.activatedAt && (
                              <button
                                type="button"
                                onClick={() => handleReissueInvite(d.id)}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <Mail className="h-3 w-3" />
                                Reissue
                              </button>
                            )}
                            {d.verificationStatus === "VERIFIED" ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleStatusChange(d.id, "SUSPENDED")
                                }
                                className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                              >
                                Suspend
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  handleStatusChange(d.id, "VERIFIED")
                                }
                                className="rounded border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100"
                              >
                                Verify
                              </button>
                            )}
                          </div>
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
              Hospital Record Upload Activity
            </h2>
            <p className="mb-3 text-xs text-slate-500">
              Hospital administrators monitor upload metadata and blockchain
              anchoring without direct document decryption access.
            </p>
            <RecordTable
              records={records}
              allowDownload={false}
              allowAnchorRetry={true}
              showPatientColumn={true}
              onUpdated={loadDashboard}
            />
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">
              Hospital Audit History
            </h2>
            <AuditLogList logs={auditLogs} />
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
