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
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

import static com.equiflow.service.StatusSupport.blankToNull;

@Service
public class TrackingService {

    /** Chỉ ghi nhận hành trình khi chuyến đã sẵn sàng hoặc đang thực hiện di chuyển. */
    private static final Set<String> TRACKABLE = Set.of(TransportPlanService.READY, TransportPlanService.IN_PROGRESS);

    private final TrackingLogRepository trackingRepository;
    private final TransportPlanRepository planRepository;
    private final RouteLegRepository routeLegRepository;
    private final UserRepository userRepository;
    private final RequestAccessService access;
    private final CrewAssignmentAccessService crewAccess;
    private final TrackingEventPublisher eventPublisher;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private TrackingAlertService trackingAlertService;

    @org.springframework.beans.factory.annotation.Autowired
    public TrackingService(TrackingLogRepository trackingRepository,
                           TransportPlanRepository planRepository,
                           RouteLegRepository routeLegRepository,
                           UserRepository userRepository,
                           RequestAccessService access,
                           CrewAssignmentAccessService crewAccess,
                           TrackingEventPublisher eventPublisher) {
        this.trackingRepository = trackingRepository;
        this.planRepository = planRepository;
        this.routeLegRepository = routeLegRepository;
        this.userRepository = userRepository;
        this.access = access;
        this.crewAccess = crewAccess;
        this.eventPublisher = eventPublisher;
    }

    public TrackingService(TrackingLogRepository trackingRepository,
                           TransportPlanRepository planRepository,
                           RouteLegRepository routeLegRepository,
                           UserRepository userRepository,
                           RequestAccessService access,
                           CrewAssignmentAccessService crewAccess) {
        this(trackingRepository, planRepository, routeLegRepository, userRepository, access, crewAccess, null);
    }

    public TrackingService(TrackingLogRepository trackingRepository,
                           TransportPlanRepository planRepository,
                           UserRepository userRepository,
                           RequestAccessService access,
                           CrewAssignmentAccessService crewAccess) {
        this(trackingRepository, planRepository, null, userRepository, access, crewAccess, null);
    }

    /** 
     * Tài xế / người đi kèm được phân công cập nhật vị trí (GPS tự động hoặc Mốc thủ công).
     * Hỗ trợ chống gửi trùng lặp qua clientEventId (Idempotent).
     * Phát sự kiện realtime tới các client đang theo dõi sau khi lưu DB thành công.
     */
    @Transactional
    public TrackingDto.Response create(TrackingDto.Request req, UUID reporterId) {
        TransportPlan plan = planOrThrow(req.planId());
        assertCrewAssigned(plan.getPlanId(), reporterId);
        assertPlanTrackable(plan);

        // 1. Kiểm tra chống gửi trùng lặp qua clientEventId (Idempotent)
        if (req.clientEventId() != null && !req.clientEventId().isBlank()) {
            Optional<TrackingLog> existing = trackingRepository.findByClientEventId(req.clientEventId().trim());
            if (existing.isPresent()) {
                return toResponses(List.of(existing.get())).get(0);
            }
        }

        // 2. Xác thực chặng đường bộ (ROAD-only) và tự động gán chặng ROAD nếu request không truyền legId
        RouteLeg leg = resolveAndValidateRoadLeg(plan, req.legId(), req.source());
        UUID resolvedLegId = leg != null ? leg.getLegId() : req.legId();

        // 3. Khởi tạo và lưu TrackingLog
        TrackingLog log = buildTrackingLog(req, plan.getPlanId(), reporterId, resolvedLegId);
        log = trackingRepository.save(log);

        TrackingDto.Response response = toResponses(List.of(log)).get(0);

        // 4. Phát sự kiện realtime sau khi commit thành công
        if (eventPublisher != null) {
            eventPublisher.publishTrackingEvent(plan.getPlanId(), response);
        }
        if (trackingAlertService != null && "GPS".equalsIgnoreCase(req.source())) {
            trackingAlertService.onGpsReceived(plan.getPlanId());
        }

        return response;
    }

