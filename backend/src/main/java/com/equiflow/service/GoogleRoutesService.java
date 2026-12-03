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
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Service
public class GoogleRoutesService {

    private static final String DEFAULT_ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
    private static final double EARTH_RADIUS_KM = 6371.0;
    private static final double MAX_RECOMMENDATION_DISTANCE_KM = 60.0;

    private final LocationRepository locationRepository;
    private final TransportPlanRepository planRepository;
    private final RouteStopRepository routeStopRepository;
    private final TransportPlanService transportPlanService;
    private final RestTemplate restTemplate;
    private final ObjectMapper objectMapper;

    @Value("${equideli.maps.routes-api-key:${GOOGLE_MAPS_ROUTES_API_KEY:${VITE_GOOGLE_MAPS_API_KEY:}}}")
    private String apiKey;

    @Value("${equideli.maps.routes-api-url:" + DEFAULT_ROUTES_URL + "}")
    private String routesApiUrl;

    @org.springframework.beans.factory.annotation.Autowired
    public GoogleRoutesService(LocationRepository locationRepository,
                               TransportPlanRepository planRepository,
                               RouteStopRepository routeStopRepository,
                               TransportPlanService transportPlanService,
                               RestTemplateBuilder restTemplateBuilder,
                               ObjectMapper objectMapper) {
        this.locationRepository = locationRepository;
        this.planRepository = planRepository;
        this.routeStopRepository = routeStopRepository;
        this.transportPlanService = transportPlanService;
        this.objectMapper = objectMapper;
        this.restTemplate = restTemplateBuilder
                .setConnectTimeout(Duration.ofSeconds(10))
                .setReadTimeout(Duration.ofSeconds(20))
                .build();
    }

    /** Constructor hỗ trợ Unit Test với RestTemplate và API Key tùy biến */
    public GoogleRoutesService(LocationRepository locationRepository,
                               TransportPlanRepository planRepository,
                               RouteStopRepository routeStopRepository,
                               TransportPlanService transportPlanService,
                               RestTemplate restTemplate,
                               ObjectMapper objectMapper,
                               String apiKey,
                               String routesApiUrl) {
        this.locationRepository = locationRepository;
        this.planRepository = planRepository;
        this.routeStopRepository = routeStopRepository;
        this.transportPlanService = transportPlanService;
        this.restTemplate = restTemplate;
        this.objectMapper = objectMapper;
        this.apiKey = apiKey;
        this.routesApiUrl = routesApiUrl != null ? routesApiUrl : DEFAULT_ROUTES_URL;
    }

