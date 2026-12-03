package com.equiflow.dto;

import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

public final class LocationAccessPointDto {

    private LocationAccessPointDto() {}

    public record Request(
            @NotBlank(message = "Vui lòng nhập tên điểm tiếp cận/cổng")
            @Size(max = 150, message = "Tên cổng tối đa 150 ký tự")
            String name,

            @NotBlank(message = "Vui lòng chọn loại cổng (ví dụ MAIN_GATE, VEHICLE_GATE, CARGO_GATE, LIVE_ANIMAL_GATE, SERVICE_GATE, OTHER)")
            @Size(max = 50, message = "Loại cổng tối đa 50 ký tự")
            String type,

            @NotNull(message = "Vui lòng nhập vĩ độ (latitude)")
            @DecimalMin(value = "-90.0", message = "Vĩ độ tối thiểu là -90")
            @DecimalMax(value = "90.0", message = "Vĩ độ tối đa là 90")
            BigDecimal latitude,

            @NotNull(message = "Vui lòng nhập kinh độ (longitude)")
            @DecimalMin(value = "-180.0", message = "Kinh độ tối thiểu là -180")
            @DecimalMax(value = "180.0", message = "Kinh độ tối đa là 180")
            BigDecimal longitude,

            @Size(max = 3, message = "Mã quốc gia tối đa 3 ký tự")
            String countryCode,

            @Size(max = 100, message = "Nguồn dữ liệu tối đa 100 ký tự")
            String dataSource,

            String notes
    ) {}

    public record VerifyRequest(
            @NotNull(message = "Vui lòng chỉ định trạng thái xác minh")
            Boolean verified,
            String notes
    ) {}

    public record Response(
            UUID accessPointId,
            UUID locationId,
            String locationName,
            String name,
            String type,
            BigDecimal latitude,
            BigDecimal longitude,
            String countryCode,
            String dataSource,
            String verificationStatus,
            String verifiedBy,
            UUID verifiedByUserId,
            LocalDateTime verifiedAt,
            String notes,
            LocalDateTime createdAt,
            LocalDateTime updatedAt
    ) {}
}
