"use client"

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react"

export type GlyphMoundVariant = "glyph" | "dots"

export interface GlyphMoundVoiceInputProps {
  /** "glyph": the mound is drawn in shimmering monospace characters. "dots": a dot matrix whose dot size follows the level. */
  variant?: GlyphMoundVariant
  /** The words the input "hears". They fly out of the mound and land in order. Split on ordinary spaces only, so a no-break space keeps two words together. */
  phrase?: string
  /** Shown while the field is empty. */
  placeholder?: string
  /** Shown from the tap until the first word lands. */
  listeningLabel?: string
  /** Loop the whole take (tap, dictate, think, clear) without interaction. */
  autoPlay?: boolean
  /** Height of the stage the card is centred in. */
  height?: string | number
  className?: string
  /** Called once a take finishes, with the full transcript. */
  onTranscript?: (text: string) => void
}

type Phase = "idle" | "listening" | "thinking" | "done" | "clearing"

// #region timeline
export const T = {
  firstWord: 1.4,
  perWord: 0.3,
  flight: 0.62,
  resolve: 0.5,
  thinkAfter: 0.3,
  think: 2.3,
  hold: 3.1,
  clearStagger: 0.02,
  clearDur: 0.4,
  emptyGap: 0.45,
  restBeforeTap: 1.0,
}

export interface Timeline {
  preClear: boolean
  tap: number
  spawns: number[]
  /** When the mound starts to sink: it settles while the last words are still in flight. */
  fall: number
  think: number
  done: number
  clear: number
  placeholder: number
  next: number
}

export function clearSpan(words: number) {
  return (words - 1) * T.clearStagger + T.clearDur
}

export function makeTimeline(
  words: number,
  tap: number,
  preClear: boolean,
  loop: boolean,
  timing: Pick<typeof T, "firstWord" | "perWord" | "thinkAfter" | "think"> = T,
): Timeline {
  const spawns = Array.from({ length: words }, (_, i) => tap + timing.firstWord + i * timing.perWord)
  const last = spawns[spawns.length - 1] ?? tap + timing.firstWord
  const think = last + timing.thinkAfter
  const done = think + timing.think
  const clear = loop ? done + T.hold : Infinity
  const placeholder = clear + clearSpan(words) + T.emptyGap
  return { preClear, tap, spawns, fall: think - 0.9, think, done, clear, placeholder, next: placeholder + T.restBeforeTap }
}

export function phaseAt(tl: Timeline, t: number): Phase {
  if (t < tl.tap) return tl.preClear ? "clearing" : "idle"
  if (t < tl.think) return "listening"
  if (t < tl.done) return "thinking"
  if (t < tl.clear) return "done"
  if (t < tl.placeholder) return "clearing"
  return "idle"
}

export function stopEarly(tl: Timeline, t: number, loop: boolean): Timeline {
  if (t < tl.tap || t >= tl.think) return tl
  const spawns = tl.spawns.map((s, i) => {
    if (s <= t) return s
    const k = tl.spawns.slice(0, i).filter((x) => x > t).length
    return t + 0.05 + k * 0.07
  })
  const last = spawns[spawns.length - 1] ?? t
  const think = Math.max(t + 0.05, last + 0.15)
  const done = think + T.think
  const clear = loop ? done + T.hold : Infinity
  const placeholder = clear + clearSpan(spawns.length) + T.emptyGap
  return { ...tl, spawns, fall: Math.min(tl.fall, t), think, done, clear, placeholder, next: placeholder + T.restBeforeTap }
}
// #endregion

