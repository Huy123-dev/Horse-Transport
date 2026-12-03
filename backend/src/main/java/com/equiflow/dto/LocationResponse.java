package com.equiflow.dto;

import java.math.BigDecimal;
import java.util.UUID;

public record LocationResponse(
        UUID locationId,
        String name,
        String type,
        BigDecimal latitude,
        BigDecimal longitude,
        Integer capacity,
        String contactInfo,
        String countryCode,
        String locationCode,
        String nameEn,
        String country,
        String city,
        String address,
        String description,
        String usagePurpose,
        String routeRole,
        String allowedOperations,
        String horseHandlingCapability,
        String quarantineRequirements,
        String status,
        Boolean isDemo,
        String referenceSource,
        Boolean isCoreCatalog,
        UUID parentLocationId
) {
    public LocationResponse(
            UUID locationId,
            String name,
            String type,
            BigDecimal latitude,
            BigDecimal longitude,
            Integer capacity,
            String contactInfo,
            String countryCode
    ) {
        this(
                locationId, name, type, latitude, longitude, capacity, contactInfo, countryCode,
                null, null, null, null, null, null, null, null, null, null, null, "ACTIVE", false, null, true, null
        );
    }
}
