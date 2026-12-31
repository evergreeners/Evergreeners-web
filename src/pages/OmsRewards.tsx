import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { omsKeys, useOmsRealtimeSync } from "@/lib/omsQuery";
import { Award, CheckCircle2, Lock, Plus, RefreshCw } from "lucide-react";
import {
  omsApi,
  type OmsRewardItemDto,
} from "@/lib/omsApi";
import { useSession } from "@/lib/auth-client";
import { OmsNav } from "@/components/oms/OmsNav";
import { EvergreenersLoader } from "@/components/oms/EvergreenersLoader";
import { setCachedOmsIdentity } from "@/lib/omsSessionCache";
import { RewardCard } from "@/components/oms/RewardCard";
import { RedemptionDialog } from "@/components/oms/RedemptionDialog";
import { RewardEditorDialog } from "@/components/oms/RewardEditorDialog";
import { getOmsHolidayEnabled, setOmsHolidayEnabled } from "@/lib/omsHoliday";

const OmsHolidayBackdrop = lazy(() =>
  import("@/components/oms/OmsHolidayBackdrop").then((m) => ({
    default: m.OmsHolidayBackdrop,
  }))
);
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  POSITION_TIER_PRESETS,
  REWARD_CATEGORIES,
  resolveClientRewardPosition,
  type OmsRewardItem,
  type RewardCategoryId,
} from "@/data/omsRewards";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const REDEMPTION_STATUS_STYLES: Record<string, string> = {
  pending: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  approved: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
  rejected: "border-zinc-500/40 bg-zinc-500/10 text-muted-foreground",
};

