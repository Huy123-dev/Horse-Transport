package com.equiflow.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

/** 
 * Nhật ký hành trình: mỗi bản ghi là một vị trí GPS tự động hoặc một mốc thủ công (Khởi hành, Bàn giao, Thông quan...) của chuyến.
 * Hỗ trợ định vị GPS tự động, kiểm tra độ chính xác, vận tốc, hướng và chống gửi trùng lặp.
 */
@Entity
@Table(name = "tracking_logs")
@Getter
@Setter
public class TrackingLog {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "log_id")
    private UUID logId;

    @Column(name = "plan_id", nullable = false)
    private UUID planId;

    @Column(name = "leg_id")
    private UUID legId;

    /** Nguồn tọa độ: 'GPS' (tự động từ HTML5 Geolocation) hoặc 'MANUAL' (chọn địa điểm thủ công). */
    @Column(name = "source", length = 20, nullable = false)
    private String source = "MANUAL";

    @Column(name = "milestone", length = 100)
    private String milestone;

    @Column(name = "latitude", nullable = false, precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", nullable = false, precision = 9, scale = 6)
    private BigDecimal longitude;

    /** Độ chính xác bán kính GPS tính bằng mét. */
    @Column(name = "accuracy_meters", precision = 10, scale = 2)
    private BigDecimal accuracyMeters;

    /** Tốc độ di chuyển tính bằng mét/giây (nếu thiết bị hỗ trợ). */
    @Column(name = "speed_mps", precision = 10, scale = 2)
    private BigDecimal speedMps;

    /** Hướng di chuyển (0 - 360 độ). */
    @Column(name = "heading_degrees", precision = 6, scale = 2)
    private BigDecimal headingDegrees;

    /** Thời điểm thiết bị ghi nhận tọa độ GPS. */
    @Column(name = "device_recorded_at")
    private LocalDateTime deviceRecordedAt;

    /** Thời điểm máy chủ Backend tiếp nhận bản ghi. */
    @Column(name = "server_received_at", nullable = false)
    private LocalDateTime serverReceivedAt;

    /** Khóa định danh UUID từ phía Client để chống gửi trùng lặp khi retry/offline sync. */
    @Column(name = "client_event_id", length = 100)
    private String clientEventId;

    @Column(name = "reported_at", nullable = false, updatable = false)
    private LocalDateTime reportedAt;

    @Column(name = "reported_by", nullable = false, updatable = false)
    private UUID reportedBy;

    @PrePersist
    void onCreate() {
        if (reportedAt == null) reportedAt = LocalDateTime.now(ZoneOffset.UTC);
        if (serverReceivedAt == null) serverReceivedAt = LocalDateTime.now(ZoneOffset.UTC);
        if (source == null || source.isBlank()) source = "MANUAL";
    }
}
