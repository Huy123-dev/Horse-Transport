-- ============================================================================
-- EQUIDELI — MIGRATION: MỞ RỘNG DANH MỤC ĐỊA ĐIỂM VẬN CHUYỂN NGỰA ĐUA XUYÊN QUỐC GIA
-- Ngày tạo: 2026-11-20
-- Mô tả: Bổ sung các trường siêu dữ liệu nghiệp vụ cho bảng dbo.locations và
--        nạp danh mục 34 địa điểm chuẩn hóa thuộc 6 nhóm (A -> F).
-- ============================================================================

SET QUOTED_IDENTIFIER ON;
GO

USE HorseTransportManagementDB;
GO

-- 1. Bổ sung các cột mới vào bảng dbo.locations nếu chưa tồn tại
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
    ALTER TABLE dbo.locations ADD status VARCHAR(50) NOT NULL CONSTRAINT DF_locations_status DEFAULT 'ACTIVE';
END;
GO

IF COL_LENGTH('dbo.locations', 'is_demo') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD is_demo BIT NOT NULL CONSTRAINT DF_locations_is_demo DEFAULT 0;
END;
GO

IF COL_LENGTH('dbo.locations', 'reference_source') IS NULL
BEGIN
    ALTER TABLE dbo.locations ADD reference_source NVARCHAR(500) NULL;
END;
GO

-- Chỉ mục tìm kiếm theo mã địa điểm
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_locations_code' AND object_id = OBJECT_ID('dbo.locations'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_locations_code ON dbo.locations (location_code) WHERE location_code IS NOT NULL;
END;
GO

-- ============================================================================
-- 2. NẠP DỮ LIỆU ĐỊA ĐIỂM CHUẨN HÓA VÀO BẢNG dbo.locations (IDEMPOTENT SEED)
-- ============================================================================

-- NHÓM A: SÂN BAY VÀ GA HÀNG HÓA (8 ĐỊA ĐIỂM)
IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-AIR-NRT')
BEGIN
    IF EXISTS (SELECT 1 FROM dbo.locations WHERE location_id = 'b2000000-0000-0000-0000-000000000001')
        UPDATE dbo.locations SET
            location_code = 'LOC-AIR-NRT',
            name = N'Ga hàng hóa Sân bay Quốc tế Narita (NRT)',
            name_en = 'Narita International Airport Cargo Terminal',
            type = 'AIRPORT',
            country = N'Nhật Bản',
            country_code = 'JPN',
            city = 'Narita, Chiba',
            description = N'Đầu mối hàng không quốc tế chính tiếp nhận và bốc dỡ ngựa đua bằng Air Stall chuyên dụng tại miền Đông Nhật Bản; kết nối trực tiếp với trạm kiểm dịch AQS Narita.',
            usage_purpose = N'Tiếp nhận chuyến bay chở ngựa từ châu Âu, Mỹ, Hồng Kông; trung chuyển Air Stall xuống xe tải chuyên dụng.',
            route_role = 'TRANSIT',
            allowed_operations = N'Bốc dỡ Air Stall từ chuyên cơ B747/B777F, Kiểm tra thú y sơ bộ tại sân đỗ, Làm thủ tục hải quan nhập khẩu, Chuyển tiếp về trạm kiểm dịch',
            horse_handling_capability = 'VERIFIED',
            quarantine_requirements = N'FEI Passport, Veterinary Health Certificate của nước xuất khẩu, Giấy phép nhập khẩu MAFF',
            status = 'ACTIVE',
            is_demo = 0,
            reference_source = N'Narita International Airport Corporation (NAA) & MAFF Animal Quarantine Service',
            latitude = 35.764722,
            longitude = 140.386389,
            address = N'1-1 Goryo-bokujo, Sanrizuka, Narita, Chiba 282-0011, Japan',
            capacity = 25
        WHERE location_id = 'b2000000-0000-0000-0000-000000000001';
    ELSE
        INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
        VALUES ('b2000000-0000-0000-0000-000000000001', 'LOC-AIR-NRT', N'Ga hàng hóa Sân bay Quốc tế Narita (NRT)', 'Narita International Airport Cargo Terminal', 'AIRPORT', N'Nhật Bản', 'JPN', 'Narita, Chiba', N'Đầu mối hàng không quốc tế chính tiếp nhận và bốc dỡ ngựa đua bằng Air Stall chuyên dụng tại miền Đông Nhật Bản; kết nối trực tiếp với trạm kiểm dịch AQS Narita.', N'Tiếp nhận chuyến bay chở ngựa từ châu Âu, Mỹ, Hồng Kông; trung chuyển Air Stall xuống xe tải chuyên dụng.', 'TRANSIT', N'Bốc dỡ Air Stall từ chuyên cơ B747/B777F, Kiểm tra thú y sơ bộ tại sân đỗ, Làm thủ tục hải quan nhập khẩu, Chuyển tiếp về trạm kiểm dịch', 'VERIFIED', N'FEI Passport, Veterinary Health Certificate của nước xuất khẩu, Giấy phép nhập khẩu MAFF', 'ACTIVE', 0, N'Narita International Airport Corporation (NAA) & MAFF Animal Quarantine Service', 35.764722, 140.386389, N'1-1 Goryo-bokujo, Sanrizuka, Narita, Chiba 282-0011, Japan', 25);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-AIR-HND')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000005', 'LOC-AIR-HND', N'Sân bay Quốc tế Haneda (HND)', 'Tokyo International Airport (Haneda)', 'AIRPORT', N'Nhật Bản', 'JPN', 'Tokyo', N'Sân bay cửa ngõ thủ đô Tokyo; chủ yếu phục vụ hành khách và hàng chuyển phát nhanh, không có cơ sở chuồng cách ly lớn cho đàn ngựa.', N'Địa điểm hạ cánh khẩn cấp hoặc trung chuyển mẫu xét nghiệm máu, phụ kiện đua; hạn chế bay chở ngựa sống số lượng lớn.', 'TRANSIT', N'Tiếp nhận khẩn cấp, Thông quan thủ tục hành chính, Vận chuyển thiết bị và mẫu xét nghiệm thú y', 'UNVERIFIED', N'Cần phê duyệt ngoại lệ đặc biệt từ Cục Hàng không Dân dụng Nhật Bản (JCAB) và MAFF trước chuyến bay', 'ACTIVE', 0, N'Ministry of Land, Infrastructure, Transport and Tourism (MLIT) Japan', 35.549444, 139.779722, N'Hanedakuko, Ota City, Tokyo 144-0041, Japan', 6);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-AIR-KIX')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000006', 'LOC-AIR-KIX', N'Ga hàng hóa Sân bay Kansai (KIX)', 'Kansai International Airport Cargo Terminal', 'AIRPORT', N'Nhật Bản', 'JPN', 'Osaka', N'Cửa ngõ hàng không quốc tế khu vực Kansai; cơ sở vật chất đồng bộ phục vụ bốc dỡ Air Stall di chuyển về trường đua Hanshin và Kyoto.', N'Tiếp nhận và xuất khẩu ngựa thi đấu tại miền Tây Nhật Bản; kết nối trực tiếp với trung tâm huấn luyện Ritto Training Center.', 'TRANSIT', N'Bốc dỡ Air Stall chuyên dụng, Kiểm dịch động vật AQS Kansai Branch, Bơm nước uống và bổ sung cỏ khô tại chỗ', 'VERIFIED', N'FEI Passport, Chứng nhận xét nghiệm máu âm tính EIA, Chứng thư tiêm phòng Cúm ngựa', 'ACTIVE', 0, N'Kansai Airports / MAFF Animal Quarantine Service KIX Branch', 34.434722, 135.244167, N'1 Senshukukokita, Izumisano, Osaka 549-0001, Japan', 18);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-AIR-NGO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000007', 'LOC-AIR-NGO', N'Sân bay Chubu Centrair (NGO)', 'Chubu Centrair International Airport', 'AIRPORT', N'Nhật Bản', 'JPN', 'Nagoya, Aichi', N'Cảng hàng không quốc tế đảo nhân tạo vùng Chubu; có ga hàng hóa hiện đại nhưng chưa có trạm chuồng cách ly chuyên dụng cho ngựa thi đấu.', N'Điểm trung chuyển kỹ thuật hoặc phương án dự phòng thời tiết khi Narita hoặc Kansai gặp bão tuyết/gió lớn.', 'TRANSIT', N'Hạ cánh tiếp nhiên liệu, Kiểm tra sinh hiệu ngựa trên máy bay, Xử lý hàng hóa phụ kiện thể thao', 'UNVERIFIED', N'Chưa có thỏa thuận đón nhận ngựa quốc tế thường kỳ; phải xin phép từng chuyến', 'ACTIVE', 0, N'Central Japan International Airport Co., Ltd.', 34.858333, 136.805278, N'1-1 Centrair, Tokoname, Aichi 479-0881, Japan', 8);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-AIR-HKG')