    /**
     * Tính toán lộ trình đường bộ thực tế xem trước thông qua Google Routes API.
     * Hoàn toàn KHÔNG ghi đè dữ liệu điểm dừng của kế hoạch khi chỉ ở bước xem trước.
     */
    @Transactional(readOnly = true)
    public RouteCalculationDto.Response calculateRoute(UUID planId, RouteCalculationDto.Request req) {
        TransportPlan plan = planRepository.findById(planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy kế hoạch vận chuyển"));

        if (req.originLocationId() == null || req.destinationLocationId() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Điểm xuất phát và điểm đến không được để trống");
        }

        if (req.originLocationId().equals(req.destinationLocationId())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Điểm xuất phát và điểm đến không được trùng nhau");
        }

        Location origin = locationRepository.findById(req.originLocationId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy điểm xuất phát trong danh mục địa điểm"));
        Location destination = locationRepository.findById(req.destinationLocationId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy điểm đến trong danh mục địa điểm"));

        validateCoordinates(origin, "Điểm xuất phát (" + origin.getName() + ")");
        validateCoordinates(destination, "Điểm đến (" + destination.getName() + ")");

        // Nạp và kiểm tra danh sách điểm trung gian (Intermediate waypoints)
        List<Location> intermediates = new ArrayList<>();
        if (req.intermediateLocationIds() != null && !req.intermediateLocationIds().isEmpty()) {
            for (UUID intId : req.intermediateLocationIds()) {
                if (intId == null) continue;
                if (intId.equals(origin.getLocationId()) || intId.equals(destination.getLocationId())) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "Điểm trung gian không được trùng với điểm xuất phát hoặc điểm đến");
                }
                Location interLoc = locationRepository.findById(intId)
                        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy điểm trung gian ID: " + intId));
                validateCoordinates(interLoc, "Điểm trung gian (" + interLoc.getName() + ")");
                intermediates.add(interLoc);
            }
        }

        // Kiểm tra kết nối đường bộ cơ bản: các quốc gia cách nhau bởi đại dương không thể đi bằng DRIVE
        checkCrossOceanImpossibility(origin, destination);

        // Kiểm tra cấu hình API Key
        String resolvedKey = resolveApiKey();
        if (resolvedKey == null || resolvedKey.isBlank()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Google Routes API Key chưa được cấu hình trên máy chủ (equideli.maps.routes-api-key). " +
                    "Vui lòng thiết lập biến môi trường GOOGLE_MAPS_ROUTES_API_KEY trên Google Cloud.");
        }

        // Tạo ComputeRoutes JSON Request
        ObjectNode requestBody = createComputeRoutesPayload(origin, destination, intermediates, req);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Goog-Api-Key", resolvedKey);
        // Field Mask tường minh theo quy chuẩn kiểm soát quota và chi phí
        headers.set("X-Goog-FieldMask", "routes.distanceMeters,routes.duration,routes.staticDuration,routes.polyline.encodedPolyline,routes.legs");

        HttpEntity<String> entity = new HttpEntity<>(requestBody.toString(), headers);

        try {
            ResponseEntity<String> response = restTemplate.exchange(routesApiUrl, HttpMethod.POST, entity, String.class);
            return parseGoogleRoutesResponse(planId, origin, destination, intermediates, response.getBody());
        } catch (HttpStatusCodeException e) {
            handleGoogleApiHttpError(e, origin, destination);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "Lỗi phản hồi từ Google Routes API: " + e.getStatusCode());
        } catch (ResourceAccessException e) {
            throw new ApiException(HttpStatus.GATEWAY_TIMEOUT, "Quá thời gian kết nối hoặc không thể truy cập Google Routes API: " + e.getMessage());
        } catch (Exception e) {
            if (e instanceof ApiException ae) throw ae;
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Lỗi xử lý kết quả tính tuyến từ Google Routes API: " + e.getMessage());
        }
    }

    /**
     * Xác nhận và lưu tuyến đường đã được Fleet duyệt vào TransportPlan.
     * Lưu trữ cấu trúc lộ trình vào route_details và đồng bộ danh sách RouteStop tương ứng.
     */
    @Transactional
    public TransportPlanDto.Response confirmRoute(UUID planId, RouteCalculationDto.ConfirmRequest req, UUID actorUserId) {
        TransportPlan plan = planRepository.findById(planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy kế hoạch vận chuyển"));

        if (!TransportPlanService.EDITABLE.contains(plan.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT,
                    "Chỉ có thể xác nhận tuyến khi kế hoạch đang ở trạng thái 'Đang lập kế hoạch' hoặc 'Sẵn sàng'.");
        }

        Location origin = locationRepository.findById(req.originLocationId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy điểm xuất phát"));
        Location destination = locationRepository.findById(req.destinationLocationId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy điểm đến"));

        // Cập nhật thông tin lộ trình có cấu trúc JSON vào trường route_details của TransportPlan
        try {
            ObjectNode detailsJson = objectMapper.createObjectNode();
            detailsJson.put("provider", "Google Routes API");
            detailsJson.put("mode", "ROAD");
            detailsJson.put("originId", origin.getLocationId().toString());
            detailsJson.put("originName", origin.getName());
            detailsJson.put("destinationId", destination.getLocationId().toString());
            detailsJson.put("destinationName", destination.getName());
            detailsJson.put("totalDistanceKm", req.totalDistanceKm() != null ? req.totalDistanceKm() : 0.0);
            detailsJson.put("estimatedDuration", req.estimatedDuration() != null ? req.estimatedDuration() : "");
            detailsJson.put("confirmedAt", LocalDateTime.now(ZoneOffset.UTC).toString());
            if (req.notes() != null && !req.notes().isBlank()) {
                detailsJson.put("notes", req.notes().trim());
            }

            ArrayNode waypointsArr = detailsJson.putArray("waypoints");
            if (req.intermediateLocationIds() != null) {
                req.intermediateLocationIds().forEach(id -> waypointsArr.add(id.toString()));
            }

            // Lưu encoded polyline để phục vụ hiển thị lại cho khách hàng và tài xế
            if (req.encodedPolyline() != null && !req.encodedPolyline().isBlank()) {
                detailsJson.put("encodedPolyline", req.encodedPolyline());
            }

            plan.setRouteDetails(detailsJson.toString());
        } catch (Exception ex) {
            plan.setRouteDetails(origin.getName() + " → " + destination.getName());
        }

        // Đồng bộ các điểm dừng (RouteStop) nếu Fleet gửi danh sách điểm dừng được xác nhận
        if (req.stops() != null && !req.stops().isEmpty()) {
            routeStopRepository.deleteByPlanId(planId);

            int seq = 1;
            for (RouteCalculationDto.ConfirmedStopItem stopItem : req.stops()) {
                RouteStop s = new RouteStop();
                s.setPlanId(planId);
                s.setSequenceNo(stopItem.sequenceNo() != null ? stopItem.sequenceNo() : seq++);
                s.setLocationId(stopItem.locationId());
                s.setStopName(stopItem.stopName() != null ? stopItem.stopName() : "Điểm dừng");
                s.setStopType(stopItem.stopType() != null ? stopItem.stopType() : "TRANSIT");
                s.setPlannedArrivalTime(stopItem.plannedArrivalTime());
                s.setPlannedDepartureTime(stopItem.plannedDepartureTime());
                s.setNotes(stopItem.notes());
                routeStopRepository.save(s);
            }
        }

        plan = planRepository.saveAndFlush(plan);
        return transportPlanService.findById(plan.getPlanId(), actorUserId, false, false);
    }

    /**
     * Phân tích phản hồi JSON từ Google Routes API và tính toán đề xuất điểm dừng.
     */
    private RouteCalculationDto.Response parseGoogleRoutesResponse(UUID planId,
                                                                   Location origin,
                                                                   Location destination,
                                                                   List<Location> intermediates,
                                                                   String jsonBody) {
        try {
            JsonNode root = objectMapper.readTree(jsonBody);
            JsonNode routes = root.path("routes");
            if (!routes.isArray() || routes.isEmpty()) {
                throw new ApiException(HttpStatus.NOT_FOUND,
                        "Google Routes API không tìm thấy tuyến đường bộ khả thi giữa các điểm đã chọn. " +
                        "Vui lòng kiểm tra lại điểm xuất phát, điểm đến và các điểm trung gian.");
            }

            JsonNode firstRoute = routes.get(0);
            long distanceMeters = firstRoute.path("distanceMeters").asLong(0);
            String durationStr = firstRoute.path("duration").asText("0s");
            long durationSeconds = parseDurationSeconds(durationStr);

            String encodedPolyline = firstRoute.path("polyline").path("encodedPolyline").asText("");
            double distanceKm = BigDecimal.valueOf(distanceMeters / 1000.0)
                    .setScale(1, RoundingMode.HALF_UP).doubleValue();

            String formattedDuration = formatDuration(durationSeconds);

            // Xây dựng tóm tắt các chặng (legs)
            List<RouteCalculationDto.RouteLegSummary> legSummaries = new ArrayList<>();
            JsonNode legsNode = firstRoute.path("legs");
            if (legsNode.isArray()) {
                List<Location> orderedPoints = new ArrayList<>();
                orderedPoints.add(origin);
                orderedPoints.addAll(intermediates);
                orderedPoints.add(destination);

                for (int i = 0; i < legsNode.size(); i++) {
                    JsonNode leg = legsNode.get(i);
                    long legDistMeters = leg.path("distanceMeters").asLong(0);
                    long legDurSeconds = parseDurationSeconds(leg.path("duration").asText("0s"));
                    double legDistKm = BigDecimal.valueOf(legDistMeters / 1000.0)
                            .setScale(1, RoundingMode.HALF_UP).doubleValue();

                    Location startLoc = i < orderedPoints.size() ? orderedPoints.get(i) : origin;
                    Location endLoc = (i + 1) < orderedPoints.size() ? orderedPoints.get(i + 1) : destination;

                    legSummaries.add(new RouteCalculationDto.RouteLegSummary(
                            i + 1,
                            toLocationInfo(startLoc),
                            toLocationInfo(endLoc),
                            legDistKm,
                            legDistMeters,
                            legDurSeconds,
                            formatDuration(legDurSeconds)
                    ));
                }
            }

            // Thuật toán đề xuất điểm dừng từ database dọc hành lang tuyến đường
            List<RouteCalculationDto.RecommendedStopDto> recommendedStops =
                    findRecommendedStops(origin, destination, intermediates);

            List<RouteCalculationDto.LocationInfo> intermediateInfos = intermediates.stream()
                    .map(this::toLocationInfo).toList();

            return new RouteCalculationDto.Response(
                    planId,
                    toLocationInfo(origin),
                    toLocationInfo(destination),
                    intermediateInfos,
                    distanceKm,
                    distanceMeters,
                    durationSeconds,
                    formattedDuration,
                    encodedPolyline,
                    legSummaries,
                    recommendedStops,
                    "DRIVE",
                    "Google Routes API",
                    LocalDateTime.now(ZoneOffset.UTC),
                    "PREVIEW"
            );
        } catch (ApiException ae) {
            throw ae;
        } catch (Exception e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Không thể đọc dữ liệu phản hồi từ Google Routes: " + e.getMessage());
        }
    }

    /**
     * Lấy danh sách điểm dừng đề xuất dọc hành lang tuyến đường của kế hoạch vận chuyển.
     */
    @Transactional(readOnly = true)
    public List<RouteCalculationDto.RecommendedStopDto> getSuggestedStopsForPlan(UUID planId, Double corridorKm) {
        TransportPlan plan = planRepository.findById(planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy kế hoạch vận chuyển"));

        List<RouteStop> stops = routeStopRepository.findByPlanIdOrderBySequenceNoAsc(planId);
        if (stops.size() < 2) {
            return Collections.emptyList();
        }

        RouteStop first = stops.get(0);
        RouteStop last = stops.get(stops.size() - 1);

        if (first.getLocationId() == null || last.getLocationId() == null) {
            return Collections.emptyList();
        }

        Location origin = locationRepository.findById(first.getLocationId()).orElse(null);
        Location destination = locationRepository.findById(last.getLocationId()).orElse(null);

        if (origin == null || destination == null) {
            return Collections.emptyList();
        }

        List<Location> intermediates = new ArrayList<>();
        for (int i = 1; i < stops.size() - 1; i++) {
            RouteStop s = stops.get(i);
            if (s.getLocationId() != null) {
                locationRepository.findById(s.getLocationId()).ifPresent(intermediates::add);
            }
        }

        double maxDist = (corridorKm != null && corridorKm > 0) ? corridorKm : MAX_RECOMMENDATION_DISTANCE_KM;
        return findRecommendedStops(origin, destination, intermediates, maxDist);
    }

    /**
     * Thuật toán đề xuất điểm dừng dọc hành lang tuyến từ danh mục locations trong database:
     * 1. Lọc các địa điểm có tọa độ WGS84 hợp lệ.
     * 2. LOẠI BỎ tuyệt đối các địa điểm có gắn cờ NOT_ALLOWED (cấm tiếp nhận ngựa).
     * 3. Loại bỏ các địa điểm đã nằm trong tuyến hiện tại (Origin, Destination, Intermediates).
     * 4. Tính khoảng cách vuông góc/tối thiểu từ địa điểm ứng viên đến các đoạn của lộ trình.
     * 5. Sắp xếp theo khoảng cách gần tuyến nhất và giới hạn tối đa 5 địa điểm tiềm năng.
     */
    private List<RouteCalculationDto.RecommendedStopDto> findRecommendedStops(Location origin,
                                                                             Location destination,
                                                                             List<Location> intermediates) {
        return findRecommendedStops(origin, destination, intermediates, MAX_RECOMMENDATION_DISTANCE_KM);
    }

    private List<RouteCalculationDto.RecommendedStopDto> findRecommendedStops(Location origin,
                                                                             Location destination,
                                                                             List<Location> intermediates,
                                                                             double maxDistanceKm) {
        List<Location> allLocations = locationRepository.findAllByOrderByNameAsc();
        Set<UUID> excludedIds = new HashSet<>();
        excludedIds.add(origin.getLocationId());
        excludedIds.add(destination.getLocationId());
        intermediates.forEach(l -> excludedIds.add(l.getLocationId()));

        List<Location> routePoints = new ArrayList<>();
        routePoints.add(origin);
        routePoints.addAll(intermediates);
        routePoints.add(destination);

        List<RouteCalculationDto.RecommendedStopDto> candidates = new ArrayList<>();

        for (Location candidate : allLocations) {
            if (candidate.getLocationId() == null || excludedIds.contains(candidate.getLocationId())) {
                continue;
            }
            if (candidate.getIsCoreCatalog() != null && !candidate.getIsCoreCatalog()) {
                continue;
            }
            if (candidate.getLatitude() == null || candidate.getLongitude() == null) {
                continue;
            }

            // Quy tắc an toàn bắt buộc: Tuyệt đối KHÔNG đề xuất địa điểm cấm dỡ ngựa sống
            String capability = candidate.getHorseHandlingCapability();
            if (capability != null && capability.trim().equalsIgnoreCase("NOT_ALLOWED")) {
                continue;
            }

            double candLat = candidate.getLatitude().doubleValue();
            double candLng = candidate.getLongitude().doubleValue();

            // Tính khoảng cách nhỏ nhất từ candidate đến bất kỳ điểm mốc nào trên tuyến
            double minDistanceKm = Double.MAX_VALUE;
            for (Location pt : routePoints) {
                double dist = calculateHaversineDistance(candLat, candLng,
                        pt.getLatitude().doubleValue(), pt.getLongitude().doubleValue());
                if (dist < minDistanceKm) {
                    minDistanceKm = dist;
                }
            }

            // Chỉ đề xuất địa điểm nằm trong bán kính hành lang hợp lý (<= maxDistanceKm)
            if (minDistanceKm <= maxDistanceKm) {
                double roundedDist = BigDecimal.valueOf(minDistanceKm).setScale(1, RoundingMode.HALF_UP).doubleValue();
                String reason = buildRecommendationReason(candidate, roundedDist);

                candidates.add(new RouteCalculationDto.RecommendedStopDto(
                        candidate.getLocationId(),
                        candidate.getName(),
                        candidate.getLocationCode(),
                        candidate.getCountryCode(),
                        candidate.getCountry(),
                        candidate.getCity(),
                        candLat,
                        candLng,
                        candidate.getType(),
                        candidate.getRouteRole(),
                        candidate.getHorseHandlingCapability(),
                        roundedDist,
                        reason
                ));
            }
        }

        candidates.sort(Comparator.comparingDouble(RouteCalculationDto.RecommendedStopDto::distanceToRouteKm));
        return candidates.stream().limit(5).toList();
    }

    private String buildRecommendationReason(Location loc, double distanceKm) {
        String type = loc.getType() != null ? loc.getType().toUpperCase(Locale.ROOT) : "";
        String role = loc.getRouteRole() != null ? loc.getRouteRole().toUpperCase(Locale.ROOT) : "";

        if (type.contains("QUARANTINE") || role.contains("QUARANTINE")) {
            return "Trạm kiểm dịch thú y đạt chuẩn cách lộ trình " + distanceKm + " km (Hỗ trợ cấp cứu / kiểm dịch)";
        }
        if (type.contains("CARE") || type.contains("VET")) {
            return "Cơ sở chăm sóc y tế thú y cách lộ trình " + distanceKm + " km (Dự phòng cấp cứu ngựa)";
        }
        if (type.contains("REST") || role.contains("REST")) {
            return "Trạm dừng nghỉ chuyên dụng cách lộ trình " + distanceKm + " km (Thích hợp nghỉ ngơi sau 4-6 giờ)";
        }
        if (type.contains("BORDER") || type.contains("CUSTOMS") || role.contains("CUSTOMS")) {
            return "Cửa khẩu / Điểm hải quan thông quan cách lộ trình " + distanceKm + " km";
        }
        if (type.contains("RACECOURSE")) {
            return "Trường đua huấn luyện đạt chuẩn cách lộ trình " + distanceKm + " km";
        }
        return "Địa điểm vận chuyển đối tác cách lộ trình " + distanceKm + " km";
    }

    /** Tính khoảng cách Haversine giữa 2 tọa độ WGS84 */
    private double calculateHaversineDistance(double lat1, double lon1, double lat2, double lon2) {
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        double c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return EARTH_RADIUS_KM * c;
    }

    /** Xử lý lỗi HTTP từ Google Routes API một cách an toàn và trả thông báo nghiệp vụ thân thiện */
    private void handleGoogleApiHttpError(HttpStatusCodeException e, Location origin, Location destination) {
        String errorBody = e.getResponseBodyAsString();
        HttpStatus status = HttpStatus.resolve(e.getStatusCode().value());

        if (status == HttpStatus.BAD_REQUEST) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Google Routes API từ chối tham số tính tuyến (400 Bad Request). Vui lòng kiểm tra lại tọa độ địa điểm.");
        }
        if (status == HttpStatus.FORBIDDEN || status == HttpStatus.UNAUTHORIZED) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Khóa Google Routes API Key không hợp lệ, bị giới hạn sai hoặc chưa bật dịch vụ Routes API / Billing trên Google Cloud Console.");
        }
        if (status == HttpStatus.NOT_FOUND || errorBody.contains("ZERO_RESULTS") || errorBody.contains("NOT_FOUND")) {
            throw new ApiException(HttpStatus.NOT_FOUND,
                    "Không tìm thấy tuyến đường bộ khả thi giữa " + origin.getName() + " và " + destination.getName() +
                    ". Vui lòng kiểm tra xem hai địa điểm có kết nối mạng lưới giao thông đường bộ không.");
        }
    }

    /** Kiểm tra các tuyến ngăn cách bởi biển (Ví dụ Việt Nam sang Nhật Bản, Singapore sang Hồng Kông) */
    private void checkCrossOceanImpossibility(Location origin, Location destination) {
        String c1 = origin.getCountryCode() != null ? origin.getCountryCode().trim().toUpperCase(Locale.ROOT) : "";
        String c2 = destination.getCountryCode() != null ? destination.getCountryCode().trim().toUpperCase(Locale.ROOT) : "";

        boolean isVn1 = c1.equals("VNM") || c1.equals("VN");
        boolean isVn2 = c2.equals("VNM") || c2.equals("VN");
        boolean isJp1 = c1.equals("JPN") || c1.equals("JP");
        boolean isJp2 = c2.equals("JPN") || c2.equals("JP");
        boolean isHk1 = c1.equals("HKG") || c1.equals("HK");
        boolean isHk2 = c2.equals("HKG") || c2.equals("HK");
        boolean isSg1 = c1.equals("SGP") || c1.equals("SG");
        boolean isSg2 = c2.equals("SGP") || c2.equals("SG");

        // Nhật Bản là đảo quốc, hoàn toàn không có đường bộ sang Đông Nam Á hay Hồng Kông
        if ((isJp1 && (isVn2 || isHk2 || isSg2)) || (isJp2 && (isVn1 || isHk1 || isSg1))) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Không có tuyến đường bộ (DRIVE) kết nối giữa " + origin.getName() + " (" + origin.getCountryCode() + ") và "
                    + destination.getName() + " (" + destination.getCountryCode() + ") do cách trở bởi đại dương. "
                    + "Hành trình này bắt buộc phải sử dụng chuyên cơ hàng không (AIR) hoặc tàu biển (SEA) trong Phân hệ Đa phương thức (Phase 3).");
        }
    }

    private ObjectNode createComputeRoutesPayload(Location origin,
                                                 Location destination,
                                                 List<Location> intermediates,
                                                 RouteCalculationDto.Request req) {
        ObjectNode root = objectMapper.createObjectNode();

        // Origin
        ObjectNode originNode = root.putObject("origin");
        ObjectNode originLoc = originNode.putObject("location");
        ObjectNode originLatLng = originLoc.putObject("latLng");
        originLatLng.put("latitude", origin.getLatitude().doubleValue());
        originLatLng.put("longitude", origin.getLongitude().doubleValue());

        // Destination
        ObjectNode destNode = root.putObject("destination");
        ObjectNode destLoc = destNode.putObject("location");
        ObjectNode destLatLng = destLoc.putObject("latLng");
        destLatLng.put("latitude", destination.getLatitude().doubleValue());
        destLatLng.put("longitude", destination.getLongitude().doubleValue());

        // Intermediates
        if (!intermediates.isEmpty()) {
            ArrayNode interArr = root.putArray("intermediates");
            for (Location inter : intermediates) {
                ObjectNode interItem = interArr.addObject();
                ObjectNode interLoc = interItem.putObject("location");
                ObjectNode interLatLng = interLoc.putObject("latLng");
                interLatLng.put("latitude", inter.getLatitude().doubleValue());
                interLatLng.put("longitude", inter.getLongitude().doubleValue());
            }
        }

        root.put("travelMode", "DRIVE");
        root.put("routingPreference", "TRAFFIC_UNAWARE");
        root.put("computeAlternativeRoutes", false);

        // Route Modifiers
        ObjectNode modifiers = root.putObject("routeModifiers");
        modifiers.put("avoidTolls", Boolean.TRUE.equals(req.avoidTolls()));
        modifiers.put("avoidHighways", Boolean.TRUE.equals(req.avoidHighways()));
        modifiers.put("avoidFerries", Boolean.TRUE.equals(req.avoidFerries()));

        root.put("languageCode", "vi-VN");
        root.put("units", "METRIC");

        return root;
    }

    private void validateCoordinates(Location loc, String label) {
        if (loc.getLatitude() == null || loc.getLongitude() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, label + " chưa được cập nhật tọa độ địa lý trong hệ thống");
        }
        double lat = loc.getLatitude().doubleValue();
        double lng = loc.getLongitude().doubleValue();
        if (lat < -90.0 || lat > 90.0 || lng < -180.0 || lng > 180.0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, label + " có tọa độ không hợp lệ (" + lat + ", " + lng + ")");
        }
    }

    private String resolveApiKey() {
        if (apiKey != null && !apiKey.isBlank() && !apiKey.equals("YOUR_GOOGLE_MAPS_API_KEY_HERE")) {
            return apiKey.trim();
        }
        return null;
    }

    private long parseDurationSeconds(String durationStr) {
        if (durationStr == null || durationStr.isBlank()) return 0;
        try {
            String cleaned = durationStr.replace("s", "").trim();
            return (long) Double.parseDouble(cleaned);
        } catch (Exception e) {
            return 0;
        }
    }

    private String formatDuration(long totalSeconds) {
        if (totalSeconds <= 0) return "0 phút";
        long hours = totalSeconds / 3600;
        long minutes = (totalSeconds % 3600) / 60;
        if (hours > 0 && minutes > 0) {
            return hours + " giờ " + minutes + " phút";
        } else if (hours > 0) {
            return hours + " giờ";
        } else {
            return Math.max(1, minutes) + " phút";
        }
    }

    private RouteCalculationDto.LocationInfo toLocationInfo(Location loc) {
        return new RouteCalculationDto.LocationInfo(
                loc.getLocationId(),
                loc.getName(),
                loc.getLocationCode(),
                loc.getCountryCode(),
                loc.getCountry(),
                loc.getCity(),
                loc.getAddress(),
                loc.getLatitude() != null ? loc.getLatitude().doubleValue() : null,
                loc.getLongitude() != null ? loc.getLongitude().doubleValue() : null,
                loc.getType(),
                loc.getRouteRole(),
                loc.getHorseHandlingCapability()
        );
    }
}
