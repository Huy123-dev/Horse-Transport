/**
 * ============================================================================
 * EQUIDELI — GOOGLE MAPS PLATFORM SINGLETON LOADER
 * ============================================================================
 * Module quản lý việc tải và khởi tạo Google Maps JavaScript API dùng chung.
 * Đảm bảo:
 * 1. Chỉ nạp SDK đúng 1 lần duy nhất trong toàn bộ vòng đời ứng dụng (Singleton).
 * 2. Tự động kiểm tra tính hợp lệ của VITE_GOOGLE_MAPS_API_KEY.
 * 3. Hỗ trợ Map ID và bộ kiểu giao diện Dark Mode cao cấp của EQUIDELI.
 * 4. Bắt lỗi xác thực bản đồ (gm_authFailure) và lỗi mạng có kiểm soát.
 * ============================================================================
 */

// Định nghĩa kiểu dữ liệu tối thiểu cho Google Maps API mà không cần cài thêm @types/google.maps
export type GoogleMaps = any;

export interface GoogleMapsLoadResult {
  isLoaded: boolean;
  isConfigured: boolean;
  google?: any;
  error?: string;
  errorCode?: "MISSING_API_KEY" | "NETWORK_ERROR" | "AUTH_FAILURE" | "UNKNOWN";
}

let loadPromise: Promise<GoogleMapsLoadResult> | null = null;
let authFailed = false;

// Bắt sự kiện lỗi xác thực khóa Google Maps (ví dụ API key sai, chưa bật billing hoặc sai referrer)
if (typeof window !== "undefined") {
  (window as any).gm_authFailure = () => {
    authFailed = true;
    console.error(
      "[EQUIDELI Maps] Lỗi xác thực Google Maps Platform: API Key không hợp lệ, chưa bật Maps JavaScript API, hoặc bị chặn bởi HTTP Referrer."
    );
  };
}

/**
 * Lấy Google Maps API Key từ biến môi trường Vite.
 * Trả về chuỗi rỗng nếu chưa cấu hình hoặc vẫn là giá trị placeholder.
 */
export function getGoogleMapsApiKey(): string {
  const key = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();
  if (
    !key ||
    key === "YOUR_GOOGLE_MAPS_API_KEY_HERE" ||
    key === "TODO" ||
    key === "undefined" ||
    key === "null"
  ) {
    return "";
  }
  return key;
}

/**
 * Lấy Map ID tùy chọn từ biến môi trường Vite.
 */
export function getGoogleMapsMapId(): string | undefined {
  const mapId = (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || "").trim();
  return mapId || undefined;
}

/**
 * Kiểm tra xem API Key đã được cấu hình hợp lệ chưa.
 */
export function isGoogleMapsConfigured(): boolean {
  return getGoogleMapsApiKey().length > 0;
}

/**
 * Tải Google Maps JavaScript API một lần duy nhất.
 */
