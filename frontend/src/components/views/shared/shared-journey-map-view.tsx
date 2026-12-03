import { useEffect, useState, useMemo, useRef } from "react";
import { apiGet } from "@/lib/api-client";
import { updateRouteStopStatus, type DriverRouteStop } from "@/lib/driver-api";
import { getPlanLegs, type RouteLegResponse } from "@/lib/multimodal-api";
import { RouteMap, type MapLocation, type MapLeg, type MapPlanStop, type SuggestedStop } from "@/components/views/shared/route-map";
import { generateDrivingDirections, generateMultiStopRoadDirections, type DrivingStep } from "@/lib/auto-journey-planner";
import { type ParsedManeuver } from "@/lib/route-maneuvers";
import { formatDateTime } from "@/lib/constants";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import {
  Navigation,
  ShieldCheck,
  Milestone,
  CheckCircle2,
  Clock,
  ArrowRight,
  Eye,
  Compass,
  Truck,
  CornerUpLeft,
  CornerUpRight,
  ArrowUp,
  MapPin,
  RefreshCw,
} from "lucide-react";

export interface SharedJourneyMapViewProps {
  planId: string;
  planStatus?: string;
  isTripActive?: boolean;
  /**
   * Quyền thao tác xác nhận mốc:
   * - true: DRIVER được phân công vào kế hoạch (hiển thị nút Xác nhận đã đến / rời mốc)
   * - false: LOGISTICS_MANAGER, CUSTOMER (chỉ xem trạng thái và thời gian xác nhận)
   */
  canConfirmArrival?: boolean;
  onMilestoneConfirmed?: () => void;
  /**
   * Dữ liệu truyền từ component cha (nếu có). Nếu không có, component sẽ tự tải qua API.
   */
  initialStops?: any[];
  initialLegs?: any[];
  origin?: MapLocation | null;
  destination?: MapLocation | null;
  candidates?: MapLocation[];
  onStopsChange?: (stops: SuggestedStop[], meta: { loading: boolean }) => void;
}

