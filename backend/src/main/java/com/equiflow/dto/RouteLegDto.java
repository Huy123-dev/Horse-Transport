package com.equiflow.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public final class RouteLegDto {

    private RouteLegDto() {}

    /** Body yêu cầu tạo hoặc cập nhật chặng vận chuyển */
    public record Request(
            @NotBlank(message = "Vui lòng chọn phương thức vận chuyển (ROAD, AIR, SEA, TRANSFER)")
            @Pattern(regexp = "ROAD|AIR|SEA|TRANSFER", message = "Phương thức vận chuyển phải là ROAD, AIR, SEA hoặc TRANSFER")
            String transportMode,

            Integer sequenceNo,
            UUID originLocationId,
            UUID destinationLocationId,
            String status,
            String carrierName,
            UUID vehicleId,
            String flightNumber,
            String airlineName,
            String airWaybillNumber,
            String vesselName,
            String voyageNumber,
            String billOfLading,
            LocalDateTime plannedDeparture,
            LocalDateTime plannedArrival,
            LocalDateTime actualDeparture,
            LocalDateTime actualArrival,
            Double distanceKm,
            String durationText,
            String encodedPolyline,
            String handoverPersonOut,
            String handoverPersonIn,
            String previousMode,
            String nextMode,
            String handoverStatus,
            String notes
    ) {}

    /** Cập nhật trạng thái chặng */
    public record StatusRequest(
            @NotBlank(message = "Vui lòng nhập trạng thái chặng")
            String status,
            LocalDateTime actualDeparture,
            LocalDateTime actualArrival,
            String handoverStatus,
            String notes
    ) {}

    /** Phản hồi chi tiết chặng vận chuyển kèm thông tin địa điểm */
    public record Response(
            UUID legId,
            UUID planId,
            Integer sequenceNo,
            String transportMode,
            UUID originLocationId,
            String originLocationName,
            String originLocationCode,
            String originCountryCode,
            Double originLatitude,
            Double originLongitude,
            UUID destinationLocationId,
            String destinationLocationName,
            String destinationLocationCode,
            String destinationCountryCode,
            Double destinationLatitude,
            Double destinationLongitude,
            String status,
            String carrierName,
            UUID vehicleId,
            String flightNumber,
            String airlineName,
            String airWaybillNumber,
            String vesselName,
            String voyageNumber,
            String billOfLading,
            LocalDateTime plannedDeparture,
            LocalDateTime plannedArrival,
            LocalDateTime actualDeparture,
            LocalDateTime actualArrival,
            BigDecimal distanceKm,
            String durationText,
            String encodedPolyline,
            String handoverPersonOut,
            String handoverPersonIn,
            String previousMode,
            String nextMode,
            String handoverStatus,
            String notes,
            LocalDateTime createdAt,
            LocalDateTime updatedAt,
            Integer stopsCount
    ) {}

    /** Phần tử sắp xếp lại thứ tự chặng */
    public record ReorderItem(
            UUID legId,
            Integer sequenceNo
    ) {}

    /** Yêu cầu sắp xếp lại thứ tự danh sách chặng */
    public record ReorderRequest(
            List<ReorderItem> items
    ) {}

    /** Cảnh báo tính liên tục của hành trình (Journey Continuity) */
    public record ContinuityWarning(
            Integer sequenceNo,
            Integer nextSequenceNo,
            String warningType,
            String message
    ) {}

    /** Báo cáo kiểm tra tính liên tục của toàn bộ hành trình */
    public record JourneyContinuityReport(
            boolean isContinuous,
            int totalLegs,
            List<ContinuityWarning> warnings
    ) {}
}
