"use client";

import { useCallback, useEffect, useState } from "react";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { LoadingState, ErrorState, EmptyState } from "@/components/app/empty-state";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PackageCheck, Truck, Plane, Container, Pencil, Plus, Trash2, X,
  ShieldCheck, AlertTriangle, HelpCircle, CheckCircle2, SlidersHorizontal, Info, Eye
} from "lucide-react";
import { assetStatusLabel } from "@/lib/constants";

export interface TransportAsset {
  assetId: string;
  name: string;
  type: string;
  capacity: number;
  ownerPartnerId: string | null;
  ownerPartnerName: string | null;
  status: string;

  // Phase 1 - Technical Profile Extensions
  licensePlate?: string | null;
  make?: string | null;
  model?: string | null;
  yearOfManufacture?: number | null;
  vehicleType?: string | null;
  overallLengthM?: number | null;
  overallWidthM?: number | null;
  overallHeightM?: number | null;
  curbWeightKg?: number | null;
  gvwrKg?: number | null;
  maxPayloadKg?: number | null;
  axleCount?: number | null;
  maxAxleLoadKg?: number | null;
  horseCapacity?: number | null;
  horseCompartments?: number | null;
  maxHorseWeightKg?: number | null;
  hasVentilation?: boolean | null;
  hasTrailer?: boolean | null;
  trailerConfigStatus?: string | null;
  tractorLengthM?: number | null;
  trailerLengthM?: number | null;
  dataQualityStatus: "INCOMPLETE" | "READY_FOR_ROUTING" | "NEEDS_VERIFICATION" | string;
  technicalNotes?: string | null;
}

interface AssetDraft {
  name: string;
  type: string;
  capacity: string;
  ownerPartnerId: string;
  status: string;

  // Phase 1 Technical fields
  licensePlate: string;
  make: string;
  model: string;
  yearOfManufacture: string;
  vehicleType: string;
  overallLengthM: string;
  overallWidthM: string;
  overallHeightM: string;
  curbWeightKg: string;
  gvwrKg: string;
  maxPayloadKg: string;
  axleCount: string;
  maxAxleLoadKg: string;
  horseCapacity: string;
  horseCompartments: string;
  maxHorseWeightKg: string;
  hasVentilation: boolean;
  hasTrailer: boolean;
  trailerConfigStatus: string;
  tractorLengthM: string;
  trailerLengthM: string;
  technicalNotes: string;
}

const emptyDraft: AssetDraft = {
  name: "",
  type: "TRUCK",
  capacity: "2",
  ownerPartnerId: "",
  status: "AVAILABLE",

  licensePlate: "",
  make: "",
  model: "",
  yearOfManufacture: "2022",
  vehicleType: "HORSEBOX",
  overallLengthM: "",
  overallWidthM: "",
  overallHeightM: "",
  curbWeightKg: "",
  gvwrKg: "",
  maxPayloadKg: "",
  axleCount: "2",
  maxAxleLoadKg: "",
  horseCapacity: "2",
  horseCompartments: "2",
  maxHorseWeightKg: "",
  hasVentilation: true,
  hasTrailer: false,
  trailerConfigStatus: "NONE",
  tractorLengthM: "",
  trailerLengthM: "",
  technicalNotes: "",
};

