package com.equiflow.service;

import com.equiflow.entity.TransportPlan;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.TransportPlanRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TrackingSubscriptionServiceTest {

    @Mock
    private TransportPlanRepository planRepository;

    @Mock
    private RequestAccessService requestAccess;

    @Mock
    private CrewAssignmentAccessService crewAccess;

    private TrackingSubscriptionService subscriptionService;

    @BeforeEach
    void setUp() {
        subscriptionService = new TrackingSubscriptionService(planRepository, requestAccess, crewAccess);
    }

    @Test
    void assertCanSubscribe_unauthenticated_throwsAccessDenied() {
        UUID planId = UUID.randomUUID();
        assertThrows(AccessDeniedException.class, () ->
                subscriptionService.assertCanSubscribe(planId, null, List.of()));
    }

    @Test
    void assertCanSubscribe_planNotFound_throwsNotFound() {
        UUID planId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        when(planRepository.findById(planId)).thenReturn(Optional.empty());

        assertThrows(ApiException.class, () ->
                subscriptionService.assertCanSubscribe(planId, userId,
                        List.of(new SimpleGrantedAuthority("ROLE_FLEET_COORDINATOR"))));
    }

    @Test
    void assertCanSubscribe_fleetCoordinator_allowed() {
        UUID planId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));

        assertDoesNotThrow(() ->
                subscriptionService.assertCanSubscribe(planId, userId,
                        List.of(new SimpleGrantedAuthority("ROLE_FLEET_COORDINATOR"))));
    }

    @Test
    void assertCanSubscribe_logisticsManager_allowed() {
        UUID planId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));

        assertDoesNotThrow(() ->
                subscriptionService.assertCanSubscribe(planId, userId,
                        List.of(new SimpleGrantedAuthority("ROLE_LOGISTICS_MANAGER"))));
    }

    @Test
    void assertCanSubscribe_transportSpecialist_allowed() {
        UUID planId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));

        assertDoesNotThrow(() ->
                subscriptionService.assertCanSubscribe(planId, userId,
                        List.of(new SimpleGrantedAuthority("ROLE_TRANSPORT_SPECIALIST"))));
    }

    @Test
    void assertCanSubscribe_customer_ownRequest_allowed() {
        UUID planId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();
        UUID customerId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setRequestId(requestId);
        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        doNothing().when(requestAccess).assertCustomerOwns(requestId, customerId);

        assertDoesNotThrow(() ->
                subscriptionService.assertCanSubscribe(planId, customerId,
                        List.of(new SimpleGrantedAuthority("ROLE_CUSTOMER"))));
    }

    @Test
    void assertCanSubscribe_customer_otherRequest_throwsAccessDenied() {
        UUID planId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();
        UUID customerId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setRequestId(requestId);
        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        doThrow(new ApiException(org.springframework.http.HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu"))
                .when(requestAccess).assertCustomerOwns(requestId, customerId);

        assertThrows(AccessDeniedException.class, () ->
                subscriptionService.assertCanSubscribe(planId, customerId,
                        List.of(new SimpleGrantedAuthority("ROLE_CUSTOMER"))));
    }

    @Test
    void assertCanSubscribe_driver_assigned_allowed() {
        UUID planId = UUID.randomUUID();
        UUID driverId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(crewAccess.isAssigned(planId, driverId)).thenReturn(true);

        assertDoesNotThrow(() ->
                subscriptionService.assertCanSubscribe(planId, driverId,
                        List.of(new SimpleGrantedAuthority("ROLE_DRIVER"))));
    }

    @Test
    void assertCanSubscribe_driver_unassigned_throwsAccessDenied() {
        UUID planId = UUID.randomUUID();
        UUID driverId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(crewAccess.isAssigned(planId, driverId)).thenReturn(false);

        assertThrows(AccessDeniedException.class, () ->
                subscriptionService.assertCanSubscribe(planId, driverId,
                        List.of(new SimpleGrantedAuthority("ROLE_DRIVER"))));
    }

    @Test
    void assertCanSubscribe_unknownRole_throwsAccessDenied() {
        UUID planId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));

        assertThrows(AccessDeniedException.class, () ->
                subscriptionService.assertCanSubscribe(planId, userId,
                        List.of(new SimpleGrantedAuthority("ROLE_ANONYMOUS_USER"))));
    }
}
