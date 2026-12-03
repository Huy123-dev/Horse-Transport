package com.equiflow.service;

import com.equiflow.entity.TransportPlan;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.TransportPlanRepository;
import com.equiflow.security.CrewRoles;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Dịch vụ kiểm soát phân quyền đăng ký kênh WebSocket thời gian thực (STOMP Subscription Authorization).
 * Đảm bảo:
 * 1. Customer CHỈ được subscribe chuyến vận chuyển thuộc yêu cầu của chính mình.
 * 2. Driver / Escort CHỈ được subscribe chuyến mà mình được phân công (Crew Assignment).
 * 3. Fleet Coordinator, Logistics Manager và Transport Specialist được giám sát theo quyền hạn.
 * 4. Ngăn chặn triệt để hành vi bypass quyền qua WebSocket topic.
 */
@Service
public class TrackingSubscriptionService {

    private final TransportPlanRepository planRepository;
    private final RequestAccessService requestAccess;
    private final CrewAssignmentAccessService crewAccess;

    public TrackingSubscriptionService(TransportPlanRepository planRepository,
                                       RequestAccessService requestAccess,
                                       CrewAssignmentAccessService crewAccess) {
        this.planRepository = planRepository;
        this.requestAccess = requestAccess;
        this.crewAccess = crewAccess;
    }

    /**
     * Xác thực quyền đăng ký kênh theo dõi hành trình của kế hoạch vận chuyển.
     * Ném AccessDeniedException nếu người dùng không đủ quyền.
     */
    public void assertCanSubscribe(UUID planId, UUID userId, Collection<? extends GrantedAuthority> authorities) {
        if (userId == null) {
            throw new AccessDeniedException("Yêu cầu xác thực danh tính để đăng ký theo dõi chuyến vận chuyển.");
        }

        TransportPlan plan = planRepository.findById(planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy kế hoạch vận chuyển"));

        Set<String> roles = authorities == null ? Set.of() : authorities.stream()
                .map(GrantedAuthority::getAuthority)
                .map(a -> a.replaceFirst("^ROLE_", ""))
                .collect(Collectors.toSet());

        // 1. Quản lý, Điều phối viên & Chuyên viên giám sát
        if (roles.contains("LOGISTICS_MANAGER") ||
            roles.contains("FLEET_COORDINATOR") ||
            roles.contains("TRANSPORT_SPECIALIST")) {
            return;
        }

        // 2. Khách hàng: Chỉ xem chuyến thuộc yêu cầu của mình
        if (roles.contains("CUSTOMER")) {
            if (plan.getRequestId() == null) {
                throw new AccessDeniedException("Kế hoạch không liên kết với yêu cầu vận chuyển.");
            }
            try {
                requestAccess.assertCustomerOwns(plan.getRequestId(), userId);
                return;
            } catch (Exception ex) {
                throw new AccessDeniedException("Bạn không có quyền theo dõi chuyến vận chuyển này.", ex);
            }
        }

        // 3. Đội ngũ vận hành (Driver / Escort): Chỉ xem chuyến được phân công
        boolean isCrew = roles.stream().anyMatch(CrewRoles::isCrewRole);
        if (isCrew) {
            if (crewAccess.isAssigned(planId, userId)) {
                return;
            }
            throw new AccessDeniedException("Bạn không được phân công phục vụ kế hoạch vận chuyển này.");
        }

        // Mặc định từ chối các vai trò khác
        throw new AccessDeniedException("Bạn không có quyền đăng ký theo dõi hành trình thời gian thực.");
    }

    public boolean canSubscribe(UUID planId, UUID userId, Collection<? extends GrantedAuthority> authorities) {
        try {
            assertCanSubscribe(planId, userId, authorities);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }
}
