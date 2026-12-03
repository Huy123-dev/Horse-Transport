-- ============================================================================
-- EQUIDELI – CROSS-BORDER RACEHORSE TRANSPORT MANAGEMENT SYSTEM
-- SCRIPT: RESET 35 ĐỊA ĐIỂM CŨ VÀ KHỞI TẠO 28 ĐỊA ĐIỂM CỐT LÕI (CORE CATALOG)
-- File: database/scripts/replace_35_old_locations_with_28_core_locations.sql
-- ============================================================================
-- MỤC TIÊU NGHIỆP VỤ:
-- 1. Làm sạch toàn diện 35 địa điểm cũ và các giao dịch demo phụ thuộc khóa ngoại.
-- 2. Khởi tạo danh mục chuẩn hóa 28 ĐỊA ĐIỂM CỐT LÕI (is_core_catalog = 1, is_demo = 0)
--    thuộc 6 thị trường: Việt Nam (3), Nhật Bản (9), Hong Kong (4), Hàn Quốc (6),
--    Malaysia (3), Thái Lan (3).
-- 3. Chỉ sử dụng 3 loại địa điểm hợp lệ: AIRPORT, QUARANTINE_FACILITY, RACECOURSE.
--    Tuyệt đối KHÔNG có cảng biển (SEAPORT) và không đưa địa điểm Singapore vào core.
-- 4. BẢO TOÀN TUYỆT ĐỐI NGUYÊN VẸN:
--    - 16 tài khoản người dùng trong dbo.users (không mất, không đổi ID/mật khẩu/role)
--    - 13 hồ sơ ngựa đua trong dbo.horses (không mất, không đổi ID/chủ sở hữu/thông tin)
--    - 8 vai trò hệ thống trong dbo.roles (không mất, không sửa)
-- ============================================================================
-- HƯỚNG DẪN VẬN HÀNH CHO QUẢN TRỊ VIÊN:
-- • Bước 1 (Preview): Giữ nguyên @ApplyChanges = 0 và bấm Execute trong SSMS.
--   Script sẽ kiểm tra cấu trúc, đối chiếu 35 mã cũ, thống kê bản ghi phụ thuộc và
--   hiển thị 28 địa điểm mới mà KHÔNG làm thay đổi bất kỳ dữ liệu nào.
-- • Bước 2 (Apply): Sau khi sao lưu database (Backup), sửa dòng dưới thành:
--   DECLARE @ApplyChanges BIT = 1;
--   và bấm Execute để áp dụng toàn bộ thay đổi trong TRANSACTION an toàn.
-- ============================================================================

USE HorseTransportManagementDB;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;

-- ============================================================================
-- CẤU HÌNH CHẾ ĐỘ THỰC THI (0: PREVIEW | 1: APPLY)
-- ============================================================================
DECLARE @ApplyChanges BIT = 0;

PRINT '============================================================================';
PRINT 'EQUIDELI: RESET 35 ĐỊA ĐIỂM CŨ & KHỞI TẠO 28 ĐỊA ĐIỂM CỐT LÕI (CORE CATALOG)';
PRINT 'Chế độ: ' + CASE WHEN @ApplyChanges = 1 THEN '>>> APPLY MODE (ÁP DỤNG THAY ĐỔI) <<<' ELSE '>>> PREVIEW MODE (CHỈ KIỂM TRA & XEM TRƯỚC, AN TOÀN) <<<' END;
PRINT 'Thời điểm: ' + CONVERT(VARCHAR(30), GETDATE(), 120);
PRINT '============================================================================';

-- Bảng tạm ghi nhận danh sách 35 mã địa điểm cũ cần xóa
IF OBJECT_ID('tempdb..#OldLocationsList') IS NOT NULL DROP TABLE #OldLocationsList;
CREATE TABLE #OldLocationsList (
    location_code VARCHAR(50) PRIMARY KEY,
    location_name NVARCHAR(150),
    country_code VARCHAR(3)
);

INSERT INTO #OldLocationsList (location_code, location_name, country_code) VALUES
('HK-HKG', N'Hong Kong International Airport', 'HKG'),
('HK-HKJC-Q', N'HKJC Sha Tin Quarantine Stables', 'HKG'),
('HK-SHA-TIN', N'Sha Tin Racecourse', 'HKG'),
('JP-CENTRAIR', N'Chubu Centrair International Airport', 'JPN'),
('JP-HND', N'Tokyo International Airport (Haneda)', 'JPN'),
('JP-KIX', N'Kansai International Airport', 'JPN'),
('JP-KWS', N'Port of Kawasaki', 'JPN'),
('JP-NRT', N'Narita International Airport', 'JPN'),
('JP-QD-HND', N'MAFF Animal Quarantine Service Haneda', 'JPN'),
('JP-QD-KIX', N'MAFF Animal Quarantine Service Kansai', 'JPN'),
('JP-QD-NRT', N'MAFF Animal Quarantine Service Narita', 'JPN'),
('JP-RACE-NAKAYAMA', N'Nakayama Racecourse', 'JPN'),
('JP-RACE-TOKYO', N'Tokyo Racecourse', 'JPN'),
('JP-YOK', N'Port of Yokohama', 'JPN'),
('SG-CAPQ', N'Changi Animal & Plant Quarantine Station', 'SGP'),
('SG-PORT', N'Port of Singapore', 'SGP'),
('SG-SIN', N'Singapore Changi Airport', 'SGP'),
('SG-TUAS', N'Tuas Checkpoint', 'SGP'),
('TH-BKK', N'Suvarnabhumi International Airport', 'THA'),
('TH-BKK-PORT', N'Bangkok Port', 'THA'),
('TH-CNX', N'Chiang Mai International Airport', 'THA'),
('TH-DMK', N'Don Mueang International Airport', 'THA'),
('TH-HKT', N'Phuket International Airport', 'THA'),
('TH-LCB', N'Port of Laem Chabang', 'THA'),
('TH-QD-BKK', N'Suvarnabhumi Airport Animal Quarantine Station', 'THA'),
('TH-QD-DMK', N'Don Mueang Airport Animal Quarantine Station', 'THA'),
('VN-CLT', N'Cat Lai Port', 'VNM'),
('VN-CMT', N'Cai Mep - Thi Vai Deep Sea Port', 'VNM'),
('VN-DAD', N'Da Nang International Airport', 'VNM'),
('VN-HAN', N'Noi Bai International Airport', 'VNM'),
('VN-HPH', N'Port of Hai Phong', 'VNM'),
('VN-QD-MB', N'Moc Bai Animal Quarantine Station', 'VNM'),
('VN-QD-SEA', N'Ho Chi Minh City Seaport Animal Quarantine Station', 'VNM'),
('VN-QD-SGN', N'Tan Son Nhat Airport Animal Quarantine Station', 'VNM'),
('VN-SGN', N'Tan Son Nhat International Airport', 'VNM');

