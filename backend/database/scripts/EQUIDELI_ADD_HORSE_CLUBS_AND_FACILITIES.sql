-- ============================================================================
-- EQUIDELI – CROSS-BORDER RACEHORSE TRANSPORT MANAGEMENT SYSTEM
-- SCRIPT: BỔ SUNG CÂU LẠC BỘ NGỰA, TRUNG TÂM HUẤN LUYỆN VÀ CƠ SỞ KIỂM DỊCH
-- TẠI 6 THỊ TRƯỜNG – TỐI ƯU TUYẾN ROAD + AIR + ROAD
-- File: backend/database/scripts/EQUIDELI_ADD_HORSE_CLUBS_AND_FACILITIES.sql
-- ============================================================================
-- NGUYÊN TẮC QUẢN LÝ & AN TOÀN TUYỆT ĐỐI:
-- 1. BẢO TOÀN NGUYÊN VẸN 28 CORE LOCATIONS:
--    - Không xóa, không đổi mã, không đổi ID, không tạo bản sao của 28 địa điểm cốt lõi.
-- 2. ĐỊA ĐIỂM BỔ SUNG CÓ LOCATION_CODE DUY NHẤT:
--    - Việt Nam: VN-DAINAM-RC, VN-HANOI-HRC, VN-NOI-BAI-QCP, VN-SGN-QCP
--    - Nhật Bản: JP-MIHO-TC, JP-RITTO-TC, JP-TOKYO-INTL-STABLE, JP-NRT-AQS
--    - Hàn Quốc: KR-JEJU-STUD, KR-ICN-APQA
--    - Malaysia: MY-KLIA-Q, MY-STC-EQUEST, MY-BATU-MAUNG-Q (Tạm ngừng)
--    - Thái Lan: TH-THAI-POLO-EC, TH-EQ-PARADICE-Q (Chờ xác minh tọa độ)
-- 3. LIÊN KẾT CƠ SỞ TRONG KHUÔN VIÊN (SUB-FACILITY):
--    - Bổ sung cột parent_location_id trỏ về địa điểm cha (sân bay / trường đua)
--      để tránh tạo marker trùng lặp tọa độ trên bản đồ.
-- 4. BẢO TOÀN DỮ LIỆU:
--    - 16 Users trong dbo.users
--    - 13 Horses trong dbo.horses
--    - 8 Roles trong dbo.roles
--    - Toàn bộ Transport Requests & Plans hiện có
-- 5. CƠ CHẾ 2 CHẾ ĐỘ THỰC THI:
--    - Mặc định: @ApplyChanges = 0 (PREVIEW an toàn - chỉ xem thống kê)
--    - Thực thi: @ApplyChanges = 1 (APPLY trong TRANSACTION an toàn)
-- ============================================================================

USE HorseTransportManagementDB;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;

-- ============================================================================
-- CẤU HÌNH CHẾ ĐỘ THỰC THI (0: PREVIEW AN TOÀN | 1: APPLY THỰC THI)
-- ============================================================================
DECLARE @ApplyChanges BIT = 0;

PRINT '============================================================================';
PRINT 'EQUIDELI: BỔ SUNG CÂU LẠC BỘ, TRUNG TÂM HUẤN LUYỆN & CƠ SỞ KIỂM DỊCH';
PRINT 'Chế độ: ' + CASE WHEN @ApplyChanges = 1 THEN '>>> APPLY MODE (ĐANG ÁP DỤNG THAY ĐỔI VÀO DATABASE) <<<' ELSE '>>> PREVIEW MODE (CHỈ KIỂM TRA & XEM TRƯỚC - TUYỆT ĐỐI AN TOÀN) <<<' END;
PRINT 'Thời điểm: ' + CONVERT(VARCHAR(30), GETDATE(), 120);
PRINT '============================================================================';

-- Bảng tạm chứa danh sách 15 địa điểm bổ sung
IF OBJECT_ID('tempdb..#SupplementalLocations') IS NOT NULL DROP TABLE #SupplementalLocations;
CREATE TABLE #SupplementalLocations (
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
    capacity INT,
    contact_info NVARCHAR(MAX),
    description NVARCHAR(MAX),
    usage_purpose NVARCHAR(MAX),
    route_role VARCHAR(50),
    allowed_operations NVARCHAR(MAX),
    horse_handling_capability VARCHAR(50),
    quarantine_requirements NVARCHAR(MAX),
    status VARCHAR(50),
    is_core_catalog BIT,
    reference_source NVARCHAR(500),
    parent_location_code VARCHAR(50) NULL
);

