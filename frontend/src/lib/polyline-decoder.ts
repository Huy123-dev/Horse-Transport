/**
 * ============================================================================
 * EQUIDELI — GOOGLE ENCODED POLYLINE DECODER
 * ============================================================================
 * Hàm giải mã chuỗi Encoded Polyline của Google Maps Routes / Directions API
 * thành danh sách tọa độ { lat, lng } phục vụ vẽ tuyến đường trực quan trên bản đồ.
 * Thuật toán độc lập, không phụ thuộc thư viện ngoài, tối ưu hiệu năng.
 * ============================================================================
 */

export interface LatLngPoint {
  lat: number;
  lng: number;
}

/**
 * Giải mã chuỗi Encoded Polyline từ Google Routes API sang mảng { lat, lng }.
 *
 * @param encoded Chuỗi mã hóa trả về từ Google Routes API (routes.polyline.encodedPolyline)
 * @returns Mảng các điểm tọa độ WGS84 { lat, lng }
 */
export function decodePolyline(encoded?: string | null): LatLngPoint[] {
  if (!encoded || typeof encoded !== "string" || encoded.trim().length === 0) {
    return [];
  }

  const points: LatLngPoint[] = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;

  try {
    while (index < len) {
      let b: number;
      let shift = 0;
      let result = 0;

      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && index < len);

      const dlat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
      lat += dlat;

      shift = 0;
      result = 0;
      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && index < len);

      const dlng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
      lng += dlng;

      points.push({
        lat: lat / 1e5,
        lng: lng / 1e5,
      });
    }
  } catch (err) {
    console.error("[Equideli] Lỗi giải mã Encoded Polyline:", err);
    return [];
  }

  return points;
}