BEGIN
    IF EXISTS (SELECT 1 FROM dbo.locations WHERE location_id = 'b2000000-0000-0000-0000-000000000003')
        UPDATE dbo.locations SET
            location_code = 'LOC-AIR-HKG',
            name = N'Ga hàng hóa Sân bay Quốc tế Hồng Kông (HKG)',
            name_en = 'Hong Kong International Airport SuperTerminal 1 (HACTL)',
            type = 'AIRPORT',
            country = N'Hồng Kông',
            country_code = 'HKG',
            city = 'Chek Lap Kok',
            description = N'Trung tâm SuperTerminal 1 (HACTL) đạt chứng chỉ IATA CEIV Live Animals; luồng vận chuyển ưu tiên cao nhất cho ngựa tham gia các giải đua của Hong Kong Jockey Club.',
            usage_purpose = N'Cửa ngõ xuất nhập cảnh chiến mã quốc tế hàng đầu châu Á; kết nối thẳng với đường hầm cao tốc về trường đua Sha Tin.',
            route_role = 'TRANSIT',
            allowed_operations = N'Bốc dỡ Air Stall có đường dốc thủy lực chuyên biệt, Bác sĩ thú y HKJC đón tại sân đỗ, Thông quan hải quan điện tử tốc hành, Cung cấp nước điện giải',
            horse_handling_capability = 'VERIFIED',
            quarantine_requirements = N'HKJC Equine Import Permit, AFCD Special Permit, FEI Valid Passport, Giấy chứng nhận cách ly tiền vận chuyển 14 ngày',
            status = 'ACTIVE',
            is_demo = 0,
            reference_source = N'Hong Kong Air Cargo Terminals Limited (HACTL) & HKJC Equine Logistics',
            latitude = 22.308889,
            longitude = 113.914444,
            address = N'9 Chun Wan Road, Chek Lap Kok, Hong Kong',
            capacity = 30
        WHERE location_id = 'b2000000-0000-0000-0000-000000000003';
    ELSE
        INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
        VALUES ('b2000000-0000-0000-0000-000000000003', 'LOC-AIR-HKG', N'Ga hàng hóa Sân bay Quốc tế Hồng Kông (HKG)', 'Hong Kong International Airport SuperTerminal 1 (HACTL)', 'AIRPORT', N'Hồng Kông', 'HKG', 'Chek Lap Kok', N'Trung tâm SuperTerminal 1 (HACTL) đạt chứng chỉ IATA CEIV Live Animals; luồng vận chuyển ưu tiên cao nhất cho ngựa tham gia các giải đua của Hong Kong Jockey Club.', N'Cửa ngõ xuất nhập cảnh chiến mã quốc tế hàng đầu châu Á; kết nối thẳng với đường hầm cao tốc về trường đua Sha Tin.', 'TRANSIT', N'Bốc dỡ Air Stall có đường dốc thủy lực chuyên biệt, Bác sĩ thú y HKJC đón tại sân đỗ, Thông quan hải quan điện tử tốc hành, Cung cấp nước điện giải', 'VERIFIED', N'HKJC Equine Import Permit, AFCD Special Permit, FEI Valid Passport, Giấy chứng nhận cách ly tiền vận chuyển 14 ngày', 'ACTIVE', 0, N'Hong Kong Air Cargo Terminals Limited (HACTL) & HKJC Equine Logistics', 22.308889, 113.914444, N'9 Chun Wan Road, Chek Lap Kok, Hong Kong', 30);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-AIR-SIN')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000008', 'LOC-AIR-SIN', N'Trung tâm hàng hóa Sân bay Changi (SIN)', 'Changi Airport Airfreight Centre (SATS/dnatas)', 'AIRPORT', N'Singapore', 'SGP', 'Changi', N'Khu phức hợp hàng hóa SATS Coolport & Animal Inspection Station; trang bị điều hòa nhiệt độ tiêu chuẩn và khu chuồng trung chuyển đạt chuẩn IATA CEIV Live Animals.', N'Trạm nghỉ quá cảnh kỹ thuật cho ngựa bay đường dài giữa châu Âu, Úc và châu Á; làm thủ tục nhập cảnh vào Singapore.', 'TRANSIT', N'Chuồng nghỉ chuyển tiếp có điều hòa, Cho uống nước bù điện giải, Kiểm tra sức khỏe lâm sàng bởi AVS, Khử trùng Air Stall', 'VERIFIED', N'AVS Veterinary Import/Export/Transit Permit, FEI Passport, Chứng nhận âm tính Glanders và EIA', 'ACTIVE', 0, N'Changi Airport Group / SATS Coolport Equine Facility', 1.364444, 103.991667, N'Airport Cargo Road, Changi, Singapore 819642', 20);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-AIR-SGN')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000009', 'LOC-AIR-SGN', N'Ga hàng hóa Sân bay Tân Sơn Nhất (SGN)', 'Tan Son Nhat International Airport Cargo Terminal (TCS/SCSC)', 'AIRPORT', N'Việt Nam', 'VNM', 'Hồ Chí Minh', N'Đầu mối hàng không chính tại miền Nam Việt Nam; cơ sở kiểm dịch Thú y Vùng VI thực hiện kiểm tra tại chân máy bay và chuyển tiếp về trạm cách ly.', N'Cửa khẩu xuất phát và tiếp nhận ngựa đua quốc tế tại TP. Hồ Chí Minh; trung chuyển về Trại huấn luyện Củ Chi.', 'TRANSIT', N'Kiểm tra lâm sàng tại sân đỗ hàng hóa, Đối chiếu số vi mạch (microchip) với hồ sơ hải quan, Sang xe chuyên dụng Horsebox, Cấp phép rời sân bay về khu cách ly', 'VERIFIED', N'Giấy phép nhập khẩu Cục Thú y Việt Nam, Giấy chứng nhận kiểm dịch quốc tế bản gốc, Giấy chứng nhận Coggins Test âm tính', 'ACTIVE', 0, N'Tân Sơn Nhất Cargo Services (TCS) / Cơ quan Thú y Vùng VI', 10.818889, 106.651944, N'46-48 Hậu Giang, Phường 4, Quận Tân Bình, TP. Hồ Chí Minh, Việt Nam', 12);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-AIR-HAN')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000010', 'LOC-AIR-HAN', N'Ga hàng hóa Sân bay Nội Bài (HAN)', 'Noi Bai International Airport Cargo Terminal (NCTS/ALSC)', 'AIRPORT', N'Việt Nam', 'VNM', 'Hà Nội', N'Cảng hàng không quốc tế lớn nhất miền Bắc; có năng lực bốc dỡ Air Stall từ chuyên cơ vận tải hàng hóa hạng nặng; kết nối giao thông thuận tiện.', N'Điểm trung chuyển ngựa phục vụ các sự kiện thể thao, trình diễn và đua ngựa khu vực phía Bắc hoặc kết nối xuất cảnh sang Trung Quốc/Hàn Quốc.', 'TRANSIT', N'Bốc dỡ Air Stall, Kiểm dịch thú y cửa khẩu Vùng I, Kiểm tra an ninh hàng không cho động vật sống, Lập biên bản bàn giao kiểm dịch', 'VERIFIED', N'Giấy phép kiểm dịch nhập khẩu Cục Thú y, Hộ chiếu ngựa FEI, Xác nhận nguồn gốc xuất xứ sạch dịch bệnh', 'ACTIVE', 0, N'Noi Bai Cargo Terminal Services (NCTS) / Chi cục Thú y Vùng I', 21.221111, 105.807222, N'Xã Phú Minh, Huyện Sóc Sơn, Hà Nội, Việt Nam', 14);

