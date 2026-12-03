package com.equiflow.controller;

import com.equiflow.dto.RouteCalculationDto;
import com.equiflow.dto.TransportPlanDto;
import com.equiflow.service.GoogleRoutesService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

import static com.equiflow.security.AuthUtil.userId;

@RestController
@RequestMapping("/api/transport-plans")
public class RoutePlanningController {

    private final GoogleRoutesService googleRoutesService;

    public RoutePlanningController(GoogleRoutesService googleRoutesService) {
        this.googleRoutesService = googleRoutesService;
    }

    /**
     * Tính toán lộ trình đường bộ thực tế xem trước thông qua Google Routes API.
     * Trả về khoảng cách (km), thời gian ước tính, encoded polyline và danh sách điểm dừng đề xuất dọc hành lang.
     */
    @PostMapping("/{id}/calculate-route")
    public ResponseEntity<RouteCalculationDto.Response> calculateRoute(
            @PathVariable UUID id,
            @Valid @RequestBody RouteCalculationDto.Request request) {
        return ResponseEntity.ok(googleRoutesService.calculateRoute(id, request));
    }

    /**
     * Xác nhận và lưu tuyến đường đã chọn vào kế hoạch vận chuyển.
     * Cập nhật JSON cấu trúc tuyến vào route_details và đồng bộ danh sách route_stops.
     */
    @PostMapping("/{id}/confirm-route")
    public ResponseEntity<TransportPlanDto.Response> confirmRoute(
            @PathVariable UUID id,
            @Valid @RequestBody RouteCalculationDto.ConfirmRequest request,
            Authentication auth) {
        return ResponseEntity.ok(googleRoutesService.confirmRoute(id, request, userId(auth)));
    }

    /**
     * Lấy danh sách điểm dừng đề xuất dọc tuyến đường của kế hoạch vận chuyển.
     */
    @GetMapping("/{id}/suggested-stops")
    public ResponseEntity<List<RouteCalculationDto.RecommendedStopDto>> getSuggestedStops(
            @PathVariable UUID id,
            @RequestParam(required = false, defaultValue = "50.0") Double corridorKm) {
        return ResponseEntity.ok(googleRoutesService.getSuggestedStopsForPlan(id, corridorKm));
    }
}
