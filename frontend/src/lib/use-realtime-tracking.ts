/**
 * ============================================================================
 * EQUIDELI — USE REALTIME TRACKING HOOK (PHASE 5)
 * ============================================================================
 * React Hook quản lý việc đăng ký theo dõi GPS & trạng thái hành trình theo thời gian thực:
 * 1. Tự động kết nối WebSocket STOMP tới backend `/ws/tracking`.
 * 2. Đăng ký 2 topic:
 *    - `/topic/transport-plans/{planId}/tracking` (tọa độ GPS, mốc kiểm tra)
 *    - `/topic/transport-plans/{planId}/status` (chuyển đổi trạng thái kế hoạch/chặng)
 * 3. Tự động tính toán độ trễ (Staleness Categorization):
 *    - LIVE: <= 60s
 *    - DELAYED: 60s - 300s
 *    - STALE: > 300s
 *    - NO_GPS: Chưa ghi nhận GPS
 * 4. Tự động gọi callback và đồng bộ dữ liệu REST khi kết nối lại (Auto Catch-up).
 * ============================================================================
 */

import { useEffect, useState, useRef, useCallback } from "react";
import {
  StompClient,
  StompConnectionStatus,
  getSharedStompClient,
} from "./stomp-client";

export type StalenessStatus = "LIVE" | "DELAYED" | "STALE" | "NO_GPS";

export interface TrackingGpsRealtimeEvent {
  eventType: "GPS_UPDATE" | "MANUAL_MILESTONE" | string;
  logId?: string;
  planId: string;
  legId?: string | null;
  source?: "GPS" | "MANUAL" | string;
  milestone?: string | null;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  speedMps?: number | null;
  headingDegrees?: number | null;
  deviceRecordedAt?: string | null;
  serverReceivedAt?: string | null;
  clientEventId?: string | null;
  reportedAt: string;
  reportedBy?: string;
  reportedByName?: string | null;
  stalenessStatus?: StalenessStatus;
}

export interface TrackingStatusRealtimeEvent {
  eventType: "PLAN_STATUS_CHANGED" | "LEG_STATUS_CHANGED" | string;
  planId: string;
  legId?: string | null;
  status: string;
  previousStatus?: string | null;
  message?: string | null;
  timestamp: string;
}

export interface UseRealtimeTrackingOptions {
  planId?: string | null;
  enabled?: boolean;
  initialLatestGps?: {
    lat: number;
    lng: number;
    reportedAt?: string | null;
    accuracyMeters?: number | null;
    speedMps?: number | null;
    headingDegrees?: number | null;
    milestone?: string | null;
    source?: string;
    reportedByName?: string | null;
  } | null;
  onGpsUpdate?: (event: TrackingGpsRealtimeEvent) => void;
  onStatusUpdate?: (event: TrackingStatusRealtimeEvent) => void;
  onCatchUpNeeded?: () => void; // Được gọi khi kết nối lại để frontend fetch lại REST
}

/**
 * Tính toán mức độ trễ của dữ liệu GPS dựa trên thời gian ghi nhận so với hiện tại
 */
export function evaluateGpsStaleness(
  reportedAt?: string | null,
  nowMs: number = Date.now()
): { status: StalenessStatus; diffSeconds: number | null } {
  if (!reportedAt) {
    return { status: "NO_GPS", diffSeconds: null };
  }

  const reportedTime = new Date(reportedAt).getTime();
  if (isNaN(reportedTime)) {
    return { status: "NO_GPS", diffSeconds: null };
  }

  const diffSeconds = Math.max(0, Math.floor((nowMs - reportedTime) / 1000));

  if (diffSeconds <= 60) {
    return { status: "LIVE", diffSeconds };
  } else if (diffSeconds <= 300) {
    return { status: "DELAYED", diffSeconds };
  } else {
    return { status: "STALE", diffSeconds };
  }
}

