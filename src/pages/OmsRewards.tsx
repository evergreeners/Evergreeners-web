import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { omsKeys, useOmsRealtimeSync } from "@/lib/omsQuery";
import { Award, CheckCircle2, Lock, Moon, Plus, RefreshCw, Sun } from "lucide-react";
import {
  omsApi,
  type OmsAdminRedemptionDto,
  type OmsMyRedemptionDto,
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
  REWARD_CATEGORIES,
  type OmsRewardItem,
  type RewardCategoryId,
} from "@/data/omsRewards";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const LIGHT_THEME_VARS: CSSProperties = {
  ["--background" as string]: "0 0% 98%",
  ["--foreground" as string]: "0 0% 8%",
  ["--card" as string]: "0 0% 100%",
  ["--card-foreground" as string]: "0 0% 8%",
  ["--popover" as string]: "0 0% 100%",
  ["--popover-foreground" as string]: "0 0% 8%",
  ["--secondary" as string]: "0 0% 94%",
  ["--secondary-foreground" as string]: "0 0% 12%",
  ["--muted" as string]: "0 0% 92%",
  ["--muted-foreground" as string]: "0 0% 42%",
  ["--border" as string]: "0 0% 88%",
  ["--primary" as string]: "142 71% 36%",
  ["--primary-foreground" as string]: "0 0% 100%",
};

const REDEMPTION_STATUS_STYLES: Record<string, string> = {
  pending: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  approved: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
  rejected: "border-zinc-500/40 bg-zinc-500/10 text-muted-foreground",
};

