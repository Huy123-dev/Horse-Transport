/**
 * ============================================================================
 * EQUIDELI – PERMISSIONS & ROLE-BASED ACCESS CONTROL HELPERS
 * ============================================================================
 * Quy định phân quyền truy cập tính năng và thành phần giao diện bản đồ:
 * 1. Bản đồ & Hành trình (Map & Journey Visibility):
 *    - ĐỒNG BỘ HIỂN THỊ CHO: DRIVER, LOGISTICS_MANAGER, CUSTOMER, FLEET_COORDINATOR.
 *    - ẨN VỚI: ESCORT, TRANSPORT_SPECIALIST.
 * 2. Xác nhận mốc hành trình (Milestone Confirmation Action):
 *    - CHỈ DRIVER ĐƯỢC PHÂN CÔNG MỚI ĐƯỢC PHÉP XÁC NHẬN ĐẾN/RỜI MỐC.
 *    - LOGISTICS_MANAGER & CUSTOMER CHỈ ĐƯỢC XEM TRẠNG THÁI & THỜI GIAN XÁC NHẬN.
 * ============================================================================
 */

export interface RouteMapRolePermission {
  canViewRoute: boolean;
  canViewStops: boolean;
  canEditRoute: boolean;
  canAssignDriver: boolean;
  canApproveRoute: boolean;
  canConfirmArrival: boolean;
}

export function canViewMap(roleId?: string | null, staffType?: string | null): boolean {
  if (!roleId) return false;

  // 1. Không hiển thị bản đồ điều phối cho Escort, Specialist và Logistics Manager (theo đúng thiết kế ban đầu)
  if (roleId === "ESCORT") return false;
  if (roleId === "TRANSPORT_SPECIALIST") return false;
  if (roleId === "LOGISTICS_MANAGER") return false; // Khôi phục: Logistics Manager không hiển thị bản đồ điều phối
  if (roleId === "DRIVER_ESCORT" && staffType === "ESCORT") return false;

  // 2. Các vai trò được xem bản đồ theo đúng nghiệp vụ:
  // - FLEET_COORDINATOR: Bản đồ điều phối tuyến đường, đề xuất tuyến AIR/ROAD, quản lý chặng/mốc
  // - DRIVER: Xem bản đồ tuyến đường được phân công, hướng di chuyển, xác nhận mốc thực địa
  // - CUSTOMER: Theo dõi hành trình đơn hàng của chính mình
  if (roleId === "FLEET_COORDINATOR") return true;
  if (roleId === "DRIVER") return true;
  if (roleId === "DRIVER_ESCORT" && staffType === "DRIVER") return true;
  if (roleId === "CUSTOMER") return true;

  return false;
}

export function getRouteMapRolePermission(roleId?: string | null, staffType?: string | null): RouteMapRolePermission {
  const isDriver = roleId === "DRIVER" || (roleId === "DRIVER_ESCORT" && staffType === "DRIVER");
  const isCoordinator = roleId === "FLEET_COORDINATOR";
  const canView = canViewMap(roleId, staffType);

  return {
    canViewRoute: canView,
    canViewStops: canView,
    canEditRoute: isCoordinator,
    canAssignDriver: isCoordinator,
    canApproveRoute: isCoordinator,
    canConfirmArrival: isDriver, // Chỉ Driver được phân công mới có quyền xác nhận mốc hành trình
  };
}