export function FleetView() {
  const { toast } = useToast();
  const [assets, setAssets] = useState<TransportAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<AssetDraft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"basic" | "dimensions" | "horse_trailer">("basic");
  const [saving, setSaving] = useState(false);
  const [selectedAssetForDetails, setSelectedAssetForDetails] = useState<TransportAsset | null>(null);

  // Bộ lọc
  const [qualityFilter, setQualityFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");

  const fetchAssets = useCallback(() => apiGet<TransportAsset[]>("/transport-assets"), []);

  const load = useCallback(async () => {
    try {
      const loadedAssets = await fetchAssets();
      setAssets(loadedAssets);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tải danh sách phương tiện.");
    } finally {
      setLoading(false);
    }
  }, [fetchAssets]);

  useEffect(() => {
    void load();
  }, [load]);

  const startCreate = () => {
    setEditingId(null);
    setActiveTab("basic");
    setDraft({ ...emptyDraft });
  };

  const startEdit = (asset: TransportAsset) => {
    setEditingId(asset.assetId);
    setActiveTab("basic");
    setDraft({
      name: asset.name,
      type: asset.type,
      capacity: String(asset.capacity),
      ownerPartnerId: asset.ownerPartnerId ?? "",
      status: apiAssetStatus(asset.status),

      licensePlate: asset.licensePlate ?? "",
      make: asset.make ?? "",
      model: asset.model ?? "",
      yearOfManufacture: asset.yearOfManufacture ? String(asset.yearOfManufacture) : "",
      vehicleType: asset.vehicleType ?? "HORSEBOX",
      overallLengthM: asset.overallLengthM != null ? String(asset.overallLengthM) : "",
      overallWidthM: asset.overallWidthM != null ? String(asset.overallWidthM) : "",
      overallHeightM: asset.overallHeightM != null ? String(asset.overallHeightM) : "",
      curbWeightKg: asset.curbWeightKg != null ? String(asset.curbWeightKg) : "",
      gvwrKg: asset.gvwrKg != null ? String(asset.gvwrKg) : "",
      maxPayloadKg: asset.maxPayloadKg != null ? String(asset.maxPayloadKg) : "",
      axleCount: asset.axleCount != null ? String(asset.axleCount) : "2",
      maxAxleLoadKg: asset.maxAxleLoadKg != null ? String(asset.maxAxleLoadKg) : "",
      horseCapacity: asset.horseCapacity != null ? String(asset.horseCapacity) : String(asset.capacity),
      horseCompartments: asset.horseCompartments != null ? String(asset.horseCompartments) : "",
      maxHorseWeightKg: asset.maxHorseWeightKg != null ? String(asset.maxHorseWeightKg) : "",
      hasVentilation: asset.hasVentilation ?? true,
      hasTrailer: asset.hasTrailer ?? false,
      trailerConfigStatus: asset.trailerConfigStatus ?? "NONE",
      tractorLengthM: asset.tractorLengthM != null ? String(asset.tractorLengthM) : "",
      trailerLengthM: asset.trailerLengthM != null ? String(asset.trailerLengthM) : "",
      technicalNotes: asset.technicalNotes ?? "",
    });
  };

  const saveAsset = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;

    // Frontend validations
    const length = draft.overallLengthM ? parseFloat(draft.overallLengthM) : null;
    const width = draft.overallWidthM ? parseFloat(draft.overallWidthM) : null;
    const height = draft.overallHeightM ? parseFloat(draft.overallHeightM) : null;
    const curb = draft.curbWeightKg ? parseFloat(draft.curbWeightKg) : null;
    const gvwr = draft.gvwrKg ? parseFloat(draft.gvwrKg) : null;
    const payloadVal = draft.maxPayloadKg ? parseFloat(draft.maxPayloadKg) : null;
    const axles = draft.axleCount ? parseInt(draft.axleCount, 10) : null;

    if (length !== null && (length <= 0 || length > 40)) {
      toast({ title: "Chiều dài không hợp lệ", description: "Chiều dài phải > 0 và <= 40 mét", variant: "destructive" });
      return;
    }
    if (width !== null && (width <= 0 || width > 6)) {
      toast({ title: "Chiều rộng không hợp lệ", description: "Chiều rộng phải > 0 và <= 6 mét", variant: "destructive" });
      return;
    }
    if (height !== null && (height <= 0 || height > 6)) {
      toast({ title: "Chiều cao không hợp lệ", description: "Chiều cao phải > 0 và <= 6 mét", variant: "destructive" });
      return;
    }
    if (curb !== null && curb <= 0) {
      toast({ title: "Trọng lượng không hợp lệ", description: "Trọng lượng xe không tải phải > 0", variant: "destructive" });
      return;
    }
    if (gvwr !== null && gvwr <= 0) {
      toast({ title: "GVWR không hợp lệ", description: "Tổng trọng lượng cho phép (GVWR) phải > 0", variant: "destructive" });
      return;
    }
    if (payloadVal !== null && gvwr !== null && payloadVal > gvwr) {
      toast({
        title: "Tải trọng vượt quá GVWR",
        description: "Tải trọng hàng hóa tối đa (Maximum Payload) không thể lớn hơn Tổng trọng lượng xe cho phép (GVWR)",
        variant: "destructive"
      });
      return;
    }
    if (axles !== null && axles <= 0) {
      toast({ title: "Số trục không hợp lệ", description: "Số trục xe phải là số nguyên dương", variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: draft.name.trim(),
        type: draft.type.trim().toUpperCase(),
        capacity: Number(draft.capacity),
        ownerPartnerId: draft.ownerPartnerId.trim() || null,
        status: draft.status,

        licensePlate: draft.licensePlate.trim() || null,
        make: draft.make.trim() || null,
        model: draft.model.trim() || null,
        yearOfManufacture: draft.yearOfManufacture ? parseInt(draft.yearOfManufacture, 10) : null,
        vehicleType: draft.vehicleType.trim() || "HORSEBOX",
        overallLengthM: length,
        overallWidthM: width,
        overallHeightM: height,
        curbWeightKg: curb,
        gvwrKg: gvwr,
        maxPayloadKg: payloadVal,
        axleCount: axles,
        maxAxleLoadKg: draft.maxAxleLoadKg ? parseFloat(draft.maxAxleLoadKg) : null,
        horseCapacity: draft.horseCapacity ? parseInt(draft.horseCapacity, 10) : Number(draft.capacity),
        horseCompartments: draft.horseCompartments ? parseInt(draft.horseCompartments, 10) : null,
        maxHorseWeightKg: draft.maxHorseWeightKg ? parseFloat(draft.maxHorseWeightKg) : null,
        hasVentilation: draft.hasVentilation,
        hasTrailer: draft.hasTrailer,
        trailerConfigStatus: draft.trailerConfigStatus.trim() || "NONE",
        tractorLengthM: draft.tractorLengthM ? parseFloat(draft.tractorLengthM) : null,
        trailerLengthM: draft.trailerLengthM ? parseFloat(draft.trailerLengthM) : null,
        technicalNotes: draft.technicalNotes.trim() || null,
      };

      if (!payload.name || !payload.type || !Number.isInteger(payload.capacity) || payload.capacity < 1) {
        throw new Error("Tên, loại và sức chứa phải hợp lệ; sức chứa tối thiểu là 1 ngựa.");
      }

      if (editingId) {
        await apiPut(`/transport-assets/${editingId}`, payload);
      } else {
        await apiPost("/transport-assets", payload);
      }

      toast({
        title: editingId ? "Đã cập nhật hồ sơ phương tiện" : "Đã thêm phương tiện mới",
        description: "Hệ thống đã tự động đánh giá mức độ sẵn sàng cho định tuyến đường bộ (Phase 1).",
      });

      setDraft(null);
      setEditingId(null);
      await load();
    } catch (cause) {
      toast({
        title: "Không thể lưu phương tiện",
        description: cause instanceof Error ? cause.message : "Vui lòng kiểm tra lại thông số nhập vào.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const deleteAsset = async (asset: TransportAsset) => {
    if (!window.confirm(`Xóa phương tiện "${asset.name}"? Phương tiện đang được phân công không thể xóa.`)) return;
    try {
      await apiDelete(`/transport-assets/${asset.assetId}`);
      toast({ title: "Đã xóa phương tiện" });
      await load();
    } catch (cause) {
      toast({
        title: "Không thể xóa phương tiện",
        description: cause instanceof Error ? cause.message : "Vui lòng thử lại.",
        variant: "destructive",
      });
    }
  };

  // Lọc phương tiện
  const filteredAssets = assets.filter((a) => {
    let matchesQuality = qualityFilter === "ALL" || a.dataQualityStatus === qualityFilter;
    if (qualityFilter === "INCOMPLETE") {
      matchesQuality = a.dataQualityStatus === "INCOMPLETE" || !a.dataQualityStatus;
    }
    const matchesType = typeFilter === "ALL" || a.type === typeFilter;
    return matchesQuality && matchesType;
  });

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Đội xe & Hồ sơ phương tiện"
        description="Quản lý thông số kỹ thuật, kích thước, tải trọng, số trục và cấu hình chuyên dụng phục vụ định tuyến đường bộ"
        icon={<PackageCheck className="h-5 w-5 text-primary" />}
        actions={
          <Button onClick={startCreate} className="gap-2">
            <Plus className="h-4 w-4" /> Thêm phương tiện mới
          </Button>
        }
      />

      {/* THANH BỘ LỌC CHẤT LƯỢNG HỒ SƠ */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5 mr-2">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Chuẩn dữ liệu định tuyến:
          </span>
          <Button
            size="sm"
            variant={qualityFilter === "ALL" ? "default" : "outline"}
            onClick={() => setQualityFilter("ALL")}
            className="h-7 text-xs"
          >
            Tất cả ({assets.length})
          </Button>
          <Button
            size="sm"
            variant={qualityFilter === "READY_FOR_ROUTING" ? "default" : "outline"}
            onClick={() => setQualityFilter("READY_FOR_ROUTING")}
            className="h-7 text-xs text-emerald-400 gap-1"
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Chuẩn định tuyến ({assets.filter(a => a.dataQualityStatus === "READY_FOR_ROUTING").length})
          </Button>
          <Button
            size="sm"
            variant={qualityFilter === "INCOMPLETE" ? "default" : "outline"}
            onClick={() => setQualityFilter("INCOMPLETE")}
            className="h-7 text-xs text-amber-400 gap-1"
          >
            <AlertTriangle className="h-3.5 w-3.5" /> Chưa đủ thông số ({assets.filter(a => a.dataQualityStatus === "INCOMPLETE" || !a.dataQualityStatus).length})
          </Button>
          <Button
            size="sm"
            variant={qualityFilter === "NEEDS_VERIFICATION" ? "default" : "outline"}
            onClick={() => setQualityFilter("NEEDS_VERIFICATION")}
            className="h-7 text-xs text-purple-400 gap-1"
          >
            <HelpCircle className="h-3.5 w-3.5" /> Cần xác minh moóc ({assets.filter(a => a.dataQualityStatus === "NEEDS_VERIFICATION").length})
          </Button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">Loại:</span>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="flex h-7 rounded border border-input bg-background px-2 text-xs"
          >
            <option value="ALL">Tất cả loại</option>
            <option value="TRUCK">Xe tải / Xe thùng (TRUCK)</option>
            <option value="AIR_CONTAINER">Container hàng không</option>
            <option value="FLIGHT_SLOT">Khoang bay</option>
          </select>
        </div>
      </div>

      {/* FORM THÊM / SỬA HỒ SƠ PHƯƠNG TIỆN */}
      {draft && (
        <Card className="border-primary/40 bg-card">
          <CardHeader className="pb-3 border-b border-border">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Truck className="h-5 w-5 text-primary" />
                {editingId ? "Cập nhật hồ sơ kỹ thuật phương tiện" : "Thêm mới phương tiện vào đội xe"}
              </CardTitle>
              <Button type="button" size="icon" variant="ghost" onClick={() => setDraft(null)} aria-label="Đóng biểu mẫu">
                <X className="h-4 w-4" />
              </Button>
            </div>
            <CardDescription className="text-xs">
              Chuẩn hóa thông số kích thước thực tế, tổng trọng tải và cấu hình khoang ngựa phục vụ tính toán định tuyến an toàn.
            </CardDescription>

            {/* TAB SELECTION TRONG FORM */}
            <div className="flex gap-2 pt-3">
              <Button
                type="button"
                size="sm"
                variant={activeTab === "basic" ? "default" : "outline"}
                onClick={() => setActiveTab("basic")}
                className="h-8 text-xs"
              >
                1. Thông tin cơ bản & Định danh
              </Button>
              <Button
                type="button"
                size="sm"
                variant={activeTab === "dimensions" ? "default" : "outline"}
                onClick={() => setActiveTab("dimensions")}
                className="h-8 text-xs"
              >
                2. Kích thước & Trọng lượng
              </Button>
              <Button
                type="button"
                size="sm"
                variant={activeTab === "horse_trailer" ? "default" : "outline"}
                onClick={() => setActiveTab("horse_trailer")}
                className="h-8 text-xs"
              >
                3. Chuyên dụng ngựa & Rơ-moóc
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            <form onSubmit={(event) => void saveAsset(event)} className="space-y-4">
              {/* TAB 1: THÔNG TIN CƠ BẢN */}
              {activeTab === "basic" && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="asset-name" className="text-xs font-semibold">Tên phương tiện *</Label>
                    <Input id="asset-name" required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Ví dụ: Xe chuyên dụng chở ngựa 501" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="asset-license-plate" className="text-xs font-semibold">Biển số đăng ký *</Label>
                    <Input id="asset-license-plate" maxLength={50} value={draft.licensePlate} onChange={(e) => setDraft({ ...draft, licensePlate: e.target.value })} placeholder="51D-892.44" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="asset-type" className="text-xs font-semibold">Phân loại tài sản *</Label>
                    <select id="asset-type" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })} className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-xs">
                      <option value="TRUCK">Xe tải / Xe chở ngựa đường bộ (TRUCK)</option>
                      <option value="AIR_CONTAINER">Container chuồng bay chuyên dụng (AIR_CONTAINER)</option>
                      <option value="FLIGHT_SLOT">Khoang vận tải hàng không (FLIGHT_SLOT)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="asset-make" className="text-xs font-semibold">Hãng sản xuất / Make</Label>
                    <Input id="asset-make" maxLength={100} value={draft.make} onChange={(e) => setDraft({ ...draft, make: e.target.value })} placeholder="Hino, Mercedes-Benz, Scania, DAF..." />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="asset-model" className="text-xs font-semibold">Dòng xe / Model</Label>
                    <Input id="asset-model" maxLength={100} value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} placeholder="500 Series, Actros 2645..." />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="asset-year" className="text-xs font-semibold">Năm sản xuất</Label>
                    <Input id="asset-year" type="number" min={1990} max={2030} value={draft.yearOfManufacture} onChange={(e) => setDraft({ ...draft, yearOfManufacture: e.target.value })} placeholder="2022" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="asset-capacity" className="text-xs font-semibold">Sức chứa ngựa (con) *</Label>
                    <Input id="asset-capacity" required type="number" min={1} max={20} value={draft.capacity} onChange={(e) => setDraft({ ...draft, capacity: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="asset-status" className="text-xs font-semibold">Trạng thái vận hành *</Label>
                    <select id="asset-status" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })} className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-xs">
                      <option value="AVAILABLE">Sẵn sàng sử dụng (AVAILABLE)</option>
                      <option value="IN_USE">Đang vận hành (IN_USE)</option>
                      <option value="MAINTENANCE">Đang bảo trì kỹ thuật (MAINTENANCE)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="asset-partner" className="text-xs font-semibold">Mã đối tác sở hữu (tùy chọn)</Label>
                    <Input id="asset-partner" value={draft.ownerPartnerId} onChange={(e) => setDraft({ ...draft, ownerPartnerId: e.target.value })} placeholder="UUID đối tác logistics liên kết" />
                  </div>
                </div>
              )}

              {/* TAB 2: KÍCH THƯỚC & TRỌNG LƯỢNG */}
              {activeTab === "dimensions" && (
                <div className="space-y-4">
                  <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs text-muted-foreground flex items-center gap-2">
                    <Info className="h-4 w-4 text-primary shrink-0" />
                    <span>Lưu kích thước thực tế của toàn bộ tổ hợp xe khi tham gia giao thông. Trọng lượng tính bằng kg.</span>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="asset-length" className="text-xs font-semibold">Chiều dài toàn bộ (m) *</Label>
                      <Input id="asset-length" type="number" step="0.01" min={0} placeholder="Ví dụ: 10.20" value={draft.overallLengthM} onChange={(e) => setDraft({ ...draft, overallLengthM: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="asset-width" className="text-xs font-semibold">Chiều rộng toàn bộ (m) *</Label>
                      <Input id="asset-width" type="number" step="0.01" min={0} placeholder="Ví dụ: 2.50" value={draft.overallWidthM} onChange={(e) => setDraft({ ...draft, overallWidthM: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="asset-height" className="text-xs font-semibold">Chiều cao toàn bộ (m) *</Label>
                      <Input id="asset-height" type="number" step="0.01" min={0} placeholder="Ví dụ: 3.85" value={draft.overallHeightM} onChange={(e) => setDraft({ ...draft, overallHeightM: e.target.value })} />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="asset-curb-weight" className="text-xs font-semibold">Trọng lượng xe không tải (kg)</Label>
                      <Input id="asset-curb-weight" type="number" step="10" min={0} placeholder="Ví dụ: 8500" value={draft.curbWeightKg} onChange={(e) => setDraft({ ...draft, curbWeightKg: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="asset-gvwr" className="text-xs font-semibold">Tổng trọng lượng cho phép - GVWR (kg) *</Label>
                      <Input id="asset-gvwr" type="number" step="10" min={0} placeholder="Ví dụ: 18000" value={draft.gvwrKg} onChange={(e) => setDraft({ ...draft, gvwrKg: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="asset-payload" className="text-xs font-semibold">Tải trọng tối đa - Max Payload (kg)</Label>
                      <Input id="asset-payload" type="number" step="10" min={0} placeholder="Ví dụ: 9500" value={draft.maxPayloadKg} onChange={(e) => setDraft({ ...draft, maxPayloadKg: e.target.value })} />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="asset-axles" className="text-xs font-semibold">Số trục xe (Axle Count) *</Label>
                      <Input id="asset-axles" type="number" min={1} max={10} value={draft.axleCount} onChange={(e) => setDraft({ ...draft, axleCount: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="asset-axle-load" className="text-xs font-semibold">Tải trọng trục tối đa (kg)</Label>
                      <Input id="asset-axle-load" type="number" step="10" min={0} placeholder="Ví dụ: 10000" value={draft.maxAxleLoadKg} onChange={(e) => setDraft({ ...draft, maxAxleLoadKg: e.target.value })} />
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: CHUYÊN DỤNG NGỰA & RƠ-MOÓC */}
              {activeTab === "horse_trailer" && (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="asset-horse-cap" className="text-xs font-semibold">Số ngựa tối đa cấu hình</Label>
                      <Input id="asset-horse-cap" type="number" min={1} value={draft.horseCapacity} onChange={(e) => setDraft({ ...draft, horseCapacity: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="asset-compartments" className="text-xs font-semibold">Số khoang chứa ngựa riêng biệt</Label>
                      <Input id="asset-compartments" type="number" min={1} placeholder="Ví dụ: 2 khoang" value={draft.horseCompartments} onChange={(e) => setDraft({ ...draft, horseCompartments: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="asset-max-horse-weight" className="text-xs font-semibold">Tải trọng ngựa tối đa (kg)</Label>
                      <Input id="asset-max-horse-weight" type="number" step="10" min={0} placeholder="Ví dụ: 1600" value={draft.maxHorseWeightKg} onChange={(e) => setDraft({ ...draft, maxHorseWeightKg: e.target.value })} />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="flex items-center gap-2 pt-2">
                      <input
                        type="checkbox"
                        id="asset-ventilation"
                        checked={draft.hasVentilation}
                        onChange={(e) => setDraft({ ...draft, hasVentilation: e.target.checked })}
                        className="h-4 w-4 rounded border-input"
                      />
                      <Label htmlFor="asset-ventilation" className="text-xs font-semibold cursor-pointer">
                        Có hệ thống quạt thông gió chủ động cho khoang ngựa
                      </Label>
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      <input
                        type="checkbox"
                        id="asset-has-trailer"
                        checked={draft.hasTrailer}
                        onChange={(e) => setDraft({ ...draft, hasTrailer: e.target.checked, trailerConfigStatus: e.target.checked ? "ATTACHED" : "NONE" })}
                        className="h-4 w-4 rounded border-input"
                      />
                      <Label htmlFor="asset-has-trailer" className="text-xs font-semibold cursor-pointer">
                        Phương tiện có cấu hình kéo rơ-moóc / xe rơ-moóc
                      </Label>
                    </div>
                  </div>

                  {draft.hasTrailer && (
                    <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-950/10 grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label htmlFor="asset-trailer-status" className="text-xs font-semibold">Trạng thái cấu hình moóc</Label>
                        <select
                          id="asset-trailer-status"
                          value={draft.trailerConfigStatus}
                          onChange={(e) => setDraft({ ...draft, trailerConfigStatus: e.target.value })}
                          className="flex h-8 w-full rounded border border-input bg-background px-2 text-xs"
                        >
                          <option value="ATTACHED">Đang kết nối moóc (ATTACHED)</option>
                          <option value="DETACHED">Đã tháo rời moóc (DETACHED)</option>
                          <option value="NEEDS_VERIFICATION">Chưa kiểm định cấu hình moóc</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="asset-tractor-len" className="text-xs font-semibold">Chiều dài riêng đầu kéo (m)</Label>
                        <Input id="asset-tractor-len" type="number" step="0.01" min={0} placeholder="Ví dụ: 6.80" value={draft.tractorLengthM} onChange={(e) => setDraft({ ...draft, tractorLengthM: e.target.value })} className="h-8 text-xs" />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="asset-trailer-len" className="text-xs font-semibold">Chiều dài riêng rơ-moóc (m)</Label>
                        <Input id="asset-trailer-len" type="number" step="0.01" min={0} placeholder="Ví dụ: 7.20" value={draft.trailerLengthM} onChange={(e) => setDraft({ ...draft, trailerLengthM: e.target.value })} className="h-8 text-xs" />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="asset-tech-notes" className="text-xs font-semibold">Ghi chú kỹ thuật & kiểm định</Label>
                    <Input id="asset-tech-notes" maxLength={500} value={draft.technicalNotes} onChange={(e) => setDraft({ ...draft, technicalNotes: e.target.value })} placeholder="Thông số giảm xóc bóng hơi, camera khoang, tiêu chuẩn FEIF..." />
                  </div>
                </div>
              )}

              {/* NÚT THAO TÁC FORM */}
              <div className="flex items-center justify-between pt-3 border-t border-border">
                <div className="text-xs text-muted-foreground">
                  * Các thông số kích thước và trọng lượng là bắt buộc để xe đạt chuẩn định tuyến (READY_FOR_ROUTING).
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setDraft(null)}>Hủy</Button>
                  <Button type="submit" size="sm" disabled={saving}>
                    {saving ? "Đang lưu…" : editingId ? "Lưu thay đổi hồ sơ" : "Lưu phương tiện"}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* DANH SÁCH THẺ PHƯƠNG TIỆN */}
      {filteredAssets.length === 0 ? (
        <EmptyState icon={<PackageCheck className="h-6 w-6" />} title="Không tìm thấy phương tiện" description="Thử đổi bộ lọc hoặc thêm phương tiện mới." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredAssets.map((asset) => {
            const Icon = asset.type === "AIR_CONTAINER" ? Container : asset.type === "FLIGHT_SLOT" ? Plane : Truck;
            const isReady = asset.dataQualityStatus === "READY_FOR_ROUTING";
            const isNeedVerify = asset.dataQualityStatus === "NEEDS_VERIFICATION";

            return (
              <Card key={asset.assetId} className="transition-all hover:shadow-md border-border flex flex-col justify-between">
                <CardContent className="p-4 space-y-3">
                  {/* Header thẻ */}
                  <div className="flex items-start justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <StatusBadge status={assetStatusLabel(asset.status)} />
                      {isReady ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-950/40 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                          <ShieldCheck className="h-3 w-3" /> Chuẩn định tuyến
                        </span>
                      ) : isNeedVerify ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-purple-400 bg-purple-950/40 border border-purple-500/30 px-1.5 py-0.5 rounded">
                          <HelpCircle className="h-3 w-3" /> Cần xác minh moóc
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-400 bg-amber-950/40 border border-amber-500/30 px-1.5 py-0.5 rounded">
                          <AlertTriangle className="h-3 w-3" /> Chưa đủ thông số
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Tên & Biển số xe */}
                  <div>
                    <h3 className="text-sm font-bold tracking-tight text-foreground">{asset.name}</h3>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                      {asset.licensePlate && (
                        <span className="font-mono font-semibold text-foreground bg-muted px-1 rounded">
                          {asset.licensePlate}
                        </span>
                      )}
                      <span>{[asset.make, asset.model, asset.yearOfManufacture].filter(Boolean).join(" · ") || asset.type}</span>
                    </div>
                  </div>

                  {/* Khối thông số kỹ thuật (Giai đoạn 1) */}
                  <div className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Kích thước (DxRxC):</span>
                      <span className="font-medium font-mono text-foreground">
                        {asset.overallLengthM && asset.overallWidthM && asset.overallHeightM
                          ? `${Number(asset.overallLengthM).toFixed(2)} x ${Number(asset.overallWidthM).toFixed(2)} x ${Number(asset.overallHeightM).toFixed(2)} m`
                          : "—"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Trọng lượng / GVWR:</span>
                      <span className="font-medium font-mono text-foreground">
                        {asset.gvwrKg ? `${Math.round(asset.gvwrKg)} kg` : "—"}
                        {asset.curbWeightKg ? ` (bản thân ${Math.round(asset.curbWeightKg)} kg)` : ""}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Số trục / Tải trọng trục:</span>
                      <span className="font-medium text-foreground">
                        {asset.axleCount ? `${asset.axleCount} trục` : "—"}
                        {asset.maxAxleLoadKg ? ` · max ${Math.round(asset.maxAxleLoadKg)} kg/trục` : ""}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Khoang ngựa / Thông gió:</span>
                      <span className="font-medium text-foreground">
                        {asset.capacity} ngựa
                        {asset.horseCompartments ? ` (${asset.horseCompartments} khoang)` : ""}
                        {asset.hasVentilation ? " · Có quạt gió" : ""}
                      </span>
                    </div>
                    {asset.hasTrailer && (
                      <div className="flex justify-between text-amber-400">
                        <span>Cấu hình rơ-moóc:</span>
                        <span className="font-semibold">{asset.trailerConfigStatus || "Có rơ-moóc"}</span>
                      </div>
                    )}
                  </div>

                  {/* Nút thao tác */}
                  <div className="flex items-center justify-between pt-2 border-t border-border">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedAssetForDetails(asset)}
                      className="h-7 text-xs gap-1 text-primary hover:text-primary/80"
                    >
                      <Eye className="h-3 w-3" /> Chi tiết kỹ thuật
                    </Button>
                    <div className="flex gap-1">
                      <Button variant="outline" size="sm" onClick={() => startEdit(asset)} className="h-7 text-xs gap-1">
                        <Pencil className="h-3 w-3" /> Sửa
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void deleteAsset(asset)} className="h-7 text-xs text-destructive hover:bg-destructive/10">
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* MODAL XEM CHI TIẾT KỸ THUẬT PHƯƠNG TIỆN */}
      {selectedAssetForDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <Card className="w-full max-w-2xl border-border bg-card shadow-2xl">
            <CardHeader className="flex flex-row items-start justify-between border-b border-border pb-3">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Truck className="h-5 w-5 text-primary" />
                  {selectedAssetForDetails.name}
                  <span className="font-mono text-sm font-normal text-muted-foreground">
                    ({selectedAssetForDetails.licensePlate || "Chưa có biển số"})
                  </span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Bảng thông số kỹ thuật chuẩn hóa cho hệ thống định tuyến xe chuyên dụng
                </CardDescription>
              </div>
              <Button type="button" size="icon" variant="ghost" onClick={() => setSelectedAssetForDetails(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 rounded border border-border bg-muted/20">
                  <p className="text-muted-foreground">Hãng sản xuất / Model</p>
                  <p className="font-semibold text-foreground text-sm mt-0.5">
                    {selectedAssetForDetails.make || "—"} {selectedAssetForDetails.model || ""}
                  </p>
                </div>
                <div className="p-2.5 rounded border border-border bg-muted/20">
                  <p className="text-muted-foreground">Năm sản xuất / Loại xe</p>
                  <p className="font-semibold text-foreground text-sm mt-0.5">
                    {selectedAssetForDetails.yearOfManufacture || "—"} · {selectedAssetForDetails.vehicleType || selectedAssetForDetails.type}
                  </p>
                </div>
                <div className="p-2.5 rounded border border-border bg-muted/20">
                  <p className="text-muted-foreground">Kích thước toàn bộ (DxRxC)</p>
                  <p className="font-semibold font-mono text-foreground text-sm mt-0.5">
                    {selectedAssetForDetails.overallLengthM ? `${Number(selectedAssetForDetails.overallLengthM).toFixed(2)}m` : "—"} x{" "}
                    {selectedAssetForDetails.overallWidthM ? `${Number(selectedAssetForDetails.overallWidthM).toFixed(2)}m` : "—"} x{" "}
                    {selectedAssetForDetails.overallHeightM ? `${Number(selectedAssetForDetails.overallHeightM).toFixed(2)}m` : "—"}
                  </p>
                </div>
                <div className="p-2.5 rounded border border-border bg-muted/20">
                  <p className="text-muted-foreground">Tổng trọng lượng toàn bộ (GVWR)</p>
                  <p className="font-semibold font-mono text-foreground text-sm mt-0.5">
                    {selectedAssetForDetails.gvwrKg ? `${Math.round(selectedAssetForDetails.gvwrKg).toLocaleString("vi-VN")} kg` : "—"}
                  </p>
                </div>
                <div className="p-2.5 rounded border border-border bg-muted/20">
                  <p className="text-muted-foreground">Trọng lượng xe không tải (Curb Weight)</p>
                  <p className="font-semibold font-mono text-foreground text-sm mt-0.5">
                    {selectedAssetForDetails.curbWeightKg ? `${Math.round(selectedAssetForDetails.curbWeightKg).toLocaleString("vi-VN")} kg` : "—"}
                  </p>
                </div>
                <div className="p-2.5 rounded border border-border bg-muted/20">
                  <p className="text-muted-foreground">Tải trọng tối đa (Maximum Payload)</p>
                  <p className="font-semibold font-mono text-foreground text-sm mt-0.5">
                    {selectedAssetForDetails.maxPayloadKg ? `${Math.round(selectedAssetForDetails.maxPayloadKg).toLocaleString("vi-VN")} kg` : "—"}
                  </p>
                </div>
                <div className="p-2.5 rounded border border-border bg-muted/20">
                  <p className="text-muted-foreground">Số trục xe / Tải trọng trục</p>
                  <p className="font-semibold text-foreground text-sm mt-0.5">
                    {selectedAssetForDetails.axleCount ? `${selectedAssetForDetails.axleCount} trục` : "—"}
                    {selectedAssetForDetails.maxAxleLoadKg ? ` (max ${Math.round(selectedAssetForDetails.maxAxleLoadKg)} kg)` : ""}
                  </p>
                </div>
                <div className="p-2.5 rounded border border-border bg-muted/20">
                  <p className="text-muted-foreground">Sức chứa / Khoang ngựa</p>
                  <p className="font-semibold text-foreground text-sm mt-0.5">
                    {selectedAssetForDetails.capacity} con ({selectedAssetForDetails.horseCompartments || selectedAssetForDetails.capacity} khoang)
                  </p>
                </div>
                <div className="p-2.5 rounded border border-border bg-muted/20">
                  <p className="text-muted-foreground">Cấu hình rơ-moóc</p>
                  <p className="font-semibold text-foreground text-sm mt-0.5">
                    {selectedAssetForDetails.hasTrailer
                      ? `Có rơ-moóc (${selectedAssetForDetails.trailerConfigStatus || "ATTACHED"})`
                      : "Không có rơ-moóc (Xe liền khối)"}
                  </p>
                </div>
              </div>

              {selectedAssetForDetails.hasTrailer && (
                <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-950/20 space-y-1 text-xs">
                  <p className="font-bold text-amber-400">Cấu hình xe có rơ-moóc:</p>
                  <p className="text-foreground">Trạng thái: {selectedAssetForDetails.trailerConfigStatus || "ATTACHED"}</p>
                  <p className="text-muted-foreground">
                    Đầu kéo: {selectedAssetForDetails.tractorLengthM ? `${selectedAssetForDetails.tractorLengthM}m` : "Chưa nhập"} · Moóc:{" "}
                    {selectedAssetForDetails.trailerLengthM ? `${selectedAssetForDetails.trailerLengthM}m` : "Chưa nhập"}
                  </p>
                </div>
              )}

              {selectedAssetForDetails.technicalNotes && (
                <div className="p-3 rounded-lg border border-border bg-muted/30 text-xs space-y-1">
                  <p className="font-bold text-muted-foreground">Ghi chú kỹ thuật bổ sung:</p>
                  <p className="text-foreground">{selectedAssetForDetails.technicalNotes}</p>
                </div>
              )}

              <div className="flex justify-end pt-2 border-t border-border">
                <Button size="sm" onClick={() => setSelectedAssetForDetails(null)}>Đóng</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function apiAssetStatus(status: string): string {
  const normalized = status.trim().toLowerCase();
  if (normalized === "san sang su dung" || normalized === "available") return "AVAILABLE";
  if (normalized === "dang van hanh" || normalized === "in_use") return "IN_USE";
  if (normalized === "bao tri" || normalized === "maintenance") return "MAINTENANCE";
  return status;
}