INSERT INTO #SupplementalLocations (
    location_code, name, name_en, type, country_code, country, city, address,
    latitude, longitude, capacity, contact_info, description, usage_purpose,
    route_role, allowed_operations, horse_handling_capability, quarantine_requirements,
    status, is_core_catalog, reference_source, parent_location_code
) VALUES
-- ----------------------------------------------------------------------------
-- 1. VIỆT NAM (VNM)
-- ----------------------------------------------------------------------------
(
    'VN-DAINAM-RC',
    N'Trường đua Đại Nam', N'Dai Nam Racecourse',
    'RACECOURSE', 'VNM', N'Việt Nam', N'Thủ Dầu Một, Bình Dương',
    N'1765A Đại lộ Bình Dương, phường Hiệp An, TP. Thủ Dầu Một, Bình Dương, Việt Nam',
    11.029800, 106.634600, 50,
    N'Hotline: 1900 633 929 - Email: info@khudulichdainam.vn',
    N'Trường đua phức hợp đạt tiêu chuẩn quốc tế có đường đua ngựa, đua chó và motor. Hoạt động đua ngựa tổ chức theo sự kiện.',
    N'Điểm xuất phát/đích vận chuyển ngựa khi có xác nhận ngựa thực sự đang lưu trú tại cơ sở.',
    'START_DESTINATION', N'Lưu chuồng, bốc dỡ xe chuyên dụng, tập luyện',
    'UNVERIFIED', N'Giấy chứng nhận tiêm phòng cúm ngựa, kiểm dịch nội địa',
    'ACTIVE', 1, N'Khu du lịch Đại Nam: https://khudulichdainam.vn/',
    NULL
),
(
    'VN-HANOI-HRC',
    N'Câu lạc bộ cưỡi ngựa Hà Nội', N'Hanoi Horse Riding Club',
    'HORSE_CLUB', 'VNM', N'Việt Nam', N'Hà Nội',
    N'KĐT HUD Vân Canh, Vân Canh, Hoài Đức, Hà Nội, Việt Nam',
    21.026400, 105.727500, 20,
    N'Điện thoại: 0904 092 827 - Email: hanoihorse@gmail.com',
    N'Cơ sở dạy cưỡi ngựa thể thao và giải trí tại Hà Nội. Chưa có đủ bằng chứng chuyên môn lưu giữ hoặc huấn luyện ngựa đua Thoroughbred quy mô lớn.',
    N'Điểm xuất phát hoặc tiếp nhận ngựa cưỡi/ngựa đua khi đã xác minh điều kiện chuồng trại và phương tiện tiếp cận.',
    'START_DESTINATION', N'Lưu giữ ngựa thể thao, bốc dỡ xe tải nhỏ',
    'UNVERIFIED', N'Yêu cầu xác minh chuồng và năng lực tiếp nhận trước khi lập hành trình',
    'ACTIVE', 1, N'Danh bạ doanh nghiệp Hà Nội & Hanoi Horse Riding Club',
    NULL
),
(
    'VN-NOI-BAI-QCP',
    N'Điểm kiểm dịch động vật sân bay Nội Bài', N'Noi Bai Animal Quarantine Checkpoint',
    'QUARANTINE_CHECKPOINT', 'VNM', N'Việt Nam', N'Hà Nội',
    N'Khu vực kiểm dịch động vật, Ga hàng hóa Quốc tế Nội Bài, Phú Minh, Sóc Sơn, Hà Nội, Việt Nam',
    21.221200, 105.807200, NULL,
    N'Chi cục Thú y Vùng I: 024 3868 6428',
    N'Điểm kiểm tra giấy tờ, hồ sơ thú y và niêm phong kiểm dịch tại cửa khẩu hàng không sân bay Nội Bài. Không phải trại lưu giữ ngựa có chuồng cách ly dài hạn.',
    N'Điểm kiểm tra kiểm dịch bắt buộc trên tuyến quốc tế.',
    'INTERMEDIATE', N'Kiểm tra lâm sàng, kiểm tra hồ sơ, thông quan động vật sống',
    'VERIFIED', N'Chứng chỉ kiểm dịch thú y quốc tế, CITES nếu có',
    'ACTIVE', 1, N'Cục Thú y Việt Nam: https://cucthuy.gov.vn/',
    'VN-HAN'
),
(
    'VN-SGN-QCP',
    N'Điểm kiểm dịch động vật sân bay Tân Sơn Nhất', N'Tan Son Nhat Animal Quarantine Checkpoint',
    'QUARANTINE_CHECKPOINT', 'VNM', N'Việt Nam', N'Hồ Chí Minh',
    N'Khu vực kiểm dịch động vật, Kho hàng hóa Sân bay Tân Sơn Nhất, Phường 2, Tân Bình, TP. Hồ Chí Minh, Việt Nam',
    10.818800, 106.651800, NULL,
    N'Chi cục Thú y Vùng VI: 028 3855 0687',
    N'Điểm kiểm tra giấy tờ và kiểm dịch cửa khẩu tại sân bay Tân Sơn Nhất. Không coi là trại có chuồng lưu giữ cách ly ngựa.',
    N'Điểm kiểm tra kiểm dịch bắt buộc trên tuyến quốc tế.',
    'INTERMEDIATE', N'Kiểm tra hồ sơ thú y, kiểm tra chip, niêm phong kiểm dịch',
    'VERIFIED', N'Chứng chỉ kiểm dịch quốc tế, FEI passport',
    'ACTIVE', 1, N'Cục Thú y Việt Nam: https://cucthuy.gov.vn/',
    'VN-SGN'
),

