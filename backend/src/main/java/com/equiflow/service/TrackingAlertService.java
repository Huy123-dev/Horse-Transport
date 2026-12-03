package com.equiflow.service;

import com.equiflow.entity.TrackingLog;
import com.equiflow.entity.TransportPlan;
import com.equiflow.entity.User;
import com.equiflow.repository.TrackingLogRepository;
import com.equiflow.repository.TransportPlanRepository;
import com.equiflow.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Dịch vụ giám sát độ ổn định của tín hiệu GPS và gửi cảnh báo tự động.
 * Tích hợp cơ chế Debounce / Anti-spam:
 * - Chỉ phát cảnh báo khi trạng thái chuyển đổi (LIVE -> DELAYED / STALE).
 * - Không gửi lặp lại cảnh báo liên tục khi xe vẫn đang trong vùng mất tín hiệu.
 * - Tự động gửi thông báo phục hồi khi GPS hoạt động trở lại.
 */
@Service
public class TrackingAlertService {

    private static final Logger log = LoggerFactory.getLogger(TrackingAlertService.class);
    private static final String MANAGER_ROLE = "LOGISTICS_MANAGER";

    private final TransportPlanRepository planRepository;
    private final TrackingLogRepository trackingRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;

    // Bộ nhớ đệm lưu trạng thái cảnh báo gần nhất của mỗi kế hoạch vận chuyển
    private final Map<UUID, String> planAlertState = new ConcurrentHashMap<>();

    public TrackingAlertService(TransportPlanRepository planRepository,
                                TrackingLogRepository trackingRepository,
                                UserRepository userRepository,
                                NotificationService notificationService) {
        this.planRepository = planRepository;
        this.trackingRepository = trackingRepository;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
    }

    /**
     * Quét định kỳ mỗi 60 giây các chuyến đang thực hiện (IN_PROGRESS) để phát hiện mất tín hiệu GPS.
     */
    @Scheduled(fixedDelay = 60000, initialDelay = 30000)
    @Transactional(readOnly = true)
    public void scanStalenessAlerts() {
        List<TransportPlan> inProgressPlans = planRepository.findByStatusOrderByDepartureTimeDesc(TransportPlanService.IN_PROGRESS);
        if (inProgressPlans.isEmpty()) return;

        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        for (TransportPlan plan : inProgressPlans) {
            checkPlanGpsState(plan, now);
        }
    }

    /**
     * Xử lý khi có tọa độ GPS mới gửi về từ thiết bị lái xe.
     */
    public void onGpsReceived(UUID planId) {
        if (planId == null) return;
        String prevState = planAlertState.get(planId);
        if ("STALE".equals(prevState)) {
            planAlertState.put(planId, "LIVE");
            // Gửi thông báo phục hồi tín hiệu tới điều phối viên và quản lý
            planRepository.findById(planId).ifPresent(plan -> {
                String planCode = "#" + plan.getPlanId().toString().substring(0, 8);
                notifyStakeholders(plan, "Tín hiệu GPS đã phục hồi",
                        "Chuyến xe thuộc kế hoạch " + planCode + " đã kết nối lại tín hiệu GPS bình thường.");
            });
        } else {
            planAlertState.put(planId, "LIVE");
        }
    }

    public void checkPlanGpsState(TransportPlan plan, LocalDateTime now) {
        UUID planId = plan.getPlanId();
        Optional<TrackingLog> latestOpt = trackingRepository.findFirstByPlanIdOrderByReportedAtDesc(planId);

        String currentState;
        if (latestOpt.isEmpty()) {
            currentState = "NO_GPS";
        } else {
            TrackingLog latest = latestOpt.get();
            LocalDateTime lastTime = latest.getServerReceivedAt() != null
                    ? latest.getServerReceivedAt()
                    : latest.getReportedAt();
            long seconds = Math.abs(Duration.between(lastTime, now).getSeconds());
            if (seconds <= 60) {
                currentState = "LIVE";
            } else if (seconds <= 300) {
                currentState = "DELAYED";
            } else {
                currentState = "STALE";
            }
        }

        String prevState = planAlertState.getOrDefault(planId, "NO_GPS");

        // Phát hiện chuyển trạng thái sang STALE (ngăn chặn spam)
        // Chỉ phát cảnh báo khi trạng thái chuyển sang STALE (không gửi lặp lại và không gửi khi chưa từng có GPS)
        if ("STALE".equals(currentState) && !"STALE".equals(prevState) && !"NO_GPS".equals(prevState)) {
            planAlertState.put(planId, "STALE");
            String planCode = "#" + planId.toString().substring(0, 8);
            log.warn("[TrackingAlert] Kế hoạch {} bị gián đoạn tín hiệu GPS trên 5 phút", planCode);
            notifyStakeholders(plan, "Cảnh báo: Mất kết nối GPS",
                    "Chuyến xe thuộc kế hoạch " + planCode + " đã mất tín hiệu GPS quá 5 phút. Vui lòng liên hệ tài xế kiểm tra kết nối.");
        } else if ("STALE".equals(currentState) && "NO_GPS".equals(prevState)) {
            // Trường hợp vừa khởi động hệ thống và log GPS đã cũ quá 5 phút (đã có GPS lịch sử)
            planAlertState.put(planId, "STALE");
            String planCode = "#" + planId.toString().substring(0, 8);
            log.warn("[TrackingAlert] Kế hoạch {} có tín hiệu GPS cũ trên 5 phút", planCode);
            notifyStakeholders(plan, "Cảnh báo: Mất kết nối GPS",
                    "Chuyến xe thuộc kế hoạch " + planCode + " đã mất tín hiệu GPS quá 5 phút. Vui lòng liên hệ tài xế kiểm tra kết nối.");
        } else if ("DELAYED".equals(currentState) && !"DELAYED".equals(prevState)) {
            planAlertState.put(planId, "DELAYED");
            String planCode = "#" + planId.toString().substring(0, 8);
            log.info("[TrackingAlert] Kế hoạch {} tín hiệu GPS bị chậm (> 1 phút)", planCode);
        } else if ("LIVE".equals(currentState)) {
            planAlertState.put(planId, "LIVE");
        } else if ("NO_GPS".equals(currentState)) {
            planAlertState.put(planId, "NO_GPS");
        }
    }

    private void notifyStakeholders(TransportPlan plan, String title, String message) {
        if (notificationService == null) return;
        UUID planId = plan.getPlanId();

        // 1. Gửi cho Fleet Coordinator của chuyến
        if (plan.getCoordinatorId() != null) {
            notificationService.sendNotification(plan.getCoordinatorId(), "PLAN_UPDATE",
                    title, message, "transport_plans", planId);
        }

        // 2. Gửi cho các Logistics Manager
        List<User> managers = userRepository.findByRoleId(MANAGER_ROLE);
        for (User m : managers) {
            notificationService.sendNotification(m.getUserId(), "PLAN_UPDATE",
                    title, message, "transport_plans", planId);
        }
    }

    public Map<UUID, String> getPlanAlertState() {
        return Map.copyOf(planAlertState);
    }

    public void clearAlertState(UUID planId) {
        if (planId != null) {
            planAlertState.remove(planId);
        }
    }
}
