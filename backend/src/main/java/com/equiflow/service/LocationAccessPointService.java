package com.equiflow.service;

import com.equiflow.dto.LocationAccessPointDto;
import com.equiflow.dto.MessageResponse;
import com.equiflow.entity.Location;
import com.equiflow.entity.LocationAccessPoint;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.LocationAccessPointRepository;
import com.equiflow.repository.LocationRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;

import static com.equiflow.service.StatusSupport.blankToNull;

@Service
public class LocationAccessPointService {

    public static final String UNVERIFIED = "UNVERIFIED";
    public static final String VERIFIED = "VERIFIED";

    private static final Set<String> ALLOWED_TYPES = Set.of(
            "MAIN_GATE", "VEHICLE_GATE", "CARGO_GATE", "LIVE_ANIMAL_GATE", "SERVICE_GATE", "OTHER"
    );

    private final LocationAccessPointRepository repository;
    private final LocationRepository locationRepository;
    private final AuditLogService auditLogService;

    public LocationAccessPointService(LocationAccessPointRepository repository,
                                      LocationRepository locationRepository,
                                      AuditLogService auditLogService) {
        this.repository = repository;
        this.locationRepository = locationRepository;
        this.auditLogService = auditLogService;
    }

    @Transactional(readOnly = true)
    public List<LocationAccessPointDto.Response> findByLocationId(UUID locationId) {
        Location location = getLocationOrThrow(locationId);
        List<LocationAccessPoint> list = repository.findByLocationIdOrderByCreatedAtAsc(locationId);
        return list.stream().map(ap -> toResponse(ap, location.getName())).toList();
    }

    @Transactional(readOnly = true)
    public LocationAccessPointDto.Response findById(UUID locationId, UUID accessPointId) {
        Location location = getLocationOrThrow(locationId);
        LocationAccessPoint ap = getAccessPointOrThrow(locationId, accessPointId);
        return toResponse(ap, location.getName());
    }

    @Transactional
    public LocationAccessPointDto.Response create(UUID locationId, LocationAccessPointDto.Request req,
                                                  UUID currentUserId, String currentUserName, String ipAddress) {
        Location location = getLocationOrThrow(locationId);
        validateRequest(locationId, null, req);

        LocationAccessPoint ap = new LocationAccessPoint();
        ap.setLocationId(locationId);
        ap.setName(req.name().trim());
        ap.setType(normalizeType(req.type()));
        ap.setLatitude(req.latitude());
        ap.setLongitude(req.longitude());
        ap.setCountryCode(blankToNull(req.countryCode()) != null ? req.countryCode().trim().toUpperCase(Locale.ROOT) : location.getCountryCode());
        ap.setDataSource(blankToNull(req.dataSource()) != null ? req.dataSource().trim() : "MANUAL");
        ap.setVerificationStatus(UNVERIFIED);
        ap.setNotes(blankToNull(req.notes()));

        LocationAccessPoint saved = repository.save(ap);

        auditLogService.record(currentUserId, "ACCESS_POINT_CREATED",
                "Tạo điểm tiếp cận mới: " + saved.getName() + " (" + saved.getType() + ") cho địa điểm: " + location.getName() +
                        " [" + location.getLocationId() + "] - Trạng thái: UNVERIFIED", ipAddress);

        return toResponse(saved, location.getName());
    }

    @Transactional
    public LocationAccessPointDto.Response update(UUID locationId, UUID accessPointId, LocationAccessPointDto.Request req,
                                                  UUID currentUserId, String currentUserName, String ipAddress) {
        Location location = getLocationOrThrow(locationId);
        LocationAccessPoint ap = getAccessPointOrThrow(locationId, accessPointId);
        validateRequest(locationId, accessPointId, req);

        boolean coordinatesChanged = ap.getLatitude().compareTo(req.latitude()) != 0 ||
                ap.getLongitude().compareTo(req.longitude()) != 0;

        ap.setName(req.name().trim());
        ap.setType(normalizeType(req.type()));
        ap.setLatitude(req.latitude());
        ap.setLongitude(req.longitude());
        if (req.countryCode() != null && !req.countryCode().isBlank()) {
            ap.setCountryCode(req.countryCode().trim().toUpperCase(Locale.ROOT));
        }
        if (req.dataSource() != null && !req.dataSource().isBlank()) {
            ap.setDataSource(req.dataSource().trim());
        }
        ap.setNotes(blankToNull(req.notes()));

        // Nếu tọa độ bị chỉnh sửa thay đổi, bắt buộc đưa về UNVERIFIED để tránh giả mạo xác minh
        if (coordinatesChanged && VERIFIED.equals(ap.getVerificationStatus())) {
            ap.setVerificationStatus(UNVERIFIED);
            ap.setVerifiedBy(null);
            ap.setVerifiedByUserId(null);
            ap.setVerifiedAt(null);
        }

        LocationAccessPoint saved = repository.save(ap);

        auditLogService.record(currentUserId, "ACCESS_POINT_UPDATED",
                "Cập nhật điểm tiếp cận: " + saved.getName() + " của địa điểm: " + location.getName() +
                        (coordinatesChanged ? " (Tọa độ thay đổi, trạng thái xác minh reset về UNVERIFIED)" : ""), ipAddress);

        return toResponse(saved, location.getName());
    }

