package com.equiflow.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * Tự động đồng bộ schema và dữ liệu mẫu cho Giai đoạn 1:
 * - Hồ sơ kỹ thuật phương tiện (transport_assets)
 * - Điểm tiếp cận/cổng ra vào địa điểm (location_access_points)
 * Hỗ trợ cả SQL Server 2022 (production) và H2 In-Memory (unit tests).
 */
@Component
public class VehicleAndLocationAccessSchemaInitializer {

    private static final Logger log = LoggerFactory.getLogger(VehicleAndLocationAccessSchemaInitializer.class);
    private final JdbcTemplate jdbcTemplate;

    public VehicleAndLocationAccessSchemaInitializer(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @EventListener(ApplicationReadyEvent.class)
    @Order(Ordered.HIGHEST_PRECEDENCE + 4)
    public void initPhase1SchemaAndSeedData() {
        ensureAssetColumns();
        ensureAccessPointsTable();
        seedAccessPoints();
        enrichDemoVehicleProfiles();
    }

    private void ensureAssetColumns() {
        String[] mssql = {
                "IF COL_LENGTH('dbo.transport_assets', 'license_plate') IS NULL ALTER TABLE dbo.transport_assets ADD license_plate NVARCHAR(50) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'make') IS NULL ALTER TABLE dbo.transport_assets ADD make NVARCHAR(100) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'model') IS NULL ALTER TABLE dbo.transport_assets ADD model NVARCHAR(100) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'year_of_manufacture') IS NULL ALTER TABLE dbo.transport_assets ADD year_of_manufacture INT NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'vehicle_type') IS NULL ALTER TABLE dbo.transport_assets ADD vehicle_type VARCHAR(50) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'overall_length_m') IS NULL ALTER TABLE dbo.transport_assets ADD overall_length_m DECIMAL(6, 2) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'overall_width_m') IS NULL ALTER TABLE dbo.transport_assets ADD overall_width_m DECIMAL(6, 2) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'overall_height_m') IS NULL ALTER TABLE dbo.transport_assets ADD overall_height_m DECIMAL(6, 2) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'curb_weight_kg') IS NULL ALTER TABLE dbo.transport_assets ADD curb_weight_kg DECIMAL(10, 2) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'gvwr_kg') IS NULL ALTER TABLE dbo.transport_assets ADD gvwr_kg DECIMAL(10, 2) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'max_payload_kg') IS NULL ALTER TABLE dbo.transport_assets ADD max_payload_kg DECIMAL(10, 2) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'axle_count') IS NULL ALTER TABLE dbo.transport_assets ADD axle_count INT NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'max_axle_load_kg') IS NULL ALTER TABLE dbo.transport_assets ADD max_axle_load_kg DECIMAL(10, 2) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'horse_capacity') IS NULL ALTER TABLE dbo.transport_assets ADD horse_capacity INT NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'horse_compartments') IS NULL ALTER TABLE dbo.transport_assets ADD horse_compartments INT NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'max_horse_weight_kg') IS NULL ALTER TABLE dbo.transport_assets ADD max_horse_weight_kg DECIMAL(10, 2) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'has_ventilation') IS NULL ALTER TABLE dbo.transport_assets ADD has_ventilation BIT NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'has_trailer') IS NULL ALTER TABLE dbo.transport_assets ADD has_trailer BIT NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'trailer_config_status') IS NULL ALTER TABLE dbo.transport_assets ADD trailer_config_status NVARCHAR(100) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'tractor_length_m') IS NULL ALTER TABLE dbo.transport_assets ADD tractor_length_m DECIMAL(6, 2) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'trailer_length_m') IS NULL ALTER TABLE dbo.transport_assets ADD trailer_length_m DECIMAL(6, 2) NULL;",
                "IF COL_LENGTH('dbo.transport_assets', 'data_quality_status') IS NULL ALTER TABLE dbo.transport_assets ADD data_quality_status VARCHAR(30) NOT NULL CONSTRAINT DF_ta_quality DEFAULT 'INCOMPLETE';",
                "IF COL_LENGTH('dbo.transport_assets', 'technical_notes') IS NULL ALTER TABLE dbo.transport_assets ADD technical_notes NVARCHAR(MAX) NULL;"
        };

        for (String sql : mssql) {
            try {
                jdbcTemplate.execute(sql);
            } catch (Exception ex) {
                log.debug("MSSQL asset column init: {}", ex.getMessage());
            }
        }

        // H2 fallback for tests
        String[] generic = {
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS license_plate VARCHAR(50)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS make VARCHAR(100)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS model VARCHAR(100)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS year_of_manufacture INT",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS vehicle_type VARCHAR(50)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS overall_length_m DECIMAL(6, 2)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS overall_width_m DECIMAL(6, 2)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS overall_height_m DECIMAL(6, 2)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS curb_weight_kg DECIMAL(10, 2)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS gvwr_kg DECIMAL(10, 2)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS max_payload_kg DECIMAL(10, 2)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS axle_count INT",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS max_axle_load_kg DECIMAL(10, 2)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS horse_capacity INT",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS horse_compartments INT",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS max_horse_weight_kg DECIMAL(10, 2)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS has_ventilation BOOLEAN",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS has_trailer BOOLEAN",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS trailer_config_status VARCHAR(100)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS tractor_length_m DECIMAL(6, 2)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS trailer_length_m DECIMAL(6, 2)",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS data_quality_status VARCHAR(30) DEFAULT 'INCOMPLETE'",
                "ALTER TABLE transport_assets ADD COLUMN IF NOT EXISTS technical_notes CLOB"
        };
        for (String sql : generic) {
            try {
                jdbcTemplate.execute(sql);
            } catch (Exception ex) {
                log.debug("Generic asset column init: {}", ex.getMessage());
            }
        }
    }

    private void ensureAccessPointsTable() {
        String mssqlTable = """
                IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'location_access_points')
                BEGIN
                    CREATE TABLE dbo.location_access_points (
                        access_point_id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
                        location_id UNIQUEIDENTIFIER NOT NULL,
                        name NVARCHAR(150) NOT NULL,
                        type VARCHAR(50) NOT NULL,
                        latitude DECIMAL(9, 6) NOT NULL,
                        longitude DECIMAL(9, 6) NOT NULL,
                        country_code VARCHAR(3) NULL,
                        data_source NVARCHAR(100) NOT NULL DEFAULT 'MANUAL',
                        verification_status VARCHAR(30) NOT NULL DEFAULT 'UNVERIFIED',
                        verified_by NVARCHAR(100) NULL,
                        verified_by_user_id UNIQUEIDENTIFIER NULL,
                        verified_at DATETIME2 NULL,
                        notes NVARCHAR(MAX) NULL,
                        created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
                        updated_at DATETIME2 NOT NULL DEFAULT GETDATE(),
                        CONSTRAINT FK_location_access_points_location FOREIGN KEY (location_id) REFERENCES dbo.locations(location_id) ON DELETE CASCADE
                    );
                    CREATE INDEX IX_location_access_points_location_id ON dbo.location_access_points(location_id);
                    CREATE INDEX IX_location_access_points_status ON dbo.location_access_points(verification_status);
                END
                """;
        try {
            jdbcTemplate.execute(mssqlTable);
        } catch (Exception ex) {
            log.debug("MSSQL access points table init: {}", ex.getMessage());
        }

        // H2 table creation
        String h2Table = """
                CREATE TABLE IF NOT EXISTS location_access_points (
                    access_point_id UUID NOT NULL PRIMARY KEY,
                    location_id UUID NOT NULL,
                    name VARCHAR(150) NOT NULL,
                    type VARCHAR(50) NOT NULL,
                    latitude DECIMAL(9, 6) NOT NULL,
                    longitude DECIMAL(9, 6) NOT NULL,
                    country_code VARCHAR(3),
                    data_source VARCHAR(100) DEFAULT 'MANUAL',
                    verification_status VARCHAR(30) DEFAULT 'UNVERIFIED',
                    verified_by VARCHAR(100),
                    verified_by_user_id UUID,
                    verified_at TIMESTAMP,
                    notes CLOB,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """;
        try {
            jdbcTemplate.execute(h2Table);
        } catch (Exception ex) {
            log.debug("H2 access points table init: {}", ex.getMessage());
        }
    }

    private UUID findLocationId(String locationCode, String altCode, String nameKeyword, UUID fallback) {
        try {
            var list = jdbcTemplate.queryForList(
                    "SELECT location_id FROM dbo.locations WHERE location_code = ? OR code = ? OR name LIKE ? ORDER BY location_id",
                    UUID.class, locationCode, altCode, "%" + nameKeyword + "%"
            );
            if (!list.isEmpty()) {
                return list.get(0);
            }
        } catch (Exception ex) {
            log.debug("findLocationId fallback for {}: {}", locationCode, ex.getMessage());
        }
        return fallback;
    }

    private void seedAccessPoints() {
        UUID sgnId = findLocationId("LOC-AIR-SGN", "VN-SGN", "Tân Sơn Nhất", UUID.fromString("b2000000-0000-0000-0000-000000000009"));
        UUID nrtId = findLocationId("LOC-AIR-NRT", "JP-NRT", "Narita", UUID.fromString("b2000000-0000-0000-0000-000000000001"));
        UUID hkgId = findLocationId("LOC-AIR-HKG", "HK-HKG", "Hong Kong", UUID.fromString("b2000000-0000-0000-0000-000000000003"));
        UUID catLaiId = findLocationId("LOC-PORT-CATLAI", "VN-CLT", "Cát Lái", UUID.fromString("b2000000-0000-0000-0000-000000000011"));

        // 1. Sân bay Tân Sơn Nhất (SGN): Cổng hàng hóa số 1 (TCS Cargo Terminal) & Cổng kiểm dịch động vật sống
        seedGateIfNotExists(
                sgnId,
                "Cổng ga hàng hóa Tân Sơn Nhất (TCS Cargo Gate)",
                "CARGO_GATE",
                new BigDecimal("10.814250"),
                new BigDecimal("106.662800"),
                "VN",
                "Official Airport Chart / Field Survey",
                "VERIFIED",
                "Đặng Văn Nam (Fleet Coordinator)",
                "Cổng số 46 Hậu Giang, P.4, Tân Bình dành cho xe tải chuyên dụng vào ga hàng hóa TCS; đường xe rộng 8m."
        );
        seedGateIfNotExists(
                sgnId,
                "Cổng tiếp nhận động vật sống & kiểm dịch sân bay SGN",
                "LIVE_ANIMAL_GATE",
                new BigDecimal("10.815600"),
                new BigDecimal("106.664100"),
                "VN",
                "Field Survey / Vet Department VI",
                "VERIFIED",
                "Ngô Thị Mai (Specialist)",
                "Lối vào sát khu cách ly thú y ga quốc tế, có cầu dẫn dốc cho xe hạ bửng dỡ ngựa."
        );
        seedGateIfNotExists(
                sgnId,
                "Cổng phụ bảo trì & tiếp nhiên liệu SGN",
                "SERVICE_GATE",
                new BigDecimal("10.818900"),
                new BigDecimal("106.657500"),
                "VN",
                "OSM Gateways",
                "UNVERIFIED",
                null,
                "Tọa độ từ bản đồ OSM, chưa kiểm tra chiều cao tĩnh không cho xe chuyên dụng."
        );

        // 2. Sân bay Narita (NRT): Cổng hàng hóa Nam & Cổng kiểm dịch động vật AQS
        seedGateIfNotExists(
                nrtId,
                "Narita South Cargo Gate (Cổng hàng hóa Nam)",
                "CARGO_GATE",
                new BigDecimal("35.764500"),
                new BigDecimal("140.386200"),
                "JP",
                "NAA Official Cargo Port Map",
                "VERIFIED",
                "Trần Thị Hoa (Logistics Manager)",
                "Cổng kiểm soát an ninh xe tải vào cụm hàng hóa số 2 sân bay Narita."
        );
        seedGateIfNotExists(
                nrtId,
                "Narita Animal Quarantine Station Gate (Cổng kiểm dịch thú y NRT)",
                "LIVE_ANIMAL_GATE",
                new BigDecimal("35.768100"),
                new BigDecimal("140.391500"),
                "JP",
                "MAFF Japan Animal Quarantine Service",
                "VERIFIED",
                "Ngô Thị Mai (Specialist)",
                "Lối vào cơ sở kiểm dịch động vật sống MAFF, hỗ trợ kiểm dịch xuất nhập khẩu ngựa đua."
        );

        // 3. Hong Kong International Airport (HKG): SuperTerminal 1 & Live Animal Gate
        seedGateIfNotExists(
                hkgId,
                "Hactl SuperTerminal 1 Vehicle Gate",
                "VEHICLE_GATE",
                new BigDecimal("22.308200"),
                new BigDecimal("113.935100"),
                "HK",
                "Hactl Cargo Map",
                "VERIFIED",
                "Trần Thị Hoa (Logistics Manager)",
                "Lối vào làn xe tải nặng khu tổ hợp hàng hóa SuperTerminal 1."
        );
        seedGateIfNotExists(
                hkgId,
                "HKG Live Animal Staging Area Gate",
                "LIVE_ANIMAL_GATE",
                new BigDecimal("22.311500"),
                new BigDecimal("113.938800"),
                "HK",
                "AFCD Hong Kong",
                "UNVERIFIED",
                null,
                "Lối tiếp cận khu vực tập kết ngựa đua trung chuyển đi trường đua Sha Tin; chờ xác nhận thời gian mở cổng."
        );

        // 4. Cảng Cát Lái (Cat Lai Port)
        seedGateIfNotExists(
                catLaiId,
                "Cổng B - Cảng Cát Lái (Làn xe tải nặng)",
                "VEHICLE_GATE",
                new BigDecimal("10.763500"),
                new BigDecimal("106.792800"),
                "VN",
                "Saigon Newport Authority",
                "VERIFIED",
                "Đặng Văn Nam (Fleet Coordinator)",
                "Cổng B đường Nguyễn Thị Định, làn ưu tiên xe chuyên dụng chở động vật sống."
        );
    }

    private void seedGateIfNotExists(UUID locationId, String name, String type,
                                    BigDecimal lat, BigDecimal lng, String countryCode,
                                    String dataSource, String status, String verifiedBy, String notes) {
        try {
            Integer count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM location_access_points WHERE location_id = ? AND LOWER(name) = LOWER(?)",
                    Integer.class, locationId, name
            );
            if (count != null && count > 0) return;

            jdbcTemplate.update(
                    "INSERT INTO location_access_points (access_point_id, location_id, name, type, latitude, longitude, country_code, data_source, verification_status, verified_by, verified_at, notes, created_at, updated_at) " +
                            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    UUID.randomUUID(), locationId, name, type, lat, lng, countryCode, dataSource, status,
                    verifiedBy, "VERIFIED".equals(status) ? java.time.LocalDateTime.now() : null, notes,
                    java.time.LocalDateTime.now(), java.time.LocalDateTime.now()
            );
        } catch (Exception ex) {
            log.debug("Seed gate fallback/error: {}", ex.getMessage());
        }
    }

