package com.equiflow.service;

import com.equiflow.dto.TrackingDto;
import com.equiflow.dto.TrackingEventDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

/**
 * Dịch vụ phát sự kiện hành trình thời gian thực (Real-time Event Publisher).
 * Đảm bảo nguyên tắc transactional: CHỈ phát sự kiện sau khi giao dịch cơ sở dữ liệu đã commit thành công.
 */
@Service
public class TrackingEventPublisher {

    private static final Logger log = LoggerFactory.getLogger(TrackingEventPublisher.class);

    private final SimpMessagingTemplate messagingTemplate;

    @org.springframework.beans.factory.annotation.Autowired
    public TrackingEventPublisher(@org.springframework.context.annotation.Lazy SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }

    /**
     * Đánh giá độ tươi của dữ liệu GPS dựa trên thời gian serverReceivedAt chuẩn server:
     * - LIVE: trong vòng 60 giây.
     * - DELAYED: từ 60 giây đến 5 phút (300 giây).
     * - STALE: trên 5 phút.
     */
    public static String evaluateStaleness(LocalDateTime serverReceivedAt) {
        if (serverReceivedAt == null) {
            return "NO_GPS";
        }
        long seconds = Duration.between(serverReceivedAt, LocalDateTime.now(ZoneOffset.UTC)).abs().getSeconds();
        if (seconds <= 60) {
            return "LIVE";
        } else if (seconds <= 300) {
            return "DELAYED";
        } else {
            return "STALE";
        }
    }

    /**
     * Phát sự kiện tọa độ GPS / Mốc hành trình mới sau khi đã lưu DB thành công.
     */
    public void publishTrackingEvent(UUID planId, TrackingDto.Response tracking) {
        if (planId == null || tracking == null) return;

        TrackingEventDto.EventType eventType = "GPS".equalsIgnoreCase(tracking.source())
                ? TrackingEventDto.EventType.GPS_UPDATE
                : TrackingEventDto.EventType.MANUAL_MILESTONE;

        String staleness = evaluateStaleness(tracking.serverReceivedAt());

        TrackingEventDto.GpsEvent payload = new TrackingEventDto.GpsEvent(
                eventType,
                tracking.logId(),
                tracking.planId(),
                tracking.legId(),
                tracking.source(),
                tracking.milestone(),
                tracking.latitude(),
                tracking.longitude(),
                tracking.accuracyMeters(),
                tracking.speedMps(),
                tracking.headingDegrees(),
                tracking.deviceRecordedAt(),
                tracking.serverReceivedAt(),
                tracking.clientEventId(),
                tracking.reportedAt(),
                tracking.reportedBy(),
                tracking.reportedByName(),
                staleness
        );

        runAfterCommit(() -> {
            String destination = "/topic/transport-plans/" + planId + "/tracking";
            try {
                messagingTemplate.convertAndSend(destination, payload);
                log.debug("[Realtime] Đã phát sự kiện {} tới {}: logId={}", eventType, destination, tracking.logId());
            } catch (Exception ex) {
                log.warn("[Realtime] Lỗi khi phát sự kiện GPS tới {}: {}", destination, ex.getMessage());
            }
        });
    }

    /**
     * Phát sự kiện thay đổi trạng thái kế hoạch hoặc chặng vận chuyển.
     */
    public void publishStatusEvent(UUID planId, UUID legId, String status, String previousStatus, String message) {
        if (planId == null) return;

        TrackingEventDto.EventType eventType = legId != null
                ? TrackingEventDto.EventType.LEG_STATUS_CHANGED
                : TrackingEventDto.EventType.PLAN_STATUS_CHANGED;

        TrackingEventDto.StatusEvent payload = new TrackingEventDto.StatusEvent(
                eventType,
                planId,
                legId,
                status,
                previousStatus,
                message,
                LocalDateTime.now(ZoneOffset.UTC)
        );

        runAfterCommit(() -> {
            String destination = "/topic/transport-plans/" + planId + "/status";
            try {
                messagingTemplate.convertAndSend(destination, payload);
                log.info("[Realtime] Đã phát sự kiện trạng thái tới {}: status={}", destination, status);
            } catch (Exception ex) {
                log.warn("[Realtime] Lỗi khi phát sự kiện trạng thái tới {}: {}", destination, ex.getMessage());
            }
        });
    }

    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }
}
