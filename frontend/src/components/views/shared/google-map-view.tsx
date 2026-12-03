"use client";

/**
 * ============================================================================
 * EQUIDELI — GOOGLE MAP VIEW COMPONENT CAO CẤP (ADVANCED GOOGLE MAP VIEW)
 * ============================================================================
 * Thành phần hiển thị bản đồ số thực tế Google Maps Platform (Phase 1–5 & Map Enhancement):
 * 1. Tự động kiểm tra API Key và hiển thị hướng dẫn cấu hình nếu chưa có khóa.
 * 2. Tải bản đồ Google Maps với giao diện Dark Mode chuẩn EQUIDELI.
 * 3. Bộ điều khiển Map Controls tương tác: Zoom In/Out, Fit Bounds, Center Selected,
 *    Vị trí hiện tại (HTML5 Geolocation theo yêu cầu người dùng).
 * 4. Thanh tìm kiếm và bộ lọc đa tiêu chí: Tìm theo tên, mã IATA/ICAO, lọc theo quốc gia (5 nước),
 *    lọc theo loại địa điểm (Sân bay, Cảng, Kiểm dịch, Trường đua, Cửa khẩu...).
 * 5. Cơ chế Marker Clustering thông minh khi thu nhỏ (zoom < 8) tránh rối mắt với 35+ địa điểm.
 * 6. Lộ trình đa phương thức (Multimodal Routes):
 *    - ROAD: Polyline thực tế từ Google Routes API.
 *    - AIR: Cung tròn Geodesic cong tự nhiên (Great Circle) từ route-geometry.
 *    - SEA: Tuyến hàng hải kết nối cảng biển với nét đứt chuyên dụng.
 *    - TRANSFER: Điểm bàn giao trung chuyển phương thức.
 * 7. Live GPS Tracking: Marker xe di chuyển tức thời, góc xoay la bàn (heading),
 *    vòng tròn bán kính độ chính xác (accuracy), vệt đường đi thực tế (GPS Trail),
 *    và huy hiệu đánh giá độ tươi (LIVE, DELAYED, STALE, NO_GPS).
 * ============================================================================
 */

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import {
  loadGoogleMaps,
  isGoogleMapsConfigured,
  getGoogleMapsMapId,
  EQUIDELI_DARK_MAP_STYLE,
  type GoogleMapsLoadResult,
} from "@/lib/google-maps-loader";
import { decodePolyline, type LatLngPoint } from "@/lib/polyline-decoder";
import { greatCirclePath } from "@/lib/route-geometry";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  MapPin,
  RefreshCw,
  ExternalLink,
  ShieldAlert,
  Plane,
  Ship,
  ShieldCheck,
  Trophy,
  Heart,
  Landmark,
  Truck,
  Flag,
  CheckCircle2,
  AlertTriangle,
  Info,
  Maximize2,
  Layers,
  Search,
  X,
  Locate,
  Plus,
  Minus,
  Compass,
  Radio,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Route,
} from "lucide-react";

export type MapMarkerCategory =
  | "ORIGIN"
  | "TRANSIT"
  | "DESTINATION"
  | "AIRPORT"
  | "SEAPORT"
  | "QUARANTINE"
  | "RACECOURSE"
  | "CARE"
  | "BORDER"
  | "TRACKING"
  | "TRANSFER";

export interface MultimodalLegView {
  legId: string;
  sequenceNo: number;
  transportMode: "ROAD" | "AIR" | "SEA" | "TRANSFER" | string;
  origin?: { lat: number; lng: number; name?: string } | null;
  destination?: { lat: number; lng: number; name?: string } | null;
  encodedPolyline?: string | null;
  title?: string;
  carrierOrDetails?: string;
  status?: string | null;
}

export interface MapMarkerData {
  id: string;
  lat: number;
  lng: number;
  title: string;
  type?: MapMarkerCategory | string;
  sequenceNo?: number;
  code?: string | null;
  countryCode?: string | null;
  country?: string | null;
  city?: string | null;
  address?: string | null;
  routeRole?: string | null;
  horseHandlingCapability?: "VERIFIED" | "UNVERIFIED" | "NOT_ALLOWED" | string | null;
  status?: string | null;
  reportedAt?: string | null;
  notes?: string | null;
  isCompleted?: boolean;
  source?: "GPS" | "MANUAL" | string;
  accuracyMeters?: number | null;
  speedMps?: number | null;
  headingDegrees?: number | null;
}

export interface GoogleMapViewProps {
  markers?: MapMarkerData[];
  selectedMarkerId?: string | null;
  onMarkerSelect?: (marker: MapMarkerData | null) => void;
  polyline?: string | null;
  polylinePoints?: LatLngPoint[];
  polylineColor?: string;
  polylineWidth?: number;
  polylineOpacity?: number;
  multimodalLegs?: MultimodalLegView[];
  latestGpsLocation?: {
    lat: number;
    lng: number;
    accuracyMeters?: number | null;
    speedMps?: number | null;
    headingDegrees?: number | null;
    reportedAt?: string | null;
    reportedByName?: string | null;
    milestone?: string | null;
    source?: string;
    isLive?: boolean;
    stalenessStatus?: "LIVE" | "DELAYED" | "STALE" | "NO_GPS";
  } | null;
  gpsTrail?: Array<{
    lat: number;
    lng: number;
    reportedAt?: string | null;
    speedMps?: number | null;
    accuracyMeters?: number | null;
    source?: string;
  }>;
  showGpsTrail?: boolean;
  showAccuracyCircle?: boolean;
  disclaimerText?: string;
  center?: { lat: number; lng: number };
  zoom?: number;
  className?: string;
  height?: string | number;
  showCategoryLegend?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  title?: string;
  description?: string;
  showSearchAndFilter?: boolean;
  showLocationList?: boolean;
  enableClustering?: boolean;
}

/** Cấu hình màu sắc và nhãn theo từng nhóm marker */
const MARKER_CONFIGS: Record<
  string,
  { color: string; label: string; icon: string; bg: string }
> = {
  ORIGIN: { color: "#10b981", bg: "#064e3b", label: "Điểm xuất phát", icon: "🚩" },
  DESTINATION: { color: "#f43f5e", bg: "#881337", label: "Điểm đến", icon: "🏁" },
  TRANSIT: { color: "#f59e0b", bg: "#78350f", label: "Trung chuyển", icon: "📍" },
  AIRPORT: { color: "#0ea5e9", bg: "#0c4a6e", label: "Sân bay hàng hóa", icon: "✈️" },
  SEAPORT: { color: "#06b6d4", bg: "#164e63", label: "Cảng biển", icon: "⚓" },
  QUARANTINE: { color: "#8b5cf6", bg: "#4c1d95", label: "Kiểm dịch thú y", icon: "🛡️" },
  RACECOURSE: { color: "#d97706", bg: "#78350f", label: "Trường đua", icon: "🏆" },
  CARE: { color: "#ef4444", bg: "#7f1d1d", label: "Bệnh viện / Chăm sóc", icon: "🏥" },
  BORDER: { color: "#64748b", bg: "#334155", label: "Cửa khẩu / Hải quan", icon: "🛂" },
  TRACKING: { color: "#d6a15d", bg: "#4a3525", label: "Mốc hành trình", icon: "🚛" },
  GPS: { color: "#10b981", bg: "#064e3b", label: "Định vị GPS", icon: "📡" },
  MANUAL: { color: "#d6a15d", bg: "#4a3525", label: "Mốc thủ công", icon: "📌" },
  TRANSFER: { color: "#f59e0b", bg: "#78350f", label: "Điểm bàn giao", icon: "🔄" },
};

const COUNTRIES = [
  { code: "ALL", label: "Tất cả quốc gia" },
  { code: "VNM", label: "Việt Nam (VNM)" },
  { code: "JPN", label: "Nhật Bản (JPN)" },
  { code: "HKG", label: "Hồng Kông (HKG)" },
  { code: "SGP", label: "Singapore (SGP)" },
  { code: "THA", label: "Thái Lan (THA)" },
];

const CATEGORIES = [
  { code: "ALL", label: "Tất cả loại điểm" },
  { code: "AIRPORT", label: "✈️ Sân bay" },
  { code: "SEAPORT", label: "⚓ Cảng biển" },
  { code: "QUARANTINE", label: "🛡️ Trạm kiểm dịch" },
  { code: "RACECOURSE", label: "🏆 Trường đua" },
  { code: "BORDER", label: "🛂 Cửa khẩu" },
  { code: "CARE", label: "🏥 Chăm sóc / Y tế" },
  { code: "TRACKING", label: "🚛 Mốc hành trình" },
];

