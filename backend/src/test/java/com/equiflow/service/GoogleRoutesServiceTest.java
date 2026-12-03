package com.equiflow.service;

import com.equiflow.dto.RouteCalculationDto;
import com.equiflow.dto.TransportPlanDto;
import com.equiflow.entity.Location;
import com.equiflow.entity.RouteStop;
import com.equiflow.entity.TransportPlan;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.LocationRepository;
import com.equiflow.repository.RouteStopRepository;
import com.equiflow.repository.TransportPlanRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class GoogleRoutesServiceTest {

    @Mock
    private LocationRepository locationRepository;
    @Mock
    private TransportPlanRepository planRepository;
    @Mock
    private RouteStopRepository routeStopRepository;
    @Mock
    private TransportPlanService transportPlanService;
    @Mock
    private RestTemplate restTemplate;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private GoogleRoutesService googleRoutesService;

    private static final String TEST_API_KEY = "mock-google-routes-api-key-for-unit-test";
    private static final String API_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";

    @BeforeEach
    void setUp() {
        googleRoutesService = new GoogleRoutesService(
                locationRepository,
                planRepository,
                routeStopRepository,
                transportPlanService,
                restTemplate,
                objectMapper,
                TEST_API_KEY,
                API_URL
        );
    }

    private Location createLocation(UUID id, String name, String code, String countryCode, String country,
                                   String city, double lat, double lng, String type, String role, String capability) {
        Location loc = new Location();
        loc.setLocationId(id);
        loc.setName(name);
        loc.setLocationCode(code);
        loc.setCountryCode(countryCode);
        loc.setCountry(country);
        loc.setCity(city);
        loc.setLatitude(BigDecimal.valueOf(lat));
        loc.setLongitude(BigDecimal.valueOf(lng));
        loc.setType(type);
        loc.setRouteRole(role);
        loc.setHorseHandlingCapability(capability);
        return loc;
    }

    @Test
    void calculateRoute_success() {
        UUID planId = UUID.randomUUID();
        UUID originId = UUID.randomUUID();
        UUID destId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setStatus(TransportPlanService.PLANNING);

        Location origin = createLocation(originId, "Hà Nội Stables", "HN-STB", "VNM", "Việt Nam", "Hà Nội",
                21.028511, 105.854444, "STABLE", "ORIGIN", "FULL_SERVICE");
        Location destination = createLocation(destId, "Đà Nẵng Racecourse", "DAD-RC", "VNM", "Việt Nam", "Đà Nẵng",
                16.054407, 108.202167, "RACECOURSE", "DESTINATION", "FULL_SERVICE");

        // Mock a nearby quarantine stop along corridor
        UUID candidateId = UUID.randomUUID();
        Location candidate = createLocation(candidateId, "Noi Bai Quarantine Station", "HAN-QUR", "VNM", "Việt Nam", "Hà Nội",
                21.050000, 105.810000, "QUARANTINE_FACILITY", "TRANSIT", "FULL_SERVICE");

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(locationRepository.findById(originId)).thenReturn(Optional.of(origin));
        when(locationRepository.findById(destId)).thenReturn(Optional.of(destination));
        when(locationRepository.findAllByOrderByNameAsc()).thenReturn(List.of(origin, destination, candidate));

        String mockGoogleResponse = """
        {
          "routes": [
            {
              "distanceMeters": 765400,
              "duration": "43200s",
              "polyline": {
                "encodedPolyline": "_p~iF~ps|U_ulLnnqC_mqNvxq`@"
              },
              "legs": [
                {
                  "distanceMeters": 765400,
                  "duration": "43200s",
                  "polyline": { "encodedPolyline": "_p~iF~ps|U" }
                }
              ]
            }
          ]
        }
        """;

        when(restTemplate.exchange(eq(API_URL), eq(HttpMethod.POST), any(HttpEntity.class), eq(String.class)))
                .thenReturn(new ResponseEntity<>(mockGoogleResponse, HttpStatus.OK));

        RouteCalculationDto.Request req = new RouteCalculationDto.Request(
                originId, destId, null, false, false, false
        );

        RouteCalculationDto.Response response = googleRoutesService.calculateRoute(planId, req);

        assertNotNull(response);
        assertEquals(planId, response.planId());
        assertEquals(765.4, response.totalDistanceKm());
        assertEquals(765400L, response.totalDistanceMeters());
        assertEquals(43200L, response.durationSeconds());
        assertEquals("12 giờ", response.formattedDuration());
        assertEquals("_p~iF~ps|U_ulLnnqC_mqNvxq`@", response.encodedPolyline());
        assertEquals("DRIVE", response.travelMode());
        assertEquals("Google Routes API", response.routingProvider());
        assertEquals(1, response.legs().size());
        assertFalse(response.recommendedStops().isEmpty());
        assertEquals(candidateId, response.recommendedStops().get(0).locationId());
    }

    @Test
    void calculateRoute_throwsWhenOriginAndDestSame() {
        UUID planId = UUID.randomUUID();
        UUID sameId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));

        RouteCalculationDto.Request req = new RouteCalculationDto.Request(
                sameId, sameId, null, false, false, false
        );

        ApiException ex = assertThrows(ApiException.class, () -> googleRoutesService.calculateRoute(planId, req));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        assertTrue(ex.getMessage().contains("không được trùng nhau"));
    }

    @Test
    void calculateRoute_throwsWhenCrossOceanImpossibility() {
        UUID planId = UUID.randomUUID();
        UUID vnOriginId = UUID.randomUUID();
        UUID jpnDestId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);

        Location vnOrigin = createLocation(vnOriginId, "Hà Nội Stables", "HN-STB", "VNM", "Việt Nam", "Hà Nội",
                21.028511, 105.854444, "STABLE", "ORIGIN", "FULL_SERVICE");
        Location jpnDest = createLocation(jpnDestId, "Tokyo Racecourse", "TYO-RC", "JPN", "Nhật Bản", "Tokyo",
                35.662800, 139.485100, "RACECOURSE", "DESTINATION", "FULL_SERVICE");

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(locationRepository.findById(vnOriginId)).thenReturn(Optional.of(vnOrigin));
        when(locationRepository.findById(jpnDestId)).thenReturn(Optional.of(jpnDest));

        RouteCalculationDto.Request req = new RouteCalculationDto.Request(
                vnOriginId, jpnDestId, null, false, false, false
        );

        ApiException ex = assertThrows(ApiException.class, () -> googleRoutesService.calculateRoute(planId, req));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        assertTrue(ex.getMessage().contains("đại dương"));
        assertTrue(ex.getMessage().contains("AIR") || ex.getMessage().contains("SEA"));
    }

    @Test
    void calculateRoute_excludesNotAllowedHandlingCapabilityLocations() {
        UUID planId = UUID.randomUUID();
        UUID originId = UUID.randomUUID();
        UUID destId = UUID.randomUUID();
        UUID candidateId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);

        Location origin = createLocation(originId, "Hà Nội Stables", "HN-STB", "VNM", "Việt Nam", "Hà Nội",
                21.028511, 105.854444, "STABLE", "ORIGIN", "FULL_SERVICE");
        Location destination = createLocation(destId, "Hà Nam Transit", "HNM-TR", "VNM", "Việt Nam", "Phủ Lý",
                20.541333, 105.913757, "REST_STATION", "DESTINATION", "FULL_SERVICE");

        // Candidate has NOT_ALLOWED capability
        Location forbiddenCandidate = createLocation(candidateId, "Commercial Port", "CPORT", "VNM", "Việt Nam", "Hà Nam",
                20.7, 105.9, "PORT", "TRANSIT", "NOT_ALLOWED");

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(locationRepository.findById(originId)).thenReturn(Optional.of(origin));
        when(locationRepository.findById(destId)).thenReturn(Optional.of(destination));
        when(locationRepository.findAllByOrderByNameAsc()).thenReturn(List.of(origin, destination, forbiddenCandidate));

        String mockGoogleResponse = """
        {
          "routes": [
            {
              "distanceMeters": 60000,
              "duration": "3600s",
              "polyline": { "encodedPolyline": "_p~iF~ps|U" },
              "legs": []
            }
          ]
        }
        """;
        when(restTemplate.exchange(eq(API_URL), eq(HttpMethod.POST), any(HttpEntity.class), eq(String.class)))
                .thenReturn(new ResponseEntity<>(mockGoogleResponse, HttpStatus.OK));

        RouteCalculationDto.Request req = new RouteCalculationDto.Request(
                originId, destId, null, false, false, false
        );

        RouteCalculationDto.Response response = googleRoutesService.calculateRoute(planId, req);
        assertTrue(response.recommendedStops().isEmpty(), "Địa điểm NOT_ALLOWED tuyệt đối không được đề xuất");
    }

    @Test
    void calculateRoute_missingApiKeyThrowsServiceUnavailable() {
        // Construct service with null API key
        GoogleRoutesService serviceWithoutKey = new GoogleRoutesService(
                locationRepository, planRepository, routeStopRepository, transportPlanService,
                restTemplate, objectMapper, null, API_URL
        );

        UUID planId = UUID.randomUUID();
        UUID originId = UUID.randomUUID();
        UUID destId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);

        Location origin = createLocation(originId, "Hà Nội Stables", "HN-STB", "VNM", "Việt Nam", "Hà Nội",
                21.028511, 105.854444, "STABLE", "ORIGIN", "FULL_SERVICE");
        Location destination = createLocation(destId, "Hải Phòng Port", "HPH-PRT", "VNM", "Việt Nam", "Hải Phòng",
                20.844912, 106.688084, "PORT", "DESTINATION", "FULL_SERVICE");

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(locationRepository.findById(originId)).thenReturn(Optional.of(origin));
        when(locationRepository.findById(destId)).thenReturn(Optional.of(destination));

        RouteCalculationDto.Request req = new RouteCalculationDto.Request(
                originId, destId, null, false, false, false
        );

        ApiException ex = assertThrows(ApiException.class, () -> serviceWithoutKey.calculateRoute(planId, req));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, ex.getStatus());
        assertTrue(ex.getMessage().contains("API Key"));
    }

    @Test
    void confirmRoute_success() {
        UUID planId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();
        UUID originId = UUID.randomUUID();
        UUID destId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setStatus(TransportPlanService.PLANNING);

        Location origin = createLocation(originId, "Origin Stable", "ORG", "VNM", "Việt Nam", "Hà Nội",
                21.0, 105.8, "STABLE", "ORIGIN", "FULL_SERVICE");
        Location destination = createLocation(destId, "Dest Stable", "DST", "VNM", "Việt Nam", "Đà Nẵng",
                16.0, 108.2, "STABLE", "DESTINATION", "FULL_SERVICE");

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));
        when(locationRepository.findById(originId)).thenReturn(Optional.of(origin));
        when(locationRepository.findById(destId)).thenReturn(Optional.of(destination));
        when(planRepository.saveAndFlush(any(TransportPlan.class))).thenAnswer(i -> i.getArgument(0));

        TransportPlanDto.Response expectedResponse = new TransportPlanDto.Response(
                planId, UUID.randomUUID(), "Lộ trình Hà Nội -> TP.HCM",
                LocalDateTime.now(), LocalDateTime.now().plusDays(1),
                TransportPlanService.PLANNING, null, null, List.of(), List.of()
        );
        when(transportPlanService.findById(planId, actorId, false, false)).thenReturn(expectedResponse);

        List<RouteCalculationDto.ConfirmedStopItem> stops = List.of(
                new RouteCalculationDto.ConfirmedStopItem(originId, "Origin", "ORIGIN", 1, LocalDateTime.now(), LocalDateTime.now().plusHours(1), "Notes"),
                new RouteCalculationDto.ConfirmedStopItem(destId, "Dest", "DESTINATION", 2, LocalDateTime.now().plusHours(10), LocalDateTime.now().plusHours(11), "Notes")
        );

        RouteCalculationDto.ConfirmRequest confirmReq = new RouteCalculationDto.ConfirmRequest(
                originId, destId, null, 750.0, "12 giờ", "enc_polyline_test", stops, "Ghi chú chuyến đi"
        );

        TransportPlanDto.Response result = googleRoutesService.confirmRoute(planId, confirmReq, actorId);

        assertNotNull(result);
        verify(routeStopRepository, times(1)).deleteByPlanId(planId);
        verify(routeStopRepository, times(2)).save(any(RouteStop.class));
        verify(planRepository, times(1)).saveAndFlush(argThat(p ->
                p.getRouteDetails() != null && p.getRouteDetails().contains("Google Routes API") &&
                p.getRouteDetails().contains("enc_polyline_test")
        ));
    }

    @Test
    void confirmRoute_throwsWhenPlanAlreadyCompleted() {
        UUID planId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();
        UUID originId = UUID.randomUUID();
        UUID destId = UUID.randomUUID();

        TransportPlan plan = new TransportPlan();
        plan.setPlanId(planId);
        plan.setStatus(TransportPlanService.COMPLETED); // Not editable

        when(planRepository.findById(planId)).thenReturn(Optional.of(plan));

        RouteCalculationDto.ConfirmRequest confirmReq = new RouteCalculationDto.ConfirmRequest(
                originId, destId, null, 750.0, "12 giờ", "enc_polyline_test", null, null
        );

        ApiException ex = assertThrows(ApiException.class, () -> googleRoutesService.confirmRoute(planId, confirmReq, actorId));
        assertEquals(HttpStatus.CONFLICT, ex.getStatus());
    }
}
