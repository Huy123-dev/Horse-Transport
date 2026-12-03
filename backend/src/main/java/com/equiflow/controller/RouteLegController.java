package com.equiflow.controller;

import com.equiflow.dto.RouteCalculationDto;
import com.equiflow.dto.RouteLegDto;
import com.equiflow.service.RouteLegService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

import static com.equiflow.security.AuthUtil.isCustomer;
import static com.equiflow.security.AuthUtil.isDriverEscort;
import static com.equiflow.security.AuthUtil.userId;

@RestController
@RequestMapping("/api/transport-plans")
public class RouteLegController {

    private final RouteLegService service;

    public RouteLegController(RouteLegService service) {
        this.service = service;
    }

    /**
     * Danh sách các chặng vận chuyển đa phương thức của kế hoạch (hỗ trợ Customer, Driver/Escort, Fleet, Manager)
     */
    @GetMapping("/{planId}/legs")
    public List<RouteLegDto.Response> getLegs(@PathVariable UUID planId, Authentication auth) {
        return service.getLegsForPlan(planId, userId(auth), isCustomer(auth), isDriverEscort(auth));
    }

    /**
     * Chi tiết một chặng vận chuyển
     */
    @GetMapping("/{planId}/legs/{legId}")
    public RouteLegDto.Response getLeg(@PathVariable UUID planId, @PathVariable UUID legId, Authentication auth) {
        return service.getLegById(planId, legId, userId(auth), isCustomer(auth), isDriverEscort(auth));
    }

    /**
     * Tạo chặng mới trong kế hoạch (Fleet Coordinator)
     */
    @PostMapping("/{planId}/legs")
    public ResponseEntity<RouteLegDto.Response> createLeg(@PathVariable UUID planId,
                                                          @Valid @RequestBody RouteLegDto.Request req,
                                                          Authentication auth) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createLeg(planId, req, userId(auth)));
    }

    /**
     * Cập nhật thông tin chặng
     */
    @PutMapping("/{planId}/legs/{legId}")
    public RouteLegDto.Response updateLeg(@PathVariable UUID planId,
                                          @PathVariable UUID legId,
                                          @Valid @RequestBody RouteLegDto.Request req,
                                          Authentication auth) {
        return service.updateLeg(planId, legId, req, userId(auth));
    }

    /**
     * Xóa chặng khỏi kế hoạch
     */
    @DeleteMapping("/{planId}/legs/{legId}")
    public ResponseEntity<Void> deleteLeg(@PathVariable UUID planId,
                                          @PathVariable UUID legId,
                                          Authentication auth) {
        service.deleteLeg(planId, legId, userId(auth));
        return ResponseEntity.noContent().build();
    }

    /**
     * Sắp xếp lại thứ tự danh sách chặng
     */
    @PatchMapping("/{planId}/legs/reorder")
    public List<RouteLegDto.Response> reorderLegs(@PathVariable UUID planId,
                                                  @Valid @RequestBody RouteLegDto.ReorderRequest req,
                                                  Authentication auth) {
        return service.reorderLegs(planId, req, userId(auth));
    }

    /**
     * Cập nhật tiến độ / trạng thái chặng thực tế (Driver/Escort/Fleet)
     */
    @PatchMapping("/{planId}/legs/{legId}/status")
    public RouteLegDto.Response updateStatus(@PathVariable UUID planId,
                                             @PathVariable UUID legId,
                                             @Valid @RequestBody RouteLegDto.StatusRequest req,
                                             Authentication auth) {
        return service.updateLegStatus(planId, legId, req, userId(auth), isDriverEscort(auth));
    }

    /**
     * Tính toán lộ trình đường bộ (ROAD) cho một chặng qua Google Routes API
     */
    @PostMapping("/{planId}/legs/{legId}/calculate-route")
    public ResponseEntity<RouteCalculationDto.Response> calculateRoadRoute(@PathVariable UUID planId,
                                                                           @PathVariable UUID legId,
                                                                           @RequestBody(required = false) RouteCalculationDto.Request req) {
        return ResponseEntity.ok(service.calculateRoadLegRoute(planId, legId, req));
    }

    /**
     * Kiểm tra tính liên tục và cảnh báo hành trình (Journey Continuity Report)
     */
    @GetMapping("/{planId}/continuity-check")
    public RouteLegDto.JourneyContinuityReport checkContinuity(@PathVariable UUID planId) {
        return service.checkJourneyContinuity(planId);
    }
}
