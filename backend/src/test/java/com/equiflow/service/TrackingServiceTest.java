package com.equiflow.service;

import com.equiflow.dto.TrackingDto;
import com.equiflow.entity.RouteLeg;
import com.equiflow.entity.TrackingLog;
import com.equiflow.entity.TransportPlan;
import com.equiflow.entity.User;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.RouteLegRepository;
import com.equiflow.repository.TrackingLogRepository;
import com.equiflow.repository.TransportPlanRepository;
import com.equiflow.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TrackingServiceTest {

    @Mock
    private TrackingLogRepository trackingRepository;

    @Mock
    private TransportPlanRepository planRepository;

    @Mock
    private RouteLegRepository routeLegRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private RequestAccessService access;

    @Mock
    private CrewAssignmentAccessService crewAccess;

    private TrackingService trackingService;

    @BeforeEach
    void setUp() {
        trackingService = new TrackingService(
                trackingRepository,
                planRepository,
                routeLegRepository,
                userRepository,
                access,
                crewAccess
        );
    }

    private TransportPlan createPlan(UUID planId, String status) {
        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setRequestId(UUID.randomUUID());
        plan.setStatus(status);
        return plan;
    }

    private RouteLeg createLeg(UUID legId, UUID planId, String mode, String status) {
        RouteLeg leg = new RouteLeg();
        leg.setLegId(legId);
        leg.setPlanId(planId);
        leg.setTransportMode(mode);
        leg.setStatus(status);
        return leg;
    }

    @Test
    void create_validGpsEvent_success() {
        UUID planId = UUID.randomUUID();
        UUID driverId = UUID.randomUUID();
        TransportPlan plan = createPlan(planId, TransportPlanService.IN_PROGRESS);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(crewAccess.isAssigned(planId, driverId)).thenReturn(true);
        when(trackingRepository.findByClientEventId("evt-12345")).thenReturn(Optional.empty());
        when(trackingRepository.save(any(TrackingLog.class))).thenAnswer(i -> {
            TrackingLog l = i.getArgument(0);
            l.setLogId(UUID.randomUUID());
            return l;
        });

        User driver = new User();
        driver.setUserId(driverId);
        driver.setName("Nguyễn Văn Lái");
        when(userRepository.findAllById(any())).thenReturn(List.of(driver));

        TrackingDto.Request req = new TrackingDto.Request(
                planId,
                null,
                "Đang di chuyển trên cao tốc CT01",
                BigDecimal.valueOf(20.987654),
                BigDecimal.valueOf(105.876543),
                "GPS",
                BigDecimal.valueOf(12.5),
                BigDecimal.valueOf(18.2),
                BigDecimal.valueOf(135.0),
                LocalDateTime.now(),
                "evt-12345"
        );

        TrackingDto.Response response = trackingService.create(req, driverId);

        assertNotNull(response);
        assertEquals(planId, response.planId());
        assertEquals("GPS", response.source());
        assertEquals("evt-12345", response.clientEventId());
        assertEquals(0, new BigDecimal("12.50").compareTo(response.accuracyMeters()));
        assertEquals(0, new BigDecimal("18.20").compareTo(response.speedMps()));
        assertEquals(0, new BigDecimal("135.00").compareTo(response.headingDegrees()));
        assertEquals("Nguyễn Văn Lái", response.reportedByName());
        verify(trackingRepository, times(1)).save(any(TrackingLog.class));
    }

    @Test
    void create_validManualEvent_success() {
        UUID planId = UUID.randomUUID();
        UUID driverId = UUID.randomUUID();
        TransportPlan plan = createPlan(planId, TransportPlanService.READY);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(crewAccess.isAssigned(planId, driverId)).thenReturn(true);
        when(trackingRepository.save(any(TrackingLog.class))).thenAnswer(i -> {
            TrackingLog l = i.getArgument(0);
            l.setLogId(UUID.randomUUID());
            return l;
        });
        when(userRepository.findAllById(any())).thenReturn(Collections.emptyList());

        TrackingDto.Request req = new TrackingDto.Request(
                planId,
                null,
                "Đã đến Ga hàng hóa Nội Bài",
                BigDecimal.valueOf(21.221),
                BigDecimal.valueOf(105.807),
                "MANUAL",
                null,
                null,
                null,
                null,
                null
        );

        TrackingDto.Response response = trackingService.create(req, driverId);

        assertNotNull(response);
        assertEquals("MANUAL", response.source());
        assertEquals("Đã đến Ga hàng hóa Nội Bài", response.milestone());
        verify(trackingRepository, times(1)).save(any(TrackingLog.class));
    }

    @Test
    void create_duplicateClientEventId_returnsExistingWithoutError() {
        UUID planId = UUID.randomUUID();
        UUID driverId = UUID.randomUUID();
        TransportPlan plan = createPlan(planId, TransportPlanService.IN_PROGRESS);

        TrackingLog existingLog = new TrackingLog();
        existingLog.setLogId(UUID.randomUUID());
        existingLog.setPlanId(planId);
        existingLog.setClientEventId("evt-dup-999");
        existingLog.setLatitude(BigDecimal.valueOf(10.123));
        existingLog.setLongitude(BigDecimal.valueOf(106.123));
        existingLog.setSource("GPS");
        existingLog.setReportedBy(driverId);
        existingLog.setReportedAt(LocalDateTime.now());

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(crewAccess.isAssigned(planId, driverId)).thenReturn(true);
        when(trackingRepository.findByClientEventId("evt-dup-999")).thenReturn(Optional.of(existingLog));
        when(userRepository.findAllById(any())).thenReturn(Collections.emptyList());

        TrackingDto.Request req = new TrackingDto.Request(
                planId,
                null,
                "Vị trí lặp",
                BigDecimal.valueOf(10.123),
                BigDecimal.valueOf(106.123),
                "GPS",
                null,
                null,
                null,
                null,
                "evt-dup-999"
        );

        TrackingDto.Response response = trackingService.create(req, driverId);

        assertNotNull(response);
        assertEquals(existingLog.getLogId(), response.logId());
        // Không gọi save lại bản ghi thứ 2
        verify(trackingRepository, never()).save(any(TrackingLog.class));
    }

    @Test
    void create_throwsWhenDriverNotAssigned() {
        UUID planId = UUID.randomUUID();
        UUID unassignedUserId = UUID.randomUUID();
        TransportPlan plan = createPlan(planId, TransportPlanService.IN_PROGRESS);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(crewAccess.isAssigned(planId, unassignedUserId)).thenReturn(false);

        TrackingDto.Request req = new TrackingDto.Request(
                planId, null, "Cố tình gửi", BigDecimal.valueOf(10.0), BigDecimal.valueOf(106.0),
                "GPS", null, null, null, null, null
        );

        ApiException ex = assertThrows(ApiException.class, () -> trackingService.create(req, unassignedUserId));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        assertTrue(ex.getMessage().contains("không được phân công"));
    }

    @Test
    void create_throwsWhenPlanStatusNotTrackable() {
        UUID planId = UUID.randomUUID();
        UUID driverId = UUID.randomUUID();
        TransportPlan plan = createPlan(planId, TransportPlanService.COMPLETED);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(crewAccess.isAssigned(planId, driverId)).thenReturn(true);

        TrackingDto.Request req = new TrackingDto.Request(
                planId, null, "Chuyến đã xong", BigDecimal.valueOf(10.0), BigDecimal.valueOf(106.0),
                "GPS", null, null, null, null, null
        );

        ApiException ex = assertThrows(ApiException.class, () -> trackingService.create(req, driverId));
        assertEquals(HttpStatus.CONFLICT, ex.getStatus());
        assertTrue(ex.getMessage().contains("sẵn sàng hoặc đang thực hiện"));
    }

    @Test
    void create_throwsWhenLegIsAirForGps() {
        UUID planId = UUID.randomUUID();
        UUID legId = UUID.randomUUID();
        UUID driverId = UUID.randomUUID();
        TransportPlan plan = createPlan(planId, TransportPlanService.IN_PROGRESS);
        RouteLeg airLeg = createLeg(legId, planId, "AIR", "IN_PROGRESS");

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(crewAccess.isAssigned(planId, driverId)).thenReturn(true);
        when(routeLegRepository.findByPlanIdOrderBySequenceNoAsc(planId)).thenReturn(List.of(airLeg));
        when(routeLegRepository.findByLegIdAndPlanId(legId, planId)).thenReturn(Optional.of(airLeg));

        TrackingDto.Request req = new TrackingDto.Request(
                planId, legId, "GPS trên máy bay?", BigDecimal.valueOf(15.0), BigDecimal.valueOf(108.0),
                "GPS", null, null, null, null, null
        );

        ApiException ex = assertThrows(ApiException.class, () -> trackingService.create(req, driverId));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        assertTrue(ex.getMessage().contains("Không áp dụng định vị GPS"));
    }

    @Test
    void processBatch_handlesSuccessAndDuplicatesCorrectly() {
        UUID planId = UUID.randomUUID();
        UUID driverId = UUID.randomUUID();
        TransportPlan plan = createPlan(planId, TransportPlanService.IN_PROGRESS);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(crewAccess.isAssigned(planId, driverId)).thenReturn(true);

        // 1 sự kiện trùng
        when(trackingRepository.existsByClientEventId("evt-dup")).thenReturn(true);
        TrackingLog dupLog = new TrackingLog();
        dupLog.setLogId(UUID.randomUUID());
        when(trackingRepository.findByClientEventId("evt-dup")).thenReturn(Optional.of(dupLog));

        // 1 sự kiện mới
        when(trackingRepository.existsByClientEventId("evt-new")).thenReturn(false);
        when(trackingRepository.save(any(TrackingLog.class))).thenAnswer(i -> {
            TrackingLog l = i.getArgument(0);
            l.setLogId(UUID.randomUUID());
            return l;
        });

        List<TrackingDto.Request> items = List.of(
                new TrackingDto.Request(planId, null, "Điểm 1", BigDecimal.valueOf(10.0), BigDecimal.valueOf(106.0), "GPS", BigDecimal.valueOf(10), null, null, null, "evt-dup"),
                new TrackingDto.Request(planId, null, "Điểm 2", BigDecimal.valueOf(10.1), BigDecimal.valueOf(106.1), "GPS", BigDecimal.valueOf(15), null, null, null, "evt-new")
        );

        TrackingDto.BatchResponse response = trackingService.processBatch(planId, new TrackingDto.BatchRequest(planId, items), driverId);

        assertNotNull(response);
        assertEquals(2, response.totalProcessed());
        assertEquals(1, response.successCount());
        assertEquals(1, response.duplicateCount());
        assertEquals(0, response.failedCount());
    }

    @Test
    void findByPlan_customerCannotViewOthersPlan() {
        UUID planId = UUID.randomUUID();
        UUID customerId = UUID.randomUUID();
        TransportPlan plan = createPlan(planId, TransportPlanService.IN_PROGRESS);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        doThrow(new ApiException(HttpStatus.FORBIDDEN, "Bạn không có quyền xem đơn hàng này"))
                .when(access).assertCustomerOwns(plan.getRequestId(), customerId);

        ApiException ex = assertThrows(ApiException.class,
                () -> trackingService.findByPlan(planId, customerId, true, false));

        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
    }

    @Test
    void create_publishesRealtimeEventWhenPublisherPresent() {
        TrackingEventPublisher mockPublisher = mock(TrackingEventPublisher.class);
        TrackingService serviceWithPublisher = new TrackingService(
                trackingRepository,
                planRepository,
                routeLegRepository,
                userRepository,
                access,
                crewAccess,
                mockPublisher
        );

        UUID planId = UUID.randomUUID();
        UUID driverId = UUID.randomUUID();
        TransportPlan plan = createPlan(planId, TransportPlanService.IN_PROGRESS);

        TrackingDto.Request request = new TrackingDto.Request(
                planId,
                null,
                "Trạm thu phí Long Thành",
                new BigDecimal("10.7769"),
                new BigDecimal("106.7009"),
                "GPS",
                new BigDecimal("15.00"),
                new BigDecimal("22.50"),
                new BigDecimal("180.00"),
                LocalDateTime.now().minusSeconds(10),
                "client-evt-rt-1"
        );

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(crewAccess.isAssigned(planId, driverId)).thenReturn(true);
        when(routeLegRepository.findByPlanIdOrderBySequenceNoAsc(planId)).thenReturn(Collections.emptyList());
        when(trackingRepository.findByClientEventId("client-evt-rt-1")).thenReturn(Optional.empty());
        when(userRepository.findAllById(any())).thenReturn(Collections.emptyList());
        when(trackingRepository.save(any(TrackingLog.class))).thenAnswer(invocation -> {
            TrackingLog log = invocation.getArgument(0);
            log.setLogId(UUID.randomUUID());
            return log;
        });

        TrackingDto.Response response = serviceWithPublisher.create(request, driverId);

        assertNotNull(response);
        verify(mockPublisher, times(1)).publishTrackingEvent(eq(planId), any(TrackingDto.Response.class));
    }
}
