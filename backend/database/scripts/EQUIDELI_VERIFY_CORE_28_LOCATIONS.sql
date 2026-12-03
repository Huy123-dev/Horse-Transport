-- ============================================================================
-- EQUIDELI – CROSS-BORDER RACEHORSE TRANSPORT MANAGEMENT SYSTEM
-- SCRIPT 3: KIỂM TRA & XÁC NHẬN HỆ THỐNG SAU KHI CHUẨN HÓA (VERIFICATION)
-- File: backend/database/scripts/EQUIDELI_VERIFY_CORE_28_LOCATIONS.sql
-- ============================================================================
-- MỤC ĐÍCH:
-- Đây là script CHỈ ĐỌC (READ-ONLY) để Quản trị viên chạy sau khi đã thực thi
-- Script 1 (Prepare) hoặc Script 2 (Cleanup).
-- Script kiểm tra toàn diện 10 tiêu chí nghiệm thu và in báo cáo PASS / FAIL rõ ràng.
-- ============================================================================

USE HorseTransportManagementDB;
GO

SET NOCOUNT ON;

PRINT '============================================================================';
PRINT 'EQUIDELI: BÁO CÁO NGHIỆM THU DANH MỤC 28 ĐỊA ĐIỂM CỐT LÕI (CORE CATALOG)';
PRINT 'Thời điểm kiểm tra: ' + CONVERT(VARCHAR(30), GETDATE(), 120);
PRINT '============================================================================';

-- Bảng tạm ghi nhận kết quả từng tiêu chí
IF OBJECT_ID('tempdb..#VerifyResults') IS NOT NULL DROP TABLE #VerifyResults;
CREATE TABLE #VerifyResults (
    CheckId INT IDENTITY(1,1) PRIMARY KEY,
    CheckName NVARCHAR(100),
    Expected NVARCHAR(100),
    Actual NVARCHAR(100),
    Status VARCHAR(10)
);

-- 1. Kiểm tra tổng số Locations
DECLARE @TotalLocations INT = (SELECT COUNT(*) FROM dbo.locations);
INSERT INTO #VerifyResults (CheckName, Expected, Actual, Status)
VALUES (N'Tổng số địa điểm trong dbo.locations', N'28 địa điểm', CAST(@TotalLocations AS NVARCHAR(50)) + N' địa điểm',
        CASE WHEN @TotalLocations = 28 THEN 'PASS' ELSE 'FAIL' END);

-- 2. Kiểm tra số địa điểm theo cờ is_core_catalog = 1
DECLARE @CoreLocations INT = (SELECT COUNT(*) FROM dbo.locations WHERE is_core_catalog = 1);
INSERT INTO #VerifyResults (CheckName, Expected, Actual, Status)
VALUES (N'Số địa điểm có is_core_catalog = 1', N'28 địa điểm', CAST(@CoreLocations AS NVARCHAR(50)) + N' địa điểm',
        CASE WHEN @CoreLocations = 28 THEN 'PASS' ELSE 'FAIL' END);

-- 3. Kiểm tra không còn địa điểm is_core_catalog = 0
DECLARE @LegacyLocations INT = (SELECT COUNT(*) FROM dbo.locations WHERE is_core_catalog = 0);
INSERT INTO #VerifyResults (CheckName, Expected, Actual, Status)
VALUES (N'Số địa điểm cũ ngoài core (is_core_catalog = 0)', N'0 địa điểm', CAST(@LegacyLocations AS NVARCHAR(50)) + N' địa điểm',
        CASE WHEN @LegacyLocations = 0 THEN 'PASS' ELSE 'FAIL' END);

-- 4. Kiểm tra phân loại Type (AIRPORT, QUARANTINE_FACILITY, RACECOURSE)
DECLARE @AirportCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE type = 'AIRPORT');
DECLARE @QuarantineCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE type = 'QUARANTINE_FACILITY');
DECLARE @RacecourseCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE type = 'RACECOURSE');
DECLARE @SeaportCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE type = 'SEAPORT' OR name LIKE N'%Cảng%' OR name_en LIKE '%Port%');

INSERT INTO #VerifyResults (CheckName, Expected, Actual, Status)
VALUES (N'Phân bổ Type (Airport / Quarantine / Racecourse)', N'13 / 2 / 13', 
        CAST(@AirportCount AS NVARCHAR(10)) + N' / ' + CAST(@QuarantineCount AS NVARCHAR(10)) + N' / ' + CAST(@RacecourseCount AS NVARCHAR(10)),
        CASE WHEN @AirportCount = 13 AND @QuarantineCount = 2 AND @RacecourseCount = 13 THEN 'PASS' ELSE 'FAIL' END);

INSERT INTO #VerifyResults (CheckName, Expected, Actual, Status)
VALUES (N'Số lượng Cảng biển (SEAPORT) còn tồn tại', N'0 cảng biển', CAST(@SeaportCount AS NVARCHAR(50)) + N' cảng biển',
        CASE WHEN @SeaportCount = 0 THEN 'PASS' ELSE 'FAIL' END);

