"use client";

import type { AuditLogDto } from "@/types/ehr";

export function AuditLogList({ logs }: { logs: AuditLogDto[] }) {
  if (logs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
        No audit events recorded yet.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
        <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3">Action</th>
            <th className="px-4 py-3">Actor</th>
            <th className="px-4 py-3">Resource</th>
            <th className="px-4 py-3">Tx Ref</th>
            <th className="px-4 py-3">Timestamp</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {logs.map((log) => (
            <tr key={log.id} className="hover:bg-slate-50/70">
              <td className="px-4 py-3 font-mono text-xs font-medium text-slate-800">
                {log.action}
              </td>
              <td className="px-4 py-3 text-slate-600">
                {log.actor ? `${log.actor.fullName} (${log.actor.role})` : "System"}
              </td>
              <td className="px-4 py-3 text-slate-600">
                {log.resourceType}
              </td>
              <td className="px-4 py-3 font-mono text-xs text-slate-500">
                {log.transactionRef
                  ? `${log.transactionRef.slice(0, 14)}...`
                  : "Off-chain"}
              </td>
              <td className="px-4 py-3 text-xs text-slate-500">
                {new Date(log.createdAt).toLocaleString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
