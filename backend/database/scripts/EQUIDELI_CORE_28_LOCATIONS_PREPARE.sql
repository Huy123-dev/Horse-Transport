-- ============================================================================
-- EQUIDELI – CROSS-BORDER RACEHORSE TRANSPORT MANAGEMENT SYSTEM
-- SCRIPT 1: CHUẨN HÓA VÀ KHỞI TẠO 28 ĐỊA ĐIỂM CỐT LÕI (CORE CATALOG)
-- File: backend/database/scripts/EQUIDELI_CORE_28_LOCATIONS_PREPARE.sql
-- ============================================================================
-- NGUYÊN TẮC AN TOÀN:
-- 1. SCRIPT NÀY TUYỆT ĐỐI KHÔNG XÓA (DELETE) BẤT KỲ BẢN GHI NÀO.
-- 2. Giữ nguyên location_id của các địa điểm đã có trong cơ sở dữ liệu.
-- 3. Chuẩn hóa mã 3 địa điểm nếu trước đó dùng mã khác:
--    - KR-RACE-BUSAN-GYEONGNAM -> KR-RACE-BUSAN
--    - MY-SEL-TURF             -> MY-RACE-SELANGOR
--    - MY-PERAK-TURF           -> MY-RACE-PERAK
-- 4. Đánh dấu is_core_catalog = 1 cho đúng 28 địa điểm cốt lõi, status = 'ACTIVE',
--    is_demo = 0, horse_handling_capability = 'UNVERIFIED'.
-- 5. Đánh dấu is_core_catalog = 0 cho tất cả các địa điểm còn lại (cảng biển, v.v.).
-- ============================================================================

USE HorseTransportManagementDB;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;

PRINT '============================================================================';
PRINT 'EQUIDELI: BẮT ĐẦU SCRIPT 1 - CHUẨN HÓA 28 ĐỊA ĐIỂM CỐT LÕI (PREPARE)';
PRINT 'Thời điểm: ' + CONVERT(VARCHAR(30), GETDATE(), 120);
PRINT '============================================================================';

