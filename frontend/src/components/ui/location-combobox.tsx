"use client";

import * as React from "react";
import { Check, ChevronsUpDown, Plane, ShieldCheck, Trophy, MapPin, Search, X, Award, Building, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";

export interface LocationOption {
  locationId: string;
  name: string;
  nameEn?: string | null;
  locationCode?: string | null;
  type?: string | null;
  countryCode: string;
  country?: string | null;
  city?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  isCoreCatalog?: boolean;
  status?: string | null;
  horseHandlingCapability?: string | null;
  parentLocationId?: string | null;
}

interface LocationComboboxProps {
  id?: string;
  locations: LocationOption[];
  value?: string;
  onChange: (locationId: string, location?: LocationOption) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  excludeLocationId?: string;
  disabledLocationIds?: string[];
  getDisabledReason?: (location: LocationOption) => string | undefined;
}

const COUNTRY_FLAGS: Record<string, string> = {
  VNM: "🇻🇳",
  JPN: "🇯🇵",
  HKG: "🇭🇰",
  KOR: "🇰🇷",
  MYS: "🇲🇾",
  THA: "🇹🇭",
  SGP: "🇸🇬",
};

const COUNTRY_NAMES: Record<string, string> = {
  VNM: "Việt Nam",
  JPN: "Nhật Bản",
  HKG: "Hong Kong",
  KOR: "Hàn Quốc",
  MYS: "Malaysia",
  THA: "Thái Lan",
  SGP: "Singapore",
};

const TYPE_CONFIG: Record<string, { label: string; icon: React.ElementType; badgeClass: string }> = {
  AIRPORT: {
    label: "Sân bay",
    icon: Plane,
    badgeClass: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  },
  QUARANTINE_FACILITY: {
    label: "Kiểm dịch",
    icon: ShieldCheck,
    badgeClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  },
  QUARANTINE_CHECKPOINT: {
    label: "Trạm kiểm tra KD",
    icon: ShieldAlert,
    badgeClass: "bg-rose-500/15 text-rose-400 border-rose-500/30",
  },
  RACECOURSE: {
    label: "Trường đua",
    icon: Trophy,
    badgeClass: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  },
  HORSE_CLUB: {
    label: "CLB Ngựa",
    icon: Award,
    badgeClass: "bg-purple-500/15 text-purple-400 border-purple-500/30",
  },
  TRAINING_CENTER: {
    label: "TT Huấn luyện",
    icon: Trophy,
    badgeClass: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
  },
  EQUINE_STABLE: {
    label: "Khu chuồng trại",
    icon: Building,
    badgeClass: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30",
  },
};

function normalizeString(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function LocationCombobox({
  id,
  locations,
  value,
  onChange,
  placeholder = "— Chọn địa điểm —",
  disabled = false,
  required = false,
  className,
  excludeLocationId,
  disabledLocationIds = [],
  getDisabledReason,
}: LocationComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  const selectedLocation = React.useMemo(() => {
    return locations.find((l) => l.locationId === value);
  }, [locations, value]);

  // Focus input when popover opens
  React.useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery("");
    }
  }, [open]);

  // Filter locations by query and excludeLocationId
  const filteredLocations = React.useMemo(() => {
    const q = normalizeString(query);
    return locations.filter((loc) => {
      if (excludeLocationId && loc.locationId === excludeLocationId) {
        return false;
      }
      if (!q) return true;

      const nameNorm = normalizeString(loc.name || "");
      const nameEnNorm = normalizeString(loc.nameEn || "");
      const codeNorm = normalizeString(loc.locationCode || "");
      const cityNorm = normalizeString(loc.city || "");
      const countryNorm = normalizeString(loc.country || "");
      const countryCodeNorm = normalizeString(loc.countryCode || "");

      return (
        nameNorm.includes(q) ||
        nameEnNorm.includes(q) ||
        codeNorm.includes(q) ||
        cityNorm.includes(q) ||
        countryNorm.includes(q) ||
        countryCodeNorm.includes(q)
      );
    });
  }, [locations, query, excludeLocationId]);

  // Group filtered locations by Country
  const groupedLocations = React.useMemo(() => {
    const groups: Record<string, LocationOption[]> = {};
    for (const loc of filteredLocations) {
      const code = (loc.countryCode || "OTHER").toUpperCase();
      if (!groups[code]) groups[code] = [];
      groups[code].push(loc);
    }
    return groups;
  }, [filteredLocations]);

  const handleSelect = (loc: LocationOption) => {
    const isDisabled =
      disabledLocationIds.includes(loc.locationId) ||
      (getDisabledReason && !!getDisabledReason(loc));
    if (isDisabled) return;

    onChange(loc.locationId, loc);
    setOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("", undefined);
  };

  const renderTypeBadge = (type?: string | null) => {
    const upper = (type || "").toUpperCase();
    const config = TYPE_CONFIG[upper] || {
      label: type || "Địa điểm",
      icon: MapPin,
      badgeClass: "bg-slate-500/15 text-slate-400 border-slate-500/30",
    };
    const Icon = config.icon;
    return (
      <Badge
        variant="outline"
        className={cn(
          "inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium leading-none shrink-0",
          config.badgeClass
        )}
      >
        <Icon className="h-3 w-3" />
        {config.label}
      </Badge>
    );
  };

  return (
    <div className={cn("relative w-full", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            id={id}
            role="combobox"
            aria-expanded={open}
            aria-required={required}
            disabled={disabled}
            className={cn(
              "flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background",
              "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
              "disabled:cursor-not-allowed disabled:opacity-50",
              !selectedLocation && "text-muted-foreground",
              "hover:border-primary/50 transition-colors"
            )}
          >
            {selectedLocation ? (
              <div className="flex items-center gap-1.5 min-w-0 flex-1 text-left">
                <span className="text-sm shrink-0 leading-none" title={selectedLocation.countryCode}>
                  {COUNTRY_FLAGS[selectedLocation.countryCode] || "📍"}
                </span>
                <span className="font-medium text-foreground truncate min-w-0 flex-1">
                  {selectedLocation.name}
                </span>
                <span className="hidden sm:inline-flex shrink-0">
                  {renderTypeBadge(selectedLocation.type)}
                </span>
                {selectedLocation.locationCode && (
                  <span className="text-[11px] text-muted-foreground shrink-0 font-mono hidden md:inline">
                    ({selectedLocation.locationCode})
                  </span>
                )}
              </div>
            ) : (
              <span className="truncate">{placeholder}</span>
            )}

            <div className="flex items-center gap-1 shrink-0 ml-2">
              {selectedLocation && !disabled && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={handleClear}
                  onKeyDown={(e) => e.key === "Enter" && handleClear(e as any)}
                  className="rounded-full p-0.5 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Xóa lựa chọn"
                >
                  <X className="h-3.5 w-3.5" />
                </span>
              )}
              <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
            </div>
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          sideOffset={4}
          className="w-[var(--radix-popover-trigger-width)] min-w-[320px] max-w-[95vw] p-0 shadow-lg border border-border bg-popover z-50 rounded-lg overflow-hidden"
        >
          {/* Search Box Header */}
          <div className="p-2 border-b border-border bg-muted/40">
            <div className="relative flex items-center">
              <Search className="absolute left-2.5 h-4 w-4 text-muted-foreground" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm tên, mã (VN-HAN, JP-NRT), TP..."
                className="w-full bg-background rounded-md pl-8 pr-8 py-1.5 text-sm border border-input focus:outline-none focus:ring-1 focus:ring-primary placeholder:text-muted-foreground/70"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2 p-1 text-muted-foreground hover:text-foreground rounded-sm"
                  title="Xóa tìm kiếm"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {query && (
              <div className="text-[11px] text-muted-foreground mt-1 px-1">
                Tìm thấy {filteredLocations.length} địa điểm
              </div>
            )}
          </div>

          {/* Location List - Grouped by Country */}
          <div className="max-h-72 overflow-y-auto overflow-x-hidden p-1 space-y-2">
            {filteredLocations.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                <MapPin className="h-6 w-6 mx-auto mb-1 opacity-40" />
                Không tìm thấy địa điểm nào khớp với &quot;{query}&quot;.
              </div>
            ) : (
              Object.entries(groupedLocations).map(([countryCode, locs]) => {
                const flag = COUNTRY_FLAGS[countryCode] || "📍";
                const countryName = COUNTRY_NAMES[countryCode] || countryCode;

                return (
                  <div key={countryCode} className="space-y-0.5">
                    {/* Country Section Header */}
                    <div className="sticky top-0 bg-popover/95 backdrop-blur-xs px-2 py-1 text-xs font-semibold text-muted-foreground flex items-center justify-between border-b border-border/40 select-none z-10">
                      <span className="flex items-center gap-1.5">
                        <span className="text-sm">{flag}</span>
                        <span>{countryName} ({countryCode})</span>
                      </span>
                      <span className="text-[10px] text-muted-foreground/80 font-normal">
                        {locs.length} địa điểm
                      </span>
                    </div>

                    {/* Location Items */}
                    <div className="space-y-0.5 pt-0.5">
                      {locs.map((loc) => {
                        const isSelected = loc.locationId === value;
                        const isSuspended = loc.status === "SUSPENDED_TEMPORARILY";
                        const isPendingVerify = loc.status === "PENDING_LOCATION_VERIFICATION";
                        const defaultReason = isSuspended
                          ? "Cơ sở đang tạm ngừng tiếp nhận"
                          : isPendingVerify
                          ? "Địa điểm đang chờ xác minh tọa độ"
                          : undefined;

                        const disabledReason = getDisabledReason
                          ? getDisabledReason(loc)
                          : defaultReason ||
                            (disabledLocationIds.includes(loc.locationId)
                              ? "Đã có trong tuyến"
                              : undefined);
                        const isItemDisabled = !!disabledReason;

                        return (
                          <div
                            key={loc.locationId}
                            onClick={() => !isItemDisabled && handleSelect(loc)}
                            className={cn(
                              "flex items-start gap-2.5 px-2.5 py-2 rounded-md text-sm cursor-pointer transition-colors select-none",
                              "hover:bg-accent hover:text-accent-foreground",
                              isSelected && "bg-primary/10 text-primary font-medium border-l-2 border-primary",
                              isItemDisabled && "opacity-45 cursor-not-allowed hover:bg-transparent hover:text-inherit"
                            )}
                          >
                            <div className="pt-0.5 shrink-0">
                              {isSelected ? (
                                <Check className="h-4 w-4 text-primary" />
                              ) : (
                                <span className="inline-block h-4 w-4 text-center text-xs opacity-40">
                                  •
                                </span>
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-medium text-foreground break-words leading-tight">
                                  {loc.name}
                                </span>
                                {renderTypeBadge(loc.type)}
                                {isSuspended && (
                                  <Badge variant="outline" className="text-[10px] bg-red-500/15 text-red-400 border-red-500/30">
                                    Tạm ngừng
                                  </Badge>
                                )}
                                {isPendingVerify && (
                                  <Badge variant="outline" className="text-[10px] bg-amber-500/15 text-amber-400 border-amber-500/30">
                                    Chờ xác minh
                                  </Badge>
                                )}
                              </div>

                              <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground flex-wrap">
                                {loc.locationCode && (
                                  <span className="font-mono bg-muted/70 px-1 py-0.2 rounded text-[10px]">
                                    {loc.locationCode}
                                  </span>
                                )}
                                {loc.nameEn && loc.nameEn !== loc.name && (
                                  <span className="truncate max-w-[200px]" title={loc.nameEn}>
                                    {loc.nameEn}
                                  </span>
                                )}
                                {loc.city && <span>· {loc.city}</span>}
                              </div>

                              {disabledReason && (
                                <div className="text-[11px] text-amber-500/90 font-normal mt-0.5">
                                  {disabledReason}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Info */}
          <div className="px-3 py-1.5 border-t border-border bg-muted/20 flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Danh mục cốt lõi chuẩn hóa</span>
            <span>{locations.length} địa điểm</span>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
