"use client";

import { useState } from "react";
import { Download, FileCheck2, RefreshCw, ShieldCheck } from "lucide-react";
import { apiDownloadRecord, apiGet, apiPost } from "@/lib/api";
import type { MedicalRecordDto, RecordVerificationDto } from "@/types/ehr";
import { StatusBadge } from "./StatusBadge";

export function RecordTable({
  records,
  allowDownload,
  allowAnchorRetry = false,
  showPatientColumn = false,
  onUpdated,
}: {
  records: MedicalRecordDto[];
  allowDownload: boolean;
  allowAnchorRetry?: boolean;
  showPatientColumn?: boolean;
  onUpdated?: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [verification, setVerification] = useState<RecordVerificationDto | null>(
    null,
  );

  const handleVerify = async (recordId: string) => {
    setBusyId(recordId);
    setError(null);
    try {
      const data = await apiGet<{ verification: RecordVerificationDto }>(
        `/records/${recordId}/verify`,
      );
      setVerification(data.verification);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to verify record integrity",
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (record: MedicalRecordDto) => {
    setBusyId(record.id);
    setError(null);
    try {
      await apiDownloadRecord(record.id, record.originalFileName);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to download record",
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAnchorRetry = async (recordId: string) => {
    setBusyId(recordId);
    setError(null);
    try {
      await apiPost(`/records/${recordId}/anchor`);
      onUpdated?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to anchor record on chain",
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {verification && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium text-slate-900">
              <ShieldCheck className="h-4 w-4 text-teal-700" />
              <span>Integrity Verification Report</span>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge status={verification.integrityStatus} />
              <button
                type="button"
                onClick={() => setVerification(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Dismiss
              </button>
            </div>
          </div>
          <p className="mt-2 text-slate-700">{verification.reason}</p>
          <div className="mt-3 grid gap-2 font-mono text-xs text-slate-600 sm:grid-cols-2">
            <div className="truncate">
              <span className="font-semibold text-slate-700">Registered SHA-256: </span>
              {verification.registeredSha256}
            </div>
            <div className="truncate">
              <span className="font-semibold text-slate-700">Computed SHA-256: </span>
              {verification.computedSha256 ?? "N/A"}
            </div>
            <div className="truncate">
              <span className="font-semibold text-slate-700">Chain Record ID: </span>
              {verification.blockchainRecordId}
            </div>
            <div className="truncate">
              <span className="font-semibold text-slate-700">Tx Hash: </span>
              {verification.blockchainTxHash ?? "Not anchored"}
            </div>
            <div className="truncate sm:col-span-2">
              <span className="font-semibold text-slate-700">Off-Chain Storage: </span>
              {verification.storageProvider}
              {verification.ipfsCid ? ` · CID: ${verification.ipfsCid}` : ""}
            </div>
          </div>
        </div>
      )}

      {records.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          No medical records available yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Record</th>
                <th className="px-4 py-3">Type</th>
                {showPatientColumn && <th className="px-4 py-3">Patient</th>}
                <th className="px-4 py-3">Hospital</th>
                <th className="px-4 py-3">Chain Status</th>
                <th className="px-4 py-3">Uploaded</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{rec.title}</p>
                    <p className="font-mono text-xs text-slate-500">
                      SHA-256: {rec.sha256Hash.slice(0, 14)}...
                    </p>
                    {rec.ipfsCid && (
                      <p className="font-mono text-[11px] text-teal-700">
                        IPFS CID: {rec.ipfsCid.slice(0, 14)}...
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {rec.recordType.replaceAll("_", " ")}
                  </td>
                  {showPatientColumn && (
                    <td className="px-4 py-3">
                      <p className="text-slate-800">{rec.patient.user.fullName}</p>
                      <p className="font-mono text-xs text-slate-400">
                        {rec.patient.opaqueId.slice(0, 12)}...
                      </p>
                    </td>
                  )}
                  <td className="px-4 py-3 text-slate-600">
                    {rec.hospital.name}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={rec.status} />
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    {new Date(rec.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={busyId === rec.id}
                        onClick={() => handleVerify(rec.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        Verify
                      </button>

                      {allowDownload && (
                        <button
                          type="button"
                          disabled={busyId === rec.id}
                          onClick={() => handleDownload(rec)}
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-teal-800 disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </button>
                      )}

                      {allowAnchorRetry && rec.status !== "ACTIVE" && (
                        <button
                          type="button"
                          disabled={busyId === rec.id}
                          onClick={() => handleAnchorRetry(rec.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Anchor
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
    </div>
  );
}
