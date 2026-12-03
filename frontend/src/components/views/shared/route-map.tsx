import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  MapPin,
  Route as RouteIcon,
  Plane,
  Truck,
  Maximize2,
  Layers,
  AlertTriangle,
  RotateCcw,
  Navigation,
  Compass,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { decodePolyline } from "@/lib/polyline-decoder";
import {
  type LatLngPoint,
  greatCirclePath,
  haversineKm,
  nearestOnPath,
  samplePath,
} from "@/lib/route-geometry";
import {
  type GeoapifyPlace,
  type SuggestedStop,
  cumulativeKm,
  fetchGeoapifyPlaces,
  selectGeoapifyStops,
  stopTypeForLocation,
} from "@/lib/route-stops";
import {
  type OsrmStep,
  type ParsedManeuver,
  generateDirectionArrows,
  parseOsrmSteps,
  createArrowMarkerIcon,
  createManeuverMarkerIcon,
} from "@/lib/route-maneuvers";

export interface MapLocation {
  locationId: string;
  name: string;
  type?: string | null;
  countryCode?: string | null;
  country?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  routeRole?: string | null;
  horseHandlingCapability?: string | null;
}

export interface MapLeg {
  legId: string;
  sequenceNo: number;
  transportMode: "ROAD" | "AIR" | "SEA" | "TRANSFER" | string;
  originLocationName?: string | null;
  originCountryCode?: string | null;
  originLatitude?: number | null;
  originLongitude?: number | null;
  destinationLocationName?: string | null;
  destinationCountryCode?: string | null;
  destinationLatitude?: number | null;
  destinationLongitude?: number | null;
  distanceKm?: number | null;
  durationText?: string | null;
  encodedPolyline?: string | null;
  flightNumber?: string | null;
  vesselName?: string | null;
  status?: string;
}

export interface MapPlanStop {
  stopId: string;
  sequenceNo: number;
  stopName?: string | null;
  locationName?: string | null;
  stopType: string;
  plannedArrivalTime?: string | null;
  plannedDepartureTime?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  locationId?: string | null;
  countryCode?: string | null;
}

interface RouteMapProps {
  origin: MapLocation | null;
  destination: MapLocation | null;
  /** Toàn bộ địa điểm hệ thống đã biết. */
  candidates: MapLocation[];
  /** Danh sách chặng đa phương thức (nếu kế hoạch đã lập chặng). */
  legs?: MapLeg[];
  /** Danh sách điểm dừng đã lưu trong kế hoạch. */
  existingStops?: MapPlanStop[];
  /** Khoảng cách tối đa (km) từ địa điểm tới tuyến để được tính là điểm dừng dọc đường (mặc định 35km). */
  corridorKm?: number;
  height?: number;
  /** Tìm điểm dừng thực tế bằng Geoapify. Mặc định bật. */
  includeGeoapifyPlaces?: boolean;
  /** Được gọi mỗi khi danh sách điểm dừng gợi ý thay đổi; loading = true khi tuyến hoặc dữ liệu còn đang tải. */
  onStopsChange?: (stops: SuggestedStop[], meta: { loading: boolean }) => void;
  /** Tọa độ mốc cần focus/zoom tới khi tài xế hoặc người dùng chọn mốc. */
  focusedLocation?: { latitude: number; longitude: number } | null;
  /** Callback khi người dùng nhấp vào một marker mốc trên bản đồ. */
  onSelectStop?: (stopIdOrSeq: string) => void;
  /** ID của bước rẽ OSRM đang được chọn để highlight trên bản đồ. */
  selectedManeuverId?: string | null;
  /** Callback khi click vào điểm rẽ trên bản đồ để đồng bộ danh sách chỉ dẫn lái xe. */
  onSelectManeuver?: (maneuver: ParsedManeuver) => void;
  /** Callback trả về toàn bộ danh sách điểm rẽ OSRM đã tải để component cha hiển thị bảng chỉ dẫn. */
  onManeuversLoaded?: (maneuvers: ParsedManeuver[]) => void;
  /** Chỉ số chặng đang xem (null = toàn tuyến). */
  activeLegIndex?: number | null;
  /** Callback khi chuyển chặng. */
  onSelectLeg?: (legIndex: number | null) => void;
}

export type { SuggestedStop };

interface PlaceState {
  status: "idle" | "loading" | "ready" | "error";
  places: GeoapifyPlace[];
  message: string;
  warning: string;
}

const NO_PLACES: PlaceState = { status: "idle", places: [], message: "", warning: "" };

export type JourneyMode = "ROAD" | "AIR" | "SEA" | "MULTIMODAL";

interface SingleRouteInfo {
  path: LatLngPoint[];
  distanceKm: number | null;
  durationHours: number | null;
  mode: JourneyMode;
  driving: boolean;
  statusDescription: string;
}

export interface OsrmSegmentRecord {
  path: LatLngPoint[];
  distanceKm: number;
  durationText: string;
  steps?: OsrmStep[];
  maneuvers?: ParsedManeuver[];
}

const OSRM_URL = "https://router.project-osrm.org/route/v1/driving";
/** Tối đa (km) từ điểm đã chọn tới con đường gần nhất mà OSRM được phép hút vào. */
const MAX_SNAP_KM = 5;

/** Bộ nhớ đệm client-side cho các tuyến đường OSRM đã tải. */
const osrmRouteCache = new Map<string, { path: LatLngPoint[]; distanceKm: number; durationHours: number }>();

const toPoint = (location: MapLocation): LatLngPoint => ({
  lat: Number(location.latitude),
  lng: Number(location.longitude),
});

const isValid = (location: MapLocation | null): location is MapLocation =>
  Boolean(location) && Number.isFinite(Number(location!.latitude)) && Number.isFinite(Number(location!.longitude));

/** Kiểm tra xem 2 địa điểm có bị chia cách bởi biển/đại dương hoặc đường hàng không không */
function isOverwaterOrInternational(from: MapLocation, to: MapLocation): boolean {
  const fromCountry = (from.countryCode || "").toUpperCase();
  const toCountry = (to.countryCode || "").toUpperCase();
  const fromType = (from.type || "").toUpperCase();
  const toType = (to.type || "").toUpperCase();

  if (fromType === "AIRPORT" || toType === "AIRPORT") return true;
  if (fromCountry && toCountry && fromCountry !== toCountry) return true;

  // Tính khoảng cách
  const fromLat = Number(from.latitude);
  const fromLng = Number(from.longitude);
  const toLat = Number(to.latitude);
  const toLng = Number(to.longitude);
  if (Number.isFinite(fromLat) && Number.isFinite(fromLng) && Number.isFinite(toLat) && Number.isFinite(toLng)) {
    const d = haversineKm({ lat: fromLat, lng: fromLng }, { lat: toLat, lng: toLng });
    if (d > 300) return true;
  }

  // Danh sách các quốc gia hải đảo hoặc tách biệt đường bộ hoàn toàn (cả mã 2 và 3 chữ cái)
  const islandOrIsolated = new Set(["JP", "JPN", "HK", "HKG", "KR", "KOR", "TW", "TWN", "AU", "AUS", "NZ", "NZL", "PH", "PHL", "ID", "IDN", "UK", "GBR", "US", "USA"]);
  if (islandOrIsolated.has(fromCountry) || islandOrIsolated.has(toCountry)) return true;

  return false;
}

function createPinIcon(label: string, color: string, symbol?: string) {
  return L.divIcon({
    className: "equideli-custom-pin",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `
      <div style="
        width: 30px;
        height: 30px;
        border-radius: 9999px;
        background: ${color};
        color: #ffffff;
        border: 2px solid #ffffff;
        box-shadow: 0 2px 8px rgba(0,0,0,0.6);
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: system-ui, -apple-system, sans-serif;
        font-weight: 700;
        font-size: ${symbol ? "14px" : "12px"};
      ">
        ${symbol || label}
      </div>
    `,
  });
}

