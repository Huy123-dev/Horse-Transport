package com.equiflow.repository;

import com.equiflow.entity.LocationAccessPoint;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface LocationAccessPointRepository extends JpaRepository<LocationAccessPoint, UUID> {

    List<LocationAccessPoint> findByLocationIdOrderByCreatedAtAsc(UUID locationId);

    Optional<LocationAccessPoint> findByLocationIdAndAccessPointId(UUID locationId, UUID accessPointId);

    boolean existsByLocationIdAndNameIgnoreCase(UUID locationId, String name);

    boolean existsByLocationIdAndNameIgnoreCaseAndAccessPointIdNot(UUID locationId, String name, UUID accessPointId);

    long countByLocationId(UUID locationId);

    long countByLocationIdAndVerificationStatus(UUID locationId, String verificationStatus);
}