-- ============================================================================
-- NHÓM B: CẢNG BIỂN VÀ TRUNG TÂM LOGISTICS (7 ĐỊA ĐIỂM)
-- ============================================================================

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-SEA-CTL')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000011', 'LOC-SEA-CTL', N'Cảng Tân Cảng – Cát Lái', 'Tan Cang - Cat Lai Port', 'SEAPORT', N'Việt Nam', 'VNM', N'TP. Hồ Chí Minh', N'Cảng container nước lợ sầm uất nhất Việt Nam; chỉ tiếp nhận hàng hóa bách hóa và container đóng kín, KHÔNG có cơ sở tiếp nhận động vật sống.', N'Chỉ sử dụng để vận chuyển container thức ăn cỏ ép viên, thuốc thú y đóng pallet hoặc trang thiết bị chuồng đua nhập khẩu.', 'TRANSIT', N'Bốc dỡ container khô, Thông quan hàng hóa trang thiết bị, Lưu bãi container thức ăn gia súc', 'NOT_ALLOWED', N'KHÔNG CẤP PHÉP TIẾP NHẬN NGỰA SỐNG. Chỉ làm thủ tục cho vật tư và thức ăn gia súc khô', 'ACTIVE', 0, N'Tổng Công ty Tân Cảng Sài Gòn (Saigon Newport)', 10.760000, 106.790000, N'Đường Nguyễn Thị Định, Phường Cát Lái, TP. Thủ Đức, TP. Hồ Chí Minh', 0);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-SEA-CMTV')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000012', 'LOC-SEA-CMTV', N'Cụm cảng Quốc tế Cái Mép – Thị Vải', 'Cai Mep - Thi Vai Deep Water Port Complex', 'SEAPORT', N'Việt Nam', 'VNM', N'Bà Rịa – Vũng Tàu', N'Cụm cảng nước sâu đón tàu mẹ đi thẳng Mỹ và châu Âu; quy hoạch chỉ chuyên dụng cho tàu container và tàu hàng rời siêu trọng.', N'Vận chuyển đường biển các lô vật liệu làm sàn chuồng thi đấu, xe tải chuyên dụng kéo từ nước ngoài về.', 'TRANSIT', N'Tiếp nhận tàu mẹ, Bốc dỡ container thiết bị thể thao, Vận tải đa phương thức đường bộ', 'NOT_ALLOWED', N'Cảng không bố trí nhân sự kiểm dịch động vật sống tại cầu tàu; nghiêm cấm dỡ ngựa tại bến', 'ACTIVE', 0, N'Cảng vụ Hàng hải Vũng Tàu', 10.518611, 107.013889, N'Thị xã Phú Mỹ, Tỉnh Bà Rịa – Vũng Tàu, Việt Nam', 0);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-SEA-LHY')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000013', 'LOC-SEA-LHY', N'Cảng Cửa ngõ Quốc tế Lạch Huyện (Hải Phòng)', 'Lach Huyen International Gateway Port', 'SEAPORT', N'Việt Nam', 'VNM', N'Hải Phòng', N'Cảng nước sâu hiện đại nhất miền Bắc; vận chuyển hàng hóa xuất nhập khẩu khối lượng lớn.', N'Hỗ trợ logistics thiết bị, xe chuyên dụng và thức ăn dinh dưỡng từ Nhật Bản/Hàn Quốc về miền Bắc.', 'TRANSIT', N'Bốc dỡ thiết bị thi đấu, Vận chuyển đường biển quốc tế', 'NOT_ALLOWED', N'Không tiếp nhận ngựa sống tại bến cảng Lạch Huyện', 'ACTIVE', 0, N'Cảng vụ Hàng hải Hải Phòng', 20.850000, 106.883333, N'Huyện Cát Hải, TP. Hải Phòng, Việt Nam', 0);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-SEA-YOK')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000014', 'LOC-SEA-YOK', N'Cảng Quốc tế Yokohama', 'Port of Yokohama', 'SEAPORT', N'Nhật Bản', 'JPN', 'Yokohama, Kanagawa', N'Cảng biển trung tâm vịnh Tokyo; có bến tiếp nhận tàu Ro-Ro chuyên chở xe ô tô và phương tiện vận tải cỡ lớn.', N'Nhập khẩu xe chuyên dụng vận chuyển ngựa (Horsebox) nguyên chiếc từ châu Âu về phục vụ mạng lưới EQUIDELI Nhật Bản.', 'TRANSIT', N'Bốc dỡ xe chuyên dụng tự hành (Ro-Ro), Kiểm tra đăng kiểm phương tiện, Vận chuyển phụ kiện đường biển', 'UNVERIFIED', N'Vận chuyển động vật sống bằng đường biển cần giấy phép cách ly trên tàu của MAFF; chưa xác nhận tiếp nhận thường quy', 'ACTIVE', 0, N'City of Yokohama Port and Harbor Bureau', 35.443056, 139.638056, N'1-1 Kaigandori, Naka Ward, Yokohama, Kanagawa 231-0002, Japan', 0);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-SEA-KOB')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000015', 'LOC-SEA-KOB', N'Cảng Quốc tế Kobe', 'Port of Kobe', 'SEAPORT', N'Nhật Bản', 'JPN', 'Kobe, Hyogo', N'Cảng biển sầm uất vùng vịnh Osaka - Kobe; trung tâm xuất khẩu thiết bị chăn nuôi và phụ kiện cưỡi ngựa nổi tiếng.', N'Đầu mối nhập khẩu thảm cao su chuồng ngựa, thức ăn bổ sung khoáng chất phục vụ các trung tâm huấn luyện vùng Kansai.', 'TRANSIT', N'Tiếp nhận container khô, Phân phối vật tư thể thao đua ngựa', 'UNVERIFIED', N'Chưa có chứng nhận xử lý động vật sống; phải vận chuyển bằng đường hàng không', 'ACTIVE', 0, N'Kobe City Port & Harbor Bureau', 34.685278, 135.195556, N'Chuo Ward, Kobe, Hyogo 650-0042, Japan', 0);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-SEA-PSA')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000016', 'LOC-SEA-PSA', N'Cụm Cảng Container Quốc tế PSA Singapore', 'PSA Singapore Container Terminals (Pasir Panjang / Tuas)', 'SEAPORT', N'Singapore', 'SGP', 'Singapore', N'Đại cảng trung chuyển container lớn nhất Đông Nam Á; bốc dỡ hàng container tự động hóa cao độ.', N'Trung chuyển đường biển các lô hàng Air Stall rỗng tái sử dụng và thiết bị giám sát hành trình GPS.', 'TRANSIT', N'Trung chuyển container rỗng, Bảo dưỡng Air Stall', 'NOT_ALLOWED', N'Không cho phép bốc dỡ ngựa sống qua cầu tàu thương mại PSA Singapore', 'ACTIVE', 0, N'PSA International / Maritime and Port Authority of Singapore', 1.283333, 103.783333, N'7B Keppel Road, Tanjong Pagar Complex, Singapore 089055', 0);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-SEA-LCB')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000017', 'LOC-SEA-LCB', N'Cảng Quốc tế Laem Chabang', 'Laem Chabang Port', 'SEAPORT', N'Thái Lan', 'THA', 'Chonburi', N'Cảng nước sâu lớn nhất Thái Lan; trung chuyển hàng hóa tiểu vùng sông Mê Kông.', N'Kết nối hậu cần trang thiết bị phục vụ Câu lạc bộ Polo và trường đua Hoàng gia Thái Lan.', 'TRANSIT', N'Bốc dỡ hàng hải, Tiếp nhận xe bồn vệ sinh chuồng trại', 'UNVERIFIED', N'Vận chuyển động vật sống cần giấy phép chấp thuận của Cục Phát triển Chăn nuôi Thái Lan (DLD)', 'ACTIVE', 0, N'Port Authority of Thailand', 13.083333, 100.883333, N'Toong Sukhla, Si Racha District, Chonburi 20230, Thailand', 0);

