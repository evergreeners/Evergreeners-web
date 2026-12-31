export type RewardCategoryId = "all" | "digital" | "small" | "mid" | "premium";

export type RewardAvailability = "available" | "limited" | "coming_soon";

export interface OmsRewardItem {
  id: string;
  name: string;
  description: string;
  category: Exclude<RewardCategoryId, "all">;
  categoryLabel: string;
  /** Sample point cost, configurable until OMS finalizes conversion rates. */
  pointsCost: number;
  availability: RewardAvailability;
  image: string;
  /** Highlights flagship items such as the OMS Hoodie. */
  featured?: boolean;
  /** Optional material or format detail. */
  spec?: string;
  positionMin?: number | null;
  positionMax?: number | null;
  positionLabel?: string | null;
}

export interface PositionTierPreset {
  id: string;
  label: string;
  positionMin: number;
  positionMax: number | null;
}

export const POSITION_TIER_PRESETS: ReadonlyArray<PositionTierPreset> = [
  { id: "pos-1", label: "1st Place", positionMin: 1, positionMax: 1 },
  { id: "pos-2", label: "2nd Place", positionMin: 2, positionMax: 2 },
  { id: "pos-3", label: "3rd Place", positionMin: 3, positionMax: 3 },
  { id: "pos-4-6", label: "4th – 6th Place", positionMin: 4, positionMax: 6 },
  { id: "pos-7-plus", label: "All Finishers (7th+)", positionMin: 7, positionMax: null },
];

export function resolveClientRewardPosition(item: {
  category: string;
  pointsCost: number;
  positionMin?: number | null;
  positionMax?: number | null;
  positionLabel?: string | null;
}): { positionMin: number; positionMax: number | null; positionLabel: string } {
  if (typeof item.positionMin === "number" && item.positionMin >= 1) {
    const positionMax =
      typeof item.positionMax === "number" && item.positionMax >= item.positionMin
        ? item.positionMax
        : null;
    const label =
      item.positionLabel?.trim() ||
      (positionMax === null
        ? `All Finishers (${item.positionMin}th+)`
        : item.positionMin === positionMax
        ? `${item.positionMin}${item.positionMin === 1 ? "st" : item.positionMin === 2 ? "nd" : item.positionMin === 3 ? "rd" : "th"} Place`
        : `${item.positionMin}th – ${positionMax}th Place`);
    return { positionMin: item.positionMin, positionMax, positionLabel: label };
  }
  if (item.category === "premium") {
    if (item.pointsCost >= 1800) {
      return { positionMin: 1, positionMax: 1, positionLabel: "1st Place" };
    }
    if (item.pointsCost >= 1200) {
      return { positionMin: 2, positionMax: 2, positionLabel: "2nd Place" };
    }
    return { positionMin: 3, positionMax: 3, positionLabel: "3rd Place" };
  }
  if (item.category === "mid") {
    return { positionMin: 4, positionMax: 6, positionLabel: "4th – 6th Place" };
  }
  return { positionMin: 7, positionMax: null, positionLabel: "All Finishers (7th+)" };
}

export function getClientPrizeBracketForRank(rank: number): string {
  const safe = Math.max(1, Math.floor(rank));
  const match =
    POSITION_TIER_PRESETS.find(
      (p) => safe >= p.positionMin && (p.positionMax === null || safe <= p.positionMax)
    ) ?? POSITION_TIER_PRESETS[POSITION_TIER_PRESETS.length - 1];
  return match.label;
}

export interface RewardCategoryMeta {
  id: RewardCategoryId;
  label: string;
  shortLabel: string;
}

export const REWARD_CATEGORIES: RewardCategoryMeta[] = [
  { id: "all", label: "All Rewards", shortLabel: "All" },
  { id: "digital", label: "Digital Rewards", shortLabel: "Digital" },
  { id: "small", label: "Small Rewards", shortLabel: "Small" },
  { id: "mid", label: "Mid-Level Rewards", shortLabel: "Mid-Level" },
  { id: "premium", label: "Premium Rewards", shortLabel: "Premium" },
];

export const CATEGORY_LABELS: Record<Exclude<RewardCategoryId, "all">, string> = {
  digital: "Digital Reward",
  small: "Small Reward",
  mid: "Mid-Level Reward",
  premium: "Premium Reward",
};

const STORAGE_KEY = "oms_rewards_catalogue_v2";

/**
 * Configurable OMS rewards catalogue.
 * Point costs are sample values and can be adjusted here
 * or replaced by an API response when the OMS points service is connected.
 */
export const OMS_REWARDS_CONFIG = {
  /** Flip to true when OMS opens reward redemptions. */
  redemptionsOpen: false,
  /** Sample balance used when no live OMS points endpoint is connected. */
  defaultSamplePointsBalance: 1250,
  samplePricingNote: "Redemptions are currently locked. Sample point values shown until OMS opens.",
} as const;

