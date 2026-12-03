-- ============================================================================
-- EQUIDELI – CROSS-BORDER RACEHORSE TRANSPORT MANAGEMENT SYSTEM
-- SCRIPT: LÀM SẠCH DỮ LIỆU GIAO DỊCH DEMO (RESET DEMO TRANSACTION DATA)
-- File: database/scripts/reset_demo_transaction_data.sql
-- ============================================================================
-- MỤC TIÊU:
-- 1. Làm sạch các dữ liệu nghiệp vụ thử nghiệm, kế hoạch vận chuyển, yêu cầu,
--    lịch sử tracking, nhật ký sức khỏe, sự cố và hóa đơn demo.
-- 2. TUYỆT ĐỐI BẢO TOÀN:
--    - 16 tài khoản người dùng trong dbo.users
--    - 13 hồ sơ ngựa trong dbo.horses
--    - 8 vai trò hệ thống trong dbo.roles
--    - Danh mục cấu hình giá (pricing configs)
--    - Danh mục phương tiện vận tải (transport_assets, vehicle_profiles)
-- 3. Xử lý an toàn theo đúng Dependency Graph (từ bảng con lên bảng cha).
-- ============================================================================
-- HƯỚNG DẪN VẬN HÀNH:
-- Mặc định: @ApplyChanges = 0 (Chế độ PREVIEW - chỉ kiểm tra & thống kê, KHÔNG xóa).
-- Khi muốn thực thi thực tế: Đổi thành @ApplyChanges = 1 và chạy lại trong SSMS.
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
PRINT 'EQUIDELI: LÀM SẠCH DỮ LIỆU GIAO DỊCH DEMO PHỤ THUỘC';
PRINT 'Chế độ hiện tại: ' + CASE WHEN @ApplyChanges = 1 THEN '>>> APPLY MODE (THỰC THI THAY ĐỔI) <<<' ELSE '>>> PREVIEW MODE (CHỈ XEM THỐNG KÊ, AN TOÀN) <<<' END;
PRINT 'Thời điểm: ' + CONVERT(VARCHAR(30), GETDATE(), 120);
PRINT '============================================================================';

-- Bảng tạm ghi nhận số lượng trước khi thao tác
IF OBJECT_ID('tempdb..#PreCounts') IS NOT NULL DROP TABLE #PreCounts;
CREATE TABLE #PreCounts (
    TableName NVARCHAR(100),
    RecordCount INT
);

