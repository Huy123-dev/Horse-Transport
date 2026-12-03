package com.equiflow.service;

import com.equiflow.dto.TransportAssetDto;
import com.equiflow.entity.TransportAsset;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.PartnerRepository;
import com.equiflow.repository.TransportAssetRepository;
import com.equiflow.repository.TransportAssignmentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class VehicleProfileServiceTest {

    @Mock
    private TransportAssetRepository repository;
    @Mock
    private TransportAssignmentRepository assignmentRepository;
    @Mock
    private PartnerRepository partnerRepository;
    @Mock
    private AuditLogService auditLogService;

    private TransportAssetService service;

    @BeforeEach
    void setUp() {
        service = new TransportAssetService(repository, assignmentRepository, partnerRepository, auditLogService);
    }

    @Test
    @DisplayName("Tạo hồ sơ xe tải với đầy đủ thông số kỹ thuật -> READY_FOR_ROUTING")
    void createVehicleWithCompleteTechnicalProfile() {
        when(repository.save(any(TransportAsset.class))).thenAnswer(invocation -> {
            TransportAsset saved = invocation.getArgument(0);
            saved.setAssetId(UUID.randomUUID());
            return saved;
        });

        TransportAssetDto.Request req = new TransportAssetDto.Request(
                "Xe chuyên dụng chở ngựa 503", "TRUCK", 3, null, "AVAILABLE",
                "51D-999.88", "Scania", "P280", 2023, "HORSEBOX",
                new BigDecimal("10.50"), new BigDecimal("2.50"), new BigDecimal("3.80"),
                new BigDecimal("8200.00"), new BigDecimal("18000.00"), new BigDecimal("9800.00"),
                3, new BigDecimal("10000.00"), 3, 3, new BigDecimal("2400.00"),
                true, false, "NONE", null, null, null, "Hồ sơ đầy đủ kiểm định"
        );

        UUID userId = UUID.randomUUID();
        TransportAssetDto.Response resp = service.create(req, userId, "127.0.0.1");

        assertThat(resp).isNotNull();
        assertThat(resp.licensePlate()).isEqualTo("51D-999.88");
        assertThat(resp.dataQualityStatus()).isEqualTo("READY_FOR_ROUTING");
        assertThat(resp.overallLengthM()).isEqualTo(new BigDecimal("10.50"));
        assertThat(resp.gvwrKg()).isEqualTo(new BigDecimal("18000.00"));

        verify(auditLogService, times(1)).record(eq(userId), eq("VEHICLE_CREATED"), anyString(), anyString());
    }

    @Test
    @DisplayName("Tạo hồ sơ xe thiếu kích thước hoặc tải trọng -> INCOMPLETE")
    void createVehicleWithMissingSpecsEvaluatesToIncomplete() {
        when(repository.save(any(TransportAsset.class))).thenAnswer(invocation -> {
            TransportAsset saved = invocation.getArgument(0);
            saved.setAssetId(UUID.randomUUID());
            return saved;
        });

        TransportAssetDto.Request req = new TransportAssetDto.Request(
                "Xe chưa cập nhật thông số", "TRUCK", 2, null, "AVAILABLE",
                "51D-123.45", "Isuzu", null, null, "TRUCK",
                null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null
        );

        TransportAssetDto.Response resp = service.create(req);
        assertThat(resp.dataQualityStatus()).isEqualTo("INCOMPLETE");
    }

    @Test
    @DisplayName("Từ chối kích thước hoặc tải trọng âm")
    void rejectNegativeDimensionsAndWeights() {
        TransportAssetDto.Request negLength = new TransportAssetDto.Request(
                "Xe lỗi", "TRUCK", 2, null, "AVAILABLE",
                "51D-000.01", "Hino", "500", 2020, "TRUCK",
                new BigDecimal("-5.00"), new BigDecimal("2.50"), new BigDecimal("3.50"),
                null, null, null, null, null, null, null, null, null, null, null, null, null, null, null
        );

        assertThatThrownBy(() -> service.create(negLength))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Chiều dài toàn bộ xe phải lớn hơn 0");

        TransportAssetDto.Request negGvwr = new TransportAssetDto.Request(
                "Xe lỗi", "TRUCK", 2, null, "AVAILABLE",
                "51D-000.01", "Hino", "500", 2020, "TRUCK",
                new BigDecimal("8.00"), new BigDecimal("2.50"), new BigDecimal("3.50"),
                new BigDecimal("5000.00"), new BigDecimal("-12000.00"), null, null, null, null, null, null, null, null, null, null, null, null, null
        );

        assertThatThrownBy(() -> service.create(negGvwr))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Tổng trọng lượng cho phép (GVWR) phải lớn hơn 0");
    }

    @Test
    @DisplayName("Từ chối nếu Maximum Payload lớn hơn GVWR")
    void rejectPayloadGreaterThanGvwr() {
        TransportAssetDto.Request invalidPayload = new TransportAssetDto.Request(
                "Xe quá tải", "TRUCK", 2, null, "AVAILABLE",
                "51D-999.99", "Isuzu", "FVR", 2021, "TRUCK",
                new BigDecimal("9.00"), new BigDecimal("2.50"), new BigDecimal("3.50"),
                new BigDecimal("6000.00"), new BigDecimal("10000.00"), new BigDecimal("15000.00"),
                2, new BigDecimal("8000.00"), null, null, null, null, null, null, null, null, null, null
        );

        assertThatThrownBy(() -> service.create(invalidPayload))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Tải trọng tối đa (Maximum Payload) không thể vượt quá tổng trọng lượng cho phép (GVWR)");
    }

    @Test
    @DisplayName("Xe có rơ-moóc nhưng chưa xác nhận trạng thái cấu hình -> NEEDS_VERIFICATION")
    void vehicleWithTrailerNeedsVerification() {
        TransportAsset a = new TransportAsset();
        a.setType("TRUCK");
        a.setLicensePlate("51D-888.77");
        a.setOverallLengthM(new BigDecimal("14.50"));
        a.setOverallWidthM(new BigDecimal("2.50"));
        a.setOverallHeightM(new BigDecimal("3.80"));
        a.setGvwrKg(new BigDecimal("28000.00"));
        a.setAxleCount(4);
        a.setCapacity(4);
        a.setHasTrailer(true);
        a.setTrailerConfigStatus(null); // Chưa xác minh cấu hình moóc

        String quality = TransportAssetService.evaluateDataQuality(a);
        assertThat(quality).isEqualTo("NEEDS_VERIFICATION");
    }
}
