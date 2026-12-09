"use client";

import { Bell, Check } from "lucide-react";
import { apiPatch } from "@/lib/api";
import type { NotificationDto } from "@/types/ehr";

export function NotificationsPanel({
  notifications,
  unreadCount,
  onMarkRead,
}: {
  notifications: NotificationDto[];
  unreadCount: number;
  onMarkRead: () => void;
}) {
  const handleRead = async (id: string) => {
    await apiPatch(`/notifications/${id}/read`);
    onMarkRead();
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-teal-700" />
          <h3 className="text-sm font-semibold text-slate-900">
            Notifications
          </h3>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
          {unreadCount} unread
        </span>
      </div>

      {notifications.length === 0 ? (
        <p className="text-xs text-slate-500">No notifications yet.</p>
      ) : (
        <ul className="space-y-3">
          {notifications.map((n) => (
            <li
              key={n.id}
              className={`rounded-lg border p-3 text-xs ${
                n.isRead
                  ? "border-slate-100 bg-slate-50/50 text-slate-600"
                  : "border-teal-200 bg-teal-50/40 text-slate-900"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{n.title}</p>
                  <p className="mt-0.5 text-slate-600">{n.message}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => handleRead(n.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-teal-300 bg-white px-2 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-50"
                  >
                    <Check className="h-3 w-3" />
                    Read
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
