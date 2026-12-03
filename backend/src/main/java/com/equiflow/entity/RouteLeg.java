package com.equiflow.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

@Entity
@Table(name = "route_legs")
@Getter
@Setter
public class RouteLeg {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "leg_id")
    private UUID legId;

    @Column(name = "plan_id", nullable = false)
    private UUID planId;

    @Column(name = "sequence_no", nullable = false)
    private Integer sequenceNo;

    /** ROAD | AIR | SEA | TRANSFER */
    @Column(name = "transport_mode", nullable = false, length = 20)
    private String transportMode;

    @Column(name = "origin_location_id")
    private UUID originLocationId;

    @Column(name = "destination_location_id")
    private UUID destinationLocationId;

    /** DRAFT | PLANNED | IN_PROGRESS | ARRIVED | TRANSFER_PENDING | TRANSFERRED | COMPLETED | DELAYED | CANCELLED */
    @Column(name = "status", nullable = false, length = 50)
    private String status = "PLANNED";

    @Column(name = "carrier_name", length = 150)
    private String carrierName;

    /** Phương tiện đường bộ (liên kết bảng transport_assets nếu có) */
    @Column(name = "vehicle_id")
    private UUID vehicleId;

    // ===== Thuộc tính chuyên dụng Hàng không (AIR) =====
    @Column(name = "flight_number", length = 50)
    private String flightNumber;

    @Column(name = "airline_name", length = 100)
    private String airlineName;

    @Column(name = "air_waybill_number", length = 50)
    private String airWaybillNumber;

    // ===== Thuộc tính chuyên dụng Đường biển (SEA) =====
    @Column(name = "vessel_name", length = 100)
    private String vesselName;

    @Column(name = "voyage_number", length = 50)
    private String voyageNumber;

    @Column(name = "bill_of_lading", length = 50)
    private String billOfLading;

    // ===== Lịch trình thời gian =====
    @Column(name = "planned_departure")
    private LocalDateTime plannedDeparture;

    @Column(name = "planned_arrival")
    private LocalDateTime plannedArrival;

    @Column(name = "actual_departure")
    private LocalDateTime actualDeparture;

    @Column(name = "actual_arrival")
    private LocalDateTime actualArrival;

    // ===== Kết quả tính toán lộ trình (ROAD) =====
    @Column(name = "distance_km", precision = 10, scale = 2)
    private BigDecimal distanceKm;

    @Column(name = "duration_text", length = 100)
    private String durationText;

    @Column(name = "encoded_polyline")
    private String encodedPolyline;

    // ===== Hoạt động Bàn giao (TRANSFER) =====
    @Column(name = "handover_person_out", length = 100)
    private String handoverPersonOut;

    @Column(name = "handover_person_in", length = 100)
    private String handoverPersonIn;

    @Column(name = "previous_mode", length = 20)
    private String previousMode;

    @Column(name = "next_mode", length = 20)
    private String nextMode;

    @Column(name = "handover_status", length = 50)
    private String handoverStatus;

    @Column(name = "notes")
    private String notes;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @PrePersist
    public void onPrePersist() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
        if (status == null) status = "PLANNED";
    }

    @PreUpdate
    public void onPreUpdate() {
        updatedAt = LocalDateTime.now(ZoneOffset.UTC);
    }
}
