package com.equiflow.service;

import com.equiflow.dto.MessageResponse;
import com.equiflow.dto.TransportAssetDto;
import com.equiflow.entity.Partner;
import com.equiflow.entity.TransportAsset;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.PartnerRepository;
import com.equiflow.repository.TransportAssetRepository;
import com.equiflow.repository.TransportAssignmentRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import static com.equiflow.service.StatusSupport.blankToNull;

@Service
public class TransportAssetService {

    public static final String AVAILABLE = "San sang su dung";
    public static final String IN_USE = "Dang van hanh";
    public static final String MAINTENANCE = "Bao tri";

    private static final Map<String, String> STATUS_ALIASES = Map.ofEntries(
            Map.entry("san sang su dung", AVAILABLE), Map.entry("available", AVAILABLE),
            Map.entry("dang van hanh", IN_USE), Map.entry("in use", IN_USE),
            Map.entry("bao tri", MAINTENANCE), Map.entry("maintenance", MAINTENANCE));
    private static final String STATUS_HINT = "AVAILABLE, IN_USE, MAINTENANCE";

    private final TransportAssetRepository repository;
    private final TransportAssignmentRepository assignmentRepository;
    private final PartnerRepository partnerRepository;
    private final AuditLogService auditLogService;

    public TransportAssetService(TransportAssetRepository repository,
                                 TransportAssignmentRepository assignmentRepository,
                                 PartnerRepository partnerRepository,
                                 AuditLogService auditLogService) {
        this.repository = repository;
        this.assignmentRepository = assignmentRepository;
        this.partnerRepository = partnerRepository;
        this.auditLogService = auditLogService;
    }

    /** Lọc tùy chọn ?status= và ?type= */
    public List<TransportAssetDto.Response> findAll(String status, String type) {
        String st = StatusSupport.normalizeOrNull(status, STATUS_ALIASES, STATUS_HINT);
        String tp = blankToNull(type);
        List<TransportAsset> list = repository.findAllByOrderByNameAsc().stream()
                .filter(a -> st == null || st.equals(a.getStatus()))
                .filter(a -> tp == null || tp.equalsIgnoreCase(a.getType()))
                .toList();
        return toResponses(list);
    }

    public TransportAssetDto.Response findById(UUID id) {
        return toResponses(List.of(getOrThrow(id))).get(0);
    }

    public TransportAssetDto.Response create(TransportAssetDto.Request req) {
        return create(req, null, null);
    }

    public TransportAssetDto.Response create(TransportAssetDto.Request req, UUID userId, String ipAddress) {
        validateTechnicalSpecs(req);
        TransportAsset a = new TransportAsset();
        apply(a, req);
        TransportAsset saved = repository.save(a);

        auditLogService.record(userId, "VEHICLE_CREATED",
                "Tạo phương tiện mới: " + saved.getName() + " (" + saved.getType() + ") - Biển số: " + saved.getLicensePlate() +
                        " - Chất lượng dữ liệu: " + saved.getDataQualityStatus(),
                ipAddress);

        return toResponses(List.of(saved)).get(0);
    }

    public TransportAssetDto.Response update(UUID id, TransportAssetDto.Request req) {
        return update(id, req, null, null);
    }

    public TransportAssetDto.Response update(UUID id, TransportAssetDto.Request req, UUID userId, String ipAddress) {
        validateTechnicalSpecs(req);
        TransportAsset a = getOrThrow(id);
        apply(a, req);
        TransportAsset saved = repository.save(a);

        auditLogService.record(userId, "VEHICLE_UPDATED",
                "Cập nhật hồ sơ phương tiện ID: " + id + " (" + saved.getName() + ") - Biển số: " + saved.getLicensePlate() +
                        " - Trạng thái hồ sơ: " + saved.getDataQualityStatus(),
                ipAddress);

        return toResponses(List.of(saved)).get(0);
    }

    /** Không xóa được phương tiện đã từng được phân công; hãy chuyển sang trạng thái bảo trì. */
    public MessageResponse delete(UUID id) {
        return delete(id, null, null);
    }

    public MessageResponse delete(UUID id, UUID userId, String ipAddress) {
        TransportAsset a = getOrThrow(id);
        if (assignmentRepository.existsByAssetId(id)) {
            throw new ApiException(HttpStatus.CONFLICT,
                    "Phương tiện đã có phân công, không thể xóa (hãy chuyển sang trạng thái MAINTENANCE)");
        }
        repository.delete(a);

        auditLogService.record(userId, "VEHICLE_DELETED",
                "Xóa phương tiện ID: " + id + " (" + a.getName() + ")", ipAddress);

        return new MessageResponse("Đã xóa phương tiện");
    }

