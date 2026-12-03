/**
 * ============================================================================
 * EQUIDELI — MULTIMODAL ROUTE PLANNING API (PHASE 3)
 * ============================================================================
 * Client service kết nối với backend để quản lý các chặng vận chuyển đa phương thức
 * (ROAD, AIR, SEA, TRANSFER), kiểm tra tính liên tục và đồng bộ trạng thái hành trình.
 * ============================================================================
 */

import { api } from "@/lib/api-client";

export type TransportMode = "ROAD" | "AIR" | "SEA" | "TRANSFER";

export interface RouteLegResponse {
  legId: string;
  planId: string;
  sequenceNo: number;
  transportMode: TransportMode;
  originLocationId?: string | null;
  originLocationName?: string | null;
  originLocationCode?: string | null;
  originCountryCode?: string | null;
  originLatitude?: number | null;
  originLongitude?: number | null;
  destinationLocationId?: string | null;
  destinationLocationName?: string | null;
  destinationLocationCode?: string | null;
  destinationCountryCode?: string | null;
  destinationLatitude?: number | null;
  destinationLongitude?: number | null;
  status: string;
  carrierName?: string | null;
  vehicleId?: string | null;
  flightNumber?: string | null;
  airlineName?: string | null;
  airWaybillNumber?: string | null;
  vesselName?: string | null;
  voyageNumber?: string | null;
  billOfLading?: string | null;
  plannedDeparture?: string | null;
  plannedArrival?: string | null;
  actualDeparture?: string | null;
  actualArrival?: string | null;
  distanceKm?: number | null;
  durationText?: string | null;
  encodedPolyline?: string | null;
  handoverPersonOut?: string | null;
  handoverPersonIn?: string | null;
  previousMode?: string | null;
  nextMode?: string | null;
  handoverStatus?: string | null;
  notes?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  stopsCount?: number;
}

export interface RouteLegRequest {
  transportMode: TransportMode;
  sequenceNo?: number;
  originLocationId?: string | null;
  destinationLocationId?: string | null;
  status?: string;
  carrierName?: string;
  vehicleId?: string;
  flightNumber?: string;
  airlineName?: string;
  airWaybillNumber?: string;
  vesselName?: string;
  voyageNumber?: string;
  billOfLading?: string;
  plannedDeparture?: string;
  plannedArrival?: string;
  actualDeparture?: string;
  actualArrival?: string;
  distanceKm?: number;
  durationText?: string;
  encodedPolyline?: string;
  handoverPersonOut?: string;
  handoverPersonIn?: string;
  previousMode?: string;
  nextMode?: string;
  handoverStatus?: string;
  notes?: string;
}

export interface ContinuityWarning {
  sequenceNo: number;
  nextSequenceNo: number;
  warningType: string;
  message: string;
}

export interface JourneyContinuityReport {
  isContinuous: boolean;
  totalLegs: number;
  warnings: ContinuityWarning[];
}

export interface ReorderLegItem {
  legId: string;
  sequenceNo: number;
}

/** Lấy danh sách chặng vận chuyển của một kế hoạch */
export async function getPlanLegs(planId: string): Promise<RouteLegResponse[]> {
  return api<RouteLegResponse[]>(`/transport-plans/${planId}/legs`, {
    method: "GET",
  });
}

/** Lấy thông tin một chặng */
export async function getLegById(planId: string, legId: string): Promise<RouteLegResponse> {
  return api<RouteLegResponse>(`/transport-plans/${planId}/legs/${legId}`, {
    method: "GET",
  });
}

/** Tạo chặng mới trong kế hoạch */
export async function createLeg(planId: string, req: RouteLegRequest): Promise<RouteLegResponse> {
  return api<RouteLegResponse>(`/transport-plans/${planId}/legs`, {
    method: "POST",
    body: JSON.stringify(req),
  });
}

/** Cập nhật thông tin chặng */
export async function updateLeg(planId: string, legId: string, req: RouteLegRequest): Promise<RouteLegResponse> {
  return api<RouteLegResponse>(`/transport-plans/${planId}/legs/${legId}`, {
    method: "PUT",
    body: JSON.stringify(req),
  });
}

/** Xóa chặng */
export async function deleteLeg(planId: string, legId: string): Promise<void> {
  await api(`/transport-plans/${planId}/legs/${legId}`, {
    method: "DELETE",
  });
}

/** Sắp xếp lại danh sách chặng */
export async function reorderLegs(planId: string, items: ReorderLegItem[]): Promise<RouteLegResponse[]> {
  return api<RouteLegResponse[]>(`/transport-plans/${planId}/legs/reorder`, {
    method: "PATCH",
    body: JSON.stringify({ items }),
  });
}

/** Cập nhật trạng thái chặng */
export async function updateLegStatus(
  planId: string,
  legId: string,
  req: {
    status: string;
    actualDeparture?: string;
    actualArrival?: string;
    handoverStatus?: string;
    notes?: string;
  }
): Promise<RouteLegResponse> {
  return api<RouteLegResponse>(`/transport-plans/${planId}/legs/${legId}/status`, {
    method: "PATCH",
    body: JSON.stringify(req),
  });
}

/** Tính toán đường bộ (ROAD) cho chặng qua Google Routes API */
export async function calculateRoadLegRoute(
  planId: string,
  legId: string,
  req?: {
    originLocationId?: string;
    destinationLocationId?: string;
    intermediateLocationIds?: string[];
    avoidTolls?: boolean;
    avoidHighways?: boolean;
    avoidFerries?: boolean;
  }
): Promise<any> {
  return api(`/transport-plans/${planId}/legs/${legId}/calculate-route`, {
    method: "POST",
    body: JSON.stringify(req || {}),
  });
}

/** Kiểm tra tính liên tục của hành trình (Journey Continuity) */
export async function checkJourneyContinuity(planId: string): Promise<JourneyContinuityReport> {
  return api<JourneyContinuityReport>(`/transport-plans/${planId}/continuity-check`, {
    method: "GET",
  });
}
