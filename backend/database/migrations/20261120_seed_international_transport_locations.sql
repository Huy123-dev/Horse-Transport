-- ============================================================================
-- EQUIDELI — MIGRATION: BỔ SUNG DANH MỤC ĐỊA ĐIỂM VẬN CHUYỂN QUỐC TẾ
-- File: 20261120_seed_international_transport_locations.sql
-- Ngày tạo: 2026-11-20
-- Mô tả: Bổ sung và đồng bộ danh mục 35 địa điểm vận chuyển quốc tế
--        thuộc 5 quốc gia (Việt Nam, Nhật Bản, Hồng Kông, Singapore, Thái Lan).
--        Idempotent: chạy nhiều lần không tạo bản ghi trùng lặp, bảo toàn ID cũ.
-- ============================================================================

SET QUOTED_IDENTIFIER ON;
GO

USE HorseTransportManagementDB;
GO

-- 1. Đảm bảo cấu trúc cột của bảng dbo.locations
IF COL_LENGTH('dbo.locations', 'address') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD address NVARCHAR(500) NULL;
END;
GO

IF COL_LENGTH('dbo.locations', 'location_code') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD location_code VARCHAR(50) NULL;
END;
GO

IF COL_LENGTH('dbo.locations', 'name_en') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD name_en NVARCHAR(150) NULL;
END;
GO

IF COL_LENGTH('dbo.locations', 'country') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD country NVARCHAR(100) NULL;
END;
GO

IF COL_LENGTH('dbo.locations', 'city') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD city NVARCHAR(100) NULL;
END;
GO

IF COL_LENGTH('dbo.locations', 'description') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD description NVARCHAR(MAX) NULL;
END;
GO

IF COL_LENGTH('dbo.locations', 'usage_purpose') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD usage_purpose NVARCHAR(MAX) NULL;
END;
GO

IF COL_LENGTH('dbo.locations', 'route_role') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD route_role VARCHAR(50) NULL;
END;
GO

IF COL_LENGTH('dbo.locations', 'allowed_operations') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD allowed_operations NVARCHAR(MAX) NULL;
END;
GO

IF COL_LENGTH('dbo.locations', 'horse_handling_capability') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD horse_handling_capability VARCHAR(50) NULL;
END;
GO

IF COL_LENGTH('dbo.locations', 'quarantine_requirements') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD quarantine_requirements NVARCHAR(MAX) NULL;
END;
GO

IF COL_LENGTH('dbo.locations', 'status') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD status VARCHAR(50) NOT NULL CONSTRAINT DF_locations_status_seed DEFAULT 'ACTIVE';
END;
GO

IF COL_LENGTH('dbo.locations', 'is_demo') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD is_demo BIT NOT NULL CONSTRAINT DF_locations_is_demo_seed DEFAULT 0;
END;
GO

IF COL_LENGTH('dbo.locations', 'reference_source') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD reference_source NVARCHAR(500) NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_locations_code' AND object_id = OBJECT_ID('dbo.locations'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_locations_code ON dbo.locations (location_code) WHERE location_code IS NOT NULL;
END;
GO

-- ============================================================================
-- 2. ĐỒNG BỘ VÀ NẠP DỮ LIỆU ĐỊA ĐIỂM (35 ĐỊA ĐIỂM - IDEMPOTENT SEED)
-- ============================================================================

-- Helper procedure nội bộ tạm thời để upsert địa điểm an toàn
IF OBJECT_ID('tempdb..#UpsertLocation') IS NOT NULL DROP PROCEDURE #UpsertLocation;
GO

CREATE PROCEDURE #UpsertLocation
    @location_id UNIQUEIDENTIFIER,
    @location_code VARCHAR(50),
    @legacy_code VARCHAR(50),
    @name NVARCHAR(150),
    @name_en NVARCHAR(150),
    @type VARCHAR(50),
    @country NVARCHAR(100),
    @country_code VARCHAR(3),
    @city NVARCHAR(100),
    @description NVARCHAR(MAX),
    @usage_purpose NVARCHAR(MAX),
    @route_role VARCHAR(50),
    @allowed_operations NVARCHAR(MAX),
    @horse_handling_capability VARCHAR(50),
    @quarantine_requirements NVARCHAR(MAX),
    @status VARCHAR(50),
    @is_demo BIT,
    @reference_source NVARCHAR(500),
    @latitude DECIMAL(9,6),
    @longitude DECIMAL(9,6),
    @address NVARCHAR(500),
    @capacity INT
AS
BEGIN
    -- 1. Nếu đã tồn tại theo mã mới @location_code
    IF EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = @location_code)
    BEGIN
        UPDATE dbo.locations SET
            name = @name,
            name_en = @name_en,
            type = @type,
            country = @country,
            country_code = @country_code,
            city = @city,
            description = @description,
            usage_purpose = @usage_purpose,
            route_role = @route_role,
            allowed_operations = @allowed_operations,
            horse_handling_capability = @horse_handling_capability,
            quarantine_requirements = @quarantine_requirements,
            status = @status,
            is_demo = @is_demo,
            reference_source = @reference_source,
            latitude = @latitude,
            longitude = @longitude,
            address = @address,
            capacity = @capacity
        WHERE location_code = @location_code;
    END
    -- 2. Nếu khớp theo mã cũ @legacy_code
    ELSE IF @legacy_code IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = @legacy_code)
    BEGIN
        UPDATE dbo.locations SET
            location_code = @location_code,
            name = @name,
            name_en = @name_en,
            type = @type,
            country = @country,
            country_code = @country_code,
            city = @city,
            description = @description,
            usage_purpose = @usage_purpose,
            route_role = @route_role,
            allowed_operations = @allowed_operations,
            horse_handling_capability = @horse_handling_capability,
            quarantine_requirements = @quarantine_requirements,
            status = @status,
            is_demo = @is_demo,
            reference_source = @reference_source,
            latitude = @latitude,
            longitude = @longitude,
            address = @address,
            capacity = @capacity
        WHERE location_code = @legacy_code;
    END
    -- 3. Nếu khớp theo UUID @location_id (bảo toàn khóa ngoại bản ghi gốc)
    ELSE IF EXISTS (SELECT 1 FROM dbo.locations WHERE location_id = @location_id)
    BEGIN
        UPDATE dbo.locations SET
            location_code = @location_code,
            name = @name,
            name_en = @name_en,
            type = @type,
            country = @country,
            country_code = @country_code,
            city = @city,
            description = @description,
            usage_purpose = @usage_purpose,
            route_role = @route_role,
            allowed_operations = @allowed_operations,
            horse_handling_capability = @horse_handling_capability,
            quarantine_requirements = @quarantine_requirements,
            status = @status,
            is_demo = @is_demo,
            reference_source = @reference_source,
            latitude = @latitude,
            longitude = @longitude,
            address = @address,
            capacity = @capacity
        WHERE location_id = @location_id;
    END
    -- 4. Thêm mới nếu chưa có
    ELSE
    BEGIN
        INSERT INTO dbo.locations (
            location_id, location_code, name, name_en, type, country, country_code, city,
            description, usage_purpose, route_role, allowed_operations, horse_handling_capability,
            quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity
        ) VALUES (
            @location_id, @location_code, @name, @name_en, @type, @country, @country_code, @city,
            @description, @usage_purpose, @route_role, @allowed_operations, @horse_handling_capability,
            @quarantine_requirements, @status, @is_demo, @reference_source, @latitude, @longitude, @address, @capacity
        );
    END
