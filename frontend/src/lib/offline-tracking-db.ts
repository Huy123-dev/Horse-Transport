/**
 * ============================================================================
 * EQUIDELI — OFFLINE GPS TRACKING BUFFER (INDEXEDDB)
 * ============================================================================
 * Lưu trữ tạm thời các điểm định vị GPS khi thiết bị của tài xế mất kết nối mạng.
 * Dùng IndexedDB thay vì localStorage để:
 * - Tránh giới hạn dung lượng 5MB của localStorage.
 * - Tránh block main thread khi thao tác đọc/ghi hàng loạt điểm tọa độ.
 * - Tự động đồng bộ theo lô (batch upload) khi có kết nối Internet trở lại.
 * ============================================================================
 */

export interface OfflineGpsEvent {
  clientEventId: string;
  planId: string;
  legId?: string | null;
  milestone?: string | null;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  speedMps?: number | null;
  headingDegrees?: number | null;
  deviceRecordedAt: string; // ISO-8601 string
  source: "GPS" | "MANUAL";
  synced: boolean;
  createdAt: number;
}

const DB_NAME = "equideli_offline_tracking";
const DB_VERSION = 1;
const STORE_NAME = "offline_gps_events";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB không được hỗ trợ trong môi trường này."));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "clientEventId" });
        store.createIndex("planId", "planId", { unique: false });
        store.createIndex("synced", "synced", { unique: false });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Không thể mở IndexedDB."));
  });
}

/**
 * Lưu một mốc GPS mới vào hàng đợi offline.
 */
export async function saveOfflineGpsEvent(event: OfflineGpsEvent): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(event);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error("[OfflineTrackingDB] Lỗi lưu điểm GPS offline:", err);
  }
}

/**
 * Lấy danh sách các điểm GPS chưa đồng bộ (synced = false) của chuyến đi.
 */
export async function getPendingGpsEvents(planId?: string): Promise<OfflineGpsEvent[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();

      req.onsuccess = () => {
        const all: OfflineGpsEvent[] = req.result || [];
        const pending = all.filter((item) => {
          if (item.synced) return false;
          if (planId && item.planId !== planId) return false;
          return true;
        });
        // Sắp xếp theo thời gian ghi nhận tăng dần
        pending.sort((a, b) => a.createdAt - b.createdAt);
        resolve(pending);
      };

      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error("[OfflineTrackingDB] Lỗi lấy danh sách điểm pending:", err);
    return [];
  }
}

/**
 * Đếm số lượng điểm GPS đang chờ đồng bộ của chuyến đi.
 */
export async function countPendingGpsEvents(planId?: string): Promise<number> {
  const pending = await getPendingGpsEvents(planId);
  return pending.length;
}

/**
 * Đánh dấu hoặc xóa các sự kiện đã gửi lên server thành công.
 */
export async function markEventsSynced(clientEventIds: string[]): Promise<void> {
  if (!clientEventIds || clientEventIds.length === 0) return;
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);

      clientEventIds.forEach((id) => {
        store.delete(id);
      });

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error("[OfflineTrackingDB] Lỗi xóa điểm GPS đã đồng bộ:", err);
  }
}

/**
 * Xóa các sự kiện ĐÃ ĐƯỢC XÁC NHẬN ĐỒNG BỘ THÀNH CÔNG khỏi IndexedDB.
 * TUYỆT ĐỐI BẢO TOÀN các điểm GPS chưa đồng bộ (synced = false / pending),
 * không bao giờ xóa khi đóng trang, đăng xuất hoặc khi chuyến kết thúc/hủy.
 */
export async function clearSyncedOfflineEvents(planId?: string): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items: OfflineGpsEvent[] = req.result || [];
        items.forEach((item) => {
          if (item.synced && (!planId || item.planId === planId)) {
            store.delete(item.clientEventId);
          }
        });
        resolve();
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error("[OfflineTrackingDB] Lỗi xóa dữ liệu offline đã đồng bộ:", err);
  }
}

/**
 * Xóa dữ liệu an toàn: Chỉ xóa các mốc đã được backend xác nhận đồng bộ.
 * Không xóa dữ liệu pending.
 */
export async function clearAllOfflineEvents(planId?: string): Promise<void> {
  await clearSyncedOfflineEvents(planId);
}
