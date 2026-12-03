package com.equiflow.dto;

import jakarta.validation.constraints.NotNull;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public final class RouteCalculationDto {

    private RouteCalculationDto() {}

    /** Yêu cầu tính toán tuyến đường bộ xem trước */
    public record Request(
            @NotNull(message = "Vui lòng chọn điểm xuất phát") UUID originLocationId,
            @NotNull(message = "Vui lòng chọn điểm đến") UUID destinationLocationId,
            List<UUID> intermediateLocationIds,
            Boolean avoidTolls,
            Boolean avoidHighways,
            Boolean avoidFerries
    ) {}

    /** Yêu cầu xác nhận và lưu tuyến đường vào kế hoạch vận chuyển */
    public record ConfirmRequest(
            @NotNull(message = "Vui lòng chọn điểm xuất phát") UUID originLocationId,
            @NotNull(message = "Vui lòng chọn điểm đến") UUID destinationLocationId,
            List<UUID> intermediateLocationIds,
            Double totalDistanceKm,
            String estimatedDuration,
            String encodedPolyline,
            List<ConfirmedStopItem> stops,
            String notes
    ) {}

    /** Chi tiết điểm dừng được xác nhận lưu vào kế hoạch */
    public record ConfirmedStopItem(
            UUID locationId,
            String stopName,
            String stopType,
            Integer sequenceNo,
            LocalDateTime plannedArrivalTime,
            LocalDateTime plannedDepartureTime,
            String notes
    ) {}

    /** Kết quả tính toán tuyến từ Google Routes API trả về cho Frontend */
    public record Response(
            UUID planId,
            LocationInfo origin,
            LocationInfo destination,
            List<LocationInfo> intermediates,
            Double totalDistanceKm,
            Long totalDistanceMeters,
            Long durationSeconds,
            String formattedDuration,
            String encodedPolyline,
            List<RouteLegSummary> legs,
            List<RecommendedStopDto> recommendedStops,
            String travelMode,
            String routingProvider,
            LocalDateTime calculatedAt,
            String status
    ) {}

    /** Thông tin địa điểm rút gọn phục vụ hiển thị tuyến */
    public record LocationInfo(
            UUID locationId,
            String name,
            String locationCode,
            String countryCode,
            String country,
            String city,
            String address,
            Double latitude,
            Double longitude,
            String type,
            String routeRole,
            String horseHandlingCapability
    ) {}

    /** Tóm tắt từng chặng (Leg) giữa 2 mốc dừng liên tiếp */
    public record RouteLegSummary(
            Integer legIndex,
            LocationInfo startLocation,
            LocationInfo endLocation,
            Double distanceKm,
            Long distanceMeters,
            Long durationSeconds,
            String formattedDuration
    ) {}

    /** Địa điểm đề xuất dọc hành lang tuyến đường từ database */
    public record RecommendedStopDto(
            UUID locationId,
            String name,
            String locationCode,
            String countryCode,
            String country,
            String city,
            Double latitude,
            Double longitude,
            String type,
            String routeRole,
            String horseHandlingCapability,
            Double distanceToRouteKm,
            String recommendationReason
    ) {}
}
