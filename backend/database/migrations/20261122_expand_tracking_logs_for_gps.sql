-- ============================================================================
-- EQUIDELI - PHASE 4: EXPAND TRACKING_LOGS FOR AUTOMATIC GPS & MANUAL FALLBACK
-- ============================================================================
-- Thêm các trường dữ liệu đo đạc GPS và chống trùng lặp dữ liệu vào dbo.tracking_logs.
-- Idempotent: có thể chạy lại nhiều lần an toàn, không làm mất lịch sử tracking cũ.
-- ============================================================================

-- 1. Bổ sung cột leg_id (liên kết với RouteLeg trong Phase 3)
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'leg_id'
)
BEGIN
    ALTER TABLE dbo.tracking_logs ADD leg_id UNIQUEIDENTIFIER NULL;
END;

-- 2. Bổ sung cột source: 'GPS' hoặc 'MANUAL' (mặc định cho các bản ghi cũ là 'MANUAL')
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'source'
)
BEGIN
    ALTER TABLE dbo.tracking_logs ADD source VARCHAR(20) NOT NULL CONSTRAINT DF_tracking_logs_source DEFAULT 'MANUAL';
END;

-- 3. Bổ sung cột accuracy_meters: Độ chính xác bán kính GPS tính bằng mét
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'accuracy_meters'
)
BEGIN
    ALTER TABLE dbo.tracking_logs ADD accuracy_meters DECIMAL(10, 2) NULL;
END;

-- 4. Bổ sung cột speed_mps: Vận tốc di chuyển tính bằng mét/giây (nếu thiết bị cung cấp)
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'speed_mps'
)
BEGIN
    ALTER TABLE dbo.tracking_logs ADD speed_mps DECIMAL(10, 2) NULL;
END;

-- 5. Bổ sung cột heading_degrees: Hướng di chuyển từ 0 đến 360 độ (nếu thiết bị cung cấp)
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'heading_degrees'
)
BEGIN
    ALTER TABLE dbo.tracking_logs ADD heading_degrees DECIMAL(6, 2) NULL;
END;

-- 6. Bổ sung cột device_recorded_at: Thời điểm cảm biến GPS trên thiết bị ghi nhận
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'device_recorded_at'
)
BEGIN
    ALTER TABLE dbo.tracking_logs ADD device_recorded_at DATETIME2 NULL;
END;

-- 7. Bổ sung cột server_received_at: Thời điểm máy chủ Backend nhận và lưu bản ghi
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'server_received_at'
)
BEGIN
    ALTER TABLE dbo.tracking_logs ADD server_received_at DATETIME2 NOT NULL CONSTRAINT DF_tracking_logs_server_received_at DEFAULT SYSUTCDATETIME();
END;

-- 8. Bổ sung cột client_event_id: Khóa định danh UUID duy nhất từ client để chống gửi trùng
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'client_event_id'
)
BEGIN
    ALTER TABLE dbo.tracking_logs ADD client_event_id VARCHAR(100) NULL;
END;

-- 9. Tạo filtered unique index trên client_event_id để đảm bảo tính Idempotent cho từng event
IF NOT EXISTS (
    SELECT * FROM sys.indexes 
    WHERE name = 'UX_tracking_logs_client_event_id' AND object_id = OBJECT_ID('dbo.tracking_logs')
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX UX_tracking_logs_client_event_id
    ON dbo.tracking_logs(client_event_id)
    WHERE client_event_id IS NOT NULL;
END;

-- 10. Tạo index tối ưu hóa truy vấn lịch sử mốc thời gian theo kế hoạch
IF NOT EXISTS (
    SELECT * FROM sys.indexes 
    WHERE name = 'IX_tracking_logs_plan_reported' AND object_id = OBJECT_ID('dbo.tracking_logs')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_tracking_logs_plan_reported
    ON dbo.tracking_logs(plan_id, reported_at DESC);
END;

-- 11. Tạo index tối ưu hóa truy vấn theo chặng RouteLeg
IF NOT EXISTS (
    SELECT * FROM sys.indexes 
    WHERE name = 'IX_tracking_logs_leg_id' AND object_id = OBJECT_ID('dbo.tracking_logs')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_tracking_logs_leg_id
    ON dbo.tracking_logs(leg_id)
    WHERE leg_id IS NOT NULL;
END;