/** Tạo Data URI SVG marker tùy biến với màu sắc và số thứ tự */
function createMarkerSvgUri(
  color: string,
  symbolText?: string,
  sequenceNo?: number
): string {
  const innerText = sequenceNo !== undefined ? String(sequenceNo) : symbolText || "";
  const fontSize = sequenceNo !== undefined ? (sequenceNo > 9 ? "11" : "13") : "11";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="46" viewBox="0 0 36 46">
    <defs>
      <filter id="shadow" x="-20%" y="-10%" width="140%" height="130%">
        <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000000" flood-opacity="0.6"/>
      </filter>
    </defs>
    <path d="M18 0C8.06 0 0 8.06 0 18c0 13.5 18 28 18 28s18-14.5 18-28C36 8.06 27.94 0 18 0z" fill="${color}" stroke="#ffffff" stroke-width="1.5" filter="url(#shadow)"/>
    <circle cx="18" cy="18" r="11" fill="#1c1815" stroke="#ffffff" stroke-width="1"/>
    <text x="18" y="22" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="${fontSize}" font-weight="bold" fill="#ffffff" text-anchor="middle">${innerText}</text>
  </svg>`;

  return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
}

/** Tạo icon cluster tròn gom nhóm marker khi zoom out */
function createClusterSvgUri(count: number): string {
  const size = count < 10 ? 38 : count < 50 ? 44 : 50;
  const radius = size / 2 - 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="#D6A15D" stroke="#ffffff" stroke-width="2"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${radius - 4}" fill="#1c1815" stroke="#D6A15D" stroke-width="1.5"/>
    <text x="${size / 2}" y="${size / 2 + 5}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="${count > 99 ? 12 : 14}" font-weight="bold" fill="#D6A15D" text-anchor="middle">${count}</text>
  </svg>`;
  return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
}

