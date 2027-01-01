import { useEffect, useMemo, useRef, useState } from 'react';
import { OmsIcon } from '@/components/oms/OmsIcon';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { omsApi } from '@/lib/omsApi';
import {
    getFocusLabel,
    getSubNicheLabel,
    OMS_FOCUS_CATALOGUE,
    type OmsFocusDefinition,
    type OmsNicheChoice,
} from '@/lib/omsNiches';
import { cn } from '@/lib/utils';

interface SelectedNiche {
    focusId: string;
    subNicheId: string;
}

interface OmsNichePickerCardProps {
    seasonId: number;
    seasonName: string;
    locked: boolean;
    initialChoices: ReadonlyArray<OmsNicheChoice>;
    focusCatalogue?: ReadonlyArray<OmsFocusDefinition>;
    onSaved?: (choices: OmsNicheChoice[]) => void;
}

function toOrderedSelection(choices: ReadonlyArray<OmsNicheChoice>): SelectedNiche[] {
    return [...choices]
        .sort((a, b) => a.priority - b.priority)
        .map((c) => ({ focusId: c.focusId, subNicheId: c.subNicheId }));
}

function toSelectionKey(choices: ReadonlyArray<SelectedNiche>): string {
    return choices.map((c) => `${c.focusId}:${c.subNicheId}`).join('|');
}

