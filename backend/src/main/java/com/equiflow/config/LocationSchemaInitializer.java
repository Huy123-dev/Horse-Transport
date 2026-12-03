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
import java.util.List;
import java.util.UUID;

/**
 * Tự động kiểm tra và đồng bộ cấu trúc bảng dbo.locations,
 * duy trì danh mục 28 ĐỊA ĐIỂM CỐT LÕI (CORE CATALOG) chuẩn hóa
 * thuộc 6 thị trường (Việt Nam, Nhật Bản, Hong Kong, Hàn Quốc, Malaysia, Thái Lan).
 * Chỉ gồm 3 loại: AIRPORT, QUARANTINE_FACILITY, RACECOURSE.
 * Toàn bộ có is_core_catalog = 1, is_demo = 0.
 * Idempotent: chạy an toàn, không tạo bản ghi trùng lặp mã location_code.
 */
@Component
public class LocationSchemaInitializer {

    private static final Logger log = LoggerFactory.getLogger(LocationSchemaInitializer.class);
    private final JdbcTemplate jdbcTemplate;

    public LocationSchemaInitializer(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    private record SeedLocation(
            UUID id,
            String code,
            String name,
            String nameEn,
            String type,
            String country,
            String countryCode,
            String city,
            String description,
            String usagePurpose,
            String referenceSource,
            String horseHandlingCapability,
            String status,
            boolean isDemo,
            boolean isCoreCatalog,
            BigDecimal latitude,
            BigDecimal longitude,
            String address,
            String parentCode
    ) {
        public SeedLocation(
                UUID id, String code, String name, String nameEn, String type,
                String country, String countryCode, String city, String description,
                String usagePurpose, String referenceSource, String horseHandlingCapability,
                String status, boolean isDemo, boolean isCoreCatalog,
                BigDecimal latitude, BigDecimal longitude, String address
        ) {
            this(id, code, name, nameEn, type, country, countryCode, city, description,
                 usagePurpose, referenceSource, horseHandlingCapability, status, isDemo,
                 isCoreCatalog, latitude, longitude, address, null);
        }
    }

    @EventListener(ApplicationReadyEvent.class)
    @Order(Ordered.HIGHEST_PRECEDENCE + 3)
    public void ensureLocationsSchemaAndData() {
        ensureSchemaColumns();
        seedLocationsCatalog();
    }

    private void ensureSchemaColumns() {
        String[] mssqlStatements = {
                "IF COL_LENGTH('dbo.locations', 'address') IS NULL ALTER TABLE dbo.locations ADD address NVARCHAR(500) NULL;",
                "IF COL_LENGTH('dbo.locations', 'location_code') IS NULL ALTER TABLE dbo.locations ADD location_code VARCHAR(50) NULL;",
                "IF COL_LENGTH('dbo.locations', 'name_en') IS NULL ALTER TABLE dbo.locations ADD name_en NVARCHAR(150) NULL;",
                "IF COL_LENGTH('dbo.locations', 'country') IS NULL ALTER TABLE dbo.locations ADD country NVARCHAR(100) NULL;",
                "IF COL_LENGTH('dbo.locations', 'city') IS NULL ALTER TABLE dbo.locations ADD city NVARCHAR(100) NULL;",
                "IF COL_LENGTH('dbo.locations', 'description') IS NULL ALTER TABLE dbo.locations ADD description NVARCHAR(MAX) NULL;",
                "IF COL_LENGTH('dbo.locations', 'usage_purpose') IS NULL ALTER TABLE dbo.locations ADD usage_purpose NVARCHAR(MAX) NULL;",
                "IF COL_LENGTH('dbo.locations', 'route_role') IS NULL ALTER TABLE dbo.locations ADD route_role VARCHAR(50) NULL;",
                "IF COL_LENGTH('dbo.locations', 'allowed_operations') IS NULL ALTER TABLE dbo.locations ADD allowed_operations NVARCHAR(MAX) NULL;",
                "IF COL_LENGTH('dbo.locations', 'horse_handling_capability') IS NULL ALTER TABLE dbo.locations ADD horse_handling_capability VARCHAR(50) NULL;",
                "IF COL_LENGTH('dbo.locations', 'quarantine_requirements') IS NULL ALTER TABLE dbo.locations ADD quarantine_requirements NVARCHAR(MAX) NULL;",
                "IF COL_LENGTH('dbo.locations', 'status') IS NULL ALTER TABLE dbo.locations ADD status VARCHAR(50) NOT NULL CONSTRAINT DF_locations_status DEFAULT 'ACTIVE';",
                "IF COL_LENGTH('dbo.locations', 'is_demo') IS NULL ALTER TABLE dbo.locations ADD is_demo BIT NOT NULL CONSTRAINT DF_locations_is_demo DEFAULT 0;",
                "IF COL_LENGTH('dbo.locations', 'is_core_catalog') IS NULL ALTER TABLE dbo.locations ADD is_core_catalog BIT NOT NULL CONSTRAINT DF_locations_is_core_catalog DEFAULT 1;",
                "IF COL_LENGTH('dbo.locations', 'parent_location_id') IS NULL ALTER TABLE dbo.locations ADD parent_location_id UNIQUEIDENTIFIER NULL;",
                "IF COL_LENGTH('dbo.locations', 'reference_source') IS NULL ALTER TABLE dbo.locations ADD reference_source NVARCHAR(500) NULL;"
        };

        for (String sql : mssqlStatements) {
            try {
                jdbcTemplate.execute(sql);
            } catch (Exception ex) {
                log.debug("MSSQL column init statement fallback/error: {}", ex.getMessage());
            }
        }

        // H2 / generic fallback
        String[] genericStatements = {
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS address VARCHAR(500)",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS location_code VARCHAR(50)",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS name_en VARCHAR(150)",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS country VARCHAR(100)",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS city VARCHAR(100)",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS description CLOB",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS usage_purpose CLOB",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS route_role VARCHAR(50)",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS allowed_operations CLOB",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS horse_handling_capability VARCHAR(50)",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS quarantine_requirements CLOB",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'ACTIVE'",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS is_demo BOOLEAN DEFAULT FALSE",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS is_core_catalog BOOLEAN DEFAULT TRUE",
                "ALTER TABLE locations ADD COLUMN IF NOT EXISTS reference_source VARCHAR(500)"
        };

        for (String sql : genericStatements) {
            try {
                jdbcTemplate.execute(sql);
            } catch (Exception ignored) {
            }
        }
    }

    private void seedLocationsCatalog() {
        List<SeedLocation> items = buildCatalog();
        log.info("Bắt đầu đồng bộ danh mục {} địa điểm cốt lõi (Core Catalog) EQUIDELI...", items.size());

        int updatedCount = 0;
        int insertedCount = 0;

        for (SeedLocation loc : items) {
            try {
                Integer byCode = queryCount(
                        "SELECT COUNT(*) FROM dbo.locations WHERE location_code = ?",
                        "SELECT COUNT(*) FROM locations WHERE location_code = ?",
                        loc.code()
                );
                if (byCode != null && byCode > 0) {
                    executeUpsert(
                            """
                            UPDATE dbo.locations SET
                                name = ?, name_en = ?, type = ?, country = ?, country_code = ?, city = ?,
                                description = ?, usage_purpose = ?, reference_source = ?, horse_handling_capability = ?,
                                status = ?, is_demo = ?, is_core_catalog = ?, latitude = ?, longitude = ?, address = ?
                            WHERE location_code = ?
                            """,
                            loc.name(), loc.nameEn(), loc.type(), loc.country(), loc.countryCode(), loc.city(),
                            loc.description(), loc.usagePurpose(), loc.referenceSource(), loc.horseHandlingCapability(),
                            loc.status(), loc.isDemo(), loc.isCoreCatalog(), loc.latitude(), loc.longitude(), loc.address(),
                            loc.code()
                    );
                    updatedCount++;
                } else {
                    executeUpsert(
                            """
                            INSERT INTO dbo.locations (
                                location_id, location_code, name, name_en, type, country, country_code, city,
                                description, usage_purpose, reference_source, horse_handling_capability,
                                status, is_demo, is_core_catalog, latitude, longitude, address
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            loc.id(), loc.code(), loc.name(), loc.nameEn(), loc.type(), loc.country(), loc.countryCode(), loc.city(),
                            loc.description(), loc.usagePurpose(), loc.referenceSource(), loc.horseHandlingCapability(),
                            loc.status(), loc.isDemo(), loc.isCoreCatalog(), loc.latitude(), loc.longitude(), loc.address()
                    );
                    insertedCount++;
                }
            } catch (Exception ex) {
                log.warn("Lỗi khi đồng bộ địa điểm {} ({}): {}", loc.code(), loc.name(), ex.getMessage());
            }
        }

        // Liên kết cơ sở phụ thuộc (sub-facilities) với địa điểm cha (parent_location_id)
        for (SeedLocation loc : items) {
            if (loc.parentCode() != null && !loc.parentCode().isBlank()) {
                try {
                    executeUpsert(
                            """
                            UPDATE dbo.locations SET parent_location_id = (
                                SELECT TOP 1 location_id FROM dbo.locations WHERE location_code = ?
                            ) WHERE location_code = ?
                            """,
                            loc.parentCode(), loc.code()
                    );
                } catch (Exception ex) {
                    log.debug("Lỗi liên kết parent_location_id cho {} (parent {}): {}", loc.code(), loc.parentCode(), ex.getMessage());
                }
            }
        }

        // Dọn sạch vĩnh viễn các địa điểm cũ và cảng biển (SEAPORT) không thuộc danh mục được phê duyệt
        try {
            jdbcTemplate.execute("DELETE FROM dbo.locations WHERE is_core_catalog = 0 OR type = 'SEAPORT'");
        } catch (Exception ex) {
            try {
                jdbcTemplate.execute("DELETE FROM locations WHERE is_core_catalog = 0 OR type = 'SEAPORT'");
            } catch (Exception ignored) {}
        }

        log.info("Hoàn tất đồng bộ danh mục {} địa điểm EQUIDELI: {} cập nhật, {} thêm mới.", items.size(), updatedCount, insertedCount);
    }

    private Integer queryCount(String mssql, String genericSql, Object param) {
        try {
            return jdbcTemplate.queryForObject(mssql, Integer.class, param);
        } catch (Exception ex) {
            try {
                return jdbcTemplate.queryForObject(genericSql, Integer.class, param);
            } catch (Exception ignored) {
                return 0;
            }
        }
    }

    private void executeUpsert(String mssql, Object... args) {
        try {
            jdbcTemplate.update(mssql, args);
        } catch (Exception ex) {
            String generic = mssql.replace("dbo.", "");
            jdbcTemplate.update(generic, args);
        }
    }

    private static List<SeedLocation> buildCatalog() {
        return List.of(
                // ============================================================
                // 1. VIỆT NAM (VNM) – 3 ĐỊA ĐIỂM (AIRPORT)
                // ============================================================
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000001"),
                        "VN-HAN",
                        "Sân bay Quốc tế Nội Bài", "Noi Bai International Airport",
                        "AIRPORT", "Việt Nam", "VNM", "Hà Nội",
                        "Sân bay quốc tế phục vụ khu vực Hà Nội và miền Bắc Việt Nam.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Website chính thức Cảng hàng không Quốc tế Nội Bài (ACV): https://noibaiairport.vn/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("21.221200"), new BigDecimal("105.807200"),
                        "Phú Minh, Sóc Sơn, Hà Nội, Việt Nam"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000002"),
                        "VN-SGN",
                        "Sân bay Quốc tế Tân Sơn Nhất", "Tan Son Nhat International Airport",
                        "AIRPORT", "Việt Nam", "VNM", "Thành phố Hồ Chí Minh",
                        "Sân bay quốc tế phục vụ Thành phố Hồ Chí Minh và khu vực phía Nam Việt Nam.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Website chính thức Cảng hàng không Quốc tế Tân Sơn Nhất (ACV): https://tansonnhatairport.vn/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("10.818900"), new BigDecimal("106.651900"),
                        "Trường Sơn, Phường 2, Quận Tân Bình, Thành phố Hồ Chí Minh, Việt Nam"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000003"),
                        "VN-DAD",
                        "Sân bay Quốc tế Đà Nẵng", "Da Nang International Airport",
                        "AIRPORT", "Việt Nam", "VNM", "Đà Nẵng",
                        "Sân bay quốc tế phục vụ thành phố Đà Nẵng và khu vực miền Trung Việt Nam.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Website chính thức Cảng hàng không Quốc tế Đà Nẵng (ACV): https://danangairport.vn/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("16.053800"), new BigDecimal("108.199400"),
                        "Nguyễn Văn Linh, Quận Hải Châu, Đà Nẵng, Việt Nam"
                ),

                // ============================================================
                // 2. NHẬT BẢN (JPN) – 9 ĐỊA ĐIỂM (4 AIRPORT + 5 RACECOURSE)
                // ============================================================
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000004"),
                        "JP-NRT",
                        "Sân bay Quốc tế Narita", "Narita International Airport",
                        "AIRPORT", "Nhật Bản", "JPN", "Narita, Chiba",
                        "Sân bay quốc tế chính của khu vực Tokyo, tỉnh Chiba.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Website chính thức Narita International Airport: https://www.narita-airport.jp/en/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("35.764700"), new BigDecimal("140.386300"),
                        "1-1 Furugome, Narita, Chiba 282-0004, Japan"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000005"),
                        "JP-HND",
                        "Sân bay Quốc tế Tokyo Haneda", "Tokyo International Airport (Haneda)",
                        "AIRPORT", "Nhật Bản", "JPN", "Tokyo",
                        "Sân bay quốc tế tại Tokyo.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Website chính thức Tokyo International Airport Haneda: https://tokyo-haneda.com/en/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("35.549400"), new BigDecimal("139.779800"),
                        "3-3-2 Hanedakuko, Ota City, Tokyo 144-0041, Japan"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000006"),
                        "JP-CENTRAIR",
                        "Sân bay Quốc tế Chubu Centrair", "Chubu Centrair International Airport",
                        "AIRPORT", "Nhật Bản", "JPN", "Tokoname, Aichi",
                        "Sân bay quốc tế phục vụ vùng Chubu, Nhật Bản.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Website chính thức Chubu Centrair International Airport: https://www.centrair.jp/en/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("34.858300"), new BigDecimal("136.805300"),
                        "1-1 Centrair, Tokoname, Aichi 479-0881, Japan"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000007"),
                        "JP-KIX",
                        "Sân bay Quốc tế Kansai", "Kansai International Airport",
                        "AIRPORT", "Nhật Bản", "JPN", "Izumisano, Osaka",
                        "Sân bay quốc tế phục vụ khu vực Kansai.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Website chính thức Kansai International Airport: https://www.kansai-airport.or.jp/en/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("34.434700"), new BigDecimal("135.244200"),
                        "1 Senshu-Kuko Kita, Izumisano, Osaka 549-0001, Japan"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000008"),
                        "JP-RACE-TOKYO",
                        "Trường đua Tokyo", "Tokyo Racecourse",
                        "RACECOURSE", "Nhật Bản", "JPN", "Fuchu, Tokyo",
                        "Trường đua ngựa thuộc Japan Racing Association (JRA).",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Japan Racing Association Tokyo: https://www.jra.go.jp/facilities/race/tokyo/access/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("35.662500"), new BigDecimal("139.485300"),
                        "1-1 Hiyoshi-cho, Fuchu-shi, Tokyo 183-0024, Japan"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000009"),
                        "JP-RACE-NAKAYAMA",
                        "Trường đua Nakayama", "Nakayama Racecourse",
                        "RACECOURSE", "Nhật Bản", "JPN", "Funabashi, Chiba",
                        "Trường đua ngựa thuộc JRA tại tỉnh Chiba.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Japan Racing Association Nakayama: https://www.jra.go.jp/facilities/race/nakayama/access/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("35.725800"), new BigDecimal("139.957500"),
                        "1-1-1 Kosaku, Funabashi-shi, Chiba 273-0037, Japan"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000010"),
                        "JP-RACE-KYOTO",
                        "Trường đua Kyoto", "Kyoto Racecourse",
                        "RACECOURSE", "Nhật Bản", "JPN", "Fushimi, Kyoto",
                        "Trường đua ngựa thuộc JRA tại Kyoto.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Japan Racing Association Kyoto: https://jra.jp/facilities/race/kyoto/access/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("34.907500"), new BigDecimal("135.724200"),
                        "32 Yoshijima Watashibajima-cho, Fushimi-ku, Kyoto-shi, Kyoto 612-8265, Japan"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000011"),
                        "JP-RACE-HANSHIN",
                        "Trường đua Hanshin", "Hanshin Racecourse",
                        "RACECOURSE", "Nhật Bản", "JPN", "Takarazuka, Hyogo",
                        "Trường đua ngựa thuộc JRA tại tỉnh Hyogo.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Japan Racing Association Hanshin: https://jra.jp/facilities/race/hanshin/access/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("34.780600"), new BigDecimal("135.360800"),
                        "1-1 Komano-cho, Takarazuka-shi, Hyogo 665-0053, Japan"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000012"),
                        "JP-RACE-CHUKYO",
                        "Trường đua Chukyo", "Chukyo Racecourse",
                        "RACECOURSE", "Nhật Bản", "JPN", "Toyoake, Aichi",
                        "Trường đua ngựa thuộc JRA tại tỉnh Aichi.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Japan Racing Association Chukyo: https://jra.jp/facilities/race/chukyo/access/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("35.066400"), new BigDecimal("136.989200"),
                        "1225 Shikita, Magome-cho, Toyoake-shi, Aichi 470-1132, Japan"
                ),

                // ============================================================
                // 3. HONG KONG (HKG) – 4 ĐỊA ĐIỂM (1 AIRPORT + 1 QUARANTINE + 2 RACECOURSE)
                // ============================================================
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000013"),
                        "HK-HKG",
                        "Sân bay Quốc tế Hong Kong", "Hong Kong International Airport",
                        "AIRPORT", "Hong Kong", "HKG", "Chek Lap Kok",
                        "Sân bay quốc tế của Hong Kong.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Website chính thức Hong Kong International Airport: https://www.hongkongairport.com/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("22.308000"), new BigDecimal("113.918500"),
                        "Chek Lap Kok, Islands District, Hong Kong"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000014"),
                        "HK-HKJC-Q",
                        "Cơ sở kiểm dịch ngựa của Hong Kong Jockey Club", "Hong Kong Jockey Club Sha Tin Quarantine Stables",
                        "QUARANTINE_FACILITY", "Hong Kong", "HKG", "Sha Tin, New Territories",
                        "Khu chuồng kiểm dịch ngựa thuộc Hong Kong Jockey Club, nằm tại khu vực Sha Tin Racecourse. Phải phân biệt địa điểm này với toàn bộ khu trường đua Sha Tin.",
                        "Cơ sở kiểm dịch và lưu giữ ngựa; cần xác minh quy trình tiếp nhận cho từng hành trình.",
                        "HKJC International Racing Quarantine Stables: https://racing.hkjc.com/racing/english/international-racing/pdf/1819HorsemensInfo.pdf",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("22.400300"), new BigDecimal("114.205800"),
                        "Sha Tin Racecourse, 1 Sports Road, Sha Tin, New Territories, Hong Kong"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000015"),
                        "HK-SHA-TIN",
                        "Trường đua Sha Tin", "Sha Tin Racecourse",
                        "RACECOURSE", "Hong Kong", "HKG", "Sha Tin, New Territories",
                        "Trường đua ngựa chính của Hong Kong Jockey Club tại Sha Tin.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Hong Kong Jockey Club Sha Tin: https://member.hkjc.com/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("22.400600"), new BigDecimal("114.204400"),
                        "1 Sports Road, Sha Tin, New Territories, Hong Kong"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000016"),
                        "HK-HAPPY-VALLEY",
                        "Trường đua Happy Valley", "Happy Valley Racecourse",
                        "RACECOURSE", "Hong Kong", "HKG", "Happy Valley, Hong Kong Island",
                        "Trường đua ngựa Happy Valley thuộc Hong Kong Jockey Club.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Hong Kong Jockey Club Happy Valley: https://member.hkjc.com/member/english/about-membership/racecourses-facilities-guide/happy-valley-racecourse.aspx",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("22.272500"), new BigDecimal("114.182200"),
                        "Wong Nai Chung Road, Happy Valley, Hong Kong"
                ),

                // ============================================================
                // 4. HÀN QUỐC (KOR) – 6 ĐỊA ĐIỂM (3 AIRPORT + 3 RACECOURSE)
                // ============================================================
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000017"),
                        "KR-ICN",
                        "Sân bay Quốc tế Incheon", "Incheon International Airport",
                        "AIRPORT", "Hàn Quốc", "KOR", "Incheon",
                        "Sân bay quốc tế chính phục vụ Seoul và khu vực thủ đô Hàn Quốc.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Website chính thức Incheon International Airport: https://www.airport.kr/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("37.460200"), new BigDecimal("126.440700"),
                        "272 Gonghang-ro, Jung-gu, Incheon, Republic of Korea"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000018"),
                        "KR-PUS",
                        "Sân bay Quốc tế Gimhae", "Gimhae International Airport",
                        "AIRPORT", "Hàn Quốc", "KOR", "Gangseo-gu, Busan",
                        "Sân bay phục vụ thành phố Busan và khu vực phía Đông Nam Hàn Quốc.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Korea Airports Corporation Gimhae: https://www.airport.co.kr/gimhaeeng/main.do",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("35.179500"), new BigDecimal("128.938200"),
                        "108 Gonghangjinip-ro, Gangseo-gu, Busan, Republic of Korea"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000019"),
                        "KR-CJU",
                        "Sân bay Quốc tế Jeju", "Jeju International Airport",
                        "AIRPORT", "Hàn Quốc", "KOR", "Jeju-si, Jeju-do",
                        "Sân bay phục vụ đảo Jeju.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Korea Airports Corporation Jeju: https://www.airport.co.kr/jejueng/main.do",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("33.511300"), new BigDecimal("126.493000"),
                        "2 Gonghang-ro, Jeju-si, Jeju-do, Republic of Korea"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000020"),
                        "KR-RACE-SEOUL",
                        "Trường đua Seoul", "Let's Run Park Seoul (Seoul Racecourse)",
                        "RACECOURSE", "Hàn Quốc", "KOR", "Gwacheon, Gyeonggi-do",
                        "Trường đua ngựa Seoul do Korea Racing Authority quản lý.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Korea Racing Authority Seoul: https://www.kra.co.kr/globalEn/contactus/01/contact01.jsp",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("37.447800"), new BigDecimal("127.014200"),
                        "107 Gyeongmagongwon-daero, Gwacheon-si, Gyeonggi-do 13822, Republic of Korea"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000021"),
                        "KR-RACE-BUSAN-GYEONGNAM",
                        "Trường đua Busan-Gyeongnam", "Let's Run Park BusanGyeongnam",
                        "RACECOURSE", "Hàn Quốc", "KOR", "Gangseo-gu, Busan",
                        "Trường đua thuộc Korea Racing Authority, có khu vực đường đua và chuồng ngựa.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Korea Racing Authority BusanGyeongnam: https://www.kra.co.kr/globalEn/park/02/park02.jsp",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("35.153900"), new BigDecimal("128.875600"),
                        "929 Garak-daero, Gangseo-gu, Busan, Republic of Korea"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000022"),
                        "KR-RACE-JEJU",
                        "Trường đua Jeju", "Let's Run Park Jeju",
                        "RACECOURSE", "Hàn Quốc", "KOR", "Aewol-eup, Jeju-si, Jeju-do",
                        "Trường đua Jeju do Korea Racing Authority quản lý, gắn với hoạt động bảo tồn và phát triển ngựa Jeju.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Korea Racing Authority Jeju: https://www.kra.co.kr/globalEn/park/03/park03.jsp",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("33.407500"), new BigDecimal("126.398600"),
                        "2144 Pyeonghwa-ro, Aewol-eup, Jeju-si, Jeju-do 63066, Republic of Korea"
                ),

                // ============================================================
                // 5. MALAYSIA (MYS) – 3 ĐỊA ĐIỂM (1 AIRPORT + 2 RACECOURSE)
                // ============================================================
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000023"),
                        "MY-KUL",
                        "Sân bay Quốc tế Kuala Lumpur", "Kuala Lumpur International Airport (KLIA)",
                        "AIRPORT", "Malaysia", "MYS", "Sepang, Selangor",
                        "Sân bay quốc tế chính của Malaysia, nằm tại Sepang, Selangor.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Ministry of Transport Malaysia: https://www.mot.gov.my/en/aviation/infrastructure/list-of-airports/KLIA",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("2.745600"), new BigDecimal("101.707200"),
                        "Kuala Lumpur International Airport, 64000 Sepang, Selangor, Malaysia"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000024"),
                        "MY-SEL-TURF",
                        "Trường đua ngựa Selangor", "Selangor Turf Club",
                        "RACECOURSE", "Malaysia", "MYS", "Seri Kembangan, Selangor",
                        "Trường đua ngựa tại khu vực Sungai Besi, thuộc vùng đô thị Kuala Lumpur.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Selangor Turf Club: https://www.selangorturfclub.com/contact-us/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("3.045600"), new BigDecimal("101.713600"),
                        "Jalan Kuda Emas, 43300 Seri Kembangan, Selangor, Malaysia"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000025"),
                        "MY-PERAK-TURF",
                        "Trường đua ngựa Perak", "Perak Turf Club",
                        "RACECOURSE", "Malaysia", "MYS", "Ipoh, Perak",
                        "Trường đua ngựa Perak tại thành phố Ipoh.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Perak Turf Club: https://www.perakturfclub.my/contact-us/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("4.593600"), new BigDecimal("101.107800"),
                        "Racecourse, Jalan Raja Di Hilir, 30350 Ipoh, Perak, Malaysia"
                ),

                // ============================================================
                // 6. THÁI LAN (THA) – 3 ĐỊA ĐIỂM (1 AIRPORT + 1 QUARANTINE + 1 RACECOURSE)
                // ============================================================
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000026"),
                        "TH-BKK",
                        "Sân bay Quốc tế Suvarnabhumi", "Suvarnabhumi International Airport",
                        "AIRPORT", "Thái Lan", "THA", "Bang Phli, Samut Prakan",
                        "Sân bay quốc tế chính phục vụ Bangkok và khu vực lân cận.",
                        "Sân bay tham chiếu cho hành trình hàng không.",
                        "Airports of Thailand Suvarnabhumi: https://suvarnabhumi.airportthai.co.th/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("13.690000"), new BigDecimal("100.750100"),
                        "Racha Thewa, Bang Phli, Samut Prakan 10540, Thailand"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000027"),
                        "TH-QD-BKK",
                        "Trạm kiểm dịch động vật Suvarnabhumi", "Suvarnabhumi Airport Animal Quarantine Station (DLD)",
                        "QUARANTINE_FACILITY", "Thái Lan", "THA", "Bang Phli, Samut Prakan",
                        "Cơ sở kiểm dịch động vật thuộc Department of Livestock Development tại khu vực hàng hóa của sân bay Suvarnabhumi.",
                        "Cơ sở kiểm dịch; phải xác minh riêng việc tiếp nhận ngựa sống, thủ tục và khung giờ.",
                        "Suvarnabhumi Airport Animal Quarantine (DLD): https://suvarnabhumi.airportthai.co.th/service/facility/detail/1075",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("13.704200"), new BigDecimal("100.755000"),
                        "Customs Cargo Inspection Building CE-1, Free Zone, 1st Floor, Racha Thewa, Bang Phli, Samut Prakan 10540, Thailand"
                ),
                new SeedLocation(
                        UUID.fromString("c1000000-0000-0000-0000-000000000028"),
                        "TH-RBSC",
                        "Trường đua ngựa Royal Bangkok Sports Club", "Royal Bangkok Sports Club Racecourse",
                        "RACECOURSE", "Thái Lan", "THA", "Pathum Wan, Bangkok",
                        "Câu lạc bộ thể thao có hoạt động đua ngựa tại Bangkok.",
                        "Địa điểm trường đua và điểm đến vận chuyển ngựa.",
                        "Royal Bangkok Sports Club: https://www.rbsc.org/racing/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("13.738100"), new BigDecimal("100.534700"),
                        "1 Henri Dunant Road, Pathum Wan, Bangkok, Thailand"
                ),

                // ============================================================
                // 7. CÂU LẠC BỘ, TRUNG TÂM HUẤN LUYỆN & KIỂM DỊCH BỔ SUNG (15 ĐỊA ĐIỂM)
                // ============================================================
                // --- VIỆT NAM (VNM) ---
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000001"),
                        "VN-DAINAM-RC",
                        "Trường đua Đại Nam", "Dai Nam Racecourse",
                        "RACECOURSE", "Việt Nam", "VNM", "Thủ Dầu Một, Bình Dương",
                        "Trường đua phức hợp đạt tiêu chuẩn quốc tế có đường đua ngựa, đua chó và motor.",
                        "Điểm xuất phát/đích vận chuyển ngựa khi có xác nhận ngựa thực sự đang lưu trú tại cơ sở.",
                        "Khu du lịch Đại Nam: https://khudulichdainam.vn/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("11.029800"), new BigDecimal("106.634600"),
                        "1765A Đại lộ Bình Dương, phường Hiệp An, TP. Thủ Dầu Một, Bình Dương, Việt Nam",
                        null
                ),
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000002"),
                        "VN-HANOI-HRC",
                        "Câu lạc bộ cưỡi ngựa Hà Nội", "Hanoi Horse Riding Club",
                        "HORSE_CLUB", "Việt Nam", "VNM", "Hà Nội",
                        "Cơ sở dạy cưỡi ngựa thể thao và giải trí tại Hà Nội.",
                        "Điểm xuất phát hoặc tiếp nhận ngựa cưỡi/ngựa đua khi đã xác minh điều kiện chuồng trại.",
                        "Danh bạ doanh nghiệp Hà Nội & Hanoi Horse Riding Club",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("21.026400"), new BigDecimal("105.727500"),
                        "KĐT HUD Vân Canh, Vân Canh, Hoài Đức, Hà Nội, Việt Nam",
                        null
                ),
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000003"),
                        "VN-NOI-BAI-QCP",
                        "Điểm kiểm dịch động vật sân bay Nội Bài", "Noi Bai Animal Quarantine Checkpoint",
                        "QUARANTINE_CHECKPOINT", "Việt Nam", "VNM", "Hà Nội",
                        "Điểm kiểm tra giấy tờ, hồ sơ thú y và niêm phong kiểm dịch tại Ga hàng hóa Quốc tế Nội Bài.",
                        "Điểm kiểm tra kiểm dịch bắt buộc trên tuyến quốc tế.",
                        "Cục Thú y Việt Nam: https://cucthuy.gov.vn/",
                        "VERIFIED", "ACTIVE", false, true,
                        new BigDecimal("21.221200"), new BigDecimal("105.807200"),
                        "Khu vực kiểm dịch động vật, Ga hàng hóa Quốc tế Nội Bài, Phú Minh, Sóc Sơn, Hà Nội, Việt Nam",
                        "VN-HAN"
                ),
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000004"),
                        "VN-SGN-QCP",
                        "Điểm kiểm dịch động vật sân bay Tân Sơn Nhất", "Tan Son Nhat Animal Quarantine Checkpoint",
                        "QUARANTINE_CHECKPOINT", "Việt Nam", "VNM", "Hồ Chí Minh",
                        "Điểm kiểm tra giấy tờ và kiểm dịch cửa khẩu tại Kho hàng hóa Sân bay Tân Sơn Nhất.",
                        "Điểm kiểm tra kiểm dịch bắt buộc trên tuyến quốc tế.",
                        "Cục Thú y Việt Nam: https://cucthuy.gov.vn/",
                        "VERIFIED", "ACTIVE", false, true,
                        new BigDecimal("10.818800"), new BigDecimal("106.651800"),
                        "Khu vực kiểm dịch động vật, Kho hàng hóa Sân bay Tân Sơn Nhất, Phường 2, Tân Bình, TP. Hồ Chí Minh, Việt Nam",
                        "VN-SGN"
                ),

                // --- NHẬT BẢN (JPN) ---
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000005"),
                        "JP-MIHO-TC",
                        "Trung tâm Huấn luyện Ngựa đua Miho (JRA)", "JRA Miho Training Center",
                        "TRAINING_CENTER", "Nhật Bản", "JPN", "Inashiki-gun, Ibaraki",
                        "Đại trung tâm huấn luyện ngựa đua lớn nhất miền Đông Nhật Bản trực thuộc JRA. Sức chứa ~2.000 ngựa đua.",
                        "Điểm xuất phát lý tưởng khi ngựa hoàn thành huấn luyện xuất cảnh hoặc điểm đến tiếp nhận ngựa đua quốc tế.",
                        "Japan Racing Association: https://www.jra.go.jp/facilities/tc/miho/",
                        "VERIFIED", "ACTIVE", false, true,
                        new BigDecimal("36.002800"), new BigDecimal("140.354700"),
                        "2500-2 Oaza-Mikoma, Miho-mura, Inashiki-gun, Ibaraki Prefecture 300-0493, Japan",
                        null
                ),
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000006"),
                        "JP-RITTO-TC",
                        "Trung tâm Huấn luyện Ngựa đua Ritto (JRA)", "JRA Ritto Training Center",
                        "TRAINING_CENTER", "Nhật Bản", "JPN", "Ritto, Shiga",
                        "Đại trung tâm huấn luyện ngựa đua miền Tây Nhật Bản trực thuộc JRA. Sức chứa công bố 2.312 ngựa đua.",
                        "Điểm xuất phát hoặc đích đến tại vùng Kansai / Chubu.",
                        "Japan Racing Association: https://www.jra.go.jp/facilities/tc/rittou/",
                        "VERIFIED", "ACTIVE", false, true,
                        new BigDecimal("35.006900"), new BigDecimal("136.012500"),
                        "1028 Misono, Ritto City, Shiga Prefecture 520-3085, Japan",
                        null
                ),
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000007"),
                        "JP-TOKYO-INTL-STABLE",
                        "Khu chuồng cách ly quốc tế Tokyo Racecourse", "Tokyo Racecourse International Stable",
                        "EQUINE_STABLE", "Nhật Bản", "JPN", "Fuchu, Tokyo",
                        "Cơ sở chuồng cách ly kiểm dịch quốc tế chuyên biệt gồm 6 khu chuồng độc lập trong khuôn viên Tokyo Racecourse.",
                        "Điểm cách ly kiểm dịch nhập khẩu và lưu trú ngựa thi đấu quốc tế.",
                        "JRA Quarantine Rules: https://japanracing.jp/en/horsemen/rule/quarantine.html",
                        "VERIFIED", "ACTIVE", false, true,
                        new BigDecimal("35.662800"), new BigDecimal("139.485300"),
                        "Trong khuôn viên Tokyo Racecourse, 1-1 Hiyoshicho, Fuchu, Tokyo 183-0024, Japan",
                        "JP-RACE-TOKYO"
                ),
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000008"),
                        "JP-NRT-AQS",
                        "Cơ sở kiểm dịch động vật Narita (MAFF)", "Narita Animal Quarantine Service",
                        "QUARANTINE_CHECKPOINT", "Nhật Bản", "JPN", "Narita, Chiba",
                        "Cơ sở kiểm tra kiểm dịch xuất nhập khẩu động vật thuộc Bộ Nông Lâm Thủy sản Nhật Bản (MAFF) tại sân bay Narita.",
                        "Điểm kiểm tra kiểm dịch bắt buộc khi xuất/nhập khẩu ngựa qua sân bay Narita.",
                        "MAFF Animal Quarantine Service: https://www.maff.go.jp/aqs/",
                        "VERIFIED", "ACTIVE", false, true,
                        new BigDecimal("35.753300"), new BigDecimal("140.384700"),
                        "254-1 Aza-nishihara, Oaza-tennami, Sanrizuka, Narita-city, Chiba, Japan",
                        "JP-NRT"
                ),

                // --- HÀN QUỐC (KOR) ---
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000009"),
                        "KR-JEJU-STUD",
                        "Trang trại giống & Trung tâm Huấn luyện Ngựa Jeju (KRA)", "KRA Jeju Stud Farm & Training Center",
                        "TRAINING_CENTER", "Hàn Quốc", "KOR", "Jeju-si, Jeju-do",
                        "Tổ hợp nhân giống và huấn luyện ngựa lớn nhất Hàn Quốc của KRA diện tích 2.151.000 m², 14 tòa chuồng, 500 stalls.",
                        "Điểm xuất phát/đích chính yếu cho ngựa đua sinh sản và huấn luyện tại đảo Jeju.",
                        "Korea Racing Authority: https://park.kra.co.kr/",
                        "VERIFIED", "ACTIVE", false, true,
                        new BigDecimal("33.416990"), new BigDecimal("126.681465"),
                        "1660 Namjo-ro, Jocheon-eup, Jeju-si, Jeju-do 63346, Republic of Korea",
                        null
                ),
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000010"),
                        "KR-ICN-APQA",
                        "Điểm kiểm dịch động vật sân bay Incheon (APQA)", "Incheon Airport Animal Quarantine Office",
                        "QUARANTINE_CHECKPOINT", "Hàn Quốc", "KOR", "Jung-gu, Incheon",
                        "Văn phòng kiểm dịch động thực vật tại sân bay quốc tế Incheon thuộc APQA.",
                        "Điểm kiểm tra kiểm dịch hàng không quốc tế tại cửa ngõ Seoul.",
                        "Animal and Plant Quarantine Agency: https://www.qia.go.kr/",
                        "VERIFIED", "ACTIVE", false, true,
                        new BigDecimal("37.460200"), new BigDecimal("126.440700"),
                        "Khu hàng hóa sân bay Incheon T1 & T2, 272 Gonghang-ro, Jung-gu, Incheon, Republic of Korea",
                        "KR-ICN"
                ),

                // --- MALAYSIA (MYS) ---
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000011"),
                        "MY-KLIA-Q",
                        "Trạm kiểm dịch động vật KLIA (MAQIS)", "MAQIS KLIA Quarantine Station",
                        "QUARANTINE_FACILITY", "Malaysia", "MYS", "Sepang, Selangor",
                        "Trạm kiểm dịch động vật chính thức của MAQIS tại sân bay KLIA với 4 dãy chuồng cách ly đạt chuẩn, sức chứa 96 con ngựa.",
                        "Cơ sở cách ly kiểm dịch nhập khẩu và xuất khẩu động vật sống tại cửa khẩu hàng không Malaysia.",
                        "Malaysian Quarantine and Inspection Services: https://www.maqis.gov.my/",
                        "VERIFIED", "ACTIVE", false, true,
                        new BigDecimal("2.738000"), new BigDecimal("101.701000"),
                        "Jalan Pekeliling 4, Zon Selatan, 64000 KLIA, Sepang, Selangor, Malaysia",
                        "MY-KUL"
                ),
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000012"),
                        "MY-STC-EQUEST",
                        "Trung tâm Thể thao & Cưỡi ngựa Selangor Turf Club", "STC Equestrian & Sports Centre",
                        "HORSE_CLUB", "Malaysia", "MYS", "Kuala Lumpur",
                        "Trung tâm thể thao cưỡi ngựa liên kết thuộc Câu lạc bộ Đua ngựa Selangor (Selangor Turf Club).",
                        "Điểm xuất phát/đích cho ngựa thể thao và ngựa đua lưu chuồng tại STC.",
                        "Equestrian Association of Malaysia: https://eam.my/",
                        "UNVERIFIED", "ACTIVE", false, true,
                        new BigDecimal("3.047000"), new BigDecimal("101.711000"),
                        "Jalan Sungai Besi, 57100 Kuala Lumpur, Malaysia",
                        "MY-RACE-SELANGOR"
                ),
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000013"),
                        "MY-BATU-MAUNG-Q",
                        "Trạm kiểm dịch động vật Batu Maung (MAQIS) – Tạm ngừng", "MAQIS Batu Maung Quarantine Station (Suspended)",
                        "QUARANTINE_FACILITY", "Malaysia", "MYS", "Batu Maung, Pulau Pinang",
                        "Trạm kiểm dịch của MAQIS có 17 chuồng ngựa tại Penang. Đóng cửa tạm thời từ ngày 01/02/2025 để nâng cấp.",
                        "Lưu trữ hồ sơ tham khảo. Tạm thời KHÔNG đưa vào thuật toán định tuyến.",
                        "Thông báo chính thức MAQIS về đóng cửa tạm thời trạm Batu Maung",
                        "SUSPENDED_TEMPORARILY", "SUSPENDED_TEMPORARILY", false, false,
                        new BigDecimal("5.283000"), new BigDecimal("100.285000"),
                        "Batu Maung, 11960 Bayan Lepas, Pulau Pinang, Malaysia",
                        null
                ),

                // --- THÁI LAN (THA) ---
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000014"),
                        "TH-THAI-POLO-EC",
                        "Câu lạc bộ Polo & Cưỡi ngựa Thái Lan", "Thai Polo & Equestrian Club",
                        "HORSE_CLUB", "Thái Lan", "THA", "Banglamung, Chonburi",
                        "Câu lạc bộ cưỡi ngựa và polo đẳng cấp quốc tế tại Pattaya / Chonburi. Có khu chuồng tiêu chuẩn cao và chuồng cách ly kiểm dịch SEA Games.",
                        "Điểm xuất phát, điểm đến và cơ sở cách ly kiểm dịch ngựa hợp lệ trên hành lang di chuyển phía Đông Thái Lan.",
                        "Thai Polo & Equestrian Club: https://www.thai-polo-club.com/",
                        "VERIFIED", "ACTIVE", false, true,
                        new BigDecimal("12.891300"), new BigDecimal("100.993400"),
                        "111 Polo Drive, Moo 9 Pong, Banglamung, Chonburi 20150, Thailand",
                        null
                ),
                new SeedLocation(
                        UUID.fromString("c2000000-0000-0000-0000-000000000015"),
                        "TH-EQ-PARADICE-Q",
                        "Cơ sở cách ly kiểm dịch ngựa Equestrian Paradice", "Equestrian Paradice – Quarantine Facility",
                        "QUARANTINE_FACILITY", "Thái Lan", "THA", "Samut Prakan / Chonburi",
                        "Cơ sở cách ly tư nhân được chứng nhận tại Thái Lan. Chưa công bố số nhà và tọa độ chính xác.",
                        "Địa điểm ghi nhận chờ xác minh. KHÔNG đưa vào thuật toán định tuyến thực tế cho đến khi có tọa độ chi tiết.",
                        "Equestrian Paradice: https://www.equestrianparadice.net/",
                        "PENDING_LOCATION_VERIFICATION", "PENDING_LOCATION_VERIFICATION", false, false,
                        null, null,
                        "Khu vực trong phạm vi 1 giờ di chuyển từ Suvarnabhumi Airport, Thái Lan",
                        null
                )
        );
    }
}