-- ============================================================================
-- NHÓM C: TRUNG TÂM KIỂM DỊCH VÀ KIỂM TRA THÚ Y (5 ĐỊA ĐIỂM)
-- ============================================================================

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-QAR-AQS-JPN')
BEGIN
    IF EXISTS (SELECT 1 FROM dbo.locations WHERE location_id = 'b2000000-0000-0000-0000-000000000004')
        UPDATE dbo.locations SET
            location_code = 'LOC-QAR-AQS-JPN',
            name = N'Cơ sở Kiểm dịch Động vật Quốc gia Narita (AQS Japan)',
            name_en = 'MAFF Animal Quarantine Service Narita Inspection Facility',
            type = 'QUARANTINE',
            country = N'Nhật Bản',
            country_code = 'JPN',
            city = 'Narita, Chiba',
            description = N'Cơ sở kiểm dịch động vật nhà nước chính thức thuộc Bộ Nông Lâm Thủy Sản Nhật Bản (MAFF); chuyên trách tiếp nhận cách ly ngựa đua nhập cảnh.',
            usage_purpose = N'Thực hiện cách ly kiểm dịch bắt buộc 14 ngày đối với ngựa nhập khẩu từ nước ngoài trước khi cấp phép lưu hành nội địa Nhật Bản.',
            route_role = 'QUARANTINE',
            allowed_operations = N'Tiếp nhận ngựa vào chuồng cách ly an toàn sinh học, Đo thân nhiệt hàng ngày 2 lần, Lấy mẫu máu xét nghiệm Coggins (EIA) và Viêm động mạch do virus (EVA), Cấp giấy chứng nhận kiểm dịch hoàn tất',
            horse_handling_capability = 'VERIFIED',
            quarantine_requirements = N'Giấy chứng nhận kiểm dịch xuất khẩu hợp lệ, Sổ tiêm phòng đầy đủ các mũi Cúm ngựa, Viêm não Nhật Bản, Bệnh dại',
            status = 'ACTIVE',
            is_demo = 0,
            reference_source = N'Ministry of Agriculture, Forestry and Fisheries (MAFF) Animal Quarantine Service',
            latitude = 35.753333,
            longitude = 140.391111,
            address = N'2159-1 Komaino, Narita, Chiba 282-0021, Japan',
            capacity = 35
        WHERE location_id = 'b2000000-0000-0000-0000-000000000004';
    ELSE
        INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
        VALUES ('b2000000-0000-0000-0000-000000000004', 'LOC-QAR-AQS-JPN', N'Cơ sở Kiểm dịch Động vật Quốc gia Narita (AQS Japan)', 'MAFF Animal Quarantine Service Narita Inspection Facility', 'QUARANTINE', N'Nhật Bản', 'JPN', 'Narita, Chiba', N'Cơ sở kiểm dịch động vật nhà nước chính thức thuộc Bộ Nông Lâm Thủy Sản Nhật Bản (MAFF); chuyên trách tiếp nhận cách ly ngựa đua nhập cảnh.', N'Thực hiện cách ly kiểm dịch bắt buộc 14 ngày đối với ngựa nhập khẩu từ nước ngoài trước khi cấp phép lưu hành nội địa Nhật Bản.', 'QUARANTINE', N'Tiếp nhận ngựa vào chuồng cách ly an toàn sinh học, Đo thân nhiệt hàng ngày 2 lần, Lấy mẫu máu xét nghiệm Coggins (EIA) và Viêm động mạch do virus (EVA), Cấp giấy chứng nhận kiểm dịch hoàn tất', 'VERIFIED', N'Giấy chứng nhận kiểm dịch xuất khẩu hợp lệ, Sổ tiêm phòng đầy đủ các mũi Cúm ngựa, Viêm não Nhật Bản, Bệnh dại', 'ACTIVE', 0, N'Ministry of Agriculture, Forestry and Fisheries (MAFF) Animal Quarantine Service', 35.753333, 140.391111, N'2159-1 Komaino, Narita, Chiba 282-0021, Japan', 35);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-QAR-HKJC-ST')
