package com.equiflow.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Tự động kiểm tra và đồng bộ cấu trúc bảng dbo.tracking_logs cho Phase 4 Automatic GPS Tracking.
 * Idempotent: chạy nhiều lần an toàn, không xóa dữ liệu, bảo toàn 100% dữ liệu lịch sử cũ.
 */
@Component
public class TrackingSchemaInitializer {

    private static final Logger log = LoggerFactory.getLogger(TrackingSchemaInitializer.class);
    private final JdbcTemplate jdbcTemplate;

    public TrackingSchemaInitializer(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @EventListener(ApplicationReadyEvent.class)
    @Order(Ordered.HIGHEST_PRECEDENCE + 5)
    public void ensureTrackingLogsGpsSchema() {
        try {
            log.info("[Phase 4] Kiểm tra và cập nhật cấu trúc bảng dbo.tracking_logs cho GPS Tracking...");

            // 1. leg_id
            jdbcTemplate.execute("""
                IF NOT EXISTS (
                    SELECT * FROM sys.columns 
                    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'leg_id'
                )
                BEGIN
                    ALTER TABLE dbo.tracking_logs ADD leg_id UNIQUEIDENTIFIER NULL;
                END;
            """);

            // 2. source
            jdbcTemplate.execute("""
                IF NOT EXISTS (
                    SELECT * FROM sys.columns 
                    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'source'
                )
                BEGIN
                    ALTER TABLE dbo.tracking_logs ADD source VARCHAR(20) NOT NULL CONSTRAINT DF_tracking_logs_source DEFAULT 'MANUAL';
                END;
            """);

            // 3. accuracy_meters
            jdbcTemplate.execute("""
                IF NOT EXISTS (
                    SELECT * FROM sys.columns 
                    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'accuracy_meters'
                )
                BEGIN
                    ALTER TABLE dbo.tracking_logs ADD accuracy_meters DECIMAL(10, 2) NULL;
                END;
            """);

            // 4. speed_mps
            jdbcTemplate.execute("""
                IF NOT EXISTS (
                    SELECT * FROM sys.columns 
                    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'speed_mps'
                )
                BEGIN
                    ALTER TABLE dbo.tracking_logs ADD speed_mps DECIMAL(10, 2) NULL;
                END;
            """);

            // 5. heading_degrees
            jdbcTemplate.execute("""
                IF NOT EXISTS (
                    SELECT * FROM sys.columns 
                    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'heading_degrees'
                )
                BEGIN
                    ALTER TABLE dbo.tracking_logs ADD heading_degrees DECIMAL(6, 2) NULL;
                END;
            """);

            // 6. device_recorded_at
            jdbcTemplate.execute("""
                IF NOT EXISTS (
                    SELECT * FROM sys.columns 
                    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'device_recorded_at'
                )
                BEGIN
                    ALTER TABLE dbo.tracking_logs ADD device_recorded_at DATETIME2 NULL;
                END;
            """);

            // 7. server_received_at
            jdbcTemplate.execute("""
                IF NOT EXISTS (
                    SELECT * FROM sys.columns 
                    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'server_received_at'
                )
                BEGIN
                    ALTER TABLE dbo.tracking_logs ADD server_received_at DATETIME2 NOT NULL CONSTRAINT DF_tracking_logs_server_received_at DEFAULT SYSUTCDATETIME();
                END;
            """);

            // 8. client_event_id
            jdbcTemplate.execute("""
                IF NOT EXISTS (
                    SELECT * FROM sys.columns 
                    WHERE object_id = OBJECT_ID('dbo.tracking_logs') AND name = 'client_event_id'
                )
                BEGIN
                    ALTER TABLE dbo.tracking_logs ADD client_event_id VARCHAR(100) NULL;
                END;
            """);

            // 9. Filtered Unique Index on client_event_id
            jdbcTemplate.execute("""
                IF NOT EXISTS (
                    SELECT * FROM sys.indexes 
                    WHERE name = 'UX_tracking_logs_client_event_id' AND object_id = OBJECT_ID('dbo.tracking_logs')
                )
                BEGIN
                    CREATE UNIQUE NONCLUSTERED INDEX UX_tracking_logs_client_event_id
                    ON dbo.tracking_logs(client_event_id)
                    WHERE client_event_id IS NOT NULL;
                END;
            """);

            log.info("[Phase 4] Đồng bộ cấu trúc bảng dbo.tracking_logs cho GPS Tracking thành công.");
        } catch (Exception ex) {
            log.warn("[Phase 4] Lưu ý khởi tạo bảng dbo.tracking_logs: {}", ex.getMessage());
        }
    }
}
