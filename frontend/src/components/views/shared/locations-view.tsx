"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useAppStore } from "@/store/app-store";
import { canViewMap } from "@/lib/permissions";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { LoadingState, ErrorState, EmptyState } from "@/components/app/empty-state";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  MapPin, ShieldCheck, ShieldAlert, Plus, Pencil, Trash2, X, CheckCircle2,
  Maximize2, Navigation, Layers, Info, Filter, Search, Building2, ExternalLink
} from "lucide-react";

export interface SystemLocation {
  locationId: string;
  name: string;
  locationCode?: string | null;
  nameEn?: string | null;
  type: string;
  countryCode: string;
  country?: string | null;
  city?: string | null;
  address?: string | null;
  latitude: number | string;
  longitude: number | string;
  capacity?: number | null;
  status: string;
  routeRole?: string | null;
  horseHandlingCapability?: string | null;
}

export interface LocationAccessPoint {
  accessPointId: string;
  locationId: string;
  locationName?: string;
  name: string;
  type: "MAIN_GATE" | "VEHICLE_GATE" | "CARGO_GATE" | "LIVE_ANIMAL_GATE" | "SERVICE_GATE" | "OTHER" | string;
  latitude: number;
  longitude: number;
  countryCode?: string | null;
  dataSource: string;
  verificationStatus: "VERIFIED" | "UNVERIFIED" | string;
  verifiedBy?: string | null;
  verifiedByUserId?: string | null;
  verifiedAt?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface GateDraft {
  name: string;
  type: string;
  latitude: string;
  longitude: string;
  dataSource: string;
  notes: string;
}

const emptyGateDraft: GateDraft = {
  name: "",
  type: "CARGO_GATE",
  latitude: "",
  longitude: "",
  dataSource: "Official Airport Chart / Field Survey",
  notes: "",
};

const GATE_TYPE_LABELS: Record<string, string> = {
  MAIN_GATE: "Cổng chính (Main Gate)",
  VEHICLE_GATE: "Cổng xe cơ giới (Vehicle Gate)",
  CARGO_GATE: "Cổng hàng hóa (Cargo Gate)",
  LIVE_ANIMAL_GATE: "Cổng động vật sống (Live Animal Gate)",
  SERVICE_GATE: "Cổng kỹ thuật / phụ (Service Gate)",
  OTHER: "Cổng khác (Other)",
};

function createGatePin(label: string, isVerified: boolean, isPoiCenter = false) {
  const bg = isPoiCenter ? "#2563eb" : isVerified ? "#16a34a" : "#d97706";
  const border = isPoiCenter ? "#ffffff" : isVerified ? "#bbf7d0" : "#fef08a";
  return L.divIcon({
    className: "equideli-gate-pin",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `
      <div style="
        width: 28px;
        height: 28px;
        border-radius: 9999px;
        background: ${bg};
        color: #ffffff;
        border: 2px solid ${border};
        box-shadow: 0 2px 6px rgba(0,0,0,0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: system-ui, sans-serif;
        font-weight: 700;
        font-size: 11px;
      ">
        ${label}
      </div>
    `,
  });
}

export function LocationsView() {
  const { user } = useAppStore();
  const { toast } = useToast();

  const [locations, setLocations] = useState<SystemLocation[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<SystemLocation | null>(null);
  const [accessPoints, setAccessPoints] = useState<LocationAccessPoint[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [loadingGates, setLoadingGates] = useState(false);
  const [error, setError] = useState("");

  // Bộ lọc danh mục địa điểm
  const [searchQuery, setSearchQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");

  // Form thêm / sửa cổng tiếp cận
  const [draft, setDraft] = useState<GateDraft | null>(null);
  const [editingGateId, setEditingGateId] = useState<string | null>(null);
  const [savingGate, setSavingGate] = useState(false);

  // Map refs
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.FeatureGroup | null>(null);

  const canManageGates = user && ["LOGISTICS_MANAGER", "FLEET_COORDINATOR", "TRANSPORT_SPECIALIST"].includes(user.roleId);
  const canVerifyGates = user && ["LOGISTICS_MANAGER", "FLEET_COORDINATOR", "TRANSPORT_SPECIALIST"].includes(user.roleId);

  // 1. Tải danh mục địa điểm
  const fetchLocations = useCallback(async () => {
    try {
      const data = await apiGet<SystemLocation[]>("/locations");
      setLocations(data);
      if (data.length > 0 && !selectedLocation) {
        setSelectedLocation(data[0]);
      }
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tải danh mục địa điểm.");
    } finally {
      setLoadingLocations(false);
    }
  }, [selectedLocation]);

  useEffect(() => {
    void fetchLocations();
  }, [fetchLocations]);

  // 2. Tải danh sách cổng tiếp cận khi chọn địa điểm
  const fetchGates = useCallback(async (locationId: string) => {
    setLoadingGates(true);
    try {
      const gates = await apiGet<LocationAccessPoint[]>(`/locations/${locationId}/access-points`);
      setAccessPoints(gates);
    } catch {
      setAccessPoints([]);
    } finally {
      setLoadingGates(false);
    }
  }, []);

  useEffect(() => {
    if (selectedLocation) {
      void fetchGates(selectedLocation.locationId);
      setDraft(null);
      setEditingGateId(null);
    }
  }, [selectedLocation, fetchGates]);

  // 3. Khởi tạo bản đồ Leaflet
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    if (!mapInstanceRef.current) {
      const map = L.map(container, {
        scrollWheelZoom: true,
        zoomControl: true,
      });
      mapInstanceRef.current = map;

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);

      const group = L.featureGroup().addTo(map);
      layerGroupRef.current = group;

      map.setView([10.818, 106.652], 13);

      // Bắt sự kiện click trên map để hỗ trợ lấy tọa độ cổng khi đang mở form
      map.on("click", (e: L.LeafletMouseEvent) => {
        setDraft((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            latitude: e.latlng.lat.toFixed(6),
            longitude: e.latlng.lng.toFixed(6),
          };
        });
      });

      const ro = new ResizeObserver(() => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize();
        }
      });
      ro.observe(container);
    }
  }, [selectedLocation]);

  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        layerGroupRef.current = null;
      }
    };
  }, []);

  // 4. Đồng bộ Marker địa điểm POI và các cổng tiếp cận lên bản đồ
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || !selectedLocation) return;

    group.clearLayers();
    const bounds = L.latLngBounds([]);

    // A. Marker tâm POI (Địa điểm tổng thể)
    const poiLat = Number(selectedLocation.latitude);
    const poiLng = Number(selectedLocation.longitude);
    if (!isNaN(poiLat) && !isNaN(poiLng)) {
      bounds.extend([poiLat, poiLng]);
      const poiMarker = L.marker([poiLat, poiLng], {
        icon: createGatePin("POI", true, true),
      });
      poiMarker.bindPopup(`
        <div style="font-size:12px; line-height:1.5;">
          <strong style="color:#2563eb;">${selectedLocation.name}</strong><br/>
          <span>Tọa độ trung tâm POI: ${poiLat.toFixed(6)}, ${poiLng.toFixed(6)}</span><br/>
          <span>Loại: ${selectedLocation.type} (${selectedLocation.countryCode})</span>
        </div>
      `);
      group.addLayer(poiMarker);
    }

    // B. Marker từng điểm tiếp cận / cổng ra vào
    accessPoints.forEach((gate, idx) => {
      const lat = Number(gate.latitude);
      const lng = Number(gate.longitude);
      if (isNaN(lat) || isNaN(lng)) return;

      bounds.extend([lat, lng]);
      const isVerified = gate.verificationStatus === "VERIFIED";
      const gateMarker = L.marker([lat, lng], {
        icon: createGatePin(String(idx + 1), isVerified),
      });

      gateMarker.bindPopup(`
        <div style="font-size:12px; line-height:1.5;">
          <strong style="color:${isVerified ? '#16a34a' : '#d97706'};">
            Cổng #${idx + 1}: ${gate.name}
          </strong><br/>
          <span>Phân loại: ${GATE_TYPE_LABELS[gate.type] || gate.type}</span><br/>
          <span>Tọa độ lối vào: ${lat.toFixed(6)}, ${lng.toFixed(6)}</span><br/>
          <span>Trạng thái: <strong>${isVerified ? 'ĐÃ XÁC MINH' : 'CHƯA XÁC MINH'}</strong></span><br/>
          ${gate.verifiedBy ? `<span>Người xác minh: ${gate.verifiedBy}</span><br/>` : ''}
          ${gate.notes ? `<span>Ghi chú: ${gate.notes}</span>` : ''}
        </div>
      `);
      group.addLayer(gateMarker);
    });

    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
    }
    setTimeout(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize();
      }
    }, 150);
  }, [selectedLocation, accessPoints]);

  // Thao tác xem nhanh vị trí cổng trên bản đồ
  const handleFocusGate = (gate: LocationAccessPoint) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setView([gate.latitude, gate.longitude], 17);
    toast({ title: `Đang xem: ${gate.name}`, description: `Tọa độ: ${gate.latitude}, ${gate.longitude}` });
  };

  // Thao tác form thêm cổng
  const startAddGate = () => {
    if (!selectedLocation) return;
    setEditingGateId(null);
    setDraft({
      ...emptyGateDraft,
      latitude: Number(selectedLocation.latitude).toFixed(6),
      longitude: Number(selectedLocation.longitude).toFixed(6),
    });
  };

  // Thao tác form sửa cổng
  const startEditGate = (gate: LocationAccessPoint) => {
    setEditingGateId(gate.accessPointId);
    setDraft({
      name: gate.name,
      type: gate.type,
      latitude: String(gate.latitude),
      longitude: String(gate.longitude),
      dataSource: gate.dataSource || "Manual Entry",
      notes: gate.notes || "",
    });
  };

  // Lưu cổng tiếp cận
  const handleSaveGate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLocation || !draft) return;

    const lat = parseFloat(draft.latitude);
    const lng = parseFloat(draft.longitude);

    if (isNaN(lat) || lat < -90 || lat > 90) {
      toast({ title: "Vĩ độ không hợp lệ", description: "Vĩ độ phải nằm trong khoảng [-90, 90]", variant: "destructive" });
      return;
    }
    if (isNaN(lng) || lng < -180 || lng > 180) {
      toast({ title: "Kinh độ không hợp lệ", description: "Kinh độ phải nằm trong khoảng [-180, 180]", variant: "destructive" });
      return;
    }

    setSavingGate(true);
    try {
      const payload = {
        name: draft.name.trim(),
        type: draft.type,
        latitude: lat,
        longitude: lng,
        countryCode: selectedLocation.countryCode,
        dataSource: draft.dataSource.trim() || "MANUAL",
        notes: draft.notes.trim() || null,
      };

      if (editingGateId) {
        await apiPut(`/locations/${selectedLocation.locationId}/access-points/${editingGateId}`, payload);
        toast({ title: "Đã cập nhật điểm tiếp cận", description: "Nếu tọa độ thay đổi, trạng thái xác minh sẽ được đưa về Chưa xác minh." });
      } else {
        await apiPost(`/locations/${selectedLocation.locationId}/access-points`, payload);
        toast({ title: "Đã thêm điểm tiếp cận mới", description: "Điểm tiếp cận mặc định ở trạng thái Chưa xác minh (UNVERIFIED)." });
      }

      setDraft(null);
      setEditingGateId(null);
      await fetchGates(selectedLocation.locationId);
    } catch (err: unknown) {
      toast({
        title: "Không thể lưu điểm tiếp cận",
        description: err instanceof Error ? err.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    } finally {
      setSavingGate(false);
    }
  };

  // Xác minh hoặc hủy xác minh cổng
  const handleToggleVerify = async (gate: LocationAccessPoint) => {
    if (!selectedLocation) return;
    const willVerify = gate.verificationStatus !== "VERIFIED";
    const note = willVerify ? "Xác minh qua hồ sơ sơ đồ mặt bằng chuẩn" : "Yêu cầu kiểm tra lại lối vào xe tải";

    try {
      await apiPatch(`/locations/${selectedLocation.locationId}/access-points/${gate.accessPointId}/verify`, {
        verified: willVerify,
        notes: note,
      });
      toast({
        title: willVerify ? "Đã xác minh điểm tiếp cận" : "Đã thu hồi xác minh",
        description: `Cổng "${gate.name}" hiện có trạng thái: ${willVerify ? "VERIFIED" : "UNVERIFIED"}.`,
      });
      await fetchGates(selectedLocation.locationId);
    } catch (err: unknown) {
      toast({
        title: "Lỗi thao tác xác minh",
        description: err instanceof Error ? err.message : "Vui lòng kiểm tra quyền hạn.",
        variant: "destructive",
      });
    }
  };

  // Xóa cổng
  const handleDeleteGate = async (gate: LocationAccessPoint) => {
    if (!selectedLocation) return;
    if (!window.confirm(`Xóa điểm tiếp cận "${gate.name}"?`)) return;

    try {
      await apiDelete(`/locations/${selectedLocation.locationId}/access-points/${gate.accessPointId}`);
      toast({ title: "Đã xóa điểm tiếp cận" });
      await fetchGates(selectedLocation.locationId);
    } catch (err: unknown) {
      toast({
        title: "Không thể xóa điểm tiếp cận",
        description: err instanceof Error ? err.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    }
  };

  // Lọc địa điểm
  const filteredLocations = locations.filter((loc) => {
    const matchesSearch =
      !searchQuery ||
      loc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (loc.locationCode && loc.locationCode.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (loc.city && loc.city.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesCountry = countryFilter === "ALL" || loc.countryCode === countryFilter;
    const matchesType = typeFilter === "ALL" || loc.type === typeFilter;

    return matchesSearch && matchesCountry && matchesType;
  });

  const verifiedCount = accessPoints.filter((g) => g.verificationStatus === "VERIFIED").length;
  const unverifiedCount = accessPoints.filter((g) => g.verificationStatus !== "VERIFIED").length;

  if (loadingLocations) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={() => void fetchLocations()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Danh mục địa điểm & Điểm tiếp cận"
        description="Quản lý tọa độ cổng ra vào, cổng hàng hóa và lối tiếp cận xe chuyên dụng cho 35 địa điểm vận chuyển quốc tế"
        icon={<Building2 className="h-5 w-5 text-primary" />}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* CỘT TRÁI: DANH SÁCH ĐỊA ĐIỂM HỆ THỐNG */}
        <div className="lg:col-span-4 space-y-3">
          <Card className="border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center justify-between">
                <span>Địa điểm hệ thống ({filteredLocations.length}/{locations.length})</span>
                <span className="text-xs text-muted-foreground">35 POI</span>
              </CardTitle>
              <div className="space-y-2 pt-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Tìm theo tên, mã hoặc thành phố…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8 h-9 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={countryFilter}
                    onChange={(e) => setCountryFilter(e.target.value)}
                    className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="ALL">Tất cả quốc gia</option>
                    <option value="VN">Việt Nam (VN)</option>
                    <option value="JP">Nhật Bản (JP)</option>
                    <option value="HK">Hồng Kông (HK)</option>
                    <option value="SG">Singapore (SG)</option>
                    <option value="TH">Thái Lan (TH)</option>
                  </select>
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="ALL">Tất cả loại hình</option>
                    <option value="AIRPORT">Sân bay</option>
                    <option value="SEAPORT">Cảng biển</option>
                    <option value="HARBOR">Bến cảng</option>
                    <option value="QUARANTINE_FACILITY">Cơ sở kiểm dịch</option>
                    <option value="FARM">Trang trại / Trại ngựa</option>
                    <option value="RACECOURSE">Trường đua</option>
                    <option value="CHECKPOINT">Cửa khẩu</option>
                  </select>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[580px] overflow-y-auto divide-y divide-border">
                {filteredLocations.map((loc) => {
                  const isSelected = selectedLocation?.locationId === loc.locationId;
                  return (
                    <button
                      key={loc.locationId}
                      type="button"
                      onClick={() => setSelectedLocation(loc)}
                      className={`w-full text-left p-3 transition-colors hover:bg-muted/50 flex items-start gap-2.5 ${
                        isSelected ? "bg-primary/10 border-l-4 border-l-primary" : ""
                      }`}
                    >
                      <MapPin className={`h-4 w-4 shrink-0 mt-0.5 ${isSelected ? "text-primary" : "text-muted-foreground"}`} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <p className={`text-xs font-semibold truncate ${isSelected ? "text-primary" : "text-foreground"}`}>
                            {loc.name}
                          </p>
                          <span className="text-[10px] font-mono uppercase px-1 rounded bg-muted text-muted-foreground shrink-0">
                            {loc.countryCode}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate">{loc.type} · {loc.city || loc.country || "—"}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* CỘT PHẢI: CHI TIẾT ĐỊA ĐIỂM, BẢN ĐỒ VÀ QUẢN LÝ CỔNG TIẾP CẬN */}
        <div className="lg:col-span-8 space-y-4">
          {selectedLocation ? (
            <>
              {/* THÔNG TIN TỔNG QUAN ĐỊA ĐIỂM */}
              <Card className="border-border">
                <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0">
                  <div>
                    <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-primary" />
                      {selectedLocation.name}
                      <span className="text-xs font-normal text-muted-foreground">({selectedLocation.countryCode})</span>
                    </CardTitle>
                    <CardDescription className="text-xs mt-1">
                      {selectedLocation.address || "Địa chỉ chuẩn hóa chưa cập nhật"} · Loại hình: {selectedLocation.type}
                    </CardDescription>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] font-mono text-muted-foreground block">
                      Tọa độ POI: {Number(selectedLocation.latitude).toFixed(6)}, {Number(selectedLocation.longitude).toFixed(6)}
                    </span>
                    <span className="text-[10px] text-emerald-400">Tọa độ trung tâm POI gốc được bảo toàn</span>
                  </div>
                </CardHeader>
              </Card>

              {/* BẢN ĐỒ TIẾP CẬN VÀ TRỰC QUAN HÓA CỔNG (Ẩn với Manager/Specialist theo phân quyền) */}
              {!canViewMap(user?.roleId, user?.staffType) ? (
                <Card className="border-border p-4 bg-muted/20">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Info className="h-4 w-4 text-primary shrink-0" />
                    <span>Sơ đồ bản đồ địa lý được ẩn theo phân quyền vai trò ({user?.roleName || user?.roleId}). Bạn có thể quản lý và xem chi tiết cổng tiếp cận qua danh sách bên dưới.</span>
                  </div>
                </Card>
              ) : (
                <Card className="border-border overflow-hidden">
                  <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                    <div className="flex items-center gap-2">
                      <Navigation className="h-4 w-4 text-primary" />
                      <span className="text-xs font-semibold text-foreground">Sơ đồ lối vào & Cổng tiếp nhận thực tế</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#2563eb]" /> Tâm POI</span>
                      <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#16a34a]" /> Cổng Đã xác minh</span>
                      <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#d97706]" /> Cổng Chưa xác minh</span>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="relative w-full h-[360px] bg-[#0b1329]">
                      <div ref={mapContainerRef} className="w-full h-full" style={{ minHeight: "360px" }} />
                      {draft && (
                        <div className="absolute bottom-2 left-2 right-2 z-[500] bg-background/95 backdrop-blur-sm border border-border p-2 rounded text-[11px] text-muted-foreground shadow-lg flex items-center justify-between">
                          <span>💡 Nhấp bất kỳ điểm nào trên bản đồ để chọn tọa độ lối vào cho form bên dưới.</span>
                          <span className="font-mono text-primary">{draft.latitude}, {draft.longitude}</span>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* KHỐI FORM THÊM / CẬP NHẬT CỔNG */}
              {draft && (
                <Card className="border-primary/40 bg-card">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                    <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                      <Plus className="h-4 w-4 text-primary" />
                      {editingGateId ? "Cập nhật thông tin điểm tiếp cận" : "Thêm điểm tiếp cận mới cho địa điểm"}
                    </CardTitle>
                    <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => setDraft(null)}>
                      <X className="h-4 w-4" />
                    </Button>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={(e) => void handleSaveGate(e)} className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1 sm:col-span-2">
                          <Label htmlFor="gate-name" className="text-xs font-semibold">Tên điểm tiếp cận / Cổng *</Label>
                          <Input
                            id="gate-name"
                            required
                            placeholder="Ví dụ: Cổng hàng hóa số 2 (Cargo Gate 2), Cổng động vật sống..."
                            value={draft.name}
                            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="gate-type" className="text-xs font-semibold">Loại điểm tiếp cận *</Label>
                          <select
                            id="gate-type"
                            value={draft.type}
                            onChange={(e) => setDraft({ ...draft, type: e.target.value })}
                            className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                          >
                            <option value="CARGO_GATE">Cổng hàng hóa (CARGO_GATE)</option>
                            <option value="LIVE_ANIMAL_GATE">Cổng động vật sống (LIVE_ANIMAL_GATE)</option>
                            <option value="VEHICLE_GATE">Cổng xe cơ giới (VEHICLE_GATE)</option>
                            <option value="MAIN_GATE">Cổng chính (MAIN_GATE)</option>
                            <option value="SERVICE_GATE">Cổng phụ / kỹ thuật (SERVICE_GATE)</option>
                            <option value="OTHER">Cổng khác (OTHER)</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="gate-lat" className="text-xs font-semibold">Vĩ độ (Latitude) *</Label>
                          <Input
                            id="gate-lat"
                            required
                            type="number"
                            step="0.000001"
                            value={draft.latitude}
                            onChange={(e) => setDraft({ ...draft, latitude: e.target.value })}
                            className="h-8 text-xs font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="gate-lng" className="text-xs font-semibold">Kinh độ (Longitude) *</Label>
                          <Input
                            id="gate-lng"
                            required
                            type="number"
                            step="0.000001"
                            value={draft.longitude}
                            onChange={(e) => setDraft({ ...draft, longitude: e.target.value })}
                            className="h-8 text-xs font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="gate-source" className="text-xs font-semibold">Nguồn dữ liệu</Label>
                          <Input
                            id="gate-source"
                            placeholder="Official Airport Chart, Field Survey, OSM..."
                            value={draft.dataSource}
                            onChange={(e) => setDraft({ ...draft, dataSource: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1 sm:col-span-3">
                          <Label htmlFor="gate-notes" className="text-xs font-semibold">Ghi chú tiếp cận (tĩnh không, bề rộng đường, cầu nâng...)</Label>
                          <Input
                            id="gate-notes"
                            placeholder="Đường xe tải rộng 8m, tĩnh không trên 4.2m, có cầu dẫn dỡ bửng xe..."
                            value={draft.notes}
                            onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2 pt-2 border-t border-border">
                        <Button type="button" variant="outline" size="sm" onClick={() => setDraft(null)} className="h-8 text-xs">
                          Hủy
                        </Button>
                        <Button type="submit" size="sm" disabled={savingGate} className="h-8 text-xs">
                          {savingGate ? "Đang lưu…" : editingGateId ? "Cập nhật cổng" : "Lưu cổng mới"}
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )}

              {/* DANH SÁCH CỔNG TIẾP CẬN CỦA ĐỊA ĐIỂM */}
              <Card className="border-border">
                <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <span>Điểm tiếp cận phương tiện ({accessPoints.length} cổng)</span>
                      <span className="text-xs font-normal text-emerald-400">({verifiedCount} đã xác minh · {unverifiedCount} chưa xác minh)</span>
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Cổng ra/vào dành riêng cho phương tiện chuyên dụng chở ngựa, tách biệt với tọa độ trung tâm địa lý
                    </CardDescription>
                  </div>
                  {canManageGates && !draft && (
                    <Button size="sm" onClick={startAddGate} className="gap-1.5 h-8 text-xs">
                      <Plus className="h-3.5 w-3.5" /> Thêm điểm tiếp cận
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  {loadingGates ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">Đang tải danh sách điểm tiếp cận…</p>
                  ) : accessPoints.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border p-6 text-center">
                      <ShieldAlert className="h-8 w-8 text-muted-foreground mx-auto mb-2 opacity-50" />
                      <p className="text-xs font-medium text-foreground">Chưa có điểm tiếp cận phương tiện nào</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Thêm các cổng hàng hóa hoặc lối vào xe tải để phục vụ định tuyến chính xác trong Giai đoạn 2.
                      </p>
                      {canManageGates && (
                        <Button size="sm" variant="outline" onClick={startAddGate} className="mt-3 gap-1 h-7 text-xs">
                          <Plus className="h-3 w-3" /> Thêm cổng đầu tiên
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {accessPoints.map((gate, index) => {
                        const isVerified = gate.verificationStatus === "VERIFIED";
                        return (
                          <div
                            key={gate.accessPointId}
                            className={`rounded-lg border p-3 transition-colors ${
                              isVerified ? "border-emerald-500/30 bg-emerald-950/10" : "border-border bg-muted/20"
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex items-start gap-2.5">
                                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                                  isVerified ? "bg-[#16a34a]" : "bg-[#d97706]"
                                }`}>
                                  {index + 1}
                                </span>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <h4 className="text-xs font-bold text-foreground">{gate.name}</h4>
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted font-medium text-muted-foreground">
                                      {GATE_TYPE_LABELS[gate.type] || gate.type}
                                    </span>
                                    {isVerified ? (
                                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-semibold">
                                        <ShieldCheck className="h-3.5 w-3.5" /> ĐÃ XÁC MINH
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[10px] text-amber-400 font-semibold">
                                        <ShieldAlert className="h-3.5 w-3.5" /> CHƯA XÁC MINH
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-muted-foreground mt-0.5">
                                    Tọa độ: <span className="font-mono text-foreground">{Number(gate.latitude).toFixed(6)}, {Number(gate.longitude).toFixed(6)}</span>
                                    {" · "}Nguồn: <span className="text-foreground">{gate.dataSource}</span>
                                  </p>
                                  {gate.verifiedBy && (
                                    <p className="text-[10px] text-emerald-400 mt-0.5">
                                      ✓ Xác minh bởi: {gate.verifiedBy} {gate.verifiedAt ? `(${new Date(gate.verifiedAt).toLocaleDateString("vi-VN")})` : ""}
                                    </p>
                                  )}
                                  {gate.notes && (
                                    <p className="text-[11px] text-muted-foreground mt-1 italic">
                                      "{gate.notes}"
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleFocusGate(gate)}
                                  className="h-7 px-2 text-xs gap-1"
                                  title="Xem vị trí trên bản đồ"
                                >
                                  <MapPin className="h-3.5 w-3.5 text-primary" />
                                  <span className="hidden sm:inline">Vị trí</span>
                                </Button>
                                {canVerifyGates && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => void handleToggleVerify(gate)}
                                    className={`h-7 px-2 text-xs gap-1 ${isVerified ? "text-amber-400 hover:text-amber-300" : "text-emerald-400 hover:text-emerald-300"}`}
                                  >
                                    <ShieldCheck className="h-3.5 w-3.5" />
                                    <span>{isVerified ? "Hủy xác minh" : "Xác minh"}</span>
                                  </Button>
                                )}
                                {canManageGates && (
                                  <>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => startEditGate(gate)}
                                      className="h-7 w-7 p-0"
                                      title="Chỉnh sửa cổng"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => void handleDeleteGate(gate)}
                                      className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
                                      title="Xóa cổng"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          ) : (
            <Card className="p-8 text-center border-border">
              <p className="text-xs text-muted-foreground">Chọn một địa điểm từ cột bên trái để xem và quản lý các điểm tiếp cận.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
