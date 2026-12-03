USE HorseTransportManagementDB;

-- 1. Mở rộng bảng transport_assets
IF COL_LENGTH('dbo.transport_assets', 'license_plate') IS NULL ALTER TABLE dbo.transport_assets ADD license_plate NVARCHAR(50) NULL;
IF COL_LENGTH('dbo.transport_assets', 'make') IS NULL ALTER TABLE dbo.transport_assets ADD make NVARCHAR(100) NULL;
IF COL_LENGTH('dbo.transport_assets', 'model') IS NULL ALTER TABLE dbo.transport_assets ADD model NVARCHAR(100) NULL;
IF COL_LENGTH('dbo.transport_assets', 'year_of_manufacture') IS NULL ALTER TABLE dbo.transport_assets ADD year_of_manufacture INT NULL;
IF COL_LENGTH('dbo.transport_assets', 'vehicle_type') IS NULL ALTER TABLE dbo.transport_assets ADD vehicle_type VARCHAR(50) NULL;
IF COL_LENGTH('dbo.transport_assets', 'overall_length_m') IS NULL ALTER TABLE dbo.transport_assets ADD overall_length_m DECIMAL(6, 2) NULL;
IF COL_LENGTH('dbo.transport_assets', 'overall_width_m') IS NULL ALTER TABLE dbo.transport_assets ADD overall_width_m DECIMAL(6, 2) NULL;
IF COL_LENGTH('dbo.transport_assets', 'overall_height_m') IS NULL ALTER TABLE dbo.transport_assets ADD overall_height_m DECIMAL(6, 2) NULL;
IF COL_LENGTH('dbo.transport_assets', 'curb_weight_kg') IS NULL ALTER TABLE dbo.transport_assets ADD curb_weight_kg DECIMAL(10, 2) NULL;
IF COL_LENGTH('dbo.transport_assets', 'gvwr_kg') IS NULL ALTER TABLE dbo.transport_assets ADD gvwr_kg DECIMAL(10, 2) NULL;
IF COL_LENGTH('dbo.transport_assets', 'max_payload_kg') IS NULL ALTER TABLE dbo.transport_assets ADD max_payload_kg DECIMAL(10, 2) NULL;
IF COL_LENGTH('dbo.transport_assets', 'axle_count') IS NULL ALTER TABLE dbo.transport_assets ADD axle_count INT NULL;
IF COL_LENGTH('dbo.transport_assets', 'max_axle_load_kg') IS NULL ALTER TABLE dbo.transport_assets ADD max_axle_load_kg DECIMAL(10, 2) NULL;
IF COL_LENGTH('dbo.transport_assets', 'horse_capacity') IS NULL ALTER TABLE dbo.transport_assets ADD horse_capacity INT NULL;
IF COL_LENGTH('dbo.transport_assets', 'horse_compartments') IS NULL ALTER TABLE dbo.transport_assets ADD horse_compartments INT NULL;
IF COL_LENGTH('dbo.transport_assets', 'max_horse_weight_kg') IS NULL ALTER TABLE dbo.transport_assets ADD max_horse_weight_kg DECIMAL(10, 2) NULL;
IF COL_LENGTH('dbo.transport_assets', 'has_ventilation') IS NULL ALTER TABLE dbo.transport_assets ADD has_ventilation BIT NULL;
IF COL_LENGTH('dbo.transport_assets', 'has_trailer') IS NULL ALTER TABLE dbo.transport_assets ADD has_trailer BIT NULL;
IF COL_LENGTH('dbo.transport_assets', 'trailer_config_status') IS NULL ALTER TABLE dbo.transport_assets ADD trailer_config_status NVARCHAR(100) NULL;
IF COL_LENGTH('dbo.transport_assets', 'tractor_length_m') IS NULL ALTER TABLE dbo.transport_assets ADD tractor_length_m DECIMAL(6, 2) NULL;
IF COL_LENGTH('dbo.transport_assets', 'trailer_length_m') IS NULL ALTER TABLE dbo.transport_assets ADD trailer_length_m DECIMAL(6, 2) NULL;
IF COL_LENGTH('dbo.transport_assets', 'data_quality_status') IS NULL ALTER TABLE dbo.transport_assets ADD data_quality_status VARCHAR(30) NOT NULL CONSTRAINT DF_transport_assets_data_quality DEFAULT 'INCOMPLETE';
IF COL_LENGTH('dbo.transport_assets', 'technical_notes') IS NULL ALTER TABLE dbo.transport_assets ADD technical_notes NVARCHAR(MAX) NULL;

-- 2. Tạo bảng location_access_points
IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'location_access_points')
BEGIN
    CREATE TABLE dbo.location_access_points (
        access_point_id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        location_id UNIQUEIDENTIFIER NOT NULL,
        name NVARCHAR(150) NOT NULL,
        type VARCHAR(50) NOT NULL,
        latitude DECIMAL(9, 6) NOT NULL,
        longitude DECIMAL(9, 6) NOT NULL,
        country_code VARCHAR(3) NULL,
        data_source NVARCHAR(100) NOT NULL DEFAULT 'MANUAL',
        verification_status VARCHAR(30) NOT NULL DEFAULT 'UNVERIFIED',
        verified_by NVARCHAR(100) NULL,
        verified_by_user_id UNIQUEIDENTIFIER NULL,
        verified_at DATETIME2 NULL,
        notes NVARCHAR(MAX) NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
        updated_at DATETIME2 NOT NULL DEFAULT GETDATE(),
        CONSTRAINT FK_location_access_points_location FOREIGN KEY (location_id) REFERENCES dbo.locations(location_id) ON DELETE CASCADE
    );

    CREATE INDEX IX_location_access_points_location_id ON dbo.location_access_points(location_id);
    CREATE INDEX IX_location_access_points_status ON dbo.location_access_points(verification_status);
END
GO