export function GoogleMapView({
  markers = [],
  selectedMarkerId,
  onMarkerSelect,
  polyline,
  polylinePoints,
  polylineColor = "#D6A15D",
  polylineWidth = 4,
  polylineOpacity = 0.85,
  multimodalLegs = [],
  latestGpsLocation,
  gpsTrail = [],
  showGpsTrail = true,
  showAccuracyCircle = true,
  disclaimerText,
  center = { lat: 18.5, lng: 106.5 }, // Trung tâm Đông Nam Á / Đông Á
  zoom = 5,
  className = "",
  height = 420,
  showCategoryLegend = true,
  emptyTitle = "Chưa có điểm hiển thị trên bản đồ",
  emptyDescription = "Danh sách địa điểm hoặc các điểm dừng hiện tại chưa có tọa độ hợp lệ.",
  title,
  description,
  showSearchAndFilter = true,
  showLocationList = false,
  enableClustering = true,
}: GoogleMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const markersRef = useRef<Map<string, any>>(new Map());
  const clusterMarkersRef = useRef<any[]>([]);
  const polylineInstanceRef = useRef<any>(null);
  const multimodalOverlaysRef = useRef<any[]>([]);
  const latestGpsMarkerRef = useRef<any>(null);
  const gpsAccuracyCircleRef = useRef<any>(null);
  const gpsTrailPolylineRef = useRef<any>(null);
  const userLocationMarkerRef = useRef<any>(null);
  const userLocationCircleRef = useRef<any>(null);
  const infoWindowRef = useRef<any>(null);

  // Bộ lọc phương thức vận chuyển đa phương thức
  const [activeModeFilter, setActiveModeFilter] = useState<string>("ALL");

  // Tìm kiếm & Bộ lọc địa điểm
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCountry, setSelectedCountry] = useState<string>("ALL");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [isFilterOpen, setIsFilterOpen] = useState<boolean>(false);
  const [isListExpanded, setIsListExpanded] = useState<boolean>(showLocationList);
  const [currentZoom, setCurrentZoom] = useState<number>(zoom);
  const [locatingUser, setLocatingUser] = useState<boolean>(false);

  const [loadState, setLoadState] = useState<GoogleMapsLoadResult>({
    isLoaded: false,
    isConfigured: isGoogleMapsConfigured(),
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [retryCount, setRetryCount] = useState<number>(0);
  const [showConfigModal, setShowConfigModal] = useState<boolean>(false);
  const [showCoordsModal, setShowCoordsModal] = useState<boolean>(false);

  // Lọc danh sách marker hợp lệ
  const validMarkers = useMemo(() => {
    return markers.filter(
      (m) =>
        m &&
        typeof m.lat === "number" &&
        !isNaN(m.lat) &&
        typeof m.lng === "number" &&
        !isNaN(m.lng) &&
        m.lat >= -90 &&
        m.lat <= 90 &&
        m.lng >= -180 &&
        m.lng <= 180
    );
  }, [markers]);

  // Lọc danh sách hiển thị theo search query, country và category
  const filteredMarkers = useMemo(() => {
    return validMarkers.filter((m) => {
      // 1. Text Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const titleMatch = m.title.toLowerCase().includes(q);
        const codeMatch = (m.code || "").toLowerCase().includes(q);
        const cityMatch = (m.city || "").toLowerCase().includes(q);
        const countryMatch = (m.country || "").toLowerCase().includes(q);
        const addressMatch = (m.address || "").toLowerCase().includes(q);
        if (!titleMatch && !codeMatch && !cityMatch && !countryMatch && !addressMatch) {
          return false;
        }
      }
      // 2. Country Filter
      if (selectedCountry !== "ALL") {
        const cCode = (m.countryCode || "").toUpperCase();
        if (cCode !== selectedCountry) return false;
      }
      // 3. Category Filter
      if (selectedCategory !== "ALL") {
        const cat = (m.type || "").toUpperCase();
        if (!cat.includes(selectedCategory)) return false;
      }
      return true;
    });
  }, [validMarkers, searchQuery, selectedCountry, selectedCategory]);

  const hasActiveFilters = searchQuery.trim() !== "" || selectedCountry !== "ALL" || selectedCategory !== "ALL";

  const handleResetFilters = useCallback(() => {
    setSearchQuery("");
    setSelectedCountry("ALL");
    setSelectedCategory("ALL");
  }, []);

  // Khởi tạo và nạp Google Maps SDK
  const initMapSdk = useCallback(async () => {
    setLoading(true);
    try {
      const result = await loadGoogleMaps();
      setLoadState(result);
    } catch (e: any) {
      setLoadState({
        isLoaded: false,
        isConfigured: isGoogleMapsConfigured(),
        errorCode: "UNKNOWN",
        error: e?.message || "Không thể khởi tạo bản đồ.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void initMapSdk();
  }, [initMapSdk, retryCount]);

  // Xây dựng nội dung InfoWindow HTML chuẩn Dark Mode
  const buildInfoWindowContent = useCallback((marker: MapMarkerData) => {
    const config = MARKER_CONFIGS[marker.type || "TRANSIT"] || MARKER_CONFIGS.TRANSIT;
    const capabilityBadge =
      marker.horseHandlingCapability === "VERIFIED"
        ? '<span style="background-color:rgba(16,185,129,0.15);color:#34d399;border:1px solid rgba(16,185,129,0.4);padding:2px 6px;border-radius:4px;font-size:10px;font-weight:600;">✓ Tiếp nhận ngựa: Đạt chuẩn</span>'
        : marker.horseHandlingCapability === "NOT_ALLOWED"
        ? '<span style="background-color:rgba(239,68,68,0.15);color:#f87171;border:1px solid rgba(239,68,68,0.4);padding:2px 6px;border-radius:4px;font-size:10px;font-weight:600;">⛔ CẤM BỐC DỠ NGỰA SỐNG</span>'
        : marker.horseHandlingCapability === "UNVERIFIED"
        ? '<span style="background-color:rgba(245,158,11,0.15);color:#fbbf24;border:1px solid rgba(245,158,11,0.4);padding:2px 6px;border-radius:4px;font-size:10px;font-weight:600;">⚠ Chưa kiểm chứng thực địa</span>'
        : "";

    const sourceBadge =
      marker.source === "GPS"
        ? '<span style="background-color:rgba(16,185,129,0.2);color:#34d399;border:1px solid rgba(16,185,129,0.5);padding:1px 5px;border-radius:4px;font-size:9px;font-weight:700;">📡 GPS TỰ ĐỘNG</span>'
        : marker.source === "MANUAL"
        ? '<span style="background-color:rgba(214,161,93,0.2);color:#D6A15D;border:1px solid rgba(214,161,93,0.5);padding:1px 5px;border-radius:4px;font-size:9px;font-weight:700;">📌 MỐC THỦ CÔNG</span>'
        : "";

    const telemetryDetails =
      marker.accuracyMeters != null || marker.speedMps != null || marker.headingDegrees != null
        ? `<div style="margin:6px 0 2px 0;padding:4px 6px;background:rgba(0,0,0,0.3);border-radius:4px;font-size:10px;color:#d8c8b8;display:grid;grid-template-columns:1fr 1fr;gap:2px;">
            ${marker.accuracyMeters != null ? `<span>Độ chính xác: <strong style="color:#34d399;">±${Math.round(marker.accuracyMeters)}m</strong></span>` : ""}
            ${marker.speedMps != null ? `<span>Vận tốc: <strong style="color:#d6a15d;">${(marker.speedMps * 3.6).toFixed(1)} km/h</strong></span>` : ""}
            ${marker.headingDegrees != null ? `<span>Hướng: <strong>${Math.round(marker.headingDegrees)}°</strong></span>` : ""}
           </div>`
        : "";

    return `
      <div style="background-color:#1c1815;color:#f5ede3;padding:12px;border-radius:8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:280px;line-height:1.4;border:1px solid rgba(214,161,93,0.35);box-shadow:0 8px 24px rgba(0,0,0,0.6);">
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
          <span style="font-size:14px;">${config.icon}</span>
          <span style="background-color:${config.color}25;color:${config.color};font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;text-transform:uppercase;">
            ${config.label}${marker.sequenceNo ? ` #${marker.sequenceNo}` : ""}
          </span>
          ${sourceBadge}
          ${marker.code ? `<span style="font-family:monospace;font-size:10px;color:#d6a15d;margin-left:auto;">${marker.code}</span>` : ""}
        </div>
        <h4 style="margin:0 0 4px 0;font-size:13px;font-weight:700;color:#ffffff;">${marker.title}</h4>
        ${marker.city || marker.country ? `<p style="margin:0 0 6px 0;font-size:11px;color:#d8c8b8;">📍 ${[marker.city, marker.country].filter(Boolean).join(", ")}</p>` : ""}
        ${marker.address ? `<p style="margin:0 0 6px 0;font-size:10px;color:#a89a8c;line-height:1.3;">${marker.address}</p>` : ""}
        ${capabilityBadge ? `<div style="margin:6px 0;">${capabilityBadge}</div>` : ""}
        ${telemetryDetails}
        <div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.1);display:flex;justify-content:space-between;align-items:center;font-size:10px;color:#8c7e72;">
          <span>Tọa độ:</span>
          <span style="font-family:monospace;color:#d8c8b8;">${marker.lat.toFixed(4)}, ${marker.lng.toFixed(4)}</span>
        </div>
        ${marker.reportedAt ? `<p style="margin:4px 0 0 0;font-size:10px;color:#d6a15d;">Cập nhật: ${new Date(marker.reportedAt).toLocaleString("vi-VN")}</p>` : ""}
        ${marker.notes ? `<p style="margin:4px 0 0 0;font-size:10px;font-style:italic;color:#a89a8c;">"${marker.notes}"</p>` : ""}
      </div>
    `;
  }, []);

  // Khởi tạo bản đồ Google Maps một lần khi SDK tải xong
  useEffect(() => {
    if (!loadState.isLoaded || !mapContainerRef.current) return;

    const google = (window as any).google;
    if (!google?.maps) return;

    if (!mapInstanceRef.current) {
      const mapId = getGoogleMapsMapId();
      const mapOptions: any = {
        center,
        zoom,
        disableDefaultUI: true, // Tùy biến thanh điều khiển riêng chuẩn UX
        zoomControl: false,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        backgroundColor: "#1c1815",
      };

      if (mapId) {
        mapOptions.mapId = mapId;
      } else {
        mapOptions.styles = EQUIDELI_DARK_MAP_STYLE;
      }

      const map = new google.maps.Map(mapContainerRef.current, mapOptions);
      mapInstanceRef.current = map;
      infoWindowRef.current = new google.maps.InfoWindow({
        disableAutoPan: false,
      });

      // Lắng nghe thay đổi mức zoom để điều chỉnh clustering
      map.addListener("zoom_changed", () => {
        setCurrentZoom(map.getZoom() || 5);
      });
    }
  }, [loadState.isLoaded, center, zoom]);

  // Cập nhật marker, clustering và auto-fit bounds
  useEffect(() => {
    if (!loadState.isLoaded || !mapInstanceRef.current) return;
    const google = (window as any).google;
    if (!google?.maps) return;

    const map = mapInstanceRef.current;
    const currentMarkersMap = markersRef.current;

    // 1. Dọn dẹp marker đơn lẻ cũ
    currentMarkersMap.forEach((markerObj) => markerObj.setMap(null));
    currentMarkersMap.clear();

    // 2. Dọn dẹp marker cụm cũ (clusters)
    clusterMarkersRef.current.forEach((cluster) => cluster.setMap(null));
    clusterMarkersRef.current = [];

    if (filteredMarkers.length === 0) return;

    const shouldCluster = enableClustering && filteredMarkers.length > 8 && currentZoom < 7;

    if (shouldCluster) {
      // Thực hiện spatial bucketing đơn giản (theo lưới tọa độ WGS84 tương ứng mức zoom)
      const gridSize = currentZoom <= 4 ? 6.0 : currentZoom <= 5 ? 4.0 : 2.5;
      const clustersMap = new Map<string, { lat: number; lng: number; count: number; markers: MapMarkerData[] }>();

      filteredMarkers.forEach((m) => {
        const gridKey = `${Math.floor(m.lat / gridSize)},${Math.floor(m.lng / gridSize)}`;
        const existing = clustersMap.get(gridKey);
        if (existing) {
          existing.lat = (existing.lat * existing.count + m.lat) / (existing.count + 1);
          existing.lng = (existing.lng * existing.count + m.lng) / (existing.count + 1);
          existing.count += 1;
          existing.markers.push(m);
        } else {
          clustersMap.set(gridKey, { lat: m.lat, lng: m.lng, count: 1, markers: [m] });
        }
      });

      clustersMap.forEach((c) => {
        if (c.count === 1) {
          // Chỉ có 1 marker trong ô lưới, vẽ marker thông thường
          const m = c.markers[0];
          const cfg = MARKER_CONFIGS[m.type || "TRANSIT"] || MARKER_CONFIGS.TRANSIT;
          const markerObj = new google.maps.Marker({
            position: { lat: m.lat, lng: m.lng },
            map,
            title: m.title,
            icon: {
              url: createMarkerSvgUri(cfg.color, cfg.icon, m.sequenceNo),
              scaledSize: new google.maps.Size(32, 40),
              anchor: new google.maps.Point(16, 40),
            },
          });
          markerObj.addListener("click", () => {
            if (infoWindowRef.current) {
              infoWindowRef.current.setContent(buildInfoWindowContent(m));
              infoWindowRef.current.open(map, markerObj);
            }
            onMarkerSelect?.(m);
          });
          currentMarkersMap.set(m.id, markerObj);
        } else {
          // Nhiều marker -> vẽ cluster badge
          const clusterMarker = new google.maps.Marker({
            position: { lat: c.lat, lng: c.lng },
            map,
            title: `Cụm ${c.count} địa điểm vận chuyển (Bấm để phóng to xem chi tiết)`,
            icon: {
              url: createClusterSvgUri(c.count),
              scaledSize: new google.maps.Size(42, 42),
              anchor: new google.maps.Point(21, 21),
            },
          });
          clusterMarker.addListener("click", () => {
            map.setCenter({ lat: c.lat, lng: c.lng });
            map.setZoom(map.getZoom() + 3);
          });
          clusterMarkersRef.current.push(clusterMarker);
        }
      });
    } else {
      // Vẽ từng marker riêng lẻ chi tiết
      filteredMarkers.forEach((markerData) => {
        const config = MARKER_CONFIGS[markerData.type || "TRANSIT"] || MARKER_CONFIGS.TRANSIT;
        const svgIcon = createMarkerSvgUri(config.color, config.icon, markerData.sequenceNo);

        const markerObj = new google.maps.Marker({
          position: { lat: markerData.lat, lng: markerData.lng },
          map,
          title: markerData.title,
          icon: {
            url: svgIcon,
            scaledSize: new google.maps.Size(32, 40),
            anchor: new google.maps.Point(16, 40),
          },
        });

        markerObj.addListener("click", () => {
          if (infoWindowRef.current) {
            infoWindowRef.current.setContent(buildInfoWindowContent(markerData));
            infoWindowRef.current.open(map, markerObj);
          }
          onMarkerSelect?.(markerData);
        });

        currentMarkersMap.set(markerData.id, markerObj);
      });
    }
  }, [loadState.isLoaded, filteredMarkers, enableClustering, currentZoom, buildInfoWindowContent, onMarkerSelect]);

  // Fit bounds khi filteredMarkers thay đổi hoặc người dùng yêu cầu
  const fitAllMarkers = useCallback(() => {
    if (!loadState.isLoaded || !mapInstanceRef.current || filteredMarkers.length === 0) return;
    const google = (window as any).google;
    if (!google?.maps) return;

    const map = mapInstanceRef.current;
    if (filteredMarkers.length === 1) {
      map.setCenter({ lat: filteredMarkers[0].lat, lng: filteredMarkers[0].lng });
      map.setZoom(12);
    } else {
      const bounds = new google.maps.LatLngBounds();
      filteredMarkers.forEach((m) => bounds.extend({ lat: m.lat, lng: m.lng }));
      map.fitBounds(bounds, { top: 40, right: 40, bottom: 40, left: 40 });
    }
  }, [loadState.isLoaded, filteredMarkers]);

  // Tự động fit bounds ở lần tải ban đầu nếu có marker
  useEffect(() => {
    if (filteredMarkers.length > 0) {
      fitAllMarkers();
    }
  }, [filteredMarkers.length]);

  // Lắng nghe khi selectedMarkerId thay đổi từ bên ngoài (chọn trong danh sách / bảng)
  useEffect(() => {
    if (!selectedMarkerId || !mapInstanceRef.current) return;
    const markerObj = markersRef.current.get(selectedMarkerId);
    const markerData = validMarkers.find((m) => m.id === selectedMarkerId);

    if (markerData) {
      mapInstanceRef.current.panTo({ lat: markerData.lat, lng: markerData.lng });
      mapInstanceRef.current.setZoom(Math.max(mapInstanceRef.current.getZoom(), 11));
      if (markerObj && infoWindowRef.current) {
        infoWindowRef.current.setContent(buildInfoWindowContent(markerData));
        infoWindowRef.current.open(mapInstanceRef.current, markerObj);
      }
    }
  }, [selectedMarkerId, validMarkers, buildInfoWindowContent]);

  // Vẽ và đồng bộ Polyline lộ trình từ Google Routes API
  useEffect(() => {
    if (!loadState.isLoaded || !mapInstanceRef.current) return;
    const google = (window as any).google;
    if (!google?.maps) return;

    const map = mapInstanceRef.current;

    if (polylineInstanceRef.current) {
      polylineInstanceRef.current.setMap(null);
      polylineInstanceRef.current = null;
    }

    const points = polylinePoints && polylinePoints.length > 0
      ? polylinePoints
      : decodePolyline(polyline);

    if (points.length === 0) return;

    const path = points.map((p) => ({ lat: p.lat, lng: p.lng }));
    const polylineObj = new google.maps.Polyline({
      path,
      geodesic: true,
      strokeColor: polylineColor,
      strokeOpacity: polylineOpacity,
      strokeWeight: polylineWidth,
      map,
    });

    polylineInstanceRef.current = polylineObj;

    if (filteredMarkers.length <= 1 && points.length > 1) {
      const bounds = new google.maps.LatLngBounds();
      points.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, { top: 40, right: 40, bottom: 40, left: 40 });
    }
  }, [
    loadState.isLoaded,
    polyline,
    polylinePoints,
    polylineColor,
    polylineWidth,
    polylineOpacity,
    filteredMarkers.length,
  ]);

  // Vẽ và đồng bộ các chặng vận chuyển đa phương thức (ROAD, AIR Geodesic Arc, SEA Nautical, TRANSFER)
  useEffect(() => {
    if (!loadState.isLoaded || !mapInstanceRef.current) return;
    const google = (window as any).google;
    if (!google?.maps) return;

    const map = mapInstanceRef.current;

    multimodalOverlaysRef.current.forEach((overlay) => overlay.setMap(null));
    multimodalOverlaysRef.current = [];

    if (!multimodalLegs || multimodalLegs.length === 0) return;

    const filteredLegs = activeModeFilter === "ALL"
      ? multimodalLegs
      : multimodalLegs.filter((l) => l.transportMode === activeModeFilter);

    if (filteredLegs.length === 0) return;

    const bounds = new google.maps.LatLngBounds();

    filteredLegs.forEach((leg) => {
      const mode = (leg.transportMode || "").toUpperCase();
      const orig = leg.origin;
      const dest = leg.destination;

      if (mode === "ROAD") {
        let path: Array<{ lat: number; lng: number }> = [];
        if (leg.encodedPolyline) {
          path = decodePolyline(leg.encodedPolyline);
        } else if (orig?.lat != null && orig?.lng != null && dest?.lat != null && dest?.lng != null) {
          path = [{ lat: orig.lat, lng: orig.lng }, { lat: dest.lat, lng: dest.lng }];
        }

        if (path.length > 0) {
          path.forEach((pt) => bounds.extend(pt));
          const roadLine = new google.maps.Polyline({
            path,
            geodesic: true,
            strokeColor: "#D6A15D", // Equideli Gold
            strokeOpacity: 0.9,
            strokeWeight: 4,
            map,
          });

          roadLine.addListener("click", (e: any) => {
            if (infoWindowRef.current) {
              infoWindowRef.current.setContent(`
                <div style="background-color:#1c1815;color:#f5ede3;padding:10px;border-radius:6px;font-size:12px;border:1px solid #D6A15D;">
                  <span style="color:#D6A15D;font-weight:bold;">Chặng #${leg.sequenceNo}: Đường bộ (ROAD)</span>
                  <p style="margin:4px 0 0 0;">${leg.title || leg.carrierOrDetails || "Xe tải chuyên dụng vận chuyển ngựa đua"}</p>
                </div>
              `);
              infoWindowRef.current.setPosition(e.latLng);
              infoWindowRef.current.open(map);
            }
          });
          multimodalOverlaysRef.current.push(roadLine);
        }
      } else if (mode === "AIR") {
        if (orig?.lat != null && orig?.lng != null && dest?.lat != null && dest?.lng != null) {
          const origPt = { lat: orig.lat, lng: orig.lng };
          const destPt = { lat: dest.lat, lng: dest.lng };

          // Áp dụng thuật toán Great Circle từ route-geometry để tạo cung đường bay cong tự nhiên
          const arcPoints = greatCirclePath(origPt, destPt, 80);
          arcPoints.forEach((p) => bounds.extend(p));

          const lineSymbol = {
            path: "M 0,-1 0,1",
            strokeOpacity: 1,
            scale: 3,
            strokeColor: "#38bdf8",
          };

          const airLine = new google.maps.Polyline({
            path: arcPoints,
            geodesic: true,
            strokeColor: "#38bdf8",
            strokeOpacity: 0,
            icons: [{ icon: lineSymbol, offset: "0", repeat: "16px" }],
            map,
          });

          const midPoint = arcPoints[Math.floor(arcPoints.length / 2)];
          const airIcon = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`
            <svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">
              <circle cx="15" cy="15" r="13" fill="#0369a1" stroke="#38bdf8" stroke-width="2"/>
              <text x="15" y="19" font-size="14" text-anchor="middle" fill="#ffffff">✈️</text>
            </svg>
          `)}`;

          const airMarker = new google.maps.Marker({
            position: midPoint,
            map,
            title: `Chặng #${leg.sequenceNo}: Hàng không (AIR) - ${leg.carrierOrDetails || ""}`,
            icon: {
              url: airIcon,
              scaledSize: new google.maps.Size(26, 26),
              anchor: new google.maps.Point(13, 13),
            },
          });

          airMarker.addListener("click", () => {
            if (infoWindowRef.current) {
              infoWindowRef.current.setContent(`
                <div style="background-color:#1c1815;color:#f5ede3;padding:10px;border-radius:6px;font-size:12px;border:1px solid #38bdf8;">
                  <span style="color:#38bdf8;font-weight:bold;">Chặng #${leg.sequenceNo}: Hàng không (AIR)</span>
                  <p style="margin:4px 0 0 0;">${orig.name || "Sân bay đi"} ✈️ ${dest.name || "Sân bay đến"}</p>
                  <p style="margin:2px 0 0 0;color:#93c5fd;">${leg.carrierOrDetails || "Chuyên cơ vận chuyển ngựa thể thao"}</p>
                  <p style="margin:4px 0 0 0;font-size:10px;color:#a89a8c;font-style:italic;">* Đường cong Geodesic minh họa lộ trình giữa 2 sân bay</p>
                </div>
              `);
              infoWindowRef.current.open(map, airMarker);
            }
          });

          multimodalOverlaysRef.current.push(airLine, airMarker);
        }
      } else if (mode === "SEA") {
        if (orig?.lat != null && orig?.lng != null && dest?.lat != null && dest?.lng != null) {
          const origPt = { lat: orig.lat, lng: orig.lng };
          const destPt = { lat: dest.lat, lng: dest.lng };
          bounds.extend(origPt);
          bounds.extend(destPt);

          const lineSymbol = {
            path: "M 0,-1 0,1",
            strokeOpacity: 1,
            scale: 3,
            strokeColor: "#06b6d4",
          };

          const seaLine = new google.maps.Polyline({
            path: [origPt, destPt],
            geodesic: true,
            strokeColor: "#06b6d4",
            strokeOpacity: 0,
            icons: [{ icon: lineSymbol, offset: "0", repeat: "16px" }],
            map,
          });

          const midLat = (orig.lat + dest.lat) / 2;
          const midLng = (orig.lng + dest.lng) / 2;
          const seaIcon = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`
            <svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">
              <circle cx="15" cy="15" r="13" fill="#155e75" stroke="#06b6d4" stroke-width="2"/>
              <text x="15" y="19" font-size="14" text-anchor="middle" fill="#ffffff">⚓</text>
            </svg>
          `)}`;

          const seaMarker = new google.maps.Marker({
            position: { lat: midLat, lng: midLng },
            map,
            title: `Chặng #${leg.sequenceNo}: Đường biển (SEA) - ${leg.carrierOrDetails || ""}`,
            icon: {
              url: seaIcon,
              scaledSize: new google.maps.Size(26, 26),
              anchor: new google.maps.Point(13, 13),
            },
          });

          seaMarker.addListener("click", () => {
            if (infoWindowRef.current) {
              infoWindowRef.current.setContent(`
                <div style="background-color:#1c1815;color:#f5ede3;padding:10px;border-radius:6px;font-size:12px;border:1px solid #06b6d4;">
                  <span style="color:#06b6d4;font-weight:bold;">Chặng #${leg.sequenceNo}: Đường biển / Phà (SEA)</span>
                  <p style="margin:4px 0 0 0;">${orig.name || "Cảng biển xuất phát"} ⚓ ${dest.name || "Cảng biển cập bến"}</p>
                  <p style="margin:2px 0 0 0;color:#67e8f9;">${leg.carrierOrDetails || "Tàu chuyên dụng / Phà vận chuyển"}</p>
                  <p style="margin:4px 0 0 0;font-size:10px;color:#a89a8c;font-style:italic;">* Tuyến hàng hải kết nối giữa 2 cảng biển</p>
                </div>
              `);
              infoWindowRef.current.open(map, seaMarker);
            }
          });

          multimodalOverlaysRef.current.push(seaLine, seaMarker);
        }
      } else if (mode === "TRANSFER") {
        if (orig?.lat != null && orig?.lng != null) {
          const transferPt = { lat: orig.lat, lng: orig.lng };
          bounds.extend(transferPt);

          const transferIcon = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`
            <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
              <circle cx="16" cy="16" r="14" fill="#78350f" stroke="#f59e0b" stroke-width="2"/>
              <text x="16" y="21" font-size="15" text-anchor="middle" fill="#ffffff">🔄</text>
            </svg>
          `)}`;

          const transferMarker = new google.maps.Marker({
            position: transferPt,
            map,
            title: `Điểm bàn giao trung chuyển phương thức #${leg.sequenceNo}`,
            icon: {
              url: transferIcon,
              scaledSize: new google.maps.Size(28, 28),
              anchor: new google.maps.Point(14, 14),
            },
          });

          transferMarker.addListener("click", () => {
            if (infoWindowRef.current) {
              infoWindowRef.current.setContent(`
                <div style="background-color:#1c1815;color:#f5ede3;padding:10px;border-radius:6px;font-size:12px;border:1px solid #f59e0b;">
                  <span style="color:#f59e0b;font-weight:bold;">Điểm bàn giao trung chuyển phương thức</span>
                  <p style="margin:4px 0 0 0;">${orig.name || "Trạm bàn giao"}</p>
                  <p style="margin:2px 0 0 0;color:#fde68a;">${leg.carrierOrDetails || "Kiểm tra sức khỏe và tiếp nước cho ngựa"}</p>
                </div>
              `);
              infoWindowRef.current.open(map, transferMarker);
            }
          });

          multimodalOverlaysRef.current.push(transferMarker);
        }
      }
    });
  }, [loadState.isLoaded, multimodalLegs, activeModeFilter]);

  // Vẽ marker xe trực tiếp (Live GPS) và vòng tròn độ chính xác (Accuracy Circle)
  useEffect(() => {
    if (!loadState.isLoaded || !mapInstanceRef.current) return;
    const google = (window as any).google;
    if (!google?.maps) return;

    const map = mapInstanceRef.current;

    if (latestGpsMarkerRef.current) {
      latestGpsMarkerRef.current.setMap(null);
      latestGpsMarkerRef.current = null;
    }
    if (gpsAccuracyCircleRef.current) {
      gpsAccuracyCircleRef.current.setMap(null);
      gpsAccuracyCircleRef.current = null;
    }

    if (!latestGpsLocation || typeof latestGpsLocation.lat !== "number" || typeof latestGpsLocation.lng !== "number") {
      return;
    }

    const pos = { lat: latestGpsLocation.lat, lng: latestGpsLocation.lng };
    const heading = latestGpsLocation.headingDegrees || 0;
    const staleness = latestGpsLocation.stalenessStatus || (latestGpsLocation.isLive ? "LIVE" : "DELAYED");
    const statusColor = staleness === "LIVE" ? "#10b981" : staleness === "DELAYED" ? "#f59e0b" : staleness === "STALE" ? "#ef4444" : "#9ca3af";
    const statusLabel = staleness === "LIVE" ? "● TRỰC TIẾP (LIVE)" : staleness === "DELAYED" ? "▲ CHẬM (DELAYED)" : staleness === "STALE" ? "■ MẤT TÍN HIỆU (STALE)" : "○ CHƯA CÓ GPS";

    // Icon xe chuyên dụng tích hợp mũi tên chỉ hướng di chuyển
    const vehicleSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="46" height="46" viewBox="0 0 46 46">
      <defs>
        <filter id="v-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#000000" flood-opacity="0.8"/>
        </filter>
      </defs>
      <g transform="rotate(${heading} 23 23)">
        <polygon points="23,3 32,23 23,18 14,23" fill="${statusColor}" stroke="#ffffff" stroke-width="1.5"/>
        <circle cx="23" cy="28" r="14" fill="#1c1815" stroke="${statusColor}" stroke-width="2.5" filter="url(#v-shadow)"/>
        <text x="23" y="33" font-size="14" text-anchor="middle" fill="#ffffff">🚛</text>
      </g>
    </svg>`;

    const vehicleMarker = new google.maps.Marker({
      position: pos,
      map,
      title: `${latestGpsLocation.milestone || "Xe chuyên dụng chở ngựa"} (${staleness})`,
      icon: {
        url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(vehicleSvg),
        scaledSize: new google.maps.Size(46, 46),
        anchor: new google.maps.Point(23, 28),
      },
      zIndex: 9999,
    });

    vehicleMarker.addListener("click", () => {
      if (infoWindowRef.current) {
        infoWindowRef.current.setContent(`
          <div style="background-color:#1c1815;color:#f5ede3;padding:12px;border-radius:8px;font-size:12px;border:1px solid ${statusColor};max-width:260px;">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
              <span style="background-color:rgba(255,255,255,0.08);color:${statusColor};font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;border:1px solid ${statusColor};">
                ${statusLabel}
              </span>
              <span style="font-size:10px;color:#d8c8b8;margin-left:auto;">${latestGpsLocation.source || "GPS"}</span>
            </div>
            <h4 style="margin:0 0 4px 0;font-size:13px;font-weight:700;color:#ffffff;">
              ${latestGpsLocation.milestone || "Vị trí thực tế của xe"}
            </h4>
            <p style="margin:0 0 4px 0;font-size:11px;color:#d8c8b8;">Tài xế: <strong>${latestGpsLocation.reportedByName || "Đang lái xe"}</strong></p>
            <div style="padding:6px;background:rgba(0,0,0,0.3);border-radius:4px;font-size:10px;color:#d8c8b8;margin:6px 0;">
              <div>Vận tốc: <strong style="color:#d6a15d;">${latestGpsLocation.speedMps != null ? `${(latestGpsLocation.speedMps * 3.6).toFixed(1)} km/h` : "Đang dừng / Đậu"}</strong></div>
              <div>Hướng: <strong>${Math.round(heading)}°</strong></div>
              <div>Độ chính xác: <strong style="color:#34d399;">±${Math.round(latestGpsLocation.accuracyMeters || 10)}m</strong></div>
            </div>
            ${latestGpsLocation.reportedAt ? `<p style="margin:4px 0 0 0;font-size:10px;color:#a89a8c;">Nhận lúc: ${new Date(latestGpsLocation.reportedAt).toLocaleTimeString("vi-VN")}</p>` : ""}
          </div>
        `);
        infoWindowRef.current.open(map, vehicleMarker);
      }
    });

    latestGpsMarkerRef.current = vehicleMarker;

    if (showAccuracyCircle && latestGpsLocation.accuracyMeters && latestGpsLocation.accuracyMeters > 0) {
      const circle = new google.maps.Circle({
        map,
        center: pos,
        radius: Math.min(Math.max(latestGpsLocation.accuracyMeters, 20), 1000),
        strokeColor: statusColor,
        strokeOpacity: 0.5,
        strokeWeight: 1,
        fillColor: statusColor,
        fillOpacity: 0.12,
      });
      gpsAccuracyCircleRef.current = circle;
    }
  }, [loadState.isLoaded, latestGpsLocation, showAccuracyCircle]);

  // Vẽ vệt di chuyển thực tế (GPS Trail)
  useEffect(() => {
    if (!loadState.isLoaded || !mapInstanceRef.current) return;
    const google = (window as any).google;
    if (!google?.maps) return;

    const map = mapInstanceRef.current;

    if (gpsTrailPolylineRef.current) {
      gpsTrailPolylineRef.current.setMap(null);
      gpsTrailPolylineRef.current = null;
    }

    if (!showGpsTrail || !gpsTrail || gpsTrail.length < 2) return;

    const trailCoords = gpsTrail
      .filter((p) => typeof p.lat === "number" && typeof p.lng === "number")
      .map((p) => ({ lat: p.lat, lng: p.lng }));

    if (trailCoords.length < 2) return;

    const trailLine = new google.maps.Polyline({
      path: trailCoords,
      geodesic: true,
      strokeColor: "#10b981", // Emerald green GPS Trail
      strokeOpacity: 0.8,
      strokeWeight: 3.5,
      map,
    });

    gpsTrailPolylineRef.current = trailLine;
  }, [loadState.isLoaded, gpsTrail, showGpsTrail]);

  // Hành động điều khiển Map Controls tương tác
  const handleZoomIn = useCallback(() => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setZoom(mapInstanceRef.current.getZoom() + 1);
    }
  }, []);

  const handleZoomOut = useCallback(() => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setZoom(mapInstanceRef.current.getZoom() - 1);
    }
  }, []);

  const handleCenterSelected = useCallback(() => {
    if (!selectedMarkerId || !mapInstanceRef.current) return;
    const target = validMarkers.find((m) => m.id === selectedMarkerId);
    if (target) {
      mapInstanceRef.current.panTo({ lat: target.lat, lng: target.lng });
      mapInstanceRef.current.setZoom(12);
    }
  }, [selectedMarkerId, validMarkers]);

  // Hành động lấy vị trí hiện tại của người dùng (chỉ khi bấm nút, không tự hỏi)
  const handleLocateMe = useCallback(() => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      alert("Trình duyệt không hỗ trợ Geolocation.");
      return;
    }
    setLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const userPt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const google = (window as any).google;
        const map = mapInstanceRef.current;

        if (map && google?.maps) {
          map.panTo(userPt);
          map.setZoom(14);

          // Tạo/Cập nhật marker vị trí hiện tại của người dùng
          if (userLocationMarkerRef.current) {
            userLocationMarkerRef.current.setPosition(userPt);
          } else {
            const userIcon = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10" fill="#3b82f6" stroke="#ffffff" stroke-width="3"/>
                <circle cx="12" cy="12" r="4" fill="#ffffff"/>
              </svg>
            `)}`;
            userLocationMarkerRef.current = new google.maps.Marker({
              position: userPt,
              map,
              title: "Vị trí hiện tại của bạn",
              icon: {
                url: userIcon,
                scaledSize: new google.maps.Size(24, 24),
                anchor: new google.maps.Point(12, 12),
              },
              zIndex: 99999,
            });
          }

          if (userLocationCircleRef.current) {
            userLocationCircleRef.current.setCenter(userPt);
            userLocationCircleRef.current.setRadius(pos.coords.accuracy || 30);
          } else {
            userLocationCircleRef.current = new google.maps.Circle({
              map,
              center: userPt,
              radius: pos.coords.accuracy || 30,
              strokeColor: "#3b82f6",
              strokeOpacity: 0.6,
              strokeWeight: 1,
              fillColor: "#3b82f6",
              fillOpacity: 0.15,
            });
          }
        }
        setLocatingUser(false);
      },
      (err) => {
        setLocatingUser(false);
        alert(`Không thể xác định vị trí: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }, []);

  // TRƯỜNG HỢP 1 & 2 & 3: XỬ LÝ KHÔNG LÀM VỠ BỐ CỤC (FALLBACK KHÔNG GÂY LỆCH GIAO DIỆN)
  // Nếu đang nạp SDK hoặc chưa có API Key, hệ thống tiếp tục render khung bản đồ chuẩn,
  // hiển thị thanh trạng thái xem trước tọa độ WGS84 và mở modal hướng dẫn khi cần.
  return (
    <Card className={`overflow-hidden border-border bg-card flex flex-col ${className || ""}`}>
      {/* Header tiêu đề */}
      {(title || description) && (
        <CardHeader className="pb-3 border-b border-border bg-muted/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              {title && (
                <CardTitle className="text-base flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-primary" /> {title}
                </CardTitle>
              )}
              {description && <CardDescription className="text-xs">{description}</CardDescription>}
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="gap-1 text-xs">
                <Layers className="h-3 w-3" /> {filteredMarkers.length}/{validMarkers.length} vị trí
              </Badge>
              {validMarkers.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setIsListExpanded((v) => !v)}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                  title="Bật/tắt danh sách địa điểm"
                >
                  {isListExpanded ? <ChevronUp className="h-3.5 w-3.5 mr-1" /> : <ChevronDown className="h-3.5 w-3.5 mr-1" />}
                  Danh sách
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
      )}

      {/* Thanh tìm kiếm và bộ lọc địa điểm (Search & Filter Toolbar) */}
      {showSearchAndFilter && validMarkers.length > 0 && (
        <div className="px-3 py-2 bg-[#171310] border-b border-border/80 flex flex-wrap items-center gap-2 text-xs">
          {/* Ô tìm kiếm từ khóa */}
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Tìm tên, mã, thành phố..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 pl-8 pr-7 text-xs bg-[#241c16] border-border text-foreground placeholder:text-muted-foreground"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Lọc theo Quốc gia */}
          <select
            value={selectedCountry}
            onChange={(e) => setSelectedCountry(e.target.value)}
            className="h-8 px-2.5 rounded-md text-xs bg-[#241c16] border border-border text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>

          {/* Lọc theo Loại cơ sở */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="h-8 px-2.5 rounded-md text-xs bg-[#241c16] border border-border text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {CATEGORIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>

          {/* Nút xóa bộ lọc */}
          {hasActiveFilters && (
            <Button
              size="sm"
              variant="ghost"
              onClick={handleResetFilters}
              className="h-8 px-2 text-xs text-amber-400 hover:text-amber-300 hover:bg-amber-400/10"
            >
              <X className="h-3 w-3 mr-1" /> Xóa bộ lọc
            </Button>
          )}

          <div className="ml-auto text-[11px] text-muted-foreground">
            Hiển thị: <strong className="text-primary">{filteredMarkers.length}</strong> / {validMarkers.length}
          </div>
        </div>
      )}

      {/* Thanh bộ lọc phương thức vận chuyển đa phương thức (Phase 3 Multimodal) */}
      {multimodalLegs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-1.5 bg-[#1c1815] border-b border-border/70 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-muted-foreground mr-1 text-[11px] font-semibold">Lọc chặng:</span>
            <button
              type="button"
              onClick={() => setActiveModeFilter("ALL")}
              className={`px-2 py-0.5 rounded text-[11px] transition-colors ${activeModeFilter === "ALL" ? "bg-primary text-primary-foreground font-semibold" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}
            >
              Tất cả ({multimodalLegs.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveModeFilter("ROAD")}
              className={`px-2 py-0.5 rounded text-[11px] transition-colors ${activeModeFilter === "ROAD" ? "bg-amber-600 text-white font-semibold" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}
            >
              🚛 Đường bộ ({multimodalLegs.filter((l) => l.transportMode === "ROAD").length})
            </button>
            <button
              type="button"
              onClick={() => setActiveModeFilter("AIR")}
              className={`px-2 py-0.5 rounded text-[11px] transition-colors ${activeModeFilter === "AIR" ? "bg-sky-600 text-white font-semibold" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}
            >
              ✈️ Hàng không ({multimodalLegs.filter((l) => l.transportMode === "AIR").length})
            </button>
            <button
              type="button"
              onClick={() => setActiveModeFilter("SEA")}
              className={`px-2 py-0.5 rounded text-[11px] transition-colors ${activeModeFilter === "SEA" ? "bg-cyan-600 text-white font-semibold" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}
            >
              ⚓ Đường biển ({multimodalLegs.filter((l) => l.transportMode === "SEA").length})
            </button>
            <button
              type="button"
              onClick={() => setActiveModeFilter("TRANSFER")}
              className={`px-2 py-0.5 rounded text-[11px] transition-colors ${activeModeFilter === "TRANSFER" ? "bg-amber-500 text-black font-semibold" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}
            >
              🔄 Bàn giao ({multimodalLegs.filter((l) => l.transportMode === "TRANSFER").length})
            </button>
          </div>
          <span className="text-[10px] text-muted-foreground italic">
            * Tuyến bay AIR thể hiện bằng đường cong Great Circle
          </span>
        </div>
      )}

      {/* Danh sách địa điểm tương tác có thể mở rộng (Location list drawer) */}
      {isListExpanded && validMarkers.length > 0 && (
        <div className="max-h-40 overflow-y-auto border-b border-border bg-[#14100d] p-2 divide-y divide-[#241c16] text-xs">
          {filteredMarkers.map((m) => {
            const isSelected = m.id === selectedMarkerId;
            const cfg = MARKER_CONFIGS[m.type || "TRANSIT"] || MARKER_CONFIGS.TRANSIT;
            return (
              <div
                key={m.id}
                onClick={() => {
                  onMarkerSelect?.(m);
                  if (mapInstanceRef.current) {
                    mapInstanceRef.current.panTo({ lat: m.lat, lng: m.lng });
                    mapInstanceRef.current.setZoom(12);
                    const markerObj = markersRef.current.get(m.id);
                    if (markerObj && infoWindowRef.current) {
                      infoWindowRef.current.setContent(buildInfoWindowContent(m));
                      infoWindowRef.current.open(mapInstanceRef.current, markerObj);
                    }
                  }
                }}
                className={`flex items-center justify-between p-2 rounded cursor-pointer transition-colors ${
                  isSelected ? "bg-primary/20 text-primary border border-primary/40" : "hover:bg-[#201813] text-foreground"
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  <span>{cfg.icon}</span>
                  <div className="truncate">
                    <span className="font-semibold">{m.title}</span>
                    {m.city && <span className="text-muted-foreground ml-1.5 text-[11px]">({m.city})</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {m.code && <span className="font-mono text-[10px] text-primary">{m.code}</span>}
                  <span className="text-[10px] text-muted-foreground">{m.countryCode || ""}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CardContent className="p-0 relative flex-1">
        {/* Bảng điều khiển Map Controls tương tác góc trên bên phải */}
        <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5 bg-[#1c1815]/90 p-1.5 rounded-lg border border-[#3d2f26] shadow-xl backdrop-blur-md">
          <button
            type="button"
            onClick={handleZoomIn}
            className="w-8 h-8 flex items-center justify-center rounded bg-[#2b201a] text-[#f5ede3] hover:bg-primary hover:text-primary-foreground transition-colors"
            title="Phóng to bản đồ (+)"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            className="w-8 h-8 flex items-center justify-center rounded bg-[#2b201a] text-[#f5ede3] hover:bg-primary hover:text-primary-foreground transition-colors"
            title="Thu nhỏ bản đồ (-)"
          >
            <Minus className="h-4 w-4" />
          </button>
          <div className="h-px bg-border/50 my-0.5" />
          <button
            type="button"
            onClick={fitAllMarkers}
            className="w-8 h-8 flex items-center justify-center rounded bg-[#2b201a] text-[#f5ede3] hover:bg-primary hover:text-primary-foreground transition-colors"
            title="Bao quát toàn bộ địa điểm (Fit Bounds)"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          {selectedMarkerId && (
            <button
              type="button"
              onClick={handleCenterSelected}
              className="w-8 h-8 flex items-center justify-center rounded bg-[#2b201a] text-amber-400 hover:bg-primary hover:text-primary-foreground transition-colors"
              title="Về địa điểm đang chọn"
            >
              <Compass className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locatingUser}
            className={`w-8 h-8 flex items-center justify-center rounded bg-[#2b201a] transition-colors ${
              locatingUser ? "text-primary animate-spin" : "text-[#38bdf8] hover:bg-primary hover:text-primary-foreground"
            }`}
            title="Vị trí hiện tại của tôi (Yêu cầu GPS thiết bị)"
          >
            <Locate className="h-4 w-4" />
          </button>
        </div>

        {/* Thông báo tình trạng GPS trực tiếp */}
        {(disclaimerText || latestGpsLocation || (gpsTrail && gpsTrail.length > 0)) && (
          <div className="absolute top-3 left-3 z-10 max-w-[80%] sm:max-w-md flex items-center gap-1.5 rounded-md bg-[#1c1815]/90 px-2.5 py-1 text-[10px] text-[#c7b7a6] border border-[#10b981]/30 backdrop-blur-md shadow-md">
            <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse shrink-0" />
            <span className="leading-tight">
              {disclaimerText || "Tọa độ GPS nhận trực tiếp từ xe vận chuyển. Tần suất cập nhật tự động theo thời gian thực."}
            </span>
          </div>
        )}

        {/* Bảng điều khiển Map Controls tương tác góc trên bên phải (chỉ hiện khi đã tải Maps) */}
        {loadState.isLoaded && (
          <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5 bg-[#1c1815]/90 p-1.5 rounded-lg border border-[#3d2f26] shadow-xl backdrop-blur-md">
            <button
              type="button"
              onClick={handleZoomIn}
              className="w-8 h-8 flex items-center justify-center rounded bg-[#2b201a] text-[#f5ede3] hover:bg-primary hover:text-primary-foreground transition-colors"
              title="Phóng to bản đồ (+)"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              className="w-8 h-8 flex items-center justify-center rounded bg-[#2b201a] text-[#f5ede3] hover:bg-primary hover:text-primary-foreground transition-colors"
              title="Thu nhỏ bản đồ (-)"
            >
              <Minus className="h-4 w-4" />
            </button>
            <div className="h-px bg-border/50 my-0.5" />
            <button
              type="button"
              onClick={fitAllMarkers}
              className="w-8 h-8 flex items-center justify-center rounded bg-[#2b201a] text-[#f5ede3] hover:bg-primary hover:text-primary-foreground transition-colors"
              title="Bao quát toàn bộ địa điểm (Fit Bounds)"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            {selectedMarkerId && (
              <button
                type="button"
                onClick={handleCenterSelected}
                className="w-8 h-8 flex items-center justify-center rounded bg-[#2b201a] text-amber-400 hover:bg-primary hover:text-primary-foreground transition-colors"
                title="Về địa điểm đang chọn"
              >
                <Compass className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={locatingUser}
              className={`w-8 h-8 flex items-center justify-center rounded bg-[#2b201a] transition-colors ${
                locatingUser ? "text-primary animate-spin" : "text-[#38bdf8] hover:bg-primary hover:text-primary-foreground"
              }`}
              title="Vị trí hiện tại của tôi (Yêu cầu GPS thiết bị)"
            >
              <Locate className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Thông báo tình trạng GPS trực tiếp */}
        {(disclaimerText || latestGpsLocation || (gpsTrail && gpsTrail.length > 0)) && (
          <div className="absolute top-3 left-3 z-10 max-w-[80%] sm:max-w-md flex items-center gap-1.5 rounded-md bg-[#1c1815]/90 px-2.5 py-1 text-[10px] text-[#c7b7a6] border border-[#10b981]/30 backdrop-blur-md shadow-md">
            <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse shrink-0" />
            <span className="leading-tight">
              {disclaimerText || "Tọa độ GPS nhận trực tiếp từ xe vận chuyển. Tần suất cập nhật tự động theo thời gian thực."}
            </span>
          </div>
        )}

        {/* Khung chứa bản đồ Google Maps thực tế khi đã nạp SDK */}
        <div
          ref={mapContainerRef}
          style={{
            height: typeof height === "number" ? `${height}px` : height,
            display: loadState.isLoaded ? "block" : "none",
          }}
          className="w-full bg-[#1c1815]"
          role="region"
          aria-label="Bản đồ tương tác Google Maps"
        />

        {/* GIAO DIỆN XEM TRƯỚC TỌA ĐỘ KHI CHƯA CÓ API KEY HOẶC ĐANG KẾT NỐI */}
        {!loadState.isLoaded && (
          <div
            style={{ height: typeof height === "number" ? `${height}px` : height, minHeight: 380 }}
            className="w-full bg-[#120f0d] relative flex flex-col justify-between p-4 overflow-hidden"
          >
            {/* Lưới tọa độ trắc địa mờ (Schematic Coordinate Grid) */}
            <div className="absolute inset-0 opacity-15 pointer-events-none bg-[radial-gradient(#d6a15d_1px,transparent_1px)] [background-size:24px_24px]" />

            {/* Thanh thông báo trạng thái nhỏ gọn phía trên (Compact Status Banner) */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#d6a15d]/40 bg-[#1c1815]/90 px-3 py-2 text-xs backdrop-blur-md shadow-md">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-[#d6a15d] shrink-0" />
                <span className="font-semibold text-[#f5ede3]">
                  Chế độ xem trước tọa độ (WGS84)
                </span>
                <span className="hidden sm:inline text-muted-foreground">·</span>
                <span className="text-[11px] text-muted-foreground hidden sm:inline">
                  Google Maps Platform đang chờ cấu hình Browser Key
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowConfigModal(true)}
                  className="h-7 px-2.5 text-xs border-[#d6a15d]/50 text-[#d6a15d] hover:bg-[#d6a15d]/10"
                >
                  <Info className="h-3.5 w-3.5 mr-1" /> Hướng dẫn cấu hình
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setRetryCount((c) => c + 1)}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                  title="Thử lại kết nối Google Maps"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Vùng sơ đồ lộ trình thực tế trực quan (Interactive Route Schematic Visualizer) */}
            <div className="relative z-10 my-auto flex flex-col items-center justify-center p-3 text-center">
              {validMarkers.length > 0 ? (
                <div className="max-w-md w-full rounded-xl border border-border/80 bg-[#1a1512]/95 p-4 shadow-2xl backdrop-blur-md space-y-3">
                  <div className="flex items-center justify-between border-b border-border/60 pb-2">
                    <span className="text-xs font-semibold text-primary flex items-center gap-1.5">
                      <Route className="h-4 w-4 text-primary" /> Sơ đồ trạm lộ trình ({validMarkers.length} vị trí)
                    </span>
                    {polyline && (
                      <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-400 bg-emerald-500/10">
                        Polyline Google Routes
                      </Badge>
                    )}
                  </div>

                  {/* Danh sách trạm rút gọn Origin -> Waypoints -> Destination */}
                  <div className="space-y-2 text-left text-xs max-h-56 overflow-y-auto pr-1">
                    {validMarkers.map((m, idx) => {
                      const isOrigin = m.type === "ORIGIN" || idx === 0;
                      const isDest = m.type === "DESTINATION" || idx === validMarkers.length - 1;
                      const isWaypoint = !isOrigin && !isDest;

                      return (
                        <div
                          key={m.id}
                          onClick={() => onMarkerSelect?.(m)}
                          className={`flex items-center justify-between p-2 rounded-lg border transition-all cursor-pointer ${
                            m.id === selectedMarkerId
                              ? "bg-primary/20 border-primary text-foreground font-semibold"
                              : "bg-[#241c16]/70 border-border/50 text-muted-foreground hover:text-foreground hover:border-primary/40"
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                                isOrigin
                                  ? "bg-sky-500/20 text-sky-400 border border-sky-500/50"
                                  : isDest
                                  ? "bg-rose-500/20 text-rose-400 border border-rose-500/50"
                                  : "bg-amber-500/20 text-amber-400 border border-amber-500/50"
                              }`}
                            >
                              {isOrigin ? "A" : isDest ? "B" : m.sequenceNo || idx + 1}
                            </span>
                            <div className="truncate">
                              <p className="truncate text-xs font-medium text-foreground">{m.title}</p>
                              <p className="text-[10px] text-muted-foreground">
                                {[m.city, m.country].filter(Boolean).join(", ")}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0 pl-2 font-mono text-[10px] text-emerald-400">
                            {m.lat.toFixed(4)}, {m.lng.toFixed(4)}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-border/50 text-[11px] text-muted-foreground">
                    <span>Hệ tọa độ WGS84 chuẩn quốc tế</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="link"
                      onClick={() => setShowCoordsModal(true)}
                      className="h-auto p-0 text-xs text-primary"
                    >
                      Xem tất cả ({validMarkers.length})
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="max-w-sm rounded-xl border border-border/60 bg-[#1a1512]/90 p-6 text-center space-y-3 backdrop-blur-md">
                  <div className="w-12 h-12 rounded-full bg-primary/10 border border-primary/30 flex items-center justify-center mx-auto text-primary">
                    <Compass className="h-6 w-6" />
                  </div>
                  <h4 className="text-sm font-semibold text-foreground">Bản đồ số sẵn sàng</h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Chọn <strong className="text-sky-400">Điểm đi</strong> và <strong className="text-rose-400">Điểm đến</strong> ở bảng điều khiển bên trái để kích hoạt chỉ đường.
                  </p>
                </div>
              )}
            </div>

            {/* Thanh chân trang nhỏ */}
            <div className="relative z-10 flex items-center justify-between text-[11px] text-muted-foreground/80 px-1">
              <span>EQUIDELI Map Module · Cross-Border Logistics</span>
              <span>Port 3000 / 8080</span>
            </div>
          </div>
        )}

        {/* Chú giải nhóm địa điểm nổi (Legend) */}
        {showCategoryLegend && (
          <div className="absolute bottom-2 left-2 right-2 sm:right-auto z-10 flex flex-wrap gap-1 rounded-lg border border-border/80 bg-background/90 p-1.5 backdrop-blur-md shadow-md text-[10px]">
            <span className="font-semibold text-muted-foreground mr-1 self-center text-[10px]">Chú giải:</span>
            {Object.entries(MARKER_CONFIGS)
              .slice(0, 8)
              .map(([key, cfg]) => (
                <span
                  key={key}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 border"
                  style={{ borderColor: `${cfg.color}40`, backgroundColor: `${cfg.color}15`, color: cfg.color }}
                >
                  <span>{cfg.icon}</span>
                  <span className="font-medium">{cfg.label}</span>
                </span>
              ))}
          </div>
        )}
      </CardContent>

      {/* DIALOG 1: HƯỚNG DẪN CẤU HÌNH GOOGLE MAPS API KEY */}
      <Dialog open={showConfigModal} onOpenChange={setShowConfigModal}>
        <DialogContent className="max-w-md bg-[#1c1815] text-[#f5ede3] border-[#d6a15d]/40">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base text-[#d6a15d]">
              <MapPin className="h-5 w-5 text-[#d6a15d]" />
              Hướng dẫn cấu hình Google Maps Platform
            </DialogTitle>
            <DialogDescription className="text-xs text-[#d8c8b8]">
              Thực hiện các bước sau để kích hoạt bản đồ vệ tinh và vector tiles thời gian thực:
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs leading-relaxed text-[#c7b7a6]">
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                Truy cập <strong className="text-[#f5ede3]">Google Cloud Console</strong> và chọn dự án.
              </li>
              <li>
                Kích hoạt dịch vụ <strong className="text-[#d6a15d]">Maps JavaScript API</strong> (yêu cầu Billing theo chính sách Google).
              </li>
              <li>
                Tạo Browser API Key, tại mục Application restrictions chọn <em className="text-[#f5ede3]">Websites</em> và điền HTTP Referrer:
                <div className="mt-1 font-mono text-[11px] text-[#81c995] bg-[#120f0d] p-1.5 rounded border border-[#3d2f26]">
                  http://localhost:3000/*
                </div>
              </li>
              <li>
                Điền khóa vào tệp <code className="text-[#81c995]">frontend/.env</code>:
                <div className="mt-1 font-mono text-[11px] text-[#d6a15d] bg-[#120f0d] p-1.5 rounded border border-[#3d2f26]">
                  VITE_GOOGLE_MAPS_API_KEY=AIzaSy...
                </div>
              </li>
              <li>
                Khởi động lại máy chủ Frontend (<code className="text-[#81c995]">npm run dev</code>).
              </li>
            </ol>
          </div>

          <DialogFooter className="flex items-center justify-between sm:justify-between pt-2 border-t border-border/50">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setShowConfigModal(false);
                setRetryCount((c) => c + 1);
              }}
              className="gap-1.5 border-[#d6a15d]/40 text-[#f5ede3] hover:bg-[#d6a15d]/20 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Kiểm tra lại kết nối
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowConfigModal(false)}
              className="text-xs bg-primary text-primary-foreground"
            >
              Đã hiểu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG 2: DANH SÁCH TẤT CẢ TỌA ĐỘ VỊ TRÍ (COORDINATES CATALOG) */}
      <Dialog open={showCoordsModal} onOpenChange={setShowCoordsModal}>
        <DialogContent className="max-w-lg bg-[#1c1815] text-[#f5ede3] border-border max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base text-primary">
              <MapPin className="h-4 w-4" /> Danh sách tọa độ địa điểm ({validMarkers.length})
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Dữ liệu tọa độ WGS84 chính xác sẵn sàng hiển thị trên bản đồ.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto divide-y divide-border/40 pr-2 space-y-1 text-xs">
            {validMarkers.map((m, idx) => (
              <div
                key={m.id}
                onClick={() => {
                  onMarkerSelect?.(m);
                  setShowCoordsModal(false);
                }}
                className="flex items-center justify-between p-2 rounded hover:bg-[#251d17] cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2b201a] text-[10px] font-bold text-primary">
                    {m.sequenceNo || idx + 1}
                  </span>
                  <div className="truncate">
                    <p className="font-semibold text-foreground truncate">{m.title}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {[m.city, m.country].filter(Boolean).join(", ")} · {m.type || "Địa điểm"}
                    </p>
                  </div>
                </div>
                <div className="font-mono text-[11px] text-emerald-400 shrink-0 pl-2">
                  {m.lat.toFixed(4)}, {m.lng.toFixed(4)}
                </div>
              </div>
            ))}
          </div>

          <DialogFooter className="pt-2 border-t border-border/50">
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCoordsModal(false)}
              className="text-xs"
            >
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
