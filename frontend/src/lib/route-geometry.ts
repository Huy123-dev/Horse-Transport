export interface LatLngPoint {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371;
const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/**
 * Kiểm tra tính hợp lệ của điểm tọa độ WGS84:
 * Tọa độ phải là số hữu hạn, vĩ độ [-90, 90], kinh độ [-180, 180].
 */
export function isValidCoord(p?: LatLngPoint | null): boolean {
  if (!p || typeof p !== "object") return false;
  const { lat, lng } = p;
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (isNaN(lat) || isNaN(lng)) return false;
  if (lat < -90 || lat > 90) return false;
  if (lng < -180 || lng > 180) return false;
  return true;
}

/**
 * Tính cự ly gần đúng trên mặt cầu (Spherical Approximation) giữa hai tọa độ WGS84
 * sử dụng công thức Haversine (bán kính chuẩn R = 6,371 km; bỏ qua độ dẹt elip của Trái Đất).
 *
 * Lưu ý nghiệp vụ: Đây là phép tính cự ly trắc địa gần đúng trên mặt cầu lý tưởng,
 * không thay thế cho khoảng cách đo đạc thực tế theo trắc địa WGS84 ellipsoid cao cấp
 * hoặc quãng đường hành trình thực tế của phương tiện.
 */
export function haversineKm(a: LatLngPoint, b: LatLngPoint): number {
  if (!isValidCoord(a) || !isValidCoord(b)) return Number.NaN;
  if (a.lat === b.lat && a.lng === b.lng) return 0;

  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;

  // Giới hạn giá trị trong [0, 1] để tránh lỗi làm tròn số thực
  const clampedH = Math.min(1, Math.max(0, h));
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clampedH));
}

/**
 * Nội suy đường cung tròn trắc địa (Great-Circle Geodesic Arc) giữa hai điểm trên mặt cầu.
 *
 * Lưu ý nghiệp vụ: Đây là đường cong hình học thể hiện khoảng cách ngắn nhất trên mặt cầu,
 * dùng để minh họa trực quan chặng vận chuyển hàng không (AIR), KHÔNG PHẢI là đường bay thực tế
 * của máy bay chuyên cơ Boeing (đường bay thực tế phải tuân theo hướng dẫn bay ATC, hành lang không phận,
 * vùng cấm bay quốc tế và điều kiện khí tượng).
 */
export function greatCirclePath(a: LatLngPoint, b: LatLngPoint, segments = 120): LatLngPoint[] {
  if (!isValidCoord(a) || !isValidCoord(b)) return [];
  if (segments < 1) segments = 1;

  // Trường hợp hai tọa độ trùng nhau
  if (a.lat === b.lat && a.lng === b.lng) return [{ lat: a.lat, lng: a.lng }];

  const lat1 = toRad(a.lat);
  const lng1 = toRad(a.lng);
  const lat2 = toRad(b.lat);
  const lng2 = toRad(b.lng);

  const d =
    2 *
    Math.asin(
      Math.sqrt(
        Math.min(
          1,
          Math.sin((lat2 - lat1) / 2) ** 2 +
            Math.cos(lat1) * Math.cos(lat2) * Math.sin((lng2 - lng1) / 2) ** 2,
        ),
      ),
    );

  // Nếu khoảng cách bằng 0 hoặc hai điểm đối cực (antipodal d = PI), trả về hai đầu mút
  if (d === 0 || isNaN(d) || Math.abs(d - Math.PI) < 1e-7) {
    return [{ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }];
  }

  const sinD = Math.sin(d);
  if (Math.abs(sinD) < 1e-9) {
    return [{ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }];
  }

  const points: LatLngPoint[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const f = i / segments;
    const A = Math.sin((1 - f) * d) / sinD;
    const B = Math.sin(f * d) / sinD;
    const x = A * Math.cos(lat1) * Math.cos(lng1) + B * Math.cos(lat2) * Math.cos(lng2);
    const y = A * Math.cos(lat1) * Math.sin(lng1) + B * Math.cos(lat2) * Math.sin(lng2);
    const z = A * Math.sin(lat1) + B * Math.sin(lat2);

    const lat = toDeg(Math.atan2(z, Math.sqrt(x * x + y * y)));
    let lng = toDeg(Math.atan2(y, x));

    // Chuẩn hóa kinh độ trong phạm vi [-180, 180] (xử lý kinh tuyến 180 độ - antimeridian)
    if (lng > 180) lng -= 360;
    if (lng < -180) lng += 360;

    points.push({ lat, lng });
  }
  return points;
}

export interface NearestOnPath {
  index: number;
  distanceKm: number;
}

/**
 * Tìm điểm gần nhất trên đường đi (theo các mẫu của path) và tính khoảng cách lệch tuyến.
 * Trường hợp không có polyline hoặc path rỗng, trả về index: -1 và khoảng cách vô cực.
 */
export function nearestOnPath(point: LatLngPoint, path: LatLngPoint[]): NearestOnPath {
  if (!isValidCoord(point) || !path || !Array.isArray(path) || path.length === 0) {
    return { index: -1, distanceKm: Number.POSITIVE_INFINITY };
  }

  let best: NearestOnPath = { index: -1, distanceKm: Number.POSITIVE_INFINITY };
  for (let i = 0; i < path.length; i += 1) {
    if (!isValidCoord(path[i])) continue;
    const distanceKm = haversineKm(point, path[i]);
    if (distanceKm < best.distanceKm) {
      best = { index: i, distanceKm };
    }
  }
  return best;
}

/**
 * Giảm số điểm của path để tính toán nhanh và nhẹ hơn (giữ lại điểm đầu và điểm cuối).
 * Xử lý an toàn khi path rỗng, targetCount < 1, hoặc path ngắn hơn maxPoints.
 */
export function samplePath(path: LatLngPoint[], maxPoints = 600): LatLngPoint[] {
  if (!path || !Array.isArray(path) || path.length === 0) return [];
  const targetCount = Math.floor(maxPoints);
  if (targetCount < 1) return [];
  if (path.length <= targetCount) return path;
  if (targetCount === 1) return [path[0]];

  const sampled: LatLngPoint[] = [];
  const step = (path.length - 1) / (targetCount - 1);
  for (let i = 0; i < targetCount; i += 1) {
    const idx = Math.min(path.length - 1, Math.round(i * step));
    sampled.push(path[idx]);
  }
  return sampled;
}
