import { useEffect, useState, useMemo } from "react";
import type { FormEvent } from "react";
import { useAppStore } from "@/store/app-store";
import {
  completeDriverPlan,
  createDriverDelivery,
  createDriverHealthLog,
  createDriverIncident,
  createDriverTrackingLog,
  getDriverPlan,
  getDriverPlanDelivery,
  getDriverPlanHealthLogs,
  getDriverPlanIncidents,
  getDriverPlanStops,
  getDriverPlanTracking,
  updateRouteStopStatus,
  type DriverDelivery,
  type DriverHealthLog,
  type DriverIncident,
  type DriverRouteStop,
  type DriverTrackingLog,
  type DriverTransportPlan,
} from "@/lib/driver-api";
import { apiGet, uploadFile } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/app/page-header";
import { HorseImage } from "@/components/app/horse-image";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/app/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Clock,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  Heart,
  MapPin,
  Milestone,
  Thermometer,
  Truck,
  Navigation,
  Play,
  Pause,
  Square,
  Gauge,
  Crosshair,
  RefreshCw,
  Radio,
  ShieldCheck,
  Eye,
  Search,
  Filter,
} from "lucide-react";
import { formatDateTime, formatRouteDetails, incidentStatusLabel, planCode, transportPlanStatusLabel } from "@/lib/constants";
import { RouteMap, type MapLocation, type MapLeg, type MapPlanStop } from "@/components/views/shared/route-map";
import { SharedJourneyMapView } from "@/components/views/shared/shared-journey-map-view";
import { getPlanLegs, type RouteLegResponse } from "@/lib/multimodal-api";
import { useRealtimeTracking, type TrackingStatusRealtimeEvent } from "@/lib/use-realtime-tracking";
import { canViewMap } from "@/lib/permissions";
import { generateDrivingDirections, generateMultiStopRoadDirections, type DrivingStep } from "@/lib/auto-journey-planner";
import { type ParsedManeuver } from "@/lib/route-maneuvers";

interface DriverPlanDetails {
  plan: DriverTransportPlan;
  stops: DriverRouteStop[];
  healthLogs: DriverHealthLog[];
  incidents: DriverIncident[];
  tracking: DriverTrackingLog[];
  delivery: DriverDelivery | null;
}

interface LoadState {
  planId: string;
  details?: DriverPlanDetails;
  error?: string;
}

function normalizedPlanStatus(status: string): string {
  return status.trim().toLowerCase().replaceAll("_", " ");
}