BEGIN
    IF EXISTS (SELECT 1 FROM dbo.locations WHERE location_id = 'b2000000-0000-0000-0000-000000000002')
        UPDATE dbo.locations SET
            location_code = 'LOC-QAR-HKJC-ST',
            name = N'Khu chuồng kiểm dịch Quốc tế Sha Tin (HKJC)',
            name_en = 'Hong Kong Jockey Club Sha Tin Quarantine Stables',
            type = 'QUARANTINE',
            country = N'Hồng Kông',
            country_code = 'HKG',
            city = 'Sha Tin, New Territories',
            description = N'Khu chuồng kiểm dịch quốc tế đẳng cấp thế giới thuộc Hong Kong Jockey Club; đạt chuẩn an toàn sinh học nghiêm ngặt bậc nhất thế giới.',
            usage_purpose = N'Cách ly kiểm dịch cho các chiến mã ngoại quốc bay đến Hồng Kông tham gia các giải đua quốc tế (Hong Kong International Races).',
            route_role = 'QUARANTINE',
            allowed_operations = N'Giám sát sức khỏe 24/7 bằng camera nhiệt, Huấn luyện trên đường chạy biệt lập, Kiểm tra mẫu phân và dịch mũi, Xác nhận hoàn tất cách ly thông quan AFCD',
            horse_handling_capability = 'VERIFIED',
            quarantine_requirements = N'Hồ sơ cách ly tiền vận chuyển 14 ngày có xác nhận thú y chính thức, Kết quả âm tính PCR cúm ngựa trong vòng 4 ngày trước bay',
            status = 'ACTIVE',
            is_demo = 0,
            reference_source = N'The Hong Kong Jockey Club & Agriculture, Fisheries and Conservation Department (AFCD)',
            latitude = 22.400556,
            longitude = 114.204722,
            address = N'Sha Tin Racecourse, New Territories, Hong Kong',
            capacity = 40
        WHERE location_id = 'b2000000-0000-0000-0000-000000000002';
    ELSE
        INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
        VALUES ('b2000000-0000-0000-0000-000000000002', 'LOC-QAR-HKJC-ST', N'Khu chuồng kiểm dịch Quốc tế Sha Tin (HKJC)', 'Hong Kong Jockey Club Sha Tin Quarantine Stables', 'QUARANTINE', N'Hồng Kông', 'HKG', 'Sha Tin, New Territories', N'Khu chuồng kiểm dịch quốc tế đẳng cấp thế giới thuộc Hong Kong Jockey Club; đạt chuẩn an toàn sinh học nghiêm ngặt bậc nhất thế giới.', N'Cách ly kiểm dịch cho các chiến mã ngoại quốc bay đến Hồng Kông tham gia các giải đua quốc tế (Hong Kong International Races).', 'QUARANTINE', N'Giám sát sức khỏe 24/7 bằng camera nhiệt, Huấn luyện trên đường chạy biệt lập, Kiểm tra mẫu phân và dịch mũi, Xác nhận hoàn tất cách ly thông quan AFCD', 'VERIFIED', N'Hồ sơ cách ly tiền vận chuyển 14 ngày có xác nhận thú y chính thức, Kết quả âm tính PCR cúm ngựa trong vòng 4 ngày trước bay', 'ACTIVE', 0, N'The Hong Kong Jockey Club & Agriculture, Fisheries and Conservation Department (AFCD)', 22.400556, 114.204722, N'Sha Tin Racecourse, New Territories, Hong Kong', 40);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-QAR-VN-DEMO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000018', 'LOC-QAR-VN-DEMO', N'Cơ sở Cách ly Kiểm dịch Ngựa Nhập cảnh Tân Sơn Nhất (DEMO)', 'Tan Son Nhat Equine Import Quarantine Station (DEMO)', 'QUARANTINE', N'Việt Nam', 'VNM', N'Hồ Chí Minh', N'[DEMO - Cơ sở kiểm dịch mô phỏng] Mô hình trạm cách ly động vật nhập khẩu phục vụ kiểm tra sức khỏe và lưu chuồng 21 ngày theo quy định thú y Việt Nam.', N'Kiểm thử kịch bản cách ly kiểm dịch nhập khẩu cho ngựa đua từ nước ngoài về Việt Nam.', 'QUARANTINE', N'Tiếp nhận ngựa nhập cảnh, Kiểm tra giấy chứng nhận sức khỏe, Kiểm tra hồ sơ tiêm phòng, Theo dõi cách ly 21 ngày, Cấp chứng thư hoàn tất cách ly', 'UNVERIFIED', N'Quy trình mô phỏng theo Thông tư kiểm dịch động vật của Bộ Nông nghiệp & PTNT Việt Nam', 'DEMO', 1, N'Cơ sở dữ liệu mô phỏng quy trình kiểm tra thú y EQUIDELI (DEMO)', 10.825000, 106.660000, N'Khu cách ly thú y mẫu, Quận Tân Bình, TP. Hồ Chí Minh (DEMO)', 15);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-CHK-PRE-DEMO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000019', 'LOC-CHK-PRE-DEMO', N'Trạm Kiểm tra Sức khỏe Tiền Vận chuyển Củ Chi (DEMO)', 'Cu Chi Pre-Transport Health Check Station (DEMO)', 'QUARANTINE', N'Việt Nam', 'VNM', N'Hồ Chí Minh', N'[DEMO - Trạm kiểm tra mô phỏng] Điểm kiểm tra lâm sàng tiền vận chuyển cho ngựa trước khi lên phương tiện chuyên dụng.', N'Bác sĩ thú y kiểm tra thể trạng, quét microchip và ký xác nhận Fit-to-Travel trước khi xe xuất bến.', 'ORIGIN', N'Kiểm tra thân nhiệt nhịp tim, Quét vi mạch điện tử đối chiếu hộ chiếu, Kiểm tra mắt và niêm mạc, Ký xác nhận đủ điều kiện vận chuyển', 'UNVERIFIED', N'Yêu cầu tiêm vaccine phòng uốn ván và cúm ngựa trong vòng 6 tháng', 'DEMO', 1, N'Quy trình tiền vận chuyển EQUIDELI Standard SOP-VET-01 (DEMO)', 11.020000, 106.495000, N'Trại Củ Chi, Huyện Củ Chi, TP. Hồ Chí Minh (DEMO)', 10);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-QAR-ISOL-DEMO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000020', 'LOC-QAR-ISOL-DEMO', N'Khu Chuồng Cách ly Theo dõi Sức khỏe Dự phòng (DEMO)', 'Emergency Health Isolation Facility (DEMO)', 'QUARANTINE', N'Việt Nam', 'VNM', N'Bình Dương', N'[DEMO - Chuồng cách ly khẩn cấp] Cơ sở dự phòng cách ly khi ngựa có biểu hiện mệt mỏi bất thường hoặc nghi ngờ nhiễm bệnh truyền nhiễm dọc đường.', N'Cách ly tách đàn khẩn cấp để ngăn chặn lây nhiễm chéo trong quá trình vận chuyển đường bộ.', 'REST_STOP', N'Cách ly tách đàn khẩn cấp, Lấy mẫu xét nghiệm nhanh, Hạ sốt và truyền dịch, Vệ sinh khử trùng khoang xe', 'UNVERIFIED', N'Bố trí buồng áp lực âm giả định và đệm rơm tiêu độc khử trùng', 'DEMO', 1, N'Kịch bản ứng phó sự cố y tế thú y EQUIDELI (DEMO)', 10.980000, 106.650000, N'Khu liên hợp Dĩ An, Tỉnh Bình Dương (DEMO)', 6);

