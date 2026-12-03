-- ============================================================================
-- Migration: 20261122_create_route_legs_table.sql
-- Equideli Phase 3: Multimodal Route Planning (Đa phương thức ROAD / AIR / SEA / TRANSFER)
-- Tạo bảng dbo.route_legs và liên kết leg_id vào dbo.route_stops
-- Hoàn toàn Idempotent, không drop table, không xóa dữ liệu cũ
-- ============================================================================

IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'route_legs' AND schema_id = SCHEMA_ID('dbo'))
BEGIN
    CREATE TABLE dbo.route_legs (
        leg_id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_route_legs PRIMARY KEY DEFAULT NEWID(),
        plan_id UNIQUEIDENTIFIER NOT NULL CONSTRAINT FK_route_legs_plan REFERENCES dbo.transport_plans(plan_id),
        sequence_no INT NOT NULL,
        transport_mode VARCHAR(20) NOT NULL CONSTRAINT CK_route_legs_mode CHECK (transport_mode IN ('ROAD', 'AIR', 'SEA', 'TRANSFER')),
        origin_location_id UNIQUEIDENTIFIER NULL CONSTRAINT FK_route_legs_origin REFERENCES dbo.locations(location_id),
        destination_location_id UNIQUEIDENTIFIER NULL CONSTRAINT FK_route_legs_dest REFERENCES dbo.locations(location_id),
        status VARCHAR(50) NOT NULL DEFAULT 'PLANNED' CONSTRAINT CK_route_legs_status CHECK (status IN ('DRAFT', 'PLANNED', 'IN_PROGRESS', 'ARRIVED', 'TRANSFER_PENDING', 'TRANSFERRED', 'COMPLETED', 'DELAYED', 'CANCELLED')),
        carrier_name NVARCHAR(150) NULL,
        vehicle_id UNIQUEIDENTIFIER NULL,
        flight_number VARCHAR(50) NULL,
        airline_name NVARCHAR(100) NULL,
        air_waybill_number VARCHAR(50) NULL,
        vessel_name NVARCHAR(100) NULL,
        voyage_number VARCHAR(50) NULL,
        bill_of_lading VARCHAR(50) NULL,
        planned_departure DATETIME2 NULL,
        planned_arrival DATETIME2 NULL,
        actual_departure DATETIME2 NULL,
        actual_arrival DATETIME2 NULL,
        distance_km DECIMAL(10, 2) NULL,
        duration_text NVARCHAR(100) NULL,
        encoded_polyline VARCHAR(MAX) NULL,
        handover_person_out NVARCHAR(100) NULL,
        handover_person_in NVARCHAR(100) NULL,
        previous_mode VARCHAR(20) NULL,
        next_mode VARCHAR(20) NULL,
        handover_status VARCHAR(50) NULL,
        notes NVARCHAR(MAX) NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );

    CREATE INDEX IX_route_legs_plan_id ON dbo.route_legs(plan_id, sequence_no);
END;

-- Bổ sung cột leg_id vào dbo.route_stops nếu chưa có
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID('dbo.route_stops') AND name = 'leg_id'
)
BEGIN
    ALTER TABLE dbo.route_stops ADD leg_id UNIQUEIDENTIFIER NULL;
END;