export function loadGoogleMaps(): Promise<GoogleMapsLoadResult> {
  const apiKey = getGoogleMapsApiKey();

  if (!apiKey) {
    return Promise.resolve({
      isLoaded: false,
      isConfigured: false,
      errorCode: "MISSING_API_KEY",
      error:
        "Chưa cấu hình Google Maps API Key trong biến môi trường (VITE_GOOGLE_MAPS_API_KEY).",
    });
  }

  if (typeof window === "undefined") {
    return Promise.resolve({
      isLoaded: false,
      isConfigured: true,
      errorCode: "UNKNOWN",
      error: "Môi trường không hỗ trợ window object.",
    });
  }

  // Nếu window.google.maps đã sẵn sàng
  if ((window as any).google?.maps?.Map) {
    return Promise.resolve({
      isLoaded: true,
      isConfigured: true,
      google: (window as any).google,
    });
  }

  if (authFailed) {
    return Promise.resolve({
      isLoaded: false,
      isConfigured: true,
      errorCode: "AUTH_FAILURE",
      error:
        "Lỗi xác thực Google Maps API: Vui lòng kiểm tra lại quyền của API Key và HTTP Referrers trên Google Cloud Console.",
    });
  }

  // Tái sử dụng Promise đang tải dở dang để không nạp script nhiều lần
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise<GoogleMapsLoadResult>((resolve) => {
    // Kiểm tra xem thẻ script đã được nhúng vào DOM trước đó chưa
    const existingScript = document.querySelector('script[data-equideli-gmaps="true"]');
    if (existingScript) {
      existingScript.addEventListener("load", () => {
        if ((window as any).google?.maps) {
          resolve({ isLoaded: true, isConfigured: true, google: (window as any).google });
        } else {
          resolve({
            isLoaded: false,
            isConfigured: true,
            errorCode: "UNKNOWN",
            error: "Google Maps SDK đã tải nhưng không tìm thấy đối tượng google.maps.",
          });
        }
      });
      existingScript.addEventListener("error", () => {
        resolve({
          isLoaded: false,
          isConfigured: true,
          errorCode: "NETWORK_ERROR",
          error: "Không thể kết nối đến máy chủ Google Maps (maps.googleapis.com).",
        });
      });
      return;
    }

    const script = document.createElement("script");
    script.type = "text/javascript";
    script.dataset.equideliGmaps = "true";
    script.async = true;
    script.defer = true;

    // Nạp thư viện maps và marker (hỗ trợ Advanced Markers)
    const libraries = "maps,marker";
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&v=weekly&libraries=${libraries}&loading=async`;

    script.onload = () => {
      if (authFailed) {
        resolve({
          isLoaded: false,
          isConfigured: true,
          errorCode: "AUTH_FAILURE",
          error:
            "Lỗi xác thực khóa Google Maps Platform (gm_authFailure). Vui lòng kiểm tra Billing và quyền API Key.",
        });
        return;
      }

      if ((window as any).google?.maps) {
        resolve({
          isLoaded: true,
          isConfigured: true,
          google: (window as any).google,
        });
      } else {
        resolve({
          isLoaded: false,
          isConfigured: true,
          errorCode: "UNKNOWN",
          error: "Không thể khởi tạo đối tượng google.maps sau khi nạp SDK.",
        });
      }
    };

    script.onerror = () => {
      loadPromise = null;
      resolve({
        isLoaded: false,
        isConfigured: true,
        errorCode: "NETWORK_ERROR",
        error:
          "Không thể nạp Google Maps JavaScript API. Vui lòng kiểm tra kết nối mạng hoặc tường lửa.",
      });
    };

    document.head.appendChild(script);
  });

  return loadPromise;
}

/**
 * BỘ GIAO DIỆN DARK MODE CAO CẤP CỦA EQUIDELI DÀNH CHO GOOGLE MAPS
 * Tông màu chủ đạo: Nền nâu sẫm Espresso (#1c1815), đường giao thông nâu ấm (#2b221b),
 * mặt nước xanh than (#141c24), điểm nhấn vàng kim Gold (#d6a15d) và chữ màu kem (#d8c8b8).
 */
export const EQUIDELI_DARK_MAP_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#1c1815" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#1c1815" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#d8c8b8" }] },
  {
    featureType: "administrative.locality",
    elementType: "labels.text.fill",
    stylers: [{ color: "#d6a15d" }],
  },
  {
    featureType: "poi",
    elementType: "labels.text.fill",
    stylers: [{ color: "#bfa38a" }],
  },
  {
    featureType: "poi.park",
    elementType: "geometry",
    stylers: [{ color: "#232b21" }],
  },
  {
    featureType: "poi.park",
    elementType: "labels.text.fill",
    stylers: [{ color: "#6b8e23" }],
  },
  {
    featureType: "road",
    elementType: "geometry",
    stylers: [{ color: "#2b221b" }],
  },
  {
    featureType: "road",
    elementType: "geometry.stroke",
    stylers: [{ color: "#3d3027" }],
  },
  {
    featureType: "road",
    elementType: "labels.text.fill",
    stylers: [{ color: "#a89a8c" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry",
    stylers: [{ color: "#4a3828" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry.stroke",
    stylers: [{ color: "#2d2015" }],
  },
  {
    featureType: "road.highway",
    elementType: "labels.text.fill",
    stylers: [{ color: "#e2b87e" }],
  },
  {
    featureType: "transit",
    elementType: "geometry",
    stylers: [{ color: "#28201a" }],
  },
  {
    featureType: "transit.station",
    elementType: "labels.text.fill",
    stylers: [{ color: "#d6a15d" }],
  },
  {
    featureType: "water",
    elementType: "geometry",
    stylers: [{ color: "#141c24" }],
  },
  {
    featureType: "water",
    elementType: "labels.text.fill",
    stylers: [{ color: "#51748a" }],
  },
  {
    featureType: "water",
    elementType: "labels.text.stroke",
    stylers: [{ color: "#141c24" }],
  },
];
