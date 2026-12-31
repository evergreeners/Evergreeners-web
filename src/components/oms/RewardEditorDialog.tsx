import { useEffect, useState } from "react";
import { Trash2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CATEGORY_LABELS,
  POSITION_TIER_PRESETS,
  type PositionTierPreset,
  type RewardAvailability,
  type RewardCategoryId,
} from "@/data/omsRewards";
import { omsApi, type OmsRewardItemDto } from "@/lib/omsApi";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type CategoryValue = Exclude<RewardCategoryId, "all">;

interface RewardFormState {
  name: string;
  description: string;
  category: CategoryValue;
  pointsCost: string;
  availability: RewardAvailability;
  spec: string;
  image: string;
  featured: boolean;
  positionPreset: string;
}

const EMPTY_FORM: RewardFormState = {
  name: "",
  description: "",
  category: "mid",
  pointsCost: "500",
  availability: "available",
  spec: "",
  image: "/images/oms-rewards/oms-usbc-hub.webp",
  featured: false,
  positionPreset: "pos-4-6",
};

/**
 * Strips near-white border-connected backgrounds in the browser
 * so uploaded product photos sit cleanly on dark cards.
 */
async function stripWhiteBackgroundToDataUrl(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = dataUrl;
  });

  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;

  const isLightNeutral = (idx: number) => {
    const r = d[idx];
    const g = d[idx + 1];
    const b = d[idx + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    return min >= 232 && max - min <= 20;
  };

  const visited = new Uint8Array(w * h);
  const queue: number[] = [];

  const enqueue = (x: number, y: number) => {
    const p = y * w + x;
    if (!visited[p] && isLightNeutral(p * 4)) {
      visited[p] = 1;
      queue.push(p);
    }
  };

  for (let x = 0; x < w; x++) {
    enqueue(x, 0);
    enqueue(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    enqueue(0, y);
    enqueue(w - 1, y);
  }

  let head = 0;
  while (head < queue.length) {
    const p = queue[head++];
    d[p * 4 + 3] = 0;
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) enqueue(x - 1, y);
    if (x < w - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < h - 1) enqueue(x, y + 1);
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/png");
}

interface RewardEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: OmsRewardItemDto | null;
  defaultPosition?: PositionTierPreset | null;
  isLight?: boolean;
  onSaved: (item: OmsRewardItemDto, mode: "create" | "edit") => void;
  onDeleted?: (id: string) => void;
}

