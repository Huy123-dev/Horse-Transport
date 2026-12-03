package com.equiflow.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.UUID;

@Entity
@Table(name = "transport_assets")
@Getter
@Setter
public class TransportAsset {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "asset_id")
    private UUID assetId;

    @Column(nullable = false, length = 100)
    private String name;

    /** Dữ liệu mẫu: AIR_CONTAINER, TRUCK, FLIGHT_SLOT, HORSEBOX, TRAILER */
    @Column(nullable = false, length = 50)
    private String type;

    /** Sức chứa (số ngựa) */
    @Column(nullable = false)
    private Integer capacity;

    @Column(name = "owner_partner_id")
    private UUID ownerPartnerId;

    @Column(nullable = false, length = 50)
    private String status;

    // ===== Giai đoạn 1: Chuẩn hóa hồ sơ kỹ thuật phương tiện =====

    @Column(name = "license_plate", length = 50)
    private String licensePlate;

    @Column(name = "make", length = 100)
    private String make;

    @Column(name = "model", length = 100)
    private String model;

    @Column(name = "year_of_manufacture")
    private Integer yearOfManufacture;

    @Column(name = "vehicle_type", length = 50)
    private String vehicleType;

    /** Chiều dài toàn bộ xe khi tham gia giao thông (m) */
    @Column(name = "overall_length_m", precision = 6, scale = 2)
    private BigDecimal overallLengthM;

    /** Chiều rộng toàn bộ xe (m) */
    @Column(name = "overall_width_m", precision = 6, scale = 2)
    private BigDecimal overallWidthM;

    /** Chiều cao toàn bộ xe (m) */
    @Column(name = "overall_height_m", precision = 6, scale = 2)
    private BigDecimal overallHeightM;

    /** Trọng lượng xe không tải (kg) */
    @Column(name = "curb_weight_kg", precision = 10, scale = 2)
    private BigDecimal curbWeightKg;

    /** Gross Vehicle Weight Rating - Tổng trọng lượng toàn bộ cho phép (kg) */
    @Column(name = "gvwr_kg", precision = 10, scale = 2)
    private BigDecimal gvwrKg;

    /** Khối lượng hàng hóa/ngựa tối đa được phép chở (kg) */
    @Column(name = "max_payload_kg", precision = 10, scale = 2)
    private BigDecimal maxPayloadKg;

    /** Số trục xe */
    @Column(name = "axle_count")
    private Integer axleCount;

    /** Giới hạn tải trọng trục tối đa (kg) */
    @Column(name = "max_axle_load_kg", precision = 10, scale = 2)
    private BigDecimal maxAxleLoadKg;

    /** Sức chứa ngựa theo cấu hình xác nhận */
    @Column(name = "horse_capacity")
    private Integer horseCapacity;

    /** Số khoang/ngăn chứa ngựa riêng biệt */
    @Column(name = "horse_compartments")
    private Integer horseCompartments;

    /** Tải trọng ngựa tối đa được chứng nhận (kg) */
    @Column(name = "max_horse_weight_kg", precision = 10, scale = 2)
    private BigDecimal maxHorseWeightKg;

    /** Có hệ thống thông gió chủ động cho khoang ngựa */
    @Column(name = "has_ventilation")
    private Boolean hasVentilation;

    /** Có cấu hình rơ-moóc / kéo moóc */
    @Column(name = "has_trailer")
    private Boolean hasTrailer;

    /** Trạng thái cấu hình rơ-moóc: ATTACHED, DETACHED, NONE, NOT_APPLICABLE */
    @Column(name = "trailer_config_status", length = 100)
    private String trailerConfigStatus;

    /** Chiều dài riêng đầu kéo (m) */
    @Column(name = "tractor_length_m", precision = 6, scale = 2)
    private BigDecimal tractorLengthM;

    /** Chiều dài riêng rơ-moóc (m) */
    @Column(name = "trailer_length_m", precision = 6, scale = 2)
    private BigDecimal trailerLengthM;

    /** Trạng thái chất lượng dữ liệu hồ sơ xe: INCOMPLETE, READY_FOR_ROUTING, NEEDS_VERIFICATION */
    @Column(name = "data_quality_status", nullable = false, length = 30)
    private String dataQualityStatus = "INCOMPLETE";

    /** Ghi chú kỹ thuật chi tiết */
    @Column(name = "technical_notes", columnDefinition = "NVARCHAR(MAX)")
    private String technicalNotes;
}