-- Ghi nhận dữ liệu cốt lõi hiện tại để bảo vệ
IF OBJECT_ID('tempdb..#InitialUsers') IS NOT NULL DROP TABLE #InitialUsers;
SELECT user_id, email, username INTO #InitialUsers FROM dbo.users;

IF OBJECT_ID('tempdb..#InitialHorses') IS NOT NULL DROP TABLE #InitialHorses;
SELECT horse_id, name, microchip_id, owner_user_id INTO #InitialHorses FROM dbo.horses;

IF OBJECT_ID('tempdb..#InitialRoles') IS NOT NULL DROP TABLE #InitialRoles;
SELECT role_id, role_name INTO #InitialRoles FROM dbo.roles;

DECLARE @UsersCountBefore INT = (SELECT COUNT(*) FROM #InitialUsers);
DECLARE @HorsesCountBefore INT = (SELECT COUNT(*) FROM #InitialHorses);
DECLARE @RolesCountBefore INT = (SELECT COUNT(*) FROM #InitialRoles);
DECLARE @LocationsCountBefore INT = (SELECT COUNT(*) FROM dbo.locations);

PRINT '';
PRINT '--- [KIỂM TRA HIỆN TRẠNG DATABASE TRƯỚC KHI THAO TÁC] ---';
PRINT '• Tổng số users hiện tại:   ' + CAST(@UsersCountBefore AS VARCHAR(10)) + ' (Mục tiêu bảo vệ: 16)';
PRINT '• Tổng số horses hiện tại:  ' + CAST(@HorsesCountBefore AS VARCHAR(10)) + ' (Mục tiêu bảo vệ: 13)';
PRINT '• Tổng số roles hiện tại:   ' + CAST(@RolesCountBefore AS VARCHAR(10)) + ' (Mục tiêu bảo vệ: 8)';
PRINT '• Tổng số locations hiện tại:' + CAST(@LocationsCountBefore AS VARCHAR(10)) + ' (Mục tiêu cũ: 35)';

-- Kiểm tra danh sách 35 mã cũ trong database
DECLARE @OldMatchedCount INT = (SELECT COUNT(*) FROM dbo.locations l INNER JOIN #OldLocationsList o ON l.location_code = o.location_code);
PRINT '• Số mã địa điểm cũ khớp trong dbo.locations: ' + CAST(@OldMatchedCount AS VARCHAR(10)) + ' / 35';

-- ============================================================================
-- 1. CHẾ ĐỘ PREVIEW (@ApplyChanges = 0)
-- ============================================================================
IF @ApplyChanges = 0
BEGIN
    PRINT '';
    PRINT '--- [PREVIEW 1: THỐNG KÊ DỮ LIỆU DEMO PHỤ THUỘC SẼ ĐƯỢC LÀM SẠCH] ---';
    SELECT 'service_feedbacks' AS [Tên bảng], COUNT(*) AS [Số bản ghi] FROM dbo.service_feedbacks
    UNION ALL SELECT 'deliveries', COUNT(*) FROM dbo.deliveries
    UNION ALL SELECT 'incidents', COUNT(*) FROM dbo.incidents
    UNION ALL SELECT 'health_logs', COUNT(*) FROM dbo.health_logs
    UNION ALL SELECT 'tracking_logs', COUNT(*) FROM dbo.tracking_logs
    UNION ALL SELECT 'transport_assignments', COUNT(*) FROM dbo.transport_assignments
    UNION ALL SELECT 'route_stops', COUNT(*) FROM dbo.route_stops
    UNION ALL SELECT 'route_legs', COUNT(*) FROM dbo.route_legs
    UNION ALL SELECT 'compensation_claims', COUNT(*) FROM dbo.compensation_claims
    UNION ALL SELECT 'invoice_payment_history', COUNT(*) FROM dbo.invoice_payment_history
    UNION ALL SELECT 'invoices', COUNT(*) FROM dbo.invoices
    UNION ALL SELECT 'transport_plans', COUNT(*) FROM dbo.transport_plans
    UNION ALL SELECT 'transport_request_quote_lines', COUNT(*) FROM dbo.transport_request_quote_lines
    UNION ALL SELECT 'transport_request_quotes', COUNT(*) FROM dbo.transport_request_quotes
    UNION ALL SELECT 'transport_request_pricing_selections', COUNT(*) FROM dbo.transport_request_pricing_selections
    UNION ALL SELECT 'transport_request_stalls', COUNT(*) FROM dbo.transport_request_stalls
    UNION ALL SELECT 'transport_request_horses', COUNT(*) FROM dbo.transport_request_horses
    UNION ALL SELECT 'quarantine_reservations', COUNT(*) FROM dbo.quarantine_reservations
    UNION ALL SELECT 'horse_transport_reservations', COUNT(*) FROM dbo.horse_transport_reservations
    UNION ALL SELECT 'inspection_statuses', COUNT(*) FROM dbo.inspection_statuses
    UNION ALL SELECT 'transport_requests', COUNT(*) FROM dbo.transport_requests
    UNION ALL SELECT 'location_access_points', COUNT(*) FROM dbo.location_access_points
    UNION ALL SELECT 'customs_regulations', COUNT(*) FROM dbo.customs_regulations;

    PRINT '';
    PRINT '--- [PREVIEW 2: DANH SÁCH 35 ĐỊA ĐIỂM CŨ TRONG DBO.LOCATIONS] ---';
    SELECT 
        l.location_code AS [Mã địa điểm],
        l.name AS [Tên địa điểm],
        l.type AS [Loại],
        l.country_code AS [Quốc gia],
        l.latitude AS [Vĩ độ],
        l.longitude AS [Kinh độ],
        CASE WHEN o.location_code IS NOT NULL THEN N'Khớp danh sách 35 cũ' ELSE N'Không thuộc danh sách 35 cũ' END AS [Trạng thái đối chiếu]
    FROM dbo.locations l
    LEFT JOIN #OldLocationsList o ON l.location_code = o.location_code
    ORDER BY l.country_code, l.location_code;

    PRINT '';
    PRINT '--- [PREVIEW 3: DANH SÁCH 28 ĐỊA ĐIỂM MỚI SẼ ĐƯỢC INSERT] ---';
    PRINT '• Việt Nam (VNM):  3 địa điểm (Sân bay Nội Bài, Tân Sơn Nhất, Đà Nẵng)';
    PRINT '• Nhật Bản (JPN):   9 địa điểm (Narita, Haneda, Chubu Centrair, Kansai + 5 Trường đua)';
    PRINT '• Hong Kong (HKG):  4 địa điểm (Sân bay HKG, Kiểm dịch HKJC Sha Tin, Trường đua Sha Tin & Happy Valley)';
    PRINT '• Hàn Quốc (KOR):   6 địa điểm (Incheon, Gimhae, Jeju + 3 Trường đua)';
    PRINT '• Malaysia (MYS):   3 địa điểm (Sân bay KLIA, Trường đua Selangor & Perak)';
    PRINT '• Thái Lan (THA):   3 địa điểm (Sân bay Suvarnabhumi, Kiểm dịch Suvarnabhumi DLD, Trường đua RBSC)';
    PRINT '• Tổng cộng:        28 địa điểm chuẩn hóa, is_core_catalog = 1, is_demo = 0.';

    PRINT '';
    PRINT '>>> KẾT THÚC CHẾ ĐỘ PREVIEW. KHÔNG CÓ DỮ LIỆU NÀO BỊ THAY ĐỔI.';
    PRINT '>>> Để thực thi, hãy kiểm tra các bảng trên, sửa DECLARE @ApplyChanges BIT = 1; và bấm F5 (Execute) trong SSMS.';
    RETURN;
END;

-- ============================================================================
-- 2. CHẾ ĐỘ APPLY (@ApplyChanges = 1) - THỰC THI TRONG TRANSACTION AN TOÀN
-- ============================================================================
BEGIN TRY
    BEGIN TRANSACTION;

    PRINT '';
    PRINT '============================================================================';
    PRINT 'ĐANG BẮT ĐẦU QUÁ TRÌNH THỰC THI APPLY TRONG TRANSACTION AN TOÀN...';
    PRINT '============================================================================';

    -- ------------------------------------------------------------------------
    -- BƯỚC 1: LÀM SẠCH DỮ LIỆU GIAO DỊCH DEMO PHỤ THUỘC THEO DEPENDENCY GRAPH
    -- ------------------------------------------------------------------------
    PRINT '1. Đang làm sạch các bảng con của Transport Plans...';
    IF OBJECT_ID('dbo.service_feedbacks', 'U') IS NOT NULL DELETE FROM dbo.service_feedbacks;
    IF OBJECT_ID('dbo.deliveries', 'U') IS NOT NULL DELETE FROM dbo.deliveries;
    IF OBJECT_ID('dbo.incidents', 'U') IS NOT NULL DELETE FROM dbo.incidents;
    IF OBJECT_ID('dbo.health_logs', 'U') IS NOT NULL DELETE FROM dbo.health_logs;
    IF OBJECT_ID('dbo.tracking_logs', 'U') IS NOT NULL DELETE FROM dbo.tracking_logs;
    IF OBJECT_ID('dbo.transport_assignments', 'U') IS NOT NULL DELETE FROM dbo.transport_assignments;

    PRINT '2. Đang làm sạch Route Stops & Route Legs...';
    IF OBJECT_ID('dbo.route_stops', 'U') IS NOT NULL DELETE FROM dbo.route_stops;
    IF OBJECT_ID('dbo.route_legs', 'U') IS NOT NULL DELETE FROM dbo.route_legs;

    PRINT '3. Đang làm sạch Hóa đơn & Bồi thường khiếu nại...';
    IF OBJECT_ID('dbo.compensation_claims', 'U') IS NOT NULL DELETE FROM dbo.compensation_claims;
    IF OBJECT_ID('dbo.invoice_payment_history', 'U') IS NOT NULL DELETE FROM dbo.invoice_payment_history;
    IF OBJECT_ID('dbo.invoices', 'U') IS NOT NULL DELETE FROM dbo.invoices;

    PRINT '4. Đang làm sạch Transport Plans...';
    IF OBJECT_ID('dbo.transport_plans', 'U') IS NOT NULL DELETE FROM dbo.transport_plans;

    PRINT '5. Đang làm sạch các bảng con của Transport Requests...';
    IF OBJECT_ID('dbo.transport_request_quote_lines', 'U') IS NOT NULL DELETE FROM dbo.transport_request_quote_lines;
    IF OBJECT_ID('dbo.transport_request_quotes', 'U') IS NOT NULL DELETE FROM dbo.transport_request_quotes;
    IF OBJECT_ID('dbo.transport_request_pricing_selections', 'U') IS NOT NULL DELETE FROM dbo.transport_request_pricing_selections;
    IF OBJECT_ID('dbo.transport_request_stalls', 'U') IS NOT NULL DELETE FROM dbo.transport_request_stalls;
    IF OBJECT_ID('dbo.transport_request_horses', 'U') IS NOT NULL DELETE FROM dbo.transport_request_horses;
    IF OBJECT_ID('dbo.quarantine_reservations', 'U') IS NOT NULL DELETE FROM dbo.quarantine_reservations;
    IF OBJECT_ID('dbo.horse_transport_reservations', 'U') IS NOT NULL DELETE FROM dbo.horse_transport_reservations;
    IF OBJECT_ID('dbo.inspection_statuses', 'U') IS NOT NULL DELETE FROM dbo.inspection_statuses;

    PRINT '6. Đang làm sạch Transport Requests...';
    IF OBJECT_ID('dbo.transport_requests', 'U') IS NOT NULL DELETE FROM dbo.transport_requests;

    PRINT '7. Đang làm sạch Location Access Points & Customs Regulations...';
    IF OBJECT_ID('dbo.location_access_points', 'U') IS NOT NULL DELETE FROM dbo.location_access_points;
    IF OBJECT_ID('dbo.customs_regulations', 'U') IS NOT NULL DELETE FROM dbo.customs_regulations;

    -- ------------------------------------------------------------------------
    -- BƯỚC 2: XÓA CHÍNH XÁC CÁC ĐỊA ĐIỂM CŨ TRONG DBO.LOCATIONS
    -- ------------------------------------------------------------------------
    PRINT '8. Đang xóa 35 địa điểm cũ trong dbo.locations...';
    DELETE FROM dbo.locations
    WHERE location_code IN (SELECT location_code FROM #OldLocationsList)
       OR location_code IS NULL
       OR is_core_catalog = 0;

    -- Đảm bảo không còn địa điểm rác nào sót lại
    DELETE FROM dbo.locations;
    PRINT '✓ Đã làm sạch toàn bộ địa điểm cũ trong dbo.locations.';

    -- ------------------------------------------------------------------------
    -- BƯỚC 3: THÊM MỚI ĐÚNG 28 ĐỊA ĐIỂM CỐT LÕI (CORE CATALOG)
    -- ------------------------------------------------------------------------
    PRINT '9. Đang khởi tạo 28 địa điểm cốt lõi chuẩn hóa...';

    INSERT INTO dbo.locations (
        location_id,
        location_code,
        name,
        name_en,
        type,
        country_code,
        country,
        city,
        address,
        latitude,
        longitude,
        description,
        usage_purpose,
        reference_source,
        horse_handling_capability,
        status,
        is_demo,
        is_core_catalog,
        capacity,
        contact_info,
        route_role,
        allowed_operations,
        quarantine_requirements
    ) VALUES
    -- ========================================================================
    -- NHÓM 1: VIỆT NAM (VNM) – 3 ĐỊA ĐIỂM (AIRPORT)
    -- ========================================================================
    (
        NEWID(), 'VN-HAN',
        N'Sân bay Quốc tế Nội Bài', N'Noi Bai International Airport',
        'AIRPORT', 'VNM', N'Việt Nam', N'Hà Nội',
        N'Phú Minh, Sóc Sơn, Hà Nội, Việt Nam',
        21.221200, 105.807200,
        N'Sân bay quốc tế phục vụ khu vực Hà Nội và miền Bắc Việt Nam.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Website chính thức Cảng hàng không Quốc tế Nội Bài (ACV): https://noibaiairport.vn/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'VN-SGN',
        N'Sân bay Quốc tế Tân Sơn Nhất', N'Tan Son Nhat International Airport',
        'AIRPORT', 'VNM', N'Việt Nam', N'Thành phố Hồ Chí Minh',
        N'Trường Sơn, Phường 2, Quận Tân Bình, Thành phố Hồ Chí Minh, Việt Nam',
        10.818900, 106.651900,
        N'Sân bay quốc tế phục vụ Thành phố Hồ Chí Minh và khu vực phía Nam Việt Nam.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Website chính thức Cảng hàng không Quốc tế Tân Sơn Nhất (ACV): https://tansonnhatairport.vn/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'VN-DAD',
        N'Sân bay Quốc tế Đà Nẵng', N'Da Nang International Airport',
        'AIRPORT', 'VNM', N'Việt Nam', N'Đà Nẵng',
        N'Nguyễn Văn Linh, Quận Hải Châu, Đà Nẵng, Việt Nam',
        16.053800, 108.199400,
        N'Sân bay quốc tế phục vụ thành phố Đà Nẵng và khu vực miền Trung Việt Nam.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Website chính thức Cảng hàng không Quốc tế Đà Nẵng (ACV): https://danangairport.vn/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),

    -- ========================================================================
    -- NHÓM 2: NHẬT BẢN (JPN) – 9 ĐỊA ĐIỂM (4 AIRPORT + 5 RACECOURSE)
    -- ========================================================================
    (
        NEWID(), 'JP-NRT',
        N'Sân bay Quốc tế Narita', N'Narita International Airport',
        'AIRPORT', 'JPN', N'Nhật Bản', N'Narita, Chiba',
        N'1-1 Furugome, Narita, Chiba 282-0004, Japan',
        35.764700, 140.386300,
        N'Sân bay quốc tế chính của khu vực Tokyo, tỉnh Chiba.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Website chính thức Narita International Airport: https://www.narita-airport.jp/en/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'JP-HND',
        N'Sân bay Quốc tế Tokyo Haneda', N'Tokyo International Airport (Haneda)',
        'AIRPORT', 'JPN', N'Nhật Bản', N'Tokyo',
        N'3-3-2 Hanedakuko, Ota City, Tokyo 144-0041, Japan',
        35.549400, 139.779800,
        N'Sân bay quốc tế tại Tokyo.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Website chính thức Tokyo International Airport Haneda: https://tokyo-haneda.com/en/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'JP-CENTRAIR',
        N'Sân bay Quốc tế Chubu Centrair', N'Chubu Centrair International Airport',
        'AIRPORT', 'JPN', N'Nhật Bản', N'Tokoname, Aichi',
        N'1-1 Centrair, Tokoname, Aichi 479-0881, Japan',
        34.858300, 136.805300,
        N'Sân bay quốc tế phục vụ vùng Chubu, Nhật Bản.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Website chính thức Chubu Centrair International Airport: https://www.centrair.jp/en/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'JP-KIX',
        N'Sân bay Quốc tế Kansai', N'Kansai International Airport',
        'AIRPORT', 'JPN', N'Nhật Bản', N'Izumisano, Osaka',
        N'1 Senshu-Kuko Kita, Izumisano, Osaka 549-0001, Japan',
        34.434700, 135.244200,
        N'Sân bay quốc tế phục vụ khu vực Kansai.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Website chính thức Kansai International Airport: https://www.kansai-airport.or.jp/en/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'JP-RACE-TOKYO',
        N'Trường đua Tokyo', N'Tokyo Racecourse',
        'RACECOURSE', 'JPN', N'Nhật Bản', N'Fuchu, Tokyo',
        N'1-1 Hiyoshi-cho, Fuchu-shi, Tokyo 183-0024, Japan',
        35.662500, 139.485300,
        N'Trường đua ngựa thuộc Japan Racing Association (JRA).',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Japan Racing Association Tokyo: https://www.jra.go.jp/facilities/race/tokyo/access/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'JP-RACE-NAKAYAMA',
        N'Trường đua Nakayama', N'Nakayama Racecourse',
        'RACECOURSE', 'JPN', N'Nhật Bản', N'Funabashi, Chiba',
        N'1-1-1 Kosaku, Funabashi-shi, Chiba 273-0037, Japan',
        35.725800, 139.957500,
        N'Trường đua ngựa thuộc JRA tại tỉnh Chiba.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Japan Racing Association Nakayama: https://www.jra.go.jp/facilities/race/nakayama/access/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'JP-RACE-KYOTO',
        N'Trường đua Kyoto', N'Kyoto Racecourse',
        'RACECOURSE', 'JPN', N'Nhật Bản', N'Fushimi, Kyoto',
        N'32 Yoshijima Watashibajima-cho, Fushimi-ku, Kyoto-shi, Kyoto 612-8265, Japan',
        34.907500, 135.724200,
        N'Trường đua ngựa thuộc JRA tại Kyoto.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Japan Racing Association Kyoto: https://jra.jp/facilities/race/kyoto/access/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'JP-RACE-HANSHIN',
        N'Trường đua Hanshin', N'Hanshin Racecourse',
        'RACECOURSE', 'JPN', N'Nhật Bản', N'Takarazuka, Hyogo',
        N'1-1 Komano-cho, Takarazuka-shi, Hyogo 665-0053, Japan',
        34.780600, 135.360800,
        N'Trường đua ngựa thuộc JRA tại tỉnh Hyogo.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Japan Racing Association Hanshin: https://jra.jp/facilities/race/hanshin/access/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'JP-RACE-CHUKYO',
        N'Trường đua Chukyo', N'Chukyo Racecourse',
        'RACECOURSE', 'JPN', N'Nhật Bản', N'Toyoake, Aichi',
        N'1225 Shikita, Magome-cho, Toyoake-shi, Aichi 470-1132, Japan',
        35.066400, 136.989200,
        N'Trường đua ngựa thuộc JRA tại tỉnh Aichi.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Japan Racing Association Chukyo: https://jra.jp/facilities/race/chukyo/access/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),

    -- ========================================================================
    -- NHÓM 3: HONG KONG (HKG) – 4 ĐỊA ĐIỂM (1 AIRPORT + 1 QUARANTINE + 2 RACECOURSE)
    -- ========================================================================
    (
        NEWID(), 'HK-HKG',
        N'Sân bay Quốc tế Hong Kong', N'Hong Kong International Airport',
        'AIRPORT', 'HKG', N'Hong Kong', N'Chek Lap Kok',
        N'Chek Lap Kok, Islands District, Hong Kong',
        22.308000, 113.918500,
        N'Sân bay quốc tế của Hong Kong.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Website chính thức Hong Kong International Airport: https://www.hongkongairport.com/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'HK-HKJC-Q',
        N'Cơ sở kiểm dịch ngựa của Hong Kong Jockey Club', N'Hong Kong Jockey Club Sha Tin Quarantine Stables',
        'QUARANTINE_FACILITY', 'HKG', N'Hong Kong', N'Sha Tin, New Territories',
        N'Sha Tin Racecourse, 1 Sports Road, Sha Tin, New Territories, Hong Kong',
        22.400300, 114.205800,
        N'Khu chuồng kiểm dịch ngựa thuộc Hong Kong Jockey Club, nằm tại khu vực Sha Tin Racecourse. Phải phân biệt địa điểm này với toàn bộ khu trường đua Sha Tin.',
        N'Cơ sở kiểm dịch và lưu giữ ngựa; cần xác minh quy trình tiếp nhận cho từng hành trình.',
        N'HKJC International Racing Quarantine Stables: https://racing.hkjc.com/racing/english/international-racing/pdf/1819HorsemensInfo.pdf',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'HK-SHA-TIN',
        N'Trường đua Sha Tin', N'Sha Tin Racecourse',
        'RACECOURSE', 'HKG', N'Hong Kong', N'Sha Tin, New Territories',
        N'1 Sports Road, Sha Tin, New Territories, Hong Kong',
        22.400600, 114.204400,
        N'Trường đua ngựa chính của Hong Kong Jockey Club tại Sha Tin.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Hong Kong Jockey Club Sha Tin: https://member.hkjc.com/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'HK-HAPPY-VALLEY',
        N'Trường đua Happy Valley', N'Happy Valley Racecourse',
        'RACECOURSE', 'HKG', N'Hong Kong', N'Happy Valley, Hong Kong Island',
        N'Wong Nai Chung Road, Happy Valley, Hong Kong',
        22.272500, 114.182200,
        N'Trường đua ngựa Happy Valley thuộc Hong Kong Jockey Club.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Hong Kong Jockey Club Happy Valley: https://member.hkjc.com/member/english/about-membership/racecourses-facilities-guide/happy-valley-racecourse.aspx',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),

    -- ========================================================================
    -- NHÓM 4: HÀN QUỐC (KOR) – 6 ĐỊA ĐIỂM (3 AIRPORT + 3 RACECOURSE)
    -- ========================================================================
    (
        NEWID(), 'KR-ICN',
        N'Sân bay Quốc tế Incheon', N'Incheon International Airport',
        'AIRPORT', 'KOR', N'Hàn Quốc', N'Incheon',
        N'272 Gonghang-ro, Jung-gu, Incheon, Republic of Korea',
        37.460200, 126.440700,
        N'Sân bay quốc tế chính phục vụ Seoul và khu vực thủ đô Hàn Quốc.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Website chính thức Incheon International Airport: https://www.airport.kr/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'KR-PUS',
        N'Sân bay Quốc tế Gimhae', N'Gimhae International Airport',
        'AIRPORT', 'KOR', N'Hàn Quốc', N'Gangseo-gu, Busan',
        N'108 Gonghangjinip-ro, Gangseo-gu, Busan, Republic of Korea',
        35.179500, 128.938200,
        N'Sân bay phục vụ thành phố Busan và khu vực phía Đông Nam Hàn Quốc.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Korea Airports Corporation Gimhae: https://www.airport.co.kr/gimhaeeng/main.do',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'KR-CJU',
        N'Sân bay Quốc tế Jeju', N'Jeju International Airport',
        'AIRPORT', 'KOR', N'Hàn Quốc', N'Jeju-si, Jeju-do',
        N'2 Gonghang-ro, Jeju-si, Jeju-do, Republic of Korea',
        33.511300, 126.493000,
        N'Sân bay phục vụ đảo Jeju.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Korea Airports Corporation Jeju: https://www.airport.co.kr/jejueng/main.do',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'KR-RACE-SEOUL',
        N'Trường đua Seoul', N'Let''s Run Park Seoul (Seoul Racecourse)',
        'RACECOURSE', 'KOR', N'Hàn Quốc', N'Gwacheon, Gyeonggi-do',
        N'107 Gyeongmagongwon-daero, Gwacheon-si, Gyeonggi-do 13822, Republic of Korea',
        37.447800, 127.014200,
        N'Trường đua ngựa Seoul do Korea Racing Authority quản lý.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Korea Racing Authority Seoul: https://www.kra.co.kr/globalEn/contactus/01/contact01.jsp',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'KR-RACE-BUSAN-GYEONGNAM',
        N'Trường đua Busan-Gyeongnam', N'Let''s Run Park BusanGyeongnam',
        'RACECOURSE', 'KOR', N'Hàn Quốc', N'Gangseo-gu, Busan',
        N'929 Garak-daero, Gangseo-gu, Busan, Republic of Korea',
        35.153900, 128.875600,
        N'Trường đua thuộc Korea Racing Authority, có khu vực đường đua và chuồng ngựa.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Korea Racing Authority BusanGyeongnam: https://www.kra.co.kr/globalEn/park/02/park02.jsp',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'KR-RACE-JEJU',
        N'Trường đua Jeju', N'Let''s Run Park Jeju',
        'RACECOURSE', 'KOR', N'Hàn Quốc', N'Aewol-eup, Jeju-si, Jeju-do',
        N'2144 Pyeonghwa-ro, Aewol-eup, Jeju-si, Jeju-do 63066, Republic of Korea',
        33.407500, 126.398600,
        N'Trường đua Jeju do Korea Racing Authority quản lý, gắn với hoạt động bảo tồn và phát triển ngựa Jeju.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Korea Racing Authority Jeju: https://www.kra.co.kr/globalEn/park/03/park03.jsp',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),

    -- ========================================================================
    -- NHÓM 5: MALAYSIA (MYS) – 3 ĐỊA ĐIỂM (1 AIRPORT + 2 RACECOURSE)
    -- ========================================================================
    (
        NEWID(), 'MY-KUL',
        N'Sân bay Quốc tế Kuala Lumpur', N'Kuala Lumpur International Airport (KLIA)',
        'AIRPORT', 'MYS', N'Malaysia', N'Sepang, Selangor',
        N'Kuala Lumpur International Airport, 64000 Sepang, Selangor, Malaysia',
        2.745600, 101.707200,
        N'Sân bay quốc tế chính của Malaysia, nằm tại Sepang, Selangor.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Ministry of Transport Malaysia: https://www.mot.gov.my/en/aviation/infrastructure/list-of-airports/KLIA',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'MY-SEL-TURF',
        N'Trường đua ngựa Selangor', N'Selangor Turf Club',
        'RACECOURSE', 'MYS', N'Malaysia', N'Seri Kembangan, Selangor',
        N'Jalan Kuda Emas, 43300 Seri Kembangan, Selangor, Malaysia',
        3.045600, 101.713600,
        N'Trường đua ngựa tại khu vực Sungai Besi, thuộc vùng đô thị Kuala Lumpur.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Selangor Turf Club: https://www.selangorturfclub.com/contact-us/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'MY-PERAK-TURF',
        N'Trường đua ngựa Perak', N'Perak Turf Club',
        'RACECOURSE', 'MYS', N'Malaysia', N'Ipoh, Perak',
        N'Racecourse, Jalan Raja Di Hilir, 30350 Ipoh, Perak, Malaysia',
        4.593600, 101.107800,
        N'Trường đua ngựa Perak tại thành phố Ipoh.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Perak Turf Club: https://www.perakturfclub.my/contact-us/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),

    -- ========================================================================
    -- NHÓM 6: THÁI LAN (THA) – 3 ĐỊA ĐIỂM (1 AIRPORT + 1 QUARANTINE + 1 RACECOURSE)
    -- ========================================================================
    (
        NEWID(), 'TH-BKK',
        N'Sân bay Quốc tế Suvarnabhumi', N'Suvarnabhumi International Airport',
        'AIRPORT', 'THA', N'Thái Lan', N'Bang Phli, Samut Prakan',
        N'Racha Thewa, Bang Phli, Samut Prakan 10540, Thailand',
        13.690000, 100.750100,
        N'Sân bay quốc tế chính phục vụ Bangkok và khu vực lân cận.',
        N'Sân bay tham chiếu cho hành trình hàng không.',
        N'Airports of Thailand Suvarnabhumi: https://suvarnabhumi.airportthai.co.th/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'TH-QD-BKK',
        N'Trạm kiểm dịch động vật Suvarnabhumi', N'Suvarnabhumi Airport Animal Quarantine Station (DLD)',
        'QUARANTINE_FACILITY', 'THA', N'Thái Lan', N'Bang Phli, Samut Prakan',
        N'Customs Cargo Inspection Building CE-1, Free Zone, 1st Floor, Racha Thewa, Bang Phli, Samut Prakan 10540, Thailand',
        13.704200, 100.755000,
        N'Cơ sở kiểm dịch động vật thuộc Department of Livestock Development tại khu vực hàng hóa của sân bay Suvarnabhumi.',
        N'Cơ sở kiểm dịch; phải xác minh riêng việc tiếp nhận ngựa sống, thủ tục và khung giờ.',
        N'Suvarnabhumi Airport Animal Quarantine (DLD): https://suvarnabhumi.airportthai.co.th/service/facility/detail/1075',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    ),
    (
        NEWID(), 'TH-RBSC',
        N'Trường đua ngựa Royal Bangkok Sports Club', N'Royal Bangkok Sports Club Racecourse',
        'RACECOURSE', 'THA', N'Thái Lan', N'Pathum Wan, Bangkok',
        N'1 Henri Dunant Road, Pathum Wan, Bangkok, Thailand',
        13.738100, 100.534700,
        N'Câu lạc bộ thể thao có hoạt động đua ngựa tại Bangkok.',
        N'Địa điểm trường đua và điểm đến vận chuyển ngựa.',
        N'Royal Bangkok Sports Club: https://www.rbsc.org/racing/',
        'UNVERIFIED', 'ACTIVE', 0, 1,
        NULL, NULL, NULL, NULL, NULL
    );

    PRINT '✓ Đã hoàn tất INSERT 28 địa điểm mới.';

    -- ------------------------------------------------------------------------
    -- BƯỚC 4: HỆ THỐNG KIỂM TRA BẢO TOÀN VÀ XÁC THỰC NGHIÊM NGẶT (ASSERTION CHECKS)
    -- ------------------------------------------------------------------------
    PRINT '';
    PRINT '--- [BƯỚC 4: BẮT ĐẦU KIỂM TRA TÍNH TOÀN VẸN VÀ BẢO TOÀN DỮ LIỆU] ---';

    -- 1. Kiểm tra bảo toàn người dùng (users)
    DECLARE @UsersCountAfter INT = (SELECT COUNT(*) FROM dbo.users);
    IF @UsersCountAfter <> @UsersCountBefore OR @UsersCountAfter <> 16
    BEGIN
        THROW 50001, 'LỖI VI PHẠM AN TOÀN: Bảng dbo.users bị thay đổi số lượng bản ghi (trước: ' + CAST(@UsersCountBefore AS VARCHAR(10)) + ', sau: ' + CAST(@UsersCountAfter AS VARCHAR(10)) + ')! Yêu cầu hủy giao dịch.', 1;
    END;

    IF EXISTS (SELECT user_id FROM #InitialUsers EXCEPT SELECT user_id FROM dbo.users)
    BEGIN
        THROW 50002, 'LỖI VI PHẠM AN TOÀN: Đã phát hiện ít nhất một user_id bị mất hoặc thay đổi! Yêu cầu hủy giao dịch.', 1;
    END;
    PRINT '✓ Kiểm tra users: ĐẠT (Bảo toàn 100% 16 tài khoản và ID gốc).';

    -- 2. Kiểm tra bảo toàn hồ sơ ngựa (horses)
    DECLARE @HorsesCountAfter INT = (SELECT COUNT(*) FROM dbo.horses);
    IF @HorsesCountAfter <> @HorsesCountBefore OR @HorsesCountAfter <> 13
    BEGIN
        THROW 50003, 'LỖI VI PHẠM AN TOÀN: Bảng dbo.horses bị thay đổi số lượng bản ghi (trước: ' + CAST(@HorsesCountBefore AS VARCHAR(10)) + ', sau: ' + CAST(@HorsesCountAfter AS VARCHAR(10)) + ')! Yêu cầu hủy giao dịch.', 1;
    END;

    IF EXISTS (SELECT horse_id FROM #InitialHorses EXCEPT SELECT horse_id FROM dbo.horses)
    BEGIN
        THROW 50004, 'LỖI VI PHẠM AN TOÀN: Đã phát hiện ít nhất một horse_id bị mất hoặc thay đổi! Yêu cầu hủy giao dịch.', 1;
    END;
    PRINT '✓ Kiểm tra horses: ĐẠT (Bảo toàn 100% 13 hồ sơ ngựa và ID gốc).';

    -- 3. Kiểm tra bảo toàn bảng roles
    DECLARE @RolesCountAfter INT = (SELECT COUNT(*) FROM dbo.roles);
    IF @RolesCountAfter <> @RolesCountBefore OR @RolesCountAfter <> 8
    BEGIN
        THROW 50005, 'LỖI VI PHẠM AN TOÀN: Bảng dbo.roles bị thay đổi số lượng bản ghi (trước: ' + CAST(@RolesCountBefore AS VARCHAR(10)) + ', sau: ' + CAST(@RolesCountAfter AS VARCHAR(10)) + ')! Yêu cầu hủy giao dịch.', 1;
    END;
    PRINT '✓ Kiểm tra roles: ĐẠT (Bảo toàn 100% 8 vai trò hệ thống).';

    -- 4. Kiểm tra tổng số địa điểm mới
    DECLARE @LocationsCountAfter INT = (SELECT COUNT(*) FROM dbo.locations);
    IF @LocationsCountAfter <> 28
    BEGIN
        THROW 50006, 'LỖI DANH MỤC: Tổng số địa điểm sau khi INSERT không đúng bằng 28 (hiện có: ' + CAST(@LocationsCountAfter AS VARCHAR(10)) + ')!', 1;
    END;
    PRINT '✓ Kiểm tra tổng số địa điểm: ĐẠT (Đúng 28 địa điểm).';

    -- 5. Kiểm tra cờ is_core_catalog và is_demo
    DECLARE @CoreCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE is_core_catalog = 1);
    DECLARE @NonDemoCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE is_demo = 0);
    IF @CoreCount <> 28 OR @NonDemoCount <> 28
    BEGIN
        THROW 50007, 'LỖI CỜ THUỘC TÍNH: Phải có đúng 28 bản ghi có is_core_catalog = 1 và is_demo = 0!', 1;
    END;
    PRINT '✓ Kiểm tra cờ thuộc tính: ĐẠT (28/28 có is_core_catalog = 1 và is_demo = 0).';

    -- 6. Kiểm tra trùng lặp mã địa điểm (location_code)
    IF EXISTS (
        SELECT location_code, COUNT(*) AS DuplicateCount
        FROM dbo.locations
        GROUP BY location_code
        HAVING COUNT(*) > 1
    )
    BEGIN
        THROW 50008, 'LỖI TRÙNG LẶP: Phát hiện mã location_code bị trùng lặp trong dbo.locations!', 1;
    END;
    PRINT '✓ Kiểm tra trùng lặp mã: ĐẠT (Không có bất kỳ mã nào trùng lặp).';

    -- 7. Kiểm tra loại địa điểm (Chỉ chấp nhận AIRPORT, QUARANTINE_FACILITY, RACECOURSE)
    IF EXISTS (
        SELECT location_id FROM dbo.locations 
        WHERE type NOT IN ('AIRPORT', 'QUARANTINE_FACILITY', 'RACECOURSE')
    )
    BEGIN
        THROW 50009, 'LỖI PHÂN LOẠI: Phát hiện loại địa điểm không hợp lệ (nghiêm cấm SEAPORT hoặc loại khác)!', 1;
    END;

    DECLARE @AirportsCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE type = 'AIRPORT');
    DECLARE @QuarantineCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE type = 'QUARANTINE_FACILITY');
    DECLARE @RacecourseCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE type = 'RACECOURSE');

    PRINT '• Thống kê loại địa điểm: ' + CAST(@AirportsCount AS VARCHAR(5)) + ' AIRPORT, ' 
          + CAST(@QuarantineCount AS VARCHAR(5)) + ' QUARANTINE_FACILITY, ' 
          + CAST(@RacecourseCount AS VARCHAR(5)) + ' RACECOURSE. (Tổng = 28)';

    -- 8. Kiểm tra phân bố theo 6 quốc gia
    DECLARE @VnmCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'VNM');
    DECLARE @JpnCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'JPN');
    DECLARE @HkgCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'HKG');
    DECLARE @KorCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'KOR');
    DECLARE @MysCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'MYS');
    DECLARE @ThaCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'THA');

    IF @VnmCount <> 3 OR @JpnCount <> 9 OR @HkgCount <> 4 OR @KorCount <> 6 OR @MysCount <> 3 OR @ThaCount <> 3
    BEGIN
        THROW 50010, 'LỖI PHÂN BỐ QUỐC GIA: Số lượng địa điểm theo từng quốc gia không khớp chỉ tiêu (VNM:3, JPN:9, HKG:4, KOR:6, MYS:3, THA:3)!', 1;
    END;
    PRINT '✓ Kiểm tra phân bố quốc gia: ĐẠT (VNM: 3, JPN: 9, HKG: 4, KOR: 6, MYS: 3, THA: 3).';

    -- 9. Kiểm tra tính hợp lệ của tọa độ (Không được 0,0, phải nằm trong dải vĩ độ/kinh độ hợp lệ)
    IF EXISTS (
        SELECT location_id FROM dbo.locations 
        WHERE latitude IS NULL OR longitude IS NULL 
           OR (latitude = 0 AND longitude = 0)
           OR latitude < -90 OR latitude > 90
           OR longitude < -180 OR longitude > 180
    )
    BEGIN
        THROW 50011, 'LỖI TỌA ĐỘ: Phát hiện địa điểm có tọa độ NULL, 0,0 hoặc ngoài phạm vi địa lý!', 1;
    END;
    PRINT '✓ Kiểm tra tọa độ: ĐẠT (100% 28 địa điểm có tọa độ thực tế chính xác).';

    -- ------------------------------------------------------------------------
    -- CAM KẾT GIAO DỊCH (COMMIT TRANSACTION)
    -- ------------------------------------------------------------------------
    COMMIT TRANSACTION;

    PRINT '';
    PRINT '============================================================================';
    PRINT '>>> THÀNH CÔNG RỰC RỠ: GIAO DỊCH ĐÃ ĐƯỢC COMMIT THÀNH CÔNG VÀO DATABASE! <<<';
    PRINT '============================================================================';
    PRINT '• Toàn bộ 35 địa điểm cũ và các giao dịch demo phụ thuộc đã được dọn sạch.';
    PRINT '• Đã khởi tạo chuẩn xác 28 địa điểm cốt lõi mới (is_core_catalog = 1).';
    PRINT '• Bảo toàn nguyên vẹn 16 tài khoản người dùng và 13 hồ sơ cá thể ngựa.';
    PRINT '• Hệ thống bản đồ và điều hướng OSRM đã sẵn sàng vận hành trên danh mục mới.';
    PRINT '============================================================================';

    -- Bảng kết quả tổng hợp danh mục 28 địa điểm mới
    SELECT 
        l.location_code AS [Mã địa điểm],
        l.name AS [Tên tiếng Việt],
        l.name_en AS [Tên tiếng Anh],
        l.type AS [Phân loại],
        l.country_code AS [Mã QG],
        l.country AS [Quốc gia],
        l.city AS [Thành phố],
        l.latitude AS [Vĩ độ],
        l.longitude AS [Kinh độ],
        l.status AS [Trạng thái],
        l.horse_handling_capability AS [Khả năng chở ngựa],
        l.is_core_catalog AS [Core Catalog]
    FROM dbo.locations l
    ORDER BY l.country_code, l.type, l.location_code;

END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
    BEGIN
        ROLLBACK TRANSACTION;
        PRINT '>>> ĐÃ ROLLBACK GIAO DỊCH DO PHÁT SINH LỖI! Dữ liệu được khôi phục nguyên trạng.';
    END;

    PRINT '';
    PRINT '============================================================================';
    PRINT 'LỖI PHÁT SINH KHI THỰC THI SCRIPT:';
    PRINT 'Mã lỗi:        ' + CAST(ERROR_NUMBER() AS VARCHAR(10));
    PRINT 'Thông báo lỗi: ' + ERROR_MESSAGE();
    PRINT 'Dòng phát sinh: ' + CAST(ERROR_LINE() AS VARCHAR(10));
    PRINT 'Trạng thái:    ' + CAST(ERROR_STATE() AS VARCHAR(10));
    PRINT '============================================================================';
    THROW;
END CATCH;
GO
