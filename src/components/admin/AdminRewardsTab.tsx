import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Gift,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  ExternalLink,
  UploadCloud,
  Snowflake,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { getOmsHolidayEnabled, setOmsHolidayEnabled } from "@/lib/omsHoliday";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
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
  loadRewardsCatalogue,
  saveRewardsCatalogue,
  resetRewardsCatalogue,
  type OmsRewardItem,
  type RewardAvailability,
  type RewardCategoryId,
} from "@/data/omsRewards";
import { toast } from "sonner";

type CategoryValue = Exclude<RewardCategoryId, "all">;

const EMPTY_FORM: {
  name: string;
  description: string;
  category: CategoryValue;
  pointsCost: string;
  availability: RewardAvailability;
  spec: string;
  image: string;
  featured: boolean;
} = {
  name: "",
  description: "",
  category: "mid",
  pointsCost: "500",
  availability: "available",
  spec: "",
  image: "/images/oms-rewards/oms-usbc-hub.webp",
  featured: false,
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

export function AdminRewardsTab() {
  const [items, setItems] = useState<OmsRewardItem[]>(() =>
    loadRewardsCatalogue()
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [autoStripBg, setAutoStripBg] = useState(true);
  const [processingImage, setProcessingImage] = useState(false);
  const [holidayEnabled, setHolidayEnabled] = useState(() =>
    getOmsHolidayEnabled()
  );

  const handleToggleHoliday = (checked: boolean) => {
    setHolidayEnabled(checked);
    setOmsHolidayEnabled(checked);
    toast.success(
      checked
        ? "Christmas / winter effects enabled on OMS pages."
        : "Christmas / winter effects turned off."
    );
  };

  const persist = (next: OmsRewardItem[]) => {
    setItems(next);
    saveRewardsCatalogue(next);
  };

  const openCreateDialog = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEditDialog = (item: OmsRewardItem) => {
    setEditingId(item.id);
    setForm({
      name: item.name,
      description: item.description,
      category: item.category,
      pointsCost: String(item.pointsCost),
      availability: item.availability,
      spec: item.spec ?? "",
      image: item.image,
      featured: Boolean(item.featured),
    });
    setDialogOpen(true);
  };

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

  const handleSubmitItem = (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    const description = form.description.trim();
    const points = Number(form.pointsCost);

    if (!name || !description || !Number.isFinite(points) || points <= 0) {
      toast.error("Enter a valid name, description, and point cost.");
      return;
    }

    if (editingId) {
      const updated = items.map((item) =>
        item.id === editingId
          ? {
              ...item,
              name,
              description,
              category: form.category,
              categoryLabel: CATEGORY_LABELS[form.category],
              pointsCost: Math.round(points),
              availability: form.availability,
              image: form.image.trim() || item.image,
              spec: form.spec.trim() || undefined,
              featured: form.featured,
            }
          : item
      );
      persist(updated);
      setEditingId(null);
      setForm(EMPTY_FORM);
      setDialogOpen(false);
      toast.success(`Updated "${name}".`);
      return;
    }

    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const newItem: OmsRewardItem = {
      id: `oms-${slug}-${Date.now().toString(36)}`,
      name,
      description,
      category: form.category,
      categoryLabel: CATEGORY_LABELS[form.category],
      pointsCost: Math.round(points),
      availability: form.availability,
      image: form.image.trim() || "/images/oms-rewards/oms-usbc-hub.webp",
      spec: form.spec.trim() || undefined,
      featured: form.featured,
    };

    persist([newItem, ...items]);
    setForm(EMPTY_FORM);
    setDialogOpen(false);
    toast.success(`Added "${name}" to the rewards catalogue.`);
  };

  const handleAvailabilityChange = (
    id: string,
    availability: RewardAvailability
  ) => {
    persist(
      items.map((item) => (item.id === id ? { ...item, availability } : item))
    );
    toast.success("Availability updated");
  };

  const handleDelete = (id: string, name: string) => {
    persist(items.filter((item) => item.id !== id));
    toast.success(`Removed "${name}"`);
  };

  const handleReset = () => {
    const defaults = resetRewardsCatalogue();
    setItems(defaults);
    toast.info("Catalogue reset to default items.");
  };

  return (
    <div className="space-y-6">
      <div className="admin-section-header">
        <div>
          <h2 className="admin-section-title">
            <Gift size={20} className="inline mr-2 align-[-3px] text-primary" />
            OMS Merchandise & Rewards
          </h2>
          <p className="admin-section-sub">
            Add new rewards (phone stands, wireless mics, blue light glasses,
            etc.) and manage availability for /oms/rewards.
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
            onClick={handleReset}
            className="admin-btn inline-flex items-center gap-1.5 text-xs"
          >
            <RotateCcw size={14} />
            Reset Defaults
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

      {/* Catalogue Table */}
      <div className="admin-table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Category</th>
              <th>Points</th>
              <th>Availability</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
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
                <td>
                  <span className="text-xs text-muted-foreground">
                    {item.categoryLabel}
                  </span>
                </td>
                <td className="font-mono text-sm tabular-nums">
                  {item.pointsCost.toLocaleString()} pts
                </td>
                <td>
                  <Select
                    value={item.availability}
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
                      <SelectItem value="coming_soon">Coming Soon</SelectItem>
                    </SelectContent>
                  </Select>
                </td>
                <td>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditDialog(item)}
                      className="admin-btn"
                      title="Edit item"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id, item.name)}
                      className="admin-btn admin-btn--delete"
                      title="Remove item"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Merchandise Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditingId(null);
        }}
      >
        <DialogContent className="sm:max-w-lg bg-card border-white/10 rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit Merchandise Reward" : "Add New Merchandise Reward"}
            </DialogTitle>
            <DialogDescription>
              {editingId
                ? "Update item details, points cost, or product image."
                : "Create a reward item and publish it to the OMS Rewards catalogue."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitItem} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="reward-name">Item Name</Label>
                <Input
                  id="reward-name"
                  placeholder="e.g. MagSafe Desk Phone Stand"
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
                <Label htmlFor="reward-points">Points Cost (Sample)</Label>
                <Input
                  id="reward-points"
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
                <Label htmlFor="reward-spec">Short Spec (Optional)</Label>
                <Input
                  id="reward-spec"
                  placeholder="e.g. Aluminum · Foldable"
                  value={form.spec}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, spec: e.target.value }))
                  }
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="reward-desc">Description</Label>
                <Textarea
                  id="reward-desc"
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
                  <Label htmlFor="reward-image">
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
                    id="reward-image"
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

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {editingId ? "Save Changes" : "Add to Catalogue"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
