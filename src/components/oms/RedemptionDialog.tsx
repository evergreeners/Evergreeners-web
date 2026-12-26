import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Lock,
  AlertCircle,
  ZoomIn,
  ZoomOut,
  Clock,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { OmsRewardItem } from "@/data/omsRewards";

interface RedemptionDialogProps {
  item: OmsRewardItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userPoints: number;
  isRedeemed: boolean;
  redemptionsOpen: boolean;
  isLight: boolean;
  submitting?: boolean;
  onConfirmRedeem: (item: OmsRewardItem, note?: string) => Promise<boolean> | void;
}

export function RedemptionDialog({
  item,
  open,
  onOpenChange,
  userPoints,
  isRedeemed,
  redemptionsOpen,
  isLight,
  submitting = false,
  onConfirmRedeem,
}: RedemptionDialogProps) {
  const [zoomed, setZoomed] = useState(false);
  const [origin, setOrigin] = useState({ x: 50, y: 50 });
  const [note, setNote] = useState("");

  useEffect(() => {
    setZoomed(false);
    setOrigin({ x: 50, y: 50 });
    setNote("");
  }, [item?.id, open]);

  if (!item) return null;

  const isComingSoon = item.availability === "coming_soon";
  const canAfford = userPoints >= item.pointsCost;
  const pointsShort = Math.max(0, item.pointsCost - userPoints);
  const remainingAfter = Math.max(0, userPoints - item.pointsCost);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!zoomed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setOrigin({ x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)) });
  };

  const handleSubmit = async () => {
    const trimmed = note.trim() || undefined;
    const ok = await onConfirmRedeem(item, trimmed);
    if (ok !== false) {
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "sm:max-w-lg rounded-2xl border",
          isLight
            ? "bg-white text-zinc-900 border-zinc-200"
            : "bg-card text-foreground border-white/10"
        )}
      >
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <Badge
              variant="outline"
              className={cn(
                "text-[11px]",
                isLight
                  ? "border-emerald-600/30 bg-emerald-50 text-emerald-700"
                  : "border-primary/30 bg-primary/10 text-primary"
              )}
            >
              {item.categoryLabel}
            </Badge>
            {item.spec && (
              <span
                className={cn(
                  "text-[11px] font-mono",
                  isLight ? "text-zinc-500" : "text-muted-foreground"
                )}
              >
                {item.spec}
              </span>
            )}
          </div>
          <DialogTitle className="text-xl">{item.name}</DialogTitle>
          <DialogDescription
            className={cn(
              "text-sm leading-relaxed",
              isLight ? "text-zinc-600" : "text-muted-foreground"
            )}
          >
            {item.description}
          </DialogDescription>
        </DialogHeader>

        {/* Interactive Zoomable Product Image */}
        <div
          onClick={() => setZoomed((z) => !z)}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => zoomed && setOrigin({ x: 50, y: 50 })}
          title={zoomed ? "Click to reset zoom" : "Click to zoom in"}
          className={cn(
            "relative flex items-center justify-center rounded-xl border overflow-hidden select-none h-64",
            zoomed ? "cursor-zoom-out" : "cursor-zoom-in",
            isLight
              ? "bg-zinc-50 border-zinc-200"
              : "bg-black/45 border-white/10"
          )}
        >
          <img
            src={item.image}
            alt={item.name}
            style={{
              transformOrigin: `${origin.x}% ${origin.y}%`,
            }}
            className={cn(
              "h-52 w-52 object-contain transition-transform duration-200",
              isLight
                ? "drop-shadow-[0_12px_18px_rgba(0,0,0,0.16)]"
                : "drop-shadow-[0_14px_24px_rgba(0,0,0,0.65)]",
              zoomed ? "scale-[2.15]" : "scale-100"
            )}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setZoomed((z) => !z);
            }}
            className={cn(
              "absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors",
              isLight
                ? "bg-white/90 text-zinc-700 border-zinc-300 hover:bg-zinc-100"
                : "bg-black/70 text-zinc-200 border-white/15 hover:bg-black/90"
            )}
          >
            {zoomed ? (
              <>
                <ZoomOut className="w-3.5 h-3.5" />
                Reset
              </>
            ) : (
              <>
                <ZoomIn className="w-3.5 h-3.5" />
                Zoom
              </>
            )}
          </button>
        </div>

        {/* XP summary */}
        <div
          className={cn(
            "rounded-xl border p-4 space-y-2 text-sm",
            isLight
              ? "border-zinc-200 bg-zinc-50"
              : "border-white/10 bg-secondary/40"
          )}
        >
          <div className="flex items-center justify-between">
            <span className={isLight ? "text-zinc-600" : "text-muted-foreground"}>
              Reward Cost
            </span>
            <span className="font-semibold tabular-nums">
              {item.pointsCost.toLocaleString()} XP
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className={isLight ? "text-zinc-600" : "text-muted-foreground"}>
              Available OMS XP
            </span>
            <span className="font-semibold tabular-nums">
              {userPoints.toLocaleString()} XP
            </span>
          </div>
          <div
            className={cn(
              "border-t pt-2 flex items-center justify-between",
              isLight ? "border-zinc-200" : "border-white/10"
            )}
          >
            {!redemptionsOpen ? (
              <>
                <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                  <Lock className="w-4 h-4" />
                  Redemptions Locked
                </span>
                <span className="text-xs text-muted-foreground">
                  Sign in as an OMS member
                </span>
              </>
            ) : isComingSoon ? (
              <>
                <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                  <Clock className="w-4 h-4" />
                  Coming Soon
                </span>
                <span className="text-xs text-muted-foreground">
                  Not yet redeemable
                </span>
              </>
            ) : canAfford ? (
              <>
                <span className={isLight ? "text-zinc-600" : "text-muted-foreground"}>
                  Available After Request
                </span>
                <span className="font-semibold text-primary tabular-nums">
                  {remainingAfter.toLocaleString()} XP
                </span>
              </>
            ) : (
              <>
                <span className="text-amber-500 flex items-center gap-1.5 font-medium">
                  <Lock className="w-4 h-4" />
                  Insufficient OMS XP
                </span>
                <span className="font-semibold text-amber-500 tabular-nums">
                  +{pointsShort.toLocaleString()} XP needed
                </span>
              </>
            )}
          </div>
          {isRedeemed && (
            <div className="pt-1 flex items-center gap-1.5 text-xs text-primary font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              You already have a pending request for this item.
            </div>
          )}
        </div>

        {redemptionsOpen && !isComingSoon && canAfford && (
          <div className="space-y-1.5">
            <Label htmlFor="redemption-note" className="text-xs">
              Note for admin (optional)
            </Label>
            <Textarea
              id="redemption-note"
              rows={2}
              maxLength={300}
              placeholder="e.g. Hoodie size L, color preference, or pickup note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={cn(
                "text-sm",
                isLight ? "bg-white border-zinc-300" : "bg-secondary/40 border-white/10"
              )}
            />
          </div>
        )}

        <p
          className={cn(
            "flex items-start gap-2 text-xs leading-relaxed",
            isLight ? "text-zinc-500" : "text-muted-foreground"
          )}
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            {redemptionsOpen
              ? "Submitting creates a pending redemption request. Your OMS XP is only deducted after an admin approves it."
              : "OMS rewards are backed by server XP balances for assigned circle members."}
          </span>
        </p>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
            className={cn(
              "rounded-xl",
              isLight ? "border-zinc-300 text-zinc-700 hover:bg-zinc-100" : "border-white/15"
            )}
          >
            Close
          </Button>
          {redemptionsOpen && !isComingSoon && canAfford && (
            <Button
              onClick={handleSubmit}
              disabled={submitting}
              className="rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {submitting ? "Submitting..." : "Request Redemption"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
