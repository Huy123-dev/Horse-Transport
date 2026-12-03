package com.equiflow.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Điểm ra/vào địa điểm (Location Access Points).
 * Tách biệt hoàn toàn với tọa độ trung tâm tổng thể của POI.
 */
@Entity
@Table(name = "location_access_points")
@Getter
@Setter
public class LocationAccessPoint {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "access_point_id")
    private UUID accessPointId;

    @Column(name = "location_id", nullable = false)
    private UUID locationId;

    @Column(nullable = false, length = 150)
    private String name;

    /** MAIN_GATE, VEHICLE_GATE, CARGO_GATE, LIVE_ANIMAL_GATE, SERVICE_GATE, OTHER */
    @Column(nullable = false, length = 50)
    private String type;

    @Column(nullable = false, precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(nullable = false, precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "country_code", length = 3)
    private String countryCode;

    @Column(name = "data_source", nullable = false, length = 100)
    private String dataSource = "MANUAL";

    /** UNVERIFIED, VERIFIED */
    @Column(name = "verification_status", nullable = false, length = 30)
    private String verificationStatus = "UNVERIFIED";

    @Column(name = "verified_by", length = 100)
    private String verifiedBy;

    @Column(name = "verified_by_user_id")
    private UUID verifiedByUserId;

    @Column(name = "verified_at")
    private LocalDateTime verifiedAt;

    @Column(name = "notes", columnDefinition = "NVARCHAR(MAX)")
    private String notes;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    public void prePersist() {
        if (createdAt == null) createdAt = LocalDateTime.now();
        if (updatedAt == null) updatedAt = LocalDateTime.now();
        if (dataSource == null) dataSource = "MANUAL";
        if (verificationStatus == null) verificationStatus = "UNVERIFIED";
    }

    @PreUpdate
    public void preUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