BEGIN TRY
    BEGIN TRANSACTION;

    -- Đảm bảo cột is_core_catalog tồn tại
    IF NOT EXISTS (
        SELECT 1 FROM sys.columns 
        WHERE object_id = OBJECT_ID('dbo.locations') AND name = 'is_core_catalog'
    )
    BEGIN
        ALTER TABLE dbo.locations ADD is_core_catalog BIT NOT NULL CONSTRAINT DF_locations_is_core_catalog DEFAULT 0;
        PRINT '✓ Đã bổ sung cột is_core_catalog vào bảng dbo.locations.';
    END;

    -- BƯỚC 1: Chuẩn hóa lại 3 mã địa điểm cũ nếu còn tồn tại
    UPDATE dbo.locations
    SET location_code = 'KR-RACE-BUSAN'
    WHERE location_code = 'KR-RACE-BUSAN-GYEONGNAM';

    UPDATE dbo.locations
    SET location_code = 'MY-RACE-SELANGOR'
    WHERE location_code = 'MY-SEL-TURF';

    UPDATE dbo.locations
    SET location_code = 'MY-RACE-PERAK'
    WHERE location_code = 'MY-PERAK-TURF';

    PRINT '✓ Đã chuẩn hóa mã địa điểm cho KR-RACE-BUSAN, MY-RACE-SELANGOR, MY-RACE-PERAK.';

    -- BƯỚC 2: Tạo bảng tạm chứa thông tin chuẩn hóa của 28 địa điểm cốt lõi
    IF OBJECT_ID('tempdb..#Core28Catalog') IS NOT NULL DROP TABLE #Core28Catalog;
    CREATE TABLE #Core28Catalog (
        location_code VARCHAR(50) PRIMARY KEY,
        name NVARCHAR(150),
        name_en NVARCHAR(150),
        type VARCHAR(50),
        country_code VARCHAR(3),
        country NVARCHAR(100),
        city NVARCHAR(100),
        address NVARCHAR(500),
        latitude DECIMAL(9,6),
        longitude DECIMAL(9,6),
        description NVARCHAR(MAX),
        usage_purpose NVARCHAR(MAX),
        route_role VARCHAR(50),
        reference_source NVARCHAR(500)
    );

    INSERT INTO #Core28Catalog (
        location_code, name, name_en, type, country_code, country, city, address,
        latitude, longitude, description, usage_purpose, route_role, reference_source
    ) VALUES
    -- 1. VIỆT NAM (VNM) – 3 ĐỊA ĐIỂM (AIRPORT)
    ('VN-DAD', N'Sân bay Quốc tế Đà Nẵng', N'Da Nang International Airport', 'AIRPORT', 'VNM', N'Việt Nam', N'Đà Nẵng',
     N'Duy Tân, Hòa Thuận Tây, Hải Châu, Đà Nẵng, Việt Nam', 16.043900, 108.199400,
     N'Sân bay quốc tế phục vụ khu vực miền Trung Việt Nam.', N'Sân bay trung chuyển hàng không.', 'TRANSIT_AIRPORT',
     N'Cảng hàng không quốc tế Đà Nẵng: https://danangairportterminal.vn/'),
    ('VN-SGN', N'Sân bay Quốc tế Tân Sơn Nhất', N'Tan Son Nhat International Airport', 'AIRPORT', 'VNM', N'Việt Nam', N'Hồ Chí Minh',
     N'Trường Sơn, Phường 2, Tân Bình, TP. Hồ Chí Minh, Việt Nam', 10.818800, 106.651800,
     N'Sân bay quốc tế cửa ngõ phía Nam Việt Nam.', N'Sân bay trung chuyển hàng không.', 'ORIGIN_AIRPORT',
     N'Cục Hàng không Việt Nam: https://caa.gov.vn/'),
    ('VN-HAN', N'Sân bay Quốc tế Nội Bài', N'Noi Bai International Airport', 'AIRPORT', 'VNM', N'Việt Nam', N'Hà Nội',
     N'Phú Minh, Sóc Sơn, Hà Nội, Việt Nam', 21.221200, 105.807200,
     N'Sân bay quốc tế cửa ngõ phía Bắc Việt Nam.', N'Sân bay xuất phát/đích hàng không.', 'ORIGIN_AIRPORT',
     N'Cảng hàng không quốc tế Nội Bài: https://noibaiairport.vn/'),

    -- 2. NHẬT BẢN (JPN) – 9 ĐỊA ĐIỂM (4 AIRPORT + 5 RACECOURSE)
    ('JP-NRT', N'Sân bay Quốc tế Narita', N'Narita International Airport', 'AIRPORT', 'JPN', N'Nhật Bản', N'Narita, Chiba',
     N'1-1 Furugome, Narita, Chiba 282-0004, Japan', 35.764700, 140.386300,
     N'Cửa ngõ hàng không quốc tế chính của vùng Tokyo.', N'Sân bay tiếp nhận và xuất khẩu ngựa quốc tế.', 'ENTRY_AIRPORT',
     N'Narita International Airport Corporation: https://www.naa.jp/'),
    ('JP-HND', N'Sân bay Quốc tế Tokyo (Haneda)', N'Tokyo International Airport (Haneda)', 'AIRPORT', 'JPN', N'Nhật Bản', N'Ota, Tokyo',
     N'Hanedakuko, Ota City, Tokyo 144-0041, Japan', 35.549400, 139.779800,
     N'Sân bay quốc tế Haneda phục vụ thủ đô Tokyo.', N'Sân bay tiếp nhận chuyến bay quốc tế.', 'ENTRY_AIRPORT',
     N'Haneda Airport: https://tokyo-haneda.com/'),
    ('JP-CENTRAIR', N'Sân bay Quốc tế Chubu Centrair', N'Chubu Centrair International Airport', 'AIRPORT', 'JPN', N'Nhật Bản', N'Tokoname, Aichi',
     N'1 Chome-1 Centrair, Tokoname, Aichi 479-0881, Japan', 34.858400, 136.805300,
     N'Sân bay quốc tế phục vụ vùng Chubu / Nagoya.', N'Sân bay tiếp nhận hàng không khu vực miền trung Nhật Bản.', 'TRANSIT_AIRPORT',
     N'Central Japan International Airport: https://www.centrair.jp/'),
    ('JP-KIX', N'Sân bay Quốc tế Kansai', N'Kansai International Airport', 'AIRPORT', 'JPN', N'Nhật Bản', N'Izumisano, Osaka',
     N'1 Senshukukokita, Izumisano, Osaka 549-0001, Japan', 34.434700, 135.244100,
     N'Cửa ngõ hàng không chính của khu vực Kansai.', N'Sân bay tiếp nhận hàng không khu vực phía Tây Nhật Bản.', 'ENTRY_AIRPORT',
     N'Kansai Airports: https://www.kansai-airport.or.jp/'),
    ('JP-RACE-TOKYO', N'Trường đua ngựa Tokyo', N'Tokyo Racecourse', 'RACECOURSE', 'JPN', N'Nhật Bản', N'Fuchu, Tokyo',
     N'1-1 Hiyoshicho, Fuchu, Tokyo 183-0024, Japan', 35.662800, 139.485300,
     N'Trường đua ngựa danh tiếng hàng đầu Nhật Bản (JRA) - nơi tổ chức Japan Cup.', N'Điểm đến cho các sự kiện đua ngựa quốc tế.', 'DESTINATION_RACECOURSE',
     N'Japan Racing Association: https://japanracing.jp/en/facilities/racecourses/tokyo/'),
    ('JP-RACE-NAKAYAMA', N'Trường đua ngựa Nakayama', N'Nakayama Racecourse', 'RACECOURSE', 'JPN', N'Nhật Bản', N'Funabashi, Chiba',
     N'1-1-1 Kosaku, Funabashi, Chiba 273-0037, Japan', 35.726700, 139.958300,
     N'Trường đua ngựa lớn tại Chiba thuộc quản lý của JRA (Arima Kinen).', N'Điểm đến cho ngựa thi đấu.', 'DESTINATION_RACECOURSE',
     N'Japan Racing Association: https://japanracing.jp/en/facilities/racecourses/nakayama/'),
    ('JP-RACE-KYOTO', N'Trường đua ngựa Kyoto', N'Kyoto Racecourse', 'RACECOURSE', 'JPN', N'Nhật Bản', N'Fushimi-ku, Kyoto',
     N'61 Yoshijima Watashibachō, Fushimi-ku, Kyoto, Japan', 34.907500, 135.725800,
     N'Trường đua ngựa Kyoto hiện đại thuộc JRA (Tenno Sho Spring).', N'Điểm đến cho ngựa thi đấu khu vực Kansai.', 'DESTINATION_RACECOURSE',
     N'Japan Racing Association: https://japanracing.jp/en/facilities/racecourses/kyoto/'),
    ('JP-RACE-HANSHIN', N'Trường đua ngựa Hanshin', N'Hanshin Racecourse', 'RACECOURSE', 'JPN', N'Nhật Bản', N'Takarazuka, Hyogo',
     N'1-1 Komanocho, Takarazuka, Hyogo 665-0044, Japan', 34.779700, 135.361900,
     N'Trường đua ngựa Hanshin thuộc JRA (Takarazuka Kinen).', N'Điểm đến cho ngựa thi đấu.', 'DESTINATION_RACECOURSE',
     N'Japan Racing Association: https://japanracing.jp/en/facilities/racecourses/hanshin/'),
    ('JP-RACE-CHUKYO', N'Trường đua ngựa Chukyo', N'Chukyo Racecourse', 'RACECOURSE', 'JPN', N'Nhật Bản', N'Toyoake, Aichi',
     N'Maki-1 Shikitacho, Toyoake, Aichi 470-1132, Japan', 35.067200, 136.989700,
     N'Trường đua ngựa Chukyo phục vụ khu vực Nagoya / Chubu (Takamatsunomiya Kinen).', N'Điểm đến cho ngựa thi đấu.', 'DESTINATION_RACECOURSE',
     N'Japan Racing Association: https://japanracing.jp/en/facilities/racecourses/chukyo/'),

    -- 3. HONG KONG (HKG) – 4 ĐỊA ĐIỂM (1 AIRPORT + 1 QUARANTINE + 2 RACECOURSE)
    ('HK-HKG', N'Sân bay Quốc tế Hong Kong', N'Hong Kong International Airport', 'AIRPORT', 'HKG', N'Hong Kong', N'Chek Lap Kok',
     N'1 Sky Plaza Rd, Chek Lap Kok, Hong Kong', 22.308000, 113.918500,
     N'Trung tâm hàng không và logistics quốc tế hàng đầu châu Á.', N'Sân bay trung chuyển và nhập cảnh ngựa.', 'ENTRY_AIRPORT',
     N'Hong Kong International Airport: https://www.hongkongairport.com/'),
    ('HK-HKJC-Q', N'Khu chuồng kiểm dịch HKJC Sha Tin', N'HKJC Sha Tin Quarantine Stables', 'QUARANTINE_FACILITY', 'HKG', N'Hong Kong', N'Sha Tin',
     N'Sha Tin Racecourse, Sha Tin, New Territories, Hong Kong', 22.400600, 114.205800,
     N'Cơ sở chuồng kiểm dịch đạt tiêu chuẩn quốc tế của Câu lạc bộ Đua ngựa Hong Kong.', N'Kiểm dịch xuất/nhập cảnh ngựa đua.', 'QUARANTINE_HUB',
     N'Hong Kong Jockey Club: https://corporate.hkjc.com/'),
    ('HK-SHA-TIN', N'Trường đua ngựa Sha Tin', N'Sha Tin Racecourse', 'RACECOURSE', 'HKG', N'Hong Kong', N'Sha Tin',
     N'Sha Tin Racecourse, Sha Tin, New Territories, Hong Kong', 22.400500, 114.205200,
     N'Trường đua ngựa chính với đường đua cỏ và cát đẳng cấp thế giới của HKJC.', N'Điểm đến chính cho giải đua Hong Kong International Races.', 'DESTINATION_RACECOURSE',
     N'Hong Kong Jockey Club: https://racing.hkjc.com/'),
    ('HK-HAPPY-VALLEY', N'Trường đua ngựa Happy Valley', N'Happy Valley Racecourse', 'RACECOURSE', 'HKG', N'Hong Kong', N'Wan Chai',
     N'Sports Rd, Happy Valley, Hong Kong', 22.272500, 114.182200,
     N'Trường đua ngựa lịch sử nổi tiếng tại trung tâm đảo Hong Kong.', N'Điểm đến cho các giải đua ngựa đêm.', 'DESTINATION_RACECOURSE',
     N'Hong Kong Jockey Club: https://entertainment.hkjc.com/'),

    -- 4. HÀN QUỐC (KOR) – 6 ĐỊA ĐIỂM (3 AIRPORT + 3 RACECOURSE)
    ('KR-ICN', N'Sân bay Quốc tế Incheon', N'Incheon International Airport', 'AIRPORT', 'KOR', N'Hàn Quốc', N'Incheon',
     N'272 Gonghang-ro, Jung-gu, Incheon 22382, South Korea', 37.460200, 126.440700,
     N'Cửa ngõ hàng không quốc tế chính của Hàn Quốc.', N'Sân bay tiếp nhận và xuất cảnh ngựa.', 'ENTRY_AIRPORT',
     N'Incheon International Airport: https://www.airport.kr/'),
    ('KR-PUS', N'Sân bay Quốc tế Gimhae', N'Gimhae International Airport', 'AIRPORT', 'KOR', N'Hàn Quốc', N'Busan',
     N'108 Gonghangjinip-ro, Gangseo-gu, Busan 46727, South Korea', 35.179500, 128.938200,
     N'Sân bay quốc tế phục vụ vùng đô thị Busan - Gyeongsangnam.', N'Sân bay kết nối khu vực phía Nam Hàn Quốc.', 'TRANSIT_AIRPORT',
     N'Korea Airports Corporation: https://www.airport.co.kr/gimhae/'),
    ('KR-CJU', N'Sân bay Quốc tế Jeju', N'Jeju International Airport', 'AIRPORT', 'KOR', N'Hàn Quốc', N'Jeju',
     N'2 Gonghang-ro, Jeju-si, Jeju-do 63115, South Korea', 33.511300, 126.493000,
     N'Sân bay quốc tế kết nối đảo Jeju - trung tâm nhân giống ngựa đua của Hàn Quốc.', N'Sân bay vận chuyển ngựa giữa đất liền và đảo Jeju.', 'REGIONAL_AIRPORT',
     N'Korea Airports Corporation: https://www.airport.co.kr/jeju/'),
    ('KR-RACE-SEOUL', N'Công viên đua ngựa LetsRun Park Seoul', N'LetsRun Park Seoul', 'RACECOURSE', 'KOR', N'Hàn Quốc', N'Gwacheon, Gyeonggi',
     N'107 Gyeongmagongwon-daero, Gwacheon-si, Gyeonggi-do 13822, South Korea', 37.445000, 127.017500,
     N'Khu liên hợp đua ngựa chính của Hiệp hội Đua ngựa Hàn Quốc (KRA) tại vùng thủ đô.', N'Điểm đến cho các giải đua cúp Korea Cup.', 'DESTINATION_RACECOURSE',
     N'Korea Racing Authority (KRA): https://www.kra.co.kr/'),
    ('KR-RACE-BUSAN', N'Công viên đua ngựa LetsRun Park Busan Gyeongnam', N'LetsRun Park Busan Gyeongnam', 'RACECOURSE', 'KOR', N'Hàn Quốc', N'Gangseo-gu, Busan',
     N'1077 Garak-daero, Gangseo-gu, Busan 46701, South Korea', 35.154200, 128.874400,
     N'Trường đua ngựa hiện đại của KRA tại khu vực Busan - Gyeongnam.', N'Điểm đến cho ngựa thi đấu miền Nam Hàn Quốc.', 'DESTINATION_RACECOURSE',
     N'Korea Racing Authority (KRA): https://www.kra.co.kr/'),
    ('KR-RACE-JEJU', N'Công viên đua ngựa LetsRun Park Jeju', N'LetsRun Park Jeju', 'RACECOURSE', 'KOR', N'Hàn Quốc', N'Jeju-si, Jeju-do',
     N'2144 Pyeonghwa-ro, Yusuam-ri, Aewol-eup, Jeju-si, Jeju-do, South Korea', 33.432500, 126.417200,
     N'Trường đua đặc biệt dành cho giống ngựa Jeju bản địa và cơ sở nuôi dưỡng của KRA.', N'Điểm đến vận chuyển và thi đấu tại đảo Jeju.', 'DESTINATION_RACECOURSE',
     N'Korea Racing Authority (KRA): https://www.kra.co.kr/'),

    -- 5. MALAYSIA (MYS) – 3 ĐỊA ĐIỂM (1 AIRPORT + 2 RACECOURSE)
    ('MY-KUL', N'Sân bay Quốc tế Kuala Lumpur', N'Kuala Lumpur International Airport (KLIA)', 'AIRPORT', 'MYS', N'Malaysia', N'Sepang, Selangor',
     N'Kuala Lumpur International Airport, 64000 Sepang, Selangor, Malaysia', 2.745600, 101.707200,
     N'Sân bay quốc tế chính của Malaysia phục vụ vùng thủ đô Kuala Lumpur.', N'Sân bay xuất phát/tiếp nhận ngựa quốc tế.', 'ENTRY_AIRPORT',
     N'Malaysia Airports: https://www.klia.com.my/'),
    ('MY-RACE-SELANGOR', N'Câu lạc bộ đua ngựa Selangor', N'Selangor Turf Club', 'RACECOURSE', 'MYS', N'Malaysia', N'Seri Kembangan, Selangor',
     N'Jalan Kuda Emas, 43300 Seri Kembangan, Selangor, Malaysia', 3.045600, 101.713600,
     N'Câu lạc bộ đua ngựa lâu đời và hàng đầu tại Malaysia (Sungai Besi).', N'Điểm đến cho các giải đua ngựa tại Malaysia.', 'DESTINATION_RACECOURSE',
     N'Selangor Turf Club: https://www.selangorturfclub.com/'),
    ('MY-RACE-PERAK', N'Câu lạc bộ đua ngựa Perak', N'Perak Turf Club', 'RACECOURSE', 'MYS', N'Malaysia', N'Ipoh, Perak',
     N'Racecourse, Jalan Raja Di Hilir, 30350 Ipoh, Perak, Malaysia', 4.593600, 101.107800,
     N'Trường đua ngựa lịch sử tại thành phố Ipoh, bang Perak.', N'Điểm đến thi đấu và tập huấn ngựa đua.', 'DESTINATION_RACECOURSE',
     N'Perak Turf Club: https://www.perakturfclub.my/'),

    -- 6. THÁI LAN (THA) – 3 ĐỊA ĐIỂM (1 AIRPORT + 1 QUARANTINE + 1 RACECOURSE)
    ('TH-BKK', N'Sân bay Quốc tế Suvarnabhumi', N'Suvarnabhumi International Airport', 'AIRPORT', 'THA', N'Thái Lan', N'Bang Phli, Samut Prakan',
     N'999 Moo 1, Nong Prue, Bang Phli, Samut Prakan 10540, Thailand', 13.690000, 100.750100,
     N'Sân bay quốc tế chính phục vụ thủ đô Bangkok và miền Trung Thái Lan.', N'Sân bay xuất phát/tiếp nhận ngựa quốc tế.', 'ENTRY_AIRPORT',
     N'Airports of Thailand: https://suvarnabhumi.airportthai.co.th/'),
    ('TH-QD-BKK', N'Trạm kiểm dịch động vật sân bay Suvarnabhumi (DLD)', N'Suvarnabhumi Airport Animal Quarantine Station (DLD)', 'QUARANTINE_FACILITY', 'THA', N'Thái Lan', N'Bang Phli, Samut Prakan',
     N'Customs Cargo Inspection Building CE-1, Free Zone, Racha Thewa, Bang Phli, Samut Prakan 10540, Thailand', 13.704200, 100.755000,
     N'Cơ sở kiểm dịch động vật của Cục Phát triển Chăn nuôi Thái Lan (DLD) tại khu vực Free Zone Suvarnabhumi.', N'Kiểm dịch thú y xuất nhập cảnh ngựa.', 'QUARANTINE_HUB',
     N'Department of Livestock Development (DLD Thailand): https://dld.go.th/'),
    ('TH-RBSC', N'Trường đua Royal Bangkok Sports Club', N'Royal Bangkok Sports Club Racecourse', 'RACECOURSE', 'THA', N'Thái Lan', N'Pathum Wan, Bangkok',
     N'1 Henri Dunant Road, Pathum Wan, Bangkok 10330, Thailand', 13.738100, 100.534700,
     N'Câu lạc bộ thể thao hoàng gia danh giá tại trung tâm Bangkok.', N'Điểm đến thi đấu ngựa đua tại Thái Lan.', 'DESTINATION_RACECOURSE',
     N'Royal Bangkok Sports Club: https://www.rbsc.org/');

    -- BƯỚC 3: Cập nhật các bản ghi đã tồn tại trong dbo.locations (giữ nguyên location_id)
    UPDATE l
    SET 
        l.name = c.name,
        l.name_en = c.name_en,
        l.type = c.type,
        l.country_code = c.country_code,
        l.country = c.country,
        l.city = c.city,
        l.address = c.address,
        l.latitude = c.latitude,
        l.longitude = c.longitude,
        l.description = c.description,
        l.usage_purpose = c.usage_purpose,
        l.route_role = c.route_role,
        l.reference_source = c.reference_source,
        l.horse_handling_capability = 'UNVERIFIED',
        l.status = 'ACTIVE',
        l.is_demo = 0,
        l.is_core_catalog = 1
    FROM dbo.locations l
    INNER JOIN #Core28Catalog c ON l.location_code = c.location_code;

    DECLARE @UpdatedCount INT = @@ROWCOUNT;
    PRINT '✓ Đã đồng bộ chuẩn hóa ' + CAST(@UpdatedCount AS VARCHAR(10)) + ' địa điểm đã có trong dbo.locations.';

    -- BƯỚC 4: Thêm mới những địa điểm chưa có trong dbo.locations (nếu thiếu)
    INSERT INTO dbo.locations (
        location_id, location_code, name, name_en, type,
        country_code, country, city, address, latitude, longitude,
        description, usage_purpose, route_role, reference_source,
        horse_handling_capability, status, is_demo, is_core_catalog
    )
    SELECT 
        NEWID(), c.location_code, c.name, c.name_en, c.type,
        c.country_code, c.country, c.city, c.address, c.latitude, c.longitude,
        c.description, c.usage_purpose, c.route_role, c.reference_source,
        'UNVERIFIED', 'ACTIVE', 0, 1
    FROM #Core28Catalog c
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.locations l WHERE l.location_code = c.location_code
    );

    DECLARE @InsertedCount INT = @@ROWCOUNT;
    PRINT '✓ Đã thêm mới ' + CAST(@InsertedCount AS VARCHAR(10)) + ' địa điểm cốt lõi còn thiếu vào dbo.locations.';

    -- BƯỚC 5: Đặt is_core_catalog = 0 cho các địa điểm còn lại (cảng biển, địa điểm cũ)
    UPDATE dbo.locations
    SET is_core_catalog = 0
    WHERE location_code NOT IN (SELECT location_code FROM #Core28Catalog);

    DECLARE @LegacyMarkedCount INT = @@ROWCOUNT;
    PRINT '✓ Đã đánh dấu is_core_catalog = 0 cho ' + CAST(@LegacyMarkedCount AS VARCHAR(10)) + ' địa điểm cũ/cảng biển ngoài core.';

    -- BƯỚC 6: Báo cáo kết quả chuẩn hóa
    PRINT '';
    PRINT '============================================================================';
    PRINT '>>> HOÀN THÀNH SCRIPT 1 (PREPARE) THÀNH CÔNG! <<<';
    PRINT '• Số địa điểm cốt lõi (is_core_catalog = 1): ' + CAST((SELECT COUNT(*) FROM dbo.locations WHERE is_core_catalog = 1) AS VARCHAR(10)) + ' / 28';
    PRINT '• Số địa điểm ngoài core (is_core_catalog = 0): ' + CAST((SELECT COUNT(*) FROM dbo.locations WHERE is_core_catalog = 0) AS VARCHAR(10));
    PRINT '• Tổng số locations trong database:          ' + CAST((SELECT COUNT(*) FROM dbo.locations) AS VARCHAR(10));
    PRINT '• Không có dữ liệu giao dịch nào bị xóa ở bước này.';
    PRINT '============================================================================';

    COMMIT TRANSACTION;

    -- Hiển thị danh sách 28 địa điểm cốt lõi đã sẵn sàng
    SELECT 
        location_code AS [Mã địa điểm],
        name AS [Tên tiếng Việt],
        name_en AS [Tên tiếng Anh],
        type AS [Loại],
        country_code AS [Mã QG],
        city AS [Thành phố],
        latitude AS [Vĩ độ],
        longitude AS [Kinh độ],
        status AS [Trạng thái],
        is_core_catalog AS [Core Catalog]
    FROM dbo.locations
    WHERE is_core_catalog = 1
    ORDER BY country_code, type, location_code;

END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    PRINT '>>> LỖI PHÁT SINH TẠI SCRIPT 1: ' + ERROR_MESSAGE();
    THROW;
END CATCH;
GO