-- ============================================================================
-- NHÓM D: TRƯỜNG ĐUA VÀ TRUNG TÂM HUẤN LUYỆN (6 ĐỊA ĐIỂM)
-- ============================================================================

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-RC-TOKYO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000021', 'LOC-RC-TOKYO', N'Trường đua Tokyo (Fuchu)', 'Tokyo Racecourse (Fuchu)', 'RACECOURSE', N'Nhật Bản', 'JPN', 'Fuchu, Tokyo', N'Trường đua ngựa danh tiếng và quy mô nhất của Hiệp hội Đua ngựa Nhật Bản (JRA); nơi diễn ra các cúp danh giá như Japan Cup, Tokyo Yushun (Derby Nhật Bản).', N'Điểm đến cuối cùng hoặc điểm xuất phát của các chiến mã đẳng cấp quốc tế thi đấu tại Nhật Bản; có khu chuồng quốc tế riêng biệt.', 'DESTINATION', N'Tiếp nhận ngựa sau kiểm dịch, Lưu chuồng thi đấu cao cấp, Kiểm tra cân nặng và thể trạng trước đua, Bàn giao cho ban huấn luyện', 'VERIFIED', N'Xác nhận hoàn thành thời gian cách ly kiểm dịch AQS hợp lệ, Chứng nhận đăng ký ngựa thi đấu JRA', 'ACTIVE', 0, N'Japan Racing Association (JRA) Official Facility Guide', 35.663056, 139.484167, N'1-1 Hiyoshicho, Fuchu, Tokyo 183-0024, Japan', 50);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-RC-NAKAYAMA')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000022', 'LOC-RC-NAKAYAMA', N'Trường đua Nakayama', 'Nakayama Racecourse', 'RACECOURSE', N'Nhật Bản', 'JPN', 'Funabashi, Chiba', N'Trường đua trung tâm tỉnh Chiba của JRA; nơi đăng cai giải đua cúp Arima Kinen và Satsuki Sho (2000 Guineas Nhật Bản).', N'Điểm tiếp nhận ngựa thi đấu tại khu vực phía Đông Tokyo; cách sân bay quốc tế Narita chỉ 45 phút di chuyển xe chuyên dụng.', 'DESTINATION', N'Tiếp nhận bàn giao ngựa, Chăm sóc sau hành trình đường bộ, Kiểm tra móng và khớp xương trước thi đấu', 'VERIFIED', N'Thẻ căn cước ngựa đua JRA, Giấy chứng nhận sức khỏe thú y trong vòng 48h', 'ACTIVE', 0, N'Japan Racing Association (JRA)', 35.726667, 139.957500, N'1-1-1 Kosaku, Funabashi, Chiba 273-0037, Japan', 40);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-RC-KYOTO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000023', 'LOC-RC-KYOTO', N'Trường đua Kyoto (Yodo)', 'Kyoto Racecourse', 'RACECOURSE', N'Nhật Bản', 'JPN', 'Fushimi, Kyoto', N'Trường đua ngựa lịch sử vùng cố đô Kyoto; vừa được đại tu toàn diện năm 2023 với trang thiết bị chuồng nuôi và đường chạy đạt chuẩn hiện đại hàng đầu thế giới.', N'Điểm đến cho các chuyến vận chuyển thi đấu Tenno Sho (Mùa xuân) và Shuka Sho.', 'DESTINATION', N'Tiếp nhận ngựa vào chuồng có điều hòa trung tâm, Đo nhịp tim và phục hồi thể lực, Cho làm quen sân cỏ và đường chạy cát', 'VERIFIED', N'Hồ sơ tiêm phòng dịch bệnh đầy đủ, Chứng thư hoàn tất kiểm dịch nội địa', 'ACTIVE', 0, N'Japan Racing Association (JRA)', 34.907778, 135.725833, N'61 Yoshijima Watashibachō, Fushimi Ward, Kyoto 612-8265, Japan', 45);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-RC-HANSHIN')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000024', 'LOC-RC-HANSHIN', N'Trường đua Hanshin', 'Hanshin Racecourse', 'RACECOURSE', N'Nhật Bản', 'JPN', 'Takarazuka, Hyogo', N'Trường đua ngựa danh tiếng vùng Kansai; tổ chức cúp Takarazuka Kinen và giải đua ngựa cái Oka Sho (Japanese 1000 Guineas).', N'Điểm tập kết bàn giao chiến mã khu vực Hyogo - Osaka; có phòng khám thú y Hanshin Clinic trực thuộc.', 'DESTINATION', N'Bàn giao ngựa cho huấn luyện viên trưởng, Khám sức khỏe định kỳ trước xuất phát, Bố trí chuồng nghỉ cách âm', 'VERIFIED', N'Hộ chiếu ngựa JRA, Giấy xác nhận an toàn dịch tễ', 'ACTIVE', 0, N'Japan Racing Association (JRA)', 34.780000, 135.360000, N'1-1 Komanocho, Takarazuka, Hyogo 665-0044, Japan', 40);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-RC-SHATIN')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000025', 'LOC-RC-SHATIN', N'Trường đua Quốc tế Sha Tin', 'Sha Tin Racecourse', 'RACECOURSE', N'Hồng Kông', 'HKG', 'Sha Tin, New Territories', N'Trung tâm đua ngựa quốc tế hàng đầu châu Á của Hong Kong Jockey Club; tổ chức giải đua thường niên Hong Kong International Races (HKIR).', N'Điểm đến danh giá cho các dòng ngựa thuần chủng Thoroughbred thi đấu cúp quốc tế tại Hồng Kông.', 'DESTINATION', N'Tiếp nhận ngựa đua quốc tế, Bàn giao huấn luyện viên HKJC, Chăm sóc móng và cơ bắp, Thử nghiệm đường chạy cỏ', 'VERIFIED', N'Giấy phép thi đấu HKJC, Hoàn tất kiểm dịch tại khu chuồng cách ly Sha Tin, Chip nhận dạng FEI', 'ACTIVE', 0, N'The Hong Kong Jockey Club (HKJC)', 22.400000, 114.205000, N'Sha Tin Racecourse, Sha Tin, New Territories, Hong Kong', 60);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-RC-HAPPYVALLEY')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000026', 'LOC-RC-HAPPYVALLEY', N'Trường đua Happy Valley (Khoái Hoạt Cốc)', 'Happy Valley Racecourse', 'RACECOURSE', N'Hồng Kông', 'HKG', 'Wan Chai, Hong Kong Island', N'Trường đua ngựa đô thị biểu tượng của Hồng Kông với các đêm đua ngựa thứ Tư hàng tuần; bao quanh bởi các tòa nhà chọc trời.', N'Địa điểm thi đấu cúp thành phố; tiếp nhận ngựa từ trung tâm huấn luyện Sha Tin sang bằng đội xe trung chuyển nội bộ HKJC.', 'DESTINATION', N'Bốc dỡ ngựa từ xe trung chuyển nội bộ, Nghỉ ngơi tại chuồng tạm trước giờ thi đấu, Kiểm tra doping và sinh hiệu', 'VERIFIED', N'Chỉ tiếp nhận ngựa đã lưu trú và kiểm dịch hợp lệ tại Sha Tin; không đón trực tiếp từ sân bay', 'ACTIVE', 0, N'The Hong Kong Jockey Club (HKJC)', 22.274167, 114.182222, N'Wong Nai Chung Road, Happy Valley, Hong Kong', 30);

