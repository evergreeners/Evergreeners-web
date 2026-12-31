import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Gift, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { RewardEditorDialog } from '@/components/oms/RewardEditorDialog';
import { omsApi, type OmsRewardItemDto } from '@/lib/omsApi';
import { omsKeys } from '@/lib/omsQuery';
import {
    POSITION_TIER_PRESETS,
    resolveClientRewardPosition,
    type PositionTierPreset,
} from '@/data/omsRewards';

export function OmsPositionPrizesAdmin() {
    const queryClient = useQueryClient();
    const [editorOpen, setEditorOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<OmsRewardItemDto | null>(null);
    const [defaultPos, setDefaultPos] = useState<PositionTierPreset | null>(null);
    const [togglingStatus, setTogglingStatus] = useState(false);

    const rewardsQuery = useQuery({
        queryKey: omsKeys.rewards(),
        queryFn: () => omsApi.getRewards(),
        staleTime: 30_000,
    });

    const items = rewardsQuery.data?.items ?? [];
    const prizesFinalized = Boolean(rewardsQuery.data?.prizesFinalized);

    const handleToggleFinalized = async (checked: boolean) => {
        setTogglingStatus(true);
        try {
            await omsApi.setPrizesFinalized(checked);
            toast.success(
                checked ? 'Prizes marked as finalized' : 'Prizes marked as yet to be finalized'
            );
            void queryClient.invalidateQueries({ queryKey: omsKeys.rewards() });
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to update prize status');
        } finally {
            setTogglingStatus(false);
        }
    };

    const openAddForPreset = (preset: PositionTierPreset) => {
        setEditingItem(null);
        setDefaultPos(preset);
        setEditorOpen(true);
    };

    const openEdit = (item: OmsRewardItemDto) => {
        setDefaultPos(null);
        setEditingItem(item);
        setEditorOpen(true);
    };

    return (
        <section className="min-w-0 rounded-2xl border border-primary/25 bg-black p-4 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                    <div className="flex items-center gap-2 text-white font-semibold">
                        <Gift className="h-4 w-4 text-emerald-400" />
                        <span>Position-Based Prizes</span>
                    </div>
                    <p className="text-xs text-zinc-400">
                        Assign swags to leaderboard positions. Tied members share the same prize.
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                        <Switch
                            id="prizes-finalized-switch"
                            checked={prizesFinalized}
                            disabled={togglingStatus}
                            onCheckedChange={handleToggleFinalized}
                        />
                        <Label htmlFor="prizes-finalized-switch" className="text-xs text-zinc-300">
                            {prizesFinalized ? 'Prizes finalized' : 'Yet to be finalized'}
                        </Label>
                    </div>
                </div>
            </div>

            {!prizesFinalized && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-200">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                    <span>
                        Public pages currently display that prizes are{' '}
                        <strong>yet to be finalized</strong> and run based on final position.
                    </span>
                </div>
            )}

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {POSITION_TIER_PRESETS.map((preset) => {
                    const tierItems = items.filter((item) => {
                        const pos = resolveClientRewardPosition(item);
                        return pos.positionMin === preset.positionMin;
                    });
                    return (
                        <div
                            key={preset.id}
                            className="rounded-xl border border-white/10 bg-zinc-950/70 p-4 flex flex-col justify-between gap-3"
                        >
                            <div className="space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-sm font-semibold text-white">
                                        {preset.label}
                                    </h3>
                                    <span className="text-xs text-zinc-500">
                                        {tierItems.length} item{tierItems.length === 1 ? '' : 's'}
                                    </span>
                                </div>
                                {tierItems.length === 0 ? (
                                    <p className="text-xs text-zinc-500">
                                        No prize assigned yet.
                                    </p>
                                ) : (
                                    <ul className="space-y-1.5">
                                        {tierItems.map((item) => (
                                            <li
                                                key={item.id}
                                                className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-black/50 px-2.5 py-1.5 text-xs"
                                            >
                                                <span className="text-zinc-200 truncate">
                                                    {item.name}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => openEdit(item)}
                                                    className="text-zinc-400 hover:text-emerald-400 shrink-0"
                                                    aria-label={`Edit ${item.name}`}
                                                >
                                                    <Pencil className="h-3.5 w-3.5" />
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                            <Button
                                size="sm"
                                variant="outline"
                                className="w-full border-primary/30 text-xs"
                                onClick={() => openAddForPreset(preset)}
                            >
                                <Plus className="h-3.5 w-3.5 mr-1.5" />
                                Add Prize to {preset.label}
                            </Button>
                        </div>
                    );
                })}
            </div>

            <RewardEditorDialog
                open={editorOpen}
                onOpenChange={setEditorOpen}
                item={editingItem}
                defaultPosition={defaultPos}
                onSaved={() => {
                    void queryClient.invalidateQueries({ queryKey: omsKeys.rewards() });
                }}
                onDeleted={() => {
                    void queryClient.invalidateQueries({ queryKey: omsKeys.rewards() });
                }}
            />
        </section>
    );
}