    @Transactional
    public LocationAccessPointDto.Response verify(UUID locationId, UUID accessPointId,
                                                  LocationAccessPointDto.VerifyRequest req,
                                                  UUID currentUserId, String currentUserName, String ipAddress) {
        Location location = getLocationOrThrow(locationId);
        LocationAccessPoint ap = getAccessPointOrThrow(locationId, accessPointId);

        if (Boolean.TRUE.equals(req.verified())) {
            if (ap.getLatitude() == null || ap.getLongitude() == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Không thể xác minh điểm tiếp cận không có tọa độ hợp lệ");
            }
            ap.setVerificationStatus(VERIFIED);
            ap.setVerifiedBy(currentUserName != null ? currentUserName : "Authorized Specialist");
            ap.setVerifiedByUserId(currentUserId);
            ap.setVerifiedAt(LocalDateTime.now());
            if (req.notes() != null && !req.notes().isBlank()) {
                ap.setNotes((ap.getNotes() != null ? ap.getNotes() + "\n" : "") + "[Xác minh]: " + req.notes().trim());
            }

            auditLogService.record(currentUserId, "ACCESS_POINT_VERIFIED",
                    "Đã xác minh cổng ra vào: " + ap.getName() + " (" + ap.getType() + ") tại: " + location.getName() +
                            " bởi: " + ap.getVerifiedBy(), ipAddress);
        } else {
            ap.setVerificationStatus(UNVERIFIED);
            ap.setVerifiedBy(null);
            ap.setVerifiedByUserId(null);
            ap.setVerifiedAt(null);
            if (req.notes() != null && !req.notes().isBlank()) {
                ap.setNotes((ap.getNotes() != null ? ap.getNotes() + "\n" : "") + "[Hủy xác minh]: " + req.notes().trim());
            }

            auditLogService.record(currentUserId, "ACCESS_POINT_UNVERIFIED",
                    "Thu hồi/Hủy xác minh cổng ra vào: " + ap.getName() + " tại: " + location.getName(), ipAddress);
        }

        LocationAccessPoint saved = repository.save(ap);
        return toResponse(saved, location.getName());
    }

    @Transactional
    public MessageResponse delete(UUID locationId, UUID accessPointId, UUID currentUserId, String ipAddress) {
        Location location = getLocationOrThrow(locationId);
        LocationAccessPoint ap = getAccessPointOrThrow(locationId, accessPointId);
        repository.delete(ap);

        auditLogService.record(currentUserId, "ACCESS_POINT_DELETED",
                "Xóa điểm tiếp cận: " + ap.getName() + " khỏi địa điểm: " + location.getName(), ipAddress);

        return new MessageResponse("Đã xóa điểm tiếp cận");
    }

    private Location getLocationOrThrow(UUID locationId) {
        return locationRepository.findById(locationId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy địa điểm"));
    }

    private LocationAccessPoint getAccessPointOrThrow(UUID locationId, UUID accessPointId) {
        return repository.findByLocationIdAndAccessPointId(locationId, accessPointId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy điểm tiếp cận"));
    }

    private void validateRequest(UUID locationId, UUID accessPointId, LocationAccessPointDto.Request req) {
        if (req.latitude() == null || req.latitude().compareTo(BigDecimal.valueOf(-90)) < 0 || req.latitude().compareTo(BigDecimal.valueOf(90)) > 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Vĩ độ (latitude) phải nằm trong khoảng từ -90 đến 90");
        }
        if (req.longitude() == null || req.longitude().compareTo(BigDecimal.valueOf(-180)) < 0 || req.longitude().compareTo(BigDecimal.valueOf(180)) > 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Kinh độ (longitude) phải nằm trong khoảng từ -180 đến 180");
        }

        String normalizedType = normalizeType(req.type());
        if (!ALLOWED_TYPES.contains(normalizedType)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Loại cổng không hợp lệ. Cho phép: " + String.join(", ", ALLOWED_TYPES));
        }

        String name = req.name().trim();
        boolean duplicate = accessPointId == null
                ? repository.existsByLocationIdAndNameIgnoreCase(locationId, name)
                : repository.existsByLocationIdAndNameIgnoreCaseAndAccessPointIdNot(locationId, name, accessPointId);

        if (duplicate) {
            throw new ApiException(HttpStatus.CONFLICT, "Tên cổng '" + name + "' đã tồn tại trên địa điểm này");
        }
    }

    private String normalizeType(String raw) {
        if (raw == null) return "OTHER";
        String s = raw.trim().toUpperCase(Locale.ROOT).replace(" ", "_");
        return ALLOWED_TYPES.contains(s) ? s : "OTHER";
    }

    private LocationAccessPointDto.Response toResponse(LocationAccessPoint ap, String locationName) {
        return new LocationAccessPointDto.Response(
                ap.getAccessPointId(),
                ap.getLocationId(),
                locationName,
                ap.getName(),
                ap.getType(),
                ap.getLatitude(),
                ap.getLongitude(),
                ap.getCountryCode(),
                ap.getDataSource(),
                ap.getVerificationStatus(),
                ap.getVerifiedBy(),
                ap.getVerifiedByUserId(),
                ap.getVerifiedAt(),
                ap.getNotes(),
                ap.getCreatedAt(),
                ap.getUpdatedAt()
        );
    }
}