export function useRealtimeTracking({
  planId,
  enabled = true,
  initialLatestGps,
  onGpsUpdate,
  onStatusUpdate,
  onCatchUpNeeded,
}: UseRealtimeTrackingOptions) {
  const [connectionStatus, setConnectionStatus] =
    useState<StompConnectionStatus>("DISCONNECTED");
  const [latestGpsEvent, setLatestGpsEvent] =
    useState<TrackingGpsRealtimeEvent | null>(null);
  const [latestStatusEvent, setLatestStatusEvent] =
    useState<TrackingStatusRealtimeEvent | null>(null);
  const [staleness, setStaleness] = useState<{
    status: StalenessStatus;
    diffSeconds: number | null;
  }>({ status: "NO_GPS", diffSeconds: null });

  // Giữ callback refs để tránh re-subscribe không mong muốn
  const onGpsUpdateRef = useRef(onGpsUpdate);
  const onStatusUpdateRef = useRef(onStatusUpdate);
  const onCatchUpNeededRef = useRef(onCatchUpNeeded);

  useEffect(() => {
    onGpsUpdateRef.current = onGpsUpdate;
    onStatusUpdateRef.current = onStatusUpdate;
    onCatchUpNeededRef.current = onCatchUpNeeded;
  }, [onGpsUpdate, onStatusUpdate, onCatchUpNeeded]);

  // Lấy thời điểm GPS gần nhất (từ realtime event hoặc dữ liệu khởi tạo ban đầu)
  const lastReportedTime =
    latestGpsEvent?.reportedAt ||
    latestGpsEvent?.deviceRecordedAt ||
    initialLatestGps?.reportedAt ||
    null;

  // Định kỳ cập nhật Staleness mỗi 5 giây
  useEffect(() => {
    const updateStaleness = () => {
      setStaleness(evaluateGpsStaleness(lastReportedTime));
    };

    updateStaleness();
    const timer = setInterval(updateStaleness, 5000);
    return () => clearInterval(timer);
  }, [lastReportedTime]);

  // Quản lý kết nối STOMP và đăng ký Topic
  useEffect(() => {
    if (!enabled || !planId) {
      setConnectionStatus("DISCONNECTED");
      return;
    }

    const client = getSharedStompClient();
    setConnectionStatus(client.getStatus());

    const unsubStatus = client.onStatusChange((newStatus) => {
      setConnectionStatus(newStatus);
    });

    const unsubReconnect = client.onReconnect(() => {
      if (onCatchUpNeededRef.current) {
        onCatchUpNeededRef.current();
      }
    });

    // Đăng ký topic tracking
    const trackingDest = `/topic/transport-plans/${planId}/tracking`;
    const subTracking = client.subscribe<TrackingGpsRealtimeEvent>(
      trackingDest,
      (payload) => {
        if (!payload || typeof payload !== "object") return;
        setLatestGpsEvent(payload);
        if (onGpsUpdateRef.current) {
          onGpsUpdateRef.current(payload);
        }
      }
    );

    // Đăng ký topic status
    const statusDest = `/topic/transport-plans/${planId}/status`;
    const subStatus = client.subscribe<TrackingStatusRealtimeEvent>(
      statusDest,
      (payload) => {
        if (!payload || typeof payload !== "object") return;
        setLatestStatusEvent(payload);
        if (onStatusUpdateRef.current) {
          onStatusUpdateRef.current(payload);
        }
      }
    );

    // Bắt đầu kết nối nếu chưa kết nối
    client.connect();

    return () => {
      unsubStatus();
      unsubReconnect();
      subTracking.unsubscribe();
      subStatus.unsubscribe();
    };
  }, [enabled, planId]);

  const reconnectNow = useCallback(() => {
    const client = getSharedStompClient();
    client.connect();
  }, []);

  return {
    connectionStatus,
    isConnected: connectionStatus === "CONNECTED",
    isReconnecting: connectionStatus === "RECONNECTING",
    latestGpsEvent,
    latestStatusEvent,
    stalenessStatus: staleness.status,
    stalenessSeconds: staleness.diffSeconds,
    reconnectNow,
  };
}
