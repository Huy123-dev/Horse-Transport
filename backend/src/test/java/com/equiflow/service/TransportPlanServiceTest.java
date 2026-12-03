package com.equiflow.service;

import com.equiflow.dto.TransportPlanDto;
import com.equiflow.entity.TransportPlan;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.HorseRepository;
import com.equiflow.repository.InspectionRepository;
import com.equiflow.repository.TransportAssignmentRepository;
import com.equiflow.repository.TransportPlanRepository;
import com.equiflow.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TransportPlanServiceTest {

    @Mock
    private TransportPlanRepository planRepository;
    @Mock
    private TransportAssignmentRepository assignmentRepository;
    @Mock
    private InspectionRepository inspectionRepository;
    @Mock
    private HorseRepository horseRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private RequestAccessService access;
    @Mock
    private CrewAssignmentAccessService crewAccess;
    @Mock
    private TrackingEventPublisher eventPublisher;

    private TransportPlanService service;

    @BeforeEach
    void setUp() {
        service = new TransportPlanService(
                planRepository,
                assignmentRepository,
                inspectionRepository,
                horseRepository,
                userRepository,
                access,
                crewAccess,
                eventPublisher
        );
    }

    @Test
    @DisplayName("Transition from PLANNING to READY succeeds when assignments exist and no rejected inspections")
    void transitionPlanningToReadySuccess() {
        UUID planId = UUID.randomUUID();
        UUID reqId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setRequestId(reqId);
        plan.setStatus(TransportPlanService.PLANNING);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(planRepository.saveAndFlush(any(TransportPlan.class))).thenAnswer(i -> i.getArgument(0));
        when(assignmentRepository.existsByPlanId(planId)).thenReturn(true);
        when(inspectionRepository.existsByRequestIdAndStatus(reqId, InspectionService.REJECTED)).thenReturn(false);

        com.equiflow.entity.TransportRequest req = new com.equiflow.entity.TransportRequest();
        req.setRequestId(reqId);
        req.setCustomerId(UUID.randomUUID());
        when(access.getOrThrow(reqId)).thenReturn(req);

        TransportPlanDto.Response res = service.updateStatus(
                planId,
                new TransportPlanDto.StatusRequest("san sang")
        );

        assertNotNull(res);
        assertEquals(TransportPlanService.READY, res.status());
        verify(eventPublisher).publishStatusEvent(eq(planId), isNull(), eq(TransportPlanService.READY), eq(TransportPlanService.PLANNING), anyString());
    }

    @Test
    @DisplayName("Transition to READY blocked if an inspection was REJECTED")
    void transitionToReadyBlockedByRejectedInspection() {
        UUID planId = UUID.randomUUID();
        UUID reqId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setRequestId(reqId);
        plan.setStatus(TransportPlanService.PLANNING);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(inspectionRepository.existsByRequestIdAndStatus(reqId, InspectionService.REJECTED)).thenReturn(true);

        ApiException ex = assertThrows(ApiException.class, () ->
                service.updateStatus(planId, new TransportPlanDto.StatusRequest("ready")));

        assertEquals(HttpStatus.CONFLICT, ex.getStatus());
        assertTrue(ex.getMessage().contains("Còn hồ sơ kiểm tra bị từ chối"));
    }

    @Test
    @DisplayName("Transition to READY blocked if no vehicle or crew assigned")
    void transitionToReadyBlockedByMissingAssignment() {
        UUID planId = UUID.randomUUID();
        UUID reqId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setRequestId(reqId);
        plan.setStatus(TransportPlanService.PLANNING);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(inspectionRepository.existsByRequestIdAndStatus(reqId, InspectionService.REJECTED)).thenReturn(false);
        when(assignmentRepository.existsByPlanId(planId)).thenReturn(false);

        ApiException ex = assertThrows(ApiException.class, () ->
                service.updateStatus(planId, new TransportPlanDto.StatusRequest("san sang")));

        assertEquals(HttpStatus.CONFLICT, ex.getStatus());
        assertTrue(ex.getMessage().contains("Cần phân công ít nhất một phương tiện/nhân sự"));
    }

    @Test
    @DisplayName("Transition to IN_PROGRESS blocked if not all inspections are APPROVED")
    void transitionToInProgressBlockedByUnapprovedInspections() {
        UUID planId = UUID.randomUUID();
        UUID reqId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setRequestId(reqId);
        plan.setStatus(TransportPlanService.READY);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(inspectionRepository.existsByRequestIdAndStatusNot(reqId, InspectionService.APPROVED)).thenReturn(true);

        ApiException ex = assertThrows(ApiException.class, () ->
                service.updateStatus(planId, new TransportPlanDto.StatusRequest("dang thuc hien")));

        assertEquals(HttpStatus.CONFLICT, ex.getStatus());
        assertTrue(ex.getMessage().contains("Tất cả hồ sơ kiểm tra phải được phê duyệt trước khi khởi hành"));
    }

    @Test
    @DisplayName("Transition to IN_PROGRESS succeeds when all inspections are APPROVED")
    void transitionToInProgressSuccess() {
        UUID planId = UUID.randomUUID();
        UUID reqId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setRequestId(reqId);
        plan.setStatus(TransportPlanService.READY);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(planRepository.saveAndFlush(any(TransportPlan.class))).thenAnswer(i -> i.getArgument(0));
        when(inspectionRepository.existsByRequestIdAndStatusNot(reqId, InspectionService.APPROVED)).thenReturn(false);

        com.equiflow.entity.TransportRequest req = new com.equiflow.entity.TransportRequest();
        req.setRequestId(reqId);
        req.setCustomerId(UUID.randomUUID());
        when(access.getOrThrow(reqId)).thenReturn(req);
        when(userRepository.findByRoleId("LOGISTICS_MANAGER")).thenReturn(java.util.List.of());

        TransportPlanDto.Response res = service.updateStatus(
                planId,
                new TransportPlanDto.StatusRequest("in progress")
        );

        assertNotNull(res);
        assertEquals(TransportPlanService.IN_PROGRESS, res.status());
    }

    @Test
    @DisplayName("Updating to COMPLETED directly via updateStatus throws BAD_REQUEST")
    void updateStatusToCompletedDirectlyFails() {
        UUID planId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setStatus(TransportPlanService.IN_PROGRESS);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));

        ApiException ex = assertThrows(ApiException.class, () ->
                service.updateStatus(planId, new TransportPlanDto.StatusRequest("hoan thanh")));

        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        assertTrue(ex.getMessage().contains("Hoàn tất chuyến đi dùng PATCH /api/transport-plans/{id}/complete"));
    }

    @Test
    @DisplayName("Invalid transition from PLANNING directly to IN_PROGRESS throws CONFLICT")
    void invalidTransitionPlanningToInProgressThrowsConflict() {
        UUID planId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setStatus(TransportPlanService.PLANNING);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));

        ApiException ex = assertThrows(ApiException.class, () ->
                service.updateStatus(planId, new TransportPlanDto.StatusRequest("dang thuc hien")));

        assertEquals(HttpStatus.CONFLICT, ex.getStatus());
        assertTrue(ex.getMessage().contains("Không thể chuyển kế hoạch"));
    }

    @Test
    @DisplayName("Transition to CANCELLED from IN_PROGRESS succeeds")
    void transitionFromInProgressToCancelledSuccess() {
        UUID planId = UUID.randomUUID();
        UUID reqId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setRequestId(reqId);
        plan.setStatus(TransportPlanService.IN_PROGRESS);

        com.equiflow.entity.TransportRequest req = new com.equiflow.entity.TransportRequest();
        req.setRequestId(reqId);
        req.setCustomerId(UUID.randomUUID());

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(planRepository.saveAndFlush(any(TransportPlan.class))).thenAnswer(i -> i.getArgument(0));
        when(access.getOrThrow(reqId)).thenReturn(req);

        TransportPlanDto.Response res = service.updateStatus(
                planId,
                new TransportPlanDto.StatusRequest("da huy")
        );

        assertNotNull(res);
        assertEquals(TransportPlanService.CANCELLED, res.status());
    }

    @Test
    @DisplayName("Terminal status CANCELLED cannot transition to any other status")
    void cancelledPlanCannotTransition() {
        UUID planId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setStatus(TransportPlanService.CANCELLED);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));

        ApiException ex = assertThrows(ApiException.class, () ->
                service.updateStatus(planId, new TransportPlanDto.StatusRequest("planning")));

        assertEquals(HttpStatus.CONFLICT, ex.getStatus());
    }

    @Test
    @DisplayName("Idempotent status update returns existing response")
    void idempotentStatusUpdate() {
        UUID planId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setStatus(TransportPlanService.PLANNING);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));

        TransportPlanDto.Response res = service.updateStatus(
                planId,
                new TransportPlanDto.StatusRequest("planning")
        );

        assertNotNull(res);
        assertEquals(TransportPlanService.PLANNING, res.status());
        verify(planRepository, never()).saveAndFlush(any());
    }
}