-- 5. Kiểm tra phân bổ theo 6 Quốc gia
DECLARE @VnmCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'VNM');
DECLARE @JpnCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'JPN');
DECLARE @HkgCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'HKG');
DECLARE @KorCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'KOR');
DECLARE @MysCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'MYS');
DECLARE @ThaCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE country_code = 'THA');

INSERT INTO #VerifyResults (CheckName, Expected, Actual, Status)
VALUES (N'Phân bổ 6 Quốc gia (VNM/JPN/HKG/KOR/MYS/THA)', N'3 / 9 / 4 / 6 / 3 / 3',
        CAST(@VnmCount AS NVARCHAR(10)) + N'/' + CAST(@JpnCount AS NVARCHAR(10)) + N'/' + CAST(@HkgCount AS NVARCHAR(10)) + N'/' + CAST(@KorCount AS NVARCHAR(10)) + N'/' + CAST(@MysCount AS NVARCHAR(10)) + N'/' + CAST(@ThaCount AS NVARCHAR(10)),
        CASE WHEN @VnmCount = 3 AND @JpnCount = 9 AND @HkgCount = 4 AND @KorCount = 6 AND @MysCount = 3 AND @ThaCount = 3 THEN 'PASS' ELSE 'FAIL' END);

-- 6. Bảo toàn Users
DECLARE @UsersCount INT = (SELECT COUNT(*) FROM dbo.users);
INSERT INTO #VerifyResults (CheckName, Expected, Actual, Status)
VALUES (N'Bảo toàn tài khoản người dùng (dbo.users)', N'16 users', CAST(@UsersCount AS NVARCHAR(50)) + N' users',
        CASE WHEN @UsersCount = 16 THEN 'PASS' ELSE 'FAIL' END);

-- 7. Bảo toàn Horses
DECLARE @HorsesCount INT = (SELECT COUNT(*) FROM dbo.horses);
INSERT INTO #VerifyResults (CheckName, Expected, Actual, Status)
VALUES (N'Bảo toàn hồ sơ cá thể ngựa (dbo.horses)', N'13 horses', CAST(@HorsesCount AS NVARCHAR(50)) + N' horses',
        CASE WHEN @HorsesCount = 13 THEN 'PASS' ELSE 'FAIL' END);

-- 8. Kiểm tra tính toàn vẹn (Không có Request mồ côi)
DECLARE @OrphanRequests INT = (
    SELECT COUNT(*) FROM dbo.transport_requests r
    LEFT JOIN dbo.locations o ON r.origin_location_id = o.location_id
    LEFT JOIN dbo.locations d ON r.destination_location_id = d.location_id
    WHERE o.location_id IS NULL OR d.location_id IS NULL
);
INSERT INTO #VerifyResults (CheckName, Expected, Actual, Status)
VALUES (N'Đơn vận chuyển mồ côi (trỏ đến location rác)', N'0 đơn', CAST(@OrphanRequests AS NVARCHAR(50)) + N' đơn',
        CASE WHEN @OrphanRequests = 0 THEN 'PASS' ELSE 'FAIL' END);

-- 9. Kiểm tra tính toàn vẹn (Không có Route Stop mồ côi)
DECLARE @OrphanStops INT = (
    SELECT COUNT(*) FROM dbo.route_stops s
    LEFT JOIN dbo.locations l ON s.location_id = l.location_id
    WHERE l.location_id IS NULL
);
INSERT INTO #VerifyResults (CheckName, Expected, Actual, Status)
VALUES (N'Mốc hành trình mồ côi (trỏ đến location rác)', N'0 mốc', CAST(@OrphanStops AS NVARCHAR(50)) + N' mốc',
        CASE WHEN @OrphanStops = 0 THEN 'PASS' ELSE 'FAIL' END);

-- In bảng kết quả tổng hợp
PRINT '';
PRINT '--- [BẢNG TỔNG HỢP KẾT QUẢ KIỂM TRA (VERIFICATION REPORT)] ---';
SELECT 
    CheckId AS [STT],
    CheckName AS [Tiêu chí kiểm tra],
    Expected AS [Kỳ vọng chuẩn],
    Actual AS [Thực tế hiện tại],
    Status AS [Kết luận]
FROM #VerifyResults;

-- Chi tiết phân loại theo quốc gia
PRINT '';
PRINT '--- [CHI TIẾT DANH MỤC 28 ĐỊA ĐIỂM HIỆN TẠI] ---';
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
ORDER BY country_code, type, location_code;

-- Đánh giá chung
IF EXISTS (SELECT 1 FROM #VerifyResults WHERE Status = 'FAIL')
BEGIN
    PRINT '';
    PRINT '>>> CẢNH BÁO: Còn một số tiêu chí chưa đạt (FAIL). Hãy kiểm tra lại kết quả ở bảng trên!';
END
ELSE
BEGIN
    PRINT '';
    PRINT '>>> XÁC NHẬN: 100% TIÊU CHÍ ĐỀU ĐẠT (PASS)! DANH MỤC ĐÃ ĐƯỢC CHUẨN HÓA HOÀN HẢO.';
END;
GO