export default function OmsRewards() {
  const { data: authSession, isPending: sessionPending } = useSession();
  const queryClient = useQueryClient();
  const [selectedCategory, setSelectedCategory] =
    useState<RewardCategoryId>("all");
  const [onlyAffordable, setOnlyAffordable] = useState(false);
  const [activeItem, setActiveItem] = useState<OmsRewardItem | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<OmsRewardItemDto | null>(null);
  const [submittingRedemption, setSubmittingRedemption] = useState(false);
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [holidayEnabled, setHolidayEnabled] = useState(() => getOmsHolidayEnabled());

  const holidayQuery = useQuery({
    queryKey: omsKeys.holiday(),
    queryFn: () => omsApi.getHolidayMode(),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (typeof holidayQuery.data?.holidayEnabled === "boolean") {
      setHolidayEnabled(holidayQuery.data.holidayEnabled);
      setOmsHolidayEnabled(holidayQuery.data.holidayEnabled);
    }
  }, [holidayQuery.data?.holidayEnabled]);

  const rewardsQuery = useQuery({
    queryKey: omsKeys.rewards(),
    queryFn: () => omsApi.getRewards(),
    enabled: !sessionPending,
    staleTime: 60_000,
    retry: (failureCount, err: unknown) => {
      const status = (err as { status?: number } | null)?.status;
      if (status === 401 || status === 403) return false;
      return failureCount < 1;
    },
  });

  useEffect(() => {
    if (authSession?.session?.token) {
      void queryClient.invalidateQueries({ queryKey: omsKeys.rewards() });
    }
  }, [authSession?.session?.token, queryClient]);

  const data = rewardsQuery.data;
  const apiError = rewardsQuery.error as { status?: number; message?: string } | null;
  const accessError =
    apiError?.status === 401
      ? "unauthenticated"
      : apiError?.status === 403
      ? "forbidden"
      : null;

  const liveUser = data?.currentUser ?? null;
  const isAdmin = Boolean(liveUser?.isOmsAdmin || liveUser?.role === "admin");
  const availableXp = liveUser?.availableXp ?? liveUser?.xpBalance ?? 0;
  const totalXp = liveUser?.xpBalance ?? 0;
  const pendingXp = liveUser?.pendingXp ?? Math.max(0, totalXp - availableXp);
  const redemptionsOpen = liveUser !== null;

  useEffect(() => {
    if (liveUser) {
      setCachedOmsIdentity({
        xpBalance: availableXp,
        isAdmin,
      });
    }
  }, [liveUser, availableXp, isAdmin]);

  const syncRewards = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: omsKeys.rewards() });
  }, [queryClient]);

  useOmsRealtimeSync(!accessError && Boolean(liveUser), syncRewards);

  const catalogue: OmsRewardItem[] = useMemo(
    () =>
      (data?.items ?? []).map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        category: item.category,
        categoryLabel: item.categoryLabel,
        pointsCost: item.pointsCost,
        availability: item.availability,
        image: item.image,
        featured: Boolean(item.featured),
        spec: item.spec ?? undefined,
        positionMin: item.positionMin ?? null,
        positionMax: item.positionMax ?? null,
        positionLabel: item.positionLabel ?? null,
      })),
    [data?.items]
  );
  const prizesFinalized = Boolean(data?.prizesFinalized);

  const myRedemptions = useMemo(() => data?.myRedemptions ?? [], [data?.myRedemptions]);
  const adminRedemptions = data?.adminRedemptions ?? [];

  const pendingRewardIds = useMemo(
    () =>
      new Set(
        myRedemptions
          .filter((r) => r.status === "pending")
          .map((r) => r.rewardId)
      ),
    [myRedemptions]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<RewardCategoryId, number> = {
      all: catalogue.length,
      digital: 0,
      small: 0,
      mid: 0,
      premium: 0,
    };
    for (const item of catalogue) {
      if (item.category in counts) {
        counts[item.category] += 1;
      }
    }
    return counts;
  }, [catalogue]);

  const filteredItems = useMemo(() => {
    return catalogue.filter((item) => {
      if (selectedCategory !== "all" && item.category !== selectedCategory) {
        return false;
      }
      if (
        onlyAffordable &&
        (item.availability === "coming_soon" || availableXp < item.pointsCost)
      ) {
        return false;
      }
      return true;
    });
  }, [catalogue, selectedCategory, onlyAffordable, availableXp]);

  const affordableCount = useMemo(
    () =>
      catalogue.filter(
        (item) =>
          item.availability !== "coming_soon" && availableXp >= item.pointsCost
      ).length,
    [catalogue, availableXp]
  );

  const nextUnlockable = useMemo(() => {
    const locked = catalogue
      .filter(
        (item) =>
          item.availability !== "coming_soon" && item.pointsCost > availableXp
      )
      .sort((a, b) => a.pointsCost - b.pointsCost);
    return locked[0] ?? null;
  }, [catalogue, availableXp]);

  const openAdminCreate = () => {
    setEditingItem(null);
    setEditorOpen(true);
  };

  const openAdminEdit = (item: OmsRewardItem) => {
    const raw = (data?.items ?? []).find((x) => x.id === item.id);
    setEditingItem({
      id: item.id,
      name: item.name,
      description: item.description,
      category: item.category,
      categoryLabel: item.categoryLabel,
      pointsCost: item.pointsCost,
      availability: item.availability,
      image: item.image,
      featured: Boolean(item.featured),
      spec: item.spec ?? null,
      sortOrder: raw?.sortOrder ?? 0,
    });
    setEditorOpen(true);
  };

  const handleSelectReward = (item: OmsRewardItem) => {
    setActiveItem(item);
    setDialogOpen(true);
  };

  const handleConfirmRedeem = async (item: OmsRewardItem, note?: string) => {
    if (!liveUser) return;
    setSubmittingRedemption(true);
    try {
      await omsApi.redeemReward(item.id, note);
      toast.success(`Redemption requested: ${item.name}`, {
        description: "XP will be deducted once an admin approves your request.",
      });
      await queryClient.invalidateQueries({ queryKey: omsKeys.rewards() });
      setDialogOpen(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to request redemption";
      toast.error(msg);
    } finally {
      setSubmittingRedemption(false);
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
        `Redemption ${action === "approve" ? "approved" : "rejected"}`
      );
      await queryClient.invalidateQueries({ queryKey: omsKeys.rewards() });
      await queryClient.invalidateQueries({ queryKey: omsKeys.season() });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update redemption";
      toast.error(msg);
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div className="font-oms relative min-h-screen bg-black text-zinc-100 overflow-x-hidden">
      {holidayEnabled && (
        <Suspense fallback={null}>
          <OmsHolidayBackdrop isLight={false} />
        </Suspense>
      )}
      <div className="relative mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-8 sm:py-8 lg:px-10 space-y-6 pb-28 md:pb-16">
        <OmsNav xpBalance={liveUser ? availableXp : null} isAdmin={isAdmin} />

        {accessError === "unauthenticated" ? (
          <div className="rounded-2xl border border-primary/25 bg-black p-8 sm:p-10 text-center space-y-4">
            <Lock className="w-8 h-8 text-primary mx-auto" />
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-white">Sign in required</h1>
              <p className="text-sm text-zinc-400 max-w-md mx-auto">
                OMS Swag & Rewards are private to assigned circle members. Sign in with your Evergreeners account to continue.
              </p>
            </div>
            <Link to="/login?redirect=%2Foms%2Frewards">
              <Button className="bg-primary text-primary-foreground hover:bg-primary/90">
                Sign In to Evergreeners
              </Button>
            </Link>
          </div>
        ) : accessError === "forbidden" ? (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-8 sm:p-10 text-center space-y-3">
            <Lock className="w-8 h-8 text-amber-400 mx-auto" />
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-white">OMS Access Restricted</h1>
              <p className="text-sm text-zinc-400 max-w-md mx-auto">
                You are signed in to Evergreeners, but OMS is a closed circle. An admin must assign you to an OMS Season before you can access OMS Swag.
              </p>
            </div>
          </div>
        ) : rewardsQuery.isLoading && !data ? (
          <EvergreenersLoader label="Loading OMS swag" />
        ) : apiError && !data ? (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-8 sm:p-10 text-center space-y-4">
            <p className="text-sm text-zinc-400">
              {apiError.message || "Failed to load OMS rewards."}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void rewardsQuery.refetch()}
              className="gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </Button>
          </div>
        ) : (
          <>
            {/* Unified OMS Header + XP Summary */}
            <header className="flex flex-col gap-6 border-b border-primary/25 pb-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-2 max-w-xl">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="font-serif text-2xl sm:text-4xl font-bold tracking-tight text-white">
                    Swag & Rewards
                  </h1>
                  {isAdmin && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={openAdminCreate}
                      className="rounded-xl h-8 px-3 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Swag
                    </Button>
                  )}
                </div>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Earn OMS XP from battles, judging, and finale episodes, then request hardware, apparel, and member credentials.
                </p>
              </div>

              {/* Member OMS XP Card */}
              <div className="rounded-2xl p-4 sm:p-5 border border-primary/25 bg-zinc-950/70 w-full lg:w-auto lg:min-w-[320px] space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs font-medium uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-primary" />
                    Available OMS XP
                  </span>
                  <span className="text-xs text-zinc-400 tabular-nums">
                    {totalXp.toLocaleString()} total XP
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-4">
                  <div className="text-3xl font-bold tracking-tight tabular-nums text-white">
                    {availableXp.toLocaleString()}{" "}
                    <span className="text-sm font-normal text-zinc-400">XP</span>
                  </div>
                  {pendingXp > 0 && (
                    <span className="text-xs text-amber-400 tabular-nums">
                      {pendingXp.toLocaleString()} XP pending
                    </span>
                  )}
                </div>

                <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between text-xs text-zinc-400 gap-2">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                    {affordableCount} affordable now
                  </span>
                  {nextUnlockable ? (
                    <span className="truncate">
                      {(nextUnlockable.pointsCost - availableXp).toLocaleString()} XP to {nextUnlockable.name}
                    </span>
                  ) : (
                    <span className="text-primary">All open rewards unlocked</span>
                  )}
                </div>
              </div>
            </header>

            {/* Position-based prizes & finalization notice */}
            {!prizesFinalized && (
              <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-5 py-4 text-sm text-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <strong className="font-semibold text-amber-300">
                    Prizes are yet to be finalized
                  </strong>{" "}
                  — Season swags run strictly by final leaderboard position. Members tied for the
                  same position receive the same prize.
                </div>
                {isAdmin && (
                  <Link
                    to="/oms/admin"
                    className="text-xs font-semibold text-amber-300 underline whitespace-nowrap shrink-0"
                  >
                    Manage in Admin
                  </Link>
                )}
              </div>
            )}

            {/* Category Filter Bar */}
            <section
              aria-label="Reward categories"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10"
            >
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
                {REWARD_CATEGORIES.map((category) => {
                  const isActive = selectedCategory === category.id;
                  return (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => setSelectedCategory(category.id)}
                      className={cn(
                        "inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap transition-all border",
                        isActive
                          ? "bg-primary/15 text-primary border-primary/40"
                          : "bg-zinc-900/70 text-zinc-400 border-white/10 hover:text-white hover:bg-zinc-900"
                      )}
                    >
                      <span>{category.label}</span>
                      <span
                        className={cn(
                          "text-[11px] tabular-nums px-1.5 py-0.5 rounded-md",
                          isActive
                            ? "bg-primary/20 text-primary"
                            : "bg-white/5 text-zinc-400"
                        )}
                      >
                        {categoryCounts[category.id]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOnlyAffordable((prev) => !prev)}
                className={cn(
                  "rounded-xl h-9 px-3.5 text-xs shrink-0 self-start sm:self-auto",
                  onlyAffordable
                    ? "border-primary/40 bg-primary/15 text-primary hover:bg-primary/20"
                    : "border-white/15 bg-zinc-950 text-zinc-300 hover:text-white"
                )}
              >
                Affordable only
              </Button>
            </section>

            {/* Catalogue Grid */}
            {filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-primary/20 bg-zinc-950/60 p-12 text-center space-y-3">
                <p className="text-base font-medium text-white">
                  No rewards match this filter.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-xl"
                  onClick={() => {
                    setSelectedCategory("all");
                    setOnlyAffordable(false);
                  }}
                >
                  Show all rewards
                </Button>
              </div>
            ) : (
              <div className="space-y-10" aria-label="Rewards catalogue">
                {POSITION_TIER_PRESETS.map((preset) => {
                  const tierItems = filteredItems.filter((item) => {
                    const pos = resolveClientRewardPosition(item);
                    return pos.positionMin === preset.positionMin;
                  });
                  if (tierItems.length === 0) return null;
                  return (
                    <section key={preset.id} className="space-y-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/10 pb-2.5">
                        <h2 className="text-xl font-bold text-white tracking-tight">
                          {preset.label}
                        </h2>
                        <span className="text-xs text-zinc-400">
                          {preset.positionMin === preset.positionMax
                            ? `Tied for ${preset.label} = same prize`
                            : `${tierItems.length} item${tierItems.length === 1 ? "" : "s"} in bracket`}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {tierItems.map((item, idx) => (
                          <RewardCard
                            key={item.id}
                            item={item}
                            userPoints={availableXp}
                            isRedeemed={pendingRewardIds.has(item.id)}
                            redemptionsOpen={redemptionsOpen}
                            isLight={false}
                            holidayEnabled={holidayEnabled}
                            hasSnowCap={holidayEnabled}
                            bulbIndex={idx}
                            onSelect={handleSelectReward}
                            onAdminEdit={isAdmin ? openAdminEdit : undefined}
                          />
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}

            {myRedemptions.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-lg font-semibold text-white">
                  Your Redemption Requests
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {myRedemptions.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-primary/20 bg-zinc-950/70 p-4 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-white truncate">
                          {r.rewardName}
                        </div>
                        <div className="text-xs text-zinc-400">
                          {r.xpCost.toLocaleString()} XP ·{" "}
                          {new Date(r.createdAt).toLocaleDateString()}
                        </div>
                        {r.note && (
                          <div className="text-xs text-zinc-400 mt-1 truncate">
                            Note: {r.note}
                          </div>
                        )}
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "capitalize shrink-0",
                          REDEMPTION_STATUS_STYLES[r.status]
                        )}
                      >
                        {r.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {isAdmin && adminRedemptions.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-lg font-semibold text-white">
                  Admin: Redemption Approvals
                </h2>
                <div className="grid gap-3">
                  {adminRedemptions.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-primary/20 bg-zinc-950/70 p-4 flex flex-wrap items-center justify-between gap-3 text-sm"
                    >
                      <div className="space-y-0.5">
                        <div className="font-medium text-white">
                          {r.userName} requested {r.rewardName} (
                          {r.xpCost.toLocaleString()} XP)
                        </div>
                        <div className="text-xs text-zinc-400">
                          Status: <span className="capitalize">{r.status}</span>
                          {" · "}
                          {new Date(r.createdAt).toLocaleDateString()}
                          {r.note ? ` · Note: ${r.note}` : ""}
                        </div>
                      </div>
                      {r.status === "pending" ? (
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            disabled={reviewingId === r.id}
                            onClick={() =>
                              handleReviewRedemption(r.id, "approve")
                            }
                            className="bg-emerald-500 text-black hover:bg-emerald-400"
                          >
                            {reviewingId === r.id
                              ? "Processing..."
                              : "Approve & Deduct XP"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={reviewingId === r.id}
                            onClick={() =>
                              handleReviewRedemption(r.id, "reject")
                            }
                          >
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <Badge
                          variant="outline"
                          className={cn(
                            "capitalize",
                            REDEMPTION_STATUS_STYLES[r.status]
                          )}
                        >
                          {r.status}
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <footer className="pt-4 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-zinc-500">
              <span>
                OMS XP is non-monetary and non-transferable. XP is deducted only when an admin approves your request.
              </span>
              <span>Open Minds Society / Evergreeners</span>
            </footer>
          </>
        )}
      </div>

      <RedemptionDialog
        item={activeItem}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        userPoints={availableXp}
        isRedeemed={activeItem ? pendingRewardIds.has(activeItem.id) : false}
        redemptionsOpen={redemptionsOpen}
        isLight={false}
        submitting={submittingRedemption}
        onConfirmRedeem={handleConfirmRedeem}
      />

      {isAdmin && (
        <RewardEditorDialog
          open={editorOpen}
          onOpenChange={setEditorOpen}
          item={editingItem}
          isLight={false}
          onSaved={() => {
            void queryClient.invalidateQueries({ queryKey: omsKeys.rewards() });
          }}
          onDeleted={() => {
            void queryClient.invalidateQueries({ queryKey: omsKeys.rewards() });
          }}
        />
      )}
    </div>
  );
}
