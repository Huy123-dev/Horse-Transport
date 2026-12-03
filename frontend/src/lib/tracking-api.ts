import { apiGet, apiPost } from "@/lib/api-client";

export interface TrackingLogRequest {
  planId: string;
  legId?: string | null;
  milestone?: string | null;
  latitude: number;
  longitude: number;
  source?: "GPS" | "MANUAL" | string;
  accuracyMeters?: number | null;
  speedMps?: number | null;
  headingDegrees?: number | null;
  deviceRecordedAt?: string | null;
  clientEventId?: string | null;
}

export interface TrackingLogResponse {
  logId: string;
  planId: string;
  legId?: string | null;
  source?: string | null;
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
  reportedBy: string;
  reportedByName?: string | null;
}

export interface TrackingBatchItemResult {
  clientEventId: string;
  status: "SUCCESS" | "DUPLICATE" | "FAILED" | string;
  logId?: string | null;
  errorMessage?: string | null;
}

export interface TrackingBatchResponse {
  planId: string;
  totalProcessed: number;
  successCount: number;
  duplicateCount: number;
  failedCount: number;
  results: TrackingBatchItemResult[];
}

/**
 * Gửi 1 điểm theo dõi (GPS tự động hoặc mốc thủ công).
 */
export async function sendTrackingLog(payload: TrackingLogRequest): Promise<TrackingLogResponse> {
  return apiPost<TrackingLogResponse>("/tracking", payload);
}

/**
 * Gửi theo lô (Batch) các điểm GPS được lưu trữ ngoại tuyến khi có mạng trở lại.
 * Khớp chính xác với TrackingDto.BatchRequest { planId: UUID, items: List<Request> } của backend.
 */
export async function sendTrackingBatch(
  planId: string,
  items: TrackingLogRequest[]
): Promise<TrackingBatchResponse> {
  return apiPost<TrackingBatchResponse>(`/transport-plans/${planId}/tracking/batch`, { planId, items });
}

/**
 * Lấy toàn bộ lịch sử tracking của kế hoạch vận chuyển.
 */
export async function getPlanTrackingHistory(planId: string): Promise<TrackingLogResponse[]> {
  return apiGet<TrackingLogResponse[]>(`/transport-plans/${planId}/tracking`);
}

/**
 * Lấy tọa độ GPS mới nhất của chuyến đi.
 */
export async function getPlanLatestGps(planId: string): Promise<TrackingLogResponse | null> {
  try {
    const res = await apiGet<TrackingLogResponse | null>(`/transport-plans/${planId}/tracking/latest-gps`);
    return res || null;
  } catch {
    return null;
  }
}