export function SharedJourneyMapView({
  planId,
  planStatus = "IN_PROGRESS",
  isTripActive = true,
  canConfirmArrival = false,
  onMilestoneConfirmed,
  initialStops,
  initialLegs,
  origin,
  destination,
  candidates: propCandidates,
  onStopsChange,
}: SharedJourneyMapViewProps) {
  const { toast } = useToast();

  // Dữ liệu nội bộ nếu không truyền từ component cha
  const [stops, setStops] = useState<any[]>(initialStops || []);
  const [legs, setLegs] = useState<any[]>(initialLegs || []);
  const [candidates, setCandidates] = useState<MapLocation[]>(propCandidates || []);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Mốc và ngã rẽ đang chọn
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [focusedMapLocation, setFocusedMapLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [selectedManeuverId, setSelectedManeuverId] = useState<string | null>(null);
  const [osrmManeuvers, setOsrmManeuvers] = useState<ParsedManeuver[]>([]);
  const [activeLegIndex, setActiveLegIndex] = useState<number | null>(null);
  const [directionsViewMode, setDirectionsViewMode] = useState<"focused" | "all">("focused");

  // Quản lý ref của planId hiện tại để tránh race condition khi chuyển đổi nhanh giữa Plan A và Plan B
  const currentPlanIdRef = useRef<string>(planId);

  // Khi planId thay đổi, lập tức dọn sạch dữ liệu của plan cũ và reset state để tránh rò rỉ giữa Plan A và Plan B
  useEffect(() => {
    currentPlanIdRef.current = planId;
    setStops(initialStops || []);
    setLegs(initialLegs || []);
    setSelectedStopId(null);
    setFocusedMapLocation(null);
    setSelectedManeuverId(null);
    setOsrmManeuvers([]);
    setActiveLegIndex(null);
  }, [planId]);

  // Đồng bộ props khi parent cập nhật
  useEffect(() => {
    if (initialStops && initialStops.length > 0) {
      setStops(initialStops);
    }
  }, [initialStops]);

  useEffect(() => {
    if (initialLegs && initialLegs.length > 0) {
      setLegs(initialLegs);
    }
  }, [initialLegs]);

  useEffect(() => {
    if (propCandidates && propCandidates.length > 0) {
      setCandidates(propCandidates);
    }
  }, [propCandidates]);

  // Tải dữ liệu từ backend đúng theo planId mục tiêu, ngăn chặn rò rỉ dữ liệu giữa các Plan
  const fetchData = async () => {
    if (!planId) return;
    const targetPlanId = planId;
    setLoading(true);
    try {
      const needCandidates = candidates.length === 0 || candidates[0]?.latitude == null;

      const [stopsRes, legsRes, locsRes] = await Promise.allSettled([
        apiGet<DriverRouteStop[]>(`/transport-plans/${targetPlanId}/stops`),
        getPlanLegs(targetPlanId),
        needCandidates ? apiGet<MapLocation[]>("/locations") : Promise.resolve(candidates),
      ]);

      // Tránh race condition: Bỏ qua response nếu người dùng đã chuyển sang Plan khác
      if (currentPlanIdRef.current !== targetPlanId) return;

      if (stopsRes.status === "fulfilled" && stopsRes.value) {
        setStops(stopsRes.value);
      }
      if (legsRes.status === "fulfilled" && legsRes.value) {
        setLegs(legsRes.value);
      }
      if (locsRes.status === "fulfilled" && locsRes.value && locsRes.value.length > 0) {
        setCandidates(locsRes.value);
      }
    } catch {
      // Bỏ qua lỗi ngầm
    } finally {
      if (currentPlanIdRef.current === targetPlanId) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (planId) {
      void fetchData();
    }
  }, [planId]);

  // Sắp xếp các mốc theo sequenceNo và làm giàu tọa độ từ candidates nếu thiếu
  const sortedStops = useMemo(() => {
    return [...stops]
      .sort((a, b) => a.sequenceNo - b.sequenceNo)
      .map((s) => {
        const match = candidates.find(
          (c) =>
            (s.locationId && c.locationId === s.locationId) ||
            (s.locationName && c.name?.toLowerCase().trim() === s.locationName?.toLowerCase().trim()) ||
            (s.stopName && c.name?.toLowerCase().trim() === s.stopName?.toLowerCase().trim())
        );
        const lat = s.latitude != null ? Number(s.latitude) : (match?.latitude != null ? Number(match.latitude) : null);
        const lng = s.longitude != null ? Number(s.longitude) : (match?.longitude != null ? Number(match.longitude) : null);
        return {
          ...s,
          locationId: s.locationId || match?.locationId || null,
          locationName: s.locationName || match?.name || s.stopName,
          latitude: lat,
          longitude: lng,
          countryCode: s.countryCode || match?.countryCode || null,
        };
      });
  }, [stops, candidates]);

  // Tự động chọn mốc đầu tiên nếu chưa chọn
  useEffect(() => {
    if (!selectedStopId && sortedStops.length > 0) {
      setSelectedStopId(sortedStops[0].stopId);
    }
  }, [selectedStopId, sortedStops]);

  const selectedStop = useMemo(() => {
    return sortedStops.find((s) => s.stopId === selectedStopId) || sortedStops[0] || null;
  }, [sortedStops, selectedStopId]);

  // Chuẩn hóa điểm Origin và Destination cho bản đồ
  const mapOrigin = useMemo<MapLocation | null>(() => {
    if (origin && Number.isFinite(Number(origin.latitude)) && Number.isFinite(Number(origin.longitude))) return origin;
    if (sortedStops.length > 0) {
      const first = sortedStops[0];
      const match = candidates.find((c) => c.locationId === first.locationId);
      const lat = first.latitude != null ? Number(first.latitude) : (match?.latitude != null ? Number(match.latitude) : undefined);
      const lng = first.longitude != null ? Number(first.longitude) : (match?.longitude != null ? Number(match.longitude) : undefined);
      return {
        locationId: first.locationId || "origin",
        name: first.locationName || first.stopName || "Điểm xuất phát",
        latitude: lat,
        longitude: lng,
        countryCode: match?.countryCode || first.countryCode || "VNM",
        type: first.stopType || "ORIGIN",
      };
    }
    return null;
  }, [origin, sortedStops, candidates]);

  const mapDestination = useMemo<MapLocation | null>(() => {
    if (destination && Number.isFinite(Number(destination.latitude)) && Number.isFinite(Number(destination.longitude))) return destination;
    if (sortedStops.length > 1) {
      const last = sortedStops[sortedStops.length - 1];
      const match = candidates.find((c) => c.locationId === last.locationId);
      const lat = last.latitude != null ? Number(last.latitude) : (match?.latitude != null ? Number(match.latitude) : undefined);
      const lng = last.longitude != null ? Number(last.longitude) : (match?.longitude != null ? Number(match.longitude) : undefined);
      return {
        locationId: last.locationId || "dest",
        name: last.locationName || last.stopName || "Điểm đến",
        latitude: lat,
        longitude: lng,
        countryCode: match?.countryCode || last.countryCode || "JPN",
        type: last.stopType || "DESTINATION",
      };
    }
    return null;
  }, [destination, sortedStops, candidates]);

  // Chuyển đổi legs sang MapLeg format
  const mapLegs = useMemo<MapLeg[]>(() => {
    return (legs || []).map((l) => ({
      legId: l.legId,
      sequenceNo: l.sequenceNo,
      transportMode: l.transportMode,
      originLocationName: l.originLocationName,
      originCountryCode: l.originCountryCode,
      originLatitude: l.originLatitude,
      originLongitude: l.originLongitude,
      destinationLocationName: l.destinationLocationName,
      destinationCountryCode: l.destinationCountryCode,
      destinationLatitude: l.destinationLatitude,
      destinationLongitude: l.destinationLongitude,
      distanceKm: l.distanceKm,
      durationText: l.durationText,
      encodedPolyline: l.encodedPolyline,
      flightNumber: l.flightNumber,
      vesselName: l.vesselName,
      status: l.status,
    }));
  }, [legs]);

  // Chuyển đổi stops sang MapPlanStop format
  const mapStops = useMemo<MapPlanStop[]>(() => {
    return sortedStops.map((s) => ({
      stopId: s.stopId,
      sequenceNo: s.sequenceNo,
      stopName: s.stopName,
      locationName: s.locationName,
      stopType: s.stopType,
      plannedArrivalTime: s.plannedArrivalTime,
      plannedDepartureTime: s.plannedDepartureTime,
      latitude: s.latitude != null ? Number(s.latitude) : undefined,
      longitude: s.longitude != null ? Number(s.longitude) : undefined,
      locationId: s.locationId,
    }));
  }, [sortedStops]);

  // Sinh chỉ dẫn lái xe chi tiết toàn tuyến (Multi-Stop Road Directions)
  const multiStopDirections = useMemo(() => {
    if (sortedStops.length < 2) return [];
    return generateMultiStopRoadDirections(sortedStops);
  }, [sortedStops]);

  // Chỉ dẫn cho chặng tới mốc đang chọn
  const focusedMilestoneDirections = useMemo(() => {
    if (!selectedStop || sortedStops.length < 2) return [];
    const currentIndex = sortedStops.findIndex((s) => s.stopId === selectedStop.stopId);
    if (currentIndex <= 0) {
      // Mốc đầu tiên: xuất phát
      const originRef = {
        locationId: selectedStop.locationId || "origin",
        name: selectedStop.stopName,
        type: selectedStop.stopType,
        latitude: Number(selectedStop.latitude) || 10.82,
        longitude: Number(selectedStop.longitude) || 106.66,
        countryCode: "VN",
      };
      return generateDrivingDirections(originRef, originRef, 2);
    }

    const prevStop = sortedStops[currentIndex - 1];
    const prevRef = {
      locationId: prevStop.locationId || "prev",
      name: prevStop.stopName,
      type: prevStop.stopType,
      latitude: Number(prevStop.latitude) || 10.82,
      longitude: Number(prevStop.longitude) || 106.66,
      countryCode: "VN",
    };
    const targetRef = {
      locationId: selectedStop.locationId || "target",
      name: selectedStop.stopName,
      type: selectedStop.stopType,
      latitude: Number(selectedStop.latitude) || 10.85,
      longitude: Number(selectedStop.longitude) || 106.7,
      countryCode: "VN",
    };

    return generateDrivingDirections(prevRef, targetRef, 15);
  }, [selectedStop, sortedStops]);

  const activeDirections = directionsViewMode === "focused" ? focusedMilestoneDirections : multiStopDirections;

  // Thao tác Driver xác nhận đến mốc
  const handleConfirmArrival = async (stopId: string) => {
    if (!canConfirmArrival) {
      toast({
        title: "Quyền truy cập hạn chế",
        description: "Chỉ tài xế được phân công mới có quyền xác nhận mốc hành trình.",
        variant: "destructive",
      });
      return;
    }
    setActionLoading(true);
    try {
      const now = new Date().toISOString();
      await updateRouteStopStatus(stopId, { actualArrivalTime: now });
      toast({
        title: "Xác nhận thành công",
        description: `Đã ghi nhận xe đến mốc lúc ${formatDateTime(now)}. Dữ liệu đã đồng bộ tới Khách hàng và Điều phối viên.`,
      });
      await fetchData();
      onMilestoneConfirmed?.();
    } catch (err: unknown) {
      toast({
        title: "Không thể xác nhận mốc",
        description: err instanceof Error ? err.message : "Đã xảy ra lỗi khi cập nhật trạng thái mốc.",
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Thao tác Driver xác nhận rời mốc
  const handleConfirmDeparture = async (stopId: string) => {
    if (!canConfirmArrival) {
      toast({
        title: "Quyền truy cập hạn chế",
        description: "Chỉ tài xế được phân công mới có quyền xác nhận rời mốc.",
        variant: "destructive",
      });
      return;
    }
    setActionLoading(true);
    try {
      const now = new Date().toISOString();
      await updateRouteStopStatus(stopId, { actualDepartureTime: now });
      toast({
        title: "Rời mốc thành công",
        description: `Đã ghi nhận xe rời mốc lúc ${formatDateTime(now)}. Tiếp tục hành trình tới mốc kế tiếp.`,
      });
      await fetchData();
      onMilestoneConfirmed?.();
    } catch (err: unknown) {
      toast({
        title: "Không thể xác nhận rời mốc",
        description: err instanceof Error ? err.message : "Đã xảy ra lỗi khi cập nhật trạng thái rời mốc.",
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleSelectManeuver = (maneuver: ParsedManeuver) => {
    setSelectedManeuverId(maneuver.id);
    setFocusedMapLocation({ latitude: maneuver.lat, longitude: maneuver.lng });
    const el = document.getElementById(`maneuver-step-${maneuver.id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const completedStopsCount = sortedStops.filter((s) => !!s.actualArrivalTime).length;

  return (
    <div className="space-y-4">
      {/* ==================================================================== */}
      {/* CARD 1: TỔNG QUAN CHẾ ĐỘ ĐIỀU HÀNH & BỘ CHỌN MỐC HÀNH TRÌNH TRỰC QUAN */}
      {/* ==================================================================== */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3 border-b border-border bg-muted/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base text-primary">
              <Navigation className="h-5 w-5 text-emerald-500" />
              Lộ trình đường bộ & Điều hướng từng mốc (Google Maps Navigation)
            </CardTitle>
            <div className="flex items-center gap-2">
              <Badge className="bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 text-xs font-medium">
                ✓ Không yêu cầu bật GPS liên tục
              </Badge>
              <Badge variant="outline" className="text-xs">
                {completedStopsCount} / {sortedStops.length} mốc hoàn tất
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void fetchData()}
                disabled={loading}
                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                title="Làm mới dữ liệu hành trình từ máy chủ"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          {/* Thông báo hướng dẫn nghiệp vụ */}
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3.5 text-xs flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-foreground">
                Cơ chế vận hành mốc hành trình độc lập & Minh bạch dữ liệu:
              </p>
              <p className="text-muted-foreground leading-relaxed">
                {canConfirmArrival ? (
                  <>
                    Tài xế không cần bật chia sẻ định vị GPS tự động liên tục trên điện thoại để tiết kiệm pin và đảm bảo kết nối ổn định.
                    Khi xe chuyên dụng di chuyển đến bất kỳ mốc nào (Trạm khởi hành, Trạm kiểm dịch, Sân bay hay Điểm đến),
                    bạn chỉ cần <strong>chọn mốc tương ứng bên dưới</strong> và bấm <strong>xác nhận một chạm</strong>. Hệ thống sẽ tự động cập nhật vị trí cho khách hàng và ban quản lý.
                  </>
                ) : (
                  <>
                    Hệ thống theo dõi tiến độ chuyến vận chuyển theo từng mốc thực địa đã được xác minh.
                    Khi tài xế đến từng trạm kiểm dịch, sân bay hoặc trường đua đích, thời gian thực tế sẽ được ghi nhận và hiển thị tức thời bên dưới.
                    Bạn có thể nhấp vào bất kỳ mốc nào để định vị trực tiếp trên bản đồ lộ trình.
                  </>
                )}
              </p>
            </div>
          </div>

          {/* BỘ CHỌN MỐC HÀNH TRÌNH TRỰC QUAN (MILESTONE SELECTOR GRID) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Milestone className="h-3.5 w-3.5 text-primary" /> Chuỗi mốc hành trình vận chuyển:
              </span>
              <span className="text-[11px] text-muted-foreground">Nhấp vào mốc để xem chi tiết & vị trí trên bản đồ</span>
            </div>
            {sortedStops.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground border border-dashed border-border rounded-lg bg-muted/10">
                Kế hoạch này chưa thiết lập các mốc hành trình hoặc đang chờ điều phối viên thiết lập lộ trình.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {sortedStops.map((stop) => {
                  const isSelected = selectedStop?.stopId === stop.stopId;
                  const isArrived = !!stop.actualArrivalTime;
                  const isDeparted = !!stop.actualDepartureTime;

                  return (
                    <button
                      key={stop.stopId}
                      type="button"
                      onClick={() => {
                        setSelectedStopId(stop.stopId);
                        const loc = candidates.find((l) => l.locationId === stop.locationId);
                        const lat = stop.latitude ?? loc?.latitude;
                        const lng = stop.longitude ?? loc?.longitude;
                        if (lat != null && lng != null) {
                          setFocusedMapLocation({ latitude: Number(lat), longitude: Number(lng) });
                        }
                      }}
                      className={`p-3 rounded-lg border text-left transition-all relative flex flex-col justify-between gap-2 ${
                        isSelected
                          ? "border-primary bg-primary/10 shadow-sm ring-2 ring-primary/40"
                          : isArrived
                          ? "border-emerald-500/40 bg-emerald-500/5 hover:bg-emerald-500/10"
                          : "border-border bg-card hover:bg-muted/30"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              isArrived
                                ? "bg-emerald-600 text-white"
                                : isSelected
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-foreground"
                            }`}
                          >
                            {stop.sequenceNo}
                          </span>
                          <span className="font-semibold text-xs text-foreground truncate" title={stop.stopName}>
                            {stop.stopName}
                          </span>
                        </div>
                        <Badge variant="outline" className="text-[10px] px-1 py-0 shrink-0 font-normal">
                          {stop.stopType}
                        </Badge>
                      </div>

                      <div className="text-[11px] flex items-center justify-between gap-1 pt-1 border-t border-border/50">
                        {isArrived ? (
                          <span className="text-emerald-500 font-medium flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            {isDeparted ? "Đã hoàn thành" : "Đã đến"}
                          </span>
                        ) : (
                          <span className="text-muted-foreground flex items-center gap-1">
                            <Clock className="h-3 w-3" /> Chưa đến
                          </span>
                        )}
                        {isSelected && <span className="text-[10px] uppercase font-bold text-primary">Đang chọn</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* THẺ THAO TÁC MỐC ĐANG CHỌN (SELECTED MILESTONE DETAIL CARD) */}
          {selectedStop && (
            <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground font-bold text-xs">
                    {selectedStop.sequenceNo}
                  </span>
                  <div>
                    <p className="font-bold text-sm text-foreground">{selectedStop.stopName}</p>
                    <p className="text-xs text-muted-foreground">{selectedStop.locationName || selectedStop.stopName}</p>
                  </div>
                </div>
                <Badge variant="outline" className="text-xs">
                  {selectedStop.stopType}
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-muted-foreground">
                <div>
                  <span className="font-medium text-foreground">Kế hoạch đến:</span>{" "}
                  {selectedStop.plannedArrivalTime ? formatDateTime(selectedStop.plannedArrivalTime) : "Chưa đặt"}
                </div>
                <div>
                  <span className="font-medium text-foreground">Trạng thái xác nhận:</span>{" "}
                  {selectedStop.actualArrivalTime ? (
                    <span className="text-emerald-400 font-medium">
                      Đã xác nhận đến lúc {formatDateTime(selectedStop.actualArrivalTime)}
                    </span>
                  ) : (
                    <span className="text-amber-400 font-medium">Chưa xác nhận</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                <div className="flex items-center gap-2">
                  {/* DÀNH CHO DRIVER: NÚT XÁC NHẬN ĐẾN HOẶC RỜI MỐC */}
                  {canConfirmArrival ? (
                    <>
                      {!selectedStop.actualArrivalTime && isTripActive && (
                        <Button
                          type="button"
                          onClick={() => void handleConfirmArrival(selectedStop.stopId)}
                          disabled={actionLoading}
                          className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-sm"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Xác nhận xe đã đến Mốc #{selectedStop.sequenceNo} ({selectedStop.stopName})
                        </Button>
                      )}

                      {selectedStop.actualArrivalTime &&
                        !selectedStop.actualDepartureTime &&
                        selectedStop.stopType !== "DESTINATION" &&
                        isTripActive && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void handleConfirmDeparture(selectedStop.stopId)}
                            disabled={actionLoading}
                            className="gap-2 border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 font-medium"
                          >
                            <ArrowRight className="h-4 w-4" />
                            Xác nhận xe rời Mốc #{selectedStop.sequenceNo}
                          </Button>
                        )}

                      {selectedStop.actualArrivalTime &&
                        (selectedStop.actualDepartureTime || selectedStop.stopType === "DESTINATION") && (
                          <span className="text-xs text-emerald-500 font-medium flex items-center gap-1.5 py-1.5 px-3 bg-emerald-500/10 rounded-md border border-emerald-500/20">
                            <CheckCircle2 className="h-4 w-4" /> Mốc hành trình này đã hoàn tất
                          </span>
                        )}
                    </>
                  ) : (
                    /* DÀNH CHO LOGISTICS_MANAGER VÀ CUSTOMER: CHỈ XEM TRẠNG THÁI VÀ THỜI GIAN */
                    <div className="flex items-center gap-2 text-xs">
                      {selectedStop.actualArrivalTime ? (
                        <span className="text-xs text-emerald-400 font-medium flex items-center gap-1.5 py-1.5 px-3 bg-emerald-500/10 rounded-md border border-emerald-500/20">
                          <CheckCircle2 className="h-4 w-4" /> Tài xế đã xác nhận đến lúc{" "}
                          <strong>{formatDateTime(selectedStop.actualArrivalTime)}</strong>
                        </span>
                      ) : (
                        <span className="text-xs text-amber-400 font-medium flex items-center gap-1.5 py-1.5 px-3 bg-amber-500/10 rounded-md border border-amber-500/20">
                          <Clock className="h-4 w-4" /> Chưa đến mốc này (Đang chờ tài xế xác nhận tại thực địa)
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const loc = candidates.find((l) => l.locationId === selectedStop.locationId);
                    const lat = selectedStop.latitude ?? loc?.latitude;
                    const lng = selectedStop.longitude ?? loc?.longitude;
                    if (lat != null && lng != null) {
                      setFocusedMapLocation({ latitude: Number(lat), longitude: Number(lng) });
                    }
                  }}
                  className="text-xs gap-1.5 text-muted-foreground hover:text-foreground"
                >
                  <Eye className="h-3.5 w-3.5" /> Xem vị trí trên bản đồ
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ==================================================================== */}
      {/* CARD 2: BẢN ĐỒ LỘ TRÌNH OPENSTREETMAP / OSRM ENGINE / GEOAPIFY       */}
      {/* ==================================================================== */}
      <div className="space-y-3">
        {mapOrigin && mapDestination ? (
          <RouteMap
            origin={mapOrigin}
            destination={mapDestination}
            candidates={candidates}
            legs={mapLegs}
            existingStops={mapStops}
            onStopsChange={onStopsChange}
            focusedLocation={focusedMapLocation}
            onSelectStop={(id) => {
              const found = sortedStops.find((s) => s.stopId === id || String(s.sequenceNo) === id);
              if (found) setSelectedStopId(found.stopId);
            }}
            selectedManeuverId={selectedManeuverId}
            onSelectManeuver={handleSelectManeuver}
            onManeuversLoaded={setOsrmManeuvers}
            activeLegIndex={activeLegIndex}
            onSelectLeg={setActiveLegIndex}
            height={440}
          />
        ) : (
          <Card>
            <CardContent className="p-5 text-sm text-muted-foreground flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary shrink-0" />
              <span>
                {sortedStops.length === 0
                  ? "Kế hoạch hiện chưa có điểm dừng. Điều phối viên có thể sử dụng công cụ \"Lập Lộ Trình Tự Động (Đường bộ & Hàng không)\" ở trên để tính toán và thiết lập tự động, hoặc thêm điểm dừng bên dưới."
                  : "Đang nạp dữ liệu lộ trình bản đồ OpenStreetMap..."}
              </span>
            </CardContent>
          </Card>
        )}
      </div>

      {/* ==================================================================== */}
      {/* CARD 3: CHỈ DẪN LÁI XE CHI TIẾT TỪNG ĐOẠN ĐƯỜNG BỘ CHUYÊN DỤNG     */}
      {/* ==================================================================== */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3 border-b border-border bg-muted/20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Compass className="h-4 w-4 text-primary" />
                Chỉ dẫn lái xe đường bộ chi tiết bám theo OSRM (Google Maps Navigation)
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Đồng bộ 2 chiều với bản đồ: Nhấp vào bước bên dưới để định vị trên bản đồ; nhấp vào icon điểm rẽ trên bản đồ để cuộn tới bước tương ứng.
              </p>
            </div>
            <div className="flex items-center gap-1.5 bg-background p-1 rounded-lg border border-border">
              <Button
                type="button"
                size="sm"
                variant={directionsViewMode === "focused" ? "secondary" : "ghost"}
                onClick={() => setDirectionsViewMode("focused")}
                className="h-7 text-xs px-2.5"
              >
                Mốc #{selectedStop?.sequenceNo || 1}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={directionsViewMode === "all" ? "secondary" : "ghost"}
                onClick={() => setDirectionsViewMode("all")}
                className="h-7 text-xs px-2.5"
              >
                Toàn tuyến ({osrmManeuvers.length > 0 ? osrmManeuvers.length : multiStopDirections.length} bước)
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          {/* Thanh tóm tắt chặng đường bộ */}
          {selectedStop && directionsViewMode === "focused" && (
            <div className="rounded-lg border border-border/80 bg-muted/10 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-primary" />
                <span className="font-semibold text-foreground">
                  Chặng đường đi tới: Mốc #{selectedStop.sequenceNo} — {selectedStop.stopName}
                </span>
              </div>
              <div className="flex items-center gap-3 text-muted-foreground">
                <span>
                  📏 Khoảng cách chặng: ~
                  {focusedMilestoneDirections.reduce((acc, s) => acc + s.distanceKm, 0).toFixed(1)} km
                </span>
                <span>
                  ⏱️ Thời gian dự kiến: ~
                  {focusedMilestoneDirections.reduce((acc, s) => acc + s.durationMinutes, 0)} phút
                </span>
                <span className="text-primary font-medium">⚡ Tốc độ tối đa khuyến nghị: 60 km/h</span>
              </div>
            </div>
          )}

          {/* HIỂN THỊ DỮ LIỆU NGÃ RẼ OSRM THỰC TẾ (NẾU ĐÃ LOAD) HOẶC FALLBACK */}
          {osrmManeuvers.length > 0 ? (
            <div className="space-y-2.5">
              {osrmManeuvers.map((m, idx) => {
                const isSelected = selectedManeuverId === m.id;
                return (
                  <div
                    key={m.id || idx}
                    id={`maneuver-step-${m.id}`}
                    onClick={() => {
                      setSelectedManeuverId(m.id);
                      setFocusedMapLocation({ latitude: m.lat, longitude: m.lng });
                    }}
                    className={`rounded-lg border p-3 text-xs transition-all cursor-pointer space-y-2 ${
                      isSelected
                        ? "border-primary bg-primary/10 shadow-sm ring-2 ring-primary/40"
                        : "border-border bg-muted/10 hover:bg-muted/20"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          isSelected
                            ? "bg-primary text-primary-foreground"
                            : m.action === "arrive"
                            ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
                            : m.action === "depart"
                            ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                            : "bg-amber-600/20 text-amber-400 border border-amber-500/30"
                        }`}
                      >
                        {m.action === "turn-left" || m.action === "slight-left" ? (
                          <CornerUpLeft className="h-4 w-4" />
                        ) : m.action === "turn-right" || m.action === "slight-right" ? (
                          <CornerUpRight className="h-4 w-4" />
                        ) : m.action === "arrive" ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <ArrowUp className="h-4 w-4" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-foreground text-sm">Bước {m.sequenceNo}:</span>
                            <p className="font-medium text-foreground text-sm">{m.instruction}</p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {m.roadName && (
                              <Badge
                                variant="outline"
                                className="text-[11px] py-0.5 px-2 font-semibold bg-background border-amber-500/40 text-amber-300"
                              >
                                {m.roadName}
                              </Badge>
                            )}
                            {isSelected && (
                              <Badge className="bg-primary text-primary-foreground text-[10px] py-0 px-1.5">
                                Đang chọn trên bản đồ
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                          <span>📏 {m.distanceKm} km</span>
                          <span>⏱️ ~{m.durationMinutes} phút</span>
                          {m.speedLimitKmh && <span>⚡ Tốc độ tối đa khuyến nghị: ≤ {m.speedLimitKmh} km/h</span>}
                          <span className="text-[10px] uppercase font-bold text-primary">
                            {m.action === "depart"
                              ? "Khởi hành"
                              : m.action === "arrive"
                              ? "Đến trạm đích"
                              : m.action === "turn-left"
                              ? "Rẽ trái"
                              : m.action === "turn-right"
                              ? "Rẽ phải"
                              : m.action === "slight-left"
                              ? "Chếch trái"
                              : m.action === "slight-right"
                              ? "Chếch phải"
                              : m.action === "roundabout"
                              ? "Vòng xuyến"
                              : m.action === "merge"
                              ? "Nhập làn"
                              : "Đi thẳng"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {m.safetyTip && (
                      <div className="ml-11 rounded-md bg-amber-500/10 border border-amber-500/20 px-3 py-1.5 text-[11px] text-amber-300 flex items-start gap-2">
                        <ShieldCheck className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          <strong>Lưu ý an toàn chở ngựa:</strong> {m.safetyTip}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : activeDirections.length === 0 ? (
            <EmptyState
              icon={<Compass className="h-6 w-6" />}
              title="Chưa có dữ liệu chỉ dẫn chi tiết"
              description="Lộ trình đang dùng đường thẳng hoặc chưa có chỉ dẫn chi tiết từng ngã rẽ."
              className="py-6"
            />
          ) : (
            <div className="space-y-3">
              {activeDirections.map((step, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-border p-3.5 text-xs bg-muted/10 hover:bg-muted/20 transition-all space-y-2.5"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        step.maneuver === "arrive"
                          ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
                          : step.maneuver === "highway"
                          ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                          : step.maneuver === "checkpoint"
                          ? "bg-purple-600/20 text-purple-400 border border-purple-500/30"
                          : "bg-amber-600/20 text-amber-400 border border-amber-500/30"
                      }`}
                    >
                      {step.maneuver === "turn-left" ? (
                        <CornerUpLeft className="h-4 w-4" />
                      ) : step.maneuver === "turn-right" ? (
                        <CornerUpRight className="h-4 w-4" />
                      ) : step.maneuver === "arrive" ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <ArrowUp className="h-4 w-4" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground text-sm">Bước {idx + 1}:</span>
                          <span className="font-medium text-foreground text-sm">{step.instruction}</span>
                        </div>
                        {step.roadName && (
                          <Badge variant="outline" className="text-[11px] py-0.5 px-2 font-semibold">
                            {step.roadName}
                          </Badge>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                        <span>📏 {step.distanceKm} km</span>
                        <span>⏱️ ~{step.durationMinutes} phút</span>
                        {step.speedLimitKmh && <span>⚡ Tốc độ tối đa khuyến nghị: ≤ {step.speedLimitKmh} km/h</span>}
                      </div>
                    </div>
                  </div>

                  {step.safetyTip && (
                    <div className="ml-11 rounded-md bg-amber-500/10 border border-amber-500/20 px-3 py-1.5 text-[11px] text-amber-300 flex items-start gap-2">
                      <ShieldCheck className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Lưu ý an toàn chở ngựa:</strong> {step.safetyTip}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
