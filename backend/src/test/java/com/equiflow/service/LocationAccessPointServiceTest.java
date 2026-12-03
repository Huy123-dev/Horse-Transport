package com.equiflow.service;

import com.equiflow.dto.LocationAccessPointDto;
import com.equiflow.dto.MessageResponse;
import com.equiflow.entity.Location;
import com.equiflow.entity.LocationAccessPoint;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.LocationAccessPointRepository;
import com.equiflow.repository.LocationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class LocationAccessPointServiceTest {

    @Mock
    private LocationAccessPointRepository repository;
    @Mock
    private LocationRepository locationRepository;
    @Mock
    private AuditLogService auditLogService;

    private LocationAccessPointService service;

    private final UUID locationId = UUID.randomUUID();
    private Location location;

    @BeforeEach
    void setUp() {
        service = new LocationAccessPointService(repository, locationRepository, auditLogService);

        location = new Location();
        location.setLocationId(locationId);
        location.setName("Sân bay Quốc tế Tân Sơn Nhất (SGN)");
        location.setCountryCode("VN");
        location.setLatitude(new BigDecimal("10.818800"));
        location.setLongitude(new BigDecimal("106.652000"));
    }

    @Test
    @DisplayName("Tạo điểm tiếp cận mới thành công với trạng thái UNVERIFIED")
    void createAccessPointSuccess() {
        when(locationRepository.findById(locationId)).thenReturn(Optional.of(location));
        when(repository.existsByLocationIdAndNameIgnoreCase(eq(locationId), anyString())).thenReturn(false);
        when(repository.save(any(LocationAccessPoint.class))).thenAnswer(inv -> {
            LocationAccessPoint ap = inv.getArgument(0);
            ap.setAccessPointId(UUID.randomUUID());
            return ap;
        });

        LocationAccessPointDto.Request req = new LocationAccessPointDto.Request(
                "Cổng ga hàng hóa TCS số 1",
                "CARGO_GATE",
                new BigDecimal("10.814250"),
                new BigDecimal("106.662800"),
                "VN",
                "Airport Chart",
                "Cổng tiếp nhận hàng hóa chuyên dụng"
        );

        UUID userId = UUID.randomUUID();
        LocationAccessPointDto.Response resp = service.create(locationId, req, userId, "Dang Van Nam", "127.0.0.1");

        assertThat(resp).isNotNull();
        assertThat(resp.name()).isEqualTo("Cổng ga hàng hóa TCS số 1");
        assertThat(resp.type()).isEqualTo("CARGO_GATE");
        assertThat(resp.verificationStatus()).isEqualTo("UNVERIFIED");
        assertThat(resp.locationName()).isEqualTo("Sân bay Quốc tế Tân Sơn Nhất (SGN)");

        verify(auditLogService, times(1)).record(eq(userId), eq("ACCESS_POINT_CREATED"), anyString(), anyString());
    }

    @Test
    @DisplayName("Từ chối tạo điểm tiếp cận nếu tọa độ ngoài phạm vi hợp lệ")
    void rejectInvalidCoordinates() {
        when(locationRepository.findById(locationId)).thenReturn(Optional.of(location));

        LocationAccessPointDto.Request invalidLat = new LocationAccessPointDto.Request(
                "Cổng lỗi", "MAIN_GATE", new BigDecimal("95.00"), new BigDecimal("106.00"), null, null, null
        );

        assertThatThrownBy(() -> service.create(locationId, invalidLat, UUID.randomUUID(), "Nam", "127.0.0.1"))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Vĩ độ (latitude) phải nằm trong khoảng từ -90 đến 90");

        LocationAccessPointDto.Request invalidLng = new LocationAccessPointDto.Request(
                "Cổng lỗi", "MAIN_GATE", new BigDecimal("10.00"), new BigDecimal("-185.00"), null, null, null
        );

        assertThatThrownBy(() -> service.create(locationId, invalidLng, UUID.randomUUID(), "Nam", "127.0.0.1"))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Kinh độ (longitude) phải nằm trong khoảng từ -180 đến 180");
    }

    @Test
    @DisplayName("Ngăn chặn tạo cổng trùng tên trên cùng một địa điểm")
    void preventDuplicateGateNamesOnSameLocation() {
        when(locationRepository.findById(locationId)).thenReturn(Optional.of(location));
        when(repository.existsByLocationIdAndNameIgnoreCase(locationId, "Cổng số 1")).thenReturn(true);

        LocationAccessPointDto.Request req = new LocationAccessPointDto.Request(
                "Cổng số 1", "MAIN_GATE", new BigDecimal("10.81"), new BigDecimal("106.66"), null, null, null
        );

        assertThatThrownBy(() -> service.create(locationId, req, UUID.randomUUID(), "Nam", "127.0.0.1"))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("status", HttpStatus.CONFLICT)
                .hasMessageContaining("đã tồn tại trên địa điểm này");
    }

    @Test
    @DisplayName("Quy trình xác minh và hủy xác minh điểm tiếp cận")
    void verifyAndUnverifyAccessPoint() {
        UUID gateId = UUID.randomUUID();
        LocationAccessPoint gate = new LocationAccessPoint();
        gate.setAccessPointId(gateId);
        gate.setLocationId(locationId);
        gate.setName("Cổng số 2");
        gate.setType("LIVE_ANIMAL_GATE");
        gate.setLatitude(new BigDecimal("10.815"));
        gate.setLongitude(new BigDecimal("106.664"));
        gate.setVerificationStatus("UNVERIFIED");

        when(locationRepository.findById(locationId)).thenReturn(Optional.of(location));
        when(repository.findByLocationIdAndAccessPointId(locationId, gateId)).thenReturn(Optional.of(gate));
        when(repository.save(any(LocationAccessPoint.class))).thenAnswer(i -> i.getArgument(0));

        UUID verifierId = UUID.randomUUID();
        // 1. Xác minh
        LocationAccessPointDto.Response verifiedResp = service.verify(
                locationId, gateId,
                new LocationAccessPointDto.VerifyRequest(true, "Đã khảo sát thực địa bằng GPS máy đo Leica"),
                verifierId, "Trần Thị Hoa (Manager)", "127.0.0.1"
        );

        assertThat(verifiedResp.verificationStatus()).isEqualTo("VERIFIED");
        assertThat(verifiedResp.verifiedBy()).isEqualTo("Trần Thị Hoa (Manager)");
        assertThat(verifiedResp.verifiedAt()).isNotNull();

        verify(auditLogService, times(1)).record(eq(verifierId), eq("ACCESS_POINT_VERIFIED"), anyString(), anyString());

        // 2. Thu hồi xác minh
        LocationAccessPointDto.Response unverifiedResp = service.verify(
                locationId, gateId,
                new LocationAccessPointDto.VerifyRequest(false, "Cổng đang sửa chữa đường dây điện tĩnh không"),
                verifierId, "Trần Thị Hoa (Manager)", "127.0.0.1"
        );

        assertThat(unverifiedResp.verificationStatus()).isEqualTo("UNVERIFIED");
        assertThat(unverifiedResp.verifiedBy()).isNull();
        assertThat(unverifiedResp.verifiedAt()).isNull();

        verify(auditLogService, times(1)).record(eq(verifierId), eq("ACCESS_POINT_UNVERIFIED"), anyString(), anyString());
    }
}
