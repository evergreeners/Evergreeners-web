import { useEffect, useRef } from "react";

interface PileState {
  heights: Float32Array;
}

/**
 * Pointer-transparent snowfall overlay for /oms/rewards that
 * accumulates snow along the top edge of [data-snow-cap] cards.
 */
export function HolidaySnowOverlay({ isLight }: { isLight: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isLightRef = useRef(isLight);
  isLightRef.current = isLight;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);

    const onResize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize);

    const pointer = { x: -9999, y: -9999 };
    const onPointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    };
    window.addEventListener("pointermove", onPointerMove);

    const RES = 4;
    const piles = new WeakMap<Element, PileState>();

    const getOrSeedPile = (el: Element, spanWidth: number): PileState => {
      const cols = Math.max(4, Math.ceil(spanWidth / RES));
      const existing = piles.get(el);
      if (existing && existing.heights.length === cols) return existing;

      const heights = new Float32Array(cols);
      for (let i = 0; i < cols; i++) {
        const t = i / Math.max(1, cols - 1);
        heights[i] =
          3.2 +
          Math.sin(t * Math.PI) * 3.8 +
          Math.sin(t * 9.5) * 1.1;
      }
      const state = { heights };
      piles.set(el, state);
      return state;
    };

    const flakes = Array.from({ length: 110 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1 + Math.random() * 2,
      vy: 0.55 + Math.random() * 1.0,
      wobble: Math.random() * Math.PI * 2,
    }));

    const tick = () => {
      const time = performance.now() * 0.001;
      ctx.clearRect(0, 0, w, h);
      const light = isLightRef.current;

      const caps = Array.from(document.querySelectorAll("[data-snow-cap]"));
      const visibleCaps: {
        left: number;
        right: number;
        top: number;
        heights: Float32Array;
      }[] = [];

      for (const el of caps) {
        const rect = el.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > h + 20 || rect.width < 40) continue;
        const insetLeft = rect.left + 14;
        const insetRight = rect.right - 14;
        const spanW = insetRight - insetLeft;
        if (spanW <= 20) continue;
        const state = getOrSeedPile(el, spanW);

        // Warm cursor melts snow near top edge
        if (
          pointer.x >= insetLeft &&
          pointer.x <= insetRight &&
          Math.abs(pointer.y - rect.top) < 22
        ) {
          const pCol = Math.floor((pointer.x - insetLeft) / RES);
          for (
            let c = Math.max(0, pCol - 6);
            c <= Math.min(state.heights.length - 1, pCol + 6);
            c++
          ) {
            state.heights[c] = Math.max(0, state.heights[c] - 0.25);
          }
        }

        visibleCaps.push({
          left: insetLeft,
          right: insetRight,
          top: rect.top,
          heights: state.heights,
        });
      }

      // Draw & update snowflakes with collision against card tops
      ctx.fillStyle = light
        ? "rgba(100, 116, 139, 0.32)"
        : "rgba(241, 245, 249, 0.48)";

      for (const f of flakes) {
        f.wobble += 0.015;
        f.x += Math.sin(f.wobble) * 0.35;
        f.y += f.vy;

        let landed = false;
        for (const cap of visibleCaps) {
          if (f.x >= cap.left && f.x <= cap.right) {
            const col = Math.min(
              cap.heights.length - 1,
              Math.max(0, Math.floor((f.x - cap.left) / RES))
            );
            if (f.y >= cap.top - cap.heights[col] && f.y <= cap.top + 6) {
              cap.heights[col] = Math.min(13, cap.heights[col] + 0.45);
              landed = true;
              break;
            }
          }
        }

        if (landed || f.y > h + 8) {
          f.y = -8;
          f.x = Math.random() * w;
          continue;
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw snow caps stacked on top of each visible card with gentle organic wave flow
      for (const cap of visibleCaps) {
        const arr = cap.heights;
        for (let i = 1; i < arr.length - 1; i++) {
          arr[i] = Math.max(1.5, Math.min(14, arr[i] + Math.sin(time * 1.8 + i * 0.35) * 0.03));
          const diff = arr[i] - arr[i + 1];
          if (Math.abs(diff) > 1.2) {
            const transfer = diff * 0.24;
            arr[i] -= transfer;
            arr[i + 1] += transfer;
          }
        }

        ctx.beginPath();
        ctx.moveTo(cap.left, cap.top + 1.5);
        for (let i = 0; i < arr.length; i++) {
          ctx.lineTo(cap.left + i * RES, cap.top - arr[i]);
        }
        ctx.lineTo(cap.right, cap.top + 1.5);
        ctx.closePath();

        if (light) {
          ctx.fillStyle = "#ffffff";
          ctx.fill();
          ctx.strokeStyle = "rgba(148, 163, 184, 0.5)";
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          ctx.fillStyle = "#f8fafc";
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 h-full w-full"
    />
  );
}