-- ----------------------------------------------------------------------------
-- 2. NHẬT BẢN (JPN)
-- ----------------------------------------------------------------------------
(
    'JP-MIHO-TC',
    N'Trung tâm Huấn luyện Ngựa đua Miho (JRA)', N'JRA Miho Training Center',
    'TRAINING_CENTER', 'JPN', N'Nhật Bản', N'Inashiki-gun, Ibaraki',
    N'2500-2 Oaza-Mikoma, Miho-mura, Inashiki-gun, Ibaraki Prefecture 300-0493, Japan',
    36.002800, 140.354700, 2000,
    N'Tel: +81 29-885-2111',
    N'Đại trung tâm huấn luyện ngựa đua lớn nhất miền Đông Nhật Bản trực thuộc Hiệp hội Đua ngựa Nhật Bản (JRA). Sức chứa ~2.000 ngựa đua Thoroughbred với đầy đủ bệnh viện thú y, đường chạy và chuồng hiện đại.',
    N'Điểm xuất phát lý tưởng khi ngựa hoàn thành huấn luyện xuất cảnh hoặc điểm đến tiếp nhận ngựa đua quốc tế.',
    'START_DESTINATION', N'Lưu chuồng dài hạn, huấn luyện, điều trị thú y, xuất cảnh',
    'VERIFIED', N'JRA Equine Health Protocol, MAFF Animal Health Certificate',
    'ACTIVE', 1, N'Japan Racing Association: https://www.jra.go.jp/facilities/tc/miho/',
    NULL
),
(
    'JP-RITTO-TC',
    N'Trung tâm Huấn luyện Ngựa đua Ritto (JRA)', N'JRA Ritto Training Center',
    'TRAINING_CENTER', 'JPN', N'Nhật Bản', N'Ritto, Shiga',
    N'1028 Misono, Ritto City, Shiga Prefecture 520-3085, Japan',
    35.006900, 136.012500, 2312,
    N'Tel: +81 77-558-0101',
    N'Đại trung tâm huấn luyện ngựa đua miền Tây Nhật Bản trực thuộc JRA. Sức chứa công bố 2.312 ngựa đua với bể bơi ngựa, bệnh viện chuyên khoa và chuồng cách ly.',
    N'Điểm xuất phát hoặc đích đến tại vùng Kansai / Chubu.',
    'START_DESTINATION', N'Lưu chuồng, huấn luyện, chăm sóc y tế, xuất cảnh',
    'VERIFIED', N'JRA Equine Health Protocol, MAFF Animal Health Certificate',
    'ACTIVE', 1, N'Japan Racing Association: https://www.jra.go.jp/facilities/tc/rittou/',
    NULL
),
(
    'JP-TOKYO-INTL-STABLE',
    N'Khu chuồng cách ly quốc tế Tokyo Racecourse', N'Tokyo Racecourse International Stable',
    'EQUINE_STABLE', 'JPN', N'Nhật Bản', N'Fuchu, Tokyo',
    N'Trong khuôn viên Tokyo Racecourse, 1-1 Hiyoshicho, Fuchu, Tokyo 183-0024, Japan',
    35.662800, 139.485300, 12,
    N'JRA International Racing Department: https://japanracing.jp/',
    N'Cơ sở chuồng cách ly kiểm dịch quốc tế chuyên biệt gồm 6 khu chuồng độc lập (mỗi khu 2 ngựa, tối đa 12 con), có paddock cỏ riêng và điều hòa nhiệt độ.',
    N'Điểm cách ly kiểm dịch nhập khẩu và lưu trú ngựa thi đấu quốc tế (Japan Cup) ngay trong khuôn viên Tokyo Racecourse.',
    'START_INTERMEDIATE_DESTINATION', N'Cách ly kiểm dịch, chăm sóc y tế, chuẩn bị thi đấu',
    'VERIFIED', N'MAFF Import Quarantine Stables Approval',
    'ACTIVE', 1, N'JRA Quarantine Rules: https://japanracing.jp/en/horsemen/rule/quarantine.html',
    'JP-RACE-TOKYO'
),
(
    'JP-NRT-AQS',
    N'Cơ sở kiểm dịch động vật Narita (MAFF)', N'Narita Animal Quarantine Service',
    'QUARANTINE_CHECKPOINT', 'JPN', N'Nhật Bản', N'Narita, Chiba',
    N'254-1 Aza-nishihara, Oaza-tennami, Sanrizuka, Narita-city, Chiba, Japan',
    35.753300, 140.384700, NULL,
    N'MAFF Narita Airport Branch: +81 476-32-6664',
    N'Cơ sở kiểm tra kiểm dịch xuất nhập khẩu động vật thuộc Bộ Nông Lâm Thủy sản Nhật Bản (MAFF) tại sân bay Narita. Thực hiện kiểm tra hồ sơ và thủ tục kiểm dịch.',
    N'Điểm kiểm tra kiểm dịch bắt buộc khi xuất/nhập khẩu ngựa qua sân bay Narita.',
    'INTERMEDIATE', N'Kiểm tra giấy chứng nhận sức khỏe, đối soát vi mạch, lấy mẫu máu',
    'VERIFIED', N'MAFF Animal Quarantine Service Regulations',
    'ACTIVE', 1, N'MAFF Animal Quarantine Service: https://www.maff.go.jp/aqs/',
    'JP-NRT'
),

