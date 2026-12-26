import { Check, Lock, Clock, ZoomIn, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { OmsRewardItem } from "@/data/omsRewards";

interface RewardCardProps {
  item: OmsRewardItem;
  userPoints: number;
  isRedeemed: boolean;
  redemptionsOpen: boolean;
  isLight: boolean;
  holidayEnabled?: boolean;
  hasSnowCap?: boolean;
  bulbIndex?: number;
  onSelect: (item: OmsRewardItem) => void;
  onAdminEdit?: (item: OmsRewardItem) => void;
}

const BULB_PALETTE = [
  { color: "#22c55e", glow: "rgba(34, 197, 94, 0.55)" },
  { color: "#f59e0b", glow: "rgba(245, 158, 11, 0.55)" },
  { color: "#ef4444", glow: "rgba(239, 68, 68, 0.55)" },
  { color: "#38bdf8", glow: "rgba(56, 189, 248, 0.55)" },
] as const;

const AVAILABILITY_META = {
  available: {
    label: "Available",
    dark: "border-primary/30 bg-primary/10 text-primary",
    light: "border-emerald-600/30 bg-emerald-50 text-emerald-700",
  },
  limited: {
    label: "Limited",
    dark: "border-amber-500/30 bg-amber-500/10 text-amber-400",
    light: "border-amber-600/30 bg-amber-50 text-amber-700",
  },
  coming_soon: {
    label: "Coming Soon",
    dark: "border-white/10 bg-white/5 text-muted-foreground",
    light: "border-zinc-300 bg-zinc-100 text-zinc-600",
  },
} as const;

export function RewardCard({
  item,
  userPoints,
  isRedeemed,
  redemptionsOpen,
  isLight,
  holidayEnabled = false,
  hasSnowCap = false,
  bulbIndex = 0,
  onSelect,
  onAdminEdit,
}: RewardCardProps) {
  const isComingSoon = item.availability === "coming_soon";
  const canAfford = userPoints >= item.pointsCost;
  const isLocked = !redemptionsOpen || !canAfford;
  const pointsNeeded = Math.max(0, item.pointsCost - userPoints);
  const availability = AVAILABILITY_META[item.availability];

  return (
    <article
      data-snow-cap={holidayEnabled && hasSnowCap ? "" : undefined}
      role="button"
      tabIndex={0}
      onClick={() => onSelect(item)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(item);
        }
      }}
      className={cn(
        "group relative flex flex-col rounded-2xl border transition-all duration-200 cursor-pointer text-left focus:outline-none focus:ring-2 focus:ring-primary/50",
        isLight
          ? "bg-white border-zinc-200 hover:border-emerald-600/50 shadow-sm hover:shadow-md"
          : "bg-card/80 border-white/10 hover:border-primary/40",
        item.featured &&
          (isLight ? "border-emerald-600/45 ring-1 ring-emerald-600/15" : "border-primary/40"),
        !canAfford && !isComingSoon && "opacity-90"
      )}
    >
      {/* Draped string of Christmas lights on top-right corner for non-snow-capped cards */}
      {holidayEnabled && !hasSnowCap && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-0.5 right-3 z-20 w-24 h-7"
        >
          <svg viewBox="0 0 96 28" className="w-full h-full overflow-visible" fill="none">
            <path
              d="M2 2 Q48 16 94 2"
              stroke="rgba(113,113,122,0.75)"
              strokeWidth="1.2"
            />
            {[0, 1, 2, 3, 4].map((i) => {
              const t = (i + 1) / 6;
              const bx = 2 + t * 92;
              const by = 2 + Math.sin(t * Math.PI) * 9;
              const b = BULB_PALETTE[(bulbIndex + i) % BULB_PALETTE.length];
              return (
                <g key={i} transform={`translate(${bx}, ${by})`}>
                  <rect x="-1.5" y="-1" width="3" height="2.6" rx="0.6" fill="#3f3f46" />
                  <ellipse
                    cx="0"
                    cy="5"
                    rx="2.6"
                    ry="3.6"
                    fill={b.color}
                    style={{ filter: `drop-shadow(0 0 6px ${b.glow})` }}
                  />
                  <ellipse cx="-0.7" cy="4.3" rx="0.8" ry="1.4" fill="#fffbeb" opacity="0.85" />
                </g>
              );
            })}
          </svg>
        </div>
      )}
      {/* Top metadata row */}
      <div className="flex items-center justify-between gap-2 px-5 pt-5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {item.categoryLabel}
        </span>
        <div className="flex items-center gap-1.5">
          {item.featured && (
            <Badge
              variant="outline"
              className={cn(
                "text-[10px] px-2 py-0.5",
                isLight
                  ? "border-emerald-600/40 bg-emerald-50 text-emerald-700"
                  : "border-primary/40 bg-primary/15 text-primary"
              )}
            >
              Featured
            </Badge>
          )}
          <Badge
            variant="outline"
            className={cn(
              "text-[10px] px-2 py-0.5",
              isLight ? availability.light : availability.dark
            )}
          >
            {availability.label}
          </Badge>
          {onAdminEdit && (
            <button
              type="button"
              aria-label={`Edit ${item.name}`}
              title="Edit swag XP & details"
              onClick={(e) => {
                e.stopPropagation();
                onAdminEdit(item);
              }}
              className={cn(
                "inline-flex items-center justify-center h-6 w-6 rounded-md border transition-colors",
                isLight
                  ? "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100"
                  : "border-white/15 bg-secondary/60 text-muted-foreground hover:text-foreground hover:border-primary/40"
              )}
            >
              <Pencil className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Transparent product stage */}
      <div className="relative flex items-center justify-center px-6 py-7 min-h-[215px]">
        <img
          src={item.image}
          alt={item.name}
          loading="lazy"
          className={cn(
            "relative z-10 h-44 w-44 object-contain transition-transform duration-300 will-change-transform",
            isLight
              ? "drop-shadow-[0_12px_18px_rgba(0,0,0,0.14)]"
              : "drop-shadow-[0_14px_24px_rgba(0,0,0,0.65)]",
            "group-hover:scale-105",
            isComingSoon && "grayscale opacity-70"
          )}
        />
        <span
          className={cn(
            "absolute bottom-3 right-4 inline-flex items-center gap-1 text-[11px] opacity-0 group-hover:opacity-100 transition-opacity",
            isLight ? "text-zinc-500" : "text-muted-foreground"
          )}
        >
          <ZoomIn className="w-3.5 h-3.5" />
          Inspect
        </span>
      </div>

      {/* Content */}
      <div className="flex flex-1 flex-col justify-between px-5 pb-5 pt-1 gap-4">
        <div className="space-y-1.5">
          <h3 className="text-base font-semibold tracking-tight text-foreground">
            {item.name}
          </h3>
          <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2">
            {item.description}
          </p>
          {item.spec && (
            <p className="text-[11px] font-mono text-muted-foreground/80 pt-0.5">
              {item.spec}
            </p>
          )}
        </div>

        {/* Footer: Cost + Action */}
        <div
          className={cn(
            "pt-3 border-t flex items-center justify-between gap-3",
            isLight ? "border-zinc-200" : "border-white/10"
          )}
        >
          <div>
            <div className="text-lg font-semibold tracking-tight text-foreground tabular-nums">
              {item.pointsCost.toLocaleString()}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                XP
              </span>
            </div>
            <div className="text-[11px] text-muted-foreground">
              {!redemptionsOpen
                ? "Redemptions locked"
                : isComingSoon
                  ? "Not yet open"
                  : isRedeemed
                    ? "Pending admin approval"
                    : canAfford
                      ? "Ready to request"
                      : `${pointsNeeded.toLocaleString()} XP needed`}
            </div>
          </div>

          <Button
            size="sm"
            variant={
              isRedeemed
                ? "secondary"
                : !isLocked && !isComingSoon
                  ? "default"
                  : "outline"
            }
            onClick={(e) => {
              e.stopPropagation();
              onSelect(item);
            }}
            className={cn(
              "rounded-xl px-3.5 h-9 text-xs font-medium shrink-0",
              !isLocked &&
                !isComingSoon &&
                !isRedeemed &&
                "bg-primary text-primary-foreground hover:bg-primary/90",
              (isLocked || isComingSoon) &&
                (isLight
                  ? "border-zinc-300 text-zinc-700 hover:bg-zinc-100"
                  : "border-white/15 text-muted-foreground hover:text-foreground hover:border-white/30")
            )}
          >
            {isComingSoon ? (
              <>
                <Clock className="w-3.5 h-3.5 mr-1.5" />
                Details
              </>
            ) : !redemptionsOpen ? (
              <>
                <Lock className="w-3.5 h-3.5 mr-1.5" />
                Locked
              </>
            ) : isRedeemed ? (
              <>
                <Check className="w-3.5 h-3.5 mr-1.5 text-primary" />
                Requested
              </>
            ) : canAfford ? (
              "Request Reward"
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 mr-1.5" />
                Locked
              </>
            )}
          </Button>
        </div>
      </div>
    </article>
  );
}