const hn = (a: number, b: number, c: number) => {
  const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453
  return s - Math.floor(s)
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (v: number) => {
  const x = clamp01(v)
  return x * x * (3 - 2 * x)
}

const TIER_FAINT = ".,:;~-=+'"
const TIER_LOW = "()/|1?ijltfrxvnuczj"
const TIER_MID = "JUYXCLQ0Zmwqpdbkhao"
const TIER_HIGH = "*#%&8$BMW@"

function pickChar(v: number) {
  const tier = v < 0.12 ? TIER_FAINT : v < 0.38 ? TIER_LOW : v < 0.62 ? TIER_MID : TIER_HIGH
  return tier[(Math.random() * tier.length) | 0]
}

interface Particle {
  word: number
  born: number
  dur: number
  x0: number
  y0: number
  cx: number
  cy: number
  x1: number
  y1: number
  size: number
}

/**
 * Headless self-writing text reveal powered by the GlyphMound particle & blur-resolve engine.
 * Renders only the text and the shimmering glyph mound stream underneath — no card chrome,
 * no recording button, and no timer.
 */
export interface GlyphMoundTextRevealProps {
  phrase: string
  variant?: GlyphMoundVariant
  /** RGB triplet string for glyphs/particles, e.g. "16,185,129" or "244,244,244". */
  colorRgb?: string
  /** Seconds before the first word leaves the mound. */
  firstWordDelay?: number
  /** Seconds between consecutive words. */
  perWordDelay?: number
  /** Extra height (px) reserved at the bottom for the glyph mound. */
  moundHeight?: number
  className?: string
  textClassName?: string
  style?: CSSProperties
  onComplete?: () => void
}

export function GlyphMoundTextReveal({
  phrase,
  variant = "glyph",
  colorRgb = "226,232,240",
  firstWordDelay = 0.28,
  perWordDelay = 0.11,
  moundHeight = 52,
  className = "",
  textClassName = "",
  style,
  onComplete,
}: GlyphMoundTextRevealProps) {
  const words = useMemo(() => phrase.trim().split(/[ \t\r\n]+/).filter(Boolean), [phrase])

  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([])

  const eng = useRef({
    clock: 0,
    tl: null as Timeline | null,
    t0: 0,
    spawned: 0,
    particles: [] as Particle[],
    chars: [] as string[],
    reported: false,
    reduced: false,
  })

  const propsRef = useRef({ words, variant, colorRgb, firstWordDelay, perWordDelay, onComplete })
  propsRef.current = { words, variant, colorRgb, firstWordDelay, perWordDelay, onComplete }

  useEffect(() => {
    const e = eng.current
    e.t0 = e.clock
    e.tl = makeTimeline(words.length, 0.05, false, false, {
      firstWord: firstWordDelay,
      perWord: perWordDelay,
      thinkAfter: 0.2,
      think: 0.7,
    })
    e.spawned = 0
    e.particles = []
    e.reported = false
  }, [words, firstWordDelay, perWordDelay])

  useEffect(() => {
    const stage = stageRef.current
    const canvas = canvasRef.current
    if (!stage || !canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const e = eng.current
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    e.reduced = mq.matches
    const onMq = () => (e.reduced = mq.matches)
    mq.addEventListener?.("change", onMq)

    let w = 0
    let h = 0
    let dpr = 1
    const resize = () => {
      const r = stage.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = r.width
      h = r.height
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(stage)

    let visible = true
    const io = new IntersectionObserver(([en]) => (visible = en.isIntersecting))
    io.observe(stage)

    let raf = 0
    let last = performance.now()

    const moundCentre = (t: number) => w * (0.48 + 0.06 * Math.sin(t * 0.9) + 0.03 * Math.sin(t * 2.3 + 1))

    const shape = (x: number, t: number, still: boolean) => {
      const c = still ? w * 0.5 : moundCentre(t)
      const dx = Math.abs(x - c) / (w * 0.36)
      const tri = dx < 1 ? (1 - dx) ** 1.15 : 0
      const gau = Math.exp(-(((x - c) / (w * 0.17)) ** 2))
      const so = still ? w * 0.08 : w * 0.1 * Math.sin(t * 1.3 + 1)
      const sec = 0.3 * Math.exp(-(((x - c - so) / (w * 0.07)) ** 2))
      const loud = still
        ? 1
        : 0.72 + 0.2 * (0.5 + 0.5 * Math.sin(t * 8.3)) * (0.5 + 0.5 * Math.sin(t * 2.9 + 1)) + 0.08 * Math.sin(t * 11.3 + x * 0.035)
      return ((0.6 * tri + 0.4 * gau + sec) / 1.05) * loud
    }

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (!visible || document.hidden) return
      e.clock += dt

      const { words: ws, variant: v, colorRgb: col, onComplete: report } = propsRef.current
      const tl = e.tl
      const t = e.clock - e.t0
      if (!tl) return

      const ph = phaseAt(tl, t)
      if (ph === "done" && !e.reported) {
        e.reported = true
        report?.()
      }

      const reduced = e.reduced
      const flight = 0.46
      const resolve = 0.38

      for (let i = 0; i < ws.length; i++) {
        const el = wordRefs.current[i]
        if (!el) continue
        let op = 0
        let blur = 0
        if (t >= tl.tap) {
          const land = tl.spawns[i] + (reduced ? 0 : flight)
          const p = clamp01((t - land + 0.1) / resolve)
          op = reduced ? smooth(p * 2) : p <= 0 ? 0 : 0.25 + 0.75 * smooth(p)
          blur = reduced ? 0 : 6.5 * (1 - smooth(p))
        }
        el.style.opacity = op.toFixed(3)
        el.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none"
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      if (w === 0 || h === 0) return

      let env = 0
      if (t >= tl.tap && t < tl.done) {
        env = smooth((t - tl.tap) / 0.5) * (1 - 0.8 * smooth((t - tl.fall) / 0.8))
      } else if (t >= tl.done) {
        env = 0.2 * (1 - smooth((t - tl.done) / 0.55))
      }

      const base = h - 4
      const moundAmp = Math.min(48, Math.max(28, moundHeight * 0.85))

      if (env > 0.005) {
        if (v === "glyph") {
          const cw = 5.2
          const rh = 7.4
          const cols = Math.floor((w - 8) / cw)
          const x0 = (w - cols * cw) / 2
          const rows = 8
          if (e.chars.length !== cols * rows) e.chars = new Array(cols * rows).fill("")
          ctx.font = `500 7.8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
          ctx.textAlign = "center"
          ctx.textBaseline = "middle"
          const c = reduced ? w * 0.5 : moundCentre(t)
          for (let ci = 0; ci < cols; ci++) {
            const x = x0 + (ci + 0.5) * cw
            const hp = env * moundAmp * shape(x, t, reduced)
            const floor = env * Math.exp(-(((x - c) / (w * 0.36)) ** 8))
            for (let r = 0; r < rows; r++) {
              const yc = r * rh + rh / 2
              const d = hp - yc
              let lv = d > 0 ? clamp01(d / (24 * Math.max(0.45, env)) + 0.28) : -1
              if (r === 0 && floor > 0.2) lv = Math.max(lv, 0.16 + 0.28 * floor)
              let alpha: number
              if (lv < 0) {
                if (d < -12 || reduced || Math.abs(x - c) > w * 0.37) continue
                const idx = ci * rows + r
                const seed = Math.sin(idx * 12.9898 + Math.floor(t * 9) * 78.233) * 43758.5453
                if (seed - Math.floor(seed) > 0.1 * env) continue
                lv = 0.05
                alpha = 0.32 * env
              } else {
                const n = reduced ? 0.7 : hn(ci, r, Math.floor(t * 12))
                if (r > 0 && n < 0.1 * (1 - lv)) continue
                lv = clamp01(lv * (0.75 + 0.4 * n))
                alpha = (0.22 + 0.78 * lv) * Math.min(1, env * 3)
              }
              const idx = ci * rows + r
              if (!e.chars[idx] || (!reduced && Math.random() < 0.32)) e.chars[idx] = pickChar(lv)
              ctx.fillStyle = `rgba(${col},${alpha.toFixed(3)})`
              ctx.fillText(e.chars[idx], x, base - yc)
            }
          }
        }
      }

      if (!reduced) {
        while (e.spawned < ws.length && t >= tl.spawns[e.spawned]) {
          const i = e.spawned++
          const el = wordRefs.current[i]
          if (!el) continue
          const cr = stage.getBoundingClientRect()
          const r = el.getBoundingClientRect()
          const tx = r.left - cr.left
          const ty = r.top - cr.top + r.height / 2
          const n = Math.min(20, 8 + Math.round(ws[i].length * 1.4))
          const c = moundCentre(t)
          for (let k = 0; k < n; k++) {
            const sx = c + (Math.random() - 0.5) * w * 0.16
            const sy = base - env * moundAmp * shape(sx, t, false) + 2
            const x1 = tx + Math.random() * r.width
            const y1 = ty + (Math.random() - 0.5) * r.height * 0.65
            e.particles.push({
              word: i,
              born: tl.spawns[i] + Math.random() * 0.16,
              dur: 0.32 + Math.random() * 0.16,
              x0: sx,
              y0: sy,
              cx: (sx + x1) / 2 + (Math.random() - 0.3) * 44,
              cy: Math.min(sy, y1) - 8 - Math.random() * 24,
              x1,
              y1,
              size: 1.4 + Math.random() * 1.0,
            })
          }
        }

        const at = (p: Particle, u: number) => {
          const q = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2
          const a = 1 - q
          return [a * a * p.x0 + 2 * a * q * p.cx + q * q * p.x1, a * a * p.y0 + 2 * a * q * p.cy + q * q * p.y1]
        }
        const keep: Particle[] = []
        for (const p of e.particles) {
          const age = t - p.born
          if (age < 0) {
            keep.push(p)
            continue
          }
          const u = age / p.dur
          if (u > 1.35) continue
          keep.push(p)
          const fade = u <= 1 ? 1 : 1 - (u - 1) / 0.35
          const [x, y] = at(p, Math.min(1, u))
          const jx = u > 1 ? (Math.random() - 0.5) * 1.4 : 0
          const jy = u > 1 ? (Math.random() - 0.5) * 1.4 : 0
          if (u > 0.04 && u < 1) {
            const [bx, by] = at(p, Math.max(0, u - 0.07))
            const g = ctx.createLinearGradient(bx, by, x, y)
            g.addColorStop(0, `rgba(${col},0)`)
            g.addColorStop(1, `rgba(${col},${(0.45 * fade).toFixed(3)})`)
            ctx.strokeStyle = g
            ctx.lineWidth = p.size * 0.7
            ctx.beginPath()
            ctx.moveTo(bx, by)
            ctx.lineTo(x, y)
            ctx.stroke()
          }
          ctx.fillStyle = `rgba(${col},${(0.95 * fade).toFixed(3)})`
          ctx.fillRect(x + jx - p.size / 2, y + jy - p.size / 2, p.size, p.size)
        }
        e.particles = keep
      }
    }

    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      mq.removeEventListener?.("change", onMq)
    }
  }, [moundHeight])

  return (
    <div
      ref={stageRef}
      className={`relative w-full ${className}`}
      style={{ paddingBottom: moundHeight, ...style }}
      aria-label={phrase}
    >
      <div className={`relative z-10 ${textClassName}`}>
        {words.map((word, i) => (
          <Fragment key={`${i}-${word}`}>
            <span
              ref={(el) => {
                wordRefs.current[i] = el
              }}
              className="inline-block will-change-[opacity,filter]"
              style={{ opacity: 0 }}
            >
              {word}
            </span>
            {i < words.length - 1 ? " " : ""}
          </Fragment>
        ))}
      </div>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
      />
    </div>
  )
}

export default function GlyphMoundVoiceInput({
  variant = "glyph",
  phrase = "Remind me to send Client\u00a01 the case study, then book a quiet call with Client\u00a02 on Friday.",
  placeholder = "Tap the key and speak",
  listeningLabel = "Listening…",
  autoPlay = true,
  height = "100svh",
  className = "",
  onTranscript,
}: GlyphMoundVoiceInputProps) {
  const words = useMemo(() => phrase.trim().split(/[ \t\r\n]+/).filter(Boolean), [phrase])

  const cardRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([])
  const idlePhRef = useRef<HTMLSpanElement>(null)
  const listenPhRef = useRef<HTMLSpanElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  const [phase, setPhase] = useState<Phase>("idle")
  const [seconds, setSeconds] = useState(0)

  const eng = useRef({
    clock: 0,
    tl: null as Timeline | null,
    t0: 0,
    spawned: 0,
    particles: [] as Particle[],
    chars: [] as string[],
    color: "255,255,255",
    dark: true,
    phase: "idle" as Phase,
    seconds: -1,
    reported: false,
    reduced: false,
  })

  const propsRef = useRef({ autoPlay, onTranscript, words, variant })
  propsRef.current = { autoPlay, onTranscript, words, variant }

  const begin = useCallback((preClear: boolean, tap: number) => {
    const e = eng.current
    e.t0 = e.clock
    e.tl = makeTimeline(propsRef.current.words.length, tap, preClear, propsRef.current.autoPlay)
    e.spawned = 0
    e.particles = []
    e.reported = false
  }, [])

  useEffect(() => {
    if (autoPlay) begin(false, 0.55)
    else eng.current.tl = null
  }, [autoPlay, words, begin])

  const onPress = () => {
    const e = eng.current
    const t = e.clock - e.t0
    const p = e.tl ? phaseAt(e.tl, t) : "idle"
    if (p === "listening" && e.tl) {
      e.tl = stopEarly(e.tl, t, propsRef.current.autoPlay)
      return
    }
    if (p === "thinking") return
    const hasText = p === "done" || p === "clearing"
    begin(hasText, hasText ? clearSpan(propsRef.current.words.length) + 0.25 : 0.12)
  }

  useEffect(() => {
    const card = cardRef.current
    const canvas = canvasRef.current
    if (!card || !canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const e = eng.current
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    e.reduced = mq.matches
    const onMq = () => (e.reduced = mq.matches)
    mq.addEventListener?.("change", onMq)

    let w = 0
    let h = 0
    let dpr = 1
    const resize = () => {
      const r = card.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2.5)
      w = r.width
      h = r.height
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = w + "px"
      canvas.style.height = h + "px"
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(card)

    e.color = "244,244,244"
    e.dark = true

    let visible = true
    const io = new IntersectionObserver(([en]) => (visible = en.isIntersecting))
    io.observe(card)

    let raf = 0
    let last = performance.now()

    const moundCentre = (t: number) => w * (0.52 + 0.035 * Math.sin(t * 0.9) + 0.02 * Math.sin(t * 2.3 + 1))

    const shape = (x: number, t: number, still: boolean) => {
      const c = still ? w * 0.52 : moundCentre(t)
      const dx = Math.abs(x - c) / (w * 0.33)
      const tri = dx < 1 ? (1 - dx) ** 1.15 : 0
      const gau = Math.exp(-(((x - c) / (w * 0.15)) ** 2))
      const so = still ? w * 0.08 : w * 0.1 * Math.sin(t * 1.3 + 1)
      const sec = 0.3 * Math.exp(-(((x - c - so) / (w * 0.06)) ** 2))
      const so2 = still ? -w * 0.12 : -w * 0.14 * Math.sin(t * 0.7 + 2)
      const third = still ? 0 : 0.22 * Math.max(0, Math.sin(t * 1.9)) * Math.exp(-(((x - c - so2) / (w * 0.05)) ** 2))
      const loud = still
        ? 1
        : 0.7 + 0.22 * (0.5 + 0.5 * Math.sin(t * 8.3)) * (0.5 + 0.5 * Math.sin(t * 2.9 + 1)) + 0.08 * Math.sin(t * 11.3 + x * 0.035)
      return ((0.6 * tri + 0.4 * gau + sec + third) / 1.05) * loud
    }

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (!visible || document.hidden) return
      e.clock += dt

      const { autoPlay: loop, words: ws, variant: v, onTranscript: report } = propsRef.current
      let tl = e.tl
      let t = e.clock - e.t0
      if (tl && loop && t >= tl.next) {
        begin(false, 0)
        tl = e.tl
        t = 0
      }

      const ph: Phase = tl ? phaseAt(tl, t) : "idle"
      if (ph !== e.phase) {
        e.phase = ph
        setPhase(ph)
        if (ph === "done" && !e.reported) {
          e.reported = true
          report?.(ws.join(" "))
        }
      }
      const secs = tl && ph === "listening" ? Math.floor(Math.max(0, t - tl.tap)) : 0
      if (secs !== e.seconds) {
        e.seconds = secs
        setSeconds(secs)
      }

      const reduced = e.reduced

      const idleOp = !tl
        ? 1
        : t < tl.tap
          ? tl.preClear
            ? 0
            : 1 - smooth((t - (tl.tap - 0.12)) / 0.12)
          : smooth((t - tl.placeholder) / 0.4)
      const firstSpawn = tl ? tl.spawns[0] ?? tl.think : 0
      const listenOp =
        tl && t >= tl.tap && t < tl.think + 0.3
          ? smooth((t - tl.tap - 0.12) / 0.15) * (1 - smooth((t - firstSpawn - 0.05) / 0.3))
          : 0
      if (idlePhRef.current) idlePhRef.current.style.opacity = String(idleOp)
      if (listenPhRef.current) listenPhRef.current.style.opacity = String(listenOp)

      for (let i = 0; i < ws.length; i++) {
        const el = wordRefs.current[i]
        if (!el) continue
        let op = 0
        let blur = 0
        let lift = 0
        if (tl) {
          if (t < tl.tap) {
            if (tl.preClear) {
              const c = clamp01((t - i * T.clearStagger) / T.clearDur)
              op = 1 - c
              blur = 6 * c
            }
          } else if (t >= tl.clear) {
            const c = clamp01((t - tl.clear - i * T.clearStagger) / T.clearDur)
            op = 1 - smooth(c)
            blur = 6 * c
            lift = -3 * smooth(c)
          } else {
            const land = tl.spawns[i] + (reduced ? 0 : T.flight)
            const p = clamp01((t - land + 0.1) / T.resolve)
            op = reduced ? smooth(p * 2) : p <= 0 ? 0 : 0.3 + 0.7 * smooth(p)
            blur = reduced ? 0 : 7 * (1 - smooth(p))
          }
        }
        el.style.opacity = op.toFixed(3)
        el.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none"
        el.style.transform = lift < -0.05 ? `translateY(${lift.toFixed(2)}px)` : ""
      }

      if (buttonRef.current && tl && !reduced) {
        const k = Math.exp(-(((t - tl.tap) / 0.07) ** 2))
        buttonRef.current.style.transform = k > 0.01 ? `scale(${(1 - 0.08 * k).toFixed(3)})` : ""
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      if (!tl || w === 0) return

      let env = 0
      if (t >= tl.tap && t < tl.done)
        env = smooth((t - tl.tap - 0.05) / 1.0) * (1 - 0.76 * smooth((t - tl.fall) / 1.1))
      else if (t >= tl.done) env = 0.24 * (1 - smooth((t - tl.done) / 0.6))

      const col = e.color
      const still = reduced
      const base = h - 6

      if (env > 0.005) {
        if (v === "glyph") {
          const cw = 5.0
          const rh = 7.6
          const cols = Math.floor((w - 8) / cw)
          const x0 = (w - cols * cw) / 2
          const rows = 12
          if (e.chars.length !== cols * rows) e.chars = new Array(cols * rows).fill("")
          ctx.font = `500 7.8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
          ctx.textAlign = "center"
          ctx.textBaseline = "middle"
          const c = still ? w * 0.52 : moundCentre(t)
          for (let ci = 0; ci < cols; ci++) {
            const x = x0 + (ci + 0.5) * cw
            const hp = env * 62 * shape(x, t, still)
            const floor = env * Math.exp(-(((x - c) / (w * 0.33)) ** 8))
            for (let r = 0; r < rows; r++) {
              const yc = r * rh + rh / 2
              const d = hp - yc
              let lv = d > 0 ? clamp01(d / (30 * Math.max(0.45, env)) + 0.3) : -1
              if (r === 0 && floor > 0.2) lv = Math.max(lv, 0.18 + 0.3 * floor)
              let alpha: number
              if (lv < 0) {
                if (d < -14 || still || Math.abs(x - c) > w * 0.34) continue
                const idx = ci * rows + r
                const seed = Math.sin(idx * 12.9898 + Math.floor(t * 9) * 78.233) * 43758.5453
                if (seed - Math.floor(seed) > 0.1 * env) continue
                lv = 0.05
                alpha = 0.32 * env
              } else {
                const n = still ? 0.7 : hn(ci, r, Math.floor(t * 12))
                if (r > 0 && n < 0.1 * (1 - lv)) continue
                lv = clamp01(lv * (0.75 + 0.4 * n))
                alpha = (0.22 + 0.78 * lv) * Math.min(1, env * 3)
              }
              const idx = ci * rows + r
              if (!e.chars[idx] || (!still && Math.random() < 0.32)) e.chars[idx] = pickChar(lv)
              ctx.fillStyle = `rgba(${col},${alpha.toFixed(3)})`
              ctx.fillText(e.chars[idx], x, base - yc + 2)
            }
          }
        } else {
          const pitch = 4.8
          const cols = Math.floor((w - 8) / pitch)
          const x0 = (w - cols * pitch) / 2
          const rows = 18
          const c = still ? w * 0.52 : moundCentre(t)
          for (let ci = 0; ci < cols; ci++) {
            const x = x0 + (ci + 0.5) * pitch
            const hp = env * 62 * shape(x, t, still)
            const floor = env * Math.exp(-(((x - c) / (w * 0.33)) ** 8))
            for (let r = 0; r < rows; r++) {
              const yc = r * pitch + pitch / 2
              const d = hp - yc
              let lv = d > 0 ? clamp01(d / (30 * Math.max(0.45, env)) + 0.12) : -1
              if (r === 0 && floor > 0.2) lv = Math.max(lv, 0.1 + 0.35 * floor * (0.6 + 0.4 * Math.sin(ci * 1.7 + t * 6)))
              let rad: number
              let alpha: number
              if (lv < 0) {
                if (d < -10 || still || Math.abs(x - c) > w * 0.34) continue
                const seed = Math.sin((ci * rows + r) * 12.9898 + Math.floor(t * 9) * 78.233) * 43758.5453
                if (seed - Math.floor(seed) > 0.12 * env) continue
                rad = 0.5
                alpha = 0.35 * env
              } else {
                const n = still ? 0.7 : hn(ci, r, Math.floor(t * 12))
                if (r > 0 && n < 0.34 * (1 - lv)) continue
                const q = clamp01(lv * (0.3 + 0.95 * n))
                rad = 0.45 + 1.75 * q ** 1.25
                alpha = (0.3 + 0.7 * q) * Math.min(1, env * 3)
              }
              ctx.fillStyle = `rgba(${col},${alpha.toFixed(3)})`
              ctx.beginPath()
              ctx.arc(x, base - yc + 2, rad, 0, Math.PI * 2)
              ctx.fill()
            }
          }
        }
      }

      if (!reduced) {
        while (e.spawned < ws.length && t >= tl.spawns[e.spawned]) {
          const i = e.spawned++
          const el = wordRefs.current[i]
          if (!el) continue
          const cr = card.getBoundingClientRect()
          const r = el.getBoundingClientRect()
          const tx = r.left - cr.left
          const ty = r.top - cr.top + r.height / 2
          const n = Math.min(30, 14 + Math.round(ws[i].length * 2))
          const c = moundCentre(t)
          for (let k = 0; k < n; k++) {
            const sx = c + (Math.random() - 0.5) * w * 0.13
            const sy = base - env * 62 * shape(sx, t, false) + 4
            const x1 = tx + Math.random() * r.width
            const y1 = ty + (Math.random() - 0.5) * r.height * 0.7
            e.particles.push({
              word: i,
              born: tl.spawns[i] + Math.random() * 0.3,
              dur: 0.42 + Math.random() * 0.22,
              x0: sx,
              y0: sy,
              cx: (sx + x1) / 2 + (Math.random() - 0.3) * 50,
              cy: Math.min(sy, y1) - 6 - Math.random() * 26,
              x1,
              y1,
              size: v === "glyph" ? 1.5 + Math.random() * 1.1 : 0.9 + Math.random() * 0.8,
            })
          }
        }

        const at = (p: Particle, u: number) => {
          const q = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2
          const a = 1 - q
          return [a * a * p.x0 + 2 * a * q * p.cx + q * q * p.x1, a * a * p.y0 + 2 * a * q * p.cy + q * q * p.y1]
        }
        const keep: Particle[] = []
        for (const p of e.particles) {
          const age = t - p.born
          if (age < 0) {
            keep.push(p)
            continue
          }
          const u = age / p.dur
          if (u > 1.45) continue
          keep.push(p)
          const fade = u <= 1 ? 1 : 1 - (u - 1) / 0.45
          const [x, y] = at(p, Math.min(1, u))
          const jx = u > 1 ? (Math.random() - 0.5) * 1.6 : 0
          const jy = u > 1 ? (Math.random() - 0.5) * 1.6 : 0
          if (u > 0.04 && u < 1) {
            const [bx, by] = at(p, Math.max(0, u - 0.07))
            const g = ctx.createLinearGradient(bx, by, x, y)
            g.addColorStop(0, `rgba(${col},0)`)
            g.addColorStop(1, `rgba(${col},${(0.4 * fade).toFixed(3)})`)
            ctx.strokeStyle = g
            ctx.lineWidth = p.size * 0.7
            ctx.beginPath()
            ctx.moveTo(bx, by)
            ctx.lineTo(x, y)
            ctx.stroke()
          }
          ctx.fillStyle = `rgba(${col},${(0.95 * fade).toFixed(3)})`
          if (v === "glyph") ctx.fillRect(x + jx - p.size / 2, y + jy - p.size / 2, p.size, p.size)
          else {
            ctx.beginPath()
            ctx.arc(x + jx, y + jy, p.size, 0, Math.PI * 2)
            ctx.fill()
          }
        }
        e.particles = keep
      }

      if ("filter" in ctx) {
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.globalCompositeOperation = e.dark ? "lighter" : "source-over"
        ctx.globalAlpha = e.dark ? 0.7 : 0.22
        ctx.filter = `blur(${(3 * dpr).toFixed(1)}px)`
        ctx.drawImage(canvas, 0, 0)
        ctx.restore()
      }
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      mq.removeEventListener?.("change", onMq)
    }
  }, [begin])

  const live = phase === "listening" || phase === "thinking"
  const statusRef = useRef("0:00")
  if (phase === "thinking") statusRef.current = "thinking"
  else if (phase === "listening") statusRef.current = `0:${String(Math.min(59, seconds)).padStart(2, "0")}`
  const status = statusRef.current
  const label = phase === "listening" ? "Stop dictation" : phase === "thinking" ? "Transcribing" : "Start dictation"

  return (
    <div
      className={`relative flex w-full items-center justify-center bg-background px-4 ${className}`}
      style={
        {
          width: "100%",
          height,
          minHeight: 200,
          "--color-background": "#0b0b0b",
          "--color-foreground": "#f4f4f4",
          "--color-muted-foreground": "#8a8a8a",
          colorScheme: "dark",
        } as CSSProperties
      }
    >
      <div
        ref={cardRef}
        className="relative w-full overflow-hidden"
        style={{
          maxWidth: 440,
          height: 136,
          color: "var(--color-foreground)",
          borderRadius: 22,
          background: "color-mix(in oklab, var(--color-foreground) 7%, var(--color-background))",
          boxShadow:
            "inset 0 1px 0 color-mix(in oklab, var(--color-foreground) 6%, transparent), 0 0 0 1px color-mix(in oklab, var(--color-foreground) 5%, transparent), 0 24px 48px -16px color-mix(in oklab, black 45%, transparent)",
        }}
      >
        <div
          className="absolute select-none"
          style={{ left: 18, top: 15, right: 92, fontSize: 14, lineHeight: "19.5px", maxHeight: 78, overflow: "hidden" }}
          aria-live="polite"
        >
          <span
            ref={idlePhRef}
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{ color: "var(--color-muted-foreground)" }}
          >
            {placeholder}
          </span>
          <span
            ref={listenPhRef}
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{ color: "var(--color-muted-foreground)", opacity: 0 }}
          >
            {listeningLabel}
          </span>
          {words.map((word, i) => (
            <Fragment key={i}>
              <span
                ref={(el) => {
                  wordRefs.current[i] = el
                }}
                className="inline-block"
                style={{ opacity: 0 }}
              >
                {word}
              </span>
              {i < words.length - 1 ? " " : ""}
            </Fragment>
          ))}
        </div>

        <button
          ref={buttonRef}
          type="button"
          onClick={onPress}
          aria-label={label}
          className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors"
          style={{
            background: live ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.1)",
            color: "var(--color-foreground)",
          }}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${live ? "animate-pulse bg-emerald-400" : "bg-neutral-400"}`} />
          <span>{live ? status : "Dictate"}</span>
        </button>

        <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0" />
      </div>
    </div>
  )
}