    private void enrichDemoVehicleProfiles() {
        try {
            // Cập nhật cấu hình xe tải 501
            jdbcTemplate.update("""
                    UPDATE transport_assets
                    SET license_plate = '51D-892.44',
                        make = 'Hino',
                        model = '500 Series FL8J',
                        year_of_manufacture = 2021,
                        vehicle_type = 'HORSEBOX',
                        overall_length_m = 9.85,
                        overall_width_m = 2.50,
                        overall_height_m = 3.75,
                        curb_weight_kg = 7500.00,
                        gvwr_kg = 15000.00,
                        max_payload_kg = 7500.00,
                        axle_count = 3,
                        max_axle_load_kg = 10000.00,
                        horse_capacity = 2,
                        horse_compartments = 2,
                        max_horse_weight_kg = 1600.00,
                        has_ventilation = 1,
                        has_trailer = 0,
                        trailer_config_status = 'NONE',
                        data_quality_status = 'READY_FOR_ROUTING',
                        technical_notes = N'Xe chuyên dụng đóng thùng nhôm cách nhiệt 2 khoang, camera giám sát và quạt thông gió chủ động.'
                    WHERE name LIKE '%501%'
                    """);

            // Cập nhật cấu hình xe tải chuyên dụng 502
            jdbcTemplate.update("""
                    UPDATE transport_assets
                    SET license_plate = '51F-631.78',
                        make = 'Mercedes-Benz',
                        model = 'Actros 2645',
                        year_of_manufacture = 2022,
                        vehicle_type = 'HORSEBOX',
                        overall_length_m = 11.20,
                        overall_width_m = 2.55,
                        overall_height_m = 3.90,
                        curb_weight_kg = 11200.00,
                        gvwr_kg = 24000.00,
                        max_payload_kg = 12800.00,
                        axle_count = 3,
                        max_axle_load_kg = 11500.00,
                        horse_capacity = 4,
                        horse_compartments = 4,
                        max_horse_weight_kg = 3200.00,
                        has_ventilation = 1,
                        has_trailer = 0,
                        trailer_config_status = 'NONE',
                        data_quality_status = 'READY_FOR_ROUTING',
                        technical_notes = N'Xe vận chuyển ngựa đua 4 khoang chuẩn quốc tế FEIF, giảm xóc bóng hơi Air Suspension.'
                    WHERE name LIKE '%502%'
                    """);
        } catch (Exception ex) {
            log.debug("Enrich demo vehicle profiles fallback: {}", ex.getMessage());
        }
    }
}
