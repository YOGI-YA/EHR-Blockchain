"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  HelpCircle,
  ShieldAlert,
} from "lucide-react";

type StatusVariant = "success" | "warning" | "danger" | "neutral" | "info";

const VARIANT_CLASSES: Record<StatusVariant, string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  danger: "border-rose-200 bg-rose-50 text-rose-800",
  info: "border-sky-200 bg-sky-50 text-sky-800",
  neutral: "border-slate-200 bg-slate-100 text-slate-700",
};

const STATUS_MAP: Record<string, { label: string; variant: StatusVariant }> = {
  VERIFIED: { label: "Verified", variant: "success" },
  VERIFICATION_FAILED: { label: "Verification Failed", variant: "danger" },
  VERIFICATION_UNAVAILABLE: {
    label: "Verification Unavailable",
    variant: "warning",
  },
  ACTIVE: { label: "Active", variant: "success" },
  PENDING_CHAIN: { label: "Pending Chain", variant: "warning" },
  CHAIN_FAILED: { label: "Chain Failed", variant: "danger" },
  ARCHIVED: { label: "Archived", variant: "neutral" },
  PENDING: { label: "Pending", variant: "warning" },
  APPROVED: { label: "Approved", variant: "success" },
  REJECTED: { label: "Rejected", variant: "danger" },
  CANCELLED: { label: "Cancelled", variant: "neutral" },
  REVOKED: { label: "Revoked", variant: "danger" },
  EXPIRED: { label: "Expired", variant: "neutral" },
  VERIFIED_DOCTOR: { label: "Verified", variant: "success" },
  SUSPENDED: { label: "Suspended", variant: "danger" },
};

export function StatusBadge({
  status,
  labelOverride,
}: {
  status: string;
  labelOverride?: string;
}) {
  const mapped = STATUS_MAP[status] ?? {
    label: status.replaceAll("_", " "),
    variant: "neutral" as StatusVariant,
  };

  const Icon =
    mapped.variant === "success"
      ? CheckCircle2
      : mapped.variant === "danger"
        ? ShieldAlert
        : mapped.variant === "warning"
          ? Clock
          : mapped.variant === "info"
            ? AlertCircle
            : HelpCircle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${VARIANT_CLASSES[mapped.variant]}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {labelOverride ?? mapped.label}
    </span>
  );
}
