/**
 * ============================================================================
 * EQUIDELI – ROUTE MANEUVERS & DIRECTION ARROWS ENGINE
 * ============================================================================
 * Chuyên trách:
 * 1. Phân giải OSRM Step & Maneuver data (tọa độ ngã rẽ, kiểu rẽ, tên đường).
 * 2. Tính toán góc bearing chính xác cho hướng di chuyển từ điểm A sang điểm B.
 * 3. Sinh mũi tên định hướng (Direction Arrows) dọc theo polyline đường bộ.
 * 4. Tạo icon trực quan cho các thao tác rẽ (Turn Maneuver Icons: rẽ trái, phải, đi thẳng, vòng xuyến...).
 * ============================================================================
 */

import L from "leaflet";
import type { LatLngPoint } from "@/lib/route-geometry";

export interface OsrmManeuver {
  bearing_after: number;
  bearing_before: number;
  location: [number, number]; // [lng, lat]
  modifier?: string; // "left", "right", "slight left", "slight right", "sharp left", "sharp right", "uturn", "straight"
  type: string; // "turn", "new name", "depart", "arrive", "merge", "on ramp", "off ramp", "fork", "end of road", "continue", "roundabout", "rotary"
  exit?: number;
}

export interface OsrmStep {
  distance: number; // meters
  duration: number; // seconds
  geometry?: {
    coordinates: [number, number][]; // [lng, lat]
    type: string;
  };
  name: string;
  ref?: string;
  mode: string;
  maneuver: OsrmManeuver;
}

export interface ParsedManeuver {
  id: string;
  stepIndex: number;
  sequenceNo: number;
  lat: number;
  lng: number;
  bearing: number;
  type: string;
  modifier?: string;
  action: "depart" | "arrive" | "turn-left" | "turn-right" | "slight-left" | "slight-right" | "straight" | "uturn" | "roundabout" | "merge" | "fork";
  roadName: string;
  instruction: string;
  distanceKm: number;
  durationMinutes: number;
  speedLimitKmh?: number;
  safetyTip?: string;
  subPath?: LatLngPoint[];
}

export interface ArrowPoint {
  lat: number;
  lng: number;
  bearing: number;
  segmentIndex: number;
}

/**
 * Tính góc bearing (hướng la bàn 0-360 độ) từ điểm 1 tới điểm 2
 */
export function calculateBearing(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;

  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const deltaLambda = toRad(lng2 - lng1);

  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
  const theta = Math.atan2(y, x);

  return (toDeg(theta) + 360) % 360;
}

/**
 * Sinh danh sách các điểm đặt mũi tên chỉ chiều di chuyển dọc theo polyline đường bộ
 */
export function generateDirectionArrows(
  path: LatLngPoint[],
  stepInterval: number = 8,
  minPoints: number = 4
): ArrowPoint[] {
  if (!path || path.length < minPoints) return [];

  const arrows: ArrowPoint[] = [];
  const len = path.length;

  // Điều chỉnh tần suất mũi tên theo độ dài polyline để không bị quá dày hoặc quá thưa
  let effectiveInterval = stepInterval;
  if (len < 30) effectiveInterval = Math.max(3, Math.floor(len / 4));
  else if (len > 300) effectiveInterval = Math.max(15, Math.floor(len / 25));

  for (let i = Math.floor(effectiveInterval / 2); i < len - 1; i += effectiveInterval) {
    const p1 = path[i];
    const p2 = path[i + 1];

    // Tránh hai điểm trùng nhau
    if (Math.abs(p1.lat - p2.lat) < 1e-6 && Math.abs(p1.lng - p2.lng) < 1e-6) {
      continue;
    }

    const bearing = calculateBearing(p1.lat, p1.lng, p2.lat, p2.lng);
    arrows.push({
      lat: (p1.lat + p2.lat) / 2,
      lng: (p1.lng + p2.lng) / 2,
      bearing,
      segmentIndex: i,
    });
  }

  return arrows;
}