-- ============================================================================
-- NHÓM E: BỆNH VIỆN THÚ Y VÀ CƠ SỞ CHĂM SÓC (4 ĐỊA ĐIỂM DEMO)
-- ============================================================================

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-VET-HOSP-DEMO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000027', 'LOC-VET-HOSP-DEMO', N'Bệnh viện Thú y Chuyên khoa Ngựa (DEMO)', 'Equine Specialist Referral Veterinary Hospital (DEMO)', 'VET_CLINIC', N'Việt Nam', 'VNM', N'Bình Dương', N'[DEMO - Bệnh viện chuyên khoa ngựa mô phỏng] Trung tâm y tế thú y chuyên sâu trang bị phòng chụp X-quang, máy siêu âm gân cơ và phòng phẫu thuật cấp cứu.', N'Điểm cấp cứu y tế và can thiệp điều trị ngoại khoa khi ngựa gặp chấn thương, đau bụng ngoại khoa (colic) trong lộ trình vận chuyển.', 'REST_STOP', N'Khám nội soi đường hô hấp, Chụp X-quang gân cơ chi dưới, Cấp cứu co thắt dạ dày, Phẫu thuật chấn thương mô mềm', 'UNVERIFIED', N'Yêu cầu bác sĩ thú y có chứng chỉ hành nghề EQUIDELI Vet Network', 'DEMO', 1, N'Đề án phát triển mạng lưới y tế thú y EQUIDELI (DEMO)', 11.050000, 106.680000, N'Khu Thể thao sinh thái Bến Cát, Tỉnh Bình Dương (DEMO)', 8);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-VET-RECOV-DEMO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000028', 'LOC-VET-RECOV-DEMO', N'Trung tâm Phục hồi Thể trạng Ngựa (DEMO)', 'Equine Hydrotherapy & Recovery Centre (DEMO)', 'VET_CLINIC', N'Việt Nam', 'VNM', N'Lâm Đồng', N'[DEMO - Trung tâm phục hồi thể trạng mô phỏng] Cơ sở nghỉ dưỡng và thủy trị liệu tại vùng cao nguyên mát mẻ; có hồ bơi ngựa chuyên dụng và máy massage rung chấn.', N'Chăm sóc phục hồi cho ngựa kiệt sức sau chặng bay dài hoặc sau đợt điều trị chấn thương.', 'DESTINATION', N'Thủy trị liệu bể bơi chuyên dụng, Ngâm chân nước muối lạnh giảm viêm gân, Chế độ dinh dưỡng cỏ tươi cao nguyên', 'UNVERIFIED', N'Giấy xác nhận tình trạng sức khỏe từ bác sĩ thú y áp tải', 'DEMO', 1, N'Tài liệu hướng dẫn phục hồi thể lực ngựa đua sau chuyến bay (DEMO)', 11.950000, 108.450000, N'Đà Lạt, Tỉnh Lâm Đồng (DEMO)', 12);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-STB-CARE-DEMO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000029', 'LOC-STB-CARE-DEMO', N'Trung tâm Chăm sóc và Lưu chuồng Ngựa (DEMO)', 'Transit Equine Stabling & Care Centre (DEMO)', 'STABLE', N'Nhật Bản', 'JPN', 'Chiba', N'[DEMO - Cơ sở lưu chuồng mô phỏng] Chuồng nuôi nghỉ ngơi chuyển tiếp có đệm rơm khử trùng và hệ thống thông gió chống căng thẳng.', N'Nghỉ ngơi qua đêm cho ngựa khi di chuyển đường dài giữa sân bay Narita và các trang trại gây giống tại Hokkaido.', 'REST_STOP', N'Lưu chuồng nghỉ ngơi 12-24 giờ, Cung cấp cỏ khô timothy chất lượng cao, Đi dạo thư giãn gân cốt, Kiểm tra nước uống tự động', 'UNVERIFIED', N'Khử trùng xe vận chuyển trước khi vào khuôn viên chuồng', 'DEMO', 1, N'Quy chuẩn chăm sóc chuồng lưu trú chuyển tiếp JRA Transit Guide (DEMO)', 35.780000, 140.320000, N'Khu dịch vụ trung chuyển Chiba, Nhật Bản (DEMO)', 16);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-FAR-CHECK-DEMO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000030', 'LOC-FAR-CHECK-DEMO', N'Trạm Chăm sóc Móng và Kiểm tra Thể trạng Ngựa (DEMO)', 'Equine Farrier & Biomechanics Inspection Station (DEMO)', 'VET_CLINIC', N'Việt Nam', 'VNM', N'Hồ Chí Minh', N'[DEMO - Trạm chăm sóc móng mô phỏng] Cơ sở chuyên khoa móng guốc; trang bị đe rèn và xưởng đóng móng cao su giảm chấn cho vận tải đường dài.', N'Kiểm tra góc nghiêng của móng, thay đinh móng cũ và gắn bọc bảo hộ móng chân trước giờ lên đường.', 'ORIGIN', N'Gọt tỉa móng guốc, Gắn móng du lịch đệm cao su bảo vệ khớp, Bôi dầu dưỡng móng chống nứt nẻ, Kiểm tra độ cân bằng bàn chân', 'UNVERIFIED', N'Yêu cầu thợ móng (Farrier) có chứng chỉ quốc tế', 'DEMO', 1, N'Hướng dẫn chăm sóc móng ngựa vận tải xa Master Farriers Association (DEMO)', 10.880000, 106.620000, N'Trạm dịch vụ thú y Hóc Môn, TP. Hồ Chí Minh (DEMO)', 6);

