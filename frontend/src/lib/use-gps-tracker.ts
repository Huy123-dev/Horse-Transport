/**
 * ============================================================================
 * EQUIDELI — USE GPS TRACKER HOOK (HTML5 GEOLOCATION API)
 * ============================================================================
 * Hook quản lý định vị GPS tự động cho tài xế xe chuyên dụng:
 * 1. Tự nguyện & Minh bạch: Chỉ kích hoạt khi Driver bấm "Bắt đầu theo dõi GPS".
 * 2. Intelligent Throttling: Lọc nhiễu và gửi định kỳ (~60s hoặc di chuyển > 30-50m).
 * 3. Offline Buffer: Tự động lưu vào IndexedDB khi mất mạng và batch sync khi có mạng.
 * 4. Tự động dọn dẹp: Hủy theo dõi khi chuyến hoàn thành, logout hoặc component unmount.
 * ============================================================================
 */

import { useState, useEffect, useRef, useCallback } from "react";
import {
  saveOfflineGpsEvent,
  getPendingGpsEvents,
  countPendingGpsEvents,
  markEventsSynced,
  type OfflineGpsEvent,
} from "./offline-tracking-db";
import {
  sendTrackingLog,
  sendTrackingBatch,
  type TrackingLogRequest,
} from "./tracking-api";

export type GpsTrackingStatus =
  | "IDLE"
  | "TRACKING"
  | "PAUSED"
  | "STOPPED"
  | "DENIED"
  | "UNAVAILABLE"
  | "TIMEOUT"
  | "ERROR";

export interface GpsCoordinates {
  lat: number;
  lng: number;
}

export interface UseGpsTrackerOptions {
  planId: string;
  activeLegId?: string | null;
  isPlanFinished?: boolean;
  minDistanceMeters?: number; // Mặc định 30m
  minIntervalMs?: number; // Mặc định 60,000ms (60s)
  maxAccuracyMeters?: number; // Mặc định 100m để lọc nhiễu
  onPointSent?: (coords: GpsCoordinates) => void;
  onError?: (error: string) => void;
}