export default function OmsRewards() {
  const { data: authSession, isPending: sessionPending } = useSession();
  const [catalogue, setCatalogue] = useState<OmsRewardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] =
    useState<RewardCategoryId>("all");
  const [onlyAffordable, setOnlyAffordable] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    if (typeof window === "undefined") return "dark";
    return window.localStorage.getItem("oms_rewards_theme") === "light"
      ? "light"
      : "dark";
  });
  const [liveUser, setLiveUser] = useState<{
    id: string;
    name: string;
    role: string | null;
    xpBalance: number;
    pendingXp: number;
    availableXp: number;
  } | null>(null);
  const [myRedemptions, setMyRedemptions] = useState<OmsMyRedemptionDto[]>([]);
  const [adminRedemptions, setAdminRedemptions] = useState<OmsAdminRedemptionDto[]>([]);
  const [accessError, setAccessError] = useState<"unauthenticated" | "forbidden" | null>(null);
  const [activeItem, setActiveItem] = useState<OmsRewardItem | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<OmsRewardItemDto | null>(null);
  const [submittingRedemption, setSubmittingRedemption] = useState(false);
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [holidayEnabled, setHolidayEnabled] = useState(() => getOmsHolidayEnabled());

  const queryClient = useQueryClient();
  const cachedRewards = queryClient.getQueryData<Awaited<ReturnType<typeof omsApi.getRewards>>>(omsKeys.rewards());
  const loadLiveRewards = useCallback(async (background = false) => {
    const existing = queryClient.getQueryData<Awaited<ReturnType<typeof omsApi.getRewards>>>(omsKeys.rewards());
    if (!existing && !background) {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const res = await omsApi.getRewards();
      queryClient.setQueryData(omsKeys.rewards(), res);
      setAccessError(null);
      setCatalogue(
        (res.items ?? []).map((item) => ({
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
        }))
      );
      if (res.currentUser) {
        const xpBalance = res.currentUser.xpBalance ?? 0;
        const availableXp = res.currentUser.availableXp ?? xpBalance;
        const pendingXp =
          res.currentUser.pendingXp ?? Math.max(0, xpBalance - availableXp);
        setLiveUser({
          id: res.currentUser.id,
          name: res.currentUser.name,
          role: res.currentUser.role,
          xpBalance,
          pendingXp,
          availableXp,
        });
        setCachedOmsIdentity({
          xpBalance: availableXp,
          isAdmin: Boolean(res.currentUser.isOmsAdmin || res.currentUser.role === "admin"),
        });
      } else {
        setLiveUser(null);
      }
      setMyRedemptions(res.myRedemptions ?? []);
      setAdminRedemptions(res.adminRedemptions ?? []);
    } catch (err: unknown) {
      const apiErr = err as { status?: number; message?: string };
      if (apiErr?.status === 401) {
        setAccessError("unauthenticated");
      } else if (apiErr?.status === 403) {
        setAccessError("forbidden");
      } else {
        setLoadError(apiErr?.message || "Failed to load OMS rewards from server.");
      }
    } finally {
      setLoading(false);
    }
  }, [queryClient]);

  useEffect(() => {
    if (cachedRewards) {
      setCatalogue(
        (cachedRewards.items ?? []).map((item) => ({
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
        }))
      );
      setMyRedemptions(cachedRewards.myRedemptions ?? []);
      setAdminRedemptions(cachedRewards.adminRedemptions ?? []);
      setLoading(false);
    }
    if (sessionPending) return;
    loadLiveRewards(Boolean(cachedRewards));
    omsApi
      .getHolidayMode()
      .then((res) => {
        setHolidayEnabled(res.holidayEnabled);
        setOmsHolidayEnabled(res.holidayEnabled);
      })
      .catch(() => {});
  }, [loadLiveRewards, sessionPending, authSession?.session?.token]);

  const syncRewards = useCallback(() => {
    void loadLiveRewards(true);
  }, [loadLiveRewards]);

  useOmsRealtimeSync(!accessError && Boolean(liveUser), syncRewards);

  const isLight = theme === "light";
  const isAdmin = Boolean(liveUser?.isOmsAdmin || liveUser?.role === "admin");
  const userPoints = liveUser?.availableXp ?? 0;
  const redemptionsOpen = liveUser !== null;

  const openAdminCreate = () => {
    setEditingItem(null);
    setEditorOpen(true);
  };

  const openAdminEdit = (item: OmsRewardItem) => {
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
      sortOrder: 0,
    });
    setEditorOpen(true);
  };

  const pendingRewardIds = useMemo(
    () =>
      new Set(
        myRedemptions
          .filter((r) => r.status === "pending")
          .map((r) => r.rewardId)
      ),
    [myRedemptions]
  );

  const toggleTheme = () => {
    const next = isLight ? "dark" : "light";
    setTheme(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("oms_rewards_theme", next);
    }
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<RewardCategoryId, number> = {
      all: catalogue.length,
      digital: 0,
      small: 0,
      mid: 0,
      premium: 0,
    };
    for (const item of catalogue) {
      counts[item.category] += 1;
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
        (item.availability === "coming_soon" || userPoints < item.pointsCost)
      ) {
        return false;
      }
      return true;
    });
  }, [catalogue, selectedCategory, onlyAffordable, userPoints]);

  const affordableCount = useMemo(
    () =>
      catalogue.filter(
        (item) =>
          item.availability !== "coming_soon" && userPoints >= item.pointsCost
      ).length,
    [catalogue, userPoints]
  );

  const nextUnlockable = useMemo(() => {
    const locked = catalogue
      .filter(
        (item) =>
          item.availability !== "coming_soon" && item.pointsCost > userPoints
      )
      .sort((a, b) => a.pointsCost - b.pointsCost);
    return locked[0] ?? null;
  }, [catalogue, userPoints]);

  const handleSelectReward = (item: OmsRewardItem) => {
    setActiveItem(item);
    setDialogOpen(true);
  };

  const handleConfirmRedeem = async (
    item: OmsRewardItem,
    note?: string
  ): Promise<boolean> => {
    if (!liveUser) return false;
    setSubmittingRedemption(true);
    try {
      await omsApi.redeemReward(item.id, note);
      toast.success(`Redemption requested: ${item.name}`, {
        description: "Your OMS XP will be deducted once an admin approves your request.",
      });
      await loadLiveRewards();
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to request redemption";
      toast.error(msg);
      return false;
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
        action === "approve"
          ? "Redemption approved and OMS XP deducted."
          : "Redemption rejected."
      );
      await loadLiveRewards();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update redemption";
      toast.error(msg);
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div
      style={isLight ? LIGHT_THEME_VARS : undefined}
      className={cn(
        "font-oms relative min-h-screen pb-28 md:pb-16 transition-colors duration-200",
        isLight ? "bg-background text-foreground" : "bg-black text-zinc-100"
      )}
    >
      {holidayEnabled && (
        <Suspense fallback={null}>
          <OmsHolidayBackdrop isLight={isLight} />
        </Suspense>
      )}
      <main className="relative z-20 w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 pt-8 md:pt-10 space-y-8">
        <OmsNav isLight={isLight} xpBalance={liveUser?.availableXp ?? null} isAdmin={isAdmin} />
        {accessError === "unauthenticated" ? (
          <div className="rounded-2xl border border-primary/25 bg-black p-10 text-center space-y-4">
            <Lock className="w-8 h-8 text-primary mx-auto" />
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">Sign in required</h2>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                OMS Rewards are private to assigned circle members. Sign in with your Evergreeners account to continue.
              </p>
            </div>
            <Link to="/login?redirect=%2Foms%2Frewards">
              <Button>Sign In to Evergreeners</Button>
            </Link>
          </div>
        ) : accessError === "forbidden" ? (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-10 text-center space-y-3">
            <Lock className="w-8 h-8 text-amber-400 mx-auto" />
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">OMS Access Restricted</h2>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                You are signed in to Evergreeners, but OMS is a closed circle. An admin must assign you to an OMS Season before you can access OMS Rewards.
              </p>
            </div>
          </div>
        ) : loading && catalogue.length === 0 ? (
          <EvergreenersLoader label="Loading OMS rewards" />
        ) : loadError && catalogue.length === 0 ? (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-10 text-center space-y-4">
            <p className="text-sm text-muted-foreground">{loadError}</p>
            <Button variant="outline" size="sm" onClick={loadLiveRewards} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </Button>
          </div>
        ) : (
        <>
        {/* Editorial Intro + XP Summary */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Badge
                variant="outline"
                className={cn(
                  "px-3 py-1 text-xs font-medium",
                  isLight
                    ? "border-emerald-600/30 bg-emerald-50 text-emerald-700"
                    : "border-primary/30 bg-primary/10 text-primary"
                )}
              >
                Open Minds Society / Rewards
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={toggleTheme}
                aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
                className={cn(
                  "rounded-xl h-7 px-2.5 text-xs gap-1.5",
                  isLight
                    ? "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100"
                    : "border-primary/25 bg-secondary/40 text-muted-foreground hover:text-foreground"
                )}
              >
                {isLight ? (
                  <>
                    <Moon className="w-3.5 h-3.5" />
                    Dark
                  </>
                ) : (
                  <>
                    <Sun className="w-3.5 h-3.5" />
                    Light
                  </>
                )}
              </Button>
              {isAdmin && (
                <Button
                  type="button"
                  size="sm"
                  onClick={openAdminCreate}
                  className="rounded-xl h-7 px-2.5 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Swag
                </Button>
              )}
            </div>

            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
              Your effort. <span className="text-primary">Your rewards.</span>
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
              Earn OMS XP from battles, judging, and finale episodes, then request
              hardware, apparel, and member credentials.
            </p>
          </div>

          {/* Member OMS XP Card */}
          <div
            data-snow-cap
            className={cn(
              "rounded-2xl p-5 border min-w-[280px] sm:min-w-[320px] space-y-3",
              isLight
                ? "bg-white border-zinc-200 shadow-sm"
                : "bg-card/80 border-primary/20"
            )}
          >
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-primary" />
                Available OMS XP
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {(liveUser?.xpBalance ?? 0).toLocaleString()} total XP
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-4">
              <div className="text-3xl font-bold tracking-tight tabular-nums">
                {userPoints.toLocaleString()}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  XP
                </span>
              </div>
              {liveUser && liveUser.pendingXp > 0 && (
                <span className="text-xs text-amber-500 tabular-nums">
                  {liveUser.pendingXp.toLocaleString()} XP pending
                </span>
              )}
            </div>

            <div
              className={cn(
                "pt-2 border-t flex items-center justify-between text-xs text-muted-foreground gap-3",
                isLight ? "border-zinc-200" : "border-primary/20"
              )}
            >
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                {affordableCount} affordable now
              </span>
              {nextUnlockable ? (
                <span className="truncate">
                  {(nextUnlockable.pointsCost - userPoints).toLocaleString()}{" "}
                  XP to {nextUnlockable.name}
                </span>
              ) : (
                <span className="text-primary">All open rewards unlocked</span>
              )}
            </div>
          </div>
        </section>

        {/* Category Filter Bar */}
        <section
          aria-label="Reward categories"
          className={cn(
            "flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b",
            isLight ? "border-zinc-200" : "border-primary/20"
          )}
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
                      ? isLight
                        ? "bg-emerald-50 text-emerald-700 border-emerald-600/40"
                        : "bg-primary/15 text-primary border-primary/40"
                      : isLight
                        ? "bg-white text-zinc-600 border-zinc-200 hover:text-zinc-900 hover:bg-zinc-100"
                        : "bg-secondary/40 text-muted-foreground border-white/5 hover:text-foreground hover:bg-secondary/70"
                  )}
                >
                  <span>{category.label}</span>
                  <span
                    className={cn(
                      "text-[11px] tabular-nums px-1.5 py-0.5 rounded-md",
                      isActive
                        ? isLight
                          ? "bg-emerald-600/15 text-emerald-700"
                          : "bg-primary/20 text-primary"
                        : isLight
                          ? "bg-zinc-100 text-zinc-600"
                          : "bg-white/5 text-muted-foreground"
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
                ? isLight
                  ? "border-emerald-600/40 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  : "border-primary/40 bg-primary/15 text-primary hover:bg-primary/20"
                : isLight
                  ? "border-zinc-300 text-zinc-700 hover:bg-zinc-100"
                  : "border-primary/20 text-muted-foreground hover:text-foreground"
            )}
          >
            Affordable only
          </Button>
        </section>

        {/* Catalogue Grid */}
        {filteredItems.length === 0 ? (
          <div
            className={cn(
              "rounded-2xl border p-12 text-center space-y-3",
              isLight ? "bg-white border-zinc-200" : "bg-black border-primary/20"
            )}
          >
            <p className="text-base font-medium">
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
          <section
            aria-label="Rewards catalogue"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {filteredItems.map((item, idx) => (
              <RewardCard
                key={item.id}
                item={item}
                userPoints={userPoints}
                isRedeemed={pendingRewardIds.has(item.id)}
                redemptionsOpen={redemptionsOpen}
                isLight={isLight}
                holidayEnabled={holidayEnabled}
                hasSnowCap={idx < 3}
                bulbIndex={idx}
                onSelect={handleSelectReward}
                onAdminEdit={isAdmin ? openAdminEdit : undefined}
              />
            ))}
          </section>
        )}

        {myRedemptions.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Your Redemption Requests</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {myRedemptions.map((r) => (
                <div
                  key={r.id}
                  className={cn(
                    "rounded-xl border p-4 flex items-center justify-between gap-3 text-sm",
                    isLight ? "bg-white border-zinc-200" : "bg-card/60 border-primary/20"
                  )}
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{r.rewardName}</div>
                    <div className="text-xs text-muted-foreground">
                      {r.xpCost.toLocaleString()} XP · {new Date(r.createdAt).toLocaleDateString()}
                    </div>
                    {r.note && (
                      <div className="text-xs text-muted-foreground mt-1 truncate">
                        Note: {r.note}
                      </div>
                    )}
                  </div>
                  <Badge
                    variant="outline"
                    className={cn("capitalize shrink-0", REDEMPTION_STATUS_STYLES[r.status])}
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
            <h2 className="text-lg font-semibold">Admin: Redemption Approvals</h2>
            <div className="grid gap-2">
              {adminRedemptions.map((r) => (
                <div
                  key={r.id}
                  className={cn(
                    "rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 text-sm",
                    isLight ? "bg-white border-zinc-200" : "bg-card/60 border-primary/20"
                  )}
                >
                  <div className="space-y-0.5">
                    <div className="font-medium">
                      {r.userName} requested {r.rewardName} ({r.xpCost.toLocaleString()} XP)
                    </div>
                    <div className="text-xs text-muted-foreground">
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
                        onClick={() => handleReviewRedemption(r.id, "approve")}
                        className="bg-emerald-500 text-black hover:bg-emerald-400"
                      >
                        {reviewingId === r.id ? "Processing..." : "Approve & Deduct XP"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={reviewingId === r.id}
                        onClick={() => handleReviewRedemption(r.id, "reject")}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : (
                    <Badge
                      variant="outline"
                      className={cn("capitalize", REDEMPTION_STATUS_STYLES[r.status])}
                    >
                      {r.status}
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Quiet footer note */}
        <footer
          className={cn(
            "pt-4 border-t flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-muted-foreground",
            isLight ? "border-zinc-200" : "border-white/5"
          )}
        >
          <span>
            OMS XP is non-monetary and non-transferable. XP is deducted only when an admin approves your request.
          </span>
          <span>Open Minds Society / Evergreeners</span>
        </footer>
        </>
        )}
      </main>

      <RedemptionDialog
        item={activeItem}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        userPoints={userPoints}
        isRedeemed={activeItem ? pendingRewardIds.has(activeItem.id) : false}
        redemptionsOpen={redemptionsOpen}
        isLight={isLight}
        submitting={submittingRedemption}
        onConfirmRedeem={handleConfirmRedeem}
      />

      {isAdmin && (
        <RewardEditorDialog
          open={editorOpen}
          onOpenChange={setEditorOpen}
          item={editingItem}
          isLight={isLight}
          onSaved={() => {
            loadLiveRewards();
          }}
          onDeleted={() => {
            loadLiveRewards();
          }}
        />
      )}
    </div>
  );
}
