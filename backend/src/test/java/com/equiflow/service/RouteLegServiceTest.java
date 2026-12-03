package com.equiflow.service;

import com.equiflow.dto.RouteCalculationDto;
import com.equiflow.dto.RouteLegDto;
import com.equiflow.entity.Location;
import com.equiflow.entity.RouteLeg;
import com.equiflow.entity.RouteStop;
import com.equiflow.entity.TransportPlan;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.LocationRepository;
import com.equiflow.repository.RouteLegRepository;
import com.equiflow.repository.RouteStopRepository;
import com.equiflow.repository.TransportPlanRepository;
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
class RouteLegServiceTest {

    @Mock
    private RouteLegRepository routeLegRepository;
    @Mock
    private TransportPlanRepository planRepository;
    @Mock
    private LocationRepository locationRepository;
    @Mock
    private RouteStopRepository routeStopRepository;
    @Mock
    private RequestAccessService access;
    @Mock
    private CrewAssignmentAccessService crewAccess;
    @Mock
    private GoogleRoutesService googleRoutesService;

    private RouteLegService routeLegService;

    @BeforeEach
    void setUp() {
        routeLegService = new RouteLegService(
                routeLegRepository,
                planRepository,
                locationRepository,
                routeStopRepository,
                access,
                crewAccess,
                googleRoutesService
        );
    }

    private Location createLocation(UUID id, String name, String code, String countryCode, String capability) {
        Location loc = new Location();
        loc.setLocationId(id);
        loc.setName(name);
        loc.setLocationCode(code);
        loc.setCountryCode(countryCode);
        loc.setHorseHandlingCapability(capability);
        loc.setLatitude(BigDecimal.valueOf(21.0));
        loc.setLongitude(BigDecimal.valueOf(105.8));
        return loc;
    }

    private TransportPlan createPlan(UUID planId, String status) {
        TransportPlan p = new TransportPlan();
        p.setPlanId(planId);
        p.setRequestId(UUID.randomUUID());
        p.setStatus(status);
        p.setDepartureTime(LocalDateTime.now());
        p.setArrivalTime(LocalDateTime.now().plusDays(3));
        return p;
    }

    @Test
    void createLeg_road_success() {
        UUID planId = UUID.randomUUID();
        UUID originId = UUID.randomUUID();
        UUID destId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();

        TransportPlan plan = createPlan(planId, TransportPlanService.PLANNING);
        Location origin = createLocation(originId, "Hà Nội Stable", "HN-STB", "VNM", "FULL_SERVICE");
        Location dest = createLocation(destId, "Nội Bài Airport", "HAN-AIR", "VNM", "FULL_SERVICE");

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(locationRepository.findById(originId)).thenReturn(Optional.of(origin));
        when(locationRepository.findById(destId)).thenReturn(Optional.of(dest));
        when(routeLegRepository.maxSequenceNo(planId)).thenReturn(0);
        when(routeLegRepository.existsByPlanIdAndSequenceNo(planId, 1)).thenReturn(false);
        when(routeLegRepository.save(any(RouteLeg.class))).thenAnswer(i -> {
            RouteLeg r = i.getArgument(0);
            r.setLegId(UUID.randomUUID());
            return r;
        });

        RouteLegDto.Request req = new RouteLegDto.Request(
                "ROAD", null, originId, destId, "PLANNED", "Equideli Logistics", null,
                null, null, null, null, null, null,
                LocalDateTime.now(), LocalDateTime.now().plusHours(2),
                null, null, 35.5, "1 giờ 15 phút", "test_poly",
                null, null, null, null, null, "Vận chuyển ra sân bay"
        );

        RouteLegDto.Response response = routeLegService.createLeg(planId, req, actorId);

        assertNotNull(response);
        assertEquals("ROAD", response.transportMode());
        assertEquals("PLANNED", response.status());
        assertEquals(1, response.sequenceNo());
        assertEquals(originId, response.originLocationId());
        assertEquals(destId, response.destinationLocationId());
    }

