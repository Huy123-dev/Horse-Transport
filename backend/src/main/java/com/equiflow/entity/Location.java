package com.equiflow.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.UUID;

@Entity
@Table(name = "locations")
@Getter
@Setter
public class Location {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "location_id")
    private UUID locationId;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(nullable = false, length = 50)
    private String type;

    @Column(nullable = false, precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(nullable = false, precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "capacity")
    private Integer capacity;

    @Column(name = "contact_info")
    private String contactInfo;

    @Column(name = "country_code", nullable = false, length = 3)
    private String countryCode;

    @Column(name = "location_code", length = 50)
    private String locationCode;

    @Column(name = "name_en", length = 150)
    private String nameEn;

    @Column(name = "country", length = 100)
    private String country;

    @Column(name = "city", length = 100)
    private String city;

    @Column(name = "address", length = 500)
    private String address;

    @Column(name = "description", columnDefinition = "NVARCHAR(MAX)")
    private String description;

    @Column(name = "usage_purpose", columnDefinition = "NVARCHAR(MAX)")
    private String usagePurpose;

    @Column(name = "route_role", length = 50)
    private String routeRole;

    @Column(name = "allowed_operations", columnDefinition = "NVARCHAR(MAX)")
    private String allowedOperations;

    @Column(name = "horse_handling_capability", length = 50)
    private String horseHandlingCapability;

    @Column(name = "quarantine_requirements", columnDefinition = "NVARCHAR(MAX)")
    private String quarantineRequirements;

    @Column(name = "status", length = 50)
    private String status = "ACTIVE";

    @Column(name = "is_demo")
    private Boolean isDemo = false;

    @Column(name = "is_core_catalog")
    private Boolean isCoreCatalog = true;

    @Column(name = "parent_location_id")
    private UUID parentLocationId;

    @Column(name = "reference_source", length = 500)
    private String referenceSource;
}
