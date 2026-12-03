package com.equiflow.dto;

import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.util.UUID;

public final class TransportAssetDto {

    private TransportAssetDto() {}

    /** Body dùng chung cho POST và PUT. status: AVAILABLE | IN_USE | MAINTENANCE (mặc định AVAILABLE). */
    public record Request(
            @NotBlank(message = "Vui lòng nhập tên phương tiện") @Size(max = 100, message = "Tên tối đa 100 ký tự") String name,
            @NotBlank(message = "Vui lòng nhập loại phương tiện (ví dụ TRUCK, HORSEBOX, TRAILER, TRACTOR_TRAILER, AIR_CONTAINER, FLIGHT_SLOT)")
            @Size(max = 50, message = "Loại phương tiện tối đa 50 ký tự") String type,
            @NotNull(message = "Vui lòng nhập sức chứa") @Min(value = 1, message = "Sức chứa phải từ 1 con trở lên") Integer capacity,
            UUID ownerPartnerId,
            String status,

            // ===== Phase 1 - Technical Profile Extensions =====
            String licensePlate,
            String make,
            String model,
            Integer yearOfManufacture,
            String vehicleType,
            BigDecimal overallLengthM,
            BigDecimal overallWidthM,
            BigDecimal overallHeightM,
            BigDecimal curbWeightKg,
            BigDecimal gvwrKg,
            BigDecimal maxPayloadKg,
            Integer axleCount,
            BigDecimal maxAxleLoadKg,
            Integer horseCapacity,
            Integer horseCompartments,
            BigDecimal maxHorseWeightKg,
            Boolean hasVentilation,
            Boolean hasTrailer,
            String trailerConfigStatus,
            BigDecimal tractorLengthM,
            BigDecimal trailerLengthM,
            String dataQualityStatus,
            String technicalNotes
    ) {
        // Constructor tương thích ngược cho các unit test hoặc caller cũ
        public Request(String name, String type, Integer capacity, UUID ownerPartnerId, String status) {
            this(name, type, capacity, ownerPartnerId, status,
                    null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null);
        }
    }

    public record Response(
            UUID assetId,
            String name,
            String type,
            Integer capacity,
            UUID ownerPartnerId,
            String ownerPartnerName,
            String status,

            // ===== Phase 1 - Technical Profile Extensions =====
            String licensePlate,
            String make,
            String model,
            Integer yearOfManufacture,
            String vehicleType,
            BigDecimal overallLengthM,
            BigDecimal overallWidthM,
            BigDecimal overallHeightM,
            BigDecimal curbWeightKg,
            BigDecimal gvwrKg,
            BigDecimal maxPayloadKg,
            Integer axleCount,
            BigDecimal maxAxleLoadKg,
            Integer horseCapacity,
            Integer horseCompartments,
            BigDecimal maxHorseWeightKg,
            Boolean hasVentilation,
            Boolean hasTrailer,
            String trailerConfigStatus,
            BigDecimal tractorLengthM,
            BigDecimal trailerLengthM,
            String dataQualityStatus,
            String technicalNotes
    ) {
        // Constructor tương thích ngược
        public Response(UUID assetId, String name, String type, Integer capacity, UUID ownerPartnerId, String ownerPartnerName, String status) {
            this(assetId, name, type, capacity, ownerPartnerId, ownerPartnerName, status,
                    null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, "INCOMPLETE", null);
        }
    }
}