    private TransportAsset getOrThrow(UUID id) {
        return repository.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy phương tiện"));
    }

    private void validateTechnicalSpecs(TransportAssetDto.Request req) {
        if (req.overallLengthM() != null && req.overallLengthM().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Chiều dài toàn bộ xe phải lớn hơn 0");
        }
        if (req.overallWidthM() != null && req.overallWidthM().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Chiều rộng toàn bộ xe phải lớn hơn 0");
        }
        if (req.overallHeightM() != null && req.overallHeightM().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Chiều cao toàn bộ xe phải lớn hơn 0");
        }
        if (req.curbWeightKg() != null && req.curbWeightKg().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Trọng lượng xe không tải phải lớn hơn 0");
        }
        if (req.gvwrKg() != null && req.gvwrKg().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Tổng trọng lượng cho phép (GVWR) phải lớn hơn 0");
        }
        if (req.maxPayloadKg() != null && req.maxPayloadKg().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Tải trọng tối đa phải lớn hơn 0");
        }
        if (req.maxPayloadKg() != null && req.gvwrKg() != null && req.maxPayloadKg().compareTo(req.gvwrKg()) > 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Tải trọng tối đa (Maximum Payload) không thể vượt quá tổng trọng lượng cho phép (GVWR)");
        }
        if (req.axleCount() != null && req.axleCount() <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Số trục xe phải là số nguyên dương");
        }
        if (req.maxAxleLoadKg() != null && req.maxAxleLoadKg().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Giới hạn tải trọng trục phải lớn hơn 0");
        }
        if (req.horseCapacity() != null && req.horseCapacity() < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Sức chứa ngựa không được âm");
        }
        if (req.horseCompartments() != null && req.horseCompartments() < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Số khoang chứa ngựa không được âm");
        }
        if (req.maxHorseWeightKg() != null && req.maxHorseWeightKg().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Tải trọng ngựa tối đa phải lớn hơn 0");
        }
        if (req.tractorLengthM() != null && req.tractorLengthM().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Chiều dài đầu kéo phải lớn hơn 0");
        }
        if (req.trailerLengthM() != null && req.trailerLengthM().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Chiều dài rơ-moóc phải lớn hơn 0");
        }
        if (req.yearOfManufacture() != null && (req.yearOfManufacture() < 1950 || req.yearOfManufacture() > 2100)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Năm sản xuất không hợp lệ");
        }
    }

    public static String evaluateDataQuality(TransportAsset a) {
        String type = a.getType() != null ? a.getType().toUpperCase(Locale.ROOT) : "";
        boolean isRoadVehicle = type.contains("TRUCK") || type.contains("HORSEBOX") || type.contains("TRAILER");
        if (!isRoadVehicle) {
            return (a.getCapacity() != null && a.getCapacity() > 0) ? "READY_FOR_ROUTING" : "INCOMPLETE";
        }

        // Với xe đường bộ: bắt buộc biển số, 3 kích thước > 0, GVWR > 0, số trục > 0, sức chứa > 0
        boolean hasPlate = a.getLicensePlate() != null && !a.getLicensePlate().isBlank();
        boolean hasLength = a.getOverallLengthM() != null && a.getOverallLengthM().compareTo(BigDecimal.ZERO) > 0;
        boolean hasWidth = a.getOverallWidthM() != null && a.getOverallWidthM().compareTo(BigDecimal.ZERO) > 0;
        boolean hasHeight = a.getOverallHeightM() != null && a.getOverallHeightM().compareTo(BigDecimal.ZERO) > 0;
        boolean hasGvwr = a.getGvwrKg() != null && a.getGvwrKg().compareTo(BigDecimal.ZERO) > 0;
        boolean hasAxles = a.getAxleCount() != null && a.getAxleCount() > 0;
        boolean hasCapacity = a.getCapacity() != null && a.getCapacity() > 0;

        if (!hasPlate || !hasLength || !hasWidth || !hasHeight || !hasGvwr || !hasAxles || !hasCapacity) {
            return "INCOMPLETE";
        }

        // Nếu xe có rơ-moóc mà chưa xác nhận cấu hình
        if (Boolean.TRUE.equals(a.getHasTrailer())) {
            if (a.getTrailerConfigStatus() == null || a.getTrailerConfigStatus().isBlank() ||
                    "NEEDS_VERIFICATION".equalsIgnoreCase(a.getTrailerConfigStatus())) {
                return "NEEDS_VERIFICATION";
            }
        }

        return "READY_FOR_ROUTING";
    }

