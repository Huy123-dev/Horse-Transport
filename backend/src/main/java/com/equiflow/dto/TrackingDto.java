package com.equiflow.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public final class TrackingDto {

    private TrackingDto() {}

    /**
     * Body của POST /api/tracking.
     * Hỗ trợ cả điểm GPS tự động (source = "GPS") và mốc thủ công (source = "MANUAL").
     * Thời gian serverReceivedAt và reportedBy do server tự gán từ JWT.
     */
    @Schema(name = "TrackingRequest")
    public record Request(
            @NotNull(message = "Vui lòng chọn kế hoạch vận chuyển") UUID planId,
            UUID legId,
            @Size(max = 100, message = "Mốc hành trình tối đa 100 ký tự") String milestone,
            @NotNull(message = "Vui lòng nhập vĩ độ")
            @DecimalMin(value = "-90", message = "Vĩ độ phải từ -90 đến 90")
            @DecimalMax(value = "90", message = "Vĩ độ phải từ -90 đến 90") BigDecimal latitude,
            @NotNull(message = "Vui lòng nhập kinh độ")
            @DecimalMin(value = "-180", message = "Kinh độ phải từ -180 đến 180")
            @DecimalMax(value = "180", message = "Kinh độ phải từ -180 đến 180") BigDecimal longitude,
            @Size(max = 20, message = "Nguồn định vị tối đa 20 ký tự") String source,
            @DecimalMin(value = "0", message = "Độ chính xác GPS không được âm") BigDecimal accuracyMeters,
            @DecimalMin(value = "0", message = "Vận tốc di chuyển không được âm") BigDecimal speedMps,
            @DecimalMin(value = "0", message = "Góc hướng di chuyển từ 0 đến 360 độ")
            @DecimalMax(value = "360", message = "Góc hướng di chuyển từ 0 đến 360 độ") BigDecimal headingDegrees,
            LocalDateTime deviceRecordedAt,
            @Size(max = 100, message = "Mã sự kiện client tối đa 100 ký tự") String clientEventId
    ) {}

    @Schema(name = "TrackingResponse")
    public record Response(
            UUID logId,
            UUID planId,
            UUID legId,
            String source,
            String milestone,
            BigDecimal latitude,
            BigDecimal longitude,
            BigDecimal accuracyMeters,
            BigDecimal speedMps,
            BigDecimal headingDegrees,
            LocalDateTime deviceRecordedAt,
            LocalDateTime serverReceivedAt,
            String clientEventId,
            LocalDateTime reportedAt,
            UUID reportedBy,
            String reportedByName
    ) {
        public Response(UUID logId, UUID planId, String milestone, BigDecimal latitude, BigDecimal longitude,
                        LocalDateTime reportedAt, UUID reportedBy, String reportedByName) {
            this(logId, planId, null, "MANUAL", milestone, latitude, longitude,
                 null, null, null, null, null, null, reportedAt, reportedBy, reportedByName);
        }
    }

    /**
     * Payload đồng bộ theo lô khi thiết bị phục hồi kết nối Internet sau thời gian mất mạng (Offline Sync).
     */
    @Schema(name = "TrackingBatchRequest")
    public record BatchRequest(
            @NotNull(message = "Kế hoạch vận chuyển không được để trống") UUID planId,
            @NotNull(message = "Danh sách mốc tọa độ không được để trống")
            @Size(min = 1, max = 100, message = "Mỗi đợt đồng bộ tối đa từ 1 đến 100 điểm tọa độ")
            List<@Valid Request> items
    ) {}

    @Schema(name = "TrackingBatchItemResult")
    public record BatchItemResult(
            String clientEventId,
            String status, // "SUCCESS", "DUPLICATE", "FAILED"
            UUID logId,
            String errorMessage
    ) {}

    @Schema(name = "TrackingBatchResponse")
    public record BatchResponse(
            UUID planId,
            int totalProcessed,
            int successCount,
            int duplicateCount,
            int failedCount,
            List<BatchItemResult> results
    ) {}
}