interface LocationOption {
  locationId: string;
  name: string;
  countryCode?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export function DriverPlanDetail() {
  const { params, navigate, user } = useAppStore();
  const { toast } = useToast();
  const planId = params.id;
  const userRole = user?.roleId || "";
  const staffType = user?.staffType;
  const isDriver = userRole === "DRIVER" || (userRole === "DRIVER_ESCORT" && staffType === "DRIVER");
  const isEscort = userRole === "ESCORT" || (userRole === "DRIVER_ESCORT" && staffType === "ESCORT");
  const defaultTab = isEscort ? "health" : "tracking";
  const [loadState, setLoadState] = useState<LoadState | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [actionLoading, setActionLoading] = useState(false);
  const [uploadingDeliveryField, setUploadingDeliveryField] = useState<"signature" | "pod" | null>(null);
  const [healthForm, setHealthForm] = useState({
    horseId: "",
    stressLevel: "",
    heartRate: "",
    temperature: "",
    appetiteStatus: "",
    notes: "",
  });
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [trackingForm, setTrackingForm] = useState({ locationId: "", milestone: "" });
  const [incidentForm, setIncidentForm] = useState({
    category: "",
    description: "",
    sos: false,
    locationId: "",
    additionalCost: "",
  });
  const [deliveryForm, setDeliveryForm] = useState({
    recipientName: "",
    signatureImageUrl: "",
    podDocumentUrl: "",
  });
  const [planLegs, setPlanLegs] = useState<RouteLegResponse[]>([]);
  const [selectedLegId, setSelectedLegId] = useState<string>("");
  const [selectedManeuverId, setSelectedManeuverId] = useState<string | null>(null);
  const [activeLegIndex, setActiveLegIndex] = useState<number | null>(null);
  const [osrmManeuvers, setOsrmManeuvers] = useState<ParsedManeuver[]>([]);

  const handleSelectManeuver = (m: ParsedManeuver) => {
    setSelectedManeuverId(m.id);
    const element = document.getElementById(`maneuver-step-${m.id}`);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  useEffect(() => {
    apiGet<LocationOption[]>("/locations").then(setLocations).catch(() => setLocations([]));
  }, []);

  useEffect(() => {
    if (planId) {
      getPlanLegs(planId).then(setPlanLegs).catch(() => setPlanLegs([]));
    }
  }, [planId, attempt]);

  const roadLegs = useMemo(() => planLegs.filter((l) => l.transportMode === "ROAD"), [planLegs]);

  // Kiểm tra quyền cập nhật dữ liệu của chuyến đi
  const currentPlanStatus = loadState?.details?.plan?.status
    ? normalizedPlanStatus(loadState.details.plan.status)
    : "";
  const isTripActive = ["san sang", "ready", "dang thuc hien", "in progress"].includes(currentPlanStatus);

  // Cơ chế theo dõi: Tài xế xác nhận theo từng mốc hành trình (Milestone Check-in)
  // Không chia sẻ định vị GPS tự động liên tục theo yêu cầu nghiệp vụ
  const isMapVisible = canViewMap(userRole, staffType);

  // Real-time WebSocket connection cho Driver (Phase 5)
  const { connectionStatus: rtConnectionStatus, isConnected: isRtConnected } =
    useRealtimeTracking({
      planId,
      enabled: !!planId,
      onStatusUpdate: (event: TrackingStatusRealtimeEvent) => {
        if (event.eventType === "PLAN_STATUS_CHANGED" && event.status) {
          setLoadState((prev) => {
            if (!prev?.details?.plan) return prev;
            return {
              ...prev,
              details: {
                ...prev.details,
                plan: {
                  ...prev.details.plan,
                  status: event.status,
                },
              },
            };
          });
          toast({
            title: "Trạng thái chuyến đi đã cập nhật",
            description: `Chuyển sang: ${transportPlanStatusLabel(event.status)}`,
          });
        }
      },
    });

  useEffect(() => {
    let active = true;
    void Promise.all([
      getDriverPlan(planId),
      getDriverPlanStops(planId),
      getDriverPlanHealthLogs(planId),
      getDriverPlanIncidents(planId),
      getDriverPlanTracking(planId),
      getDriverPlanDelivery(planId),
    ])
      .then(([plan, stops, healthLogs, incidents, tracking, delivery]) => {
        if (active) setLoadState({ planId, details: { plan, stops, healthLogs, incidents, tracking, delivery } });
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadState({
            planId,
            error: cause instanceof Error ? cause.message : "Không thể tải dữ liệu kế hoạch.",
          });
        }
      });
    return () => { active = false; };
  }, [planId, attempt]);

  const currentState = loadState?.planId === planId ? loadState : null;
  const currentDetails = currentState?.details;
  const currentPlan = currentDetails?.plan;
  const currentTracking = currentDetails?.tracking;

  // Trạng thái mốc hành trình đang được chọn để xem và thao tác (Milestone Selection)
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [focusedMapLocation, setFocusedMapLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [directionsViewMode, setDirectionsViewMode] = useState<"focused" | "all">("focused");

  // Danh sách các mốc đã sắp xếp theo thứ tự sequenceNo
  const sortedStops = useMemo(() => {
    return [...(currentDetails?.stops || [])].sort((a, b) => a.sequenceNo - b.sequenceNo);
  }, [currentDetails?.stops]);

  // Tự động chọn mốc tiếp theo chưa hoàn thành hoặc mốc đầu tiên
  useEffect(() => {
    if (sortedStops.length > 0 && !selectedStopId) {
      const nextPending = sortedStops.find((s) => !s.actualArrivalTime);
      setSelectedStopId(nextPending ? nextPending.stopId : sortedStops[0].stopId);
    }
  }, [sortedStops, selectedStopId]);

  // Mốc hành trình đang được chọn
  const selectedStop = useMemo(() => {
    if (!selectedStopId) return sortedStops[0] || null;
    return (
      sortedStops.find((s) => s.stopId === selectedStopId || String(s.sequenceNo) === selectedStopId) ||
      sortedStops[0] ||
      null
    );
  }, [sortedStops, selectedStopId]);

  // Khi mốc được chọn thay đổi, tự động căn chỉnh góc nhìn bản đồ tới mốc đó
  useEffect(() => {
    if (selectedStop) {
      const loc = locations.find((l) => l.locationId === selectedStop.locationId);
      const lat = selectedStop.latitude ?? loc?.latitude;
      const lng = selectedStop.longitude ?? loc?.longitude;
      if (lat != null && lng != null) {
        setFocusedMapLocation({ latitude: Number(lat), longitude: Number(lng) });
      }
    }
  }, [selectedStop, locations]);

  // Danh sách các bước chỉ dẫn lái xe chi tiết như Google Maps
  const drivingSteps = useMemo<DrivingStep[]>(() => {
    if (currentPlan?.routeDetails) {
      try {
        const parsed = JSON.parse(currentPlan.routeDetails);
        if (Array.isArray(parsed.drivingSteps) && parsed.drivingSteps.length > 0) {
          return parsed.drivingSteps;
        }
      } catch {}
    }
    const currentStops = currentDetails?.stops || [];
    if (currentStops.length >= 2) {
      const orig = currentStops[0];
      const dest = currentStops[currentStops.length - 1];
      return generateDrivingDirections(
        { locationId: orig.locationId || "", name: orig.stopName || orig.locationName || "Điểm đi", type: "ORIGIN", latitude: 0, longitude: 0, countryCode: "VN" },
        { locationId: dest.locationId || "", name: dest.stopName || dest.locationName || "Điểm đến", type: "DESTINATION", latitude: 0, longitude: 0, countryCode: "VN" },
        48
      );
    }
    return [];
  }, [currentPlan?.routeDetails, currentDetails?.stops]);

  // Toàn bộ các bước chỉ dẫn đường bộ cực kỳ chi tiết cho tất cả các chặng giữa các mốc
  const multiStopDirections = useMemo<DrivingStep[]>(() => {
    if (sortedStops.length >= 2) {
      return generateMultiStopRoadDirections(sortedStops);
    }
    return drivingSteps;
  }, [sortedStops, drivingSteps]);

  // Các bước chỉ dẫn tập trung riêng cho chặng đi tới Mốc đang chọn
  const focusedMilestoneDirections = useMemo<DrivingStep[]>(() => {
    if (!selectedStop) return multiStopDirections;
    const filtered = multiStopDirections.filter(
      (step) => step.targetSequenceNo === selectedStop.sequenceNo
    );
    if (filtered.length > 0) return filtered;
    return multiStopDirections;
  }, [multiStopDirections, selectedStop]);

  // Danh sách chỉ dẫn đang hiển thị theo chế độ lọc
  const activeDirections = directionsViewMode === "all" ? multiStopDirections : focusedMilestoneDirections;

  // Hàm xác định tọa độ chính xác cho từng mốc hành trình
  const resolveStopCoords = (
    name: string,
    loc?: LocationOption | null,
    s?: { latitude?: number | null; longitude?: number | null } | null,
    idx = 0,
    total = 1
  ): { latitude: number; longitude: number } => {
    if (loc?.latitude != null && loc?.longitude != null) {
      return { latitude: Number(loc.latitude), longitude: Number(loc.longitude) };
    }
    if (s?.latitude != null && s?.longitude != null) {
      return { latitude: Number(s.latitude), longitude: Number(s.longitude) };
    }
    const n = (name || "").toLowerCase();
    if (n.includes("đà nẵng") || n.includes("da nang") || n.includes("dad")) return { latitude: 16.0538, longitude: 108.2022 };
    if (n.includes("nội bài") || n.includes("noi bai") || n.includes("han")) return { latitude: 21.2212, longitude: 105.8072 };
    if (n.includes("tân sơn nhất") || n.includes("tan son nhat") || n.includes("sgn") || n.includes("hồ chí minh") || n.includes("sài gòn")) return { latitude: 10.8188, longitude: 106.6520 };
    if (n.includes("hữu nghị") || n.includes("lạng sơn")) return { latitude: 21.9825, longitude: 106.7118 };
    if (n.includes("huế") || n.includes("phú bài")) return { latitude: 16.4005, longitude: 107.7029 };
    if (n.includes("quảng ngãi")) return { latitude: 15.1205, longitude: 108.7923 };
    if (n.includes("quy nhơn") || n.includes("phù cát")) return { latitude: 13.9555, longitude: 109.0422 };
    if (n.includes("nha trang") || n.includes("cam ranh")) return { latitude: 11.9982, longitude: 109.2194 };
    if (n.includes("phan thiết")) return { latitude: 10.9272, longitude: 108.1021 };
    if (n.includes("đồng nai") || n.includes("biên hòa")) return { latitude: 10.9574, longitude: 106.8427 };
    if (n.includes("changi") || n.includes("singapore")) return { latitude: 1.3644, longitude: 103.9915 };
    if (n.includes("suvarnabhumi") || n.includes("bangkok")) return { latitude: 13.6900, longitude: 100.7501 };
    if (n.includes("hong kong") || n.includes("hkg")) return { latitude: 22.3080, longitude: 113.9185 };
    // Nội suy tuyến tính an toàn giữa Đà Nẵng và TP.HCM
    const fraction = total > 1 ? idx / (total - 1) : 0;
    return {
      latitude: 16.0538 - (16.0538 - 10.8188) * fraction,
      longitude: 108.2022 - (108.2022 - 106.6520) * fraction,
    };
  };

  // Dữ liệu cho bản đồ chuẩn RouteMap (Leaflet + OpenStreetMap + OSRM Engine + Geoapify)
  const mapOrigin = useMemo<MapLocation | null>(() => {
    const currentStops = currentDetails?.stops || [];
    if (currentStops.length > 0) {
      const sorted = [...currentStops].sort((a, b) => a.sequenceNo - b.sequenceNo);
      const firstStop = sorted[0];
      const loc = locations.find((l) => l.locationId === firstStop.locationId);
      const coords = resolveStopCoords(firstStop.stopName || loc?.name || "", loc, firstStop, 0, sorted.length);
      return {
        locationId: firstStop.locationId || "origin",
        name: firstStop.stopName || loc?.name || "Điểm xuất phát",
        latitude: coords.latitude,
        longitude: coords.longitude,
        countryCode: loc?.countryCode || "VN",
      };
    }
    return null;
  }, [currentDetails?.stops, locations]);

  const mapDestination = useMemo<MapLocation | null>(() => {
    const currentStops = currentDetails?.stops || [];
    if (currentStops.length > 1) {
      const sorted = [...currentStops].sort((a, b) => a.sequenceNo - b.sequenceNo);
      const lastStop = sorted[sorted.length - 1];
      const loc = locations.find((l) => l.locationId === lastStop.locationId);
      const coords = resolveStopCoords(lastStop.stopName || loc?.name || "", loc, lastStop, sorted.length - 1, sorted.length);
      return {
        locationId: lastStop.locationId || "destination",
        name: lastStop.stopName || loc?.name || "Điểm đến",
        latitude: coords.latitude,
        longitude: coords.longitude,
        countryCode: loc?.countryCode || "VN",
      };
    }
    return null;
  }, [currentDetails?.stops, locations]);

  const mapStops = useMemo<MapPlanStop[]>(() => {
    const currentStops = currentDetails?.stops || [];
    const sorted = [...currentStops].sort((a, b) => a.sequenceNo - b.sequenceNo);
    return sorted.map((s, idx) => {
      const loc = locations.find((l) => l.locationId === s.locationId);
      const coords = resolveStopCoords(s.stopName || loc?.name || "", loc, s, idx, sorted.length);
      return {
        stopId: s.stopId,
        sequenceNo: s.sequenceNo,
        stopName: s.stopName,
        locationName: loc?.name || s.stopName,
        stopType: s.stopType,
        plannedArrivalTime: s.plannedArrivalTime,
        plannedDepartureTime: s.plannedDepartureTime,
        latitude: coords.latitude,
        longitude: coords.longitude,
        locationId: s.locationId,
      };
    });
  }, [currentDetails?.stops, locations]);

  const mapLegs = useMemo<MapLeg[]>(() => {
    return planLegs.map((l) => ({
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
  }, [planLegs]);

  const mapCandidates = useMemo<MapLocation[]>(() => {
    return locations.map((loc) => ({
      locationId: loc.locationId,
      name: loc.name,
      countryCode: loc.countryCode,
      latitude: loc.latitude,
      longitude: loc.longitude,
    }));
  }, [locations]);

  if (!currentState) return <LoadingState variant="detail" />;
  if (currentState.error) {
    return <ErrorState message={currentState.error} onRetry={() => setAttempt((value) => value + 1)} />;
  }
  if (!currentState.details) return <LoadingState variant="detail" />;

  const { plan, stops, healthLogs, incidents, tracking, delivery } = currentState.details;
  const locationByCoords = (lat: number | null, lng: number | null) =>
    lat === null || lng === null ? undefined : locations.find((l) => l.latitude === lat && l.longitude === lng);
  const planStatus = normalizedPlanStatus(plan.status);
  const canRecordTripData = ["san sang", "ready", "dang thuc hien", "in progress"].includes(planStatus);
  const canRecordDelivery = ["dang thuc hien", "in progress"].includes(planStatus);
  const canCompleteTrip = canRecordDelivery && delivery !== null;
  const canRecordHealth = ["san sang", "ready", "dang thuc hien", "in progress", "hoan thanh", "completed"].includes(planStatus);

  const handleConfirmArrival = async (stopId: string) => {
    setActionLoading(true);
    try {
      const targetStop = stops.find((s) => s.stopId === stopId);
      if (!targetStop) throw new Error("Không tìm thấy thông tin mốc hành trình");

      // Đáp ứng yêu cầu "Chỉ cần đến mốc nào thì chọn mốc đó":
      // Tự động kiểm tra và liên thông xác nhận các mốc trước đó nếu chưa ghi nhận
      const sorted = [...stops].sort((a, b) => a.sequenceNo - b.sequenceNo);
      const priorPending = sorted.filter(
        (s) => s.sequenceNo < targetStop.sequenceNo && !s.actualArrivalTime
      );
      for (const prior of priorPending) {
        try {
          await updateRouteStopStatus(prior.stopId, { actualArrivalTime: new Date().toISOString() });
        } catch (e) {
          console.warn("Prior stop auto-confirmation skipped:", e);
        }
      }

      await updateRouteStopStatus(stopId, { actualArrivalTime: new Date().toISOString() });
      if (targetStop) {
        const loc = locations.find((l) => l.locationId === targetStop.locationId);
        const lat = loc?.latitude ?? targetStop.latitude ?? null;
        const lng = loc?.longitude ?? targetStop.longitude ?? null;
        if (lat != null && lng != null) {
          try {
            await createDriverTrackingLog({
              planId,
              legId: selectedLegId || null,
              milestone: `Đã đến mốc #${targetStop.sequenceNo}: ${targetStop.stopName || loc?.name || "Điểm dừng"}`,
              latitude: Number(lat),
              longitude: Number(lng),
              source: "MANUAL",
            });
          } catch (e) {
            console.warn("Could not auto-create tracking log on arrival:", e);
          }
        }
      }
      toast({
        title: "Đã xác nhận đến mốc thành công",
        description: `Mốc #${targetStop.sequenceNo}: ${targetStop.stopName}. Dữ liệu đã đồng bộ tức thời cho khách hàng!`,
      });
      // Tự động chọn mốc tiếp theo nếu có
      const nextPending = sorted.find(
        (s) => s.sequenceNo > targetStop.sequenceNo && !s.actualArrivalTime
      );
      if (nextPending) {
        setSelectedStopId(nextPending.stopId);
      }
      setAttempt((value) => value + 1);
    } catch (error) {
      toast({
        title: "Không thể xác nhận đến mốc",
        description: error instanceof Error ? error.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmDeparture = async (stopId: string) => {
    setActionLoading(true);
    try {
      await updateRouteStopStatus(stopId, { actualDepartureTime: new Date().toISOString() });
      toast({ title: "Đã xác nhận rời điểm dừng thành công" });
      setAttempt((value) => value + 1);
    } catch (error) {
      toast({
        title: "Không thể xác nhận rời mốc",
        description: error instanceof Error ? error.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateHealthLog = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const stressLevel = healthForm.stressLevel === "" ? null : Number(healthForm.stressLevel);
    const heartRate = healthForm.heartRate === "" ? null : Number(healthForm.heartRate);
    const temperature = healthForm.temperature === "" ? null : Number(healthForm.temperature);
    if (stressLevel === null && heartRate === null && temperature === null
      && !healthForm.appetiteStatus.trim() && !healthForm.notes.trim()) {
      toast({ title: "Nhập ít nhất một chỉ số hoặc ghi chú", variant: "destructive" });
      return;
    }
    setActionLoading(true);
    try {
      await createDriverHealthLog({
        planId,
        horseId: healthForm.horseId,
        stressLevel,
        heartRate,
        temperature,
        appetiteStatus: healthForm.appetiteStatus.trim() || null,
        notes: healthForm.notes.trim() || null,
      });
      toast({ title: "Đã ghi nhật ký sức khỏe" });
      setHealthForm((form) => ({ ...form, notes: "" }));
      setAttempt((value) => value + 1);
    } catch (error) {
      toast({
        title: "Không thể ghi nhật ký sức khỏe",
        description: error instanceof Error ? error.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateTrackingLog = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const location = locations.find((l) => l.locationId === trackingForm.locationId);
    if (!location) {
      toast({ title: "Vui lòng chọn địa điểm", variant: "destructive" });
      return;
    }
    if (location.latitude == null || location.longitude == null) {
      toast({ title: "Địa điểm này chưa có tọa độ trong hệ thống", description: "Vui lòng chọn địa điểm khác hoặc liên hệ điều phối viên.", variant: "destructive" });
      return;
    }
    setActionLoading(true);
    try {
      await createDriverTrackingLog({
        planId,
        legId: selectedLegId || null,
        milestone: trackingForm.milestone.trim() || location.name,
        latitude: location.latitude,
        longitude: location.longitude,
        source: "MANUAL",
      });
      toast({ title: "Đã cập nhật mốc hành trình thủ công" });
      setTrackingForm({ locationId: "", milestone: "" });
      setAttempt((value) => value + 1);
    } catch (error) {
      toast({
        title: "Không thể cập nhật hành trình",
        description: error instanceof Error ? error.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateIncident = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const location = locations.find((l) => l.locationId === incidentForm.locationId);
    if (!location) {
      toast({ title: "Vui lòng chọn địa điểm gặp sự cố", variant: "destructive" });
      return;
    }
    const latitude = location.latitude ?? null;
    const longitude = location.longitude ?? null;
    setActionLoading(true);
    try {
      await createDriverIncident({
        planId,
        category: incidentForm.category.trim(),
        description: `[Địa điểm: ${location.name}] ${incidentForm.description.trim()}`,
        sos: incidentForm.sos,
        latitude,
        longitude,
        additionalCost: incidentForm.additionalCost.trim() ? Number(incidentForm.additionalCost) : null,
      });
      toast({
        title: incidentForm.sos ? "Đã gửi báo cáo SOS" : "Đã báo sự cố",
        variant: incidentForm.sos ? "destructive" : "default",
      });
      setIncidentForm({ category: "", description: "", sos: false, locationId: "", additionalCost: "" });
      setAttempt((value) => value + 1);
    } catch (error) {
      toast({
        title: "Không thể báo sự cố",
        description: error instanceof Error ? error.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleUploadDeliveryFile = async (file: File, field: "signatureImageUrl" | "podDocumentUrl") => {
    if (file.size > 10 * 1024 * 1024) {
      toast({
        title: "File vượt quá giới hạn",
        description: "Kích thước tối đa là 10 MB.",
        variant: "destructive",
      });
      return;
    }
    setUploadingDeliveryField(field === "signatureImageUrl" ? "signature" : "pod");
    try {
      const url = await uploadFile(file);
      setDeliveryForm((form) => ({ ...form, [field]: url }));
      toast({ title: field === "signatureImageUrl" ? "Đã tải ảnh chữ ký" : "Đã tải chứng từ POD" });
    } catch (error) {
      toast({
        title: "Không thể tải file",
        description: error instanceof Error ? error.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    } finally {
      setUploadingDeliveryField(null);
    }
  };

  const handleCreateDelivery = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!deliveryForm.signatureImageUrl) {
      toast({ title: "Vui lòng tải ảnh chữ ký lên trước khi xác nhận", variant: "destructive" });
      return;
    }
    setActionLoading(true);
    try {
      await createDriverDelivery({
        planId,
        recipientName: deliveryForm.recipientName.trim(),
        signatureImageUrl: deliveryForm.signatureImageUrl.trim(),
        podDocumentUrl: deliveryForm.podDocumentUrl.trim() || null,
      });
      toast({ title: "Đã ghi nhận bàn giao" });
      setDeliveryForm({ recipientName: "", signatureImageUrl: "", podDocumentUrl: "" });
      setAttempt((value) => value + 1);
    } catch (error) {
      toast({
        title: "Không thể ghi nhận bàn giao",
        description: error instanceof Error ? error.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleCompleteTrip = async () => {
    setActionLoading(true);
    try {
      await completeDriverPlan(planId);
      toast({ title: "Chuyến vận chuyển đã hoàn tất" });
      setAttempt((value) => value + 1);
    } catch (error) {
      toast({
        title: "Không thể hoàn tất chuyến",
        description: error instanceof Error ? error.message : "Vui lòng xử lý các điều kiện còn thiếu rồi thử lại.",
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Kế hoạch ${planCode(plan.planId)}`}
        description="Thông tin chỉ đọc của kế hoạch được phân công cho bạn."
        icon={<Truck className="h-5 w-5" />}
        actions={<Button variant="outline" onClick={() => navigate("trips")}><ArrowLeft className="mr-2 h-4 w-4" />Danh sách chuyến</Button>}
      />

      <Card>
        <CardContent className="grid gap-4 p-5 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Trạng thái</p>
            <div className="mt-1">
              <StatusBadge
                status={transportPlanStatusLabel(plan.status)}
                toneOverride={transportPlanStatusLabel(plan.status) === "Sẵn sàng" ? "warning" : undefined}
              />
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Tuyến đường</p>
            <p className="mt-1 text-sm font-semibold text-primary">{formatRouteDetails(plan.routeDetails)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Khởi hành</p>
            <p className="mt-1 text-sm font-medium">{formatDateTime(plan.departureTime)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Dự kiến đến</p>
            <p className="mt-1 text-sm font-medium">{formatDateTime(plan.arrivalTime)}</p>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue={defaultTab} className="space-y-4">
        <TabsList className={`flex overflow-x-auto no-scrollbar sm:grid h-auto w-full p-1 gap-1 ${isDriver ? "sm:grid-cols-3" : isEscort ? "sm:grid-cols-2" : "sm:grid-cols-4"}`}>
          {isMapVisible && (
            <TabsTrigger value="tracking" className="gap-1.5 px-3 py-2 text-xs sm:text-sm whitespace-nowrap">
              <Navigation className="h-4 w-4 shrink-0 text-emerald-500" /> Bản đồ & Chỉ dẫn lái xe
            </TabsTrigger>
          )}
          <TabsTrigger value="incidents" className="gap-1.5 px-3 py-2 text-xs sm:text-sm whitespace-nowrap">
            <AlertTriangle className="h-4 w-4 shrink-0" /> Sự cố
          </TabsTrigger>
          {!isEscort && (
            <TabsTrigger value="delivery" className="gap-1.5 px-3 py-2 text-xs sm:text-sm whitespace-nowrap">
              <Truck className="h-4 w-4 shrink-0" /> Bàn giao
            </TabsTrigger>
          )}
          {!isDriver && (
            <TabsTrigger value="health" className="gap-1.5 px-3 py-2 text-xs sm:text-sm whitespace-nowrap">
              <Heart className="h-4 w-4 shrink-0" /> {isEscort ? "Chăm sóc & Sức khỏe" : "Sức khỏe"}
            </TabsTrigger>
          )}
        </TabsList>

        {!isDriver && (
          <TabsContent value="health">
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Heart className="h-4 w-4" />{isEscort ? "Chăm sóc & Quan sát sức khỏe ngựa" : "Nhật ký sức khỏe"}</CardTitle></CardHeader>
              <CardContent>
                {healthLogs.length === 0 ? (
                  <EmptyState icon={<Heart className="h-6 w-6" />} title="Chưa có nhật ký quan sát sức khỏe" className="py-8" />
                ) : (
                  <div className="space-y-3">
                    {healthLogs.map((log) => (
                      <div key={log.logId} className="rounded-lg border border-border p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-medium">{log.horseName || `Hồ sơ ngựa #${log.horseId.slice(-8)}`}</p>
                          <span className="text-xs text-muted-foreground">{formatDateTime(log.loggedAt)}</span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                          {log.stressLevel !== null && <span className="flex items-center gap-1.5"><Activity className="h-4 w-4 text-muted-foreground" />Căng thẳng {log.stressLevel}/10</span>}
                          {log.heartRate !== null && <span>Nhịp tim {log.heartRate} lần/phút</span>}
                          {log.temperature !== null && <span className="flex items-center gap-1.5"><Thermometer className="h-4 w-4 text-muted-foreground" />{log.temperature} °C</span>}
                          {log.appetiteStatus && <span>Ăn uống: {log.appetiteStatus}</span>}
                        </div>
                        {log.notes && <p className="mt-3 border-t border-border pt-3 text-sm text-muted-foreground">{log.notes}</p>}
                        {log.loggedByName && <p className="mt-2 text-xs text-muted-foreground">Ghi nhận bởi {log.loggedByName}</p>}
                      </div>
                    ))}
                  </div>
                )}
                {canRecordHealth ? (
                  <form onSubmit={handleCreateHealthLog} className="mt-6 space-y-4 border-t border-border pt-5">
                    <h3 className="font-medium">Ghi nhận thể trạng & quan sát mới</h3>
                    {plan.horses.length > 0 && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {plan.horses.map((horse) => (
                          <button
                            key={horse.horseId}
                            type="button"
                            onClick={() => setHealthForm((form) => ({ ...form, horseId: horse.horseId }))}
                            className={`flex items-center gap-3 rounded-md border p-2 text-left transition-all ${healthForm.horseId === horse.horseId ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-border/80"}`}
                          >
                            <HorseImage src={horse.imageUrl} name={horse.name} className="h-12 w-12 shrink-0 rounded-md" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{horse.name}</p>
                              <p className="truncate text-xs text-muted-foreground">{horse.microchipId || "Không mã chip"}</p>
                            </div>
                            {healthForm.horseId === horse.horseId && (
                              <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="health-horse">Chọn cá thể ngựa *</Label>
                        <select
                          id="health-horse"
                          required
                          value={healthForm.horseId}
                          onChange={(event) => setHealthForm((form) => ({ ...form, horseId: event.target.value }))}
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        >
                          <option value="">Chọn ngựa cần ghi nhận</option>
                          {plan.horses.map((h) => (
                            <option key={h.horseId} value={h.horseId}>{h.name} ({h.microchipId || "Không mã"})</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="health-stress">Mức căng thẳng (1–10)</Label>
                        <Input id="health-stress" type="number" min="1" max="10" value={healthForm.stressLevel}
                          onChange={(event) => setHealthForm((form) => ({ ...form, stressLevel: event.target.value }))} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="health-heart-rate">Nhịp tim (lần/phút)</Label>
                        <Input id="health-heart-rate" type="number" min="10" max="250" value={healthForm.heartRate}
                          onChange={(event) => setHealthForm((form) => ({ ...form, heartRate: event.target.value }))} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="health-temperature">Nhiệt độ (°C)</Label>
                        <Input id="health-temperature" type="number" min="30" max="45" step="0.1" value={healthForm.temperature}
                          onChange={(event) => setHealthForm((form) => ({ ...form, temperature: event.target.value }))} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="health-appetite">Tình trạng ăn uống</Label>
                        <Input id="health-appetite" maxLength={50} value={healthForm.appetiteStatus} placeholder="Ví dụ: Tốt, Bình thường, Bỏ ăn..."
                          onChange={(event) => setHealthForm((form) => ({ ...form, appetiteStatus: event.target.value }))} />
                      </div>
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="health-notes">Ghi chú & quan sát thực tế</Label>
                        <Textarea id="health-notes" value={healthForm.notes} placeholder="Ghi nhận biểu hiện hành vi, thể trạng cơ thể..."
                          onChange={(event) => setHealthForm((form) => ({ ...form, notes: event.target.value }))} />
                      </div>
                    </div>
                    <Button type="submit" disabled={actionLoading || !healthForm.horseId}>
                      {actionLoading ? "Đang gửi..." : "Lưu nhật ký chăm sóc"}
                    </Button>
                  </form>
                ) : (
                  <p className="mt-5 border-t border-border pt-4 text-sm text-muted-foreground">
                    Chỉ có thể ghi nhật ký khi kế hoạch sẵn sàng, đang thực hiện hoặc đã hoàn thành.
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        <TabsContent value="incidents">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="h-4 w-4" />Sự cố</CardTitle></CardHeader>
            <CardContent>
              {incidents.length === 0 ? (
                <EmptyState icon={<AlertTriangle className="h-6 w-6" />} title="Chưa có sự cố được ghi nhận" className="py-8" />
              ) : (
                <div className="space-y-3">
                  {incidents.map((incident) => (
                    <div key={incident.incidentId} className="rounded-lg border border-border p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{incident.category}</p>
                        <StatusBadge status={incidentStatusLabel(incident.status)} />
                        {incident.sos && <Badge variant="destructive">SOS</Badge>}
                      </div>
                      <p className="mt-2 text-sm">{incident.description}</p>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>Ghi nhận: {formatDateTime(incident.reportedAt)}</span>
                        {incident.latitude !== null && incident.longitude !== null && <span>{incident.latitude}, {incident.longitude}</span>}
                        {incident.additionalCost !== null && <span>Chi phí: {incident.additionalCost}</span>}
                        {incident.additionalCost !== null && <span>{incident.costApproved ? "Đã duyệt chi phí" : "Chưa duyệt chi phí"}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {canRecordTripData ? (
                <form onSubmit={handleCreateIncident} className="mt-6 space-y-4 border-t border-border pt-5">
                  <h3 className="font-medium">Báo cáo sự cố</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="incident-category">Loại sự cố</Label>
                      <Input id="incident-category" required maxLength={50} value={incidentForm.category}
                        onChange={(event) => setIncidentForm((form) => ({ ...form, category: event.target.value }))} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="incident-additional-cost">Chi phí phát sinh (nếu có)</Label>
                      <Input id="incident-additional-cost" type="number" min="0" step="0.01" value={incidentForm.additionalCost}
                        onChange={(event) => setIncidentForm((form) => ({ ...form, additionalCost: event.target.value }))} />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="incident-description">Mô tả</Label>
                      <Textarea id="incident-description" required value={incidentForm.description}
                        onChange={(event) => setIncidentForm((form) => ({ ...form, description: event.target.value }))} />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="incident-location">Địa điểm gặp sự cố</Label>
                      <select id="incident-location" required value={incidentForm.locationId}
                        onChange={(event) => setIncidentForm((form) => ({ ...form, locationId: event.target.value }))}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                        <option value="">-- Chọn địa điểm --</option>
                        {locations.map((l) => <option key={l.locationId} value={l.locationId}>{l.name}{l.countryCode ? ` (${l.countryCode})` : ""}</option>)}
                      </select>
                    </div>
                    <label className="flex items-center gap-2 text-sm sm:col-span-2">
                      <input type="checkbox" checked={incidentForm.sos}
                        onChange={(event) => setIncidentForm((form) => ({ ...form, sos: event.target.checked }))} />
                      Đây là tình huống khẩn cấp (SOS)
                    </label>
                  </div>
                  <Button type="submit" variant={incidentForm.sos ? "destructive" : "default"} disabled={actionLoading}>
                    {actionLoading ? "Đang gửi..." : incidentForm.sos ? "Gửi báo cáo SOS" : "Gửi báo cáo sự cố"}
                  </Button>
                </form>
              ) : (
                <p className="mt-5 border-t border-border pt-4 text-sm text-muted-foreground">
                  Chỉ có thể báo sự cố khi kế hoạch sẵn sàng hoặc đang thực hiện.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {isMapVisible && (
          <TabsContent value="tracking" className="space-y-4">
            {/* THÀNH PHẦN BẢN ĐỒ LỘ TRÌNH VÀ BỘ CHỌN MỐC DÙNG CHUNG CHUẨN HÓA CHO DRIVER */}
            <SharedJourneyMapView
              planId={plan.planId}
              planStatus={plan.status}
              isTripActive={isTripActive}
              canConfirmArrival={isDriver && isTripActive}
              onMilestoneConfirmed={() => setAttempt((a) => a + 1)}
              initialStops={stops}
              initialLegs={planLegs}
              origin={mapOrigin}
              destination={mapDestination}
              candidates={mapCandidates}
            />

            {/* CARD 4: LỊCH SỬ CÁC MỐC ĐÃ XÁC NHẬN & CẬP NHẬT MỐC THỦ CÔNG */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Clock className="h-4 w-4" /> Nhật ký các mốc đã xác nhận
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {tracking.length === 0 ? (
                  <EmptyState icon={<MapPin className="h-6 w-6" />} title="Chưa có mốc cập nhật hành trình" className="py-6" />
                ) : (
                  <div className="space-y-2.5">
                    {tracking.map((entry) => (
                      <div key={entry.logId} className="rounded-lg border border-border p-3 text-xs bg-muted/10">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-medium text-foreground">
                            <Badge className="bg-amber-600/20 text-amber-400 border border-amber-500/30 text-[10px] py-0">
                              📌 Mốc xác nhận
                            </Badge>
                            <span>{entry.milestone || "Cập nhật vị trí"}</span>
                          </div>
                          <span className="text-muted-foreground">{formatDateTime(entry.reportedAt)}</span>
                        </div>
                        <p className="mt-1.5 text-muted-foreground font-mono">
                          📍 {Number(entry.latitude).toFixed(5)}, {Number(entry.longitude).toFixed(5)}
                        </p>
                        {entry.reportedByName && <p className="mt-1 text-muted-foreground">Bởi: {entry.reportedByName}</p>}
                      </div>
                    ))}
                  </div>
                )}

                {/* Form Cập nhật mốc thủ công (Manual Fallback) */}
                {canRecordTripData ? (
                  <form onSubmit={handleCreateTrackingLog} className="mt-6 space-y-4 border-t border-border pt-5">
                    <div>
                      <h3 className="font-medium text-sm flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-[#D6A15D]" /> Ghi nhận mốc bổ sung (Tùy chọn)
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Dùng để ghi nhận thêm điểm phát sinh ngoài kế hoạch (trạm kiểm tra bất thường, sự cố kỹ thuật dọc đường).
                      </p>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="tracking-milestone">Tên mốc phát sinh</Label>
                        <Input id="tracking-milestone" maxLength={100} value={trackingForm.milestone}
                          placeholder="Ví dụ: Đã qua trạm thu phí Long Thành, kiểm tra xe tại km 45..."
                          onChange={(event) => setTrackingForm((form) => ({ ...form, milestone: event.target.value }))} />
                      </div>
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="tracking-location">Địa điểm danh mục</Label>
                        <select id="tracking-location" required value={trackingForm.locationId}
                          onChange={(event) => setTrackingForm((form) => ({ ...form, locationId: event.target.value }))}
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                          <option value="">-- Chọn địa điểm trong hệ thống --</option>
                          {locations.map((l) => <option key={l.locationId} value={l.locationId}>{l.name}{l.countryCode ? ` (${l.countryCode})` : ""}</option>)}
                        </select>
                      </div>
                    </div>
                    <Button type="submit" disabled={actionLoading} variant="outline" className="border-primary/40 hover:bg-primary/10">
                      {actionLoading ? "Đang gửi..." : "Ghi nhận mốc bổ sung"}
                    </Button>
                  </form>
                ) : (
                  <p className="mt-5 border-t border-border pt-4 text-sm text-muted-foreground">
                    Chỉ có thể cập nhật hành trình khi kế hoạch sẵn sàng hoặc đang thực hiện.
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {!isEscort && (
          <TabsContent value="delivery">
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Truck className="h-4 w-4" />Biên bản bàn giao</CardTitle></CardHeader>
                <CardContent>
                  {delivery ? (
                    <div className="rounded-lg border border-border p-4">
                      <p className="font-medium">Người nhận: {delivery.recipientName}</p>
                      <p className="mt-2 text-sm text-muted-foreground">Thời gian: {formatDateTime(delivery.deliveredAt)}</p>
                      <a className="mt-2 inline-block text-sm text-primary underline" href={delivery.signatureImageUrl} target="_blank" rel="noreferrer">
                        Xem tham chiếu chữ ký
                      </a>
                      {delivery.podDocumentUrl && (
                        <a className="ml-4 inline-block text-sm text-primary underline" href={delivery.podDocumentUrl} target="_blank" rel="noreferrer">
                          Xem chứng từ POD
                        </a>
                      )}
                      {canCompleteTrip && (
                        <div className="mt-4 border-t border-border pt-4">
                          <p className="mb-3 text-sm text-muted-foreground">
                            Đã ghi nhận bàn giao. Hoàn tất chuyến sau khi các sự cố (nếu có) đã được xử lý.
                          </p>
                          <Button type="button" onClick={() => void handleCompleteTrip()} disabled={actionLoading} className="gap-2">
                            <CheckCircle2 className="h-4 w-4" />
                            {actionLoading ? "Đang hoàn tất..." : "Hoàn tất chuyến"}
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <EmptyState icon={<Truck className="h-6 w-6" />} title="Chưa có biên bản bàn giao" className="py-8" />
                  )}
                  {canRecordDelivery && !delivery ? (
                    <form onSubmit={handleCreateDelivery} className="mt-6 space-y-4 border-t border-border pt-5">
                      <h3 className="font-medium">Ghi nhận bàn giao</h3>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="delivery-recipient">Tên người nhận</Label>
                          <Input id="delivery-recipient" required maxLength={150} value={deliveryForm.recipientName}
                            onChange={(event) => setDeliveryForm((form) => ({ ...form, recipientName: event.target.value }))} />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="delivery-signature">Ảnh minh chứng / Chữ ký người nhận *</Label>
                          <Input id="delivery-signature" type="file" accept="image/jpeg,image/png"
                            disabled={actionLoading || uploadingDeliveryField !== null}
                            onChange={(event) => {
                              const file = event.currentTarget.files?.[0];
                              event.currentTarget.value = "";
                              if (file) void handleUploadDeliveryFile(file, "signatureImageUrl");
                            }} />
                          {deliveryForm.signatureImageUrl && <p className="break-all text-xs text-[var(--success-fg)]">✓ Đã tải ảnh minh chứng: {deliveryForm.signatureImageUrl}</p>}
                        </div>
                        <div className="space-y-2 sm:col-span-2">
                          <Label htmlFor="delivery-pod">Chứng từ POD (không bắt buộc)</Label>
                          <Input id="delivery-pod" type="file" accept="image/jpeg,image/png,application/pdf"
                            disabled={actionLoading || uploadingDeliveryField !== null}
                            onChange={(event) => {
                              const file = event.currentTarget.files?.[0];
                              event.currentTarget.value = "";
                              if (file) void handleUploadDeliveryFile(file, "podDocumentUrl");
                            }} />
                          {deliveryForm.podDocumentUrl && <p className="break-all text-xs text-[var(--success-fg)]">Đã tải chứng từ: {deliveryForm.podDocumentUrl}</p>}
                        </div>
                      </div>
                      <p className="text-sm text-muted-foreground">Tệp JPG/PNG/PDF, tối đa 10 MB. Tệp đã tải lên sẽ có URL công khai.</p>
                      <Button type="submit" disabled={actionLoading || uploadingDeliveryField !== null || !deliveryForm.signatureImageUrl}>
                        {uploadingDeliveryField ? "Đang tải tệp..." : actionLoading ? "Đang gửi..." : "Xác nhận bàn giao"}
                      </Button>
                    </form>
                  ) : !delivery && !canRecordDelivery ? (
                    <p className="mt-5 border-t border-border pt-4 text-sm text-muted-foreground">
                      Chỉ có thể ghi nhận bàn giao khi chuyến đang thực hiện.
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
