"use client";

import { useState, useMemo } from "react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Sparkles, Truck, Plane, MapPin, Navigation, ArrowRight,
  ShieldCheck, Clock, CheckCircle2, ChevronDown, ChevronUp, AlertCircle
} from "lucide-react";
import {
  planAutoJourney,
  evaluateMultimodalOptions,
  applyAutoJourneyToPlan,
  type SystemLocationRef,
  type AutoJourneyResult,
  type RouteOption,
  type MultiOptionJourneyPlan,
} from "@/lib/auto-journey-planner";
import { useToast } from "@/hooks/use-toast";
import { LocationCombobox, type LocationOption } from "@/components/ui/location-combobox";

interface AutoRoutePlanningCardProps {
  planId: string;
  catalogLocations: SystemLocationRef[];
  initialOriginId?: string | null;
  initialDestinationId?: string | null;
  onApplied?: () => void;
  canEdit?: boolean;
}

export function AutoRoutePlanningCard({
  planId,
  catalogLocations,
  initialOriginId,
  initialDestinationId,
  onApplied,
  canEdit = true,
}: AutoRoutePlanningCardProps) {
  const { toast } = useToast();

  const [originId, setOriginId] = useState<string>(initialOriginId || "");
  const [destinationId, setDestinationId] = useState<string>(initialDestinationId || "");
  const [calculatedJourney, setCalculatedJourney] = useState<AutoJourneyResult | null>(null);
  const [multiOptionPlan, setMultiOptionPlan] = useState<MultiOptionJourneyPlan | null>(null);
  const [selectedOptionId, setSelectedOptionId] = useState<string>("");
  const [showDirections, setShowDirections] = useState<boolean>(false);
  const [applying, setApplying] = useState<boolean>(false);
  const [progressMsg, setProgressMsg] = useState<string>("");

  const selectedOrigin = useMemo(
    () => catalogLocations.find((l) => l.locationId === originId) || null,
    [catalogLocations, originId]
  );

  const selectedDestination = useMemo(
    () => catalogLocations.find((l) => l.locationId === destinationId) || null,
    [catalogLocations, destinationId]
  );

  const handleCalculate = () => {
    if (!selectedOrigin || !selectedDestination) {
      toast({
        title: "Chưa chọn điểm đi và điểm đến",
        description: "Vui lòng chọn cả điểm xuất phát và điểm đích để hệ thống tính toán.",
        variant: "destructive",
      });
      return;
    }

    if (selectedOrigin.locationId === selectedDestination.locationId) {
      toast({
        title: "Điểm đi và điểm đến trùng nhau",
        description: "Vui lòng chọn hai địa điểm khác nhau.",
        variant: "destructive",
      });
      return;
    }

    const plan = evaluateMultimodalOptions(selectedOrigin, selectedDestination, catalogLocations);
    setMultiOptionPlan(plan);

    if (plan.isFeasible === false || !plan.recommendedOption) {
      setSelectedOptionId("");
      setCalculatedJourney(null);
      toast({
        title: "Không có tuyến khả thi",
        description: plan.infeasibleReason || "Không tìm thấy phương án vận chuyển hợp lệ.",
        variant: "destructive",
      });
      return;
    }

    const recommended = plan.recommendedOption;
    setSelectedOptionId(recommended.optionId);
    setCalculatedJourney(recommended.journey);
    toast({
      title: `Đã đề xuất ${plan.options.length} phương án lộ trình tối ưu`,
      description: `Phương án 1 (Khuyến nghị): ${recommended.title}`,
    });
  };

  const handleSelectOption = (option: RouteOption) => {
    setSelectedOptionId(option.optionId);
    setCalculatedJourney(option.journey);
  };

  const handleApply = async () => {
    if (!calculatedJourney) return;
    setApplying(true);
    setProgressMsg("Đang đồng bộ chặng và điểm dừng...");

    try {
      await applyAutoJourneyToPlan(planId, calculatedJourney, (msg) => {
        setProgressMsg(msg);
      });
      toast({
        title: "Đã áp dụng lộ trình vào kế hoạch!",
        description: "Các chặng vận chuyển, điểm dừng trung gian và chỉ dẫn đường bộ đã được lưu thành công.",
      });
      onApplied?.();
    } catch (err: any) {
      toast({
        title: "Không thể lưu lộ trình",
        description: err?.message || "Vui lòng thử lại sau.",
        variant: "destructive",
      });
    } finally {
      setApplying(false);
      setProgressMsg("");
    }
  };

  return (
    <Card className="border-primary/50 shadow-sm bg-gradient-to-br from-card to-primary/5">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              Lập Lộ Trình Tự Động (Đường bộ & Hàng không)
            </CardTitle>
            <CardDescription className="text-xs">
              Điều phối viên chỉ cần chọn Điểm đi và Điểm đến — Hệ thống sẽ tự động phân bổ chặng bay/chặng bộ, tự chọn trạm kiểm dịch & điểm trung gian tối ưu nhất.
            </CardDescription>
          </div>
          {calculatedJourney && (
            <Badge variant="outline" className="text-xs border-primary text-primary font-semibold">
              {calculatedJourney.isMultimodal ? "✈️ Đa phương thức (Bộ + Bay)" : "🚛 Đường bộ chuyên dụng"}
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* KHỐI CHỌN ĐIỂM ĐI & ĐIỂM ĐẾN ĐƠN GIẢN */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="auto-origin" className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
              <MapPin className="h-3.5 w-3.5 text-emerald-400" /> Điểm xuất phát (Điểm đi) *
            </Label>
            <LocationCombobox
              id="auto-origin"
              locations={catalogLocations as any}
              value={originId}
              onChange={(id) => {
                setOriginId(id);
                setCalculatedJourney(null);
                setMultiOptionPlan(null);
                setSelectedOptionId("");
              }}
              placeholder="— Tìm hoặc chọn điểm xuất phát —"
              disabled={!canEdit || applying}
              excludeLocationId={destinationId}
              getDisabledReason={(loc) => {
                if (loc.type === "QUARANTINE_CHECKPOINT") {
                  return "Trạm kiểm tra cửa khẩu không thể chọn làm điểm xuất phát lưu nuôi ngựa";
                }
                if (loc.status === "SUSPENDED_TEMPORARILY") {
                  return "Cơ sở đang tạm ngừng tiếp nhận";
                }
                if (loc.status === "PENDING_LOCATION_VERIFICATION") {
                  return "Địa điểm đang chờ xác minh tọa độ";
                }
                return undefined;
              }}
            />
          </div>

          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="auto-destination" className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
              <MapPin className="h-3.5 w-3.5 text-destructive" /> Điểm kết thúc (Điểm đến) *
            </Label>
            <LocationCombobox
              id="auto-destination"
              locations={catalogLocations as any}
              value={destinationId}
              onChange={(id) => {
                setDestinationId(id);
                setCalculatedJourney(null);
                setMultiOptionPlan(null);
                setSelectedOptionId("");
              }}
              placeholder="— Tìm hoặc chọn điểm đến —"
              disabled={!canEdit || applying}
              excludeLocationId={originId}
              getDisabledReason={(loc) => {
                if (loc.status === "SUSPENDED_TEMPORARILY") {
                  return "Cơ sở đang tạm ngừng tiếp nhận";
                }
                if (loc.status === "PENDING_LOCATION_VERIFICATION") {
                  return "Địa điểm đang chờ xác minh tọa độ";
                }
                return undefined;
              }}
            />
          </div>

          <div className="lg:col-span-1">
            <Button
              type="button"
              onClick={handleCalculate}
              disabled={!originId || !destinationId || applying || !canEdit}
              className="w-full h-9 text-xs gap-1.5 shadow-sm font-semibold"
            >
              <Sparkles className="h-3.5 w-3.5" /> Tính toán
            </Button>
          </div>
        </div>

        {/* CẢNH BÁO KHI TUYẾN KHÔNG KHẢ THI (TEST-REQ-ROUTE-06) */}
        {multiOptionPlan && multiOptionPlan.isFeasible === false && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3.5 space-y-1.5 animate-in fade-in-50 duration-200">
            <div className="flex items-center gap-2 text-destructive font-semibold text-sm">
              <AlertCircle className="h-4 w-4" />
              <span>Không có tuyến vận chuyển khả thi</span>
            </div>
            <p className="text-xs text-foreground/90 leading-relaxed">
              {multiOptionPlan.infeasibleReason}
            </p>
            <p className="text-[11px] text-muted-foreground pt-1 border-t border-destructive/20">
              Nguyên tắc EQUIDELI: Hệ thống tuyệt đối từ chối nối tuyến đường bộ giả qua biển và không vẽ đường chim bay trực tiếp qua đại dương khi không có hành lang bay chuyên cơ ngựa sống (live equine charter) được phê duyệt.
            </p>
          </div>
        )}

        {/* THẺ SO SÁNH 3 PHƯƠNG ÁN XẾP HẠNG CHO ĐIỀU PHỐI VIÊN */}
        {multiOptionPlan && multiOptionPlan.options.length > 0 && (
          <div className="rounded-lg border border-primary/40 bg-gradient-to-br from-card to-primary/5 p-3.5 space-y-2.5 animate-in fade-in-50 duration-200">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-primary" />
                Đề xuất {multiOptionPlan.options.length} phương án xếp hạng tối ưu (Nhấp vào thẻ để xem trước):
              </span>
              <span className="text-[11px] text-muted-foreground font-medium">
                Thuật toán tối ưu hóa chặng đường bộ (ROAD + AIR + ROAD)
              </span>
            </div>

            <div className="grid gap-2.5 md:grid-cols-3">
              {multiOptionPlan.options.map((opt) => {
                const isSelected = opt.optionId === selectedOptionId;
                const isRec = opt.badge === "RECOMMENDED";

                return (
                  <div
                    key={opt.optionId}
                    onClick={() => handleSelectOption(opt)}
                    className={cn(
                      "cursor-pointer rounded-lg border p-3 space-y-2 transition-all select-none text-xs flex flex-col justify-between",
                      isSelected
                        ? "border-primary bg-primary/10 shadow-md ring-2 ring-primary/40"
                        : "border-border/80 bg-card/80 hover:border-primary/50 hover:bg-muted/40",
                      isRec && !isSelected && "border-emerald-500/40 bg-emerald-500/5"
                    )}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1 flex-wrap">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-semibold px-1.5 py-0.5",
                            isRec
                              ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                              : opt.rank === 2
                              ? "bg-blue-500/15 text-blue-400 border-blue-500/30"
                              : "bg-slate-500/15 text-slate-400 border-slate-500/30"
                          )}
                        >
                          {opt.badgeLabel}
                        </Badge>
                        {isSelected && (
                          <span className="text-[10px] font-bold text-primary flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Đang chọn
                          </span>
                        )}
                      </div>

                      <p className="font-bold text-foreground text-[12px] leading-snug">
                        {opt.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {opt.description}
                      </p>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-border/50">
                      {/* Metric summary */}
                      <div className="grid grid-cols-2 gap-1 text-[11px] font-mono">
                        <div>
                          <span className="text-muted-foreground">Tổng: </span>
                          <span className="font-bold text-primary">{opt.totalDistanceKm} km</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Dự kiến: </span>
                          <span className="font-semibold text-foreground">{opt.totalDurationText}</span>
                        </div>
                      </div>

                      {opt.departureAirport && (
                        <div className="text-[10px] text-muted-foreground truncate" title={`${opt.departureAirport.name} ➔ ${opt.arrivalAirport?.name}`}>
                          ✈️ {opt.departureAirport.name} ➔ {opt.arrivalAirport?.name}
                        </div>
                      )}

                      <p className="text-[10px] text-muted-foreground/90 italic leading-normal border-t border-border/40 pt-1">
                        💡 {opt.rationale}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* KẾT QUẢ TÍNH TOÁN TỰ ĐỘNG */}
        {calculatedJourney && (
          <div className="rounded-lg border border-primary/30 bg-muted/20 p-3.5 space-y-3.5 animate-in fade-in-50 duration-200">
            {/* Tóm tắt tổng quan */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-foreground">Tổng lộ trình:</span>
                <span className="font-mono text-primary font-semibold">{calculatedJourney.totalDistanceKm} km</span>
                <span className="text-muted-foreground">·</span>
                <span className="text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3 w-3" /> Dự kiến {calculatedJourney.totalDurationText}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowDirections(!showDirections)}
                  className="h-7 text-xs gap-1 text-primary hover:text-primary/90"
                >
                  <Navigation className="h-3 w-3" />
                  {showDirections ? "Thu gọn chỉ dẫn" : "Xem chỉ dẫn Google Maps"}
                  {showDirections ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </Button>
                {canEdit && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleApply}
                    disabled={applying}
                    className="h-7 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {applying ? (progressMsg || "Đang lưu...") : "Áp dụng vào Kế hoạch"}
                  </Button>
                )}
              </div>
            </div>

            {/* Các chặng di chuyển tự động chia nhỏ */}
            <div className="grid gap-2.5 sm:grid-cols-3">
              {calculatedJourney.legs.map((leg) => {
                const isAir = leg.transportMode === "AIR";
                const Icon = isAir ? Plane : Truck;

                return (
                  <div
                    key={leg.sequenceNo}
                    className="rounded border border-border bg-card p-2.5 space-y-1.5 text-xs shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-foreground flex items-center gap-1.5">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px]">
                          {leg.sequenceNo}
                        </span>
                        Chặng {leg.sequenceNo}: {isAir ? "Hàng không" : "Đường bộ"}
                      </span>
                      <Icon className={`h-3.5 w-3.5 ${isAir ? "text-sky-400" : "text-amber-400"}`} />
                    </div>

                    <div className="text-[11px] text-muted-foreground space-y-0.5">
                      <p className="truncate text-foreground font-medium">
                        {leg.origin.name} → {leg.destination.name}
                      </p>
                      <p className="font-mono text-primary font-semibold">
                        {leg.distanceKm} km · {leg.durationText}
                      </p>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {isAir ? `Chuyến bay: ${leg.flightNumber || "Chuyên cơ"}` : leg.vehicleName || "Xe tải chuyên dụng"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Danh sách các điểm dừng / mốc trung gian tự động chọn */}
            <div className="rounded border border-border/80 bg-background/60 p-2.5 space-y-1.5 text-xs">
              <span className="font-semibold text-foreground flex items-center gap-1.5 text-[11px]">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Các điểm dừng trung gian tối ưu được hệ thống tự chọn:
              </span>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {calculatedJourney.stops.map((stop, sIdx) => (
                  <div
                    key={stop.sequenceNo}
                    className="inline-flex items-center gap-1 rounded bg-muted/60 px-2 py-0.5 text-[11px] text-foreground border border-border/60"
                  >
                    <span className="font-bold text-primary">{stop.sequenceNo}.</span>
                    <span>{stop.stopName}</span>
                    {sIdx < calculatedJourney.stops.length - 1 && (
                      <ArrowRight className="h-2.5 w-2.5 text-muted-foreground ml-1" />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* CHỈ DẪN LÁI XE CHI TIẾT TỪNG BƯỚC NHƯ GOOGLE MAPS */}
            {showDirections && (
              <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between border-b border-border pb-1.5">
                  <span className="font-bold text-foreground flex items-center gap-1.5">
                    <Navigation className="h-3.5 w-3.5 text-primary" />
                    Chỉ dẫn lộ trình chi tiết cho tài xế (Google Maps Style Driving Steps):
                  </span>
                  <span className="text-[10px] text-muted-foreground">Phục vụ tài xế điều hướng</span>
                </div>

                <div className="space-y-3 pt-1">
                  {calculatedJourney.legs
                    .filter((leg) => leg.transportMode === "ROAD" && leg.drivingSteps && leg.drivingSteps.length > 0)
                    .map((leg) => (
                      <div key={leg.sequenceNo} className="space-y-1.5">
                        <p className="font-semibold text-primary text-[11px] flex items-center gap-1">
                          <Truck className="h-3 w-3" /> Chỉ dẫn đường bộ Chặng #{leg.sequenceNo} ({leg.origin.name} → {leg.destination.name} · {leg.distanceKm} km):
                        </p>
                        <div className="space-y-1 pl-2 border-l-2 border-primary/30">
                          {leg.drivingSteps?.map((step, stepIdx) => (
                            <div key={stepIdx} className="flex items-start justify-between gap-2 text-[11px]">
                              <div className="flex items-start gap-1.5">
                                <span className="font-mono text-muted-foreground shrink-0">{stepIdx + 1}.</span>
                                <div>
                                  <p className="text-foreground">{step.instruction}</p>
                                  {step.roadName && (
                                    <p className="text-[10px] text-muted-foreground italic font-mono">{step.roadName}</p>
                                  )}
                                </div>
                              </div>
                              <span className="font-mono text-muted-foreground shrink-0 text-[10px]">
                                {step.distanceKm} km · ~{step.durationMinutes} ph
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