-- ----------------------------------------------------------------------------
-- 3. HÀN QUỐC (KOR)
-- ----------------------------------------------------------------------------
(
    'KR-JEJU-STUD',
    N'Trang trại giống & Trung tâm Huấn luyện Ngựa Jeju (KRA)', N'KRA Jeju Stud Farm & Training Center',
    'TRAINING_CENTER', 'KOR', N'Hàn Quốc', N'Jeju-si, Jeju-do',
    N'1660 Namjo-ro, Jocheon-eup, Jeju-si, Jeju-do 63346, Republic of Korea',
    33.416990, 126.681465, 500,
    N'Tel: +82 64-780-0131 - Web: https://park.kra.co.kr/cms/tour/jeju/jeju',
    N'Tổ hợp nhân giống và huấn luyện ngựa lớn nhất Hàn Quốc của KRA diện tích 2.151.000 m², 14 tòa nhà chuồng, 500 stalls, bể bơi ngựa và cơ sở hỗ trợ kỹ thuật cao.',
    N'Điểm xuất phát/đích chính yếu cho ngựa đua sinh sản và huấn luyện tại đảo Jeju.',
    'START_DESTINATION', N'Nhân giống, nuôi dưỡng, lưu chuồng, huấn luyện, xuất nhập',
    'VERIFIED', N'KRA Stud Book Certification, APQA Animal Quarantine Certificate',
    'ACTIVE', 1, N'Korea Racing Authority: https://park.kra.co.kr/',
    NULL
),
(
    'KR-ICN-APQA',
    N'Điểm kiểm dịch động vật sân bay Incheon (APQA)', N'Incheon Airport Animal Quarantine Office',
    'QUARANTINE_CHECKPOINT', 'KOR', N'Hàn Quốc', N'Jung-gu, Incheon',
    N'Khu hàng hóa sân bay Incheon T1 & T2, 272 Gonghang-ro, Jung-gu, Incheon, Republic of Korea',
    37.460200, 126.440700, NULL,
    N'APQA Incheon Airport Office: +82 32-740-2660',
    N'Văn phòng kiểm dịch động thực vật tại sân bay quốc tế Incheon thuộc APQA. Kiểm tra thủ tục kiểm dịch, niêm phong và giấy phép nhập cảnh.',
    N'Điểm kiểm tra kiểm dịch hàng không quốc tế tại cửa ngõ Seoul.',
    'INTERMEDIATE', N'Kiểm tra giấy tờ kiểm dịch, kiểm tra nhiệt độ lâm sàng',
    'VERIFIED', N'APQA Korea Quarantine Standards',
    'ACTIVE', 1, N'Animal and Plant Quarantine Agency: https://www.qia.go.kr/',
    'KR-ICN'
),

