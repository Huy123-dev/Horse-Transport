package com.equiflow.controller;

import com.equiflow.dto.TransportRequestCreateRequest;
import com.equiflow.dto.TransportRequestCancelRequest;
import com.equiflow.dto.TransportRequestApproveRequest;
import com.equiflow.dto.PricingDto;
import com.equiflow.dto.TransportRequestRejectRequest;
import com.equiflow.dto.TransportRequestResponse;
import com.equiflow.dto.StallConfigurationDto;
import com.equiflow.service.TransportRequestService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * Phân quyền theo vai trò được khai báo trong SecurityConfig;
 * quyền sở hữu (customer chỉ xem yêu cầu của mình) được kiểm tra trong TransportRequestService.
 */
@RestController
@RequestMapping("/api/transport-requests")
public class TransportRequestController {

    private final TransportRequestService service;

    public TransportRequestController(TransportRequestService service) {
        this.service = service;
    }

    /** Customer tạo yêu cầu */
    @PostMapping
    public ResponseEntity<TransportRequestResponse> create(@Valid @RequestBody TransportRequestCreateRequest req,
                                                           Authentication auth) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(req, userId(auth)));
    }

    /** Customer xem yêu cầu của mình (lọc tùy chọn ?status=PENDING|APPROVED|REJECTED|CANCELLED) */
    @GetMapping("/my")
    public List<TransportRequestResponse> my(@RequestParam(required = false) String status, Authentication auth) {
        return service.findMine(userId(auth), status);
    }

    /** Danh sách theo quyền: customer thấy của mình, nhân viên thấy tất cả */
    @GetMapping
    public List<TransportRequestResponse> getAll(@RequestParam(required = false) String status, Authentication auth) {
        return service.findAll(userId(auth), isCustomer(auth), status);
    }

    /** Xem chi tiết */
    @GetMapping("/{id}")
    public TransportRequestResponse getById(@PathVariable UUID id, Authentication auth) {
        return service.findById(id, userId(auth), isCustomer(auth));
    }

    @GetMapping("/{id}/stalls")
    public List<StallConfigurationDto.Response> getStalls(@PathVariable UUID id, Authentication auth) {
        return service.getStallConfigurations(id, userId(auth), isCustomer(auth));
    }

    /** Manager phê duyệt đồng thời chốt báo giá (hỗ trợ previewFingerprint hoặc estimatedAmount tùy chọn). */
    @PatchMapping("/{id}/approve")
    public TransportRequestResponse approve(@PathVariable UUID id,
                                            @Valid @RequestBody(required = false) TransportRequestApproveRequest req,
                                            Authentication auth) {
        String fingerprint = req != null ? req.previewFingerprint() : null;
        BigDecimal estimatedAmount = req != null ? req.estimatedAmount() : null;
        return service.approve(id, userId(auth), fingerprint, estimatedAmount);
    }

    /** Manager từ chối (bắt buộc có lý do) */
    @PatchMapping("/{id}/reject")
    public TransportRequestResponse reject(@PathVariable UUID id,
                                           @Valid @RequestBody TransportRequestRejectRequest req,
                                           Authentication auth) {
        return service.reject(id, userId(auth), req.reason());
    }

    /** Transport Specialist phê duyệt cấp 2 */
    @PatchMapping("/{id}/specialist-approve")
    public TransportRequestResponse specialistApprove(@PathVariable UUID id,
                                                      Authentication auth) {
        return service.specialistApprove(id, userId(auth));
    }

    /** Transport Specialist từ chối cấp 2 (bắt buộc có lý do) */
    @PatchMapping("/{id}/specialist-reject")
    public TransportRequestResponse specialistReject(@PathVariable UUID id,
                                                     @Valid @RequestBody TransportRequestRejectRequest req,
                                                     Authentication auth) {
        return service.specialistReject(id, userId(auth), req.reason());
    }

    /** Khách hàng chỉ hủy yêu cầu của mình khi yêu cầu còn chờ thẩm định. */
    @PatchMapping("/{id}/cancel")
    public TransportRequestResponse cancel(@PathVariable UUID id,
                                           @Valid @RequestBody TransportRequestCancelRequest req,
                                           Authentication auth) {
        return service.cancel(id, userId(auth), req.reason());
    }

    private static UUID userId(Authentication auth) {
        return (UUID) auth.getPrincipal();
    }

    private static boolean isCustomer(Authentication auth) {
        return auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_CUSTOMER"));
    }
}