/**
 * Chuẩn hóa kiểu rẽ từ dữ liệu OSRM
 */
export function normalizeManeuverAction(
  type: string,
  modifier?: string
): ParsedManeuver["action"] {
  const t = (type || "").toLowerCase();
  const m = (modifier || "").toLowerCase();

  if (t === "depart") return "depart";
  if (t === "arrive") return "arrive";
  if (t.includes("roundabout") || t.includes("rotary")) return "roundabout";
  if (t.includes("merge")) return "merge";
  if (t.includes("fork")) return "fork";

  if (m.includes("slight left")) return "slight-left";
  if (m.includes("slight right")) return "slight-right";
  if (m.includes("sharp left") || m.includes("left")) return "turn-left";
  if (m.includes("sharp right") || m.includes("right")) return "turn-right";
  if (m.includes("uturn")) return "uturn";
  if (m.includes("straight") || t === "continue" || t === "new name") return "straight";

  return "straight";
}

/**
 * Sinh câu chỉ dẫn tiếng Việt chi tiết từ OSRM Step
 */
export function createInstructionVietnamese(
  action: ParsedManeuver["action"],
  roadName: string,
  distanceMeters: number,
  modifier?: string
): string {
  const distText = distanceMeters > 1000
    ? `${(distanceMeters / 1000).toFixed(1)} km`
    : `${Math.round(distanceMeters)} mét`;

  const roadText = roadName ? ` vào ${roadName}` : "";

  switch (action) {
    case "depart":
      return `Bắt đầu khởi hành${roadText}, di chuyển ${distText}`;
    case "arrive":
      return `Tiến vào điểm đích / trạm kiểm dịch${roadText}`;
    case "turn-left":
      return `Rẽ trái${roadText}, tiếp tục ${distText}`;
    case "turn-right":
      return `Rẽ phải${roadText}, tiếp tục ${distText}`;
    case "slight-left":
      return `Chếch sang trái${roadText}, tiếp tục ${distText}`;
    case "slight-right":
      return `Chếch sang phải${roadText}, tiếp tục ${distText}`;
    case "straight":
      return `Đi thẳng${roadText}, duy trì ${distText}`;
    case "uturn":
      return `Quay đầu xe an toàn${roadText}`;
    case "roundabout":
      return `Đi vào vòng xuyến, theo lối ra${roadText}`;
    case "merge":
      return `Nhập làn an toàn${roadText}, tiếp tục ${distText}`;
    case "fork":
      return `Tách làn theo hướng${modifier ? ` ${modifier}` : ""}${roadText}`;
    default:
      return `Đi tiếp${roadText} khoảng ${distText}`;
  }
}

/**
 * Lưu ý an toàn vận chuyển ngựa chuyên dụng theo từng loại thao tác
 */
export function getHorseSafetyTip(action: ParsedManeuver["action"], roadName: string): string {
  if (action === "turn-left" || action === "turn-right" || action === "uturn") {
    return "Giảm tốc độ xuống ≤ 25–30 km/h trước khi rẽ, tránh nghiêng thân xe đột ngột làm mất thăng bằng ngựa.";
  }
  if (action === "slight-left" || action === "slight-right" || action === "merge") {
    return "Bật đèn báo rẽ sớm, chuyển làn êm ái, giữ khoảng cách với phương tiện lân cận.";
  }
  if (action === "roundabout") {
    return "Duy trì tốc độ chậm đều trong vòng xuyến, không phanh gấp.";
  }
  if (action === "arrive") {
    return "Đỗ xe thẳng hàng với cầu dẫn xuống ngựa, kiểm tra độ dốc cầu dẫn và sàn chống trượt.";
  }
  if (action === "depart") {
    return "Kiểm tra chốt an toàn các ô chuồng, hệ thống thông gió và nhiệt độ khoang (20–24°C).";
  }
  if (/cao tốc|expressway|ct\.|shuto/i.test(roadName)) {
    return "Giữ tốc độ ổn định 60–70 km/h, duy trì cự ly an toàn tối thiểu 80m với xe phía trước.";
  }
  return "Duy trì tốc độ êm ái, kiểm tra camera khoang hàng định kỳ qua màn hình lái.";
}