export function OmsNichePickerCard({
    seasonId,
    seasonName,
    locked,
    initialChoices,
    focusCatalogue,
    onSaved,
}: OmsNichePickerCardProps) {
    const catalogue =
        focusCatalogue && focusCatalogue.length > 0 ? focusCatalogue : OMS_FOCUS_CATALOGUE;
    const [saving, setSaving] = useState(false);
    const orderedInitial = useMemo(() => toOrderedSelection(initialChoices), [initialChoices]);
    const initialKey = useMemo(() => toSelectionKey(orderedInitial), [orderedInitial]);
    const [savedChoices, setSavedChoices] = useState<SelectedNiche[]>(() => orderedInitial);
    const [selected, setSelected] = useState<SelectedNiche[]>(() => orderedInitial);
    const lastSyncedRef = useRef<{ seasonId: number; key: string }>({
        seasonId,
        key: initialKey,
    });

    useEffect(() => {
        if (
            lastSyncedRef.current.seasonId !== seasonId ||
            lastSyncedRef.current.key !== initialKey
        ) {
            lastSyncedRef.current = { seasonId, key: initialKey };
            setSavedChoices(orderedInitial);
            setSelected(orderedInitial);
        }
    }, [initialKey, orderedInitial, seasonId]);

    const savedKey = useMemo(() => toSelectionKey(savedChoices), [savedChoices]);
    const currentKey = useMemo(() => toSelectionKey(selected), [selected]);
    const hasUnsavedChanges = currentKey !== savedKey;

    const allSubNiches = useMemo<SelectedNiche[]>(
        () =>
            catalogue.flatMap((focus) =>
                focus.subNiches.map((sub) => ({
                    focusId: focus.id,
                    subNicheId: sub.id,
                }))
            ),
        [catalogue]
    );

    const priorityBySubNiche = useMemo(() => {
        const map = new Map<string, number>();
        selected.forEach((item, idx) => map.set(item.subNicheId, idx + 1));
        return map;
    }, [selected]);

    const allSelected =
        allSubNiches.length > 0 && selected.length === allSubNiches.length;

    const toggleOne = (focusId: string, subNicheId: string) => {
        setSelected((prev) => {
            const exists = prev.some((item) => item.subNicheId === subNicheId);
            if (exists) {
                return prev.filter((item) => item.subNicheId !== subNicheId);
            }
            return [...prev, { focusId, subNicheId }];
        });
    };

    const toggleSelectAll = () => {
        if (allSelected) {
            setSelected([]);
        } else {
            // Preserve existing priority order first, then append remaining sub-niches
            setSelected((prev) => {
                const seen = new Set(prev.map((item) => item.subNicheId));
                const rest = allSubNiches.filter((item) => !seen.has(item.subNicheId));
                return [...prev, ...rest];
            });
        }
    };

    const toggleFocusGroup = (focus: OmsFocusDefinition) => {
        const focusSubIds = new Set(focus.subNiches.map((s) => s.id));
        const allInFocusSelected = focus.subNiches.every((s) => priorityBySubNiche.has(s.id));
        setSelected((prev) => {
            if (allInFocusSelected) {
                return prev.filter((item) => !focusSubIds.has(item.subNicheId));
            }
            const seen = new Set(prev.map((item) => item.subNicheId));
            const additions = focus.subNiches
                .filter((s) => !seen.has(s.id))
                .map((s) => ({ focusId: focus.id, subNicheId: s.id }));
            return [...prev, ...additions];
        });
    };

    const handleSave = async () => {
        if (selected.length === 0) {
            toast.error('Tick at least one Focus & Sub-Niche to save your priorities.');
            return;
        }
        const choices: OmsNicheChoice[] = selected.map((item, idx) => ({
            focusId: item.focusId,
            subNicheId: item.subNicheId,
            priority: idx + 1,
        }));

        setSaving(true);
        try {
            const res = await omsApi.saveMyNiches(seasonId, choices);
            const nextOrdered = toOrderedSelection(res.choices);
            lastSyncedRef.current = { seasonId, key: toSelectionKey(nextOrdered) };
            setSavedChoices(nextOrdered);
            setSelected(nextOrdered);
            toast.success(`${res.choices.length} niche priorities saved & carried across seasons!`);
            onSaved?.(res.choices);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to save niche priorities');
        } finally {
            setSaving(false);
        }
    };

    return (
        <section
            id="oms-niche-picker"
            className="glass-nav rounded-3xl border border-primary/20 bg-primary/[0.04] p-4 sm:p-6 space-y-5 shadow-xl shadow-black/40"
        >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <OmsIcon name="explore" className="text-[18px] text-primary shrink-0" />
                        <h2 className="text-lg font-bold text-white">
                            Your Focus &amp; Sub-Niche Priorities
                        </h2>
                        <span className="font-mono text-xs text-primary tabular-nums">
                            {selected.length}/{allSubNiches.length} selected
                        </span>
                    </div>
                    <p className="text-sm text-muted-foreground max-w-2xl">
                        Tick the niches you want to compete in for {seasonName}. Boxes are ranked
                        in tick order (first ticked = #1 priority). Select as many as you like, or
                        use <strong className="text-white">Select All</strong>.
                    </p>
                </div>

                {locked ? (
                    <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-zinc-400 shrink-0">
                        <OmsIcon name="lock" className="text-[15px]" />
                        Locked for Draw
                    </div>
                ) : (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={toggleSelectAll}
                        className="border-primary/30 text-primary hover:bg-primary/10 shrink-0 self-start"
                    >
                        {allSelected ? 'Clear All' : 'Select All'}
                    </Button>
                )}
            </div>

            {locked ? (
                initialChoices.length === 0 ? (
                    <p className="text-sm text-zinc-500">No niches recorded before season lock.</p>
                ) : (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {[...initialChoices]
                            .sort((a, b) => a.priority - b.priority)
                            .map((choice) => (
                                <div
                                    key={choice.subNicheId}
                                    className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 flex items-center justify-between gap-3"
                                >
                                    <div className="min-w-0">
                                        <div className="text-sm font-semibold text-white truncate">
                                            {getSubNicheLabel(choice.subNicheId)}
                                        </div>
                                        <div className="text-xs text-muted-foreground truncate">
                                            {getFocusLabel(choice.focusId)}
                                        </div>
                                    </div>
                                    <span className="font-mono text-xs text-primary shrink-0">
                                        #{choice.priority}
                                    </span>
                                </div>
                            ))}
                    </div>
                )
            ) : (
                <>
                    {savedChoices.length > 0 && (
                        <div className="rounded-2xl border border-primary/25 bg-black/50 px-4 py-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-primary">
                                    Saved Priorities ({savedChoices.length}) · Recurring across seasons
                                </span>
                                {hasUnsavedChanges && (
                                    <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                                        Unsaved changes
                                    </span>
                                )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {savedChoices.slice(0, 6).map((item, idx) => (
                                    <span
                                        key={`${item.focusId}:${item.subNicheId}`}
                                        className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-200"
                                    >
                                        <span className="font-mono text-primary">#{idx + 1}</span>
                                        <span>{getSubNicheLabel(item.subNicheId)}</span>
                                    </span>
                                ))}
                                {savedChoices.length > 6 && (
                                    <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-400">
                                        +{savedChoices.length - 6} more
                                    </span>
                                )}
                            </div>
                        </div>
                    )}
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {catalogue.map((focus) => {
                            const groupSelectedCount = focus.subNiches.filter((s) =>
                                priorityBySubNiche.has(s.id)
                            ).length;
                            const allInGroup =
                                focus.subNiches.length > 0 &&
                                groupSelectedCount === focus.subNiches.length;

                            return (
                                <div
                                    key={focus.id}
                                    className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3"
                                >
                                    <div className="flex items-start justify-between gap-2 pb-2 border-b border-white/[0.06]">
                                        <div className="min-w-0">
                                            <h3 className="text-sm font-semibold text-white leading-snug">
                                                {focus.label}
                                            </h3>
                                            <p className="text-[11px] text-muted-foreground tabular-nums">
                                                {groupSelectedCount}/{focus.subNiches.length} ticked
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => toggleFocusGroup(focus)}
                                            className="text-xs font-medium text-primary hover:text-white transition-colors shrink-0 pt-0.5"
                                        >
                                            {allInGroup ? 'Clear' : 'All'}
                                        </button>
                                    </div>

                                    <div className="space-y-1.5">
                                        {focus.subNiches.map((sub) => {
                                            const priority = priorityBySubNiche.get(sub.id);
                                            const checked = priority !== undefined;
                                            return (
                                                <button
                                                    key={sub.id}
                                                    type="button"
                                                    role="checkbox"
                                                    aria-checked={checked}
                                                    onClick={() => toggleOne(focus.id, sub.id)}
                                                    className={cn(
                                                        'w-full flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left text-sm transition-colors',
                                                        checked
                                                            ? 'border-primary/40 bg-primary/10 text-white'
                                                            : 'border-white/[0.06] bg-black/40 text-zinc-300 hover:border-white/20 hover:bg-white/[0.04]'
                                                    )}
                                                >
                                                    <span className="flex items-center gap-2.5 min-w-0">
                                                        <span
                                                            aria-hidden="true"
                                                            className={cn(
                                                                'h-4 w-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors',
                                                                checked
                                                                    ? 'border-primary bg-primary text-black'
                                                                    : 'border-white/30 bg-black/60'
                                                            )}
                                                        >
                                                            {checked && (
                                                                <OmsIcon name="check" className="text-[14px]" />
                                                            )}
                                                        </span>
                                                        <span className="truncate">{sub.label}</span>
                                                    </span>
                                                    {checked && (
                                                        <span className="font-mono text-[11px] font-semibold text-primary shrink-0">
                                                            #{priority}
                                                        </span>
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <p className="text-xs text-muted-foreground">
                            {selected.length > 0
                                ? `Top picks: ${selected
                                      .slice(0, 3)
                                      .map((s, i) => `#${i + 1} ${getSubNicheLabel(s.subNicheId)}`)
                                      .join(' · ')}${selected.length > 3 ? ` +${selected.length - 3} more` : ''}`
                                : 'No niches ticked yet.'}
                        </p>
                        <Button
                            type="button"
                            disabled={saving}
                            onClick={handleSave}
                            className="w-full sm:w-auto font-semibold"
                        >
                            <OmsIcon name="save" className="text-[18px] mr-1.5" />
                            {saving
                                ? 'Saving...'
                                : `Save Priorities${selected.length > 0 ? ` (${selected.length})` : ''}`}
                        </Button>
                    </div>
                </>
            )}
        </section>
    );
}
