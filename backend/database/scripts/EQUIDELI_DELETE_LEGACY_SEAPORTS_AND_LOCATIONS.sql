-- ============================================================================
-- EQUIDELI - PERMANENTLY REMOVE SEAPORTS AND LEGACY NON-APPROVED LOCATIONS
-- ============================================================================
USE HorseTransportManagementDB;
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRANSACTION;

BEGIN TRY
    PRINT '1. Remapping route_stops referencing legacy locations...';
    UPDATE rs
    SET location_id = target.location_id
    FROM dbo.route_stops rs
    INNER JOIN dbo.locations legacy ON rs.location_id = legacy.location_id
    CROSS APPLY (
        SELECT TOP 1 l.location_id
        FROM dbo.locations l
        WHERE l.is_core_catalog = 1
          AND (
            (legacy.location_code IN ('JP-QD-NRT') AND l.location_code = 'JP-NRT') OR
            (legacy.location_code IN ('JP-QD-HND', 'JP-YOK', 'JP-KWS') AND l.location_code = 'JP-HND') OR
            (legacy.location_code IN ('JP-QD-KIX') AND l.location_code = 'JP-KIX') OR
            (legacy.location_code IN ('VN-CLT', 'VN-CMT', 'VN-QD-SGN', 'VN-QD-SEA') AND l.location_code = 'VN-SGN') OR
            (legacy.location_code IN ('TH-QD-DMK', 'TH-LCB', 'TH-BKK-PORT', 'TH-DMK') AND l.location_code = 'TH-BKK') OR
            (legacy.country_code = l.country_code AND l.type = 'AIRPORT')
          )
        ORDER BY CASE WHEN l.type = 'AIRPORT' THEN 1 ELSE 2 END
    ) target
    WHERE legacy.is_core_catalog = 0 OR legacy.type = 'SEAPORT';

    PRINT '2. Remapping transport_requests origin and destination...';
    UPDATE tr
    SET origin_location_id = target.location_id
    FROM dbo.transport_requests tr
    INNER JOIN dbo.locations legacy ON tr.origin_location_id = legacy.location_id
    CROSS APPLY (
        SELECT TOP 1 l.location_id
        FROM dbo.locations l
        WHERE l.is_core_catalog = 1
          AND (
            (legacy.location_code IN ('JP-QD-NRT') AND l.location_code = 'JP-NRT') OR
            (legacy.location_code IN ('JP-QD-HND', 'JP-YOK', 'JP-KWS') AND l.location_code = 'JP-HND') OR
            (legacy.location_code IN ('JP-QD-KIX') AND l.location_code = 'JP-KIX') OR
            (legacy.location_code IN ('VN-CLT', 'VN-CMT', 'VN-QD-SGN', 'VN-QD-SEA') AND l.location_code = 'VN-SGN') OR
            (legacy.location_code IN ('TH-QD-DMK', 'TH-LCB', 'TH-BKK-PORT', 'TH-DMK') AND l.location_code = 'TH-BKK') OR
            (legacy.country_code = l.country_code AND l.type = 'AIRPORT')
          )
        ORDER BY CASE WHEN l.type = 'AIRPORT' THEN 1 ELSE 2 END
    ) target
    WHERE legacy.is_core_catalog = 0 OR legacy.type = 'SEAPORT';

    UPDATE tr
    SET destination_location_id = target.location_id
    FROM dbo.transport_requests tr
    INNER JOIN dbo.locations legacy ON tr.destination_location_id = legacy.location_id
    CROSS APPLY (
        SELECT TOP 1 l.location_id
        FROM dbo.locations l
        WHERE l.is_core_catalog = 1
          AND (
            (legacy.location_code IN ('JP-QD-NRT') AND l.location_code = 'JP-NRT') OR
            (legacy.location_code IN ('JP-QD-HND', 'JP-YOK', 'JP-KWS') AND l.location_code = 'JP-HND') OR
            (legacy.location_code IN ('JP-QD-KIX') AND l.location_code = 'JP-KIX') OR
            (legacy.location_code IN ('VN-CLT', 'VN-CMT', 'VN-QD-SGN', 'VN-QD-SEA') AND l.location_code = 'VN-SGN') OR
            (legacy.location_code IN ('TH-QD-DMK', 'TH-LCB', 'TH-BKK-PORT', 'TH-DMK') AND l.location_code = 'TH-BKK') OR
            (legacy.country_code = l.country_code AND l.type = 'AIRPORT')
          )
        ORDER BY CASE WHEN l.type = 'AIRPORT' THEN 1 ELSE 2 END
    ) target
    WHERE legacy.is_core_catalog = 0 OR legacy.type = 'SEAPORT';

    PRINT '3. Remapping quarantine_reservations...';
    UPDATE qr
    SET facility_location_id = (SELECT TOP 1 location_id FROM dbo.locations WHERE location_code = 'JP-NRT')
    FROM dbo.quarantine_reservations qr
    INNER JOIN dbo.locations legacy ON qr.facility_location_id = legacy.location_id
    WHERE legacy.is_core_catalog = 0 OR legacy.type = 'SEAPORT';

    PRINT '4. Deleting location_access_points for legacy locations...';
    DELETE lap
    FROM dbo.location_access_points lap
    INNER JOIN dbo.locations legacy ON lap.location_id = legacy.location_id
    WHERE legacy.is_core_catalog = 0 OR legacy.type = 'SEAPORT';

    PRINT '5. Deleting all 22 legacy / non-approved locations (including SEAPORT)...';
    DELETE FROM dbo.locations
    WHERE is_core_catalog = 0 OR type = 'SEAPORT';

    DECLARE @RemainingTotal INT = (SELECT COUNT(*) FROM dbo.locations);
    DECLARE @SeaportCount INT = (SELECT COUNT(*) FROM dbo.locations WHERE type = 'SEAPORT');

    PRINT '>>> REMAINDER CHECK:';
    PRINT 'Total locations in DB: ' + CAST(@RemainingTotal AS VARCHAR(10));
    PRINT 'Seaports in DB:        ' + CAST(@SeaportCount AS VARCHAR(10));

    IF @RemainingTotal <> 41
    BEGIN
        RAISERROR('Expected exactly 41 locations remaining, found %d. Rolling back.', 16, 1, @RemainingTotal);
    END;

    IF @SeaportCount <> 0
    BEGIN
        RAISERROR('Found %d seaports remaining. Rolling back.', 16, 1, @SeaportCount);
    END;

    COMMIT TRANSACTION;
    PRINT 'SUCCESS: All seaports and legacy locations removed. Database now has exactly 41 approved locations.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    DECLARE @ErrMsg NVARCHAR(4000) = ERROR_MESSAGE();
    RAISERROR(@ErrMsg, 16, 1);
END CATCH;
GO