-- ----------------------------------------------------------------------------
-- 4. MALAYSIA (MYS)
-- ----------------------------------------------------------------------------
(
    'MY-KLIA-Q',
    N'Trạm kiểm dịch động vật KLIA (MAQIS)', N'MAQIS KLIA Quarantine Station',
    'QUARANTINE_FACILITY', 'MYS', N'Malaysia', N'Sepang, Selangor',
    N'Jalan Pekeliling 4, Zon Selatan, 64000 KLIA, Sepang, Selangor, Malaysia',
    2.738000, 101.701000, 96,
    N'MAQIS Hotline: +60 3-8870 4030',
    N'Trạm kiểm dịch động vật chính thức của Cơ quan Kiểm dịch Malaysia (MAQIS) tại sân bay KLIA với 4 dãy chuồng cách ly đạt chuẩn, sức chứa 96 con ngựa.',
    N'Cơ sở cách ly kiểm dịch nhập khẩu và xuất khẩu động vật sống tại cửa khẩu hàng không Malaysia.',
    'START_INTERMEDIATE_DESTINATION', N'Cách ly kiểm dịch 14-30 ngày, chăm sóc y tế, xuất cảnh',
    'VERIFIED', N'MAQIS Equine Import/Export Quarantine Protocol',
    'ACTIVE', 1, N'Malaysian Quarantine and Inspection Services: https://www.maqis.gov.my/',
    'MY-KUL'
),
(
    'MY-STC-EQUEST',
    N'Trung tâm Thể thao & Cưỡi ngựa Selangor Turf Club', N'STC Equestrian & Sports Centre',
    'HORSE_CLUB', 'MYS', N'Malaysia', N'Kuala Lumpur',
    N'Jalan Sungai Besi, 57100 Kuala Lumpur, Malaysia',
    3.047000, 101.711000, 60,
    N'EAM Affiliate: https://eam.my/clubs/ - STC: +60 3-9619 1111',
    N'Trung tâm thể thao cưỡi ngựa liên kết thuộc Câu lạc bộ Đua ngựa Selangor (Selangor Turf Club), nằm tại khu vực Sungai Besi, phục vụ cưỡi ngựa nghệ thuật và vượt rào.',
    N'Điểm xuất phát/đích cho ngựa thể thao và ngựa đua lưu chuồng tại STC.',
    'START_DESTINATION', N'Lưu chuồng, tập luyện cưỡi ngựa thể thao, bốc dỡ',
    'UNVERIFIED', N'Cần xác minh chuồng và năng lực tiếp nhận xe vận chuyển lớn',
    'ACTIVE', 1, N'Equestrian Association of Malaysia: https://eam.my/',
    'MY-RACE-SELANGOR'
),
(
    'MY-BATU-MAUNG-Q',
    N'Trạm kiểm dịch động vật Batu Maung (MAQIS) – Tạm ngừng', N'MAQIS Batu Maung Quarantine Station (Suspended)',
    'QUARANTINE_FACILITY', 'MYS', N'Malaysia', N'Batu Maung, Pulau Pinang',
    N'Batu Maung, 11960 Bayan Lepas, Pulau Pinang, Malaysia',
    5.283000, 100.285000, 17,
    N'MAQIS Penang: +60 4-626 5000',
    N'Trạm kiểm dịch của MAQIS có 17 chuồng ngựa tại Penang. Đã có thông báo đóng cửa tạm thời từ ngày 01/02/2025 để nâng cấp hạ tầng.',
    N'Lưu trữ hồ sơ tham khảo. Tuyệt đối KHÔNG đưa vào thuật toán định tuyến hay cho phép lựa chọn kiểm dịch đang hoạt động cho đến khi có thông báo mở lại.',
    'INTERMEDIATE', N'Tạm ngừng tiếp nhận hoạt động',
    'SUSPENDED_TEMPORARILY', N'Cơ sở đang nâng cấp đóng cửa',
    'SUSPENDED_TEMPORARILY', 0, N'Thông báo chính thức MAQIS về đóng cửa tạm thời trạm Batu Maung',
    NULL
),

