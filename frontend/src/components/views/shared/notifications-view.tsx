"use client";

import { useCallback, useEffect, useState, useMemo } from "react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Bell,
  CheckCheck,
  AlertTriangle,
  FileText,
  MapPin,
  ClipboardList,
  ShieldAlert,
  ArrowRight,
  Filter,
} from "lucide-react";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATIONS_CHANGED_EVENT,
  notifyNotificationsChanged,
  notificationDestination,
  notificationDate,
  getNotificationTypeMeta,
  type NotificationItem,
} from "@/lib/notifications";
import { useToast } from "@/hooks/use-toast";
import { useAppStore } from "@/store/app-store";

type FilterTab = "ALL" | "UNREAD" | "REQUEST" | "TRIP" | "ALERT" | "COMPLIANCE";

export function NotificationsView() {
  const { user, navigate } = useAppStore();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("ALL");
  const { toast } = useToast();

  const load = useCallback(async () => {
    try {
      const notifications = await getNotifications();
      setItems(notifications);
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Không thể tải thông báo.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const onNotificationsChanged = () => { void load(); };
    getNotifications()
      .then((notifications) => {
        if (active) {
          setItems(notifications);
          setError("");
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Không thể tải thông báo.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onNotificationsChanged);
    return () => {
      active = false;
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onNotificationsChanged);
    };
  }, [load]);

  const markRead = async (item: NotificationItem) => {
    try {
      await markNotificationRead(item.notificationId);
      setItems((current) => current.map((notification) =>
        notification.notificationId === item.notificationId ? { ...notification, read: true } : notification
      ));
      notifyNotificationsChanged();
    } catch (actionError) {
      toast({
        title: "Không thể cập nhật thông báo",
        description: actionError instanceof Error ? actionError.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    }
  };

  const markAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setItems((current) => current.map((item) => ({ ...item, read: true })));
      notifyNotificationsChanged();
      toast({
        title: "Thành công",
        description: "Đã đánh dấu tất cả thông báo là đã đọc.",
      });
    } catch (actionError) {
      toast({
        title: "Không thể cập nhật thông báo",
        description: actionError instanceof Error ? actionError.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    }
  };

  const openRelatedEntity = async (item: NotificationItem) => {
    if (!user) return;
    const destination = notificationDestination(item, user.roleId);
    if (!destination) return;
    try {
      if (!item.read) {
        await markNotificationRead(item.notificationId);
        setItems((current) => current.map((notification) =>
          notification.notificationId === item.notificationId ? { ...notification, read: true } : notification
        ));
        notifyNotificationsChanged();
      }
      navigate(destination.view, destination.params);
    } catch (actionError) {
      toast({
        title: "Không thể mở nội dung thông báo",
        description: actionError instanceof Error ? actionError.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    }
  };

  const unreadCount = items.filter((item) => !item.read).length;

  const filteredItems = useMemo(() => {
    switch (activeTab) {
      case "UNREAD":
        return items.filter((item) => !item.read);
      case "REQUEST":
        return items.filter((item) => item.type === "REQUEST_STATUS");
      case "TRIP":
        return items.filter((item) => item.type === "PLAN_UPDATE" || item.type === "ASSIGNMENT");
      case "ALERT":
        return items.filter((item) => item.type === "INCIDENT_SOS");
      case "COMPLIANCE":
        return items.filter((item) => item.type === "INSPECTION_UPDATE" || item.type === "QUARANTINE");
      default:
        return items;
    }
  }, [items, activeTab]);

  const tabs: { key: FilterTab; label: string; count?: number; icon?: React.ReactNode }[] = [
    { key: "ALL", label: "Tất cả", count: items.length },
    { key: "UNREAD", label: "Chưa đọc", count: unreadCount },
    { key: "REQUEST", label: "Yêu cầu", icon: <FileText className="h-3.5 w-3.5" /> },
    { key: "TRIP", label: "Kế hoạch & Lộ trình", icon: <MapPin className="h-3.5 w-3.5" /> },
    { key: "ALERT", label: "Sự cố SOS", icon: <AlertTriangle className="h-3.5 w-3.5" /> },
    { key: "COMPLIANCE", label: "Kiểm tra & Kiểm dịch", icon: <ClipboardList className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Thông báo & Cảnh báo"
        description="Theo dõi toàn bộ cập nhật thời gian thực về yêu cầu, kế hoạch, định vị GPS và sự cố hành trình"
        icon={<Bell className="h-5 w-5 text-[var(--champagne-gold)]" />}
        actions={unreadCount > 0 ? (
          <Button variant="outline" onClick={() => void markAllRead()} className="gap-2 border-[var(--champagne-gold)]/40 hover:bg-[var(--champagne-gold)]/10 text-[var(--champagne-gold)]">
            <CheckCheck className="h-4 w-4" /> Đánh dấu tất cả đã đọc
          </Button>
        ) : undefined}
      />

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                isActive
                  ? "bg-[var(--champagne-gold)] text-[#171311] shadow-xs font-semibold"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.count === "number" && tab.count > 0 && (
                <span
                  className={`ml-1 rounded-full px-1.5 py-0.2 text-[10px] leading-tight font-bold ${
                    isActive ? "bg-[#171311]/20 text-[#171311]" : "bg-primary/20 text-primary"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <Card><CardContent className="p-12 text-center text-sm text-muted-foreground">Đang tải danh sách thông báo…</CardContent></Card>
      ) : error ? (
        <Card><CardContent className="space-y-3 p-6 text-center">
          <p role="alert" className="text-sm text-destructive">{error}</p>
          <Button variant="outline" onClick={() => void load()}>Thử tải lại</Button>
        </CardContent></Card>
      ) : filteredItems.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center gap-2 p-12 text-center text-muted-foreground">
          <Bell className="h-10 w-10 opacity-30 text-muted-foreground" />
          <p className="text-sm font-medium">Không có thông báo nào trong mục này.</p>
          <p className="text-xs text-muted-foreground">Các cập nhật mới sẽ tự động hiển thị tại đây theo thời gian thực.</p>
        </CardContent></Card>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const typeMeta = getNotificationTypeMeta(item.type);
            const isSos = item.type === "INCIDENT_SOS";
            const destination = notificationDestination(item, user?.roleId ?? "");

            return (
              <Card
                key={item.notificationId}
                className={`transition-all border ${
                  isSos
                    ? "border-rose-500/50 bg-rose-500/[0.06] shadow-sm shadow-rose-950/20"
                    : item.read
                    ? "border-border/60 bg-card/60 opacity-80 hover:opacity-100"
                    : "border-[var(--champagne-gold)]/40 bg-[var(--champagne-gold)]/[0.03] shadow-xs"
                }`}
              >
                <CardContent className="flex flex-col sm:flex-row items-start justify-between gap-4 p-4">
                  <div className="flex min-w-0 items-start gap-3 flex-1">
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                        item.read ? "bg-muted-foreground/30" : typeMeta.dotClass
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${typeMeta.badgeClass}`}>
                          {typeMeta.label}
                        </span>
                        {!item.read && (
                          <span className="rounded-full bg-[var(--champagne-gold)]/20 px-1.5 py-0.2 text-[9px] font-bold text-[var(--champagne-gold)]">
                            MỚI
                          </span>
                        )}
                        <span className="text-xs text-muted-foreground ml-auto">
                          {notificationDate(item.createdAt)}
                        </span>
                      </div>
                      <p className={`text-sm ${item.read ? "font-medium text-foreground" : "font-semibold text-foreground"}`}>
                        {item.title}
                      </p>
                      {item.message && (
                        <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground leading-relaxed">
                          {item.message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                    {destination && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void openRelatedEntity(item)}
                        className="h-8 gap-1 text-xs border-primary/40 hover:bg-primary/10"
                      >
                        <span>Chi tiết</span>
                        <ArrowRight className="h-3 w-3" />
                      </Button>
                    )}
                    {!item.read && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void markRead(item)}
                        className="h-8 text-xs text-muted-foreground hover:text-foreground"
                      >
                        Đánh dấu đã đọc
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