export function RouteMap({
  origin,
  destination,
  candidates,
  legs = [],
  existingStops = [],
  corridorKm = 35,
  height = 420,
  includeGeoapifyPlaces = true,
  onStopsChange,
  focusedLocation,
  onSelectStop,
  selectedManeuverId,
  onSelectManeuver,
  onManeuversLoaded,
  activeLegIndex: propActiveLegIndex,
  onSelectLeg,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayLayerRef = useRef<L.FeatureGroup | null>(null);
  const onStopsChangeRef = useRef(onStopsChange);
  const onManeuversLoadedRef = useRef(onManeuversLoaded);

  const [internalLegIndex, setInternalLegIndex] = useState<number | null>(null);
  const currentLegIndex = propActiveLegIndex !== undefined ? propActiveLegIndex : internalLegIndex;

  const [route, setRoute] = useState<SingleRouteInfo | null>(null);
  const [routeSettled, setRouteSettled] = useState(false);
  const [placeSearch, setPlaceSearch] = useState<PlaceState>(NO_PLACES);
  const [placeSearchRetry, setPlaceSearchRetry] = useState(0);
  const [tileMode, setTileMode] = useState<"osm" | "dark">("osm");
  const [tilesLoading, setTilesLoading] = useState(false);
  const [tileErrorCount, setTileErrorCount] = useState(0);

  const validOrigin = isValid(origin) ? origin : null;
  const validDestination = isValid(destination) ? destination : null;
  const hasRoute = Boolean(validOrigin && validDestination && validOrigin.locationId !== validDestination.locationId);
  const originKey = validOrigin?.locationId ?? "";
  const destinationKey = validDestination?.locationId ?? "";

  const hasMultimodalLegs = legs && legs.length > 0;

  // Bộ nhớ đệm OSRM cho từng đoạn đường bộ liên tiếp giữa các mốc
  const [osrmSegments, setOsrmSegments] = useState<Record<string, OsrmSegmentRecord>>({});

  useEffect(() => {
    onManeuversLoadedRef.current = onManeuversLoaded;
  });

  const handleLegChange = (idx: number | null) => {
    setInternalLegIndex(idx);
    onSelectLeg?.(idx);
  };

  // 0. Chuỗi mốc hành trình liên tiếp (Milestone Chain: A ➔ Trung gian 1, 2, 3... ➔ B)
  const milestoneChain = useMemo(() => {
    if (!existingStops || existingStops.length === 0) return [];
    return existingStops
      .map((s) => {
        const candidate = candidates.find(
          (c) =>
            (s.locationId && c.locationId === s.locationId) ||
            (s.locationName && c.name?.toLowerCase().trim() === s.locationName?.toLowerCase().trim()) ||
            (s.stopName && c.name?.toLowerCase().trim() === s.stopName?.toLowerCase().trim())
        );
        const lat = s.latitude ?? (candidate?.latitude != null ? Number(candidate.latitude) : null);
        const lng = s.longitude ?? (candidate?.longitude != null ? Number(candidate.longitude) : null);
        return {
          stopId: s.stopId,
          sequenceNo: s.sequenceNo,
          stopName: s.stopName,
          locationName: s.locationName || candidate?.name || s.stopName,
          stopType: s.stopType,
          latitude: lat,
          longitude: lng,
          countryCode: s.countryCode || candidate?.countryCode || null,
          resolvedType: candidate?.type || s.stopType,
        };
      })
      .filter((s): s is typeof s & { latitude: number; longitude: number } => s.latitude != null && s.longitude != null)
      .sort((a, b) => a.sequenceNo - b.sequenceNo);
  }, [existingStops, candidates]);

  // Kiểm tra thông minh chặng hàng không hay đường bộ
  const checkIsAirLeg = (
    from: { latitude: number; longitude: number; countryCode?: string | null; resolvedType?: string | null; stopName?: string | null; locationName?: string | null },
    to: { latitude: number; longitude: number; countryCode?: string | null; resolvedType?: string | null; stopName?: string | null; locationName?: string | null },
    matchingMode?: string
  ): boolean => {
    if (matchingMode === "AIR") return true;

    const fromPt: LatLngPoint = { lat: from.latitude, lng: from.longitude };
    const toPt: LatLngPoint = { lat: to.latitude, lng: to.longitude };
    const dist = haversineKm(fromPt, toPt);

    const fromCC = (from.countryCode || "").toUpperCase();
    const toCC = (to.countryCode || "").toUpperCase();
    const fromName = ((from.stopName || "") + " " + (from.locationName || "")).toLowerCase();
    const toName = ((to.stopName || "") + " " + (to.locationName || "")).toLowerCase();

    // 0. Nếu một trong hai mốc là sân bay quốc tế và cự ly > 80km -> Bắt buộc là đường hàng không
    if (
      (from.resolvedType === "AIRPORT" || to.resolvedType === "AIRPORT" ||
       fromName.includes("sân bay") || toName.includes("sân bay") ||
       fromName.includes("airport") || toName.includes("airport")) &&
      dist > 80
    ) {
      return true;
    }

    // 1. Kiểm tra nếu hành trình vượt biển hoặc giữa các lãnh thổ cách trở địa lý
    // Bán đảo Triều Tiên (KOR), Quần đảo Nhật Bản (JPN), Đài Loan, Hải Nam/Philippines...
    const isFromKorea = fromCC === "KOR" || fromCC === "KR" || (fromPt.lat >= 33 && fromPt.lat <= 38.6 && fromPt.lng >= 125.5 && fromPt.lng <= 130);
    const isToKorea = toCC === "KOR" || toCC === "KR" || (toPt.lat >= 33 && toPt.lat <= 38.6 && toPt.lng >= 125.5 && toPt.lng <= 130);
    const isFromJapan = fromCC === "JPN" || fromCC === "JP" || (fromPt.lat >= 30 && fromPt.lat <= 46 && fromPt.lng >= 128.5 && fromPt.lng <= 146);
    const isToJapan = toCC === "JPN" || toCC === "JP" || (toPt.lat >= 30 && toPt.lat <= 46 && toPt.lng >= 128.5 && toPt.lng <= 146);

    // Bất kỳ chặng nào đi vào hoặc đi ra khỏi Nhật Bản -> BẮT BUỘC HÀNG KHÔNG
    if ((isFromJapan && !isToJapan) || (!isFromJapan && isToJapan)) return true;

    // Bất kỳ chặng nào nối giữa Hàn Quốc và Trung Quốc/Việt Nam/nước khác -> BẮT BUỘC HÀNG KHÔNG (vượt Hoàng Hải)
    if ((isFromKorea && !isToKorea) || (!isFromKorea && isToKorea)) return true;

    // 2. Nếu khác quốc gia (hoặc quốc tế xuyên biên giới) -> BẮT BUỘC LÀ ĐƯỜNG HÀNG KHÔNG (AIR)
    if (fromCC && toCC && fromCC !== toCC) {
      return true;
    }

    // Khoảng cách lớn hơn 350km qua biên giới hoặc không rõ nước -> BẮT BUỘC HÀNG KHÔNG
    if (dist > 350 && (fromCC !== toCC || !fromCC || !toCC)) return true;

    // 2. Điểm đến/đi thuộc hải đảo biệt lập (ví dụ đảo Jeju Hàn Quốc - CJU)
    if (fromName.includes("jeju") || toName.includes("jeju") || fromName.includes("cju") || toName.includes("cju")) {
      if (dist > 50) return true;
    }

    // 3. Nếu cùng trong nội địa một quốc gia đất liền (VNM, THA):
    if (fromCC && toCC && fromCC === toCC && (fromCC === "VNM" || fromCC === "VN" || fromCC === "THA" || fromCC === "TH")) {
      if (dist < 1000) {
        if (matchingMode === "ROAD") return false;
        return dist > 500;
      }
    }

    // 4. Nếu cùng trong quốc gia đảo/bán đảo (JPN, KOR, MYS):
    if (fromCC && toCC && fromCC === toCC && (fromCC === "JPN" || fromCC === "JP" || fromCC === "KOR" || fromCC === "KR" || fromCC === "MYS" || fromCC === "MY")) {
      if (dist < 500) {
        return false;
      }
    }

    // 5. Nếu không rõ countryCode hoặc cự ly > 250km -> Tự động chuyển hàng không (AIR)
    if (dist > 250) return true;

    // 6. Nếu matchingMode === "ROAD" nhưng khoảng cách ngắn nội địa
    if (matchingMode === "ROAD") return false;

    return false;
  };

  // Tự động tải tuyến đường bộ OSRM cho từng đoạn liên tiếp giữa các mốc kèm theo steps=true (để lấy ngã rẽ và tên đường thực tế)
  useEffect(() => {
    if (milestoneChain.length < 2) return;
    let active = true;

    for (let i = 0; i < milestoneChain.length - 1; i++) {
      const from = milestoneChain[i];
      const to = milestoneChain[i + 1];

      const matchingLeg = legs.find(
        (l) =>
          l.sequenceNo === i + 1 ||
          (l.originLocationName === from.locationName && l.destinationLocationName === to.locationName)
      );

      const isAir = checkIsAirLeg(from, to, matchingLeg?.transportMode);
      if (isAir) continue; // Hàng không dùng đường cong trắc địa

      const cacheKey = `${from.latitude.toFixed(4)},${from.longitude.toFixed(4)}_${to.latitude.toFixed(4)},${to.longitude.toFixed(4)}`;
      if (osrmSegments[cacheKey]) continue;

      // Gọi OSRM với overview=full, geometries=geojson và steps=true để trích xuất ngã rẽ & tên đường
      const url = `${OSRM_URL}/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=full&geometries=geojson&steps=true`;

      fetch(url)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!active || !data || data.code !== "Ok" || !data.routes || !data.routes[0]) return;
          const bestRoute = data.routes[0];
          const coords: LatLngPoint[] = bestRoute.geometry.coordinates.map(([lng, lat]: [number, number]) => ({
            lat,
            lng,
          }));
          const distKm = Number((bestRoute.distance / 1000).toFixed(1));
          const durMin = Math.round(bestRoute.duration / 60);
          const durText = durMin >= 60 ? `${(durMin / 60).toFixed(1)} giờ` : `${durMin} phút`;

          const rawSteps: OsrmStep[] = bestRoute.legs?.[0]?.steps || [];
          const hasFerry = rawSteps.some((s) => s.mode === "ferry" || s.maneuver?.type === "ferry");
          if (hasFerry) {
            // Có chặng đi phà biển -> Tuyệt đối không lưu thành đường bộ xe tải
            return;
          }
          const parsedManeuvers = parseOsrmSteps(rawSteps, 1, `seg-${i + 1}`);

          setOsrmSegments((prev) => ({
            ...prev,
            [cacheKey]: {
              path: coords,
              distanceKm: distKm,
              durationText: durText,
              steps: rawSteps,
              maneuvers: parsedManeuvers,
            },
          }));
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [milestoneChain, osrmSegments]);

  // Đồng bộ danh sách Maneuver đã trích xuất từ OSRM lên component cha
  useEffect(() => {
    if (!onManeuversLoadedRef.current) return;
    const allManeuvers: ParsedManeuver[] = [];
    let currentSeq = 1;

    for (let i = 0; i < milestoneChain.length - 1; i++) {
      const from = milestoneChain[i];
      const to = milestoneChain[i + 1];
      const cacheKey = `${from.latitude.toFixed(4)},${from.longitude.toFixed(4)}_${to.latitude.toFixed(4)},${to.longitude.toFixed(4)}`;
      const seg = osrmSegments[cacheKey];
      if (seg?.maneuvers && seg.maneuvers.length > 0) {
        seg.maneuvers.forEach((m) => {
          allManeuvers.push({
            ...m,
            sequenceNo: currentSeq++,
          });
        });
      }
    }

    if (allManeuvers.length > 0) {
      onManeuversLoadedRef.current(allManeuvers);
    }
  }, [osrmSegments, milestoneChain]);

  // 1. Phân loại và tính toán tuyến đơn lẻ (khi chưa cấu hình danh sách chặng legs)
  useEffect(() => {
    if (hasMultimodalLegs || !hasRoute || !validOrigin || !validDestination) {
      if (!hasMultimodalLegs) setRoute(null);
      return;
    }

    const from = toPoint(validOrigin);
    const to = toPoint(validDestination);
    const distDirectKm = haversineKm(from, to);

    // Kiểm tra tính chất hành trình: Đường hàng không, đường biển hay đường bộ
    const isAir =
      (validOrigin.type === "AIRPORT" && validDestination.type === "AIRPORT") ||
      isOverwaterOrInternational(validOrigin, validDestination);
    const isSea = validOrigin.type === "SEAPORT" && validDestination.type === "SEAPORT";

    if (isAir) {
      // Tuyến hàng không quốc tế: Vẽ cung tròn Geodesic Arc, không gọi OSRM qua biển
      const flightHours = distDirectKm / 750 + 1.5; // Tốc độ bay trung bình ~750km/h + 1.5h thủ tục/cất hạ cánh
      setRoute({
        path: greatCirclePath(from, to, 100),
        distanceKm: distDirectKm,
        durationHours: flightHours,
        mode: "AIR",
        driving: false,
        statusDescription: `Tuyến hàng không quốc tế: Cung bay trắc địa ~${Math.round(distDirectKm)} km (ước tính khoảng ${flightHours.toFixed(1)} giờ).`,
      });
      setRouteSettled(true);
      return;
    }

    if (isSea) {
      // Tuyến đường biển
      const voyageHours = distDirectKm / 35 + 4.0;
      setRoute({
        path: greatCirclePath(from, to, 80),
        distanceKm: distDirectKm,
        durationHours: voyageHours,
        mode: "SEA",
        driving: false,
        statusDescription: `Tuyến đường biển: Hải trình trực quan ~${Math.round(distDirectKm)} km (ước tính khoảng ${voyageHours.toFixed(1)} giờ).`,
      });
      setRouteSettled(true);
      return;
    }

    // Tuyến đường bộ nội địa hoặc kết nối liên tục
    const cacheKey = `${from.lng.toFixed(5)},${from.lat.toFixed(5)};${to.lng.toFixed(5)},${to.lat.toFixed(5)}`;
    const cached = osrmRouteCache.get(cacheKey);
    if (cached) {
      setRoute({
        path: cached.path,
        distanceKm: cached.distanceKm,
        durationHours: cached.durationHours,
        mode: "ROAD",
        driving: true,
        statusDescription: `Đường bộ (OSRM): ${cached.distanceKm.toFixed(0)} km · khoảng ${cached.durationHours.toFixed(1)} giờ di chuyển.`,
      });
      setRouteSettled(true);
      return;
    }

    // Khởi tạo trước đường dẫn trực quan trong khi chờ OSRM
    setRoute({
      path: greatCirclePath(from, to, 60),
      distanceKm: distDirectKm,
      durationHours: distDirectKm / 65,
      mode: "ROAD",
      driving: false,
      statusDescription: "Đang tính toán tuyến đường bộ qua mạng lưới giao thông OSRM…",
    });
    setRouteSettled(false);

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);

    void (async () => {
      try {
        const response = await fetch(
          `${OSRM_URL}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&radiuses=${MAX_SNAP_KM * 1000};${MAX_SNAP_KM * 1000}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("OSRM status " + response.status);
        const data = (await response.json()) as {
          code: string;
          routes?: Array<{ distance: number; duration: number; geometry: { coordinates: Array<[number, number]> } }>;
          waypoints?: Array<{ distance: number }>;
        };
        const best = data.code === "Ok" ? data.routes?.[0] : undefined;
        if (!best || best.geometry.coordinates.length < 2) throw new Error("No route");

        const first = best.geometry.coordinates[0];
        const last = best.geometry.coordinates[best.geometry.coordinates.length - 1];
        const snappedFar = (data.waypoints ?? []).some((w) => w.distance > MAX_SNAP_KM * 1000);
        const endsFar =
          haversineKm(from, { lat: first[1], lng: first[0] }) > MAX_SNAP_KM ||
          haversineKm(to, { lat: last[1], lng: last[0] }) > MAX_SNAP_KM;
        if (snappedFar || endsFar) throw new Error("Snapped too far");

        const distKm = best.distance / 1000;
        const durHours = best.duration / 3600;
        const resolvedPath = best.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));

        osrmRouteCache.set(cacheKey, { path: resolvedPath, distanceKm: distKm, durationHours: durHours });
        setRoute({
          path: resolvedPath,
          distanceKm: distKm,
          durationHours: durHours,
          mode: "ROAD",
          driving: true,
          statusDescription: `Đường bộ (OSRM): ${distKm.toFixed(0)} km · khoảng ${durHours.toFixed(1)} giờ di chuyển.`,
        });
      } catch {
        // Fallback: Nếu không tìm được đường bộ OSRM (do đảo, đường đứt đoạn)
        setRoute({
          path: greatCirclePath(from, to, 80),
          distanceKm: distDirectKm,
          durationHours: distDirectKm / 60,
          mode: "ROAD",
          driving: false,
          statusDescription: "Không tìm thấy mạng lưới đường bộ liên tục giữa 2 điểm này. Hiển thị đường trực quan tham khảo.",
        });
      } finally {
        window.clearTimeout(timer);
        if (!controller.signal.aborted) setRouteSettled(true);
      }
    })();

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [hasMultimodalLegs, hasRoute, originKey, destinationKey]);

  // 2. Tìm điểm dừng thực tế qua Geoapify (chỉ áp dụng cho tuyến đường bộ ROAD có kết quả driving)
  useEffect(() => {
    if (!includeGeoapifyPlaces || !route?.driving || route.mode !== "ROAD" || !hasRoute) {
      setPlaceSearch(NO_PLACES);
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    setPlaceSearch({ ...NO_PLACES, status: "loading" });
    fetchGeoapifyPlaces(route.path, `${originKey}>${destinationKey}`, controller.signal, (places) => {
      if (!cancelled) setPlaceSearch((current) => ({ ...current, places }));
    })
      .then((result) => {
        if (cancelled) return;
        setPlaceSearch({
          status: "ready",
          places: result.places,
          message: "",
          warning: result.mode === "rare" ? "Tuyến dài nên chỉ tìm cửa khẩu, sân bay và thú y." : "",
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPlaceSearch({
          ...NO_PLACES,
          status: "error",
          message: error instanceof Error ? error.message : "Không tải được điểm dừng từ Geoapify.",
        });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [includeGeoapifyPlaces, route, hasRoute, originKey, destinationKey, placeSearchRetry]);

  // 3. Lọc và sắp xếp điểm dừng gợi ý bám sát tuyến đường (Corridor Guard)
  const stops = useMemo<SuggestedStop[]>(() => {
    if (!hasRoute || !validOrigin || !validDestination) return [];

    // Nếu là tuyến hàng không AIR: Chỉ gợi ý các sân bay hoặc trạm kiểm dịch ở 2 đầu xuất phát và đích
    if (route?.mode === "AIR") {
      return candidates
        .filter((c) => isValid(c) && c.locationId !== validOrigin.locationId && c.locationId !== validDestination.locationId)
        .filter((c) => {
          const isOriginCountry = c.countryCode === validOrigin.countryCode;
          const isDestCountry = c.countryCode === validDestination.countryCode;
          const isHub = c.type === "AIRPORT" || c.type === "QUARANTINE_FACILITY" || c.routeRole === "QUARANTINE";
          return (isOriginCountry || isDestCountry) && isHub;
        })
        .map((location) => ({
          key: `system:${location.locationId}`,
          name: location.name,
          source: "system" as const,
          locationId: location.locationId,
          stopType: stopTypeForLocation(location.type),
          label: `${location.type === "AIRPORT" ? "Sân bay chuyển tiếp" : "Trạm kiểm dịch"} (${location.countryCode})`,
          point: toPoint(location),
          alongKm: location.countryCode === validOrigin.countryCode ? 10 : 90,
          offRouteKm: 0,
        }));
    }

    // Tuyến đường bộ ROAD: Lọc theo cự ly thực tế tới tuyến (offRouteKm <= corridorKm)
    if (!route || route.path.length < 2) return [];
    const sampled = samplePath(route.path);
    const cum = cumulativeKm(sampled);

    const system: SuggestedStop[] = candidates
      .filter((c) => isValid(c) && c.locationId !== validOrigin.locationId && c.locationId !== validDestination.locationId)
      // Không đưa POI ở quốc gia khác vào danh sách của một chặng đường bộ nếu không đi qua
      .filter((c) => {
        if (validOrigin.countryCode && validDestination.countryCode && validOrigin.countryCode === validDestination.countryCode) {
          return c.countryCode === validOrigin.countryCode;
        }
        return true;
      })
      .map((location) => {
        const point = toPoint(location);
        const nearest = nearestOnPath(point, sampled);
        return {
          key: `system:${location.locationId}`,
          name: location.name,
          source: "system" as const,
          locationId: location.locationId,
          stopType: stopTypeForLocation(location.type),
          label: [location.type, location.countryCode].filter(Boolean).join(" · ") || "Địa điểm hệ thống",
          point,
          alongKm: cum[nearest.index] ?? 0,
          offRouteKm: nearest.distanceKm,
        };
      })
      .filter((stop) => stop.offRouteKm <= corridorKm);

    // Lọc các điểm dừng từ Geoapify Places với ngưỡng hành lang corridorKm
    const fromGeoapify =
      placeSearch.places.length > 0
        ? selectGeoapifyStops(placeSearch.places, sampled, system.map((stop) => stop.point), corridorKm)
        : [];

    return [...system, ...fromGeoapify].sort((a, b) => a.alongKm - b.alongKm);
  }, [hasRoute, validOrigin, validDestination, route, candidates, corridorKm, placeSearch]);

  const loading = hasRoute && (!routeSettled || placeSearch.status === "loading");

  useEffect(() => {
    onStopsChangeRef.current = onStopsChange;
  });
  useEffect(() => {
    onStopsChangeRef.current?.(stops, { loading });
  }, [stops, loading]);

  // 4. Khởi tạo bản đồ Leaflet và TileLayer (Persistent Map Lifecycle)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Tránh re-instantiate nếu map đã được khởi tạo
    if (mapInstanceRef.current) return;

    const map = L.map(container, {
      scrollWheelZoom: true,
      zoomControl: true,
      attributionControl: true,
    });
    mapInstanceRef.current = map;

    // FeatureGroup chứa tất cả polyline, marker và điểm dừng
    const overlayGroup = L.featureGroup().addTo(map);
    overlayLayerRef.current = overlayGroup;

    map.setView([15.0, 105.0], 5);

    // Quản lý lớp bản đồ nền OpenStreetMap thuần khiết
    const tileUrl = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
    const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

    setTilesLoading(true);
    const tileLayer = L.tileLayer(tileUrl, {
      subdomains: ["a", "b", "c"],
      maxZoom: 19,
      attribution,
    });

    tileLayer.on("loading", () => setTilesLoading(true));
    tileLayer.on("load", () => {
      setTilesLoading(false);
      setTileErrorCount(0);
    });
    tileLayer.on("tileerror", () => {
      setTileErrorCount((c) => c + 1);
    });

    tileLayer.addTo(map);
    tileLayerRef.current = tileLayer;

    // Xử lý ResizeObserver tự động invalidateSize
    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(container);

    const t1 = window.setTimeout(() => map.invalidateSize(), 50);
    const t2 = window.setTimeout(() => map.invalidateSize(), 200);
    const t3 = window.setTimeout(() => map.invalidateSize(), 500);

    return () => {
      ro.disconnect();
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      map.remove();
      mapInstanceRef.current = null;
      overlayLayerRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Áp dụng lớp phủ nền tối (Dark mode filter) cho bản đồ OpenStreetMap qua CSS mà không tải Carto
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (tileMode === "dark") {
      container.classList.add("dark-map-tiles");
    } else {
      container.classList.remove("dark-map-tiles");
    }
  }, [tileMode]);

  // Tự động di chuyển góc nhìn (pan/zoom) tới mốc hành trình được chọn
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !focusedLocation) return;
    const lat = Number(focusedLocation.latitude);
    const lng = Number(focusedLocation.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      try {
        map.setView([lat, lng], 14, { animate: false });
      } catch {
        // Tránh lỗi chuyển frame Leaflet
      }
    }
  }, [focusedLocation]);

  // 6. Vẽ lộ trình, marker và các điểm dừng (Overlay Sync)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const overlayGroup = overlayLayerRef.current;
    if (!map || !overlayGroup) return;

    // Xóa toàn bộ layer cũ trước khi vẽ lại
    overlayGroup.clearLayers();

    const bounds = L.latLngBounds([]);

    // TRƯỜNG HỢP 1: Chuỗi mốc hành trình liên tiếp (A ➔ Trung gian 1, 2, 3... ➔ B)
    if (milestoneChain.length >= 2) {
      for (let i = 0; i < milestoneChain.length - 1; i++) {
        const from = milestoneChain[i];
        const to = milestoneChain[i + 1];

        const fromPt: LatLngPoint = { lat: from.latitude, lng: from.longitude };
        const toPt: LatLngPoint = { lat: to.latitude, lng: to.longitude };

        bounds.extend([fromPt.lat, fromPt.lng]);
        bounds.extend([toPt.lat, toPt.lng]);

        const dist = haversineKm(fromPt, toPt);
        const matchingLeg = legs.find(
          (l) =>
            l.sequenceNo === i + 1 ||
            (l.originLocationName === from.locationName && l.destinationLocationName === to.locationName)
        );

        const isAir = checkIsAirLeg(from, to, matchingLeg?.transportMode);
        const isCurrentLeg = currentLegIndex === null || currentLegIndex === i;

        let strokeColor = "#f59e0b"; // Vàng cam cho ROAD
        let dashArray: string | undefined = undefined; // NÉT LIỀN CHO ĐƯỜNG BỘ
        let segmentPath: LatLngPoint[] = [fromPt, toPt];
        let legModeName = "Đường bộ 🚚";
        let displayDist = dist * 1.3;
        let displayDuration = `${Math.round((displayDist / 50) * 60)} phút`;
        let cachedOsrm: OsrmSegmentRecord | undefined = undefined;

        if (isAir) {
          strokeColor = "#2563eb"; // XANH DƯƠNG CHUẨN CHO HÀNG KHÔNG
          dashArray = "8 6"; // NÉT ĐỨT CHO HÀNG KHÔNG
          segmentPath = greatCirclePath(fromPt, toPt, 60);
          legModeName = "Hàng không ✈️" + (matchingLeg?.flightNumber ? ` (${matchingLeg.flightNumber})` : "");
          displayDist = dist;
          displayDuration = `${(dist / 750).toFixed(1)} giờ bay`;
        } else {
          const cacheKey = `${from.latitude.toFixed(4)},${from.longitude.toFixed(4)}_${to.latitude.toFixed(4)},${to.longitude.toFixed(4)}`;
          cachedOsrm = osrmSegments[cacheKey];
          if (cachedOsrm && cachedOsrm.path && cachedOsrm.path.length > 0) {
            strokeColor = "#f59e0b";
            dashArray = undefined;
            segmentPath = cachedOsrm.path;
            displayDist = cachedOsrm.distanceKm;
            displayDuration = cachedOsrm.durationText;
          } else {
            // TUYỆT ĐỐI KHÔNG VẼ ĐƯỜNG MÀU CAM QUA BIỂN HOẶC NỐI THẲNG TRÊN BẢN ĐỒ:
            // Nếu không tìm thấy đường bộ OSRM (vượt biển, đại dương, cách trở địa lý)
            // -> BẮT BUỘC CHUYỂN THÀNH HÀNG KHÔNG NÉT ĐỨT MÀU XANH DƯƠNG
            strokeColor = "#2563eb"; // Xanh dương nét đứt
            dashArray = "8 6";
            segmentPath = greatCirclePath(fromPt, toPt, 60);
            legModeName = "Hàng không ✈️";
            displayDist = dist;
            displayDuration = `${(dist / 750).toFixed(1)} giờ bay`;
          }
        }

        // Tùy biến độ mờ/đậm theo chặng đang xem
        const polyWeight = isCurrentLeg ? 5.5 : 3.5;
        const polyOpacity = isCurrentLeg ? 0.95 : 0.35;

        const polyline = L.polyline(
          segmentPath.map((p) => [p.lat, p.lng]),
          { color: strokeColor, weight: polyWeight, opacity: polyOpacity, dashArray }
        );

        polyline.bindPopup(`
          <div style="font-size:12px; line-height:1.5;">
            <strong style="color:${strokeColor}">Đoạn ${i + 1}: ${legModeName}</strong><br/>
            <span>Từ: <strong>${from.stopName}</strong> (Mốc #${from.sequenceNo})</span><br/>
            <span>Đến: <strong>${to.stopName}</strong> (Mốc #${to.sequenceNo})</span><br/>
            <span>Cự ly: <strong>${displayDist.toFixed(1)} km</strong> · Thời gian: <strong>${displayDuration}</strong></span><br/>
            <span style="color:#64748b; font-size:11px;">${isAir ? "✈️ Đường hàng không bay qua không phận" : "🚚 Bám theo mạng lưới đường bộ thực tế (OSRM Driving Engine)"}</span>
          </div>
        `);
        overlayGroup.addLayer(polyline);

        // NÂNG CẤP 1: MŨI TÊN CHỈ CHIỀU DI CHUYỂN (Direction Arrows) trên đường màu cam
        if (!isAir && segmentPath.length >= 4) {
          const arrows = generateDirectionArrows(segmentPath, 10, 4);
          arrows.forEach((arr) => {
            const arrowMarker = L.marker([arr.lat, arr.lng], {
              icon: createArrowMarkerIcon(arr.bearing),
              interactive: false,
              opacity: isCurrentLeg ? 0.95 : 0.3,
            });
            overlayGroup.addLayer(arrowMarker);
          });
        }

        // NÂNG CẤP 2: ĐÁNH DẤU CÁC ĐIỂM RẼ (Turn Maneuvers) TỪ DỮ LIỆU OSRM
        if (!isAir && cachedOsrm?.maneuvers && cachedOsrm.maneuvers.length > 0 && isCurrentLeg) {
          cachedOsrm.maneuvers.forEach((m) => {
            const isSelected = selectedManeuverId === m.id;
            const roadBadge = m.roadName && m.roadName.length > 2 ? m.roadName.slice(0, 16) : undefined;

            const maneuverMarker = L.marker([m.lat, m.lng], {
              icon: createManeuverMarkerIcon(m.sequenceNo, m.action, isSelected, roadBadge),
              zIndexOffset: isSelected ? 1200 : 600,
            });

            maneuverMarker.bindPopup(`
              <div style="font-size:12px; line-height:1.45; min-width:190px;">
                <div style="font-weight:700; color:#d97706; margin-bottom:4px;">
                  Điểm rẽ #${m.sequenceNo}: ${m.instruction}
                </div>
                ${m.roadName ? `<div>Tên đường: <strong>${m.roadName}</strong></div>` : ""}
                <div>Khoảng cách: <strong>${m.distanceKm} km</strong> (~${m.durationMinutes} phút)</div>
                ${m.speedLimitKmh ? `<div>Tốc độ an toàn: ≤ <strong>${m.speedLimitKmh} km/h</strong></div>` : ""}
                <div style="margin-top:6px; padding:4px 6px; background:rgba(245,158,11,0.12); border-left:3px solid #f59e0b; font-size:11px; color:#b45309; border-radius:3px;">
                  <strong>Lưu ý chở ngựa:</strong> ${m.safetyTip}
                </div>
                <div style="margin-top:4px; text-align:right;">
                  <span style="color:#2563eb; font-size:10px; font-weight:600;">Nhấp để đồng bộ danh sách chỉ dẫn</span>
                </div>
              </div>
            `);

            maneuverMarker.on("click", () => {
              onSelectManeuver?.(m);
            });

            overlayGroup.addLayer(maneuverMarker);

            // NÂNG CẤP 3: LÀM NỔI BẬT ĐOẠN ĐƯỜNG KHI CHỌN (Glow Polyline)
            if (isSelected && m.subPath && m.subPath.length > 0) {
              const glowLine = L.polyline(
                m.subPath.map((p) => [p.lat, p.lng]),
                { color: "#ea580c", weight: 9, opacity: 0.85 }
              );
              overlayGroup.addLayer(glowLine);
            }
          });
        }
      }

      // Vẽ marker cho từng mốc trong milestoneChain
      milestoneChain.forEach((stop, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === milestoneChain.length - 1;
        const pinColor = isFirst ? "#16a34a" : isLast ? "#dc2626" : stop.resolvedType === "AIRPORT" ? "#0284c7" : "#2563eb";
        const pinLabel = isFirst ? "A" : isLast ? "B" : String(stop.sequenceNo);

        const marker = L.marker([stop.latitude, stop.longitude], {
          icon: createPinIcon(pinLabel, pinColor),
          zIndexOffset: 1000,
        });

        marker.bindPopup(`
          <div style="font-size:12px; line-height:1.4;">
            <strong style="color:${pinColor}">Mốc #${stop.sequenceNo}: ${stop.stopName}</strong><br/>
            <span>${stop.locationName || ""}</span><br/>
            <span style="font-size:11px; color:#64748b;">Phân loại: ${stop.stopType}</span><br/>
            <span style="color:#2563eb; font-size:11px; font-weight:600;">Nhấp để xem chỉ dẫn lái xe đến mốc này</span>
          </div>
        `);

        marker.on("click", () => {
          if (onSelectStop) {
            onSelectStop(stop.stopId || String(stop.sequenceNo));
          }
        });

        overlayGroup.addLayer(marker);
      });
    }

    // Trường hợp 2: Bản đồ đa phương thức (Hiển thị các chặng legs khi chưa có chuỗi mốc >= 2)
    else if (hasMultimodalLegs && legs && legs.length > 0) {
      legs.forEach((leg) => {
        if (!leg.originLatitude || !leg.originLongitude || !leg.destinationLatitude || !leg.destinationLongitude) {
          return;
        }
        const fromPoint: LatLngPoint = { lat: leg.originLatitude, lng: leg.originLongitude };
        const toPointCoord: LatLngPoint = { lat: leg.destinationLatitude, lng: leg.destinationLongitude };

        bounds.extend([fromPoint.lat, fromPoint.lng]);
        bounds.extend([toPointCoord.lat, toPointCoord.lng]);

        let legPath: LatLngPoint[] = [];
        let strokeColor = "#f59e0b"; // Vàng cam cho ROAD
        let dashArray: string | undefined = undefined;
        let legModeName = "Đường bộ";

        if (leg.transportMode === "AIR") {
          strokeColor = "#2563eb"; // Xanh dương nét đứt cho Hàng không
          dashArray = "8 6";
          legPath = greatCirclePath(fromPoint, toPointCoord, 80);
          legModeName = "Hàng không ✈️ " + (leg.flightNumber || "");
        } else if (leg.transportMode === "SEA") {
          strokeColor = "#0284c7"; // Xanh hải quân cho Đường biển
          dashArray = "12 8";
          legPath = greatCirclePath(fromPoint, toPointCoord, 60);
          legModeName = "Đường biển ⚓ " + (leg.vesselName || "");
        } else if (leg.transportMode === "TRANSFER") {
          strokeColor = "#a855f7"; // Tím cho Chuyển tiếp
          dashArray = "4 4";
          legPath = [fromPoint, toPointCoord];
          legModeName = "Chuyển tiếp";
        } else {
          if (leg.encodedPolyline) {
            legPath = decodePolyline(leg.encodedPolyline);
          } else {
            legPath = [fromPoint, toPointCoord];
          }
          legModeName = "Đường bộ 🚚";
        }

        if (legPath.length > 0) {
          const polyline = L.polyline(
            legPath.map((p) => [p.lat, p.lng]),
            { color: strokeColor, weight: 5, opacity: 0.9, dashArray },
          );
          polyline.bindPopup(`
            <div style="font-size:12px; line-height:1.5;">
              <strong style="color:${strokeColor}">Chặng ${leg.sequenceNo}: ${legModeName}</strong><br/>
              <span>Từ: ${leg.originLocationName || "Xuất phát"} (${leg.originCountryCode || ""})</span><br/>
              <span>Đến: ${leg.destinationLocationName || "Đích"} (${leg.destinationCountryCode || ""})</span><br/>
              ${leg.distanceKm ? `<span>Cự ly: ${leg.distanceKm.toFixed(1)} km</span><br/>` : ""}
              ${leg.durationText ? `<span>Thời gian: ${leg.durationText}</span>` : ""}
            </div>
          `);
          overlayGroup.addLayer(polyline);
        }

        const legMarker = L.marker([fromPoint.lat, fromPoint.lng], {
          icon: createPinIcon(String(leg.sequenceNo), strokeColor),
        });
        legMarker.bindPopup(`<strong>Chặng ${leg.sequenceNo} — Điểm đi</strong>: ${leg.originLocationName}`);
        overlayGroup.addLayer(legMarker);
      });
    }

    // Trường hợp B: Tuyến đơn lẻ (RouteMap tiêu chuẩn giữa origin và destination)
    else if (validOrigin && validDestination) {
      const from = toPoint(validOrigin);
      const to = toPoint(validDestination);

      bounds.extend([from.lat, from.lng]);
      bounds.extend([to.lat, to.lng]);

      const isBothAirports = validOrigin.type === "AIRPORT" && validDestination.type === "AIRPORT";
      const isOverwater = isOverwaterOrInternational(validOrigin, validDestination);
      const isAir = isBothAirports || route?.mode === "AIR";

      // NGUYÊN TẮC EQUIDELI:
      // 1. Tuyệt đối không vẽ đường bộ (màu cam) xuyên qua biển.
      // 2. Không vẽ đường nối trực tiếp từ A đến B qua biển khi hai điểm không phải là cặp sân bay (vì phải đi qua sân bay kết nối).
      // 3. Khi hai điểm cách trở qua biển và chưa có danh sách chặng cụ thể: Chỉ hiển thị vị trí 2 mốc A và B, không vẽ đường nối giả.
      const shouldDrawLine = isBothAirports || (!isOverwater && route && route.path.length > 0);

      if (shouldDrawLine) {
        const strokeColor = isAir ? "#2563eb" : "#f59e0b";
        const dashArray = isAir ? "8 6" : undefined;
        const activePath = isAir ? greatCirclePath(from, to, 60) : route!.path;

        if (activePath.length > 0) {
          const polyline = L.polyline(
            activePath.map((p) => [p.lat, p.lng]),
            { color: strokeColor, weight: 5, opacity: 0.95, dashArray },
          );
          polyline.bindPopup(`
            <div style="font-size:12px; line-height:1.5;">
              <strong style="color:${strokeColor}">${isAir ? `Tuyến hàng không (nét đứt màu xanh dương): ~${Math.round(haversineKm(from, to))} km` : `Tuyến đường bộ (nét liền màu cam): ${route?.distanceKm || Math.round(haversineKm(from, to))} km`}</strong><br/>
              <span>Điểm đi: ${validOrigin.name} (${validOrigin.countryCode || ""})</span><br/>
              <span>Điểm đến: ${validDestination.name} (${validDestination.countryCode || ""})</span>
            </div>
          `);
          overlayGroup.addLayer(polyline);
        }
      }

      // Marker A (Origin) - LUÔN LUÔN HIỂN THỊ
      const markerA = L.marker([from.lat, from.lng], {
        icon: createPinIcon("A", "#16a34a"),
      });
      markerA.bindPopup(`<strong>Điểm xuất phát (A)</strong>: ${validOrigin.name}<br/>${validOrigin.type || ""} · ${validOrigin.countryCode || ""}`);
      overlayGroup.addLayer(markerA);

      // Marker B (Destination) - LUÔN LUÔN HIỂN THỊ
      const markerB = L.marker([to.lat, to.lng], {
        icon: createPinIcon("B", "#dc2626"),
      });
      markerB.bindPopup(`<strong>Điểm đến (B)</strong>: ${validDestination.name}<br/>${validDestination.type || ""} · ${validDestination.countryCode || ""}`);
      overlayGroup.addLayer(markerB);

      // Marker các điểm dừng gợi ý
      stops.forEach((stop, index) => {
        bounds.extend([stop.point.lat, stop.point.lng]);
        const stopMarker = L.marker([stop.point.lat, stop.point.lng], {
          icon: createPinIcon(String(index + 1), stop.source === "geoapify" ? "#7c3aed" : "#2563eb"),
        });
        stopMarker.bindPopup(`
          <div style="font-size:12px; line-height:1.4;">
            <strong>Điểm dừng #${index + 1}: ${stop.name}</strong><br/>
            <span>Loại: ${stop.label}</span><br/>
            <span>Khoảng cách đến tuyến: ~${Math.round(stop.offRouteKm)} km</span><br/>
            <span style="color:#64748b">Nguồn: ${stop.source === "geoapify" ? "Geoapify / OSM (tham khảo)" : "Danh mục hệ thống EQUIDELI"}</span>
          </div>
        `);
        overlayGroup.addLayer(stopMarker);
      });
    }

    // Hiển thị các điểm dừng thực tế đã lưu trong kế hoạch (nếu chưa có chuỗi mốc >= 2)
    if (milestoneChain.length < 2 && existingStops && existingStops.length > 0) {
      existingStops.forEach((stop) => {
        if (stop.latitude && stop.longitude) {
          bounds.extend([stop.latitude, stop.longitude]);
          const existingMarker = L.marker([stop.latitude, stop.longitude], {
            icon: createPinIcon(String(stop.sequenceNo), "#3b82f6"),
          });
          existingMarker.bindPopup(`<strong>Mốc #${stop.sequenceNo}: ${stop.locationName || stop.stopName}</strong><br/>${stop.stopType}<br/><span style="color:#2563eb; font-size:11px;">Nhấp để xem chỉ dẫn đến mốc này</span>`);
          existingMarker.on("click", () => {
            if (onSelectStop) {
              onSelectStop(stop.stopId || String(stop.sequenceNo));
            }
          });
          overlayGroup.addLayer(existingMarker);
        }
      });
    }

    // Căn khung hiển thị bản đồ theo chặng đang xem hoặc toàn tuyến
    try {
      if (currentLegIndex !== null && milestoneChain.length > currentLegIndex + 1) {
        const f = milestoneChain[currentLegIndex];
        const t = milestoneChain[currentLegIndex + 1];
        const subBounds = L.latLngBounds([[f.latitude, f.longitude], [t.latitude, t.longitude]]);
        const cKey = `${f.latitude.toFixed(4)},${f.longitude.toFixed(4)}_${t.latitude.toFixed(4)},${t.longitude.toFixed(4)}`;
        const cSeg = osrmSegments[cKey];
        if (cSeg?.path && cSeg.path.length > 0) {
          cSeg.path.forEach((p) => subBounds.extend([p.lat, p.lng]));
        }
        if (subBounds.isValid()) {
          map.fitBounds(subBounds, { padding: [50, 50], maxZoom: 15 });
        }
      } else if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
      } else {
        map.setView([15.0, 105.0], 5);
      }
    } catch {
      // Safe catch
    }

    try {
      map.invalidateSize();
    } catch {
      // Safe catch
    }
  }, [hasMultimodalLegs, legs, route, validOrigin, validDestination, stops, existingStops, milestoneChain, osrmSegments, currentLegIndex, selectedManeuverId]);

  // Tự động di chuyển góc nhìn (pan/zoom) tới Maneuver khi tài xế nhấp vào bước chỉ dẫn bên danh sách
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedManeuverId) return;

    for (const seg of Object.values(osrmSegments)) {
      const found = seg.maneuvers?.find((m) => m.id === selectedManeuverId);
      if (found) {
        try {
          map.setView([found.lat, found.lng], 16, { animate: false });
        } catch {
          // Safe catch
        }
        break;
      }
    }
  }, [selectedManeuverId, osrmSegments]);

  // Hàm tự động căn khung lại bản đồ
  const handleFitBounds = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    try {
      map.invalidateSize();
    } catch {
      // Safe catch
    }
    const bounds = L.latLngBounds([]);
    if (validOrigin) bounds.extend([Number(validOrigin.latitude), Number(validOrigin.longitude)]);
    if (validDestination) bounds.extend([Number(validDestination.latitude), Number(validDestination.longitude)]);
    stops.forEach((s) => bounds.extend([s.point.lat, s.point.lng]));
    existingStops.forEach((s) => {
      if (s.latitude && s.longitude) bounds.extend([s.latitude, s.longitude]);
    });
    if (hasMultimodalLegs && legs) {
      legs.forEach((leg) => {
        if (leg.originLatitude && leg.originLongitude) bounds.extend([leg.originLatitude, leg.originLongitude]);
        if (leg.destinationLatitude && leg.destinationLongitude) bounds.extend([leg.destinationLatitude, leg.destinationLongitude]);
      });
    }
    try {
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
      }
    } catch {
      // Safe catch
    }
  };

  const mapHeight = typeof height === "number" ? `${height}px` : height || "420px";

  return (
    <Card className="overflow-hidden border border-border bg-card">
      <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
          <RouteIcon className="h-4 w-4 text-primary" /> Bản đồ lộ trình & Điểm dừng vận chuyển
        </CardTitle>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setTileMode((m) => (m === "dark" ? "osm" : "dark"))}
            className="h-8 gap-1 text-xs"
            title="Đổi kiểu bản đồ nền"
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{tileMode === "dark" ? "Đường phố (Sáng)" : "Nền tối"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleFitBounds}
            className="h-8 gap-1 text-xs"
            title="Căn vừa toàn bộ hành trình"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Căn khung</span>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* BỘ CHỌN CHẶNG TRỰC QUAN (LEG SELECTOR) */}
        {milestoneChain.length >= 2 && (
          <div className="flex flex-wrap items-center gap-2 pb-1">
            <span className="text-xs font-semibold text-muted-foreground shrink-0 flex items-center gap-1">
              <Navigation className="h-3.5 w-3.5 text-primary" /> Chọn xem chặng:
            </span>
            <Button
              type="button"
              size="sm"
              variant={currentLegIndex === null ? "default" : "outline"}
              onClick={() => handleLegChange(null)}
              className={`h-7 text-xs px-2.5 shrink-0 transition-all ${
                currentLegIndex === null
                  ? "bg-primary text-primary-foreground font-semibold shadow-sm ring-2 ring-primary/40"
                  : ""
              }`}
            >
              🌐 Toàn tuyến ({milestoneChain.length - 1} chặng)
            </Button>
            {Array.from({ length: milestoneChain.length - 1 }).map((_, idx) => {
              const from = milestoneChain[idx];
              const to = milestoneChain[idx + 1];
              const isAir = checkIsAirLeg(from, to);
              const isSelected = currentLegIndex === idx;

              return (
                <Button
                  key={idx}
                  type="button"
                  size="sm"
                  variant={isSelected ? "secondary" : "outline"}
                  onClick={() => handleLegChange(idx)}
                  className={`h-7 text-xs px-2.5 shrink-0 gap-1.5 transition-all ${
                    isSelected
                      ? isAir
                        ? "border-blue-500 bg-blue-500/20 text-blue-300 font-bold ring-2 ring-blue-500/40"
                        : "border-amber-500 bg-amber-500/20 text-amber-300 font-bold ring-2 ring-amber-500/40"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{isAir ? "✈️" : "🚚"}</span>
                  <span>Chặng {idx + 1}: Mốc #{from.sequenceNo} ➔ #{to.sequenceNo}</span>
                  <Badge variant="outline" className={`text-[9px] px-1 py-0 ${isAir ? "text-blue-400 border-blue-500/40" : "text-amber-400 border-amber-500/40"}`}>
                    {isAir ? "Hàng không" : "Đường bộ"}
                  </Badge>
                </Button>
              );
            })}
          </div>
        )}

        <div
          className="relative w-full overflow-hidden rounded-lg border border-border bg-[#0b1329]"
          style={{ height: mapHeight, minHeight: "420px" }}
        >
          <div
            ref={containerRef}
            role="application"
            aria-label="Bản đồ tuyến vận chuyển"
            style={{ height: mapHeight, minHeight: "420px", width: "100%", zIndex: 1 }}
            className="w-full h-full"
          />
          {!hasRoute && !hasMultimodalLegs && milestoneChain.length < 2 && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-background/80 p-6 backdrop-blur-sm">
              <p className="rounded-lg border border-dashed border-border bg-card/90 p-6 text-center text-sm text-muted-foreground shadow-sm">
                Chọn điểm đi và điểm đến (hoặc cấu hình các chặng) để xem tuyến đường và điểm dừng trực quan trên bản đồ địa lý.
              </p>
            </div>
          )}
          {tilesLoading && (
                <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 rounded-md bg-background/80 px-2.5 py-1 text-[11px] text-muted-foreground backdrop-blur-sm border border-border">
                  <div className="h-2 w-2 animate-ping rounded-full bg-primary" />
                  Đang tải bản đồ…
                </div>
              )}
              {tileErrorCount > 5 && (
                <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-md bg-amber-500/90 px-3 py-1.5 text-xs text-white shadow-lg backdrop-blur-sm">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Dịch vụ bản đồ OSM phản hồi chậm, đang thử kết nối lại...</span>
                </div>
              )}
            </div>

            {/* Thông tin tuyến và ghi chú phân loại */}
            <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1.5 text-xs">
              {milestoneChain.length >= 2 ? (
                <div className="flex items-center gap-2 font-medium text-foreground">
                  <Truck className="h-4 w-4 text-[#f59e0b]" />
                  <span>
                    Lộ trình chuỗi {milestoneChain.length} mốc liên tiếp: Đường bộ (nét liền màu cam bám theo đường thật OSRM) · Đường hàng không (nét đứt màu xanh dương).
                  </span>
                </div>
              ) : route ? (
                <div className="flex items-center gap-2 font-medium text-foreground">
                  {route.mode === "AIR" && <Plane className="h-4 w-4 text-[#2563eb]" />}
                  {route.mode === "ROAD" && <Truck className="h-4 w-4 text-[#f59e0b]" />}
                  <span>{route.statusDescription}</span>
                </div>
              ) : null}
              {hasMultimodalLegs && milestoneChain.length < 2 && (
                <p className="font-medium text-foreground">
                  Hành trình đa phương thức gồm {legs.length} chặng (đường bộ, hàng không) được kết nối tuần tự.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#16a34a]" /> Điểm xuất phát (A)</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#dc2626]" /> Điểm đến (B)</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#2563eb]" /> Mốc trung gian</span>
                <span className="flex items-center gap-1"><span className="h-0.5 w-3 bg-[#f59e0b]" /> Tuyến đường bộ (nét liền màu cam)</span>
                <span className="flex items-center gap-1"><span className="h-0.5 w-3 bg-[#2563eb] border-b border-dashed" /> Tuyến hàng không (nét đứt màu xanh dương)</span>
                <span className="flex items-center gap-1 text-[#f59e0b] font-medium">➤ Mũi tên chỉ chiều di chuyển</span>
                <span className="flex items-center gap-1 text-[#d97706] font-medium">↰ ↱ Ký hiệu điểm rẽ OSRM</span>
              </div>
            </div>

            {/* Danh sách chuỗi mốc hành trình hoặc điểm dừng gợi ý trên tuyến */}
            {milestoneChain.length >= 2 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Chuỗi mốc hành trình vận chuyển ({milestoneChain.length} mốc liên tiếp)
                  </h4>
                  <span className="text-[11px] text-muted-foreground">Nhấp vào mốc để xem vị trí trên bản đồ</span>
                </div>
                <ol className="space-y-1.5" aria-label="Danh sách mốc hành trình">
                  {milestoneChain.map((stop, idx) => {
                    const isFirst = idx === 0;
                    const isLast = idx === milestoneChain.length - 1;
                    const pinBg = isFirst ? "bg-[#16a34a]" : isLast ? "bg-[#dc2626]" : stop.resolvedType === "AIRPORT" ? "bg-[#0284c7]" : "bg-[#2563eb]";
                    const label = isFirst ? "A" : isLast ? "B" : String(stop.sequenceNo);

                    const nextStop = idx < milestoneChain.length - 1 ? milestoneChain[idx + 1] : null;
                    let nextSegmentText = "";
                    if (nextStop) {
                      const fromPt = { lat: stop.latitude, lng: stop.longitude };
                      const toPt = { lat: nextStop.latitude, lng: nextStop.longitude };
                      const dist = haversineKm(fromPt, toPt);
                      const isAir = checkIsAirLeg(stop, nextStop);
                      const cacheKey = `${stop.latitude.toFixed(4)},${stop.longitude.toFixed(4)}_${nextStop.latitude.toFixed(4)},${nextStop.longitude.toFixed(4)}`;
                      const cached = osrmSegments[cacheKey];

                      if (isAir) {
                        nextSegmentText = `✈️ Hàng không (~${Math.round(dist)} km, nét đứt màu xanh dương) ➔ Mốc #${nextStop.sequenceNo}`;
                      } else if (cached) {
                        nextSegmentText = `🚚 Đường bộ OSRM (${cached.distanceKm} km · ${cached.durationText}, nét liền màu cam) ➔ Mốc #${nextStop.sequenceNo}`;
                      } else {
                        nextSegmentText = `🚚 Đường bộ (~${Math.round(dist * 1.3)} km, nét liền màu cam) ➔ Mốc #${nextStop.sequenceNo}`;
                      }
                    }

                    return (
                      <li
                        key={stop.stopId || idx}
                        onClick={() => onSelectStop?.(stop.stopId || String(stop.sequenceNo))}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 p-2 rounded-md hover:bg-muted/50 cursor-pointer text-sm transition-colors border border-transparent hover:border-border"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${pinBg}`}>
                            {label}
                          </span>
                          <span className="font-medium text-foreground">
                            Mốc #{stop.sequenceNo}: {stop.stopName}
                            <span className="ml-1.5 text-xs text-muted-foreground font-normal">
                              ({stop.stopType})
                            </span>
                          </span>
                        </div>
                        {nextSegmentText && (
                          <span className="text-[11px] text-amber-500 font-medium pl-7 sm:pl-0">
                            {nextSegmentText}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            ) : (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Các điểm dừng dọc hành lang ({stops.length} điểm trong bán kính {corridorKm} km)
                </h4>
                <ol className="space-y-1.5" aria-label="Danh sách điểm dừng trên tuyến">
                  <li className="flex items-center gap-3 text-sm">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#16a34a] text-[11px] font-bold text-white">A</span>
                    <span className="font-medium">{validOrigin?.name}</span>
                    <span className="text-xs text-muted-foreground">({validOrigin?.countryCode || "Xuất phát"})</span>
                  </li>
                  {stops.map((stop, index) => (
                    <li key={stop.key} className="flex items-start gap-3 text-sm">
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${stop.source === "geoapify" ? "bg-[#7c3aed]" : "bg-[#2563eb]"}`}>
                        {index + 1}
                      </span>
                      <span>
                        {stop.name}
                        <span className="ml-1 text-xs text-muted-foreground">
                          {stop.label}
                          {stop.offRouteKm > 0 ? ` · cách tuyến ~${Math.round(stop.offRouteKm)} km` : ""}
                          {stop.source === "geoapify" ? " · Geoapify/OSM (tham khảo)" : " · Danh mục hệ thống"}
                        </span>
                      </span>
                    </li>
                  ))}
                  <li className="flex items-center gap-3 text-sm">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#dc2626] text-[11px] font-bold text-white">B</span>
                    <span className="font-medium">{validDestination?.name}</span>
                    <span className="text-xs text-muted-foreground">({validDestination?.countryCode || "Điểm đến"})</span>
                  </li>
                </ol>
              </div>
            )}

            {includeGeoapifyPlaces && route?.driving && placeSearch.status === "loading" && (
              <p className="text-xs text-muted-foreground">Đang tìm các cơ sở thú y và trạm dừng thật dọc hành lang đường bộ…</p>
            )}
            {includeGeoapifyPlaces && placeSearch.status === "error" && (
              <p role="alert" className="text-xs text-destructive flex items-center gap-2">
                <span>{placeSearch.message}</span>
                <button type="button" className="underline inline-flex items-center gap-1" onClick={() => setPlaceSearchRetry((n) => n + 1)}>
                  <RotateCcw className="h-3 w-3" /> Thử lại
                </button>
              </p>
            )}
            {route && route.mode === "AIR" && (
              <p className="text-xs text-muted-foreground">
                ✈️ Tuyến hàng không xuyên biên giới: Hiển thị đường bay trắc địa trực quan; không tìm điểm dừng đường bộ trên biển.
              </p>
            )}

            <p className="text-[11px] text-muted-foreground pt-1 border-t border-border">
              Bản đồ © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">OpenStreetMap</a> contributors
              {" · "}Gợi ý tiện ích: <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer" className="underline">Geoapify</a>/OSM · Định tuyến: OSRM Engine.
            </p>
            <p className="text-[10px] text-muted-foreground/70">
              Lưu ý: Dữ liệu lộ trình và bản đồ công cộng chỉ mang tính tham khảo trực quan, không thay thế cho phương án vận chuyển động vật sống và lộ trình bay chính thức được cơ quan kiểm dịch thú y & cơ quan hàng không cấp phép.
            </p>
      </CardContent>
    </Card>
  );
}