-- ============================================================================
-- NHÓM F: HẢI QUAN, CỬA KHẨU VÀ ĐIỂM BÀN GIAO (4 ĐỊA ĐIỂM DEMO)
-- ============================================================================

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-CUS-AIR-DEMO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000031', 'LOC-CUS-AIR-DEMO', N'Khu vực Làm thủ tục Hải quan tại Cửa khẩu Sân bay (DEMO)', 'Airport Live Animal Customs Clearance Area (DEMO)', 'CUSTOMS_CHECKPOINT', N'Việt Nam', 'VNM', N'Hồ Chí Minh', N'[DEMO - Điểm hải quan mô phỏng] Điểm kiểm tra hồ sơ giấy phép xuất nhập cảnh và đối chiếu thực tế động vật sống tại cửa khẩu hàng không.', N'Hoàn tất thủ tục thông quan hàng hóa đặc biệt, thanh toán lệ phí hải quan và đóng dấu chứng chỉ kiểm tra chuyên ngành.', 'TRANSIT', N'Kiểm tra giấy phép CITES (nếu áp dụng), Đối chiếu hóa đơn thương mại và vận đơn đường hàng không (AWB), Kiểm tra niêm phong chì', 'UNVERIFIED', N'Tờ khai hải quan điện tử đã phân luồng xanh/vàng/đỏ', 'DEMO', 1, N'Quy trình thủ tục hải quan xuất nhập khẩu động vật sống Tổng cục Hải quan (DEMO)', 10.817000, 106.654000, N'Khu thủ tục hải quan hàng hóa Tân Sơn Nhất (DEMO)', 10);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-CUS-GATE-DEMO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000032', 'LOC-CUS-GATE-DEMO', N'Khu vực Kiểm tra Hàng hóa Xuất nhập khẩu (DEMO)', 'Border Gate Physical Inspection Zone (DEMO)', 'CUSTOMS_CHECKPOINT', N'Việt Nam', 'VNM', N'Lạng Sơn', N'[DEMO - Cửa khẩu đường bộ mô phỏng] Khu vực kiểm tra thực tế phương tiện và động vật tại cửa khẩu quốc tế trên bộ.', N'Làm thủ tục xuất nhập cảnh cho các chuyến xe vận chuyển ngựa thi đấu sang các nước láng giềng qua đường bộ.', 'TRANSIT', N'Quét mã số vi mạch định danh, Kiểm tra thông gió thùng xe và hệ thống camera giám sát trên xe, Đóng dấu thông quan biên giới', 'UNVERIFIED', N'Giấy phép vận tải liên vận quốc tế của xe tải và giấy chứng nhận kiểm dịch xuất cảnh', 'DEMO', 1, N'Quy định kiểm soát động vật sống qua cửa khẩu biên giới trên bộ (DEMO)', 21.983333, 106.716667, N'Cửa khẩu Quốc tế Hữu Nghị, Thị trấn Đồng Đăng, Lạng Sơn (DEMO)', 6);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-POD-HANDOVER-DEMO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000033', 'LOC-POD-HANDOVER-DEMO', N'Điểm Bàn giao Ngựa cho Khách hàng (DEMO)', 'Client Equine Handover & Delivery Hub (DEMO)', 'STABLE', N'Việt Nam', 'VNM', N'Hồ Chí Minh', N'[DEMO - Điểm bàn giao POD mô phỏng] Điểm kết thúc hành trình, nơi đại diện EQUIDELI và chủ ngựa tiến hành kiểm tra thể trạng và ký nhận bàn giao.', N'Xác nhận hoàn thành chuyến đi, bàn giao ngựa an toàn và lập Biên bản giao nhận hàng điện tử (POD) có chữ ký hai bên.', 'DESTINATION', N'Kiểm tra tổng thể vết thương và thể trạng, Quét microchip lần cuối đối chiếu hồ sơ, Ký biên bản bàn giao điện tử POD trên máy tính bảng', 'VERIFIED', N'Bản gốc hồ sơ thú y, Hộ chiếu ngựa trao tận tay khách hàng', 'DEMO', 1, N'Quy trình bàn giao và giải quyết khiếu nại khách hàng EQUIDELI (DEMO)', 11.018000, 106.498000, N'Khu chuồng trại tiếp nhận, Củ Chi, TP. Hồ Chí Minh (DEMO)', 20);

IF NOT EXISTS (SELECT 1 FROM dbo.locations WHERE location_code = 'LOC-REST-HIGHWAY-DEMO')
INSERT INTO dbo.locations (location_id, location_code, name, name_en, type, country, country_code, city, description, usage_purpose, route_role, allowed_operations, horse_handling_capability, quarantine_requirements, status, is_demo, reference_source, latitude, longitude, address, capacity)
VALUES ('b2000000-0000-0000-0000-000000000034', 'LOC-REST-HIGHWAY-DEMO', N'Trạm Nghỉ Dành cho Xe Vận chuyển Ngựa (DEMO)', 'Expressway Dedicated Equine Transport Rest Stop (DEMO)', 'REST_STOP', N'Việt Nam', 'VNM', N'Đồng Nai', N'[DEMO - Trạm dừng nghỉ mô phỏng] Điểm dừng đỗ kỹ thuật trên tuyến cao tốc; có mái che làm mát, nguồn nước sạch dồi dào và khu xả rửa tiêu độc.', N'Trạm nghỉ bắt buộc sau mỗi 4 giờ lái xe theo quy định phúc lợi động vật quốc tế; kiểm tra ngựa và cho uống nước.', 'REST_STOP', N'Cho ngựa uống nước sạch bổ sung chất điện giải, Kiểm tra nhiệt độ khoang xe, Dọn vệ sinh phân và rải thêm rơm mới, Nghỉ ngơi cho tài xế', 'VERIFIED', N'Đảm bảo quy chuẩn phúc lợi động vật trong quá trình vận chuyển (IATA LAR / EC 1/2005)', 'DEMO', 1, N'Quy chuẩn dừng nghỉ an toàn giao thông đường bộ cho xe chở động vật sống (DEMO)', 10.950000, 107.020000, N'Trạm dịch vụ Km 42 Cao tốc Long Thành - Dầu Giây (DEMO)', 8);
GO
