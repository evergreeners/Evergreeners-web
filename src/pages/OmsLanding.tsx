import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Gift, Home, Snowflake, Swords, Wind } from "lucide-react";
import { cn, triggerHaptic } from "@/lib/utils";
import { getOmsHolidayEnabled } from "@/lib/omsHoliday";
import { getApiUrl } from "@/lib/api-config";
import { toast } from "sonner";

interface Flake {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  wobble: number;
  wobbleSpeed: number;
}

interface Burst {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
  color: string;
}

interface Snowball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

interface RopeNode {
  x: number;
  y: number;
  oldX: number;
  oldY: number;
  pinned: boolean;
}

type HatStyle = "none" | "tophat" | "beanie";

interface NoteSnowman {
  id: number;
  text: string;
  xPct: number;
  vxPct: number;
  minXPct: number;
  maxXPct: number;
  scale: number;
  scarfColor: string;
  hat: HatStyle;
  cheers: number;
}

const LIGHT_COLORS = [
  { glass: "#22c55e", glow: "34, 197, 94" },
  { glass: "#f59e0b", glow: "245, 158, 11" },
  { glass: "#ef4444", glow: "239, 68, 68" },
  { glass: "#38bdf8", glow: "56, 189, 248" },
] as const;

const SCARF_COLORS = ["#22c55e", "#f59e0b", "#ef4444", "#38bdf8"] as const;
const HATS: HatStyle[] = ["beanie", "tophat", "none"];

const DEFAULT_NOTE_SNOWMEN: NoteSnowman[] = [
  {
    id: 1,
    text: "Ship one small experiment every week in 2027.",
    xPct: 24,
    vxPct: 0.018,
    minXPct: 16,
    maxXPct: 34,
    scale: 0.95,
    scarfColor: "#22c55e",
    hat: "tophat",
    cheers: 4,
  },
  {
    id: 2,
    text: "Read more outside my main field.",
    xPct: 47,
    vxPct: -0.02,
    minXPct: 38,
    maxXPct: 56,
    scale: 0.86,
    scarfColor: "#f59e0b",
    hat: "beanie",
    cheers: 3,
  },
  {
    id: 3,
    text: "Keep the streak honest, not just green.",
    xPct: 68,
    vxPct: 0.016,
    minXPct: 60,
    maxXPct: 76,
    scale: 1.0,
    scarfColor: "#ef4444",
    hat: "beanie",
    cheers: 6,
  },
  {
    id: 4,
    text: "Build things with people who care.",
    xPct: 79,
    vxPct: -0.017,
    minXPct: 72,
    maxXPct: 84,
    scale: 0.82,
    scarfColor: "#38bdf8",
    hat: "none",
    cheers: 2,
  },
];

const NOTE_SNOWMEN_KEY = "oms_note_snowmen_v3";
const DEVICE_CREATED_KEY = "oms_device_snowmen_created_v1";
const DEVICE_ID_KEY = "oms_device_id_v1";
const MAX_SNOWMEN_PER_DEVICE = 2;

function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "ssr";
  const existing = window.localStorage.getItem(DEVICE_ID_KEY);
  if (existing) return existing;
  const generated =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(DEVICE_ID_KEY, generated);
  return generated;
}