/**
 * Tính khoảng cách giữa hai tọa độ địa lý bằng công thức Haversine (đơn vị: mét)
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Bán kính Trái Đất (mét)
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function useGpsTracker({
  planId,
  activeLegId,
  isPlanFinished = false,
  minDistanceMeters = 30,
  minIntervalMs = 60000,
  maxAccuracyMeters = 100,
  onPointSent,
  onError,
}: UseGpsTrackerOptions) {
  const [status, setStatus] = useState<GpsTrackingStatus>("IDLE");
  const [currentPosition, setCurrentPosition] = useState<GpsCoordinates | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [speedMps, setSpeedMps] = useState<number | null>(null);
  const [headingDegrees, setHeadingDegrees] = useState<number | null>(null);
  const [lastSentTime, setLastSentTime] = useState<Date | null>(null);
  const [lastSentPosition, setLastSentPosition] = useState<GpsCoordinates | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const watchIdRef = useRef<number | null>(null);
  const lastSentPosRef = useRef<GpsCoordinates | null>(null);
  const lastSentTimeRef = useRef<number>(0);
  const activeLegIdRef = useRef<string | null | undefined>(activeLegId);

  useEffect(() => {
    activeLegIdRef.current = activeLegId;
  }, [activeLegId]);

  // Cập nhật số điểm pending lúc ban đầu
  const refreshPendingCount = useCallback(async () => {
    if (!planId) return;
    try {
      const count = await countPendingGpsEvents(planId);
      setPendingSyncCount(count);
    } catch {
      // bỏ qua lỗi đọc db
    }
  }, [planId]);

  useEffect(() => {
    refreshPendingCount();
  }, [refreshPendingCount]);

  // Đồng bộ lô các điểm GPS đang pending trong IndexedDB lên server
  const syncOfflineNow = useCallback(async () => {
    if (!planId || isSyncing) return;
    try {
      setIsSyncing(true);
      const pendingEvents = await getPendingGpsEvents(planId);
      if (pendingEvents.length === 0) {
        setPendingSyncCount(0);
        return;
      }

      // Chia nhỏ thành các mẻ tối đa 50 điểm mỗi lần
      const batchSize = 50;
      for (let i = 0; i < pendingEvents.length; i += batchSize) {
        const chunk = pendingEvents.slice(i, i + batchSize);
        const payloadItems: TrackingLogRequest[] = chunk.map((e) => ({
          planId: e.planId,
          legId: e.legId,
          milestone: e.milestone,
          latitude: e.latitude,
          longitude: e.longitude,
          source: "GPS",
          accuracyMeters: e.accuracyMeters,
          speedMps: e.speedMps,
          headingDegrees: e.headingDegrees,
          deviceRecordedAt: e.deviceRecordedAt,
          clientEventId: e.clientEventId,
        }));

        const res = await sendTrackingBatch(planId, payloadItems);
        // Xóa các điểm đã gửi thành công hoặc trùng lặp
        const successfulIds = (res.results || [])
          .filter((r) => r.status === "SUCCESS" || r.status === "DUPLICATE")
          .map((r) => r.clientEventId);

        if (successfulIds.length > 0) {
          await markEventsSynced(successfulIds);
        }
      }

      const remainingCount = await countPendingGpsEvents(planId);
      setPendingSyncCount(remainingCount);
    } catch (err: any) {
      console.warn("[GpsTracker] Lỗi khi đồng bộ dữ liệu ngoại tuyến:", err);
    } finally {
      setIsSyncing(false);
    }
  }, [planId, isSyncing]);

  // Lắng nghe sự kiện Online / Offline của trình duyệt
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      // Tự động kích hoạt đồng bộ khi có mạng trở lại
      syncOfflineNow();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [syncOfflineNow]);

  // Xử lý gửi 1 điểm GPS (hoặc lưu vào IndexedDB nếu mất mạng)
  const processAndDispatchGpsPoint = useCallback(
    async (coords: GpsCoordinates, acc: number | null, spd: number | null, head: number | null) => {
      const now = Date.now();
      const lastSent = lastSentPosRef.current;
      const lastTime = lastSentTimeRef.current;

      // Intelligent Throttling check:
      let shouldSend = false;
      if (!lastSent || lastTime === 0) {
        shouldSend = true;
      } else {
        const dist = calculateDistanceMeters(lastSent.lat, lastSent.lng, coords.lat, coords.lng);
        const timeElapsed = now - lastTime;

        // Nếu di chuyển > minDistanceMeters (30m) hoặc đã qua minIntervalMs (60s)
        if (dist >= minDistanceMeters || timeElapsed >= minIntervalMs) {
          shouldSend = true;
        }
      }

      if (!shouldSend) {
        return;
      }

      const clientEventId = generateUuid();
      const isoTime = new Date().toISOString();

      const logPayload: TrackingLogRequest = {
        planId,
        legId: activeLegIdRef.current || null,
        milestone: "Vị trí GPS tự động",
        latitude: coords.lat,
        longitude: coords.lng,
        source: "GPS",
        accuracyMeters: acc != null ? Math.round(acc * 10) / 10 : null,
        speedMps: spd != null ? Math.round(spd * 10) / 10 : null,
        headingDegrees: head != null ? Math.round(head * 10) / 10 : null,
        deviceRecordedAt: isoTime,
        clientEventId,
      };

      // Cập nhật ref và state mốc gần nhất đã ghi nhận
      lastSentPosRef.current = coords;
      lastSentTimeRef.current = now;
      setLastSentPosition(coords);
      setLastSentTime(new Date(now));

      // Kiểm tra trạng thái mạng
      if (!navigator.onLine) {
        // Mất mạng -> lưu trực tiếp vào IndexedDB
        const offlineEvt: OfflineGpsEvent = {
          ...logPayload,
          planId,
          legId: logPayload.legId || null,
          deviceRecordedAt: isoTime,
          source: "GPS",
          synced: false,
          createdAt: now,
          clientEventId,
        };
        await saveOfflineGpsEvent(offlineEvt);
        setPendingSyncCount((prev) => prev + 1);
        return;
      }

      // Đang có mạng -> gửi trực tiếp qua API
      try {
        await sendTrackingLog(logPayload);
        if (onPointSent) {
          onPointSent(coords);
        }
      } catch (err: any) {
        console.warn("[GpsTracker] Gửi API thất bại, chuyển vào IndexedDB buffer:", err);
        // Lưu vào IndexedDB để đồng bộ sau
        const offlineEvt: OfflineGpsEvent = {
          ...logPayload,
          planId,
          legId: logPayload.legId || null,
          deviceRecordedAt: isoTime,
          source: "GPS",
          synced: false,
          createdAt: now,
          clientEventId,
        };
        await saveOfflineGpsEvent(offlineEvt);
        setPendingSyncCount((prev) => prev + 1);
      }
    },
    [planId, minDistanceMeters, minIntervalMs, onPointSent]
  );

  // Bắt đầu theo dõi GPS
  const startTracking = useCallback(
    (explicitLegId?: string | null) => {
      if (typeof window === "undefined" || !("geolocation" in navigator)) {
        setStatus("UNAVAILABLE");
        setErrorMessage("Thiết bị hoặc trình duyệt không hỗ trợ Geolocation API.");
        if (onError) onError("Thiết bị không hỗ trợ định vị GPS.");
        return;
      }

      if (explicitLegId !== undefined) {
        activeLegIdRef.current = explicitLegId;
      }

      // Xóa watch cũ nếu có
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }

      setStatus("TRACKING");
      setErrorMessage(null);

      const options: PositionOptions = {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 10000,
      };

      const successCallback = (pos: GeolocationPosition) => {
        const { latitude, longitude, accuracy, speed, heading } = pos.coords;

        // Lọc tọa độ quá nhiễu (> maxAccuracyMeters), trừ khi chưa gửi lần nào
        if (accuracy > maxAccuracyMeters && lastSentPosRef.current !== null) {
          console.log(`[GpsTracker] Bỏ qua điểm do độ chính xác kém: ±${Math.round(accuracy)}m`);
          return;
        }

        const coords = { lat: latitude, lng: longitude };
        setCurrentPosition(coords);
        setAccuracy(accuracy);
        setSpeedMps(speed);
        setHeadingDegrees(heading);

        processAndDispatchGpsPoint(coords, accuracy, speed, heading);
      };

      const errorCallback = (err: GeolocationPositionError) => {
        console.warn("[GpsTracker] Lỗi Geolocation:", err.code, err.message);
        switch (err.code) {
          case err.PERMISSION_DENIED:
            setStatus("DENIED");
            setErrorMessage("Quyền truy cập vị trí bị từ chối. Vui lòng cho phép quyền vị trí trên trình duyệt.");
            break;
          case err.POSITION_UNAVAILABLE:
            setStatus("UNAVAILABLE");
            setErrorMessage("Không thể xác định vị trí vệ tinh. Đang chờ tín hiệu GPS...");
            break;
          case err.TIMEOUT:
            // Không đổi sang trạng thái lỗi nặng, chỉ ghi log vì GPS có thể tạm thời mất kết nối
            console.log("[GpsTracker] Timeout lấy vị trí, tiếp tục chờ...");
            break;
          default:
            setStatus("ERROR");
            setErrorMessage(err.message || "Lỗi định vị GPS không xác định.");
            break;
        }
        if (onError) onError(err.message);
      };

      try {
        const id = navigator.geolocation.watchPosition(successCallback, errorCallback, options);
        watchIdRef.current = id;
      } catch (err: any) {
        setStatus("ERROR");
        setErrorMessage(err?.message || "Không thể khởi động bộ thu GPS.");
      }
    },
    [maxAccuracyMeters, processAndDispatchGpsPoint, onError]
  );

  // Tạm dừng theo dõi
  const pauseTracking = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setStatus("PAUSED");
  }, []);

  // Tiếp tục theo dõi
  const resumeTracking = useCallback(() => {
    startTracking(activeLegIdRef.current);
  }, [startTracking]);

  // Dừng hoàn toàn theo dõi
  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setStatus("STOPPED");
  }, []);

  // Tự động dừng theo dõi khi chuyến đi đã kết thúc
  useEffect(() => {
    if (isPlanFinished && status === "TRACKING") {
      stopTracking();
    }
  }, [isPlanFinished, status, stopTracking]);

  // Dọn dẹp tự động khi unmount (đóng tab, rời trang, logout)
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  return {
    status,
    currentPosition,
    accuracy,
    speedMps,
    speedKmh: speedMps != null ? Math.round(speedMps * 3.6 * 10) / 10 : null,
    headingDegrees,
    lastSentTime,
    lastSentPosition,
    pendingSyncCount,
    isOnline,
    errorMessage,
    isSyncing,
    startTracking,
    pauseTracking,
    resumeTracking,
    stopTracking,
    syncOfflineNow,
    refreshPendingCount,
  };
}