    @Test
    void createLeg_air_success() {
        UUID planId = UUID.randomUUID();
        UUID originId = UUID.randomUUID();
        UUID destId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();

        TransportPlan plan = createPlan(planId, TransportPlanService.PLANNING);
        Location origin = createLocation(originId, "Nội Bài Cargo", "HAN-CGO", "VNM", "VERIFIED");
        Location dest = createLocation(destId, "Narita Cargo", "NRT-CGO", "JPN", "VERIFIED");

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(locationRepository.findById(originId)).thenReturn(Optional.of(origin));
        when(locationRepository.findById(destId)).thenReturn(Optional.of(dest));
        when(routeLegRepository.existsByPlanIdAndSequenceNo(planId, 2)).thenReturn(false);
        when(routeLegRepository.save(any(RouteLeg.class))).thenAnswer(i -> {
            RouteLeg r = i.getArgument(0);
            r.setLegId(UUID.randomUUID());
            return r;
        });

        RouteLegDto.Request req = new RouteLegDto.Request(
                "AIR", 2, originId, destId, "PLANNED", "ANA Cargo", null,
                "NH898", "All Nippon Airways", "205-12345678", null, null, null,
                LocalDateTime.now().plusHours(3), LocalDateTime.now().plusHours(9),
                null, null, null, null, null,
                null, null, null, null, null, "Chuyên cơ Boeing B77F chở ngựa"
        );

        RouteLegDto.Response response = routeLegService.createLeg(planId, req, actorId);

        assertNotNull(response);
        assertEquals("AIR", response.transportMode());
        assertEquals("NH898", response.flightNumber());
        assertEquals("205-12345678", response.airWaybillNumber());
    }

    @Test
    void createLeg_throwsWhenHorseHandlingCapabilityNotAllowed() {
        UUID planId = UUID.randomUUID();
        UUID originId = UUID.randomUUID();
        UUID destId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();

        TransportPlan plan = createPlan(planId, TransportPlanService.PLANNING);
        Location origin = createLocation(originId, "Safe Farm", "FARM", "VNM", "VERIFIED");
        Location forbidden = createLocation(destId, "Commercial Port", "CPORT", "VNM", "NOT_ALLOWED");

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(locationRepository.findById(originId)).thenReturn(Optional.of(origin));
        when(locationRepository.findById(destId)).thenReturn(Optional.of(forbidden));

        RouteLegDto.Request req = new RouteLegDto.Request(
                "ROAD", 1, originId, destId, "PLANNED", null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null
        );

        ApiException ex = assertThrows(ApiException.class, () -> routeLegService.createLeg(planId, req, actorId));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        assertTrue(ex.getMessage().contains("NOT_ALLOWED"));
    }

    @Test
    void checkContinuity_detectsDisconnectedLocations() {
        UUID planId = UUID.randomUUID();
        UUID locA = UUID.randomUUID();
        UUID locB = UUID.randomUUID();
        UUID locC = UUID.randomUUID();
        UUID locD = UUID.randomUUID();

        RouteLeg leg1 = new RouteLeg();
        leg1.setLegId(UUID.randomUUID());
        leg1.setPlanId(planId);
        leg1.setSequenceNo(1);
        leg1.setTransportMode("ROAD");
        leg1.setOriginLocationId(locA);
        leg1.setDestinationLocationId(locB);

        RouteLeg leg2 = new RouteLeg();
        leg2.setLegId(UUID.randomUUID());
        leg2.setPlanId(planId);
        leg2.setSequenceNo(2);
        leg2.setTransportMode("ROAD");
        leg2.setOriginLocationId(locC); // Mismatch: locC != locB
        leg2.setDestinationLocationId(locD);

        when(routeLegRepository.findByPlanIdOrderBySequenceNoAsc(planId)).thenReturn(List.of(leg1, leg2));
        Location b = createLocation(locB, "Điểm B", "B", "VNM", "VERIFIED");
        Location c = createLocation(locC, "Điểm C", "C", "VNM", "VERIFIED");
        when(locationRepository.findById(locB)).thenReturn(Optional.of(b));
        when(locationRepository.findById(locC)).thenReturn(Optional.of(c));

        RouteLegDto.JourneyContinuityReport report = routeLegService.checkJourneyContinuity(planId);

        assertNotNull(report);
        assertFalse(report.isContinuous());
        assertTrue(report.warnings().stream().anyMatch(w -> w.warningType().equals("DISCONNECTED_LOCATIONS")));
    }