/** 3D-shaded spherical snowman with ambient occlusion, rim lighting, and rosy cheeks */
function Snowman3D({
  scale = 1,
  scarfColor = "#22c55e",
  hat = "none",
  hasNote = true,
  isSelected = false,
  onClick,
}: {
  scale?: number;
  scarfColor?: string;
  hat?: HatStyle;
  hasNote?: boolean;
  isSelected?: boolean;
  onClick?: () => void;
}) {
  const uid = useId().replace(/:/g, "");
  const gradSphere = `snow3d-${uid}`;
  const gradCarrot = `carrot3d-${uid}`;

  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-label="Snowman carrying a winter note"
      initial={{ scale: 0.3, y: 18, opacity: 0 }}
      animate={{ scale: isSelected ? 1.1 : 1, y: 0, opacity: 1 }}
      whileHover={{ scale: 1.08 }}
      whileTap={{ scale: 0.92, y: 2 }}
      transition={{ type: "spring", stiffness: 260, damping: 16 }}
      style={{ transformOrigin: "bottom center" }}
      className="relative block leading-none cursor-pointer focus:outline-none select-none"
    >
      {hasNote && (
        <span
          style={{ backgroundColor: scarfColor }}
          className="absolute -top-1 right-1 h-2.5 w-2.5 rounded-full border border-white/80 shadow-md animate-pulse"
        />
      )}
      <svg
        width={Math.round(62 * scale)}
        height={Math.round(82 * scale)}
        viewBox="0 0 62 82"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="block"
      >
        <defs>
          <radialGradient
            id={gradSphere}
            cx="35%"
            cy="28%"
            r="72%"
            fx="32%"
            fy="25%"
          >
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="55%" stopColor="#E2E8F0" />
            <stop offset="100%" stopColor="#94A3B8" />
          </radialGradient>
          <linearGradient id={gradCarrot} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FDBA74" />
            <stop offset="60%" stopColor="#F97316" />
            <stop offset="100%" stopColor="#C2410C" />
          </linearGradient>
        </defs>

        {/* Ground contact shadow */}
        <ellipse cx="31" cy="77" rx="18" ry="4" fill="rgba(15, 23, 42, 0.28)" />

        {/* Bottom 3D sphere */}
        <circle cx="31" cy="59" r="17.5" fill={`url(#${gradSphere})`} />
        {/* Under-belly ambient occlusion */}
        <ellipse cx="31" cy="46" rx="11" ry="3.5" fill="rgba(100, 116, 139, 0.28)" />

        {/* Middle 3D sphere */}
        <circle cx="31" cy="39" r="12.5" fill={`url(#${gradSphere})`} />

        {/* Knitted 3D Scarf */}
        <rect x="20" y="30" width="22" height="5" rx="2.5" fill={scarfColor} />
        <rect x="22" y="30.8" width="18" height="1.2" rx="0.6" fill="rgba(255,255,255,0.28)" />
        <path d="M35 32.5L39.5 45L34.2 45.5L31.5 33Z" fill={scarfColor} />

        {/* Head 3D sphere */}
        <circle cx="31" cy="21.5" r="9.5" fill={`url(#${gradSphere})`} />

        {/* Hats */}
        {hat === "tophat" && (
          <g>
            <ellipse cx="31" cy="13.5" rx="12" ry="2.2" fill="#18181B" />
            <rect x="23.5" y="3.5" width="15" height="10" rx="2" fill="#27272A" />
            <rect x="23.5" y="10.5" width="15" height="2.2" fill={scarfColor} />
          </g>
        )}
        {hat === "beanie" && (
          <g>
            <path
              d="M21.5 16.5C21.5 10.8 25.8 7 31 7C36.2 7 40.5 10.8 40.5 16.5H21.5Z"
              fill={scarfColor}
            />
            <rect x="20.5" y="14.5" width="21" height="3.4" rx="1.7" fill="#F8FAFC" />
            <circle cx="31" cy="6" r="2.8" fill={`url(#${gradSphere})`} />
          </g>
        )}

        {/* Rosy cheeks */}
        <ellipse cx="25.5" cy="23.5" rx="2" ry="1.2" fill="rgba(244, 63, 94, 0.35)" />
        <ellipse cx="36.5" cy="23.5" rx="2" ry="1.2" fill="rgba(244, 63, 94, 0.35)" />

        {/* Blinking Eyes with glossy highlight */}
        <motion.g
          animate={{ scaleY: [1, 0.1, 1] }}
          transition={{ duration: 0.25, repeat: Infinity, repeatDelay: 3.4 }}
          style={{ originY: "20px" }}
        >
          <circle cx="27.5" cy="20" r="1.4" fill="#0F172A" />
          <circle cx="27" cy="19.5" r="0.45" fill="#FFFFFF" />
          <circle cx="34.2" cy="20" r="1.4" fill="#0F172A" />
          <circle cx="33.7" cy="19.5" r="0.45" fill="#FFFFFF" />
        </motion.g>

        {/* 3D Carrot nose */}
        <path d="M31 21.2L39 22.8L31 24.2Z" fill={`url(#${gradCarrot})`} />

        {/* Coal buttons */}
        <circle cx="31" cy="41" r="1.3" fill="#1E293B" />
        <circle cx="31" cy="46.5" r="1.3" fill="#1E293B" />

        {/* Waving stick arms */}
        <motion.path
          d="M19 39L9 32M9 32L7 29M9 32L6 33.5"
          stroke="#78350F"
          strokeWidth="1.8"
          strokeLinecap="round"
          animate={{ rotate: [-6, 8, -6] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          style={{ originX: "19px", originY: "39px" }}
        />
        <motion.path
          d="M43 39L53 31M53 31L55 28M53 31L56 32.5"
          stroke="#78350F"
          strokeWidth="1.8"
          strokeLinecap="round"
          animate={{ rotate: [6, -10, 6] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          style={{ originX: "43px", originY: "39px" }}
        />
      </svg>
    </motion.button>
  );
}

export default function OmsLanding() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  const [blizzard, setBlizzard] = useState(false);
  const [windOn, setWindOn] = useState(true);
  const [holidayEnabled] = useState(() => getOmsHolidayEnabled());
  const snowmanDomRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const [noteSnowmen, setNoteSnowmen] = useState<NoteSnowman[]>(() => {
    if (typeof window === "undefined") return DEFAULT_NOTE_SNOWMEN;
    try {
      const raw = window.localStorage.getItem(NOTE_SNOWMEN_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) && parsed.length > 0
        ? parsed
        : DEFAULT_NOTE_SNOWMEN;
    } catch {
      return DEFAULT_NOTE_SNOWMEN;
    }
  });

  const [activeSnowmanId, setActiveSnowmanId] = useState<number | null>(null);
  const [noteInput, setNoteInput] = useState("");
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );
  const [deviceCreatedCount, setDeviceCreatedCount] = useState<number>(() => {
    if (typeof window === "undefined") return 0;
    const raw = Number(window.localStorage.getItem(DEVICE_CREATED_KEY) || "0");
    return Number.isFinite(raw) ? Math.max(0, Math.min(MAX_SNOWMEN_PER_DEVICE, raw)) : 0;
  });

  const isLocalDev =
    typeof window !== "undefined" &&
    (import.meta.env.DEV ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1");

  const remainingSnowmen = isLocalDev
    ? Infinity
    : Math.max(0, MAX_SNOWMEN_PER_DEVICE - deviceCreatedCount);

  const blizzardRef = useRef(blizzard);
  const windRef = useRef(windOn);
  const activeIdRef = useRef(activeSnowmanId);
  const snowmenRef = useRef(noteSnowmen);
  const mobileTiltRef = useRef(0);
  const motionPermRequestedRef = useRef(false);
  blizzardRef.current = blizzard;
  windRef.current = windOn;
  activeIdRef.current = activeSnowmanId;
  snowmenRef.current = noteSnowmen;

  const burstQueueRef = useRef<
    { x: number; y: number; color: string; count: number }[]
  >([]);

  // Sync snowmen in real time with backend + SSE stream
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch(getApiUrl("/api/oms/snowmen"));
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data.snowmen) && data.snowmen.length > 0) {
          // Distribute initial positions evenly across -6..106% and alternate directions
          const total = data.snowmen.length;
          const distributed = data.snowmen.map((m: NoteSnowman, idx: number) => ({
            ...m,
            xPct: ((idx + 0.5) / total) * 112 - 6,
            vxPct:
              (idx % 2 === 0 ? 1 : -1) *
              Math.max(0.014, Math.min(0.032, Math.abs(m.vxPct) || 0.02)),
          }));
          setNoteSnowmen(distributed);
        }
      } catch {
        // Offline / frontend-only fallback keeps local state
      }
    };
    load();

    let es: EventSource | null = null;
    try {
      es = new EventSource(getApiUrl("/api/oms/snowmen/stream"));
      es.addEventListener("snowman:created", (e) => {
        try {
          const incoming = JSON.parse((e as MessageEvent).data) as NoteSnowman;
          setNoteSnowmen((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev.slice(-39), incoming];
          });
          burstQueueRef.current.push({
            x: (window.innerWidth * incoming.xPct) / 100,
            y: window.innerHeight - 55,
            color: incoming.scarfColor,
            count: 20,
          });
        } catch {
          // ignore malformed event
        }
      });
      es.addEventListener("snowman:cheered", (e) => {
        try {
          const { id, cheers } = JSON.parse((e as MessageEvent).data) as {
            id: number;
            cheers: number;
          };
          setNoteSnowmen((prev) =>
            prev.map((m) => (m.id === id ? { ...m, cheers } : m))
          );
        } catch {
          // ignore malformed event
        }
      });
    } catch {
      // ignore if EventSource unavailable
    }

    return () => {
      active = false;
      es?.close();
    };
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(NOTE_SNOWMEN_KEY, JSON.stringify(noteSnowmen));
    }
  }, [noteSnowmen]);

  useEffect(() => {
    if (!holidayEnabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const RES = 4;
    let cols = Math.ceil(width / RES);
    let groundPile = new Float32Array(cols);
    let barPile = new Float32Array(cols);

    const ROPE_NODES = 34;
    let rope: RopeNode[] = [];
    let segLen = width / (ROPE_NODES - 1);

    const initRope = () => {
      segLen = (width * 1.03) / (ROPE_NODES - 1);
      rope = Array.from({ length: ROPE_NODES }, (_, i) => {
        const x = (width / (ROPE_NODES - 1)) * i;
        const sag = Math.sin((i / (ROPE_NODES - 1)) * Math.PI) * 32;
        const y = 8 + sag;
        return {
          x,
          y,
          oldX: x,
          oldY: y,
          pinned: i === 0 || i === ROPE_NODES - 1 || i === Math.floor(ROPE_NODES / 2),
        };
      });
    };

    const seedPiles = () => {
      for (let c = 0; c < cols; c++) {
        const t = c / Math.max(1, cols - 1);
        groundPile[c] =
          36 +
          Math.sin(t * Math.PI * 2.4) * 14 +
          Math.cos(t * Math.PI * 5.2) * 7 +
          Math.sin(t * Math.PI * 13) * 2.5;
      }

      const rect = barRef.current?.getBoundingClientRect();
      if (rect) {
        const startCol = Math.max(0, Math.floor((rect.left + 14) / RES));
        const endCol = Math.min(cols - 1, Math.ceil((rect.right - 14) / RES));
        for (let c = startCol; c <= endCol; c++) {
          const t = (c - startCol) / Math.max(1, endCol - startCol);
          barPile[c] = 4 + Math.sin(t * Math.PI) * 6 + Math.sin(t * 10) * 1.4;
        }
      }
    };

    initRope();
    seedPiles();

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
      setIsMobile(width < 640);
      cols = Math.ceil(width / RES);
      groundPile = new Float32Array(cols);
      barPile = new Float32Array(cols);
      initRope();
      seedPiles();
    };
    window.addEventListener("resize", handleResize);

    const pineSpecs = [
      { xPct: 0.08, height: 185, swayPhase: 0.4, sway: 0, swayVel: 0 },
      { xPct: 0.14, height: 135, swayPhase: 1.7, sway: 0, swayVel: 0 },
      { xPct: 0.86, height: 165, swayPhase: 2.3, sway: 0, swayVel: 0 },
      { xPct: 0.92, height: 220, swayPhase: 0.9, sway: 0, swayVel: 0 },
    ];

    const pointer = { x: -9999, y: -9999, vx: 0, vy: 0 };
    const snowballs: Snowball[] = [];

    const handlePointerMove = (e: PointerEvent) => {
      pointer.vx = Math.max(-26, Math.min(26, e.clientX - pointer.x));
      pointer.vy = Math.max(-26, Math.min(26, e.clientY - pointer.y));
      pointer.x = e.clientX;
      pointer.y = e.clientY;

      for (let i = 0; i < rope.length; i++) {
        const n = rope[i];
        if (n.pinned) continue;
        const dx = n.x - pointer.x;
        const dy = n.y - pointer.y;
        if (dx * dx + dy * dy < 3600) {
          n.x += pointer.vx * 0.35;
          n.y += pointer.vy * 0.35;
        }
      }

      for (const tree of pineSpecs) {
        const tx = tree.xPct * width;
        if (Math.abs(pointer.x - tx) < 80 && pointer.y > height - tree.height - 60) {
          tree.swayVel += pointer.vx * 0.0005;
        }
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      const px = e.clientX;
      const py = e.clientY;
      snowballs.push({
        x: px,
        y: py,
        vx: (Math.random() - 0.5) * 4,
        vy: -5.5 - Math.random() * 2.5,
        r: 5 + Math.random() * 3,
      });
      burstQueueRef.current.push({
        x: px,
        y: py,
        color: "#f8fafc",
        count: 10,
      });
    };

    window.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerdown", handlePointerDown);

    // Mobile-only: tilt (deviceorientation) & shake (devicemotion) affect snow & snow bank
    const isCoarseMobile =
      window.innerWidth < 768 || window.matchMedia("(pointer: coarse)").matches;
    let lastShakeAt = 0;

    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (!isCoarseMobile || e.gamma == null) return;
      // gamma is -90..90 deg left/right tilt
      const normalized = Math.max(-1, Math.min(1, e.gamma / 35));
      mobileTiltRef.current = normalized;
    };

    const handleMotion = (e: DeviceMotionEvent) => {
      if (!isCoarseMobile) return;
      const acc = e.accelerationIncludingGravity || e.acceleration;
      if (!acc) return;
      const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
      const now = Date.now();
      if (mag > 22 && now - lastShakeAt > 650) {
        lastShakeAt = now;
        // Kick up snow flurries all along the bottom snow bank
        for (let k = 1; k <= 5; k++) {
          const bx = (width * k) / 6;
          const bCol = Math.min(cols - 1, Math.max(0, Math.floor(bx / RES)));
          burstQueueRef.current.push({
            x: bx,
            y: height - groundPile[bCol] + 4,
            color: "#f8fafc",
            count: 16,
          });
        }
        // Disturb bar snow & rope slightly
        for (let c = 0; c < cols; c++) {
          if (barPile[c] > 2) barPile[c] = Math.max(1, barPile[c] - 2.5);
        }
        for (const n of rope) {
          if (!n.pinned) n.y -= 6 + Math.random() * 6;
        }
      }
    };

    if (isCoarseMobile) {
      window.addEventListener("deviceorientation", handleOrientation);
      window.addEventListener("devicemotion", handleMotion);
    }

    const makeFlake = (randomY = false): Flake => ({
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -8,
      r: 0.9 + Math.random() * 2.3,
      vx: (Math.random() - 0.5) * 0.35,
      vy: 0.65 + Math.random() * 1.4,
      alpha: 0.28 + Math.random() * 0.65,
      wobble: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.012 + Math.random() * 0.02,
    });

    const flakes: Flake[] = Array.from({ length: 200 }, () => makeFlake(true));
    const bursts: Burst[] = [];

    const smoothPile = (pile: Float32Array, start: number, end: number) => {
      for (let i = start + 1; i < end - 1; i++) {
        const diff = pile[i] - pile[i + 1];
        if (Math.abs(diff) > 1.6) {
          const transfer = diff * 0.25;
          pile[i] -= transfer;
          pile[i + 1] += transfer;
        }
      }
    };

    const drawOrganicPine = (
      baseX: number,
      baseY: number,
      treeH: number,
      swayAngle: number,
      time: number
    ) => {
      ctx.save();
      ctx.translate(baseX, baseY);
      ctx.rotate(swayAngle);

      ctx.fillStyle = "#2d1e14";
      ctx.fillRect(-5, -18, 10, 22);

      const tiers = 7;
      for (let t = 0; t < tiers; t++) {
        const progress = t / (tiers - 1);
        const yBottom = -16 - progress * (treeH * 0.78);
        const yTip = yBottom - treeH * (0.24 - progress * 0.08);
        const halfW = treeH * 0.34 * (1 - progress * 0.74);

        ctx.fillStyle = t % 2 === 0 ? "#0f291e" : "#133627";
        ctx.beginPath();
        ctx.moveTo(0, yTip);
        ctx.quadraticCurveTo(halfW * 0.45, (yTip + yBottom) * 0.55, halfW, yBottom);
        ctx.quadraticCurveTo(0, yBottom + 9, -halfW, yBottom);
        ctx.quadraticCurveTo(-halfW * 0.45, (yTip + yBottom) * 0.55, 0, yTip);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "rgba(241, 245, 249, 0.55)";
        ctx.lineWidth = 2.2 - progress * 0.9;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-halfW * 0.72, yBottom - 2);
        ctx.quadraticCurveTo(-halfW * 0.25, (yTip + yBottom) * 0.52, 0, yTip + 2);
        ctx.quadraticCurveTo(halfW * 0.25, (yTip + yBottom) * 0.52, halfW * 0.72, yBottom - 2);
        ctx.stroke();

        if (t < tiers - 1) {
          const lightX = (t % 2 === 0 ? -1 : 1) * halfW * 0.42;
          const lightY = (yTip + yBottom) * 0.58;
          const pulse = 0.45 + 0.55 * Math.sin(time * 2.2 + t * 1.4);
          const color =
            t % 3 === 0 ? "245, 158, 11" : t % 3 === 1 ? "34, 197, 94" : "226, 232, 240";
          ctx.beginPath();
          ctx.arc(lightX, lightY, 6, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${color}, ${pulse * 0.24})`;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(lightX, lightY, 1.8, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${color}, ${0.5 + pulse * 0.5})`;
          ctx.fill();
        }
      }

      ctx.restore();
    };

    let frameCounter = 0;

    const tick = () => {
      const time = performance.now() * 0.001;
      ctx.clearRect(0, 0, width, height);
      frameCounter += 1;

      const windGust = windRef.current ? Math.sin(time * 1.3) * 0.08 : 0;
      for (let i = 0; i < rope.length; i++) {
        const n = rope[i];
        if (n.pinned) continue;
        const vx = (n.x - n.oldX) * 0.985;
        const vy = (n.y - n.oldY) * 0.985;
        n.oldX = n.x;
        n.oldY = n.y;
        n.x += vx + windGust + (blizzardRef.current ? 0.12 : 0);
        n.y += vy + 0.28;
      }
      for (let iter = 0; iter < 5; iter++) {
        for (let i = 0; i < rope.length - 1; i++) {
          const a = rope[i];
          const b = rope[i + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const diff = (segLen - dist) / dist;
          if (!a.pinned && !b.pinned) {
            a.x -= dx * diff * 0.5;
            a.y -= dy * diff * 0.5;
            b.x += dx * diff * 0.5;
            b.y += dy * diff * 0.5;
          } else if (a.pinned && !b.pinned) {
            b.x += dx * diff;
            b.y += dy * diff;
          } else if (!a.pinned && b.pinned) {
            a.x -= dx * diff;
            a.y -= dy * diff;
          }
        }
      }

      // Twisted dark-insulated cable
      ctx.strokeStyle = "rgba(82, 82, 91, 0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rope[0].x, rope[0].y);
      for (let i = 1; i < rope.length; i++) {
        ctx.lineTo(rope[i].x, rope[i].y);
      }
      ctx.stroke();

      // Realistic glass-filament bulbs along the Verlet wire
      for (let i = 1; i < rope.length - 1; i += 2) {
        const prev = rope[i - 1];
        const curr = rope[i];
        const next = rope[i + 1];
        const tangentAngle = Math.atan2(next.y - prev.y, next.x - prev.x);
        const pulse = 0.5 + 0.5 * Math.sin(time * 2.2 + i * 0.8);
        const palette = LIGHT_COLORS[i % LIGHT_COLORS.length];

        ctx.save();
        ctx.translate(curr.x, curr.y);
        ctx.rotate(tangentAngle);

        // Soft radial light bloom
        const bloom = ctx.createRadialGradient(0, 10, 1, 0, 10, 22);
        bloom.addColorStop(0, `rgba(${palette.glow}, ${0.35 + pulse * 0.25})`);
        bloom.addColorStop(1, `rgba(${palette.glow}, 0)`);
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(0, 10, 22, 0, Math.PI * 2);
        ctx.fill();

        // Brass socket cap
        ctx.fillStyle = "#27272a";
        ctx.fillRect(-2.4, 0, 4.8, 4.2);

        // Glass bulb
        ctx.fillStyle = palette.glass;
        ctx.globalAlpha = 0.65 + pulse * 0.35;
        ctx.beginPath();
        ctx.ellipse(0, 8.5, 3.6, 5.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Warm glowing filament core
        ctx.fillStyle = "#fffbeb";
        ctx.globalAlpha = 0.55 + pulse * 0.45;
        ctx.beginPath();
        ctx.ellipse(0, 8.2, 1.3, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      while (burstQueueRef.current.length > 0) {
        const q = burstQueueRef.current.shift()!;
        for (let i = 0; i < q.count; i++) {
          const ang = (Math.PI * 2 * i) / q.count + Math.random() * 0.4;
          const spd = 1.4 + Math.random() * 3.8;
          bursts.push({
            x: q.x,
            y: q.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 0.8,
            life: 0,
            maxLife: 24 + Math.random() * 14,
            r: 1.5 + Math.random() * 2,
            color: q.color,
          });
        }
      }

      for (let i = snowballs.length - 1; i >= 0; i--) {
        const sb = snowballs[i];
        sb.vy += 0.24;
        sb.x += sb.vx;
        sb.y += sb.vy;

        const col = Math.floor(sb.x / RES);
        const groundY = col >= 0 && col < cols ? height - groundPile[col] : height;
        if (sb.y >= groundY) {
          for (let k = -3; k <= 3; k++) {
            const c = col + k;
            if (c >= 0 && c < cols) {
              groundPile[c] = Math.min(130, groundPile[c] + (4 - Math.abs(k)) * 1.1);
            }
          }
          burstQueueRef.current.push({ x: sb.x, y: groundY, color: "#f8fafc", count: 16 });
          snowballs.splice(i, 1);
          continue;
        }

        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.arc(sb.x, sb.y, sb.r, 0, Math.PI * 2);
        ctx.fill();
      }

      const targetCount = blizzardRef.current ? 400 : 200;
      while (flakes.length < targetCount) flakes.push(makeFlake(false));
      if (flakes.length > targetCount) flakes.length = targetCount;

      const barRect = barRef.current?.getBoundingClientRect();
      const barStartCol = barRect
        ? Math.max(0, Math.floor((barRect.left + 14) / RES))
        : -1;
      const barEndCol = barRect
        ? Math.min(cols - 1, Math.ceil((barRect.right - 14) / RES))
        : -1;

      if (pointer.x > 0 && pointer.y > 0) {
        const pCol = Math.floor(pointer.x / RES);
        const meltRadius = 8;
        if (barRect && Math.abs(pointer.y - barRect.top) < 32) {
          for (
            let c = Math.max(barStartCol, pCol - meltRadius);
            c <= Math.min(barEndCol, pCol + meltRadius);
            c++
          ) {
            barPile[c] = Math.max(0, barPile[c] - 0.3);
          }
        }
      }

      const speedMult = blizzardRef.current ? 1.85 : 1;
      const tiltWind = mobileTiltRef.current * 1.45;

      // Mobile tilt gently shifts both ground snow bank & bar snow drift
      if (Math.abs(mobileTiltRef.current) > 0.12) {
        const shiftDir = Math.sign(mobileTiltRef.current);
        const start = shiftDir > 0 ? cols - 2 : 1;
        const end = shiftDir > 0 ? 0 : cols - 1;
        for (let c = start; c !== end; c -= shiftDir) {
          const next = c + shiftDir;
          if (groundPile[c] > 18) {
            const amt = Math.min(0.22, (groundPile[c] - 18) * 0.025);
            groundPile[c] -= amt;
            groundPile[next] = Math.min(130, groundPile[next] + amt);
          }
          if (barRect && c >= barStartCol && c <= barEndCol && next >= barStartCol && next <= barEndCol && barPile[c] > 1.5) {
            const bAmt = Math.min(0.18, (barPile[c] - 1.5) * 0.04);
            barPile[c] -= bAmt;
            barPile[next] = Math.min(20, barPile[next] + bAmt);
          }
        }
      }

      // Organic wind ripple along bar snow so it flows naturally on mobile & desktop
      if (barRect && barStartCol >= 0 && windRef.current) {
        for (let c = barStartCol + 1; c < barEndCol; c++) {
          const wave = Math.sin(time * 2.1 + c * 0.28) * 0.04;
          barPile[c] = Math.max(1.5, Math.min(20, barPile[c] + wave));
        }
      }

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.wobble += f.wobbleSpeed;
        const wind = windRef.current ? Math.sin(f.wobble) * 0.42 : 0;

        const dx = f.x - pointer.x;
        const dy = f.y - pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 10000 && d2 > 1) {
          const d = Math.sqrt(d2);
          const push = (100 - d) / 100;
          f.vx += (dx / d) * push * 0.5 + pointer.vx * 0.018;
          f.vy += (dy / d) * push * 0.25;
        }

        f.vx *= 0.96;
        f.x += f.vx + wind + tiltWind + (blizzardRef.current ? 0.55 : 0);
        f.y += f.vy * speedMult;

        if (f.x > width + 10) f.x = -10;
        else if (f.x < -10) f.x = width + 10;

        const col = Math.floor(f.x / RES);

        if (
          barRect &&
          col >= barStartCol &&
          col <= barEndCol &&
          f.y >= barRect.top - barPile[col] &&
          f.y <= barRect.top + 8
        ) {
          barPile[col] = Math.min(18, barPile[col] + 0.5);
          flakes[i] = makeFlake(false);
          continue;
        }

        if (col >= 0 && col < cols && f.y >= height - groundPile[col]) {
          groundPile[col] = Math.min(130, groundPile[col] + 0.5);
          flakes[i] = makeFlake(false);
          continue;
        }

        if (f.y > height + 10) {
          flakes[i] = makeFlake(false);
          continue;
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(241, 245, 249, ${f.alpha})`;
        ctx.fill();
      }

      if (barRect && barStartCol >= 0) {
        smoothPile(barPile, barStartCol, barEndCol);
        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.moveTo(barStartCol * RES, barRect.top + 2);
        for (let c = barStartCol; c <= barEndCol; c++) {
          ctx.lineTo(c * RES, barRect.top - barPile[c]);
        }
        ctx.lineTo(barEndCol * RES, barRect.top + 2);
        ctx.closePath();
        ctx.fill();
      }

      const activePines =
        width >= 640
          ? pineSpecs
          : [
              { ...pineSpecs[0], xPct: 0.07, height: 108 },
              { ...pineSpecs[3], xPct: 0.93, height: 118 },
            ];

      for (const tree of activePines) {
        const baseX = tree.xPct * width;
        const col = Math.min(cols - 1, Math.max(0, Math.floor(baseX / RES)));
        const baseY = height - groundPile[col] + 10;
        const targetSway = windRef.current
          ? Math.sin(time * 1.1 + tree.swayPhase) * (blizzardRef.current ? 0.045 : 0.02)
          : 0;
        tree.swayVel += (targetSway - tree.sway) * 0.06;
        tree.swayVel *= 0.9;
        tree.sway += tree.swayVel;
        drawOrganicPine(baseX, baseY, tree.height, tree.sway, time);
      }

      smoothPile(groundPile, 0, cols - 1);

      ctx.fillStyle = "rgba(148, 163, 184, 0.22)";
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let c = 0; c < cols; c++) {
        ctx.lineTo(c * RES, height - groundPile[c] - 8);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#f1f5f9";
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let c = 0; c < cols; c++) {
        ctx.lineTo(c * RES, height - groundPile[c]);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();

      // Spread snowmen with personal space + allow walking off-frame and re-entering
      const minSpacingPct = width < 640 ? 15 : 8.5;
      const list = snowmenRef.current;

      for (let i = 0; i < list.length; i++) {
        const man = list[i];
        if (activeIdRef.current !== man.id) {
          // Gentle personal-space repulsion so snowmen don't stack on mobile
          let sepPush = 0;
          for (let j = 0; j < list.length; j++) {
            if (i === j) continue;
            const other = list[j];
            const diff = man.xPct - other.xPct;
            const dist = Math.abs(diff);
            if (dist < minSpacingPct) {
              const dir = diff === 0 ? (man.id > other.id ? 1 : -1) : Math.sign(diff);
              sepPush += dir * ((minSpacingPct - dist) / minSpacingPct) * 0.012;
            }
          }

          man.xPct += man.vxPct + sepPush;

          // Walk naturally off-frame and re-enter from the other side
          if (man.xPct > 110) {
            man.xPct = -10;
          } else if (man.xPct < -10) {
            man.xPct = 110;
          }

          // Occasional tiny snow-friction puff at feet
          if (frameCounter % 24 === 0 && Math.random() < 0.45 && man.xPct >= 0 && man.xPct <= 100) {
            const fx = (man.xPct / 100) * width;
            const colF = Math.min(cols - 1, Math.max(0, Math.floor(fx / RES)));
            bursts.push({
              x: fx,
              y: height - groundPile[colF] + 2,
              vx: -Math.sign(man.vxPct) * (0.4 + Math.random() * 0.6),
              vy: -0.5 - Math.random() * 0.6,
              life: 0,
              maxLife: 16,
              r: 1.4,
              color: "#e2e8f0",
            });
          }
        }

        const el = snowmanDomRefs.current[man.id];
        if (el) {
          const px = (man.xPct / 100) * width;
          const col = Math.min(cols - 1, Math.max(0, Math.floor(px / RES)));
          const colL = Math.max(0, col - 3);
          const colR = Math.min(cols - 1, col + 3);
          const localH = groundPile[col];
          const slopeRad = Math.atan2(
            -(groundPile[colR] - groundPile[colL]),
            Math.max(1, (colR - colL) * RES)
          );
          const slopeDeg = Math.max(-10, Math.min(10, (slopeRad * 180) / Math.PI));
          el.style.left = `${man.xPct}%`;
          // Account for 5.5px SVG bottom padding + sink 8px into the snow bank so it always touches the snow
          el.style.bottom = `${Math.max(0, localH - 14)}px`;
          el.style.transform = `translateX(-50%) rotate(${slopeDeg.toFixed(2)}deg)`;
        }
      }

      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.life += 1;
        if (b.life >= b.maxLife) {
          bursts.splice(i, 1);
          continue;
        }
        b.x += b.vx;
        b.y += b.vy;
        b.vy += 0.1;
        ctx.globalAlpha = 1 - b.life / b.maxLife;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fillStyle = b.color;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      if (isCoarseMobile) {
        window.removeEventListener("deviceorientation", handleOrientation);
        window.removeEventListener("devicemotion", handleMotion);
      }
    };
  }, [holidayEnabled]);

  const requestIosMotionIfNeeded = async () => {
    if (motionPermRequestedRef.current) return;
    motionPermRequestedRef.current = true;
    const DME = window.DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<"granted" | "denied">;
    };
    if (typeof DME?.requestPermission === "function") {
      try {
        await DME.requestPermission();
      } catch {
        // ignore if denied
      }
    }
  };

  const handleNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLocalDev && deviceCreatedCount >= MAX_SNOWMEN_PER_DEVICE) return;
    const text = noteInput.trim();
    if (!text) return;

    const deviceId = getOrCreateDeviceId();
    setNoteInput("");

    try {
      const res = await fetch(getApiUrl("/api/oms/snowmen"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, deviceId }),
      });

      if (res.status === 429) {
        setDeviceCreatedCount(MAX_SNOWMEN_PER_DEVICE);
        window.localStorage.setItem(
          DEVICE_CREATED_KEY,
          String(MAX_SNOWMEN_PER_DEVICE)
        );
        toast.error("This device has already placed 2 snowmen.");
        return;
      }

      if (res.ok) {
        const data = await res.json();
        const created = data.snowman as NoteSnowman;
        const nextCount = deviceCreatedCount + 1;
        setDeviceCreatedCount(nextCount);
        window.localStorage.setItem(DEVICE_CREATED_KEY, String(nextCount));
        setNoteSnowmen((prev) =>
          prev.some((m) => m.id === created.id)
            ? prev
            : [...prev.slice(-39), created]
        );
        setActiveSnowmanId(created.id);
        triggerHaptic();
        navigator.vibrate?.([18, 30, 24]);
        burstQueueRef.current.push({
          x: (window.innerWidth * created.xPct) / 100,
          y: window.innerHeight - 55,
          color: created.scarfColor,
          count: 24,
        });
        return;
      }
    } catch {
      // Offline fallback below
    }

    const xPct = 20 + Math.random() * 60;
    const scarfColor = SCARF_COLORS[Math.floor(Math.random() * SCARF_COLORS.length)];
    const hat = HATS[Math.floor(Math.random() * HATS.length)];

    const newMan: NoteSnowman = {
      id: Date.now(),
      text,
      xPct,
      vxPct: (Math.random() > 0.5 ? 1 : -1) * (0.015 + Math.random() * 0.01),
      minXPct: Math.max(12, xPct - 10),
      maxXPct: Math.min(88, xPct + 10),
      scale: 0.85 + Math.random() * 0.25,
      scarfColor,
      hat,
      cheers: 1,
    };

    const nextCount = deviceCreatedCount + 1;
    setDeviceCreatedCount(nextCount);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(DEVICE_CREATED_KEY, String(nextCount));
    }

    setNoteSnowmen((prev) => [...prev.slice(-39), newMan]);
    setActiveSnowmanId(newMan.id);
    triggerHaptic();
    navigator.vibrate?.([18, 30, 24]);

    burstQueueRef.current.push({
      x: (window.innerWidth * xPct) / 100,
      y: window.innerHeight - 55,
      color: scarfColor,
      count: 24,
    });
  };

  const handleCheerSnowman = async (id: number) => {
    setNoteSnowmen((prev) =>
      prev.map((m) => (m.id === id ? { ...m, cheers: m.cheers + 1 } : m))
    );
    try {
      await fetch(getApiUrl(`/api/oms/snowmen/${id}/cheer`), {
        method: "POST",
      });
    } catch {
      // ignore offline cheer
    }
  };

  return (
    <div
      onTouchStart={requestIosMotionIfNeeded}
      className="relative min-h-[100dvh] w-full overflow-hidden bg-[#141413] text-zinc-100 select-none"
    >
      {holidayEnabled && (
        <canvas
          ref={canvasRef}
          className="fixed inset-0 z-10 h-full w-full cursor-crosshair"
        />
      )}

      {/* Minimal Top HUD */}
      <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-8 pt-12 sm:pt-14">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Evergreeners
          </Link>
          <span className="text-zinc-700">/</span>
          <span className="text-xs font-semibold text-zinc-100">OMS</span>
        </div>

        <nav
          aria-label="OMS Sections"
          className="inline-flex items-center rounded-xl border border-white/10 bg-black/40 backdrop-blur-md p-1 gap-1"
        >
          <Link
            to="/oms"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-black"
          >
            <Home className="w-3.5 h-3.5" />
            Home
          </Link>
          <Link
            to="/oms/season"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white transition-colors"
          >
            <Swords className="w-3.5 h-3.5" />
            Season
          </Link>
          <Link
            to="/oms/rewards"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white transition-colors"
          >
            <Gift className="w-3.5 h-3.5" />
            Rewards
          </Link>
        </nav>

        {holidayEnabled && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBlizzard((b) => !b)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs border transition-colors",
                blizzard
                  ? "border-primary/50 bg-primary/15 text-primary"
                  : "border-white/10 bg-black/30 text-zinc-400 hover:text-zinc-100"
              )}
            >
              <Snowflake className="w-3.5 h-3.5" />
              {blizzard ? "Blizzard" : "Light Snow"}
            </button>

            <button
              type="button"
              onClick={() => setWindOn((w) => !w)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs border transition-colors",
                windOn
                  ? "border-white/20 bg-white/5 text-zinc-200"
                  : "border-white/10 bg-black/30 text-zinc-500"
              )}
            >
              <Wind className="w-3.5 h-3.5" />
              Wind
            </button>
          </div>
        )}
      </header>

      {/* Center floating headline + snow-covered bar */}
      <main className="relative z-20 pointer-events-none flex min-h-[calc(100dvh-160px)] flex-col items-center justify-center px-3 sm:px-4 pb-28 sm:pb-24">
        <div className="w-full max-w-2xl flex flex-col items-center space-y-5 sm:space-y-6">
          <div className="text-center space-y-1.5 sm:space-y-2 pointer-events-auto">
            <p className="text-[10px] sm:text-xs font-mono uppercase tracking-[0.2em] text-primary">
              Open Minds Society · Under Development
            </p>
            <h1 className="font-serif text-2xl sm:text-5xl font-normal tracking-tight text-zinc-100">
              Quietly building for the new year.
            </h1>
          </div>

          <div className="relative w-full max-w-xl pt-8 sm:pt-10 pointer-events-auto">
            {holidayEnabled && (
              <div className="pointer-events-auto absolute right-4 sm:right-9 -top-3 sm:-top-4 z-30 flex items-end gap-1">
                <Snowman3D
                  scale={isMobile ? 0.56 : 0.7}
                  scarfColor="#f59e0b"
                  hat="beanie"
                  hasNote={false}
                />
                <Snowman3D
                  scale={isMobile ? 0.76 : 0.95}
                  scarfColor="#22c55e"
                  hat="tophat"
                  hasNote={false}
                />
              </div>
            )}

            <div
              ref={barRef}
              className="relative rounded-2xl border border-white/10 bg-[#1f1f1d]/95 backdrop-blur-xl p-3.5 sm:p-4 shadow-2xl space-y-3"
            >
              <form onSubmit={handleNoteSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={noteInput}
                  disabled={remainingSnowmen === 0}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={
                    remainingSnowmen > 0
                      ? "Write a note to spawn a snowman on the snow..."
                      : "You have placed both snowmen from this device."
                  }
                  className="w-full bg-transparent text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-60"
                />
                {noteInput.trim() && remainingSnowmen > 0 && (
                  <button
                    type="submit"
                    className="shrink-0 rounded-xl bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                  >
                    {isLocalDev ? "Spawn Snowman" : `Spawn (${remainingSnowmen} left)`}
                  </button>
                )}
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5 text-[11px] sm:text-xs">
                <span className="text-zinc-400">
                  {isLocalDev
                    ? `Click any snowman to read (${noteSnowmen.length} playing).`
                    : remainingSnowmen > 0
                      ? `Click any snowman to read (${remainingSnowmen}/${MAX_SNOWMEN_PER_DEVICE} spawns left).`
                      : "Device limit reached (2/2 snowmen). Click any snowman to read."}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to="/oms/season"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 px-3 py-1.5 text-xs font-medium text-emerald-300 transition-colors"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    Season Hub
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>

                  <Link
                    to="/oms/rewards"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors"
                  >
                    <Gift className="w-3.5 h-3.5 text-primary" />
                    Rewards
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Playful 3D-shaded Note Snowmen grounded directly on the snow surface */}
      {holidayEnabled && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-44">
        {/* Note-Carrying Snowmen (snapped to exact snow height & slope; pause when clicked) */}
        {noteSnowmen.map((man) => {
          const isSelected = activeSnowmanId === man.id;
          return (
            <div
              key={man.id}
              ref={(el) => {
                snowmanDomRefs.current[man.id] = el;
              }}
              style={{
                left: `${man.xPct}%`,
                bottom: "30px",
                zIndex: isSelected ? 45 : Math.round(man.scale * 20),
              }}
              className="pointer-events-auto absolute -translate-x-1/2 will-change-transform"
            >
              <AnimatePresence>
                {isSelected && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.92 }}
                    className={cn(
                      "absolute bottom-full mb-2.5 w-52 sm:w-60 rounded-2xl border border-white/15 bg-[#1b1b19]/95 backdrop-blur-xl p-3 shadow-2xl z-40",
                      man.xPct < 30
                        ? "left-0"
                        : man.xPct > 70
                          ? "right-0"
                          : "left-1/2 -translate-x-1/2"
                    )}
                  >
                    <p className="text-xs text-zinc-100 leading-relaxed">
                      "{man.text}"
                    </p>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400">
                      <button
                        type="button"
                        onClick={() => handleCheerSnowman(man.id)}
                        className="rounded-lg border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary hover:bg-primary/20 transition-colors"
                      >
                        +1 Warmth ({man.cheers})
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSnowmanId(null)}
                        className="hover:text-zinc-200"
                      >
                        Resume
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <Snowman3D
                scale={isMobile ? man.scale * 0.78 : man.scale}
                scarfColor={man.scarfColor}
                hat={man.hat}
                hasNote
                isSelected={isSelected}
                onClick={() => {
                  setActiveSnowmanId(isSelected ? null : man.id);
                  burstQueueRef.current.push({
                    x: (window.innerWidth * man.xPct) / 100,
                    y: window.innerHeight - 52,
                    color: man.scarfColor,
                    count: 14,
                  });
                }}
              />
            </div>
          );
        })}
        </div>
      )}
    </div>
  );
}
