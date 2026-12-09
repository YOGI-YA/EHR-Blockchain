"use client";

import { useState } from "react";
import { Search, Upload } from "lucide-react";
import { apiGet, apiUpload } from "@/lib/api";
import type { RecordType } from "@/types/ehr";

interface LocatedPatient {
  patientId: string;
  opaqueId: string;
  fullName: string;
  email: string;
}

export function RecordUploadForm({
  onUploaded,
}: {
  onUploaded?: () => void;
}) {
  const [identifier, setIdentifier] = useState("");
  const [locatedPatient, setLocatedPatient] = useState<LocatedPatient | null>(
    null,
  );
  const [searching, setSearching] = useState(false);

  const [title, setTitle] = useState("");
  const [recordType, setRecordType] = useState<RecordType>("LAB_REPORT");
  const [file, setFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleLookupPatient = async () => {
    if (identifier.trim().length < 3) {
      setError("Enter a patient email or opaque ID (at least 3 characters).");
      return;
    }
    setSearching(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiGet<{ patient: LocatedPatient }>(
        `/doctors/patients/search?identifier=${encodeURIComponent(identifier.trim())}`,
      );
      setLocatedPatient(data.patient);
    } catch (err) {
      setLocatedPatient(null);
      setError(err instanceof Error ? err.message : "Patient not found");
    } finally {
      setSearching(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locatedPatient) {
      setError("Please locate a patient first.");
      return;
    }
    if (!file) {
      setError("Please select a medical document (PDF, PNG, JPEG, or TXT).");
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const formData = new FormData();
      formData.append("patientId", locatedPatient.patientId);
      formData.append("title", title.trim());
      formData.append("recordType", recordType);
      formData.append("file", file);

      await apiUpload("/records", formData);
      setSuccess(
        `Encrypted & uploaded "${title.trim()}" for ${locatedPatient.fullName}.`,
      );
      setTitle("");
      setFile(null);
      onUploaded?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to upload medical record",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      <h3 className="text-base font-semibold text-slate-900">
        Upload Encrypted Medical Record
      </h3>
      <p className="mt-1 text-xs text-slate-500">
        Files are hashed (SHA-256) and encrypted (AES-256-GCM) on the backend
        before off-chain storage and blockchain registration.
      </p>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="Patient email or opaque ID"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
        />
        <button
          type="button"
          onClick={handleLookupPatient}
          disabled={searching}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-100 disabled:opacity-50"
        >
          <Search className="h-4 w-4" />
          {searching ? "Searching..." : "Locate Patient"}
        </button>
      </div>

      {locatedPatient && (
        <div className="mt-3 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900">
          Target Patient: <span className="font-semibold">{locatedPatient.fullName}</span> ({locatedPatient.email}) · Opaque ID:{" "}
          <span className="font-mono">{locatedPatient.opaqueId}</span>
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}
      {success && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {success}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Document Title
          </label>
          <input
            type="text"
            required
            minLength={2}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Complete Blood Count"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-600"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Record Type
          </label>
          <select
            value={recordType}
            onChange={(e) => setRecordType(e.target.value as RecordType)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-600"
          >
            <option value="LAB_REPORT">Lab Report</option>
            <option value="PRESCRIPTION">Prescription</option>
            <option value="IMAGING">Imaging</option>
            <option value="DISCHARGE_SUMMARY">Discharge Summary</option>
            <option value="GENERAL">General</option>
          </select>
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Medical File (PDF, PNG, JPEG, TXT · max 10 MB)
          </label>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.txt"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-200"
          />
        </div>

        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-800 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            {submitting ? "Encrypting & Uploading..." : "Upload Encrypted Record"}
          </button>
        </div>
      </form>
    </div>
  );
}
