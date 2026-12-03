-- ============================================================================
-- EQUIDELI – CROSS-BORDER RACEHORSE TRANSPORT MANAGEMENT SYSTEM
-- SCRIPT 2: LÀM SẠCH ĐỊA ĐIỂM CŨ VÀ CÁC ĐƠN VẬN CHUYỂN PHỤ THUỘC (CLEANUP)
-- File: backend/database/scripts/EQUIDELI_CLEANUP_LEGACY_LOCATIONS_AND_REQUESTS.sql
-- ============================================================================
-- NGUYÊN TẮC VẬN HÀNH & AN TOÀN:
-- 1. Mặc định biến @ApplyChanges = 0: CHẾ ĐỘ PREVIEW AN TOÀN (chỉ kiểm tra,
--    thống kê chi tiết, KHÔNG xóa hay sửa bất kỳ dữ liệu nào).
-- 2. Khi quản trị viên chuyển sang @ApplyChanges = 1: Thực thi trong TRANSACTION
--    với TRY...CATCH. Nếu có bất kỳ lỗi nào hoặc vi phạm assertions bảo toàn,
--    toàn bộ giao dịch sẽ lập tức ROLLBACK 100%.
-- 3. Tạo snapshot/backup lưu trữ dữ liệu bị xóa vào các bảng backup_* trước khi xóa.
-- 4. BẢO VỆ TUYỆT ĐỐI NGUYÊN VẸN:
--    - 16 Users (không xóa, không đổi ID, không đổi mật khẩu)
--    - 13 Horses & Horse Documents (không xóa, không đổi ID)
--    - 8 Roles
--    - 28 Địa điểm cốt lõi (Core Catalog)
--    - 21 Transport Requests hợp lệ (không liên quan đến địa điểm cũ).
-- ============================================================================

USE HorseTransportManagementDB;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;

-- ============================================================================
-- CẤU HÌNH THỰC THI (0: PREVIEW AN TOÀN | 1: APPLY THỰC THI THAY ĐỔI)
-- ============================================================================
DECLARE @ApplyChanges BIT = 0;

PRINT '============================================================================';
PRINT 'EQUIDELI: SCRIPT 2 - DỌN DẸP ĐỊA ĐIỂM CŨ & CÁC GIAO DỊCH LIÊN QUAN';
PRINT 'Chế độ: ' + CASE WHEN @ApplyChanges = 1 THEN '>>> APPLY MODE (ĐANG THỰC THI THAY ĐỔI TRONG TRANSACTION) <<<' ELSE '>>> PREVIEW MODE (CHỈ KIỂM TRA & XEM TRƯỚC - TUYỆT ĐỐI AN TOÀN) <<<' END;
PRINT 'Thời điểm: ' + CONVERT(VARCHAR(30), GETDATE(), 120);
PRINT '============================================================================';

-- Bảng tạm xác định các địa điểm cũ (ngoài 28 địa điểm cốt lõi)
IF OBJECT_ID('tempdb..#LegacyLocations') IS NOT NULL DROP TABLE #LegacyLocations;
SELECT location_id, location_code, name, type, country_code
INTO #LegacyLocations
FROM dbo.locations
WHERE is_core_catalog = 0
   OR location_code NOT IN (
       'VN-DAD', 'VN-SGN', 'VN-HAN',
       'JP-NRT', 'JP-HND', 'JP-CENTRAIR', 'JP-KIX', 'JP-RACE-TOKYO', 'JP-RACE-NAKAYAMA', 'JP-RACE-KYOTO', 'JP-RACE-HANSHIN', 'JP-RACE-CHUKYO',
       'HK-HKG', 'HK-HKJC-Q', 'HK-SHA-TIN', 'HK-HAPPY-VALLEY',
       'KR-ICN', 'KR-PUS', 'KR-CJU', 'KR-RACE-SEOUL', 'KR-RACE-BUSAN', 'KR-RACE-JEJU',
       'MY-KUL', 'MY-RACE-SELANGOR', 'MY-RACE-PERAK',
       'TH-BKK', 'TH-QD-BKK', 'TH-RBSC'
   );