-- ----------------------------------------------------------------------------
-- 5. THÁI LAN (THA)
-- ----------------------------------------------------------------------------
(
    'TH-THAI-POLO-EC',
    N'Câu lạc bộ Polo & Cưỡi ngựa Thái Lan', N'Thai Polo & Equestrian Club',
    'HORSE_CLUB', 'THA', N'Thái Lan', N'Banglamung, Chonburi',
    N'111 Polo Drive, Moo 9 Pong, Banglamung, Chonburi 20150, Thailand',
    12.891300, 100.993400, 150,
    N'Website: https://www.thai-polo-club.com/ - Tel: +66 81 659 8655',
    N'Câu lạc bộ cưỡi ngựa và polo đẳng cấp quốc tế tại Pattaya / Chonburi. Có khu chuồng tiêu chuẩn cao, phòng khám thú y, và 3 khu chuồng cách ly kiểm dịch đạt chuẩn SEA Games 2025.',
    N'Điểm xuất phát, điểm đến và cơ sở cách ly kiểm dịch ngựa hợp lệ trên hành lang di chuyển phía Đông Thái Lan.',
    'START_INTERMEDIATE_DESTINATION', N'Lưu chuồng, kiểm dịch, điều trị thú y, thi đấu polo',
    'VERIFIED', N'DLD Thailand Equine Quarantine Approval & SEA Games 2025 Technical Handbook',
    'ACTIVE', 1, N'Thai Polo & Equestrian Club: https://www.thai-polo-club.com/',
    NULL
),
(
    'TH-EQ-PARADICE-Q',
    N'Cơ sở cách ly kiểm dịch ngựa Equestrian Paradice', N'Equestrian Paradice – Quarantine Facility',
    'QUARANTINE_FACILITY', 'THA', N'Thái Lan', N'Khu vực Samut Prakan / Chonburi',
    N'Khu vực trong phạm vi 1 giờ di chuyển từ Suvarnabhumi Airport, Thái Lan',
    NULL, NULL, 30,
    N'Website: https://www.equestrianparadice.net/quarantine-facility',
    N'Cơ sở cách ly tư nhân được chứng nhận tại Thái Lan có kinh nghiệm chăm sóc hơn 100 ngựa, có chuồng riêng, bedding và arena. Tuy nhiên nguồn công khai chưa công bố số nhà và tọa độ chính xác.',
    N'Địa điểm ghi nhận chờ xác minh. KHÔNG đưa vào thuật toán định tuyến thực tế cho đến khi đơn vị vận hành cung cấp tọa độ và địa chỉ chi tiết.',
    'INTERMEDIATE', N'Chờ xác minh địa chỉ và giấy phép kiểm dịch hiện hành',
    'PENDING_LOCATION_VERIFICATION', N'Cần xác minh chứng chỉ DLD hiện hành',
    'PENDING_LOCATION_VERIFICATION', 0, N'Equestrian Paradice: https://www.equestrianparadice.net/',
    NULL
);

-- ============================================================================
-- PHẦN 1: CHẾ ĐỘ PREVIEW (@ApplyChanges = 0)
-- ============================================================================
IF @ApplyChanges = 0
BEGIN
    PRINT '';
    PRINT '--- [BÁO CÁO PREVIEW: THỐNG KÊ 15 ĐỊA ĐIỂM BỔ SUNG SẼ ĐƯỢC UPSERT] ---';
    PRINT '• Tổng số địa điểm bổ sung: 15 địa điểm';
    PRINT '  - Việt Nam (VNM): 4 (Đại Nam, CLB Cưỡi ngựa Hà Nội, Checkpoint Nội Bài, Checkpoint Tân Sơn Nhất)';
    PRINT '  - Nhật Bản (JPN): 4 (Miho TC, Ritto TC, Tokyo Intl Stable, Checkpoint Narita AQS)';
    PRINT '  - Hàn Quốc (KOR): 2 (Jeju Stud Farm, Checkpoint Incheon APQA)';
    PRINT '  - Malaysia (MYS): 3 (KLIA Quarantine, STC Equestrian, Batu Maung [Tạm ngừng])';
    PRINT '  - Thái Lan (THA): 2 (Thai Polo & Equestrian Club, Equestrian Paradice [Chờ xác minh])';
    PRINT '• Số địa điểm CỐT LÕI (Core 28) hiện tại: ' + CAST((SELECT COUNT(*) FROM dbo.locations WHERE is_core_catalog = 1) AS VARCHAR(10)) + ' (BẢO TOÀN 100%)';
    PRINT '• Số tài khoản người dùng hiện tại:      ' + CAST((SELECT COUNT(*) FROM dbo.users) AS VARCHAR(10)) + ' (BẢO TOÀN 100%)';
    PRINT '• Số hồ sơ cá thể ngựa hiện tại:         ' + CAST((SELECT COUNT(*) FROM dbo.horses) AS VARCHAR(10)) + ' (BẢO TOÀN 100%)';

    PRINT '';
    PRINT '--- [DANH SÁCH CHI TIẾT 15 ĐỊA ĐIỂM SẼ ĐƯỢC BỔ SUNG / ĐỒNG BỘ] ---';
    SELECT 
        s.location_code AS [Mã địa điểm],
        s.name AS [Tên địa điểm],
        s.type AS [Loại],
        s.country_code AS [Mã QG],
        s.city AS [Thành phố],
        s.horse_handling_capability AS [Khả năng chở ngựa],
        s.status AS [Trạng thái],
        s.is_core_catalog AS [Đưa vào tuyến],
        CASE 
            WHEN s.parent_location_code IS NOT NULL THEN N'Cơ sở phụ gắn với ' + s.parent_location_code
            ELSE N'Địa điểm độc lập'
        END AS [Cấu trúc liên kết]
    FROM #SupplementalLocations s
    ORDER BY s.country_code, s.type, s.location_code;

    PRINT '';
    PRINT '>>> KẾT THÚC PREVIEW. Không có dữ liệu nào bị thay đổi.';
    PRINT '>>> Để áp dụng, hãy sửa DECLARE @ApplyChanges BIT = 1; và bấm F5 (Execute) trong SSMS.';
    RETURN;