export const OMS_REWARDS_CATALOGUE: OmsRewardItem[] = [
  // Premium Rewards
  {
    id: "oms-hoodie",
    name: "Open Minds Society Hoodie",
    description:
      "Heavy 420gsm cotton pullover hoodie with tonal green OMS chest embroidery and ribbed cuffs.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 1500,
    availability: "available",
    image: "/images/oms-rewards/oms-hoodie.webp",
    featured: true,
    spec: "420gsm French Terry, Relaxed Fit",
  },
  {
    id: "oms-arduino-kit",
    name: "Arduino Hardware Starter Kit",
    description:
      "Complete microcontroller kit with breadboard, jumper wires, sensors, and LEDs for weekend hardware experiments.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 2400,
    availability: "available",
    image: "/images/oms-rewards/oms-arduino-kit.webp",
    spec: "Uno-Compatible Board, Sensors, Breadboard",
  },
  {
    id: "oms-smartwatch",
    name: "Fitness & Focus Smartwatch",
    description:
      "Lightweight AMOLED smartwatch with heart-rate tracking, sleep logs, and multi-day battery life.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 2600,
    availability: "available",
    image: "/images/oms-rewards/oms-smartwatch.webp",
    spec: "AMOLED Display, 7-Day Battery",
  },
  {
    id: "oms-headphones",
    name: "Wireless Over-Ear Headphones",
    description:
      "Closed-back wireless headphones with soft memory-foam earpads, active noise cancellation, and USB-C charging.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 2200,
    availability: "available",
    image: "/images/oms-rewards/oms-headphones.webp",
    spec: "Active Noise Cancellation, 40h Battery",
  },
  {
    id: "oms-mechanical-keyboard",
    name: "Compact Mechanical Keyboard",
    description:
      "75% wireless mechanical keyboard with hot-swappable tactile switches and double-shot PBT keycaps.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 2100,
    availability: "available",
    image: "/images/oms-rewards/oms-mechanical-keyboard.webp",
    spec: "75% Layout, Hot-Swappable, Bluetooth & USB-C",
  },
  {
    id: "oms-laptop-backpack",
    name: "OMS Tech Laptop Backpack",
    description:
      "Water-resistant charcoal commuter pack with a padded 16-inch laptop compartment and quick-access front pocket.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 1800,
    availability: "available",
    image: "/images/oms-rewards/oms-laptop-backpack.webp",
    spec: "Fits 16-inch Laptop, Water-Resistant Shell",
  },
  {
    id: "oms-gamepad",
    name: "Wireless Game Controller",
    description:
      "Multi-platform wireless gamepad with textured grips, Hall-effect thumbsticks, and low-latency USB-C support.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 1650,
    availability: "available",
    image: "/images/oms-rewards/oms-gamepad.webp",
    spec: "Bluetooth & 2.4GHz, PC / Mobile Compatible",
  },
  {
    id: "oms-wireless-earbuds",
    name: "True Wireless Earbuds",
    description:
      "In-ear wireless buds in a pocket-sized matte charging case with dual microphones for clear calls.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 1400,
    availability: "available",
    image: "/images/oms-rewards/oms-wireless-earbuds.webp",
    spec: "24h Total Playback, USB-C Case",
  },
  {
    id: "oms-bluetooth-speaker",
    name: "Portable Bluetooth Speaker",
    description:
      "Compact cylindrical speaker with woven acoustic fabric, balanced bass, and splash-resistant housing.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 1200,
    availability: "available",
    image: "/images/oms-rewards/oms-bluetooth-speaker.webp",
    spec: "12h Playback, IP67 Splash-Resistant",
  },
  {
    id: "oms-tshirt",
    name: "Heavyweight Round-Neck Tee",
    description:
      "Thick 260gsm combed-cotton crew neck shirt with a small front OMS geometric mark.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 900,
    availability: "available",
    image: "/images/oms-rewards/oms-tshirt.webp",
    spec: "260gsm Combed Cotton",
  },
  {
    id: "oms-flask",
    name: "Brushed Stainless-Steel Flask",
    description:
      "Double-walled stainless thermos that keeps coffee hot or water cold through long study blocks.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 950,
    availability: "coming_soon",
    image: "/images/oms-rewards/oms-flask.webp",
    spec: "500ml, 304 Stainless Steel",
  },
  {
    id: "oms-water-bottle",
    name: "Matte Insulated Water Bottle",
    description:
      "Powder-coated vacuum water bottle with a screw-top steel lid and laser-etched OMS mark.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 850,
    availability: "available",
    image: "/images/oms-rewards/oms-water-bottle.webp",
    spec: "750ml, Vacuum Insulated",
  },
  {
    id: "oms-cap",
    name: "Structured OMS Face Cap",
    description:
      "Six-panel brushed cotton twill cap with an adjustable metal buckle and embroidered front crest.",
    category: "premium",
    categoryLabel: "Premium Reward",
    pointsCost: 750,
    availability: "limited",
    image: "/images/oms-rewards/oms-cap.webp",
    spec: "Brushed Cotton Twill, Adjustable",
  },

  // Mid-Level Rewards
  {
    id: "oms-cooling-pad",
    name: "Dual-Fan Laptop Cooling Pad",
    description:
      "Mesh-surface laptop riser with quiet dual cooling fans and five tilt angles for heavy workloads.",
    category: "mid",
    categoryLabel: "Mid-Level Reward",
    pointsCost: 700,
    availability: "available",
    image: "/images/oms-rewards/oms-cooling-pad.webp",
    spec: "Up to 17-inch Laptops, USB Powered",
  },
  {
    id: "oms-power-bank",
    name: "10,000mAh Fast Power Bank",
    description:
      "Pocket-sized aluminum battery pack with dual USB-C ports and four LED charge indicators.",
    category: "mid",
    categoryLabel: "Mid-Level Reward",
    pointsCost: 650,
    availability: "available",
    image: "/images/oms-rewards/oms-power-bank.webp",
    spec: "10,000mAh, 30W USB-C PD",
  },
  {
    id: "oms-charging-stand",
    name: "Magnetic Wireless Charging Stand",
    description:
      "Weighted desktop stand that holds your phone upright at a comfortable angle while charging wirelessly.",
    category: "mid",
    categoryLabel: "Mid-Level Reward",
    pointsCost: 620,
    availability: "available",
    image: "/images/oms-rewards/oms-charging-stand.webp",
    spec: "15W Qi2 Magnetic Alignment",
  },
  {
    id: "oms-usbc-hub",
    name: "Anodized USB-C Multiport Hub",
    description:
      "Aluminum 6-in-1 hub with 4K HDMI output, SD card slots, USB-A ports, and 100W pass-through charging.",
    category: "mid",
    categoryLabel: "Mid-Level Reward",
    pointsCost: 600,
    availability: "available",
    image: "/images/oms-rewards/oms-usbc-hub.webp",
    spec: "6-in-1, 4K HDMI, 100W PD",
  },
  {
    id: "oms-laptop-stand",
    name: "Foldable Aluminum Laptop Stand",
    description:
      "Open-frame aluminum riser that brings your screen to eye level and folds flat into a backpack.",
    category: "mid",
    categoryLabel: "Mid-Level Reward",
    pointsCost: 580,
    availability: "available",
    image: "/images/oms-rewards/oms-laptop-stand.webp",
    spec: "6 Height Angles, Non-Slip Silicone",
  },
  {
    id: "oms-wireless-mouse",
    name: "Ergonomic Wireless Mouse",
    description:
      "Contoured matte mouse with silent clicks, adjustable DPI button, and USB-C rechargeable battery.",
    category: "mid",
    categoryLabel: "Mid-Level Reward",
    pointsCost: 560,
    availability: "available",
    image: "/images/oms-rewards/oms-wireless-mouse.webp",
    spec: "Bluetooth & 2.4GHz Dongle, Silent Switches",
  },
  {
    id: "oms-hardcover-notebook",
    name: "Hardcover Dot-Grid Notebook",
    description:
      "Lay-flat hardcover notebook with thick 120gsm dot-grid paper, ribbon marker, and elastic band.",
    category: "mid",
    categoryLabel: "Mid-Level Reward",
    pointsCost: 550,
    availability: "available",
    image: "/images/oms-rewards/oms-hardcover-notebook.webp",
    spec: "192 Pages, 120gsm Dot-Grid",
  },
  {
    id: "oms-headphone-stand",
    name: "Desk Headphone Stand",
    description:
      "Weighted aluminum and silicone stand that keeps over-ear headphones off your desk surface.",
    category: "mid",
    categoryLabel: "Mid-Level Reward",
    pointsCost: 480,
    availability: "available",
    image: "/images/oms-rewards/oms-headphone-stand.webp",
    spec: "Weighted Base, Silicone Headband Rest",
  },
  {
    id: "oms-pvc-card",
    name: "Matte PVC Membership Card",
    description:
      "Printed matte-black PVC member card featuring your OMS handle and metallic green foil seal.",
    category: "mid",
    categoryLabel: "Mid-Level Reward",
    pointsCost: 450,
    availability: "limited",
    image: "/images/oms-rewards/oms-pvc-card.webp",
    spec: "CR80 Matte PVC, Foil Stamp",
  },
  {
    id: "oms-keyholder",
    name: "Anodized Metal Keyholder",
    description:
      "Solid metal keyring fob with a recessed OMS emblem and split steel ring for everyday keys.",
    category: "mid",
    categoryLabel: "Mid-Level Reward",
    pointsCost: 400,
    availability: "available",
    image: "/images/oms-rewards/oms-keyholder.webp",
    spec: "Anodized Metal, Split Ring",
  },
  {
    id: "oms-softcover-jotter",
    name: "Soft-Cover Field Jotter",
    description:
      "Thread-stitched pocket notebook for daily task lists, quick sketches, and meeting notes.",
    category: "mid",
    categoryLabel: "Mid-Level Reward",
    pointsCost: 350,
    availability: "available",
    image: "/images/oms-rewards/oms-softcover-jotter.webp",
    spec: "64 Pages, Pocket A6",
  },

  // Small Rewards
  {
    id: "oms-mug",
    name: "OMS Ceramic Desk Mug",
    description:
      "Heavy matte stoneware mug with a comfortable handle and subtle OMS crest for morning coffee or tea.",
    category: "small",
    categoryLabel: "Small Reward",
    pointsCost: 280,
    availability: "available",
    image: "/images/oms-rewards/oms-mug.webp",
    spec: "350ml Matte Stoneware",
  },
  {
    id: "oms-flash-drive",
    name: "64GB Metal USB Flash Drive",
    description:
      "Compact metal thumb drive with keyring loop and fast USB 3.2 transfer speeds for backups and project files.",
    category: "small",
    categoryLabel: "Small Reward",
    pointsCost: 320,
    availability: "available",
    image: "/images/oms-rewards/oms-flash-drive.webp",
    spec: "64GB, USB 3.2 Gen 1",
  },
  {
    id: "oms-bookmark",
    name: "Anodized Metal Bookmark",
    description:
      "Slim matte metal bookmark with a braided green cord tassel and etched OMS mark.",
    category: "small",
    categoryLabel: "Small Reward",
    pointsCost: 200,
    availability: "available",
    image: "/images/oms-rewards/oms-bookmark.webp",
    spec: "Etched Aluminum, Braided Cord",
  },
  {
    id: "oms-wristband",
    name: "Woven Fabric Wristband",
    description:
      "Soft woven charcoal wristband with green edge stitching and a matte metal clasp.",
    category: "small",
    categoryLabel: "Small Reward",
    pointsCost: 180,
    availability: "available",
    image: "/images/oms-rewards/oms-wristband.webp",
    spec: "Woven Nylon, Metal Clasp",
  },
  {
    id: "oms-laptop-stickers",
    name: "Die-Cut Laptop Sticker Pack",
    description:
      "Set of three thick matte vinyl stickers for laptops, tablets, and water bottles.",
    category: "small",
    categoryLabel: "Small Reward",
    pointsCost: 150,
    availability: "available",
    image: "/images/oms-rewards/oms-laptop-stickers.webp",
    spec: "Set of 3, Weatherproof Vinyl",
  },

  // Digital Rewards
  {
    id: "oms-badge-crest",
    name: "OMS Consistency Crest",
    description:
      "Digital profile badge awarded to members who maintain steady monthly challenge streaks.",
    category: "digital",
    categoryLabel: "Digital Reward",
    pointsCost: 100,
    availability: "available",
    image: "/images/oms-rewards/oms-badge-crest.webp",
    spec: "Profile Badge, Instant Unlock",
  },
  {
    id: "oms-recognition-frame",
    name: "Member Recognition Emblem",
    description:
      "Digital recognition graphic highlighting sustained participation across OMS cohorts.",
    category: "digital",
    categoryLabel: "Digital Reward",
    pointsCost: 250,
    availability: "available",
    image: "/images/oms-rewards/oms-recognition-frame.webp",
    spec: "Digital Emblem, Profile & Share",
  },
  {
    id: "oms-digital-certificate",
    name: "OMS Cohort Certificate",
    description:
      "Verifiable digital credential documenting completed Open Minds Society challenges.",
    category: "digital",
    categoryLabel: "Digital Reward",
    pointsCost: 300,
    availability: "available",
    image: "/images/oms-rewards/oms-digital-certificate.webp",
    spec: "Verifiable Digital Credential",
  },
];

export function loadRewardsCatalogue(): OmsRewardItem[] {
  if (typeof window === "undefined") return OMS_REWARDS_CATALOGUE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return OMS_REWARDS_CATALOGUE;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : OMS_REWARDS_CATALOGUE;
  } catch {
    return OMS_REWARDS_CATALOGUE;
  }
}

export function saveRewardsCatalogue(items: OmsRewardItem[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function resetRewardsCatalogue(): OmsRewardItem[] {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(STORAGE_KEY);
  }
  return OMS_REWARDS_CATALOGUE;
}
