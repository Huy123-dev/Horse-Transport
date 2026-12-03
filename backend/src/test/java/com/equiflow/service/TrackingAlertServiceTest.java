package com.equiflow.service;

import com.equiflow.entity.TrackingLog;
import com.equiflow.entity.TransportPlan;
import com.equiflow.entity.User;
import com.equiflow.repository.TrackingLogRepository;
import com.equiflow.repository.TransportPlanRepository;
import com.equiflow.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TrackingAlertServiceTest {

    @Mock
    private TransportPlanRepository planRepository;

    @Mock
    private TrackingLogRepository trackingRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private NotificationService notificationService;

    private TrackingAlertService alertService;

    @BeforeEach
    void setUp() {
        alertService = new TrackingAlertService(planRepository, trackingRepository, userRepository, notificationService);
    }

    @Test
    void scanStalenessAlerts_triggersStaleAlertWhenGpsOlderThan5Minutes() {
        UUID planId = UUID.randomUUID();
        UUID coordinatorId = UUID.randomUUID();
        UUID managerId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setStatus(TransportPlanService.IN_PROGRESS);
        plan.setCoordinatorId(coordinatorId);

        User manager = new User();
        manager.setUserId(managerId);

        // Giả lập log GPS 10 phút trước (600s > 300s -> STALE)
        TrackingLog staleLog = new TrackingLog();
        staleLog.setPlanId(planId);
        staleLog.setServerReceivedAt(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(10));
        staleLog.setReportedAt(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(10));

        when(planRepository.findByStatusOrderByDepartureTimeDesc(TransportPlanService.IN_PROGRESS))
                .thenReturn(List.of(plan));
        when(trackingRepository.findFirstByPlanIdOrderByReportedAtDesc(planId))
                .thenReturn(Optional.of(staleLog));
        when(userRepository.findByRoleId("LOGISTICS_MANAGER")).thenReturn(List.of(manager));

        // Lần 1: Chuyển sang STALE -> phải phát thông báo
        alertService.scanStalenessAlerts();

        verify(notificationService).sendNotification(
                eq(coordinatorId), eq("PLAN_UPDATE"),
                eq("Cảnh báo: Mất kết nối GPS"),
                contains("quá 5 phút"),
                eq("transport_plans"), eq(planId)
        );
        verify(notificationService).sendNotification(
                eq(managerId), eq("PLAN_UPDATE"),
                eq("Cảnh báo: Mất kết nối GPS"),
                contains("quá 5 phút"),
                eq("transport_plans"), eq(planId)
        );

        assertEquals("STALE", alertService.getPlanAlertState().get(planId));

        // Lần 2 (Debounce anti-spam): Vẫn STALE -> KHÔNG được gửi lại thông báo spam!
        clearInvocations(notificationService);
        alertService.scanStalenessAlerts();
        verifyNoInteractions(notificationService);
    }

    @Test
    void onGpsReceived_recoversFromStaleAndNotifiesStakeholders() {
        UUID planId = UUID.randomUUID();
        UUID coordinatorId = UUID.randomUUID();
        UUID managerId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setStatus(TransportPlanService.IN_PROGRESS);
        plan.setCoordinatorId(coordinatorId);

        User manager = new User();
        manager.setUserId(managerId);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(userRepository.findByRoleId("LOGISTICS_MANAGER")).thenReturn(List.of(manager));

        // Đặt state thành STALE qua scan khi có log cũ 10 phút
        TrackingLog staleLog = new TrackingLog();
        staleLog.setServerReceivedAt(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(10));
        when(trackingRepository.findFirstByPlanIdOrderByReportedAtDesc(planId)).thenReturn(Optional.of(staleLog));
        when(planRepository.findByStatusOrderByDepartureTimeDesc(TransportPlanService.IN_PROGRESS)).thenReturn(List.of(plan));
        alertService.scanStalenessAlerts();

        assertEquals("STALE", alertService.getPlanAlertState().get(planId));
        clearInvocations(notificationService);

        // Nhận GPS mới -> phục hồi LIVE
        alertService.onGpsReceived(planId);

        assertEquals("LIVE", alertService.getPlanAlertState().get(planId));
        verify(notificationService).sendNotification(
                eq(coordinatorId), eq("PLAN_UPDATE"),
                eq("Tín hiệu GPS đã phục hồi"),
                contains("kết nối lại tín hiệu GPS"),
                eq("transport_plans"), eq(planId)
        );
    }

    @Test
    void scanStalenessAlerts_whenNoGps_doesNotTriggerAlert() {
        UUID planId = UUID.randomUUID();
        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setStatus(TransportPlanService.IN_PROGRESS);

        when(planRepository.findByStatusOrderByDepartureTimeDesc(TransportPlanService.IN_PROGRESS))
                .thenReturn(List.of(plan));
        when(trackingRepository.findFirstByPlanIdOrderByReportedAtDesc(planId))
                .thenReturn(Optional.empty());

        alertService.scanStalenessAlerts();

        assertEquals("NO_GPS", alertService.getPlanAlertState().get(planId));
        verifyNoInteractions(notificationService);
    }

    @Test
    void checkPlanGpsState_boundaryThresholds() {
        UUID planId = UUID.randomUUID();
        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setStatus(TransportPlanService.IN_PROGRESS);

        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);

        // 59s -> LIVE (<= 60s)
        TrackingLog log59 = new TrackingLog();
        log59.setServerReceivedAt(now.minusSeconds(59));
        when(trackingRepository.findFirstByPlanIdOrderByReportedAtDesc(planId)).thenReturn(Optional.of(log59));
        alertService.checkPlanGpsState(plan, now);
        assertEquals("LIVE", alertService.getPlanAlertState().get(planId));

        // 60s -> LIVE (<= 60s)
        TrackingLog log60 = new TrackingLog();
        log60.setServerReceivedAt(now.minusSeconds(60));
        when(trackingRepository.findFirstByPlanIdOrderByReportedAtDesc(planId)).thenReturn(Optional.of(log60));
        alertService.checkPlanGpsState(plan, now);
        assertEquals("LIVE", alertService.getPlanAlertState().get(planId));

        // 61s -> DELAYED (> 60s && <= 300s)
        TrackingLog log61 = new TrackingLog();
        log61.setServerReceivedAt(now.minusSeconds(61));
        when(trackingRepository.findFirstByPlanIdOrderByReportedAtDesc(planId)).thenReturn(Optional.of(log61));
        alertService.checkPlanGpsState(plan, now);
        assertEquals("DELAYED", alertService.getPlanAlertState().get(planId));

        // 299s -> DELAYED (> 60s && <= 300s)
        TrackingLog log299 = new TrackingLog();
        log299.setServerReceivedAt(now.minusSeconds(299));
        when(trackingRepository.findFirstByPlanIdOrderByReportedAtDesc(planId)).thenReturn(Optional.of(log299));
        alertService.checkPlanGpsState(plan, now);
        assertEquals("DELAYED", alertService.getPlanAlertState().get(planId));

        // 300s -> DELAYED (> 60s && <= 300s)
        TrackingLog log300 = new TrackingLog();
        log300.setServerReceivedAt(now.minusSeconds(300));
        when(trackingRepository.findFirstByPlanIdOrderByReportedAtDesc(planId)).thenReturn(Optional.of(log300));
        alertService.checkPlanGpsState(plan, now);
        assertEquals("DELAYED", alertService.getPlanAlertState().get(planId));

        // 301s -> STALE (> 300s)
        TrackingLog log301 = new TrackingLog();
        log301.setServerReceivedAt(now.minusSeconds(301));
        when(trackingRepository.findFirstByPlanIdOrderByReportedAtDesc(planId)).thenReturn(Optional.of(log301));
        alertService.checkPlanGpsState(plan, now);
        assertEquals("STALE", alertService.getPlanAlertState().get(planId));
    }
}