-- Thống kê số lượng bản ghi của các bảng nghiệp vụ demo
IF OBJECT_ID('dbo.service_feedbacks', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'service_feedbacks', COUNT(*) FROM dbo.service_feedbacks;
IF OBJECT_ID('dbo.deliveries', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'deliveries', COUNT(*) FROM dbo.deliveries;
IF OBJECT_ID('dbo.incidents', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'incidents', COUNT(*) FROM dbo.incidents;
IF OBJECT_ID('dbo.health_logs', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'health_logs', COUNT(*) FROM dbo.health_logs;
IF OBJECT_ID('dbo.tracking_logs', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'tracking_logs', COUNT(*) FROM dbo.tracking_logs;
IF OBJECT_ID('dbo.transport_assignments', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'transport_assignments', COUNT(*) FROM dbo.transport_assignments;
IF OBJECT_ID('dbo.route_stops', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'route_stops', COUNT(*) FROM dbo.route_stops;
IF OBJECT_ID('dbo.route_legs', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'route_legs', COUNT(*) FROM dbo.route_legs;
IF OBJECT_ID('dbo.compensation_claims', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'compensation_claims', COUNT(*) FROM dbo.compensation_claims;
IF OBJECT_ID('dbo.invoice_payment_history', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'invoice_payment_history', COUNT(*) FROM dbo.invoice_payment_history;
IF OBJECT_ID('dbo.invoices', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'invoices', COUNT(*) FROM dbo.invoices;
IF OBJECT_ID('dbo.transport_plans', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'transport_plans', COUNT(*) FROM dbo.transport_plans;
IF OBJECT_ID('dbo.transport_request_quote_lines', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'transport_request_quote_lines', COUNT(*) FROM dbo.transport_request_quote_lines;
IF OBJECT_ID('dbo.transport_request_quotes', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'transport_request_quotes', COUNT(*) FROM dbo.transport_request_quotes;
IF OBJECT_ID('dbo.transport_request_pricing_selections', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'transport_request_pricing_selections', COUNT(*) FROM dbo.transport_request_pricing_selections;
IF OBJECT_ID('dbo.transport_request_stalls', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'transport_request_stalls', COUNT(*) FROM dbo.transport_request_stalls;
IF OBJECT_ID('dbo.transport_request_horses', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'transport_request_horses', COUNT(*) FROM dbo.transport_request_horses;
IF OBJECT_ID('dbo.quarantine_reservations', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'quarantine_reservations', COUNT(*) FROM dbo.quarantine_reservations;
IF OBJECT_ID('dbo.horse_transport_reservations', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'horse_transport_reservations', COUNT(*) FROM dbo.horse_transport_reservations;
IF OBJECT_ID('dbo.inspection_statuses', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'inspection_statuses', COUNT(*) FROM dbo.inspection_statuses;
IF OBJECT_ID('dbo.transport_requests', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'transport_requests', COUNT(*) FROM dbo.transport_requests;
IF OBJECT_ID('dbo.location_access_points', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'location_access_points', COUNT(*) FROM dbo.location_access_points;
IF OBJECT_ID('dbo.customs_regulations', 'U') IS NOT NULL
    INSERT INTO #PreCounts SELECT 'customs_regulations', COUNT(*) FROM dbo.customs_regulations;

-- Bảng kiểm tra an toàn cho users, horses, roles
DECLARE @UsersCountBefore INT = (SELECT COUNT(*) FROM dbo.users);
DECLARE @HorsesCountBefore INT = (SELECT COUNT(*) FROM dbo.horses);
DECLARE @RolesCountBefore INT = (SELECT COUNT(*) FROM dbo.roles);

PRINT '';
PRINT '--- [KIỂM TRA BẢO TOÀN DỮ LIỆU CỐT LÕI HIỆN TẠI] ---';
PRINT '• dbo.users hiện tại: ' + CAST(@UsersCountBefore AS VARCHAR(10)) + ' bản ghi (Mục tiêu bảo vệ: 16)';
PRINT '• dbo.horses hiện tại: ' + CAST(@HorsesCountBefore AS VARCHAR(10)) + ' bản ghi (Mục tiêu bảo vệ: 13)';
PRINT '• dbo.roles hiện tại:  ' + CAST(@RolesCountBefore AS VARCHAR(10)) + ' bản ghi (Mục tiêu bảo vệ: 8)';

-- ----------------------------------------------------------------------------
-- CHẾ ĐỘ PREVIEW (ApplyChanges = 0)
-- ----------------------------------------------------------------------------
IF @ApplyChanges = 0
BEGIN
    PRINT '';
    PRINT '--- [DANH SÁCH BẢNG NGHIỆP VỤ DEMO DỰ KIẾN LÀM SẠCH] ---';
    SELECT 
        TableName AS [Tên bảng dữ liệu demo], 
        RecordCount AS [Số bản ghi hiện tại]
    FROM #PreCounts
    ORDER BY RecordCount DESC, TableName ASC;

    PRINT '';
    PRINT '>>> KẾT QUẢ PREVIEW: Hệ thống đã kiểm tra xong cấu trúc.';
    PRINT '>>> Không có bất kỳ lệnh DELETE nào được thực hiện.';
    PRINT '>>> Để tiến hành làm sạch dữ liệu, hãy đổi @ApplyChanges = 1 và chạy lại script này trong SSMS.';
    RETURN;
END;

-- ----------------------------------------------------------------------------
-- CHẾ ĐỘ APPLY (ApplyChanges = 1) - THỰC THI TRONG TRANSACTION AN TOÀN
-- ----------------------------------------------------------------------------
BEGIN TRY
    BEGIN TRANSACTION;

    PRINT '';
    PRINT 'Bắt đầu quá trình làm sạch dữ liệu demo theo thứ tự Dependency Graph...';

    -- Bước 1: Các bảng con liên quan đến Transport Plans
    IF OBJECT_ID('dbo.service_feedbacks', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.service_feedbacks;
        PRINT '✓ Đã xóa service_feedbacks';
    END;

    IF OBJECT_ID('dbo.deliveries', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.deliveries;
        PRINT '✓ Đã xóa deliveries';
    END;

    IF OBJECT_ID('dbo.incidents', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.incidents;
        PRINT '✓ Đã xóa incidents';
    END;

    IF OBJECT_ID('dbo.health_logs', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.health_logs;
        PRINT '✓ Đã xóa health_logs';
    END;

    IF OBJECT_ID('dbo.tracking_logs', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.tracking_logs;
        PRINT '✓ Đã xóa tracking_logs';
    END;

    IF OBJECT_ID('dbo.transport_assignments', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.transport_assignments;
        PRINT '✓ Đã xóa transport_assignments';
    END;

    -- Bước 2: Điểm dừng và Chặng vận chuyển
    IF OBJECT_ID('dbo.route_stops', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.route_stops;
        PRINT '✓ Đã xóa route_stops';
    END;

    IF OBJECT_ID('dbo.route_legs', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.route_legs;
        PRINT '✓ Đã xóa route_legs';
    END;

    -- Bước 3: Hóa đơn & Bồi thường khiếu nại
    IF OBJECT_ID('dbo.compensation_claims', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.compensation_claims;
        PRINT '✓ Đã xóa compensation_claims';
    END;

    IF OBJECT_ID('dbo.invoice_payment_history', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.invoice_payment_history;
        PRINT '✓ Đã xóa invoice_payment_history';
    END;

    IF OBJECT_ID('dbo.invoices', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.invoices;
        PRINT '✓ Đã xóa invoices';
    END;

    -- Bước 4: Kế hoạch vận chuyển (Transport Plans)
    IF OBJECT_ID('dbo.transport_plans', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.transport_plans;
        PRINT '✓ Đã xóa transport_plans';
    END;

    -- Bước 5: Các bảng con của Yêu cầu vận chuyển (Transport Requests)
    IF OBJECT_ID('dbo.transport_request_quote_lines', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.transport_request_quote_lines;
        PRINT '✓ Đã xóa transport_request_quote_lines';
    END;

    IF OBJECT_ID('dbo.transport_request_quotes', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.transport_request_quotes;
        PRINT '✓ Đã xóa transport_request_quotes';
    END;

    IF OBJECT_ID('dbo.transport_request_pricing_selections', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.transport_request_pricing_selections;
        PRINT '✓ Đã xóa transport_request_pricing_selections';
    END;

    IF OBJECT_ID('dbo.transport_request_stalls', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.transport_request_stalls;
        PRINT '✓ Đã xóa transport_request_stalls';
    END;

    IF OBJECT_ID('dbo.transport_request_horses', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.transport_request_horses;
        PRINT '✓ Đã xóa transport_request_horses';
    END;

    IF OBJECT_ID('dbo.quarantine_reservations', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.quarantine_reservations;
        PRINT '✓ Đã xóa quarantine_reservations';
    END;

    IF OBJECT_ID('dbo.horse_transport_reservations', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.horse_transport_reservations;
        PRINT '✓ Đã xóa horse_transport_reservations';
    END;

    IF OBJECT_ID('dbo.inspection_statuses', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.inspection_statuses;
        PRINT '✓ Đã xóa inspection_statuses';
    END;

    -- Bước 6: Yêu cầu vận chuyển (Transport Requests)
    IF OBJECT_ID('dbo.transport_requests', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.transport_requests;
        PRINT '✓ Đã xóa transport_requests';
    END;

    -- Bước 7: Dữ liệu điểm ra vào và quy định hải quan cũ
    IF OBJECT_ID('dbo.location_access_points', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.location_access_points;
        PRINT '✓ Đã xóa location_access_points';
    END;

    IF OBJECT_ID('dbo.customs_regulations', 'U') IS NOT NULL
    BEGIN
        DELETE FROM dbo.customs_regulations;
        PRINT '✓ Đã xóa customs_regulations';
    END;

    -- ------------------------------------------------------------------------
    -- KIỂM TRA BẢO TOÀN NGHIÊM NGẶT (ASSERTION CHECKS)
    -- ------------------------------------------------------------------------
    DECLARE @UsersCountAfter INT = (SELECT COUNT(*) FROM dbo.users);
    DECLARE @HorsesCountAfter INT = (SELECT COUNT(*) FROM dbo.horses);
    DECLARE @RolesCountAfter INT = (SELECT COUNT(*) FROM dbo.roles);

    IF @UsersCountAfter <> @UsersCountBefore
    BEGIN
        THROW 51001, 'LỖI VI PHẠM AN TOÀN: Số lượng tài khoản dbo.users đã bị thay đổi! Yêu cầu ROLLBACK ngay lập tức.', 1;
    END;

    IF @HorsesCountAfter <> @HorsesCountBefore
    BEGIN
        THROW 51002, 'LỖI VI PHẠM AN TOÀN: Số lượng hồ sơ ngựa dbo.horses đã bị thay đổi! Yêu cầu ROLLBACK ngay lập tức.', 1;
    END;

    IF @RolesCountAfter <> @RolesCountBefore
    BEGIN
        THROW 51003, 'LỖI VI PHẠM AN TOÀN: Bảng vai trò dbo.roles đã bị thay đổi! Yêu cầu ROLLBACK ngay lập tức.', 1;
    END;

    COMMIT TRANSACTION;
    PRINT '';
    PRINT '============================================================================';
    PRINT '>>> THÀNH CÔNG RỰC RỠ: Toàn bộ dữ liệu giao dịch demo đã được làm sạch an toàn!';
    PRINT '• Số lượng users được bảo vệ nguyên vẹn: ' + CAST(@UsersCountAfter AS VARCHAR(10)) + ' / ' + CAST(@UsersCountBefore AS VARCHAR(10));
    PRINT '• Số lượng horses được bảo vệ nguyên vẹn: ' + CAST(@HorsesCountAfter AS VARCHAR(10)) + ' / ' + CAST(@HorsesCountBefore AS VARCHAR(10));
    PRINT '• Số lượng roles được bảo vệ nguyên vẹn: ' + CAST(@RolesCountAfter AS VARCHAR(10)) + ' / ' + CAST(@RolesCountBefore AS VARCHAR(10));
    PRINT '• Giờ đây bảng dbo.locations đã sẵn sàng để reset danh mục địa điểm mới.';
    PRINT '============================================================================';

END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
    BEGIN
        ROLLBACK TRANSACTION;
        PRINT '>>> ĐÃ ROLLBACK GIAO DỊCH DO PHÁT SINH LỖI! Dữ liệu được khôi phục nguyên trạng.';
    END;

    PRINT 'Mã lỗi: ' + CAST(ERROR_NUMBER() AS VARCHAR(10));
    PRINT 'Thông báo lỗi: ' + ERROR_MESSAGE();
    PRINT 'Dòng phát sinh: ' + CAST(ERROR_LINE() AS VARCHAR(10));
    THROW;
END CATCH;
GO