    @Test
    void checkContinuity_detectsInvalidScheduleOrder() {
        UUID planId = UUID.randomUUID();
        UUID locA = UUID.randomUUID();
        UUID locB = UUID.randomUUID();
        UUID locC = UUID.randomUUID();

        LocalDateTime t1Arrival = LocalDateTime.now().plusHours(5);
        LocalDateTime t2Departure = LocalDateTime.now().plusHours(3); // Earlier than leg 1 arrival!

        RouteLeg leg1 = new RouteLeg();
        leg1.setLegId(UUID.randomUUID());
        leg1.setPlanId(planId);
        leg1.setSequenceNo(1);
        leg1.setTransportMode("ROAD");
        leg1.setOriginLocationId(locA);
        leg1.setDestinationLocationId(locB);
        leg1.setPlannedArrival(t1Arrival);

        RouteLeg leg2 = new RouteLeg();
        leg2.setLegId(UUID.randomUUID());
        leg2.setPlanId(planId);
        leg2.setSequenceNo(2);
        leg2.setTransportMode("ROAD");
        leg2.setOriginLocationId(locB);
        leg2.setDestinationLocationId(locC);
        leg2.setPlannedDeparture(t2Departure);

        when(routeLegRepository.findByPlanIdOrderBySequenceNoAsc(planId)).thenReturn(List.of(leg1, leg2));

        RouteLegDto.JourneyContinuityReport report = routeLegService.checkJourneyContinuity(planId);

        assertNotNull(report);
        assertFalse(report.isContinuous());
        assertTrue(report.warnings().stream().anyMatch(w -> w.warningType().equals("INVALID_SCHEDULE_ORDER")));
    }

    @Test
    void updateLeg_throwsWhenCompleted() {
        UUID planId = UUID.randomUUID();
        UUID legId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();

        TransportPlan plan = createPlan(planId, TransportPlanService.PLANNING);
        RouteLeg leg = new RouteLeg();
        leg.setLegId(legId);
        leg.setPlanId(planId);
        leg.setStatus("COMPLETED");

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(routeLegRepository.findByLegIdAndPlanId(legId, planId)).thenReturn(Optional.of(leg));

        RouteLegDto.Request req = new RouteLegDto.Request(
                "ROAD", 1, UUID.randomUUID(), UUID.randomUUID(), "COMPLETED", null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null
        );

        ApiException ex = assertThrows(ApiException.class, () -> routeLegService.updateLeg(planId, legId, req, actorId));
        assertEquals(HttpStatus.CONFLICT, ex.getStatus());
        assertTrue(ex.getMessage().contains("hoàn thành"));
    }

    @Test
    void deleteLeg_preservesExistingStops() {
        UUID planId = UUID.randomUUID();
        UUID legId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();

        TransportPlan plan = createPlan(planId, TransportPlanService.PLANNING);
        RouteLeg leg = new RouteLeg();
        leg.setLegId(legId);
        leg.setPlanId(planId);
        leg.setStatus("PLANNED");

        RouteStop stop1 = new RouteStop();
        stop1.setStopId(UUID.randomUUID());
        stop1.setPlanId(planId);
        stop1.setLegId(legId);

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(routeLegRepository.findByLegIdAndPlanId(legId, planId)).thenReturn(Optional.of(leg));
        when(routeStopRepository.findByPlanIdOrderBySequenceNoAsc(planId)).thenReturn(List.of(stop1));

        routeLegService.deleteLeg(planId, legId, actorId);

        // Verify stop was disassociated (legId set to null) but NOT deleted
        assertNull(stop1.getLegId());
        verify(routeStopRepository, times(1)).save(stop1);
        verify(routeStopRepository, never()).delete(any(RouteStop.class));
        verify(routeLegRepository, times(1)).delete(leg);
    }
}