/**
 * Phân giải toàn bộ steps từ OSRM thành danh sách ParsedManeuver
 */
export function parseOsrmSteps(
  steps: OsrmStep[],
  baseSequenceStart: number = 1,
  legIdPrefix: string = "leg"
): ParsedManeuver[] {
  if (!steps || steps.length === 0) return [];

  const maneuvers: ParsedManeuver[] = [];

  steps.forEach((step, idx) => {
    // Bỏ qua các bước cực ngắn và không có tên đường nếu không phải depart/arrive
    const isMajor = idx === 0 || idx === steps.length - 1 || step.distance > 50 || Boolean(step.name);
    if (!isMajor && step.maneuver.type === "turn" && !step.name) return;

    const action = normalizeManeuverAction(step.maneuver.type, step.maneuver.modifier);
    const roadName = step.ref ? `${step.ref} (${step.name})` : (step.name || "");
    const distanceKm = Number((step.distance / 1000).toFixed(2));
    const durationMinutes = Math.max(1, Math.round(step.duration / 60));

    const coords: LatLngPoint[] = step.geometry?.coordinates
      ? step.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }))
      : [];

    const maneuverPt = step.maneuver.location
      ? { lng: step.maneuver.location[0], lat: step.maneuver.location[1] }
      : coords[0] || { lat: 0, lng: 0 };

    maneuvers.push({
      id: `${legIdPrefix}-step-${idx}`,
      stepIndex: idx,
      sequenceNo: baseSequenceStart + maneuvers.length,
      lat: maneuverPt.lat,
      lng: maneuverPt.lng,
      bearing: step.maneuver.bearing_after ?? 0,
      type: step.maneuver.type,
      modifier: step.maneuver.modifier,
      action,
      roadName,
      instruction: createInstructionVietnamese(action, roadName, step.distance, step.maneuver.modifier),
      distanceKm,
      durationMinutes,
      speedLimitKmh: /cao tốc|expressway|ct\.|shuto/i.test(roadName) ? 70 : 50,
      safetyTip: getHorseSafetyTip(action, roadName),
      subPath: coords.length > 0 ? coords : undefined,
    });
  });

  return maneuvers;
}

/**
 * Tạo Icon Leaflet cho mũi tên chỉ hướng di chuyển dọc đường màu cam
 */
export function createArrowMarkerIcon(bearing: number): L.DivIcon {
  return L.divIcon({
    className: "equideli-direction-arrow-icon",
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    html: `
      <div style="
        width: 18px;
        height: 18px;
        display: flex;
        align-items: center;
        justify-content: center;
        transform: rotate(${bearing}deg);
        pointer-events: none;
      ">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="filter: drop-shadow(0 1px 2px rgba(0,0,0,0.6));">
          <path d="M12 2L4 19L12 15L20 19L12 2Z" fill="#ffffff" stroke="#d97706" stroke-width="2" stroke-linejoin="round" />
        </svg>
      </div>
    `,
  });
}

/**
 * Trả về mã SVG icon tương ứng cho hành động rẽ
 */