    private void apply(TransportAsset a, TransportAssetDto.Request req) {
        if (req.ownerPartnerId() != null && !partnerRepository.existsById(req.ownerPartnerId())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Đối tác sở hữu không tồn tại");
        }
        a.setName(req.name().trim());
        a.setType(req.type().trim().toUpperCase(Locale.ROOT));
        a.setCapacity(req.capacity());
        a.setOwnerPartnerId(req.ownerPartnerId());
        a.setStatus(req.status() == null || req.status().isBlank()
                ? AVAILABLE : StatusSupport.normalize(req.status(), STATUS_ALIASES, STATUS_HINT));

        // Cập nhật thông số kỹ thuật Phase 1
        a.setLicensePlate(blankToNull(req.licensePlate()));
        a.setMake(blankToNull(req.make()));
        a.setModel(blankToNull(req.model()));
        a.setYearOfManufacture(req.yearOfManufacture());
        a.setVehicleType(blankToNull(req.vehicleType()));
        a.setOverallLengthM(req.overallLengthM());
        a.setOverallWidthM(req.overallWidthM());
        a.setOverallHeightM(req.overallHeightM());
        a.setCurbWeightKg(req.curbWeightKg());
        a.setGvwrKg(req.gvwrKg());
        a.setMaxPayloadKg(req.maxPayloadKg());
        a.setAxleCount(req.axleCount());
        a.setMaxAxleLoadKg(req.maxAxleLoadKg());
        a.setHorseCapacity(req.horseCapacity() != null ? req.horseCapacity() : req.capacity());
        a.setHorseCompartments(req.horseCompartments());
        a.setMaxHorseWeightKg(req.maxHorseWeightKg());
        a.setHasVentilation(req.hasVentilation());
        a.setHasTrailer(req.hasTrailer());
        a.setTrailerConfigStatus(blankToNull(req.trailerConfigStatus()));
        a.setTractorLengthM(req.tractorLengthM());
        a.setTrailerLengthM(req.trailerLengthM());
        a.setTechnicalNotes(blankToNull(req.technicalNotes()));

        // Tự động đánh giá chất lượng hồ sơ nếu người dùng không chỉ định tường minh
        if (req.dataQualityStatus() != null && !req.dataQualityStatus().isBlank()) {
            a.setDataQualityStatus(req.dataQualityStatus().trim().toUpperCase(Locale.ROOT));
        } else {
            a.setDataQualityStatus(evaluateDataQuality(a));
        }
    }

    private List<TransportAssetDto.Response> toResponses(List<TransportAsset> list) {
        Set<UUID> ids = list.stream().map(TransportAsset::getOwnerPartnerId).filter(Objects::nonNull)
                .collect(Collectors.toCollection(LinkedHashSet::new));
        Map<UUID, Partner> partners = partnerRepository.findAllById(ids).stream()
                .collect(Collectors.toMap(Partner::getPartnerId, Function.identity()));
        return list.stream().map(a -> {
            Partner p = a.getOwnerPartnerId() == null ? null : partners.get(a.getOwnerPartnerId());
            return new TransportAssetDto.Response(
                    a.getAssetId(), a.getName(), a.getType(), a.getCapacity(),
                    a.getOwnerPartnerId(), p == null ? null : p.getName(), a.getStatus(),
                    a.getLicensePlate(), a.getMake(), a.getModel(), a.getYearOfManufacture(),
                    a.getVehicleType(), a.getOverallLengthM(), a.getOverallWidthM(), a.getOverallHeightM(),
                    a.getCurbWeightKg(), a.getGvwrKg(), a.getMaxPayloadKg(), a.getAxleCount(),
                    a.getMaxAxleLoadKg(), a.getHorseCapacity(), a.getHorseCompartments(),
                    a.getMaxHorseWeightKg(), a.getHasVentilation(), a.getHasTrailer(),
                    a.getTrailerConfigStatus(), a.getTractorLengthM(), a.getTrailerLengthM(),
                    a.getDataQualityStatus(), a.getTechnicalNotes()
            );
        }).toList();
    }
}
