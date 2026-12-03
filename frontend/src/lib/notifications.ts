import { apiGet, apiPatch } from "@/lib/api-client";
import { isCrewRole } from "@/lib/constants";
import type { ViewKey } from "@/store/app-store";

export const NOTIFICATIONS_CHANGED_EVENT = "equideli:notifications-changed";

export interface NotificationItem {
  notificationId: string;
  type: string;
  title: string;
  message: string | null;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  read: boolean;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationDestination {
  view: ViewKey;
  params: Record<string, string>;
}

export interface NotificationTypeMeta {
  label: string;
  badgeClass: string;
  dotClass: string;
}

export const NOTIFICATION_TYPE_CONFIG: Record<string, NotificationTypeMeta> = {
  REQUEST_STATUS: {
    label: "Yêu cầu",
    badgeClass: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    dotClass: "bg-amber-400",
  },
  PLAN_UPDATE: {
    label: "Kế hoạch",
    badgeClass: "bg-sky-500/15 text-sky-400 border-sky-500/30",
    dotClass: "bg-sky-400",
  },
  ASSIGNMENT: {
    label: "Phân công",
    badgeClass: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
    dotClass: "bg-indigo-400",
  },
  INCIDENT_SOS: {
    label: "SOS Khẩn cấp",
    badgeClass: "bg-rose-500/20 text-rose-400 border-rose-500/40 animate-pulse",
    dotClass: "bg-rose-500",
  },
  INSPECTION_UPDATE: {
    label: "Kiểm tra",
    badgeClass: "bg-purple-500/15 text-purple-400 border-purple-500/30",
    dotClass: "bg-purple-400",
  },
  QUARANTINE: {
    label: "Kiểm dịch",
    badgeClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    dotClass: "bg-emerald-400",
  },
  INVOICE: {
    label: "Hóa đơn",
    badgeClass: "bg-teal-500/15 text-teal-400 border-teal-500/30",
    dotClass: "bg-teal-400",
  },
  SYSTEM: {
    label: "Hệ thống",
    badgeClass: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
    dotClass: "bg-zinc-400",
  },
};

export function getNotificationTypeMeta(type: string): NotificationTypeMeta {
  return (
    NOTIFICATION_TYPE_CONFIG[type] ?? {
      label: "Thông báo",
      badgeClass: "bg-muted text-muted-foreground border-border",
      dotClass: "bg-primary",
    }
  );
}

export function notificationDestination(
  notification: NotificationItem,
  roleId: string,
): NotificationDestination | null {
  const id = notification.relatedEntityId;
  if (!id) return null;

  switch (notification.relatedEntityType) {
    case "transport_requests":
      return isCrewRole(roleId) ? null : { view: "request-detail", params: { id } };
    case "transport_plans":
      if (isCrewRole(roleId)) return { view: "trip-detail", params: { id } };
      return ["CUSTOMER", "LOGISTICS_MANAGER", "TRANSPORT_SPECIALIST", "FLEET_COORDINATOR"].includes(roleId)
        ? { view: "plan-detail", params: { id } }
        : null;
    case "invoices":
      return ["CUSTOMER", "LOGISTICS_MANAGER"].includes(roleId)
        ? { view: "invoice-detail", params: { id } }
        : null;
    case "inspection_statuses":
      return roleId === "TRANSPORT_SPECIALIST"
        ? { view: "inspection-detail", params: { id } }
        : null;
    default:
      return null;
  }
}

interface UnreadCountResponse {
  count: number;
}

export const getNotifications = (unreadOnly = false) =>
  apiGet<NotificationItem[]>(`/notifications?unreadOnly=${unreadOnly}`);

export const getUnreadNotificationCount = async () =>
  (await apiGet<UnreadCountResponse>("/notifications/unread-count")).count;

export const markNotificationRead = (notificationId: string) =>
  apiPatch<NotificationItem>(`/notifications/${notificationId}/read`);

export const markAllNotificationsRead = () =>
  apiPatch<UnreadCountResponse>("/notifications/read-all");

export function notifyNotificationsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
  }
}

export function notificationDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Thời gian chưa xác định"
    : date.toLocaleString("vi-VN");
}

/**
 * Âm thanh cảnh báo tổng hợp qua HTML5 Web Audio API:
 * - Chuông êm dịu cho thông báo thường
 * - Âm kép báo động rõ ràng cho sự cố SOS
 */
export function playNotificationChime(isSos = false): void {
  if (typeof window === "undefined") return;
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (isSos) {
      // SOS: Âm cảnh báo hai nốt khẩn cấp
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(880, ctx.currentTime); // A5
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.15); // E5
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    } else {
      // Thông báo thông thường: Chuông nhẹ nhàng
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.1); // A5
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    }
  } catch {
    // Trình duyệt có thể chặn autoplay trước khi user gesture tương tác
  }
}