END;

-- ============================================================================
-- PHẦN 2: CHẾ ĐỘ APPLY (@ApplyChanges = 1) - THỰC THI TRONG TRANSACTION
-- ============================================================================
BEGIN TRY
    BEGIN TRANSACTION;

    PRINT '';
    PRINT '============================================================================';
    PRINT 'ĐANG BẮT ĐẦU ÁP DỤNG THAY ĐỔI VÀO DATABASE TRONG TRANSACTION...';
    PRINT '============================================================================';

    -- 1. Bổ sung cột parent_location_id vào dbo.locations nếu chưa có
    IF NOT EXISTS (
        SELECT 1 FROM sys.columns 
        WHERE object_id = OBJECT_ID('dbo.locations') AND name = 'parent_location_id'
    )
    BEGIN
        ALTER TABLE dbo.locations ADD parent_location_id UNIQUEIDENTIFIER NULL;
        ALTER TABLE dbo.locations ADD CONSTRAINT FK_locations_parent 
            FOREIGN KEY (parent_location_id) REFERENCES dbo.locations (location_id);
        PRINT '✓ Đã bổ sung cột parent_location_id và khóa ngoại tự tham chiếu vào dbo.locations.';
    END;

    -- 2. Đồng bộ các địa điểm đã tồn tại (nếu có bản ghi cũ có cùng location_code)
    UPDATE l
    SET 
        l.name = s.name,
        l.name_en = s.name_en,
        l.type = s.type,
        l.country_code = s.country_code,
        l.country = s.country,
        l.city = s.city,
        l.address = s.address,
        l.latitude = s.latitude,
        l.longitude = s.longitude,
        l.capacity = s.capacity,
        l.contact_info = s.contact_info,
        l.description = s.description,
        l.usage_purpose = s.usage_purpose,
        l.route_role = s.route_role,
        l.allowed_operations = s.allowed_operations,
        l.horse_handling_capability = s.horse_handling_capability,
        l.quarantine_requirements = s.quarantine_requirements,
        l.status = s.status,
        l.is_core_catalog = s.is_core_catalog,
        l.reference_source = s.reference_source
    FROM dbo.locations l
    INNER JOIN #SupplementalLocations s ON l.location_code = s.location_code;

    DECLARE @UpdatedCount INT = @@ROWCOUNT;
    PRINT '✓ Đã đồng bộ thông tin cho ' + CAST(@UpdatedCount AS VARCHAR(10)) + ' địa điểm đã có sẵn trong database.';

    -- 3. Thêm mới các địa điểm bổ sung chưa có trong dbo.locations
    INSERT INTO dbo.locations (
        location_id, location_code, name, name_en, type,
        country_code, country, city, address, latitude, longitude,
        capacity, contact_info, description, usage_purpose,
        route_role, allowed_operations, horse_handling_capability,
        quarantine_requirements, status, is_demo, is_core_catalog,
        reference_source
    )
    SELECT 
        NEWID(), s.location_code, s.name, s.name_en, s.type,
        s.country_code, s.country, s.city, s.address, s.latitude, s.longitude,
        s.capacity, s.contact_info, s.description, s.usage_purpose,
        s.route_role, s.allowed_operations, s.horse_handling_capability,
        s.quarantine_requirements, s.status, 0, s.is_core_catalog,
        s.reference_source
    FROM #SupplementalLocations s
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.locations l WHERE l.location_code = s.location_code
    );

    DECLARE @InsertedCount INT = @@ROWCOUNT;
    PRINT '✓ Đã thêm mới ' + CAST(@InsertedCount AS VARCHAR(10)) + ' địa điểm mới vào dbo.locations.';

    -- 4. Cập nhật parent_location_id cho các cơ sở phụ nằm trong khuôn viên
    UPDATE child
    SET child.parent_location_id = parent.location_id
    FROM dbo.locations child
    INNER JOIN #SupplementalLocations s ON child.location_code = s.location_code
    INNER JOIN dbo.locations parent ON parent.location_code = s.parent_location_code
    WHERE s.parent_location_code IS NOT NULL;

    PRINT '✓ Đã liên kết khóa ngoại parent_location_id cho các cơ sở phụ nằm trong khuôn viên.';

    -- 5. KIỂM TRA BẢO TOÀN DỮ LIỆU BẮT BUỘC (ASSERTIONS)
    -- Kiểm tra 28 core locations vẫn còn nguyên
    DECLARE @Core28Count INT = (
        SELECT COUNT(*) FROM dbo.locations 
        WHERE location_code IN (
            'VN-DAD', 'VN-SGN', 'VN-HAN',
            'JP-NRT', 'JP-HND', 'JP-CENTRAIR', 'JP-KIX', 'JP-RACE-TOKYO', 'JP-RACE-NAKAYAMA', 'JP-RACE-KYOTO', 'JP-RACE-HANSHIN', 'JP-RACE-CHUKYO',
            'HK-HKG', 'HK-HKJC-Q', 'HK-SHA-TIN', 'HK-HAPPY-VALLEY',
            'KR-ICN', 'KR-PUS', 'KR-CJU', 'KR-RACE-SEOUL', 'KR-RACE-BUSAN', 'KR-RACE-JEJU',
            'MY-KUL', 'MY-RACE-SELANGOR', 'MY-RACE-PERAK',
            'TH-BKK', 'TH-QD-BKK', 'TH-RBSC'
        )
    );

    IF @Core28Count <> 28
    BEGIN
        THROW 60001, 'LỖI BẢO TOÀN: Phát hiện ít nhất một địa điểm trong 28 Core Locations bị thiếu! Hủy giao dịch.', 1;
    END;
    PRINT '✓ Kiểm tra 28 Core Locations: ĐẠT (Đủ 28/28 địa điểm cốt lõi).';

    -- Kiểm tra Users
    IF (SELECT COUNT(*) FROM dbo.users) <> 16
    BEGIN
        THROW 60002, 'LỖI BẢO TOÀN: Bảng users bị thay đổi số lượng bản ghi! Hủy giao dịch.', 1;
    END;
    PRINT '✓ Kiểm tra Users: ĐẠT (Bảo toàn 16 người dùng).';

    -- Kiểm tra Horses
    IF (SELECT COUNT(*) FROM dbo.horses) <> 13
    BEGIN
        THROW 60003, 'LỖI BẢO TOÀN: Bảng horses bị thay đổi số lượng bản ghi! Hủy giao dịch.', 1;
    END;
    PRINT '✓ Kiểm tra Horses: ĐẠT (Bảo toàn 13 cá thể ngựa).';

    -- COMMIT TRANSACTION
    COMMIT TRANSACTION;

    PRINT '';
    PRINT '============================================================================';
    PRINT '>>> THÀNH CÔNG RỰC RỠ: GIAO DỊCH ĐÃ ĐƯỢC COMMIT THÀNH CÔNG VÀO DATABASE! <<<';
    PRINT '============================================================================';
    PRINT '• Đã cập nhật/thêm ' + CAST(@InsertedCount + @UpdatedCount AS VARCHAR(10)) + ' cơ sở câu lạc bộ, trung tâm huấn luyện & kiểm dịch mới.';
    PRINT '• Đã liên kết parent_location_id cho các cơ sở con trong khuôn viên.';
    PRINT '• Bảo toàn 100% 28 Core Locations, 16 Users và 13 Horses.';
    PRINT '============================================================================';

    -- In bảng tổng hợp các địa điểm mới
    SELECT 
        l.location_code AS [Mã địa điểm],
        l.name AS [Tên tiếng Việt],
        l.type AS [Loại],
        l.country_code AS [Mã QG],
        l.city AS [Thành phố],
        l.horse_handling_capability AS [Năng lực],
        l.status AS [Trạng thái],
        l.is_core_catalog AS [Dùng trong tuyến],
        parent.location_code AS [Mã cơ sở cha]
    FROM dbo.locations l
    LEFT JOIN dbo.locations parent ON l.parent_location_id = parent.location_id
    WHERE l.location_code IN (SELECT location_code FROM #SupplementalLocations)
    ORDER BY l.country_code, l.type, l.location_code;

END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    PRINT '>>> LỖI PHÁT SINH TẠI GIAO DỊCH: ' + ERROR_MESSAGE();
    THROW;
END CATCH;
GO