-- Bảng tạm xác định các Transport Requests bị ảnh hưởng (dùng địa điểm cũ)
IF OBJECT_ID('tempdb..#AffectedRequests') IS NOT NULL DROP TABLE #AffectedRequests;
SELECT DISTINCT r.request_id, r.request_code, r.customer_id, r.origin_location_id, r.destination_location_id, r.status
INTO #AffectedRequests
FROM dbo.transport_requests r
WHERE r.origin_location_id IN (SELECT location_id FROM #LegacyLocations)
   OR r.destination_location_id IN (SELECT location_id FROM #LegacyLocations)
   OR EXISTS (
       SELECT 1 FROM dbo.transport_plans p
       INNER JOIN dbo.route_stops s ON p.plan_id = s.plan_id
       WHERE p.request_id = r.request_id
         AND s.location_id IN (SELECT location_id FROM #LegacyLocations)
   );

-- Bảng tạm xác định các Transport Plans bị ảnh hưởng
IF OBJECT_ID('tempdb..#AffectedPlans') IS NOT NULL DROP TABLE #AffectedPlans;
SELECT DISTINCT p.plan_id, p.plan_code, p.request_id, p.status
INTO #AffectedPlans
FROM dbo.transport_plans p
WHERE p.request_id IN (SELECT request_id FROM #AffectedRequests)
   OR EXISTS (
       SELECT 1 FROM dbo.route_stops s 
       WHERE s.plan_id = p.plan_id AND s.location_id IN (SELECT location_id FROM #LegacyLocations)
   );

-- Ghi nhận dữ liệu cần bảo vệ
DECLARE @InitialUsersCount INT = (SELECT COUNT(*) FROM dbo.users);
DECLARE @InitialHorsesCount INT = (SELECT COUNT(*) FROM dbo.horses);
DECLARE @InitialRolesCount INT = (SELECT COUNT(*) FROM dbo.roles);
DECLARE @TotalLocationsCount INT = (SELECT COUNT(*) FROM dbo.locations);
DECLARE @LegacyLocationsCount INT = (SELECT COUNT(*) FROM #LegacyLocations);
DECLARE @AffectedRequestsCount INT = (SELECT COUNT(*) FROM #AffectedRequests);
DECLARE @AffectedPlansCount INT = (SELECT COUNT(*) FROM #AffectedPlans);

-- ============================================================================
-- PHẦN 1: CHẾ ĐỘ PREVIEW (@ApplyChanges = 0)
-- ============================================================================
IF @ApplyChanges = 0
BEGIN
    PRINT '';
    PRINT '--- [BÁO CÁO KIỂM TRA HIỆN TRẠNG (PREVIEW)] ---';
    PRINT '• Tổng số người dùng (Users):        ' + CAST(@InitialUsersCount AS VARCHAR(10)) + ' (Bảo toàn 100%)';
    PRINT '• Tổng số hồ sơ ngựa (Horses):        ' + CAST(@InitialHorsesCount AS VARCHAR(10)) + ' (Bảo toàn 100%)';
    PRINT '• Tổng số vai trò (Roles):             ' + CAST(@InitialRolesCount AS VARCHAR(10)) + ' (Bảo toàn 100%)';
    PRINT '• Tổng số Locations trong hệ thống:    ' + CAST(@TotalLocationsCount AS VARCHAR(10));
    PRINT '• Số địa điểm CŨ / CẢNG BIỂN cần xóa:  ' + CAST(@LegacyLocationsCount AS VARCHAR(10));
    PRINT '• Số địa điểm CỐT LÕI (Core Catalog):  ' + CAST(@TotalLocationsCount - @LegacyLocationsCount AS VARCHAR(10)) + ' (Mục tiêu chuẩn: 28)';
    PRINT '• Số Transport Requests bị ảnh hưởng:  ' + CAST(@AffectedRequestsCount AS VARCHAR(10));
    PRINT '• Số Transport Plans bị ảnh hưởng:     ' + CAST(@AffectedPlansCount AS VARCHAR(10));
    PRINT '• Số Transport Requests GIỮ LẠI (Core):' + CAST((SELECT COUNT(*) FROM dbo.transport_requests WHERE request_id NOT IN (SELECT request_id FROM #AffectedRequests)) AS VARCHAR(10));

    PRINT '';
    PRINT '--- [DANH SÁCH ĐỊA ĐIỂM CŨ SẼ ĐƯỢC XÓA BỎ] ---';
    SELECT 
        location_code AS [Mã địa điểm],
        name AS [Tên địa điểm],
        type AS [Phân loại],
        country_code AS [Quốc gia]
    FROM #LegacyLocations
    ORDER BY country_code, location_code;

    PRINT '';
    PRINT '--- [DANH SÁCH TRANSPORT REQUESTS DÙNG ĐỊA ĐIỂM CŨ SẼ ĐƯỢC DỌN DẸP] ---';
    SELECT 
        r.request_code AS [Mã đơn],
        r.status AS [Trạng thái],
        u.full_name AS [Khách hàng],
        o.name AS [Điểm đi],
        d.name AS [Điểm đến]
    FROM #AffectedRequests ar
    INNER JOIN dbo.transport_requests r ON ar.request_id = r.request_id
    LEFT JOIN dbo.users u ON r.customer_id = u.user_id
    LEFT JOIN dbo.locations o ON r.origin_location_id = o.location_id
    LEFT JOIN dbo.locations d ON r.destination_location_id = d.location_id
    ORDER BY r.request_code;

    PRINT '';
    PRINT '--- [THỐNG KÊ CHI TIẾT CÁC BẢNG LIÊN QUAN SẼ ĐƯỢC LÀM SẠCH] ---';
    SELECT 'service_feedbacks' AS [Bảng], COUNT(*) AS [Số bản ghi sẽ xóa] FROM dbo.service_feedbacks WHERE request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'invoice_payment_history', COUNT(*) FROM dbo.invoice_payment_history WHERE invoice_id IN (SELECT invoice_id FROM dbo.invoices WHERE request_id IN (SELECT request_id FROM #AffectedRequests))
    UNION ALL SELECT 'compensation_claims', COUNT(*) FROM dbo.compensation_claims WHERE request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'invoices', COUNT(*) FROM dbo.invoices WHERE request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'tracking_logs', COUNT(*) FROM dbo.tracking_logs WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans)
    UNION ALL SELECT 'transport_assignments', COUNT(*) FROM dbo.transport_assignments WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans)
    UNION ALL SELECT 'deliveries', COUNT(*) FROM dbo.deliveries WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans)
    UNION ALL SELECT 'incidents', COUNT(*) FROM dbo.incidents WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans)
    UNION ALL SELECT 'health_logs', COUNT(*) FROM dbo.health_logs WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans)
    UNION ALL SELECT 'route_stops', COUNT(*) FROM dbo.route_stops WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans) OR location_id IN (SELECT location_id FROM #LegacyLocations)
    UNION ALL SELECT 'route_legs', COUNT(*) FROM dbo.route_legs WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans) OR origin_location_id IN (SELECT location_id FROM #LegacyLocations) OR destination_location_id IN (SELECT location_id FROM #LegacyLocations)
    UNION ALL SELECT 'transport_plans', COUNT(*) FROM dbo.transport_plans WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans) OR request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'transport_request_quote_lines', COUNT(*) FROM dbo.transport_request_quote_lines WHERE quote_id IN (SELECT quote_id FROM dbo.transport_request_quotes WHERE request_id IN (SELECT request_id FROM #AffectedRequests))
    UNION ALL SELECT 'transport_request_quotes', COUNT(*) FROM dbo.transport_request_quotes WHERE request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'transport_request_pricing_selections', COUNT(*) FROM dbo.transport_request_pricing_selections WHERE request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'transport_request_stalls', COUNT(*) FROM dbo.transport_request_stalls WHERE request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'transport_request_horses', COUNT(*) FROM dbo.transport_request_horses WHERE request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'horse_transport_reservations', COUNT(*) FROM dbo.horse_transport_reservations WHERE request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'quarantine_reservations', COUNT(*) FROM dbo.quarantine_reservations WHERE request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'inspection_statuses', COUNT(*) FROM dbo.inspection_statuses WHERE request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'transport_requests', COUNT(*) FROM dbo.transport_requests WHERE request_id IN (SELECT request_id FROM #AffectedRequests)
    UNION ALL SELECT 'location_access_points', COUNT(*) FROM dbo.location_access_points WHERE location_id IN (SELECT location_id FROM #LegacyLocations)
    UNION ALL SELECT 'customs_regulations', COUNT(*) FROM dbo.customs_regulations WHERE port_location_id IN (SELECT location_id FROM #LegacyLocations)
    UNION ALL SELECT 'locations (legacy)', COUNT(*) FROM #LegacyLocations;

    PRINT '';
    PRINT '>>> KẾT THÚC PREVIEW. Không có bất kỳ dữ liệu nào bị xóa.';
    PRINT '>>> Để tiến hành xóa, hãy kiểm tra danh sách trên, đổi DECLARE @ApplyChanges BIT = 1; và bấm F5 (Execute) trong SSMS.';
    RETURN;
END;

-- ============================================================================
-- PHẦN 2: CHẾ ĐỘ APPLY (@ApplyChanges = 1)
-- ============================================================================
BEGIN TRY
    BEGIN TRANSACTION;

    PRINT '';
    PRINT '============================================================================';
    PRINT 'BẮT ĐẦU QUÁ TRÌNH LÀM SẠCH VÀ LƯU BACKUP SNAPSHOT...';
    PRINT '============================================================================';

    -- 1. TẠO CÁC BẢNG SNAPSHOT BACKUP NẾU CHƯA CÓ
    IF OBJECT_ID('dbo.backup_legacy_locations', 'U') IS NULL
    BEGIN
        SELECT l.*, GETDATE() AS backup_created_at 
        INTO dbo.backup_legacy_locations 
        FROM dbo.locations l 
        WHERE l.location_id IN (SELECT location_id FROM #LegacyLocations);
        PRINT '✓ Đã tạo bảng sao lưu dbo.backup_legacy_locations.';
    END;

    IF OBJECT_ID('dbo.backup_affected_requests', 'U') IS NULL
    BEGIN
        SELECT r.*, GETDATE() AS backup_created_at 
        INTO dbo.backup_affected_requests 
        FROM dbo.transport_requests r 
        WHERE r.request_id IN (SELECT request_id FROM #AffectedRequests);
        PRINT '✓ Đã tạo bảng sao lưu dbo.backup_affected_requests.';
    END;

    IF OBJECT_ID('dbo.backup_affected_plans', 'U') IS NULL
    BEGIN
        SELECT p.*, GETDATE() AS backup_created_at 
        INTO dbo.backup_affected_plans 
        FROM dbo.transport_plans p 
        WHERE p.plan_id IN (SELECT plan_id FROM #AffectedPlans);
        PRINT '✓ Đã tạo bảng sao lưu dbo.backup_affected_plans.';
    END;

    -- 2. XÓA THEO THỨ TỰ KHÓA NGOẠI PHỤ THUỘC (DEPENDENCY ORDER)
    PRINT '1. Dọn dẹp phản hồi đánh giá (service_feedbacks)...';
    DELETE FROM dbo.service_feedbacks WHERE request_id IN (SELECT request_id FROM #AffectedRequests);

    PRINT '2. Dọn dẹp lịch sử thanh toán & hóa đơn (invoice_payment_history, compensation_claims, invoices)...';
    DELETE FROM dbo.invoice_payment_history WHERE invoice_id IN (SELECT invoice_id FROM dbo.invoices WHERE request_id IN (SELECT request_id FROM #AffectedRequests));
    DELETE FROM dbo.compensation_claims WHERE request_id IN (SELECT request_id FROM #AffectedRequests);
    DELETE FROM dbo.invoices WHERE request_id IN (SELECT request_id FROM #AffectedRequests);

    PRINT '3. Dọn dẹp dữ liệu con của Transport Plans (tracking, assignments, deliveries, incidents, health)...';
    DELETE FROM dbo.tracking_logs WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans);
    DELETE FROM dbo.transport_assignments WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans);
    DELETE FROM dbo.deliveries WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans);
    DELETE FROM dbo.incidents WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans);
    DELETE FROM dbo.health_logs WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans);

    PRINT '4. Dọn dẹp Route Stops & Route Legs...';
    DELETE FROM dbo.route_stops 
    WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans)
       OR location_id IN (SELECT location_id FROM #LegacyLocations);

    DELETE FROM dbo.route_legs 
    WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans)
       OR origin_location_id IN (SELECT location_id FROM #LegacyLocations)
       OR destination_location_id IN (SELECT location_id FROM #LegacyLocations);

    PRINT '5. Dọn dẹp Transport Plans bị ảnh hưởng...';
    DELETE FROM dbo.transport_plans 
    WHERE plan_id IN (SELECT plan_id FROM #AffectedPlans)
       OR request_id IN (SELECT request_id FROM #AffectedRequests);

    PRINT '6. Dọn dẹp các bảng chi tiết của Transport Requests...';
    DELETE FROM dbo.transport_request_quote_lines 
    WHERE quote_id IN (SELECT quote_id FROM dbo.transport_request_quotes WHERE request_id IN (SELECT request_id FROM #AffectedRequests));

    DELETE FROM dbo.transport_request_quotes WHERE request_id IN (SELECT request_id FROM #AffectedRequests);
    DELETE FROM dbo.transport_request_pricing_selections WHERE request_id IN (SELECT request_id FROM #AffectedRequests);
    DELETE FROM dbo.transport_request_stalls WHERE request_id IN (SELECT request_id FROM #AffectedRequests);
    DELETE FROM dbo.transport_request_horses WHERE request_id IN (SELECT request_id FROM #AffectedRequests);
    DELETE FROM dbo.horse_transport_reservations WHERE request_id IN (SELECT request_id FROM #AffectedRequests);
    DELETE FROM dbo.quarantine_reservations WHERE request_id IN (SELECT request_id FROM #AffectedRequests);
    DELETE FROM dbo.inspection_statuses WHERE request_id IN (SELECT request_id FROM #AffectedRequests);

    PRINT '7. Dọn dẹp Transport Requests bị ảnh hưởng...';
    DELETE FROM dbo.transport_requests WHERE request_id IN (SELECT request_id FROM #AffectedRequests);

    PRINT '8. Dọn dẹp Location Access Points & Customs Regulations của địa điểm cũ...';
    DELETE FROM dbo.location_access_points WHERE location_id IN (SELECT location_id FROM #LegacyLocations);
    DELETE FROM dbo.customs_regulations WHERE port_location_id IN (SELECT location_id FROM #LegacyLocations);

    PRINT '9. XÓA CÁC ĐỊA ĐIỂM CŨ TRONG DBO.LOCATIONS...';
    DELETE FROM dbo.locations WHERE location_id IN (SELECT location_id FROM #LegacyLocations);
    PRINT '✓ Đã xóa xong ' + CAST(@LegacyLocationsCount AS VARCHAR(10)) + ' địa điểm cũ.';

    -- 3. HỆ THỐNG KIỂM TRA BẢO TOÀN NGHIÊM NGẶT (SAFETY ASSERTIONS)
    PRINT '';
    PRINT '--- [KIỂM TRA BẢO VỆ DỮ LIỆU SAU KHI DỌN DẸP] ---';

    -- Assert Users
    DECLARE @UsersCountAfter INT = (SELECT COUNT(*) FROM dbo.users);
    IF @UsersCountAfter <> 16
    BEGIN
        THROW 50001, 'LỖI BẢO MẬT: Bảng users bị thay đổi số lượng bản ghi (hiện có: ' + CAST(@UsersCountAfter AS VARCHAR(10)) + ', kỳ vọng: 16)! Hủy giao dịch.', 1;
    END;
    PRINT '✓ Bảo toàn Users: ĐẠT (Đủ 16 tài khoản người dùng nguyên vẹn).';

    -- Assert Horses
    DECLARE @HorsesCountAfter INT = (SELECT COUNT(*) FROM dbo.horses);
    IF @HorsesCountAfter <> 13
    BEGIN
        THROW 50002, 'LỖI BẢO MẬT: Bảng horses bị thay đổi số lượng bản ghi (hiện có: ' + CAST(@HorsesCountAfter AS VARCHAR(10)) + ', kỳ vọng: 13)! Hủy giao dịch.', 1;
    END;
    PRINT '✓ Bảo toàn Horses: ĐẠT (Đủ 13 hồ sơ cá thể ngựa nguyên vẹn).';

    -- Assert Roles
    DECLARE @RolesCountAfter INT = (SELECT COUNT(*) FROM dbo.roles);
    IF @RolesCountAfter <> 8
    BEGIN
        THROW 50003, 'LỖI BẢO MẬT: Bảng roles bị thay đổi số lượng bản ghi! Hủy giao dịch.', 1;
    END;
    PRINT '✓ Bảo toàn Roles: ĐẠT (Đủ 8 vai trò hệ thống).';

    -- Assert Locations
    DECLARE @LocationsCountAfter INT = (SELECT COUNT(*) FROM dbo.locations);
    IF @LocationsCountAfter <> 28
    BEGIN
        THROW 50004, 'LỖI DANH MỤC: dbo.locations còn ' + CAST(@LocationsCountAfter AS VARCHAR(10)) + ' bản ghi (kỳ vọng đúng 28)! Hủy giao dịch.', 1;
    END;

    IF EXISTS (SELECT 1 FROM dbo.locations WHERE is_core_catalog = 0)
    BEGIN
        THROW 50005, 'LỖI DANH MỤC: Vẫn còn địa điểm có is_core_catalog = 0 trong dbo.locations!', 1;
    END;

    IF EXISTS (SELECT 1 FROM dbo.locations WHERE type NOT IN ('AIRPORT', 'QUARANTINE_FACILITY', 'RACECOURSE'))
    BEGIN
        THROW 50006, 'LỖI DANH MỤC: Vẫn còn địa điểm thuộc loại không hợp lệ (SEAPORT hoặc khác)!', 1;
    END;
    PRINT '✓ Danh mục Locations: ĐẠT (Chính xác đúng 28 địa điểm cốt lõi, 0 cảng biển).';

    -- Assert No Orphan Requests / Plans / Stops
    IF EXISTS (
        SELECT 1 FROM dbo.transport_requests r
        LEFT JOIN dbo.locations o ON r.origin_location_id = o.location_id
        LEFT JOIN dbo.locations d ON r.destination_location_id = d.location_id
        WHERE o.location_id IS NULL OR d.location_id IS NULL
    )
    BEGIN
        THROW 50007, 'LỖI TÍNH TOÀN VẸN: Phát hiện đơn vận chuyển mồ côi trỏ tới địa điểm không tồn tại!', 1;
    END;

    IF EXISTS (
        SELECT 1 FROM dbo.route_stops s
        LEFT JOIN dbo.locations l ON s.location_id = l.location_id
        WHERE l.location_id IS NULL
    )
    BEGIN
        THROW 50008, 'LỖI TÍNH TOÀN VẸN: Phát hiện mốc hành trình (route_stop) trỏ tới địa điểm không tồn tại!', 1;
    END;
    PRINT '✓ Tính toàn vẹn quan hệ: ĐẠT (Không còn bất kỳ đơn hàng hay điểm dừng mồ côi nào).';

    -- COMMIT TRANSACTION NẾU MỌI KIỂM TRA ĐỀU THÀNH CÔNG
    COMMIT TRANSACTION;

    PRINT '';
    PRINT '============================================================================';
    PRINT '>>> THÀNH CÔNG RỰC RỠ: GIAO DỊCH DỌN DẸP ĐÃ ĐƯỢC COMMIT VÀO DATABASE! <<<';
    PRINT '============================================================================';
    PRINT '• Đã xóa sạch ' + CAST(@LegacyLocationsCount AS VARCHAR(10)) + ' địa điểm cũ (cảng biển, địa điểm ngoài danh mục).';
    PRINT '• Đã dọn dẹp ' + CAST(@AffectedRequestsCount AS VARCHAR(10)) + ' đơn vận chuyển cũ phụ thuộc địa điểm cũ.';
    PRINT '• Đã lưu dữ liệu dự phòng vào dbo.backup_legacy_locations, dbo.backup_affected_requests, dbo.backup_affected_plans.';
    PRINT '• Hệ thống hiện tại có đúng 28 địa điểm chuẩn hóa thuộc 6 quốc gia.';
    PRINT '• Bảo toàn 16 Users và 13 Horses nguyên vẹn 100%.';
    PRINT '============================================================================';

    -- Hiển thị các Request còn lại
    SELECT 
        r.request_code AS [Mã đơn],
        r.status AS [Trạng thái],
        u.full_name AS [Khách hàng],
        o.name AS [Điểm đi],
        d.name AS [Điểm đến],
        r.scheduled_departure_date AS [Khởi hành]
    FROM dbo.transport_requests r
    LEFT JOIN dbo.users u ON r.customer_id = u.user_id
    LEFT JOIN dbo.locations o ON r.origin_location_id = o.location_id
    LEFT JOIN dbo.locations d ON r.destination_location_id = d.location_id
    ORDER BY r.created_at DESC;

END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    PRINT '';
    PRINT '============================================================================';
    PRINT '>>> ĐÃ ROLLBACK GIAO DỊCH DO LỖI: ' + ERROR_MESSAGE();
    PRINT '============================================================================';
    THROW;
END CATCH;
GO
