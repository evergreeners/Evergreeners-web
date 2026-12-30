import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Gift,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  ExternalLink,
  Snowflake,
  Loader2,
  CheckCircle2,
  XCircle,
  Check,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { getOmsHolidayEnabled, setOmsHolidayEnabled } from "@/lib/omsHoliday";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RewardEditorDialog } from "@/components/oms/RewardEditorDialog";
import { type RewardAvailability } from "@/data/omsRewards";
import {
  omsApi,
  type OmsAdminRedemptionDto,
  type OmsRewardItemDto,
} from "@/lib/omsApi";
import { toast } from "sonner";

export function AdminRewardsTab() {
  const [items, setItems] = useState<OmsRewardItemDto[]>([]);
  const [redemptions, setRedemptions] = useState<OmsAdminRedemptionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [xpDrafts, setXpDrafts] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<OmsRewardItemDto | null>(null);
  const [holidayEnabled, setHolidayEnabled] = useState(() =>
    getOmsHolidayEnabled()
  );

  const loadFromServer = useCallback(async () => {
    setLoading(true);
    try {
      const data = await omsApi.getRewards();
      const loadedItems = data.items ?? [];
      setItems(loadedItems);
      setXpDrafts(
        Object.fromEntries(
          loadedItems.map((it) => [it.id, String(it.pointsCost)])
        )
      );
      setRedemptions(data.adminRedemptions ?? []);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to load OMS rewards from server.";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFromServer();
    omsApi
      .getHolidayMode()
      .then((res) => {
        setHolidayEnabled(res.holidayEnabled);
        setOmsHolidayEnabled(res.holidayEnabled);
      })
      .catch(() => {});
  }, [loadFromServer]);

  const handleToggleHoliday = async (checked: boolean) => {
    setHolidayEnabled(checked);
    setOmsHolidayEnabled(checked);
    try {
      await omsApi.setHolidayMode(checked);
      toast.success(
        checked
          ? "Christmas / winter effects enabled on OMS pages."
          : "Christmas / winter effects turned off."
      );
    } catch (err: unknown) {
      setHolidayEnabled(!checked);
      setOmsHolidayEnabled(!checked);
      toast.error(err instanceof Error ? err.message : "Failed to update holiday mode.");
    }
  };

  const openCreateDialog = () => {
    setEditingItem(null);
    setDialogOpen(true);
  };

  const openEditDialog = (item: OmsRewardItemDto) => {
    setEditingItem(item);
    setDialogOpen(true);
  };

  const handleSavedItem = (
    saved: OmsRewardItemDto,
    mode: "create" | "edit"
  ) => {
    setItems((prev) =>
      mode === "edit"
        ? prev.map((it) => (it.id === saved.id ? saved : it))
        : [saved, ...prev]
    );
    setXpDrafts((prev) => ({ ...prev, [saved.id]: String(saved.pointsCost) }));
  };

  const handleSaveInlineXp = async (item: OmsRewardItemDto) => {
    const raw = xpDrafts[item.id] ?? String(item.pointsCost);
    const nextPoints = Math.round(Number(raw));
    if (!Number.isFinite(nextPoints) || nextPoints < 1) {
      toast.error("Enter a valid positive OMS XP cost.");
      setXpDrafts((prev) => ({ ...prev, [item.id]: String(item.pointsCost) }));
      return;
    }
    if (nextPoints === item.pointsCost) return;

    setBusyItemId(item.id);
    try {
      const { item: updated } = await omsApi.updateReward(item.id, {
        pointsCost: nextPoints,
      });
      setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
      setXpDrafts((prev) => ({
        ...prev,
        [item.id]: String(updated.pointsCost),
      }));
      toast.success(
        `Updated "${item.name}" to ${updated.pointsCost.toLocaleString()} XP.`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to update OMS XP cost.";
      toast.error(msg);
      setXpDrafts((prev) => ({ ...prev, [item.id]: String(item.pointsCost) }));
    } finally {
      setBusyItemId(null);
    }
  };

  const handleAvailabilityChange = async (
    id: string,
    availability: RewardAvailability
  ) => {
    setBusyItemId(id);
    try {
      const { item: updated } = await omsApi.updateReward(id, { availability });
      setItems((prev) => prev.map((item) => (item.id === id ? updated : item)));
      toast.success("Availability updated");
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to update availability";
      toast.error(msg);
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    setBusyItemId(id);
    try {
      await omsApi.deleteReward(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      toast.success(`Removed "${name}"`);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : `Failed to remove "${name}"`;
      toast.error(msg);
    } finally {
      setBusyItemId(null);
    }
  };

  const handleReviewRedemption = async (
    redemptionId: number,
    action: "approve" | "reject"
  ) => {
    setReviewingId(redemptionId);
    try {
      await omsApi.reviewRedemption(redemptionId, action);
      toast.success(
        action === "approve"
          ? "Redemption approved and OMS XP deducted."
          : "Redemption rejected."
      );
      await loadFromServer();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to review redemption request.";
      toast.error(msg);
    } finally {
      setReviewingId(null);
    }
  };

  const pendingRedemptionsCount = redemptions.filter(
    (r) => r.status === "pending"
  ).length;

  return (
    <div className="space-y-8">
      <div className="admin-section-header">
        <div>
          <h2 className="admin-section-title">
            <Gift size={20} className="inline mr-2 align-[-3px] text-primary" />
            OMS Merchandise & Rewards
          </h2>
          <p className="admin-section-sub">
            Update swag XP prices, availability, and details for /oms/rewards,
            and approve or reject member OMS XP redemptions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-secondary/40 px-3 py-1.5 text-xs">
            <Snowflake size={14} className="text-primary" />
            <span>Christmas Effects</span>
            <Switch
              checked={holidayEnabled}
              onCheckedChange={handleToggleHoliday}
              aria-label="Toggle Christmas effects"
            />
          </div>
          <Link
            to="/oms/rewards"
            className="admin-btn inline-flex items-center gap-1.5 text-xs"
          >
            <ExternalLink size={14} />
            View Rewards Page
          </Link>
          <button
            type="button"
            onClick={loadFromServer}
            disabled={loading}
            className="admin-btn inline-flex items-center gap-1.5 text-xs"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          <Button
            size="sm"
            onClick={openCreateDialog}
            className="rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 gap-1.5"
          >
            <Plus size={15} />
            Add Merchandise
          </Button>
        </div>
      </div>

      {/* Redemption Requests Queue */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            Member Redemption Requests
            {pendingRedemptionsCount > 0 && (
              <Badge
                variant="outline"
                className="border-amber-500/40 bg-amber-500/10 text-amber-400 text-[11px]"
              >
                {pendingRedemptionsCount} pending
              </Badge>
            )}
          </h3>
        </div>

        {redemptions.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-secondary/20 p-5 text-xs text-muted-foreground">
            No redemption requests yet. When OMS members request swag on
            /oms/rewards, they will appear here for approval.
          </div>
        ) : (
          <div className="admin-table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Reward</th>
                  <th>XP Cost</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {redemptions.map((r) => (
                  <tr key={r.id}>
                    <td data-label="Member">
                      <div className="text-right sm:text-left">
                        <div className="font-medium text-sm">{r.userName}</div>
                        {r.userUsername && (
                          <div className="text-xs text-muted-foreground">
                            @{r.userUsername}
                          </div>
                        )}
                      </div>
                    </td>
                    <td data-label="Reward">
                      <div className="text-right sm:text-left">
                        <div className="text-sm">{r.rewardName}</div>
                        {r.note && (
                          <div className="text-xs text-muted-foreground max-w-xs truncate">
                            Note: {r.note}
                          </div>
                        )}
                      </div>
                    </td>
                    <td data-label="XP Cost" className="font-mono text-sm tabular-nums">
                      {r.xpCost.toLocaleString()} XP
                    </td>
                    <td data-label="Status">
                      <Badge variant="outline" className="capitalize text-xs">
                        {r.status}
                      </Badge>
                    </td>
                    <td data-label="Actions">
                      {r.status === "pending" ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            disabled={reviewingId === r.id}
                            onClick={() =>
                              handleReviewRedemption(r.id, "approve")
                            }
                            className="h-7 px-2.5 text-xs bg-emerald-500 text-black hover:bg-emerald-400 gap-1"
                          >
                            <CheckCircle2 size={13} />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={reviewingId === r.id}
                            onClick={() =>
                              handleReviewRedemption(r.id, "reject")
                            }
                            className="h-7 px-2.5 text-xs gap-1"
                          >
                            <XCircle size={13} />
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Reviewed
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Catalogue Table */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold">
          Rewards Catalogue ({items.length})
        </h3>

        {loading && items.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-secondary/20 p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            Loading catalogue from server...
          </div>
        ) : (
          <div className="admin-table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Category</th>
                  <th>OMS XP</th>
                  <th>Availability</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const draft = xpDrafts[item.id] ?? String(item.pointsCost);
                  const xpDirty =
                    Number.isFinite(Number(draft)) &&
                    Math.round(Number(draft)) !== item.pointsCost;

                  return (
                    <tr key={item.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-xl bg-black/50 border border-white/10 flex items-center justify-center shrink-0 p-1">
                            <img
                              src={item.image}
                              alt={item.name}
                              className="w-full h-full object-contain"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-sm flex items-center gap-1.5">
                              <span className="truncate">{item.name}</span>
                              {item.featured && (
                                <Badge
                                  variant="outline"
                                  className="border-primary/40 bg-primary/10 text-primary text-[10px] px-1.5 py-0"
                                >
                                  Featured
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground truncate max-w-xs">
                              {item.description}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td data-label="Category">
                        <span className="text-xs text-muted-foreground">
                          {item.categoryLabel}
                        </span>
                      </td>
                      <td data-label="OMS XP">
                        <div className="flex items-center gap-1.5">
                          <Input
                            type="number"
                            min={1}
                            aria-label={`${item.name} XP cost`}
                            value={draft}
                            disabled={busyItemId === item.id}
                            onChange={(e) =>
                              setXpDrafts((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleSaveInlineXp(item);
                              }
                            }}
                            className="w-24 h-8 text-xs font-mono tabular-nums bg-secondary/40 border-white/10"
                          />
                          <span className="text-xs text-muted-foreground">
                            XP
                          </span>
                          {xpDirty && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={busyItemId === item.id}
                              onClick={() => handleSaveInlineXp(item)}
                              title="Save XP cost"
                              className="h-8 px-2 bg-primary text-primary-foreground hover:bg-primary/90"
                            >
                              <Check size={14} />
                            </Button>
                          )}
                        </div>
                      </td>
                      <td data-label="Availability">
                        <Select
                          value={item.availability}
                          disabled={busyItemId === item.id}
                          onValueChange={(val) =>
                            handleAvailabilityChange(
                              item.id,
                              val as RewardAvailability
                            )
                          }
                        >
                          <SelectTrigger className="w-36 h-8 text-xs bg-secondary/40 border-white/10">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="available">Available</SelectItem>
                            <SelectItem value="limited">Limited</SelectItem>
                            <SelectItem value="coming_soon">
                              Coming Soon
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td data-label="Actions">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyItemId === item.id}
                            onClick={() => openEditDialog(item)}
                            className="admin-btn"
                            title="Edit item details"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            disabled={busyItemId === item.id}
                            onClick={() => handleDelete(item.id, item.name)}
                            className="admin-btn admin-btn--delete"
                            title="Remove item"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <RewardEditorDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditingItem(null);
        }}
        item={editingItem}
        onSaved={handleSavedItem}
      />
    </div>
  );
}
