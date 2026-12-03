/**
 * ============================================================================
 * EQUIDELI — GOOGLE ROUTES API SERVICE (PHASE 2 - ROUTE PLANNING)
 * ============================================================================
 * Client service gọi các endpoint tính toán tuyến đường bộ tự động,
 * đề xuất trạm dừng an toàn và lưu trữ tuyến đường vào kế hoạch vận chuyển.
 * ============================================================================
 */

import { api } from "@/lib/api-client";

export interface RouteLocationInfo {
  locationId: string;
  name: string;
  locationCode?: string | null;
  countryCode?: string | null;
  country?: string | null;
  city?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  type?: string | null;
  routeRole?: string | null;
  horseHandlingCapability?: string | null;
}

export interface RouteLegSummary {
  sequence: number;
  startLocation: RouteLocationInfo;
  endLocation: RouteLocationInfo;
  distanceKm: number;
  distanceMeters: number;
  durationSeconds: number;
  durationText: string;
}

export interface RecommendedStop {
  locationId: string;
  name: string;
  locationCode?: string | null;
  countryCode?: string | null;
  country?: string | null;
  city?: string | null;
  latitude: number;
  longitude: number;
  type?: string | null;
  routeRole?: string | null;
  horseHandlingCapability?: string | null;
  distanceToRouteKm: number;
  recommendationReason: string;
}

export interface CalculateRouteRequest {
  originLocationId: string;
  destinationLocationId: string;
  intermediateLocationIds?: string[];
  avoidTolls?: boolean;
  avoidHighways?: boolean;
  avoidFerries?: boolean;
}

export interface CalculateRouteResponse {
  planId: string;
  origin: RouteLocationInfo;
  destination: RouteLocationInfo;
  intermediates: RouteLocationInfo[];
  totalDistanceKm: number;
  totalDistanceMeters: number;
  durationSeconds: number;
  formattedDuration: string;
  encodedPolyline: string;
  legs: RouteLegSummary[];
  recommendedStops: RecommendedStop[];
  travelMode: string;
  routingProvider: string;
  calculatedAt: string;
  status: string;
}

export interface ConfirmedStopItem {
  locationId?: string;
  stopName: string;
  stopType: string;
  sequenceNo: number;
  plannedArrivalTime?: string | null;
  plannedDepartureTime?: string | null;
  notes?: string | null;
}

export interface ConfirmRouteRequest {
  originLocationId: string;
  destinationLocationId: string;
  intermediateLocationIds?: string[];
  totalDistanceKm?: number;
  estimatedDuration?: string;
  encodedPolyline?: string;
  stops?: ConfirmedStopItem[];
  notes?: string;
}

/**
 * Tính toán lộ trình đường bộ thực tế xem trước thông qua Google Routes API
 */
export async function calculateRoute(
  planId: string,
  req: CalculateRouteRequest
): Promise<CalculateRouteResponse> {
  return api<CalculateRouteResponse>(`/transport-plans/${planId}/calculate-route`, {
    method: "POST",
    body: JSON.stringify(req),
  });
}

/**
 * Xác nhận và lưu tuyến đường vào kế hoạch vận chuyển
 */
export async function confirmRoute(
  planId: string,
  req: ConfirmRouteRequest
): Promise<any> {
  return api<any>(`/transport-plans/${planId}/confirm-route`, {
    method: "POST",
    body: JSON.stringify(req),
  });
}

/**
 * Lấy danh sách điểm dừng đề xuất dọc hành lang tuyến đường
 */
export async function getSuggestedStops(
  planId: string,
  corridorKm: number = 50.0
): Promise<RecommendedStop[]> {
  return api<RecommendedStop[]>(
    `/transport-plans/${planId}/suggested-stops?corridorKm=${corridorKm}`,
    {
      method: "GET",
    }
  );
}