export function RewardEditorDialog({
  open,
  onOpenChange,
  item,
  defaultPosition = null,
  isLight = false,
  onSaved,
  onDeleted,
}: RewardEditorDialogProps) {
  const [form, setForm] = useState<RewardFormState>(EMPTY_FORM);
  const [autoStripBg, setAutoStripBg] = useState(true);
  const [processingImage, setProcessingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (item) {
      const matchedPreset = POSITION_TIER_PRESETS.find(
        (p) => p.positionMin === item.positionMin && p.positionMax === (item.positionMax ?? null)
      );
      setForm({
        name: item.name,
        description: item.description,
        category: item.category,
        pointsCost: String(item.pointsCost),
        availability: item.availability,
        spec: item.spec ?? "",
        image: item.image,
        featured: Boolean(item.featured),
        positionPreset: matchedPreset?.id ?? "pos-4-6",
      });
    } else {
      setForm({
        ...EMPTY_FORM,
        positionPreset: defaultPosition?.id ?? EMPTY_FORM.positionPreset,
      });
    }
  }, [item, defaultPosition, open]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingImage(true);
    try {
      const result = autoStripBg
        ? await stripWhiteBackgroundToDataUrl(file)
        : await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
      setForm((prev) => ({ ...prev, image: result }));
      toast.success(
        autoStripBg
          ? "Image uploaded with background removed"
          : "Image uploaded"
      );
    } catch {
      toast.error("Failed to process image file");
    } finally {
      setProcessingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    const description = form.description.trim();
    const points = Math.round(Number(form.pointsCost));

    if (!name || !description || !Number.isFinite(points) || points <= 0) {
      toast.error("Enter a valid name, description, and OMS XP cost.");
      return;
    }

    setSaving(true);
    try {
      const selectedPreset = POSITION_TIER_PRESETS.find((p) => p.id === form.positionPreset);
      const payload = {
        name,
        description,
        category: form.category,
        categoryLabel: CATEGORY_LABELS[form.category],
        pointsCost: points,
        availability: form.availability,
        image: form.image.trim() || "/images/oms-rewards/oms-usbc-hub.webp",
        spec: form.spec.trim() || null,
        featured: form.featured,
        positionMin: selectedPreset?.positionMin ?? null,
        positionMax: selectedPreset?.positionMax ?? null,
        positionLabel: selectedPreset?.label ?? null,
      };

      if (item) {
        const { item: updated } = await omsApi.updateReward(item.id, payload);
        toast.success(`Updated "${name}".`);
        onSaved(updated, "edit");
      } else {
        const { item: created } = await omsApi.createReward(payload);
        toast.success(`Added "${name}" to the rewards catalogue.`);
        onSaved(created, "create");
      }
      onOpenChange(false);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to save reward item.";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!item || !onDeleted) return;
    setDeleting(true);
    try {
      await omsApi.deleteReward(item.id);
      toast.success(`Removed "${item.name}".`);
      onDeleted(item.id);
      onOpenChange(false);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : `Failed to remove "${item.name}".`;
      toast.error(msg);
    } finally {
      setDeleting(false);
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
          <DialogTitle>
            {item ? "Edit Swag Reward" : "Add New Swag Reward"}
          </DialogTitle>
          <DialogDescription>
            {item
              ? "Update OMS XP cost, availability, details, or product image on the server."
              : "Create a swag item and publish it to the server-backed OMS Rewards catalogue."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="oms-reward-name">Item Name</Label>
              <Input
                id="oms-reward-name"
                placeholder="e.g. Open Minds Society Hoodie"
                value={form.name}
                onChange={(e) =>
                  setForm((p) => ({ ...p, name: e.target.value }))
                }
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select
                value={form.category}
                onValueChange={(v) =>
                  setForm((p) => ({ ...p, category: v as CategoryValue }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="digital">Digital Reward</SelectItem>
                  <SelectItem value="small">Small Reward</SelectItem>
                  <SelectItem value="mid">Mid-Level Reward</SelectItem>
                  <SelectItem value="premium">Premium Reward</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="oms-reward-points">OMS XP Cost</Label>
              <Input
                id="oms-reward-points"
                type="number"
                min={1}
                value={form.pointsCost}
                onChange={(e) =>
                  setForm((p) => ({ ...p, pointsCost: e.target.value }))
                }
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Availability</Label>
              <Select
                value={form.availability}
                onValueChange={(v) =>
                  setForm((p) => ({
                    ...p,
                    availability: v as RewardAvailability,
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="available">Available</SelectItem>
                  <SelectItem value="limited">Limited</SelectItem>
                  <SelectItem value="coming_soon">Coming Soon</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="oms-reward-spec">Short Spec (Optional)</Label>
              <Input
                id="oms-reward-spec"
                placeholder="e.g. 420gsm French Terry, Relaxed Fit"
                value={form.spec}
                onChange={(e) =>
                  setForm((p) => ({ ...p, spec: e.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="oms-reward-desc">Description</Label>
              <Textarea
                id="oms-reward-desc"
                rows={2}
                placeholder="Concise 1-line description of the reward."
                value={form.description}
                onChange={(e) =>
                  setForm((p) => ({ ...p, description: e.target.value }))
                }
                required
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="oms-reward-image">
                  Product Image (Transparent PNG or URL)
                </Label>
                <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoStripBg}
                    onChange={(e) => setAutoStripBg(e.target.checked)}
                    className="rounded border-white/20"
                  />
                  Auto-remove white background
                </label>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  id="oms-reward-image"
                  placeholder="/images/oms-rewards/..."
                  value={form.image}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, image: e.target.value }))
                  }
                />
                <label className="inline-flex items-center gap-1.5 px-3 h-10 rounded-md border border-white/15 bg-secondary/50 hover:bg-secondary text-xs font-medium cursor-pointer shrink-0">
                  <UploadCloud size={14} />
                  {processingImage ? "Processing..." : "Upload"}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label>Position Prize Tier</Label>
              <Select
                value={form.positionPreset}
                onValueChange={(v) => setForm((p) => ({ ...p, positionPreset: v }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {POSITION_TIER_PRESETS.map((preset) => (
                    <SelectItem key={preset.id} value={preset.id}>
                      {preset.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, featured: e.target.checked }))
                  }
                  className="rounded border-white/20"
                />
                Mark as Featured item
              </label>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            <div>
              {item && onDeleted && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving || deleting}
                  onClick={handleDelete}
                  className="text-rose-500 border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-400 gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deleting ? "Removing..." : "Delete"}
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving || deleting}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving || deleting}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {saving
                  ? "Saving..."
                  : item
                    ? "Save Changes"
                    : "Add to Catalogue"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