END;
GO

-- ============================================================================
-- A. VIỆT NAM (VNM) - 9 ĐỊA ĐIỂM
-- ============================================================================

-- 1. VN-SGN: Sân bay quốc tế Tân Sơn Nhất (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000009', 'VN-SGN', 'LOC-AIR-SGN',
    N'Sân bay Quốc tế Tân Sơn Nhất', 'Tan Son Nhat International Airport', 'AIRPORT',
    N'Việt Nam', 'VNM', N'Hồ Chí Minh',
    N'Đầu mối hàng không quốc tế cửa ngõ phía Nam Việt Nam; nhà ga hàng hóa TCS và SCSC có bãi đỗ và quy trình phục vụ bốc dỡ Air Stall động vật sống chuyên dụng.',
    N'Tiếp nhận chuyên cơ chở ngựa thi đấu quốc tế đến miền Nam hoặc trung chuyển ra nước ngoài.',
    'TRANSIT',
    N'Bốc dỡ Air Stall, Làm thủ tục hải quan nhập khẩu, Kiểm tra thú y cửa khẩu, Bơm nước uống',
    'VERIFIED',
    N'Giấy phép kiểm dịch động vật của Cục Thú y Việt Nam, Giấy chứng nhận sức khỏe OIE/WOAH',
    'ACTIVE', 0,
    N'Tân Sơn Nhất Cargo Services (TCS) & SCSC Cargo Terminal',
    10.818889, 106.651944,
    N'Đường Trường Sơn, Phường 2, Quận Tân Bình, TP. Hồ Chí Minh, Việt Nam', 15;

-- 2. VN-HAN: Sân bay quốc tế Nội Bài (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000010', 'VN-HAN', 'LOC-AIR-HAN',
    N'Sân bay Quốc tế Nội Bài', 'Noi Bai International Airport', 'AIRPORT',
    N'Việt Nam', 'VNM', N'Hà Nội',
    N'Cửa ngõ hàng không quốc tế lớn nhất miền Bắc; nhà ga hàng hóa NCTS và ALS Cargo Terminal đáp ứng tiêu chuẩn tiếp nhận động vật sống (IATA LAR).',
    N'Tiếp nhận chuyên cơ vận chuyển ngựa tham gia các sự kiện biểu diễn, thể thao hoặc chuyển tiếp về các tỉnh phía Bắc.',
    'TRANSIT',
    N'Bốc dỡ Air Stall chuyên dụng, Giám sát thú y cửa khẩu, Chuyển tiếp lên xe chuyên dụng giảm chấn',
    'VERIFIED',
    N'Văn bản chấp thuận kiểm dịch Cục Thú y, Giấy chứng nhận tiêm phòng cúm ngựa',
    'ACTIVE', 0,
    N'Noi Bai Cargo Terminal (NCTS) & ALS Cargo',
    21.221111, 105.807222,
    N'Xã Phú Minh, Huyện Sóc Sơn, TP. Hà Nội, Việt Nam', 12;

-- 3. VN-DAD: Sân bay quốc tế Đà Nẵng (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000101', 'VN-DAD', NULL,
    N'Sân bay Quốc tế Đà Nẵng', 'Da Nang International Airport', 'AIRPORT',
    N'Việt Nam', 'VNM', N'Đà Nẵng',
    N'Cảng hàng không quốc tế trọng điểm miền Trung; chủ yếu phục vụ khách du lịch và hàng hóa thương mại nhẹ, chưa có khu chuồng cách ly lưu trú chuyên biệt cho ngựa.',
    N'Điểm trung chuyển kỹ thuật hạ cánh tiếp nhiên liệu hoặc xử lý khẩn cấp khi thời tiết xấu tại Nội Bài / Tân Sơn Nhất.',
    'TRANSIT',
    N'Hạ cánh tiếp nhiên liệu, Kiểm tra sinh hiệu trên khoang máy bay, Cung cấp nước sạch',
    'UNVERIFIED',
    N'Yêu cầu giấy phép phê duyệt ngoại lệ chuyến bay chở động vật sống từ Cục Hàng không Dân dụng (CAAV)',
    'ACTIVE', 0,
    N'Cảng hàng không quốc tế Đà Nẵng (ACV)',
    16.043889, 108.199444,
    N'Đường Duy Tân, Phường Hòa Thuận Tây, Quận Hải Châu, TP. Đà Nẵng, Việt Nam', 6;

-- 4. VN-CLT: Cảng Cát Lái (Cảng biển)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000011', 'VN-CLT', 'LOC-PORT-CATLAI',
    N'Cảng Cát Lái', 'Cat Lai Port - Saigon Newport', 'SEAPORT',
    N'Việt Nam', 'VNM', N'Hồ Chí Minh',
    N'Cảng container lớn nhất Việt Nam chuyên xử lý hàng hóa container khô, thức ăn chăn nuôi đóng bao và thiết bị chuồng trại; nghiêm cấm bốc dỡ ngựa sống tại cầu tàu.',
    N'Logistics hàng rời, phụ kiện thể thao, cỏ khô timothy nhập khẩu phục vụ đàn ngựa; không sử dụng để bốc dỡ ngựa sống.',
    'TRANSIT',
    N'Bốc dỡ container phụ kiện, Thông quan thức ăn khô đóng bao (NGHIÊM CẤM BỐC DỠ NGỰA SỐNG)',
    'NOT_ALLOWED',
    N'Quy chuẩn an toàn cảng biển bách hóa cấm tiếp nhận gia súc/ngựa sống tại cầu container',
    'ACTIVE', 0,
    N'Tổng Công ty Tân Cảng Sài Gòn (Saigon Newport)',
    10.760278, 106.793333,
    N'Đường Nguyễn Thị Định, Phường Cát Lái, TP. Thủ Đức, TP. Hồ Chí Minh, Việt Nam', 0;

-- 5. VN-CMT: Cảng Cái Mép – Thị Vải (Cảng biển)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000012', 'VN-CMT', 'LOC-PORT-CAIMEP',
    N'Cảng Cái Mép – Thị Vải', 'Cai Mep - Thi Vai Deep Sea Port', 'SEAPORT',
    N'Việt Nam', 'VNM', N'Bà Rịa - Vũng Tàu',
    N'Cụm cảng nước sâu đón tàu mẹ quốc tế đi thẳng Âu - Mỹ; không có cơ sở vật chất hay chứng chỉ kiểm dịch cho động vật sống.',
    N'Vận tải đường biển container vật tư trường đua, xe tải chuyên dụng đóng thùng nhập khẩu; không bốc dỡ ngựa sống.',
    'TRANSIT',
    N'Thông quan container thiết bị cơ khí, Bốc dỡ phương tiện rơ-moóc chuyên dụng (KHÔNG BỐC DỠ NGỰA SỐNG)',
    'NOT_ALLOWED',
    N'Cảng hàng bách hóa tổng hợp; không đáp ứng quy chuẩn phúc lợi động vật sống',
    'ACTIVE', 0,
    N'Cảng vụ Hàng hải Vũng Tàu',
    10.536944, 107.018056,
    N'Phường Tân Phước, Thị xã Phú Mỹ, Tỉnh Bà Rịa - Vũng Tàu, Việt Nam', 0;

-- 6. VN-HPH: Cảng Hải Phòng (Cảng biển)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000013', 'VN-HPH', 'LOC-PORT-LACHHUYEN',
    N'Cảng Hải Phòng', 'Port of Hai Phong', 'SEAPORT',
    N'Việt Nam', 'VNM', N'Hải Phòng',
    N'Thương cảng biển tổng hợp lớn nhất miền Bắc; tập trung bốc dỡ hàng container công nghiệp, không cấp phép tiếp nhận ngựa đua sống tại cầu cảng.',
    N'Trung chuyển trang thiết bị, phụ tùng xe chuyên dụng nhập khẩu đường biển; không bốc dỡ ngựa sống.',
    'TRANSIT',
    N'Lưu bãi container vật tư thể thao, Thông quan hàng hóa chuồng nuôi cơ giới (KHÔNG BỐC DỠ NGỰA SỐNG)',
    'NOT_ALLOWED',
    N'Cảng biển không có trạm kiểm dịch gia súc sống tại bến tàu',
    'ACTIVE', 0,
    N'Công ty Cổ phần Cảng Hải Phòng',
    20.864444, 106.697778,
    N'8A Trần Phú, Phường Máy Tơ, Quận Ngô Quyền, TP. Hải Phòng, Việt Nam', 0;

-- 7. VN-QD-SGN: Trạm kiểm dịch động vật sân bay Tân Sơn Nhất (Kiểm dịch)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000102', 'VN-QD-SGN', NULL,
    N'Trạm kiểm dịch động vật sân bay Tân Sơn Nhất', 'Tan Son Nhat Airport Animal Quarantine Station', 'QUARANTINE_FACILITY',
    N'Việt Nam', 'VNM', N'Hồ Chí Minh',
    N'Cơ quan kiểm dịch thú y cửa khẩu hàng không chính thức trực thuộc Chi cục Thú y Vùng VI (Cục Thú y); phụ trách kiểm tra giấy phép, kiểm dịch lâm sàng động vật sống nhập xuất cảnh.',
    N'Thực hiện kiểm tra hồ sơ thú y, đối chiếu vi mạch nhận dạng, kiểm tra thể trạng trước khi cho phép giải phóng ngựa ra khỏi sân bay.',
    'QUARANTINE',
    N'Kiểm tra chứng thư sức khỏe quốc tế, Quét chip nhận dạng ISO 11784/11785, Đo thân nhiệt và kiểm tra ngoại khoa, Cấp giấy phép vận chuyển nội địa',
    'VERIFIED',
    N'Giấy chứng nhận kiểm dịch động vật xuất khẩu/nhập khẩu do cơ quan thẩm quyền cấp',
    'ACTIVE', 0,
    N'Chi cục Thú y Vùng VI - Cục Thú y Bộ Nông nghiệp & PTNT',
    10.816667, 106.658333,
    N'521/1 Hoàng Văn Thụ, Phường 4, Quận Tân Bình, TP. Hồ Chí Minh, Việt Nam', 10;

-- 8. VN-QD-SEA: Trạm kiểm dịch động vật cảng biển TP.HCM (Kiểm dịch)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000103', 'VN-QD-SEA', NULL,
    N'Trạm kiểm dịch động vật cảng biển TP.HCM', 'Ho Chi Minh City Seaport Animal Quarantine Station', 'QUARANTINE_FACILITY',
    N'Việt Nam', 'VNM', N'Hồ Chí Minh',
    N'Trạm thú y kiểm soát dịch tễ tại khu vực cảng biển TP.HCM; chủ yếu phụ trách kiểm dịch sản phẩm động vật, thức ăn chăn nuôi nhập khẩu; hạn chế tiếp nhận kiểm dịch ngựa sống.',
    N'Kiểm tra mẫu kiểm dịch thức ăn chăn nuôi, phụ gia dinh dưỡng cho ngựa nhập khẩu đường biển.',
    'QUARANTINE',
    N'Lấy mẫu phân tích kiểm nghiệm thức ăn bổ sung, Khử trùng phương tiện vận tải ra vào cảng',
    'UNVERIFIED',
    N'Chưa có khu chuồng lưu giữ cách ly ngựa sống tại khu vực cảng biển',
    'ACTIVE', 0,
    N'Chi cục Thú y Vùng VI - Trạm Kiểm dịch Cảng biển',
    10.768056, 106.708889,
    N'Khu vực Cảng Sài Gòn, Quận 4, TP. Hồ Chí Minh, Việt Nam', 4;

-- 9. VN-QD-MB: Trạm kiểm dịch động vật Mộc Bài (Kiểm dịch/cửa khẩu)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000104', 'VN-QD-MB', NULL,
    N'Trạm kiểm dịch động vật Mộc Bài', 'Moc Bai International Border Gate Animal Quarantine Station', 'CUSTOMS_CHECKPOINT',
    N'Việt Nam', 'VNM', N'Tây Ninh',
    N'Trạm kiểm dịch liên ngành tại Cửa khẩu Quốc tế Mộc Bài, trên tuyến hành lang kinh tế xuyên Á (AH1) kết nối Việt Nam và Campuchia (Bavet).',
    N'Kiểm tra thủ tục kiểm dịch động vật, thông quan xe chuyên dụng chở ngựa thi đấu qua biên giới đường bộ.',
    'CUSTOMS',
    N'Kiểm tra hồ sơ kiểm dịch liên vận, Quét vi mạch nhận dạng, Khử trùng tiêu độc xe chở ngựa qua trạm, Đóng dấu thông quan biên giới',
    'VERIFIED',
    N'Hiệp định kiểm dịch thú y động vật vận tải biên giới đường bộ Việt Nam - Campuchia',
    'ACTIVE', 0,
    N'Chi cục Chăn nuôi và Thú y Tỉnh Tây Ninh & Hải quan Mộc Bài',
    11.083333, 106.183333,
    N'Cửa khẩu Quốc tế Mộc Bài, Huyện Bến Cầu, Tỉnh Tây Ninh, Việt Nam', 8;

-- ============================================================================
-- B. NHẬT BẢN (JPN) - 11 ĐỊA ĐIỂM
-- ============================================================================

-- 10. JP-NRT: Sân bay quốc tế Narita (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000001', 'JP-NRT', 'LOC-AIR-NRT',
    N'Sân bay Quốc tế Narita', 'Narita International Airport', 'AIRPORT',
    N'Nhật Bản', 'JPN', 'Narita, Chiba',
    N'Đầu mối hàng không quốc tế chính tiếp nhận và bốc dỡ ngựa đua bằng Air Stall chuyên dụng tại miền Đông Nhật Bản; kết nối trực tiếp với trạm kiểm dịch AQS Narita.',
    N'Tiếp nhận chuyên cơ chở ngựa từ châu Âu, Mỹ, Hồng Kông tham gia các giải cúp JRA; trung chuyển Air Stall xuống xe tải chuyên dụng.',
    'TRANSIT',
    N'Bốc dỡ Air Stall từ chuyên cơ chở hàng, Kiểm tra thú y sơ bộ tại sân đỗ, Làm thủ tục hải quan nhập khẩu',
    'VERIFIED',
    N'FEI Passport, Giấy phép nhập khẩu MAFF, Chứng nhận âm tính EIA/Glanders',
    'ACTIVE', 0,
    N'Narita International Airport Corporation (NAA)',
    35.764722, 140.386389,
    N'1-1 Goryo-bokujo, Sanrizuka, Narita, Chiba 282-0011, Japan', 25;

-- 11. JP-HND: Sân bay Haneda (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000005', 'JP-HND', 'LOC-AIR-HND',
    N'Sân bay Haneda', 'Tokyo International Airport (Haneda)', 'AIRPORT',
    N'Nhật Bản', 'JPN', 'Tokyo',
    N'Sân bay cửa ngõ thủ đô Tokyo; chủ yếu phục vụ hành khách và hàng chuyển phát nhanh, không có cơ sở chuồng cách ly lớn cho đàn ngựa.',
    N'Địa điểm hạ cánh khẩn cấp hoặc trung chuyển mẫu xét nghiệm sinh học, phụ kiện đua; hạn chế bay chở ngựa sống số lượng lớn.',
    'TRANSIT',
    N'Tiếp nhận khẩn cấp, Thông quan thủ tục hành chính, Vận chuyển thiết bị thể thao',
    'UNVERIFIED',
    N'Cần phê duyệt ngoại lệ đặc biệt từ Cục Hàng không Dân dụng Nhật Bản (JCAB) và MAFF trước chuyến bay',
    'ACTIVE', 0,
    N'Ministry of Land, Infrastructure, Transport and Tourism (MLIT) Japan',
    35.549444, 139.779722,
    N'Hanedakuko, Ota City, Tokyo 144-0041, Japan', 6;

-- 12. JP-KIX: Sân bay quốc tế Kansai (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000006', 'JP-KIX', 'LOC-AIR-KIX',
    N'Sân bay Quốc tế Kansai', 'Kansai International Airport', 'AIRPORT',
    N'Nhật Bản', 'JPN', 'Osaka',
    N'Cửa ngõ hàng không quốc tế khu vực Kansai; cơ sở vật chất đồng bộ phục vụ bốc dỡ Air Stall di chuyển về trường đua Hanshin, Kyoto và Ritto Training Center.',
    N'Tiếp nhận và xuất khẩu ngựa thi đấu tại miền Tây Nhật Bản; kết nối trực tiếp với trung tâm huấn luyện JRA.',
    'TRANSIT',
    N'Bốc dỡ Air Stall chuyên dụng, Kiểm dịch động vật AQS Kansai, Bơm nước uống và bổ sung cỏ khô tại chỗ',
    'VERIFIED',
    N'FEI Passport, Chứng nhận xét nghiệm máu âm tính EIA, Chứng thư tiêm phòng Cúm ngựa',
    'ACTIVE', 0,
    N'Kansai Airports / MAFF Animal Quarantine Service KIX Branch',
    34.434722, 135.244167,
    N'1 Senshukukokita, Izumisano, Osaka 549-0001, Japan', 18;

-- 13. JP-CENTRAIR: Sân bay quốc tế Chubu Centrair (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000007', 'JP-CENTRAIR', 'LOC-AIR-NGO',
    N'Sân bay Quốc tế Chubu Centrair', 'Chubu Centrair International Airport', 'AIRPORT',
    N'Nhật Bản', 'JPN', 'Nagoya, Aichi',
    N'Cảng hàng không quốc tế đảo nhân tạo vùng Chubu; có ga hàng hóa hiện đại nhưng chưa có trạm chuồng cách ly chuyên dụng cho ngựa thi đấu.',
    N'Điểm trung chuyển kỹ thuật hoặc phương án dự phòng thời tiết khi Narita hoặc Kansai gặp bão tuyết/gió lớn.',
    'TRANSIT',
    N'Hạ cánh tiếp nhiên liệu, Kiểm tra sinh hiệu ngựa trên máy bay, Xử lý hàng hóa phụ kiện thể thao',
    'UNVERIFIED',
    N'Chưa có thỏa thuận đón nhận ngựa quốc tế thường kỳ; phải xin phép từng chuyến',
    'ACTIVE', 0,
    N'Central Japan International Airport Co., Ltd.',
    34.858333, 136.805278,
    N'1-1 Centrair, Tokoname, Aichi 479-0881, Japan', 8;

-- 14. JP-YOK: Cảng Yokohama (Cảng biển)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000014', 'JP-YOK', 'LOC-PORT-YOKOHAMA',
    N'Cảng Yokohama', 'Port of Yokohama', 'SEAPORT',
    N'Nhật Bản', 'JPN', 'Yokohama, Kanagawa',
    N'Cảng biển quốc tế vùng Kanto; có cầu tàu tiếp nhận tàu Ro-Ro chở xe cơ giới và phương tiện vận tải chuyên dụng có tài xế đi kèm.',
    N'Phương án dự phòng phà biển Ro-Ro kết nối các đảo Nhật Bản hoặc tiếp nhận xe tải chở ngựa chuyên dụng nhập khẩu.',
    'TRANSIT',
    N'Cập cầu tàu Ro-Ro, Xe chuyên dụng tự hành rời phà biển, Khử trùng bánh xe tại cầu cảng',
    'UNVERIFIED',
    N'Yêu cầu giấy phép vận chuyển ven biển nội địa Nhật Bản và khai báo kiểm dịch trước 48 giờ',
    'ACTIVE', 0,
    N'City of Yokohama Port and Harbor Bureau',
    35.443056, 139.646944,
    N'Naka Ward, Yokohama, Kanagawa 231-0001, Japan', 4;

-- 15. JP-KWS: Cảng Kawasaki (Cảng biển)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000105', 'JP-KWS', NULL,
    N'Cảng Kawasaki', 'Port of Kawasaki', 'SEAPORT',
    N'Nhật Bản', 'JPN', 'Kawasaki, Kanagawa',
    N'Khu phức hợp cảng biển công nghiệp nặng và container hóa chất vịnh Tokyo; không bố trí dịch vụ hay cơ sở cho động vật sống.',
    N'Chỉ phục vụ trung chuyển nhiên liệu, máy móc công nghiệp; nghiêm cấm tiếp nhận ngựa sống tại bến tàu.',
    'TRANSIT',
    N'Bốc dỡ container thiết bị cơ khí (NGHIÊM CẤM BỐC DỠ NGỰA SỐNG)',
    'NOT_ALLOWED',
    N'Quy định an toàn cảng cấm bốc dỡ súc vật sống tại khu bến hóa chất và công nghiệp nặng',
    'ACTIVE', 0,
    N'Kawasaki City Port Authority',
    35.516667, 139.733333,
    N'Kawasaki Ward, Kawasaki, Kanagawa 210-0869, Japan', 0;

-- 16. JP-QD-NRT: Trạm kiểm dịch động vật Narita (Kiểm dịch)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000004', 'JP-QD-NRT', 'LOC-QAR-AQS-NRT',
    N'Trạm kiểm dịch động vật Narita', 'MAFF Animal Quarantine Service Narita', 'QUARANTINE_FACILITY',
    N'Nhật Bản', 'JPN', 'Narita, Chiba',
    N'Cơ sở cách ly kiểm dịch động vật quốc gia của Bộ Nông Lâm Thủy sản Nhật Bản (MAFF); trang bị chuồng cách ly áp lực âm, phòng xét nghiệm vi sinh.',
    N'Thực hiện cách ly nhập khẩu bắt buộc từ 7 đến 14 ngày đối với toàn bộ ngựa nhập cảnh vào Nhật Bản theo luật định.',
    'QUARANTINE',
    N'Lấy mẫu máu xét nghiệm EIA/Glanders, Đo thân nhiệt ngày 2 lần, Vệ sinh tiêu độc chuồng trại, Cấp chứng thư thông quan kiểm dịch MAFF',
    'VERIFIED',
    N'Yêu cầu cách ly tối thiểu theo hiệp định thú y song phương giữa Nhật Bản và nước xuất xứ',
    'ACTIVE', 0,
    N'Ministry of Agriculture, Forestry and Fisheries (MAFF) Animal Quarantine Service',
    35.772222, 140.392778,
    N'1-1 Goryo-bokujo, Sanrizuka, Narita, Chiba 282-0011, Japan', 30;

-- 17. JP-QD-HND: Trạm kiểm dịch động vật Haneda (Kiểm dịch)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000106', 'JP-QD-HND', NULL,
    N'Trạm kiểm dịch động vật Haneda', 'MAFF Animal Quarantine Service Haneda', 'QUARANTINE_FACILITY',
    N'Nhật Bản', 'JPN', 'Tokyo',
    N'Chi nhánh trạm kiểm dịch AQS MAFF tại Sân bay Quốc tế Haneda; phụ trách thẩm tra hồ sơ thú y, cấp giấy phép kiểm dịch động vật xuất nhập cảnh qua Haneda.',
    N'Kiểm tra thủ tục kiểm dịch, đối chiếu mẫu sinh học và hộ chiếu ngựa thi đấu qua cửa khẩu hàng không Haneda.',
    'QUARANTINE',
    N'Kiểm tra giấy chứng nhận sức khỏe động vật, Quét chip nhận dạng, Xác nhận giấy phép MAFF',
    'VERIFIED',
    N'Luật Kiểm soát Bệnh Truyền nhiễm Động vật Nhật Bản (Act on Domestic Animal Infectious Diseases Control)',
    'ACTIVE', 0,
    N'MAFF Animal Quarantine Service Haneda Airport Branch',
    35.548889, 139.784722,
    N'2-6-5 Hanedakuko, Ota City, Tokyo 144-0041, Japan', 8;

-- 18. JP-QD-KIX: Trạm kiểm dịch động vật Kansai (Kiểm dịch)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000107', 'JP-QD-KIX', NULL,
    N'Trạm kiểm dịch động vật Kansai', 'MAFF Animal Quarantine Service Kansai', 'QUARANTINE_FACILITY',
    N'Nhật Bản', 'JPN', 'Osaka',
    N'Chi nhánh trạm kiểm dịch động vật quốc gia AQS MAFF tại Sân bay Kansai; quản lý luồng kiểm dịch động vật sống cho toàn khu vực Tây Nhật Bản.',
    N'Thực hiện thủ tục kiểm dịch nhập khẩu và theo dõi sức khỏe cho ngựa thi đấu quốc tế hạ cánh tại Kansai.',
    'QUARANTINE',
    N'Lấy mẫu huyết thanh xét nghiệm vi sinh, Kiểm tra lâm sàng thể trạng ngựa, Cấp giấy chứng nhận kiểm dịch nội địa',
    'VERIFIED',
    N'Chứng thư tiêm phòng dịch tễ và thỏa thuận kiểm dịch MAFF',
    'ACTIVE', 0,
    N'MAFF Animal Quarantine Service Kansai Airport Branch',
    34.437222, 135.240556,
    N'1 Senshukukokita, Izumisano, Osaka 549-0001, Japan', 15;

-- 19. JP-RACE-TOKYO: Tokyo Racecourse (Trường đua)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000021', 'JP-RACE-TOKYO', 'LOC-RC-TOKYO',
    N'Tokyo Racecourse', 'Tokyo Racecourse (JRA Fuchu)', 'RACECOURSE',
    N'Nhật Bản', 'JPN', 'Fuchu, Tokyo',
    N'Trường đua danh giá nhất Nhật Bản thuộc JRA; nơi tổ chức các siêu cúp kinh điển thế giới như Japan Cup, Tokyo Yushun (Japanese Derby), Tenno Sho.',
    N'Điểm đến cuối cùng của các đoàn chiến mã quốc tế tham dự giải vô địch Japan Cup danh giá.',
    'DESTINATION',
    N'Nhận ngựa vào khu chuồng thi đấu quốc tế, Kiểm tra doping trước và sau thi đấu, Cho ngựa tập dượt làm quen mặt cỏ',
    'VERIFIED',
    N'Quy chế thi đấu và thú y JRA & Hiệp hội Đua ngựa Quốc tế (IFHA)',
    'ACTIVE', 0,
    N'Japan Racing Association (JRA) Tokyo Racecourse',
    35.662778, 139.481667,
    N'1-1 Hiyoshicho, Fuchu, Tokyo 183-0024, Japan', 50;

-- 20. JP-RACE-NAKAYAMA: Nakayama Racecourse (Trường đua)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000022', 'JP-RACE-NAKAYAMA', 'LOC-RC-NAKAYAMA',
    N'Nakayama Racecourse', 'Nakayama Racecourse (JRA Funabashi)', 'RACECOURSE',
    N'Nhật Bản', 'JPN', 'Funabashi, Chiba',
    N'Trường đua truyền thống của JRA nổi tiếng với cúp Arima Kinen và Nakayama Grand Jump vượt chướng ngại vật; có khu chuồng lưu trú tiêu chuẩn cao.',
    N'Địa điểm đón các ngựa đua tham dự mùa giải Arima Kinen mùa đông.',
    'DESTINATION',
    N'Bốc dỡ ngựa từ xe chuyên dụng, Huấn luyện trên đường đua dốc, Chăm sóc móng và ngâm chân bồn thảo dược',
    'VERIFIED',
    N'Đăng ký thi đấu chính thức trong danh sách JRA Race Program',
    'ACTIVE', 0,
    N'Japan Racing Association (JRA) Nakayama Racecourse',
    35.726944, 139.961944,
    N'1-1-1 Kosaku, Funabashi, Chiba 273-0037, Japan', 40;

-- ============================================================================
-- C. HỒNG KÔNG (HKG) - 3 ĐỊA ĐIỂM
-- ============================================================================

-- 21. HK-HKG: Sân bay quốc tế Hong Kong (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000003', 'HK-HKG', 'LOC-AIR-HKG',
    N'Sân bay quốc tế Hong Kong', 'Hong Kong International Airport', 'AIRPORT',
    N'Hồng Kông', 'HKG', 'Chek Lap Kok',
    N'Trung tâm SuperTerminal 1 (HACTL) đạt chứng chỉ IATA CEIV Live Animals; luồng vận chuyển ưu tiên cao nhất cho ngựa tham gia các giải đua của Hong Kong Jockey Club.',
    N'Cửa ngõ xuất nhập cảnh chiến mã quốc tế hàng đầu châu Á; kết nối thẳng với đường hầm cao tốc về trường đua Sha Tin.',
    'TRANSIT',
    N'Bốc dỡ Air Stall có điều hòa nhiệt độ, Kiểm tra thể trạng nhanh của bác sĩ thú y HKJC/AFCD, Thông quan điện tử luồng xanh ưu tiên',
    'VERIFIED',
    N'Giấy phép nhập khẩu đặc biệt do AFCD cấp, Giấy chứng nhận sức khỏe hợp lệ do cơ quan thẩm quyền xác nhận',
    'ACTIVE', 0,
    N'Hong Kong Air Cargo Terminals Limited (HACTL) & AFCD Hong Kong',
    22.315556, 113.936667,
    N'1 Sky Plaza Road, Hong Kong International Airport, Chek Lap Kok, Hong Kong', 30;

-- 22. HK-SHA-TIN: Sha Tin Racecourse (Trường đua)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000025', 'HK-SHA-TIN', 'LOC-RC-SHATIN',
    N'Sha Tin Racecourse', 'Sha Tin Racecourse (The Hong Kong Jockey Club)', 'RACECOURSE',
    N'Hồng Kông', 'HKG', 'Sha Tin, New Territories',
    N'Đại bản doanh thể thao đua ngựa đẳng cấp số một châu Á của The Hong Kong Jockey Club; tổ chức các giải đua Group 1 thế giới với tiền thưởng triệu USD.',
    N'Điểm đến hàng đầu của các ngựa đua quốc tế tham dự ngày hội Longines HKIR và cúp Queen Elizabeth II Cup.',
    'DESTINATION',
    N'Tiếp nhận ngựa vào khu chuồng đẳng cấp quốc tế, Kiểm tra mẫu sinh học trước thi đấu, Thử nghiệm đường chạy cỏ nhân tạo và cỏ tự nhiên',
    'VERIFIED',
    N'Quy chế Thú y nghiêm ngặt của HKJC Veterinary Clinical Centre',
    'ACTIVE', 0,
    N'The Hong Kong Jockey Club (HKJC)',
    22.400556, 114.205278,
    N'Sha Tin Racecourse, Sha Tin, New Territories, Hong Kong', 60;

-- 23. HK-HKJC-Q: Cơ sở kiểm dịch ngựa của Hong Kong Jockey Club (Kiểm dịch)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000002', 'HK-HKJC-Q', 'LOC-QAR-HKJC-SHATIN',
    N'Cơ sở kiểm dịch ngựa của Hong Kong Jockey Club', 'Hong Kong Jockey Club Sha Tin Quarantine Stables', 'QUARANTINE_FACILITY',
    N'Hồng Kông', 'HKG', 'Sha Tin, New Territories',
    N'Cơ sở cách ly đạt chuẩn quốc tế cao nhất thế giới do AFCD ủy quyền cho Hong Kong Jockey Club vận hành; kiểm soát an toàn sinh học cấp độ tối đa.',
    N'Kiểm dịch nhập cảnh cho các chiến mã tham dự các giải vô địch quốc tế Longines Hong Kong International Races.',
    'QUARANTINE',
    N'Giám sát camera an ninh 24/7, Kiểm tra PCR bệnh cúm ngựa và viêm đường hô hấp, Chế độ tập luyện biệt lập trên đường chạy cách ly riêng',
    'VERIFIED',
    N'Tuân thủ nghiêm ngặt quy chế kiểm dịch AFCD Hong Kong & Quy chế Thú y FEI',
    'ACTIVE', 0,
    N'Agriculture, Fisheries and Conservation Department (AFCD) & The Hong Kong Jockey Club',
    22.401389, 114.206111,
    N'Sha Tin Racecourse Complex, Sha Tin, New Territories, Hong Kong', 45;

-- ============================================================================
-- D. SINGAPORE (SGP) - 4 ĐỊA ĐIỂM
-- (Lưu ý: Không bao gồm Singapore Turf Club do đã đóng cửa đua ngựa tháng 10/2024)
-- ============================================================================

-- 24. SG-SIN: Sân bay Changi (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000008', 'SG-SIN', 'LOC-AIR-SIN',
    N'Sân bay Changi', 'Singapore Changi Airport', 'AIRPORT',
    N'Singapore', 'SGP', 'Singapore',
    N'Khu hàng hóa SATS Coolport kiểm soát nhiệt độ nghiêm ngặt; chứng chỉ IATA CEIV Live Animals với quy trình phục vụ động vật sống chuẩn quốc tế.',
    N'Điểm quá cảnh và tiếp nhiên liệu chiến lược giữa châu Úc, châu Âu và khu vực Đông Nam Á.',
    'TRANSIT',
    N'Dỡ chuồng Air Stall tại bãi đỗ riêng, Kiểm tra thú y quá cảnh của AVS (Animal & Veterinary Service), Cấp nước và thông khí khoang',
    'VERIFIED',
    N'Giấy phép quá cảnh động vật AVS Transhipment Permit, Giấy chứng nhận tiêm phòng AHS/EIA',
    'ACTIVE', 0,
    N'SATS Ltd. & Singapore Animal & Veterinary Service (AVS)',
    1.364444, 103.991667,
    N'Airport Boulevard, Singapore Changi Airport, Singapore 819642', 20;

-- 25. SG-CAPQ: Changi Animal & Plant Quarantine Station (Kiểm dịch)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000108', 'SG-CAPQ', NULL,
    N'Changi Animal & Plant Quarantine Station', 'Changi Animal & Plant Quarantine Station (CAPQ)', 'QUARANTINE_FACILITY',
    N'Singapore', 'SGP', 'Singapore',
    N'Cơ sở kiểm dịch động thực vật cửa khẩu chính thức của AVS (Animal & Veterinary Service, trực thuộc NParks Singapore) tại trung tâm hàng hóa Changi Airfreight Centre.',
    N'Kiểm dịch nhập khẩu, kiểm tra thú y quá cảnh bắt buộc cho toàn bộ ngựa đua trung chuyển qua Singapore.',
    'QUARANTINE',
    N'Kiểm tra lâm sàng động vật, Thẩm tra hộ chiếu FEI và giấy chứng nhận kiểm dịch xuất xứ, Giám sát lưu chuồng cách ly quá cảnh',
    'VERIFIED',
    N'Quy định kiểm soát động vật nhập khẩu AVS Singapore (Animals and Birds Act)',
    'ACTIVE', 0,
    N'Animal & Veterinary Service (AVS) - National Parks Board Singapore',
    1.368889, 103.988889,
    N'Gate C7, Airport Cargo Road, Changi Airfreight Centre, Singapore 819468', 16;

-- 26. SG-TUAS: Tuas Checkpoint (Cửa khẩu)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000109', 'SG-TUAS', NULL,
    N'Tuas Checkpoint', 'Tuas Checkpoint (Singapore - Malaysia Border)', 'CUSTOMS_CHECKPOINT',
    N'Singapore', 'SGP', 'Tuas',
    N'Cửa khẩu đường bộ quốc tế Second Link kết nối Singapore và bang Johor (Malaysia); có phân luồng hải quan và trạm kiểm dịch AVS cho xe tải chở gia súc.',
    N'Thông quan đường bộ cho xe tải chở ngựa chuyên dụng di chuyển giữa các câu lạc bộ cưỡi ngựa Singapore và Malaysia.',
    'CUSTOMS',
    N'Làm thủ tục xuất nhập cảnh ICA, Kiểm tra giấy phép xuất nhập khẩu động vật AVS, Quét chip nhận dạng, Khử trùng phương tiện',
    'VERIFIED',
    N'Giấy phép vận chuyển động vật liên vận Singapore - Malaysia AVS/DVS',
    'ACTIVE', 0,
    N'Immigration & Checkpoints Authority (ICA) & AVS Singapore',
    1.349167, 103.636667,
    N'501 Jalan Ahmad Ibrahim, Tuas Checkpoint, Singapore 639937', 8;

-- 27. SG-PORT: Cảng Singapore (Cảng biển)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000016', 'SG-PORT', 'LOC-PORT-PSA-SIN',
    N'Cảng Singapore', 'Port of Singapore (PSA Terminals)', 'SEAPORT',
    N'Singapore', 'SGP', 'Singapore',
    N'Thương cảng container trung chuyển sầm uất bậc nhất thế giới; vận hành tự động hóa cao và cấm tuyệt đối bốc dỡ ngựa sống tại cầu tàu container.',
    N'Chỉ phục vụ trung chuyển thiết bị phụ kiện, thức ăn ngựa đóng bao và xe cứu hộ; cấm tiếp nhận dỡ ngựa đua sống.',
    'TRANSIT',
    N'Xếp dỡ container thiết bị thể thao, Trung chuyển máy móc nông nghiệp chuồng trại (KHÔNG BỐC DỠ NGỰA SỐNG)',
    'NOT_ALLOWED',
    N'Quy chế cảng biển Singapore nghiêm cấm xử lý gia súc, động vật sống tại cầu tàu container',
    'ACTIVE', 0,
    N'Maritime and Port Authority of Singapore (MPA) & PSA Singapore',
    1.264444, 103.820278,
    N'7B Keppel Road, Tanjong Pagar Complex, Singapore 089055', 0;

-- ============================================================================
-- E. THÁI LAN (THA) - 8 ĐỊA ĐIỂM
-- ============================================================================

-- 28. TH-BKK: Sân bay Suvarnabhumi (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000110', 'TH-BKK', NULL,
    N'Sân bay Suvarnabhumi', 'Suvarnabhumi International Airport', 'AIRPORT',
    N'Thái Lan', 'THA', 'Bangkok',
    N'Cửa ngõ hàng không quốc tế chính của Vương quốc Thái Lan; nhà ga hàng hóa hiện đại có cơ sở tiếp nhận và trung chuyển động vật sống AVI chuyên dụng.',
    N'Tiếp nhận chuyên cơ chở ngựa tham dự các sự kiện thể thao cưỡi ngựa SEA Games hoặc thi đấu khu vực Đông Nam Á.',
    'TRANSIT',
    N'Bốc dỡ Air Stall từ máy bay vận tải, Tiếp nhận và trung chuyển ngựa, Làm thủ tục hải quan xuất nhập khẩu',
    'VERIFIED',
    N'Giấy phép nhập khẩu động vật DLD Thái Lan, Chứng nhận kiểm dịch xuất cảnh OIE/WOAH',
    'ACTIVE', 0,
    N'Airports of Thailand (AOT) & Suvarnabhumi Cargo Terminal',
    13.690000, 100.750000,
    N'999 Moo 1, Nong Prue, Bang Phli, Samut Prakan 10540, Thailand', 20;

-- 29. TH-DMK: Sân bay Don Mueang (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000111', 'TH-DMK', NULL,
    N'Sân bay Don Mueang', 'Don Mueang International Airport', 'AIRPORT',
    N'Thái Lan', 'THA', 'Bangkok',
    N'Sân bay quốc tế thứ hai tại thủ đô Bangkok; chủ yếu phục vụ các chuyến bay nội địa và hãng hàng không giá rẻ, không có trạm chuồng lớn cho đàn ngựa.',
    N'Điểm trung chuyển phụ hoặc chuyến bay thuê chuyến nội địa đưa đón ngựa giữa các tỉnh Thái Lan.',
    'TRANSIT',
    N'Bốc dỡ máy bay thuê chuyến, Kiểm tra thú y sơ bộ, Tiếp nhiên liệu phương tiện',
    'UNVERIFIED',
    N'Yêu cầu giấy phép đặc biệt từ Cục Hàng không Dân dụng Thái Lan (CAAT) và DLD',
    'ACTIVE', 0,
    N'Airports of Thailand (AOT) Don Mueang Branch',
    13.912500, 100.606944,
    N'222 Vibhavadi Rangsit Road, Sanambin, Don Mueang, Bangkok 10210, Thailand', 6;

-- 30. TH-CNX: Sân bay quốc tế Chiang Mai (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000112', 'TH-CNX', NULL,
    N'Sân bay quốc tế Chiang Mai', 'Chiang Mai International Airport', 'AIRPORT',
    N'Thái Lan', 'THA', 'Chiang Mai',
    N'Cảng hàng không quốc tế trung tâm miền Bắc Thái Lan; cơ sở chuồng lưu trú chưa hoàn thiện cho ngựa thi đấu, cần cấp phép riêng.',
    N'Điểm đến đón ngựa tham dự các câu lạc bộ thể thao cưỡi ngựa hoặc trại dưỡng sức vùng đồi núi Chiang Mai.',
    'TRANSIT',
    N'Hạ cánh máy bay thuê chuyến, Kiểm tra thể trạng lâm sàng, Chuyển tiếp lên xe tải chuyên dụng',
    'UNVERIFIED',
    N'Cần phê duyệt chấp thuận vận chuyển từ Sở Thú y Tỉnh Chiang Mai trước chuyến bay',
    'ACTIVE', 0,
    N'Airports of Thailand (AOT) Chiang Mai Branch',
    18.766667, 98.962500,
    N'60 Mahidol Road, Su Thep, Mueang Chiang Mai, Chiang Mai 50200, Thailand', 6;

-- 31. TH-HKT: Sân bay quốc tế Phuket (Sân bay)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000113', 'TH-HKT', NULL,
    N'Sân bay quốc tế Phuket', 'Phuket International Airport', 'AIRPORT',
    N'Thái Lan', 'THA', 'Phuket',
    N'Sân bay quốc tế phục vụ trung tâm du lịch phía Nam Thái Lan; chỉ phục vụ hành khách và hàng bách hóa nhẹ, chưa có hạ tầng chuồng cách ly gia súc.',
    N'Phương án vận chuyển khẩn cấp hoặc phục vụ các sự kiện du lịch cưỡi ngựa biểu diễn bờ biển.',
    'TRANSIT',
    N'Hạ cánh khẩn cấp, Kiểm tra an toàn khoang hàng, Thông quan phụ kiện',
    'UNVERIFIED',
    N'Chưa có tuyến tiếp nhận ngựa quốc tế thường kỳ; phải xin phép ngoại lệ từng chuyến',
    'ACTIVE', 0,
    N'Airports of Thailand (AOT) Phuket Branch',
    8.113333, 98.316944,
    N'222 Mai Khao, Thalang District, Phuket 83110, Thailand', 4;

-- 32. TH-QD-BKK: Animal Quarantine Station – Suvarnabhumi (Kiểm dịch)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000114', 'TH-QD-BKK', NULL,
    N'Animal Quarantine Station – Suvarnabhumi', 'Suvarnabhumi Airport Animal Quarantine Station (DLD)', 'QUARANTINE_FACILITY',
    N'Thái Lan', 'THA', 'Samut Prakan / Bangkok',
    N'Trạm kiểm dịch động vật cửa khẩu quốc tế chính thức của Cục Phát triển Chăn nuôi Thái Lan (Department of Livestock Development - DLD) tại sân bay Suvarnabhumi.',
    N'Thực hiện kiểm tra hồ sơ thú y quốc tế, kiểm tra thể trạng và quản lý khu chuồng cách ly động vật sống nhập xuất cảnh tại sân bay.',
    'QUARANTINE',
    N'Kiểm tra chứng thư kiểm dịch DLD, Quét microchip nhận dạng, Lấy mẫu xét nghiệm máu bệnh truyền nhiễm ngựa, Cấp giấy phép thông quan thú y',
    'VERIFIED',
    N'Quy chuẩn Kiểm dịch Động vật DLD Thái Lan (Animal Epidemics Act B.E. 2558)',
    'ACTIVE', 0,
    N'Department of Livestock Development (DLD) Thailand',
    13.685000, 100.745000,
    N'Free Zone Area, Suvarnabhumi Airport, Racha Thewa, Bang Phli, Samut Prakan 10540, Thailand', 18;

-- 33. TH-QD-DMK: Animal Quarantine Station – Don Mueang (Kiểm dịch)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000115', 'TH-QD-DMK', NULL,
    N'Animal Quarantine Station – Don Mueang', 'Don Mueang Airport Animal Quarantine Station (DLD)', 'QUARANTINE_FACILITY',
    N'Thái Lan', 'THA', 'Bangkok',
    N'Văn phòng kiểm dịch động vật của DLD Thái Lan tại Sân bay Don Mueang; chủ yếu phụ trách giám sát kiểm dịch vận chuyển động vật nội địa và hàng không khu vực.',
    N'Kiểm tra giấy tờ kiểm dịch và tình trạng sức khỏe cho các lô ngựa di chuyển bằng đường hàng không nội địa Thái Lan.',
    'QUARANTINE',
    N'Kiểm tra giấy phép vận chuyển nội địa, Khám lâm sàng thể trạng, Cấp chứng thư di chuyển gia súc trong nước',
    'UNVERIFIED',
    N'Chủ yếu xử lý kiểm dịch nội địa; cần thông báo trước cho các chuyến bay quốc tế tư nhân',
    'ACTIVE', 0,
    N'Department of Livestock Development (DLD) Don Mueang Unit',
    13.915000, 100.602000,
    N'Cargo Terminal 1, Don Mueang Airport, Sanambin, Don Mueang, Bangkok 10210, Thailand', 6;

-- 34. TH-LCB: Cảng Laem Chabang (Cảng biển)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000017', 'TH-LCB', 'LOC-PORT-LAEMCHABANG',
    N'Cảng Laem Chabang', 'Port of Laem Chabang', 'SEAPORT',
    N'Thái Lan', 'THA', 'Chonburi',
    N'Cảng nước sâu quốc tế lớn nhất Thái Lan; có bến tiếp nhận tàu Ro-Ro chuyên dụng chở xe ô tô và phương tiện công nghiệp tự hành.',
    N'Bốc dỡ xe tải chuyên dụng chở ngựa có tài xế qua đường phà biển quốc tế; vận chuyển trang thiết bị trường đua.',
    'TRANSIT',
    N'Bốc dỡ xe chuyên dụng tự hành, Khử trùng phương tiện vận chuyển qua cảng, Kiểm tra hải quan',
    'UNVERIFIED',
    N'Hạn chế với động vật sống; phải có phê duyệt trước từ Cục Phát triển Chăn nuôi Thái Lan (DLD)',
    'ACTIVE', 0,
    N'Port Authority of Thailand (PAT) Laem Chabang',
    13.080556, 100.887222,
    N'Tungsukhla, Si Racha District, Chon Buri 20230, Thailand', 6;

-- 35. TH-BKK-PORT: Cảng Bangkok (Cảng biển)
EXEC #UpsertLocation
    'b2000000-0000-0000-0000-000000000116', 'TH-BKK-PORT', NULL,
    N'Cảng Bangkok', 'Bangkok Port (Khlong Toei Terminal)', 'SEAPORT',
    N'Thái Lan', 'THA', 'Bangkok',
    N'Cảng sông nội địa trong lòng thủ đô Bangkok; chuyên xử lý container hàng tiêu dùng và bách hóa nhẹ, hoàn toàn không có hạ tầng kiểm dịch chuồng trại động vật.',
    N'Tiếp nhận container thức ăn khô, phụ kiện cưỡi ngựa; nghiêm cấm bốc dỡ ngựa sống tại cầu tàu.',
    'TRANSIT',
    N'Bốc dỡ container phụ kiện, Lưu kho thiết bị thể thao (NGHIÊM CẤM BỐC DỠ NGỰA SỐNG)',
    'NOT_ALLOWED',
    N'Quy chuẩn an toàn cảng sông đô thị nghiêm cấm bốc dỡ gia súc sống',
    'ACTIVE', 0,
    N'Port Authority of Thailand (PAT) Bangkok Port',
    13.708889, 100.578056,
    N'444 Tarua Road, Khlong Toei, Bangkok 10110, Thailand', 0;

GO

-- Dọn dẹp stored procedure tạm
IF OBJECT_ID('tempdb..#UpsertLocation') IS NOT NULL DROP PROCEDURE #UpsertLocation;
GO

PRINT N'Hoàn tất nạp và đồng bộ danh mục 35 địa điểm vận chuyển quốc tế vào bảng dbo.locations.';
GO
