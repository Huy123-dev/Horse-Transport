package com.equiflow.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

public final class TrackingEventDto {

    private TrackingEventDto() {}

    public enum EventType {
        GPS_UPDATE,
        MANUAL_MILESTONE,
        PLAN_STATUS_CHANGED,
        LEG_STATUS_CHANGED
    }

    @Schema(name = "TrackingGpsRealtimeEvent")
    public record GpsEvent(
            EventType eventType,
            UUID logId,
            UUID planId,
            UUID legId,
            String source, // "GPS" | "MANUAL"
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
            String reportedByName,
            String stalenessStatus // "LIVE" | "DELAYED" | "STALE"
    ) {}

    @Schema(name = "TrackingStatusRealtimeEvent")
    public record StatusEvent(
            EventType eventType,
            UUID planId,
            UUID legId,
            String status,
            String previousStatus,
            String message,
            LocalDateTime timestamp
    ) {}
}