    /**
     * Đồng bộ danh sách tọa độ GPS theo lô khi thiết bị phục hồi kết nối Internet (Batch Offline Sync).
     * Xử lý độc lập từng event để một bản ghi lỗi không làm gián đoạn toàn bộ batch.
     */
    @Transactional
    public TrackingDto.BatchResponse processBatch(UUID planId, TrackingDto.BatchRequest batchReq, UUID reporterId) {
        TransportPlan plan = planOrThrow(planId);
        assertCrewAssigned(plan.getPlanId(), reporterId);
        assertPlanTrackable(plan);

        List<TrackingDto.Request> items = batchReq.items() != null ? batchReq.items() : Collections.emptyList();
        List<TrackingDto.BatchItemResult> results = new ArrayList<>();
        int success = 0;
        int duplicate = 0;
        int failed = 0;

        for (TrackingDto.Request item : items) {
            String eventId = item.clientEventId() != null ? item.clientEventId().trim() : null;
            try {
                // Kiểm tra trùng
                if (eventId != null && trackingRepository.existsByClientEventId(eventId)) {
                    Optional<TrackingLog> existing = trackingRepository.findByClientEventId(eventId);
                    duplicate++;
                    results.add(new TrackingDto.BatchItemResult(eventId, "DUPLICATE",
                            existing.map(TrackingLog::getLogId).orElse(null), "Sự kiện đã được ghi nhận trước đó"));
                    continue;
                }

                // Xác thực chặng ROAD cho từng mốc
                RouteLeg leg = resolveAndValidateRoadLeg(plan, item.legId(), item.source());
                UUID resolvedLegId = leg != null ? leg.getLegId() : item.legId();

                TrackingLog log = buildTrackingLog(item, planId, reporterId, resolvedLegId);
                log = trackingRepository.save(log);

                success++;
                results.add(new TrackingDto.BatchItemResult(eventId, "SUCCESS", log.getLogId(), null));

                if (eventPublisher != null) {
                    eventPublisher.publishTrackingEvent(planId, toResponses(List.of(log)).get(0));
                }
            } catch (Exception ex) {
                failed++;
                results.add(new TrackingDto.BatchItemResult(eventId, "FAILED", null, ex.getMessage()));
            }
        }

        if (trackingAlertService != null && success > 0) {
            trackingAlertService.onGpsReceived(planId);
        }

        return new TrackingDto.BatchResponse(planId, items.size(), success, duplicate, failed, results);
    }

    @Transactional(readOnly = true)
    public List<TrackingDto.Response> findByPlan(UUID planId, UUID currentUserId, boolean customer,
                                                 boolean driverEscort) {
        checkViewable(planId, currentUserId, customer, driverEscort);
        return toResponses(trackingRepository.findByPlanIdOrderByReportedAtAsc(planId));
    }