export function getManeuverIconSvg(action: ParsedManeuver["action"]): string {
  switch (action) {
    case "turn-left":
      // Rẽ trái 90 độ
      return `<path d="M9 11L5 7L9 3" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 7H14C16.7614 7 19 9.23858 19 12V21" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    case "turn-right":
      // Rẽ phải 90 độ
      return `<path d="M15 11L19 7L15 3" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 7H10C7.23858 7 5 9.23858 5 12V21" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    case "slight-left":
      return `<path d="M7 11L7 5L13 5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 5L17 19" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    case "slight-right":
      return `<path d="M17 11L17 5L11 5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M17 5L7 19" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    case "uturn":
      return `<path d="M9 10L5 14L9 18" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 14H14C17.3137 14 20 11.3137 20 8C20 4.68629 17.3137 2 14 2H11" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    case "roundabout":
      return `<circle cx="12" cy="12" r="7" stroke="currentColor" stroke-width="2.5" stroke-dasharray="3 3"/><path d="M16 8L19 12L15 15" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    case "arrive":
      return `<path d="M22 11.08V12C21.9988 14.1564 21.3005 16.2547 20.0093 17.9818C18.7182 19.709 16.9033 20.9725 14.8354 21.5839C12.7674 22.1953 10.5573 22.1219 8.53447 21.3746C6.51168 20.6273 4.78465 19.2461 3.61096 17.4371C2.43727 15.628 1.87979 13.4881 2.02168 11.3363C2.16356 9.18455 2.99721 7.13631 4.39828 5.49706C5.79935 3.85781 7.69279 2.71537 9.79619 2.24013C11.8996 1.7649 14.1003 1.98232 16.07 2.85999" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 4L12 14.01L9 11.01" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    case "depart":
      return `<path d="M5 12H19" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 5L19 12L12 19" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    case "merge":
      return `<path d="M6 3V9C6 12 9 15 12 15H18" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 21V15C6 13.5 7.5 12 9 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 12L18 15L15 18" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    default:
      // Đi thẳng
      return `<path d="M12 19V5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 12L12 5L19 12" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
}

/**
 * Tạo Icon Leaflet cho Marker điểm rẽ (Maneuver Point) trên bản đồ
 */
export function createManeuverMarkerIcon(
  seq: number,
  action: ParsedManeuver["action"],
  isSelected: boolean = false,
  roadBadge?: string
): L.DivIcon {
  const iconSvg = getManeuverIconSvg(action);
  const bgColor = isSelected ? "#ea580c" : action === "arrive" ? "#16a34a" : action === "depart" ? "#2563eb" : "#f59e0b";
  const ringStyle = isSelected ? "box-shadow: 0 0 0 4px rgba(234, 88, 12, 0.4), 0 4px 10px rgba(0,0,0,0.5);" : "box-shadow: 0 2px 6px rgba(0,0,0,0.4);";
  const size = isSelected ? 34 : 28;
  const radius = size / 2;

  const roadBadgeHtml = roadBadge
    ? `<div style="
        position: absolute;
        bottom: -18px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(15, 23, 42, 0.9);
        color: #f8fafc;
        border: 1px solid rgba(245, 158, 11, 0.5);
        border-radius: 4px;
        padding: 1px 5px;
        font-size: 10px;
        font-weight: 600;
        white-space: nowrap;
        pointer-events: none;
        z-index: 100;
      ">${roadBadge}</div>`
    : "";

  return L.divIcon({
    className: "equideli-maneuver-marker",
    iconSize: [size, size],
    iconAnchor: [radius, radius],
    html: `
      <div style="
        position: relative;
        width: ${size}px;
        height: ${size}px;
        border-radius: 9999px;
        background: ${bgColor};
        color: #ffffff;
        border: 2px solid #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: transform 0.15s ease, background-color 0.15s ease;
        ${ringStyle}
      ">
        <svg width="${size * 0.52}" height="${size * 0.52}" viewBox="0 0 24 24" fill="none" style="color: #ffffff;">
          ${iconSvg}
        </svg>
        <span style="
          position: absolute;
          top: -6px;
          right: -6px;
          background: #0f172a;
          color: #f8fafc;
          border: 1px solid #ffffff;
          border-radius: 9999px;
          font-size: 9px;
          font-weight: 800;
          min-width: 15px;
          height: 15px;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 0 2px;
        ">${seq}</span>
        ${roadBadgeHtml}
      </div>
    `,
  });
}
