// ─── Evergreeners Wrapped: soundtrack + procedural fallback ────────────────────
// Plays the shared Evergreeners / Divinebound track (/audio/falling_apart.mp3)
// on loop with smooth fades, falling back to a Web Audio procedural pad if the
// audio file cannot be loaded or decoded. Browsers only allow audio after a
// gesture, so playback starts on the first tap/keypress.

type AudioContextConstructor = typeof AudioContext;

const TRACK_URL = '/audio/falling_apart.mp3';
const TRACK_VOLUME = 0.3;
const FADE_MS = 900;

const CHORDS: number[][] = [
    // Dmaj9
    [146.83, 185.0, 220.0, 277.18, 329.63],
    // Bm7
    [123.47, 146.83, 185.0, 220.0],
    // Gmaj7
    [98.0, 123.47, 146.83, 185.0],
    // A7sus4
    [110.0, 146.83, 164.81, 196.0],
];

const MOTIF = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];

const MASTER_VOLUME = 0.15;
const CHORD_MS = 8000;

function audioContextConstructor(): AudioContextConstructor | null {
    if (typeof window === 'undefined') return null;
    const ctor = window.AudioContext
        || (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
    return ctor || null;
}

export class WrappedAmbience {
    private ctx: AudioContext | null = null;
    private master: GainNode | null = null;
    private filter: BiquadFilterNode | null = null;
    private timer: number | null = null;
    private step = 0;
    private disposed = false;
    private playing = false;
    private audio: HTMLAudioElement | null = null;
    private audioFailed = false;
    private fadeTimer: number | null = null;

    private clearFade(): void {
        if (this.fadeTimer !== null) {
            window.clearInterval(this.fadeTimer);
            this.fadeTimer = null;
        }
    }

    private fadeAudio(target: number, onDone?: () => void): void {
        const audio = this.audio;
        if (!audio) return;
        this.clearFade();
        const start = audio.volume;
        const delta = target - start;
        if (Math.abs(delta) < 0.005) {
            audio.volume = target;
            onDone?.();
            return;
        }
        const steps = 18;
        const stepMs = Math.max(20, Math.round(FADE_MS / steps));
        let tick = 0;
        this.fadeTimer = window.setInterval(() => {
            tick += 1;
            const progress = Math.min(1, tick / steps);
            audio.volume = Math.max(0, Math.min(1, start + delta * progress));
            if (progress >= 1) {
                this.clearFade();
                onDone?.();
            }
        }, stepMs);
    }

    private ensureAudio(): HTMLAudioElement | null {
        if (this.audioFailed || typeof Audio === 'undefined') return null;
        if (!this.audio) {
            const el = new Audio(TRACK_URL);
            el.loop = true;
            el.preload = 'auto';
            el.volume = 0;
            el.addEventListener('error', () => {
                this.audioFailed = true;
                this.audio = null;
            });
            this.audio = el;
        }
        return this.audio;
    }

    private build(): boolean {
        if (this.ctx) return true;
        const Ctor = audioContextConstructor();
        if (!Ctor) return false;

        const ctx = new Ctor();
        const master = ctx.createGain();
        master.gain.value = 0;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1400;
        filter.Q.value = 0.6;

        // Slow filter breathing so the pad never sounds static.
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 0.05;
        lfoGain.gain.value = 420;
        lfo.connect(lfoGain).connect(filter.frequency);
        lfo.start();

        // A whisper of air under the chords.
        const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
        const noise = noiseBuffer.getChannelData(0);
        for (let i = 0; i < noise.length; i += 1) {
            noise[i] = (Math.random() * 2 - 1) * 0.5;
        }
        const air = ctx.createBufferSource();
        air.buffer = noiseBuffer;
        air.loop = true;
        const airFilter = ctx.createBiquadFilter();
        airFilter.type = 'bandpass';
        airFilter.frequency.value = 720;
        airFilter.Q.value = 0.5;
        const airGain = ctx.createGain();
        airGain.gain.value = 0.05;
        air.connect(airFilter).connect(airGain).connect(filter);
        air.start();

        filter.connect(master).connect(ctx.destination);
        this.ctx = ctx;
        this.master = master;
        this.filter = filter;
        return true;
    }

    private playChord(): void {
        const ctx = this.ctx;
        const filter = this.filter;
        if (!ctx || !filter || this.disposed) return;

        const now = ctx.currentTime;
        const chord = CHORDS[this.step % CHORDS.length];
        this.step += 1;

        chord.forEach((frequency, index) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = index === 0 ? 'sine' : 'triangle';
            osc.frequency.value = frequency;
            osc.detune.value = (index % 2 === 0 ? -1 : 1) * (2 + index);

            const peak = 0.16 / (index + 1.6);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.linearRampToValueAtTime(peak, now + 2.6);
            gain.gain.linearRampToValueAtTime(peak * 0.75, now + 5.2);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + CHORD_MS / 1000 + 3.2);

            osc.connect(gain).connect(filter);
            osc.start(now);
            osc.stop(now + CHORD_MS / 1000 + 3.4);
            osc.onended = () => {
                osc.disconnect();
                gain.disconnect();
            };
        });

        // Sparse motif: two or three soft plucks per chord, never on the downbeat.
        const notes = 2 + (this.step % 2);
        for (let i = 0; i < notes; i += 1) {
            const delay = 1.6 + i * 1.9 + Math.random() * 0.8;
            const frequency = MOTIF[Math.floor(Math.random() * MOTIF.length)];
            this.pluck(frequency, now + delay);
        }
    }

    private pluck(frequency: number, at: number): void {
        const ctx = this.ctx;
        if (!ctx || !this.master) return;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const panner = ctx.createStereoPanner();
        osc.type = 'triangle';
        osc.frequency.value = frequency;
        panner.pan.value = Math.random() * 1.2 - 0.6;

        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.linearRampToValueAtTime(0.07, at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);

        osc.connect(gain).connect(panner).connect(this.master);
        osc.start(at);
        osc.stop(at + 1.8);
        osc.onended = () => {
            osc.disconnect();
            gain.disconnect();
            panner.disconnect();
        };
    }

    async start(): Promise<void> {
        if (this.disposed) return;

        const audio = this.ensureAudio();
        if (audio && !this.audioFailed) {
            try {
                await audio.play();
                this.playing = true;
                this.fadeAudio(TRACK_VOLUME);
                return;
            } catch {
                // Fall back to the procedural Web Audio pad if the MP3 is
                // unavailable or blocked.
            }
        }

        if (!this.build() || !this.ctx || !this.master) return;

        try {
            if (this.ctx.state === 'suspended') await this.ctx.resume();
        } catch {
            return;
        }

        const now = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
        this.master.gain.linearRampToValueAtTime(MASTER_VOLUME, now + 2.4);

        if (!this.playing) {
            this.playing = true;
            this.step = 0;
            this.playChord();
            this.timer = window.setInterval(() => this.playChord(), CHORD_MS);
        }
    }

    stop(): void {
        if (this.timer !== null) {
            window.clearInterval(this.timer);
            this.timer = null;
        }
        this.playing = false;

        if (this.audio && !this.audio.paused) {
            const audio = this.audio;
            this.fadeAudio(0, () => {
                if (!this.playing) audio.pause();
            });
        }

        if (!this.ctx || !this.master) return;

        const now = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setValueAtTime(this.master.gain.value, now);
        this.master.gain.linearRampToValueAtTime(0.0001, now + 1.2);
        // Suspend after the fade so no oscillators linger if the tab is hidden.
        window.setTimeout(() => {
            if (!this.playing && this.ctx?.state === 'running') {
                void this.ctx.suspend().catch(() => undefined);
            }
        }, 1500);
    }

    dispose(): void {
        this.stop();
        this.disposed = true;
        this.clearFade();
        if (this.audio) {
            this.audio.pause();
            this.audio.src = '';
            this.audio = null;
        }
        const ctx = this.ctx;
        this.ctx = null;
        this.master = null;
        this.filter = null;
        if (ctx) window.setTimeout(() => void ctx.close().catch(() => undefined), 1600);
    }
}
