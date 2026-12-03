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
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class RouteLegService {

    private static final Set<String> ALLOWED_MODES = Set.of("ROAD", "AIR", "SEA", "TRANSFER");
    private static final Set<String> VALID_STATUSES = Set.of(
            "DRAFT", "PLANNED", "IN_PROGRESS", "ARRIVED", "TRANSFER_PENDING", "TRANSFERRED", "COMPLETED", "DELAYED", "CANCELLED"
    );

    private final RouteLegRepository routeLegRepository;
    private final TransportPlanRepository planRepository;
    private final LocationRepository locationRepository;
    private final RouteStopRepository routeStopRepository;
    private final RequestAccessService access;
    private final CrewAssignmentAccessService crewAccess;
    private final GoogleRoutesService googleRoutesService;
    private final TrackingEventPublisher eventPublisher;

    @org.springframework.beans.factory.annotation.Autowired
    public RouteLegService(RouteLegRepository routeLegRepository,
                           TransportPlanRepository planRepository,
                           LocationRepository locationRepository,
                           RouteStopRepository routeStopRepository,
                           RequestAccessService access,
                           CrewAssignmentAccessService crewAccess,
                           GoogleRoutesService googleRoutesService,
                           TrackingEventPublisher eventPublisher) {
        this.routeLegRepository = routeLegRepository;
        this.planRepository = planRepository;
        this.locationRepository = locationRepository;
        this.routeStopRepository = routeStopRepository;
        this.access = access;
        this.crewAccess = crewAccess;
        this.googleRoutesService = googleRoutesService;
        this.eventPublisher = eventPublisher;
    }

    public RouteLegService(RouteLegRepository routeLegRepository,
                           TransportPlanRepository planRepository,
                           LocationRepository locationRepository,
                           RouteStopRepository routeStopRepository,
                           RequestAccessService access,
                           CrewAssignmentAccessService crewAccess,
                           GoogleRoutesService googleRoutesService) {
        this(routeLegRepository, planRepository, locationRepository, routeStopRepository, access, crewAccess, googleRoutesService, null);
    }

    /**
     * Lấy danh sách chặng vận chuyển đa phương thức của kế hoạch (hỗ trợ phân quyền Customer, Driver/Escort, Coordinator, Manager)
     */
    @Transactional(readOnly = true)
    public List<RouteLegDto.Response> getLegsForPlan(UUID planId, UUID currentUserId, boolean customer, boolean driverEscort) {
        TransportPlan plan = planOrThrow(planId);
        if (customer) access.assertCustomerOwns(plan.getRequestId(), currentUserId);
        if (driverEscort) crewAccess.assertAssigned(planId, currentUserId);

        List<RouteLeg> legs = routeLegRepository.findByPlanIdOrderBySequenceNoAsc(planId);
        return toResponses(legs);
    }

    /**
     * Lấy chi tiết một chặng
     */
    @Transactional(readOnly = true)
    public RouteLegDto.Response getLegById(UUID planId, UUID legId, UUID currentUserId, boolean customer, boolean driverEscort) {
        TransportPlan plan = planOrThrow(planId);
        if (customer) access.assertCustomerOwns(plan.getRequestId(), currentUserId);
        if (driverEscort) crewAccess.assertAssigned(planId, currentUserId);

        RouteLeg leg = routeLegRepository.findByLegIdAndPlanId(legId, planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy chặng vận chuyển"));
        return toResponse(leg);
    }

    /**
     * Tạo chặng mới trong kế hoạch vận chuyển (Fleet Coordinator)
     */
    @Transactional
    public RouteLegDto.Response createLeg(UUID planId, RouteLegDto.Request req, UUID currentUserId) {
        TransportPlan plan = planOrThrow(planId);
        assertEditable(plan);

        String mode = validateAndNormalizeMode(req.transportMode());
        validateLocationsByMode(mode, req.originLocationId(), req.destinationLocationId());

        int seq = req.sequenceNo() != null ? req.sequenceNo() : routeLegRepository.maxSequenceNo(planId) + 1;
        if (routeLegRepository.existsByPlanIdAndSequenceNo(planId, seq)) {
            throw new ApiException(HttpStatus.CONFLICT, "Thứ tự chặng " + seq + " đã tồn tại trong kế hoạch này");
        }

        RouteLeg leg = new RouteLeg();
        leg.setPlanId(planId);
        leg.setSequenceNo(seq);
        leg.setTransportMode(mode);
        leg.setStatus(req.status() != null && VALID_STATUSES.contains(req.status().toUpperCase()) ? req.status().toUpperCase() : "PLANNED");

        applyRequestFields(leg, req);
        leg = routeLegRepository.save(leg);

        return toResponse(leg);
    }

    /**
     * Cập nhật thông tin chặng vận chuyển
     */
    @Transactional
    public RouteLegDto.Response updateLeg(UUID planId, UUID legId, RouteLegDto.Request req, UUID currentUserId) {
        TransportPlan plan = planOrThrow(planId);
        assertEditable(plan);

        RouteLeg leg = routeLegRepository.findByLegIdAndPlanId(legId, planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy chặng vận chuyển"));

        if ("COMPLETED".equalsIgnoreCase(leg.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "Chặng vận chuyển đã hoàn thành, không thể sửa đổi thông tin hành trình");
        }

        String mode = validateAndNormalizeMode(req.transportMode());
        validateLocationsByMode(mode, req.originLocationId(), req.destinationLocationId());

        if (req.sequenceNo() != null && !req.sequenceNo().equals(leg.getSequenceNo())) {
            if (routeLegRepository.existsByPlanIdAndSequenceNoAndLegIdNot(planId, req.sequenceNo(), legId)) {
                throw new ApiException(HttpStatus.CONFLICT, "Thứ tự chặng " + req.sequenceNo() + " đã tồn tại trong kế hoạch");
            }
            leg.setSequenceNo(req.sequenceNo());
        }

        leg.setTransportMode(mode);
        if (req.status() != null && VALID_STATUSES.contains(req.status().toUpperCase())) {
            leg.setStatus(req.status().toUpperCase());
        }

        applyRequestFields(leg, req);
        leg = routeLegRepository.save(leg);

        return toResponse(leg);
    }

    /**
     * Xóa chặng vận chuyển: Tách gán điểm dừng khỏi chặng (set stop.legId = null) để bảo toàn lịch sử điểm dừng cũ!
     */
    @Transactional
    public void deleteLeg(UUID planId, UUID legId, UUID currentUserId) {
        TransportPlan plan = planOrThrow(planId);
        assertEditable(plan);

        RouteLeg leg = routeLegRepository.findByLegIdAndPlanId(legId, planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy chặng vận chuyển"));

        if ("COMPLETED".equalsIgnoreCase(leg.getStatus()) || "IN_PROGRESS".equalsIgnoreCase(leg.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "Không thể xóa chặng đang thực hiện hoặc đã hoàn thành");
        }

        // Tách các RouteStop khỏi leg này để bảo toàn dữ liệu điểm dừng hiện có
        List<RouteStop> stops = routeStopRepository.findByPlanIdOrderBySequenceNoAsc(planId);
        for (RouteStop s : stops) {
            if (legId.equals(s.getLegId())) {
                s.setLegId(null);
                routeStopRepository.save(s);
            }
        }

        routeLegRepository.delete(leg);

        // Đánh lại số thứ tự contiguous 1..N
        List<RouteLeg> remaining = routeLegRepository.findByPlanIdOrderBySequenceNoAsc(planId);
        for (int i = 0; i < remaining.size(); i++) {
            RouteLeg r = remaining.get(i);
            if (r.getSequenceNo() != (i + 1)) {
                r.setSequenceNo(i + 1);
                routeLegRepository.save(r);
            }
        }
    }

    /**
     * Sắp xếp lại thứ tự danh sách các chặng
     */
    @Transactional
    public List<RouteLegDto.Response> reorderLegs(UUID planId, RouteLegDto.ReorderRequest req, UUID currentUserId) {
        TransportPlan plan = planOrThrow(planId);
        assertEditable(plan);

        if (req == null || req.items() == null || req.items().isEmpty()) {
            return getLegsForPlan(planId, currentUserId, false, false);
        }

        Map<UUID, Integer> orderMap = req.items().stream()
                .filter(item -> item.legId() != null && item.sequenceNo() != null)
                .collect(Collectors.toMap(RouteLegDto.ReorderItem::legId, RouteLegDto.ReorderItem::sequenceNo, (a, b) -> a));

        List<RouteLeg> legs = routeLegRepository.findByPlanIdOrderBySequenceNoAsc(planId);
        for (RouteLeg leg : legs) {
            if (orderMap.containsKey(leg.getLegId())) {
                leg.setSequenceNo(orderMap.get(leg.getLegId()));
                routeLegRepository.save(leg);
            }
        }

        // Đảm bảo thứ tự tăng dần chuẩn
        legs = routeLegRepository.findByPlanIdOrderBySequenceNoAsc(planId);
        for (int i = 0; i < legs.size(); i++) {
            legs.get(i).setSequenceNo(i + 1);
            routeLegRepository.save(legs.get(i));
        }

        return toResponses(legs);
    }

    /**
     * Cập nhật trạng thái chặng (cho phép Driver/Escort và Fleet cập nhật tiến độ thực tế)
     */
    @Transactional
    public RouteLegDto.Response updateLegStatus(UUID planId, UUID legId, RouteLegDto.StatusRequest req, UUID currentUserId, boolean driverEscort) {
        TransportPlan plan = planOrThrow(planId);
        if (driverEscort) crewAccess.assertAssigned(planId, currentUserId);

        RouteLeg leg = routeLegRepository.findByLegIdAndPlanId(legId, planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy chặng vận chuyển"));

        String newStatus = req.status().toUpperCase();
        if (!VALID_STATUSES.contains(newStatus)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Trạng thái chặng không hợp lệ: " + req.status());
        }

        String prevStatus = leg.getStatus();
        leg.setStatus(newStatus);
        if (req.actualDeparture() != null) leg.setActualDeparture(req.actualDeparture());
        if (req.actualArrival() != null) leg.setActualArrival(req.actualArrival());
        if (req.handoverStatus() != null) leg.setHandoverStatus(req.handoverStatus());
        if (req.notes() != null) leg.setNotes(req.notes());

        leg = routeLegRepository.save(leg);

        if (!newStatus.equals(prevStatus)) {
            notifyLegStatusChanged(plan, leg, newStatus);
        }

        if (eventPublisher != null) {
            eventPublisher.publishStatusEvent(planId, legId, newStatus, prevStatus,
                    "Chặng #" + leg.getSequenceNo() + " chuyển sang trạng thái: " + newStatus);
        }

        return toResponse(leg);
    }

    /**
     * Tính toán tuyến đường bộ (ROAD) cho một chặng thông qua Google Routes API (Phase 2 tái sử dụng)
     */
    @Transactional
    public RouteCalculationDto.Response calculateRoadLegRoute(UUID planId, UUID legId, RouteCalculationDto.Request req) {
        TransportPlan plan = planOrThrow(planId);
        assertEditable(plan);

        RouteLeg leg = routeLegRepository.findByLegIdAndPlanId(legId, planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy chặng vận chuyển"));

        if (!"ROAD".equalsIgnoreCase(leg.getTransportMode())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Chỉ có chặng đường bộ (ROAD) mới được tính toán tuyến qua Google Routes API.");
        }

        RouteCalculationDto.Request effectiveReq = req;
        if (effectiveReq == null || effectiveReq.originLocationId() == null || effectiveReq.destinationLocationId() == null) {
            effectiveReq = new RouteCalculationDto.Request(
                    leg.getOriginLocationId(),
                    leg.getDestinationLocationId(),
                    effectiveReq != null ? effectiveReq.intermediateLocationIds() : null,
                    effectiveReq != null ? effectiveReq.avoidTolls() : null,
                    effectiveReq != null ? effectiveReq.avoidHighways() : null,
                    effectiveReq != null ? effectiveReq.avoidFerries() : null
            );
        }

        // Tái sử dụng GoogleRoutesService đã được kiểm thử ở Phase 2
        RouteCalculationDto.Response routeResult = googleRoutesService.calculateRoute(planId, effectiveReq);

        // Cập nhật thông số tính toán trực tiếp vào RouteLeg
        leg.setDistanceKm(BigDecimal.valueOf(routeResult.totalDistanceKm()));
        leg.setDurationText(routeResult.formattedDuration());
        leg.setEncodedPolyline(routeResult.encodedPolyline());
        routeLegRepository.save(leg);

        return routeResult;
    }

    /**
     * Kiểm tra tính liên tục của toàn bộ hành trình đa phương thức (Journey Continuity Validator)
     */
    @Transactional(readOnly = true)
    public RouteLegDto.JourneyContinuityReport checkJourneyContinuity(UUID planId) {
        List<RouteLeg> legs = routeLegRepository.findByPlanIdOrderBySequenceNoAsc(planId);
        List<RouteLegDto.ContinuityWarning> warnings = new ArrayList<>();

        if (legs.isEmpty()) {
            return new RouteLegDto.JourneyContinuityReport(true, 0, warnings);
        }

        for (int i = 0; i < legs.size() - 1; i++) {
            RouteLeg cur = legs.get(i);
            RouteLeg next = legs.get(i + 1);

            // 1. Kiểm tra tính liên tục địa điểm
            if (!cur.getTransportMode().equals("TRANSFER") && !next.getTransportMode().equals("TRANSFER")) {
                if (cur.getDestinationLocationId() != null && next.getOriginLocationId() != null
                        && !cur.getDestinationLocationId().equals(next.getOriginLocationId())) {
                    Location destLoc = locationRepository.findById(cur.getDestinationLocationId()).orElse(null);
                    Location origLoc = locationRepository.findById(next.getOriginLocationId()).orElse(null);
                    String destName = destLoc != null ? destLoc.getName() : "Địa điểm #" + cur.getDestinationLocationId();
                    String origName = origLoc != null ? origLoc.getName() : "Địa điểm #" + next.getOriginLocationId();

                    warnings.add(new RouteLegDto.ContinuityWarning(
                            cur.getSequenceNo(),
                            next.getSequenceNo(),
                            "DISCONNECTED_LOCATIONS",
                            "Điểm đến của chặng " + cur.getSequenceNo() + " (" + destName +
                            ") không khớp với điểm xuất phát của chặng " + next.getSequenceNo() + " (" + origName + ")."
                    ));
                }

                // Cảnh báo nếu chuyển đổi phương thức mà không có bước bàn giao (TRANSFER)
                if (!cur.getTransportMode().equals(next.getTransportMode())) {
                    warnings.add(new RouteLegDto.ContinuityWarning(
                            cur.getSequenceNo(),
                            next.getSequenceNo(),
                            "MISSING_TRANSFER_STEP",
                            "Chuyển đổi phương thức giữa chặng " + cur.getSequenceNo() + " (" + cur.getTransportMode() +
                            ") và chặng " + next.getSequenceNo() + " (" + next.getTransportMode() +
                            ") nên có một chặng bàn giao (TRANSFER) tại cơ sở tiếp nhận/sân bay/cảng."
                    ));
                }
            } else if (cur.getTransportMode().equals("TRANSFER")) {
                if (cur.getOriginLocationId() != null && next.getOriginLocationId() != null
                        && !cur.getOriginLocationId().equals(next.getOriginLocationId())) {
                    warnings.add(new RouteLegDto.ContinuityWarning(
                            cur.getSequenceNo(),
                            next.getSequenceNo(),
                            "DISCONNECTED_LOCATIONS",
                            "Địa điểm bàn giao ở chặng " + cur.getSequenceNo() +
                            " không khớp với điểm khởi hành của chặng tiếp theo (" + next.getSequenceNo() + ")."
                    ));
                }
            } else if (next.getTransportMode().equals("TRANSFER")) {
                if (cur.getDestinationLocationId() != null && next.getOriginLocationId() != null
                        && !cur.getDestinationLocationId().equals(next.getOriginLocationId())) {
                    warnings.add(new RouteLegDto.ContinuityWarning(
                            cur.getSequenceNo(),
                            next.getSequenceNo(),
                            "DISCONNECTED_LOCATIONS",
                            "Điểm đến của chặng " + cur.getSequenceNo() +
                            " không khớp với địa điểm bàn giao ở chặng " + next.getSequenceNo() + "."
                    ));
                }
            }

            // 2. Kiểm tra tính hợp lý của thời gian (thời gian khởi hành chặng sau phải sau hoặc bằng giờ đến chặng trước)
            if (cur.getPlannedArrival() != null && next.getPlannedDeparture() != null) {
                if (next.getPlannedDeparture().isBefore(cur.getPlannedArrival())) {
                    warnings.add(new RouteLegDto.ContinuityWarning(
                            cur.getSequenceNo(),
                            next.getSequenceNo(),
                            "INVALID_SCHEDULE_ORDER",
                            "Thời gian khởi hành dự kiến của chặng " + next.getSequenceNo() +
                            " (" + next.getPlannedDeparture() + ") diễn ra trước thời gian đến của chặng " +
                            cur.getSequenceNo() + " (" + cur.getPlannedArrival() + ")."
                    ));
                }
            }
        }

        // 3. Kiểm tra khả năng tiếp nhận ngựa (horseHandlingCapability) của các địa điểm
        for (RouteLeg leg : legs) {
            checkCapabilityWarning(leg.getOriginLocationId(), leg.getSequenceNo(), "Điểm xuất phát", warnings);
            checkCapabilityWarning(leg.getDestinationLocationId(), leg.getSequenceNo(), "Điểm đến", warnings);
        }

        boolean continuous = warnings.stream().noneMatch(w ->
                w.warningType().equals("DISCONNECTED_LOCATIONS") || w.warningType().equals("INVALID_SCHEDULE_ORDER"));

        return new RouteLegDto.JourneyContinuityReport(continuous, legs.size(), warnings);
    }

    // ========================================================================
    // CÁC HÀM TIỆN ÍCH HỖ TRỢ VÀ VALIDATION
    // ========================================================================

    private TransportPlan planOrThrow(UUID planId) {
        return planRepository.findById(planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy kế hoạch vận chuyển"));
    }

    private void assertEditable(TransportPlan plan) {
        if (!TransportPlanService.EDITABLE.contains(plan.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT,
                    "Chỉ có thể điều chỉnh chặng khi kế hoạch ở trạng thái 'Đang lập kế hoạch' hoặc 'Sẵn sàng'.");
        }
    }

    private String validateAndNormalizeMode(String rawMode) {
        if (rawMode == null || rawMode.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Phương thức vận chuyển không được để trống");
        }
        String mode = rawMode.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_MODES.contains(mode)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Phương thức vận chuyển không hợp lệ (Phải là ROAD, AIR, SEA hoặc TRANSFER)");
        }
        return mode;
    }

    private void validateLocationsByMode(String mode, UUID originId, UUID destId) {
        if ("ROAD".equals(mode) || "AIR".equals(mode) || "SEA".equals(mode)) {
            if (originId == null || destId == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Chặng " + mode + " bắt buộc phải có cả điểm xuất phát và điểm đến.");
            }
            if (originId.equals(destId)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Điểm xuất phát và điểm đến không được trùng nhau.");
            }
            validateLocationCapability(originId, "Điểm xuất phát");
            validateLocationCapability(destId, "Điểm đến");
        } else if ("TRANSFER".equals(mode)) {
            // TRANSFER diễn ra tại một địa điểm bàn giao
            if (originId == null && destId == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Chặng bàn giao (TRANSFER) cần xác định địa điểm thực hiện.");
            }
            UUID locId = originId != null ? originId : destId;
            validateLocationCapability(locId, "Địa điểm bàn giao");
        }
    }

    private void validateLocationCapability(UUID locationId, String label) {
        Location loc = locationRepository.findById(locationId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, label + " không tồn tại trong danh mục"));

        String capability = loc.getHorseHandlingCapability();
        if (capability != null && capability.trim().equalsIgnoreCase("NOT_ALLOWED")) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    label + " (" + loc.getName() + ") có gắn cờ NOT_ALLOWED (Cấm bốc dỡ ngựa sống). Không thể sử dụng cho hành trình này.");
        }
    }

    private void checkCapabilityWarning(UUID locationId, int seqNo, String label, List<RouteLegDto.ContinuityWarning> warnings) {
        if (locationId == null) return;
        locationRepository.findById(locationId).ifPresent(loc -> {
            String cap = loc.getHorseHandlingCapability();
            if (cap != null && cap.trim().equalsIgnoreCase("UNVERIFIED")) {
                warnings.add(new RouteLegDto.ContinuityWarning(
                        seqNo,
                        seqNo,
                        "UNVERIFIED_LOCATION_CAPABILITY",
                        label + " của chặng " + seqNo + " (" + loc.getName() + ") chưa được kiểm chứng thực địa về điều kiện tiếp nhận ngựa đua."
                ));
            }
        });
    }

    private void applyRequestFields(RouteLeg leg, RouteLegDto.Request req) {
        leg.setOriginLocationId(req.originLocationId());
        leg.setDestinationLocationId(req.destinationLocationId());
        leg.setCarrierName(req.carrierName());
        leg.setVehicleId(req.vehicleId());
        leg.setFlightNumber(req.flightNumber());
        leg.setAirlineName(req.airlineName());
        leg.setAirWaybillNumber(req.airWaybillNumber());
        leg.setVesselName(req.vesselName());
        leg.setVoyageNumber(req.voyageNumber());
        leg.setBillOfLading(req.billOfLading());
        leg.setPlannedDeparture(req.plannedDeparture());
        leg.setPlannedArrival(req.plannedArrival());
        leg.setActualDeparture(req.actualDeparture());
        leg.setActualArrival(req.actualArrival());
        if (req.distanceKm() != null) leg.setDistanceKm(BigDecimal.valueOf(req.distanceKm()));
        leg.setDurationText(req.durationText());
        leg.setEncodedPolyline(req.encodedPolyline());
        leg.setHandoverPersonOut(req.handoverPersonOut());
        leg.setHandoverPersonIn(req.handoverPersonIn());
        leg.setPreviousMode(req.previousMode());
        leg.setNextMode(req.nextMode());
        leg.setHandoverStatus(req.handoverStatus());
        leg.setNotes(req.notes());
    }

    private List<RouteLegDto.Response> toResponses(List<RouteLeg> legs) {
        if (legs.isEmpty()) return Collections.emptyList();

        Set<UUID> locIds = new HashSet<>();
        legs.forEach(l -> {
            if (l.getOriginLocationId() != null) locIds.add(l.getOriginLocationId());
            if (l.getDestinationLocationId() != null) locIds.add(l.getDestinationLocationId());
        });

        Map<UUID, Location> locMap = locationRepository.findAllById(locIds).stream()
                .collect(Collectors.toMap(Location::getLocationId, l -> l, (a, b) -> a));

        return legs.stream().map(l -> toResponse(l, locMap)).toList();
    }

    private RouteLegDto.Response toResponse(RouteLeg leg) {
        Set<UUID> locIds = new HashSet<>();
        if (leg.getOriginLocationId() != null) locIds.add(leg.getOriginLocationId());
        if (leg.getDestinationLocationId() != null) locIds.add(leg.getDestinationLocationId());

        Map<UUID, Location> locMap = locationRepository.findAllById(locIds).stream()
                .collect(Collectors.toMap(Location::getLocationId, l -> l, (a, b) -> a));

        return toResponse(leg, locMap);
    }

    private void notifyLegStatusChanged(TransportPlan plan, RouteLeg leg, String status) {
        String msg = "Chặng #" + leg.getSequenceNo() + " (" + leg.getTransportMode() + ") đã chuyển sang trạng thái: " + status;
        try {
            UUID customerId = access.getOrThrow(plan.getRequestId()).getCustomerId();
            access.notify(customerId, "PLAN_UPDATE", "Cập nhật tiến độ chặng vận chuyển", msg, "transport_plans", plan.getPlanId());
            if (plan.getCoordinatorId() != null) {
                access.notify(plan.getCoordinatorId(), "PLAN_UPDATE", "Cập nhật tiến độ chặng vận chuyển", msg, "transport_plans", plan.getPlanId());
            }
        } catch (Exception ignored) {}
    }

    private RouteLegDto.Response toResponse(RouteLeg l, Map<UUID, Location> locMap) {
        Location orig = l.getOriginLocationId() != null ? locMap.get(l.getOriginLocationId()) : null;
        Location dest = l.getDestinationLocationId() != null ? locMap.get(l.getDestinationLocationId()) : null;

        return new RouteLegDto.Response(
                l.getLegId(),
                l.getPlanId(),
                l.getSequenceNo(),
                l.getTransportMode(),
                l.getOriginLocationId(),
                orig != null ? orig.getName() : null,
                orig != null ? orig.getLocationCode() : null,
                orig != null ? orig.getCountryCode() : null,
                orig != null && orig.getLatitude() != null ? orig.getLatitude().doubleValue() : null,
                orig != null && orig.getLongitude() != null ? orig.getLongitude().doubleValue() : null,
                l.getDestinationLocationId(),
                dest != null ? dest.getName() : null,
                dest != null ? dest.getLocationCode() : null,
                dest != null ? dest.getCountryCode() : null,
                dest != null && dest.getLatitude() != null ? dest.getLatitude().doubleValue() : null,
                dest != null && dest.getLongitude() != null ? dest.getLongitude().doubleValue() : null,
                l.getStatus(),
                l.getCarrierName(),
                l.getVehicleId(),
                l.getFlightNumber(),
                l.getAirlineName(),
                l.getAirWaybillNumber(),
                l.getVesselName(),
                l.getVoyageNumber(),
                l.getBillOfLading(),
                l.getPlannedDeparture(),
                l.getPlannedArrival(),
                l.getActualDeparture(),
                l.getActualArrival(),
                l.getDistanceKm(),
                l.getDurationText(),
                l.getEncodedPolyline(),
                l.getHandoverPersonOut(),
                l.getHandoverPersonIn(),
                l.getPreviousMode(),
                l.getNextMode(),
                l.getHandoverStatus(),
                l.getNotes(),
                l.getCreatedAt(),
                l.getUpdatedAt(),
                0 // stopsCount
        );
    }
}
