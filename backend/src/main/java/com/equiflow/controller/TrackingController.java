package com.equiflow.controller;

import com.equiflow.dto.TrackingDto;
import com.equiflow.service.TrackingService;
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
@RequestMapping("/api")
public class TrackingController {

    private final TrackingService service;

    public TrackingController(TrackingService service) {
        this.service = service;
    }

    /** 
     * Driver / Escort cập nhật vị trí GPS tự động hoặc mốc hành trình thủ công. 
     */
    @PostMapping("/tracking")
    public ResponseEntity<TrackingDto.Response> create(@Valid @RequestBody TrackingDto.Request req,
                                                       Authentication auth) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(req, userId(auth)));
    }

    /**
     * Đồng bộ danh sách tọa độ GPS theo lô khi thiết bị phục hồi kết nối Internet (Batch Offline Sync).
     */
    @PostMapping("/tracking/batch")
    public ResponseEntity<TrackingDto.BatchResponse> batchSync(@Valid @RequestBody TrackingDto.BatchRequest batchReq,
                                                               Authentication auth) {
        return ResponseEntity.ok(service.processBatch(batchReq.planId(), batchReq, userId(auth)));
    }

    /**
     * Đồng bộ tọa độ theo lô theo đường dẫn kế hoạch (Plan-scoped Batch Sync).
     */
    @PostMapping("/transport-plans/{planId}/tracking/batch")
    public ResponseEntity<TrackingDto.BatchResponse> batchSyncPlanScoped(@PathVariable UUID planId,
                                                                         @Valid @RequestBody TrackingDto.BatchRequest batchReq,
                                                                         Authentication auth) {
        return ResponseEntity.ok(service.processBatch(planId, batchReq, userId(auth)));
    }

    /** 
     * Lịch sử hành trình (cũ -> mới). 
     */
    @GetMapping("/transport-plans/{planId}/tracking")
    public List<TrackingDto.Response> history(@PathVariable UUID planId, Authentication auth) {
        return service.findByPlan(planId, userId(auth), isCustomer(auth), isDriverEscort(auth));
    }

    /** 
     * Vị trí/mốc cập nhật mới nhất (chung cả GPS và thủ công). 
     */
    @GetMapping("/transport-plans/{planId}/tracking/latest")
    public TrackingDto.Response latest(@PathVariable UUID planId, Authentication auth) {
        return service.findLatest(planId, userId(auth), isCustomer(auth), isDriverEscort(auth));
    }

    /** 
     * Vị trí GPS tự động mới nhất của kế hoạch. 
     */
    @GetMapping("/transport-plans/{planId}/tracking/latest-gps")
    public TrackingDto.Response latestGps(@PathVariable UUID planId, Authentication auth) {
        return service.findLatestGps(planId, userId(auth), isCustomer(auth), isDriverEscort(auth));
    }
}
