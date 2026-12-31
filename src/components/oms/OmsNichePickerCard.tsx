import { useEffect, useMemo, useState } from 'react';
import { Check, Compass, Lock, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { omsApi } from '@/lib/omsApi';
import {
    getFocusLabel,
    getSubNicheLabel,
    OMS_FOCUS_CATALOGUE,
    OMS_MAX_NICHE_PRIORITIES,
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

function getPriorityLabel(priority: number): { label: string; hint: string } {
    if (priority === 1) {
        return { label: '#1 Primary Niche', hint: 'Highest priority for battles' };
    }
    if (priority === 2) {
        return { label: '#2 Secondary Niche', hint: 'Used when #1 has fewer peers' };
    }
    if (priority === 3) {
        return { label: '#3 Tertiary Niche', hint: 'Extra overlap safety net' };
    }
    return {
        label: `#${priority} Priority Niche`,
        hint: 'Additional mutual-match option',
    };
}

function buildSlots(choices: ReadonlyArray<OmsNicheChoice>): SlotState[] {
    const sorted = [...choices].sort((a, b) => a.priority - b.priority);
    const slotCount = Math.min(OMS_MAX_NICHE_PRIORITIES, Math.max(3, sorted.length));
    const slots: SlotState[] = [];
    for (let i = 0; i < slotCount; i++) {
        slots.push({
            focusId: sorted[i]?.focusId ?? '',
            subNicheId: sorted[i]?.subNicheId ?? '',
        });
    }
    return slots;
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
    const [slots, setSlots] = useState<SlotState[]>(() => buildSlots(initialChoices));

    useEffect(() => {
        setSlots(buildSlots(initialChoices));
    }, [initialChoices, seasonId]);

    const selectedSubNiches = useMemo(
        () => new Set(slots.map((s) => s.subNicheId).filter(Boolean)),
        [slots]
    );

    const handleFocusChange = (idx: number, focusId: string) => {
        setSlots((prev) =>
            prev.map((slot, i) => (i === idx ? { focusId, subNicheId: '' } : slot))
        );
    };

    const handleSubNicheChange = (idx: number, subNicheId: string) => {
        setSlots((prev) =>
            prev.map((slot, i) => (i === idx ? { ...slot, subNicheId } : slot))
        );
    };

    const handleAddSlot = () => {
        if (slots.length >= OMS_MAX_NICHE_PRIORITIES) return;
        setSlots((prev) => [...prev, { focusId: '', subNicheId: '' }]);
    };

    const handleRemoveSlot = (idx: number) => {
        if (slots.length <= 1) return;
        setSlots((prev) => prev.filter((_, i) => i !== idx));
    };

    const handleSave = async () => {
        const choices: OmsNicheChoice[] = [];
        for (let idx = 0; idx < slots.length; idx++) {
            const slot = slots[idx];
            if (!slot.focusId && !slot.subNicheId) continue;
            if (!slot.focusId || !slot.subNicheId) {
                toast.error(`Select both a Focus and Sub-Niche for priority #${idx + 1}.`);
                return;
            }
            choices.push({
                focusId: slot.focusId,
                subNicheId: slot.subNicheId,
                priority: choices.length + 1,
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
            toast.success(`${res.choices.length} Focus & Sub-Niche priorities saved!`);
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
            className="glass-nav rounded-3xl border border-primary/20 bg-primary/[0.04] p-6 space-y-5 shadow-xl shadow-black/40"
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <Compass className="h-4 w-4 text-primary" />
                        <h2 className="text-lg font-bold text-white">
                            Your Focus &amp; Sub-Niche Priorities
                        </h2>
                        <Badge
                            variant="outline"
                            className={
                                savedCount >= 1
                                    ? 'border-primary/40 bg-primary/10 text-primary text-xs'
                                    : 'border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs'
                            }
                        >
                            {savedCount > 0 ? (
                                <>
                                    <Check className="h-3 w-3 mr-1" />
                                    {savedCount} Saved
                                </>
                            ) : (
                                'Action Needed'
                            )}
                        </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground max-w-2xl">
                        Pick up to {OMS_MAX_NICHE_PRIORITIES} ranked niches for {seasonName}. You&apos;ll only be matched for Stage 1 Battles with members who share your Sub-Niche or parent Focus.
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
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {initialChoices.map((choice) => (
                            <div
                                key={choice.priority}
                                className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-1"
                            >
                                <div className="text-[11px] font-mono uppercase tracking-wider text-primary">
                                    Priority #{choice.priority}
                                </div>
                                <div className="text-sm font-semibold text-white">
                                    {getSubNicheLabel(choice.subNicheId)}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                    {getFocusLabel(choice.focusId)}
                                </div>
                            </div>
                        ))}
                    </div>
                )
            ) : (
                <>
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {slots.map((slot, idx) => {
                            const meta = getPriorityLabel(idx + 1);
                            const selectedFocus = catalogue.find((f) => f.id === slot.focusId);
                            const subOptions = selectedFocus?.subNiches ?? [];

                            return (
                                <div
                                    key={idx}
                                    className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3 transition-colors hover:border-primary/25"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <div className="text-xs font-mono uppercase tracking-wider text-primary">
                                                {meta.label}
                                            </div>
                                            <div className="text-[11px] text-muted-foreground mt-0.5">
                                                {meta.hint}
                                            </div>
                                        </div>
                                        {slots.length > 1 && idx >= 1 && (
                                            <button
                                                type="button"
                                                aria-label={`Remove priority ${idx + 1}`}
                                                onClick={() => handleRemoveSlot(idx)}
                                                className="text-zinc-500 hover:text-red-400 transition-colors p-1"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        )}
                                    </div>

                                    <div className="space-y-2.5">
                                        <select
                                            aria-label={`Priority ${idx + 1} Focus`}
                                            value={slot.focusId}
                                            onChange={(e) => handleFocusChange(idx, e.target.value)}
                                            className="h-10 w-full rounded-xl border border-primary/25 bg-black/80 px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary"
                                        >
                                            <option value="">Choose Focus discipline...</option>
                                            {catalogue.map((focus) => (
                                                <option key={focus.id} value={focus.id}>
                                                    {focus.label}
                                                </option>
                                            ))}
                                        </select>

                                        <select
                                            aria-label={`Priority ${idx + 1} Sub-Niche`}
                                            disabled={!selectedFocus}
                                            value={slot.subNicheId}
                                            onChange={(e) =>
                                                handleSubNicheChange(idx, e.target.value)
                                            }
                                            className="h-10 w-full rounded-xl border border-primary/25 bg-black/80 px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-45"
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
                        <div className="flex flex-wrap items-center gap-3">
                            {slots.length < OMS_MAX_NICHE_PRIORITIES && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={handleAddSlot}
                                    className="border-primary/30 text-primary hover:bg-primary/10"
                                >
                                    <Plus className="h-4 w-4 mr-1.5" />
                                    Add Priority ({slots.length}/{OMS_MAX_NICHE_PRIORITIES})
                                </Button>
                            )}
                            <p className="text-xs text-muted-foreground">
                                More ranked priorities improve match diversity and prevent lone-wolf warnings.
                            </p>
                        </div>
                        <Button
                            type="button"
                            disabled={saving}
                            onClick={handleSave}
                            className="font-semibold"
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