    @Transactional(readOnly = true)
    public TrackingDto.Response findLatest(UUID planId, UUID currentUserId, boolean customer,
                                           boolean driverEscort) {
        checkViewable(planId, currentUserId, customer, driverEscort);
        TrackingLog latest = trackingRepository.findFirstByPlanIdOrderByReportedAtDesc(planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Kế hoạch này chưa có dữ liệu hành trình"));
        return toResponses(List.of(latest)).get(0);
    }

    @Transactional(readOnly = true)
    public TrackingDto.Response findLatestGps(UUID planId, UUID currentUserId, boolean customer,
                                              boolean driverEscort) {
        checkViewable(planId, currentUserId, customer, driverEscort);
        TrackingLog latestGps = trackingRepository.findFirstByPlanIdAndSourceOrderByReportedAtDesc(planId, "GPS")
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Chưa có dữ liệu định vị GPS tự động cho kế hoạch này"));
        return toResponses(List.of(latestGps)).get(0);
    }

    private RouteLeg resolveAndValidateRoadLeg(TransportPlan plan, UUID requestedLegId, String source) {
        if (routeLegRepository == null) {
            return null;
        }
        List<RouteLeg> legs = routeLegRepository.findByPlanIdOrderBySequenceNoAsc(plan.getPlanId());
        if (legs == null || legs.isEmpty()) {
            // Tương thích ngược: kế hoạch cũ chưa phân bổ chặng RouteLeg
            return null;
        }

        boolean isGps = "GPS".equalsIgnoreCase(source != null ? source.trim() : "");

        if (requestedLegId != null) {
            RouteLeg leg = routeLegRepository.findByLegIdAndPlanId(requestedLegId, plan.getPlanId())
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy chặng vận chuyển tương ứng trong kế hoạch"));

            if (isGps && ("AIR".equalsIgnoreCase(leg.getTransportMode()) || "SEA".equalsIgnoreCase(leg.getTransportMode()))) {
                throw new ApiException(HttpStatus.BAD_REQUEST,
                        "Không áp dụng định vị GPS từ thiết bị di động cho chặng vận chuyển " + leg.getTransportMode() + " (Đường hàng không/hàng hải).");
            }

            if ("COMPLETED".equalsIgnoreCase(leg.getStatus()) || "CANCELLED".equalsIgnoreCase(leg.getStatus())) {
                throw new ApiException(HttpStatus.CONFLICT, "Chặng vận chuyển này đã ở trạng thái " + leg.getStatus() + ", không thể cập nhật thêm tọa độ.");
            }
            return leg;
        }

        // Nếu client KHÔNG gửi legId (requestedLegId == null):
        // Nếu là GPS, KHÔNG ĐƯỢC BỎ QUA KIỂM TRA! Backend tự xác định chặng ROAD hợp lệ
        if (isGps) {
            RouteLeg activeRoadLeg = legs.stream()
                    .filter(l -> "ROAD".equalsIgnoreCase(l.getTransportMode()))
                    .filter(l -> !"COMPLETED".equalsIgnoreCase(l.getStatus()) && !"CANCELLED".equalsIgnoreCase(l.getStatus()))
                    .findFirst()
                    .orElse(null);

            if (activeRoadLeg == null) {
                boolean hasActiveNonRoad = legs.stream()
                        .anyMatch(l -> ("AIR".equalsIgnoreCase(l.getTransportMode()) || "SEA".equalsIgnoreCase(l.getTransportMode()))
                                && !"COMPLETED".equalsIgnoreCase(l.getStatus()) && !"CANCELLED".equalsIgnoreCase(l.getStatus()));

                if (hasActiveNonRoad) {
                    throw new ApiException(HttpStatus.BAD_REQUEST,
                            "Kế hoạch vận chuyển hiện đang ở chặng hàng không/đường biển. Không chấp nhận tọa độ GPS từ thiết bị di động.");
                }

                throw new ApiException(HttpStatus.CONFLICT,
                        "Kế hoạch không còn chặng đường bộ (ROAD) nào đang hoạt động để ghi nhận tọa độ GPS.");
            }
            return activeRoadLeg;
        }

        return null;
    }

    private TrackingLog buildTrackingLog(TrackingDto.Request req, UUID planId, UUID reporterId, UUID legId) {
        TrackingLog log = new TrackingLog();
        log.setPlanId(planId);
        log.setLegId(legId);

        String rawSource = req.source();
        String source = (rawSource != null && !rawSource.isBlank()) ? rawSource.trim().toUpperCase(Locale.ROOT) : "MANUAL";
        if (!"GPS".equals(source) && !"MANUAL".equals(source)) {
            source = "MANUAL";
        }
        log.setSource(source);

        log.setMilestone(blankToNull(req.milestone()));
        log.setLatitude(req.latitude().setScale(6, RoundingMode.HALF_UP));
        log.setLongitude(req.longitude().setScale(6, RoundingMode.HALF_UP));

        if (req.accuracyMeters() != null) {
            log.setAccuracyMeters(req.accuracyMeters().setScale(2, RoundingMode.HALF_UP));
        }
        if (req.speedMps() != null) {
            log.setSpeedMps(req.speedMps().setScale(2, RoundingMode.HALF_UP));
        }
        if (req.headingDegrees() != null) {
            log.setHeadingDegrees(req.headingDegrees().setScale(2, RoundingMode.HALF_UP));
        }

        LocalDateTime nowUtc = LocalDateTime.now(ZoneOffset.UTC);
        LocalDateTime devTime = req.deviceRecordedAt() != null ? req.deviceRecordedAt() : nowUtc;
        log.setDeviceRecordedAt(devTime);
        log.setServerReceivedAt(nowUtc);
        log.setReportedAt(devTime); // Sắp xếp lịch sử dựa trên thời gian thực tế của thiết bị

        if (req.clientEventId() != null && !req.clientEventId().isBlank()) {
            log.setClientEventId(req.clientEventId().trim());
        }

        log.setReportedBy(reporterId);
        return log;
    }

    private void assertCrewAssigned(UUID planId, UUID reporterId) {
        if (!crewAccess.isAssigned(planId, reporterId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Bạn không được phân công cho kế hoạch vận chuyển này");
        }
    }

    private void assertPlanTrackable(TransportPlan plan) {
        if (!TRACKABLE.contains(plan.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT,
                    "Chỉ cập nhật hành trình khi kế hoạch ở trạng thái sẵn sàng hoặc đang thực hiện (hiện tại: "
                            + plan.getStatus() + ")");
        }
    }

    /** Customer chỉ xem hành trình của kế hoạch thuộc yêu cầu của mình. */
    private void checkViewable(UUID planId, UUID currentUserId, boolean customer, boolean driverEscort) {
        TransportPlan plan = planOrThrow(planId);
        if (customer) access.assertCustomerOwns(plan.getRequestId(), currentUserId);
        if (driverEscort) crewAccess.assertAssigned(planId, currentUserId);
    }

    private TransportPlan planOrThrow(UUID planId) {
        return planRepository.findById(planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy kế hoạch vận chuyển"));
    }

    private List<TrackingDto.Response> toResponses(List<TrackingLog> logs) {
        Set<UUID> userIds = logs.stream().map(TrackingLog::getReportedBy)
                .collect(Collectors.toCollection(LinkedHashSet::new));
        Map<UUID, User> users = userRepository.findAllById(userIds).stream()
                .collect(Collectors.toMap(User::getUserId, Function.identity()));
        return logs.stream().map(l -> {
            User u = users.get(l.getReportedBy());
            return new TrackingDto.Response(
                    l.getLogId(),
                    l.getPlanId(),
                    l.getLegId(),
                    l.getSource(),
                    l.getMilestone(),
                    l.getLatitude(),
                    l.getLongitude(),
                    l.getAccuracyMeters(),
                    l.getSpeedMps(),
                    l.getHeadingDegrees(),
                    l.getDeviceRecordedAt(),
                    l.getServerReceivedAt(),
                    l.getClientEventId(),
                    l.getReportedAt(),
                    l.getReportedBy(),
                    u == null ? null : u.getName()
            );
        }).toList();
    }
}
