package com.equiflow.repository;

import com.equiflow.entity.RouteLeg;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RouteLegRepository extends JpaRepository<RouteLeg, UUID> {

    List<RouteLeg> findByPlanIdOrderBySequenceNoAsc(UUID planId);

    Optional<RouteLeg> findByLegIdAndPlanId(UUID legId, UUID planId);

    boolean existsByPlanIdAndSequenceNo(UUID planId, Integer sequenceNo);

    boolean existsByPlanIdAndSequenceNoAndLegIdNot(UUID planId, Integer sequenceNo, UUID legId);

    @Query("select coalesce(max(l.sequenceNo), 0) from RouteLeg l where l.planId = :planId")
    Integer maxSequenceNo(@Param("planId") UUID planId);

    void deleteByPlanId(UUID planId);
}
