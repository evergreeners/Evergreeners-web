import { useEffect, useMemo, useState } from 'react';
import { Check, Compass, Lock, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { omsApi } from '@/lib/omsApi';
import {
    getFocusLabel,
    getSubNicheLabel,
    OMS_FOCUS_CATALOGUE,
    type OmsFocusDefinition,
    type OmsNicheChoice,
} from '@/lib/omsNiches';

interface SlotState {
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

const PRIORITY_META = [
    { priority: 1 as const, label: '#1 Primary Niche', hint: 'Highest priority for battles' },
    { priority: 2 as const, label: '#2 Secondary Niche', hint: 'Used when #1 has fewer peers' },
    { priority: 3 as const, label: '#3 Tertiary Niche', hint: 'Extra overlap safety net' },
];

export function OmsNichePickerCard({
    seasonId,
    seasonName,
    locked,
    initialChoices,
    focusCatalogue,
    onSaved,
}: OmsNichePickerCardProps) {
    const catalogue = focusCatalogue && focusCatalogue.length > 0 ? focusCatalogue : OMS_FOCUS_CATALOGUE;
    const [saving, setSaving] = useState(false);

    const buildSlots = (choices: ReadonlyArray<OmsNicheChoice>): [SlotState, SlotState, SlotState] => {
        const byPriority = new Map(choices.map((c) => [c.priority, c]));
        return [
            {
                focusId: byPriority.get(1)?.focusId ?? '',
                subNicheId: byPriority.get(1)?.subNicheId ?? '',
            },
            {
                focusId: byPriority.get(2)?.focusId ?? '',
                subNicheId: byPriority.get(2)?.subNicheId ?? '',
            },
            {
                focusId: byPriority.get(3)?.focusId ?? '',
                subNicheId: byPriority.get(3)?.subNicheId ?? '',
            },
        ];
    };

    const [slots, setSlots] = useState<[SlotState, SlotState, SlotState]>(() =>
        buildSlots(initialChoices)
    );

    useEffect(() => {
        setSlots(buildSlots(initialChoices));
    }, [initialChoices, seasonId]);

    const selectedSubNiches = useMemo(
        () => new Set(slots.map((s) => s.subNicheId).filter(Boolean)),
        [slots]
    );

    const handleFocusChange = (idx: 0 | 1 | 2, focusId: string) => {
        setSlots((prev) => {
            const next: [SlotState, SlotState, SlotState] = [...prev] as [
                SlotState,
                SlotState,
                SlotState,
            ];
            next[idx] = { focusId, subNicheId: '' };
            return next;
        });
    };

    const handleSubNicheChange = (idx: 0 | 1 | 2, subNicheId: string) => {
        setSlots((prev) => {
            const next: [SlotState, SlotState, SlotState] = [...prev] as [
                SlotState,
                SlotState,
                SlotState,
            ];
            next[idx] = { ...next[idx], subNicheId };
            return next;
        });
    };

    const handleSave = async () => {
        const choices: OmsNicheChoice[] = [];
        for (let idx = 0; idx < 3; idx++) {
            const slot = slots[idx];
            if (!slot.focusId && !slot.subNicheId) continue;
            if (!slot.focusId || !slot.subNicheId) {
                toast.error(`Select both a Focus and Sub-Niche for priority #${idx + 1}.`);
                return;
            }
            choices.push({
                focusId: slot.focusId,
                subNicheId: slot.subNicheId,
                priority: (idx + 1) as 1 | 2 | 3,
            });
        }

        if (choices.length === 0) {
            toast.error('Select at least your #1 Focus & Sub-Niche priority.');
            return;
        }

        const uniqueSubs = new Set(choices.map((c) => c.subNicheId));
        if (uniqueSubs.size !== choices.length) {
            toast.error('Each priority must use a different Sub-Niche.');
            return;
        }

        setSaving(true);
        try {
            const res = await omsApi.saveMyNiches(seasonId, choices);
            toast.success('Focus & Sub-Niche priorities saved!');
            onSaved?.(res.choices);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to save niche priorities');
        } finally {
            setSaving(false);
        }
    };

    const savedCount = initialChoices.length;

    return (
        <section
            id="oms-niche-picker"
            className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/[0.06] via-black to-black p-6 space-y-5"
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <div className="flex items-center gap-2">
                        <Compass className="h-4 w-4 text-emerald-400" />
                        <h2 className="text-lg font-bold text-white">
                            Your Focus &amp; Sub-Niche Priorities
                        </h2>
                        <Badge
                            variant="outline"
                            className={
                                savedCount >= 1
                                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs'
                                    : 'border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs'
                            }
                        >
                            {savedCount > 0 ? (
                                <>
                                    <Check className="h-3 w-3 mr-1" />
                                    {savedCount}/3 Saved
                                </>
                            ) : (
                                'Action Needed'
                            )}
                        </Badge>
                    </div>
                    <p className="text-sm text-zinc-400 max-w-2xl">
                        Pick up to 3 ranked niches for {seasonName}. You&apos;ll only be matched for Stage 1 Battles with members who share your Sub-Niche or parent Focus.
                    </p>
                </div>

                {locked && (
                    <Badge className="bg-zinc-800 text-zinc-300 border-white/10">
                        <Lock className="h-3 w-3 mr-1" />
                        Locked for Draw
                    </Badge>
                )}
            </div>

            {locked ? (
                initialChoices.length === 0 ? (
                    <p className="text-sm text-zinc-500">No niches recorded before season lock.</p>
                ) : (
                    <div className="grid gap-3 sm:grid-cols-3">
                        {initialChoices.map((choice) => (
                            <div
                                key={choice.priority}
                                className="rounded-xl border border-primary/25 bg-black/80 p-3.5 space-y-1"
                            >
                                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                                    Priority #{choice.priority}
                                </div>
                                <div className="text-sm font-semibold text-white">
                                    {getSubNicheLabel(choice.subNicheId)}
                                </div>
                                <div className="text-xs text-zinc-400">
                                    {getFocusLabel(choice.focusId)}
                                </div>
                            </div>
                        ))}
                    </div>
                )
            ) : (
                <>
                    <div className="grid gap-4 md:grid-cols-3">
                        {PRIORITY_META.map((meta, rawIdx) => {
                            const idx = rawIdx as 0 | 1 | 2;
                            const slot = slots[idx];
                            const selectedFocus = catalogue.find((f) => f.id === slot.focusId);
                            const subOptions = selectedFocus?.subNiches ?? [];

                            return (
                                <div
                                    key={meta.priority}
                                    className="rounded-xl border border-white/10 bg-black/80 p-4 space-y-3"
                                >
                                    <div>
                                        <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                                            {meta.label}
                                        </div>
                                        <div className="text-[11px] text-zinc-500 mt-0.5">
                                            {meta.hint}
                                        </div>
                                    </div>

                                    <div className="space-y-2.5">
                                        <select
                                            aria-label={`Priority ${meta.priority} Focus`}
                                            value={slot.focusId}
                                            onChange={(e) => handleFocusChange(idx, e.target.value)}
                                            className="h-10 w-full rounded-lg border border-primary/25 bg-black px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                        >
                                            <option value="">Choose Focus discipline...</option>
                                            {catalogue.map((focus) => (
                                                <option key={focus.id} value={focus.id}>
                                                    {focus.label}
                                                </option>
                                            ))}
                                        </select>

                                        <select
                                            aria-label={`Priority ${meta.priority} Sub-Niche`}
                                            disabled={!selectedFocus}
                                            value={slot.subNicheId}
                                            onChange={(e) =>
                                                handleSubNicheChange(idx, e.target.value)
                                            }
                                            className="h-10 w-full rounded-lg border border-primary/25 bg-black px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-45"
                                        >
                                            <option value="">
                                                {selectedFocus
                                                    ? 'Choose Sub-Niche...'
                                                    : 'Select a Focus first'}
                                            </option>
                                            {subOptions.map((sub) => {
                                                const takenElsewhere =
                                                    selectedSubNiches.has(sub.id) &&
                                                    slot.subNicheId !== sub.id;
                                                return (
                                                    <option
                                                        key={sub.id}
                                                        value={sub.id}
                                                        disabled={takenElsewhere}
                                                    >
                                                        {sub.label}
                                                        {takenElsewhere ? ' (already chosen)' : ''}
                                                    </option>
                                                );
                                            })}
                                        </select>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <p className="text-xs text-zinc-500">
                            Tip: Filling all 3 priorities improves match diversity and prevents lone-wolf warnings.
                        </p>
                        <Button
                            type="button"
                            disabled={saving}
                            onClick={handleSave}
                            className="bg-emerald-500 text-black hover:bg-emerald-400 font-semibold"
                        >
                            <Save className="h-4 w-4 mr-1.5" />
                            {saving ? 'Saving...' : 'Save My Priorities'}
                        </Button>
                    </div>
                </>
            )}
        </section>
    );
}
