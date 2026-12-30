import {
  buildPieceSpeechConfig,
  ChessPieceType,
  DialogueMood,
  getPieceVoiceProfile,
  pickPiecePhrase,
} from './pieceDialogue';
import {
  BUNDLED_VOICE_COUNT,
  findBundledVoiceClipByText,
  listAllBundledVoiceUrls,
  pickBundledVoiceClip,
  pickExactBundledVoiceClip,
} from './voiceBankManifest';

export type VoiceEngineMode = 'auto' | 'neural' | 'device';

interface FormantSpec {
  f0: number;
  f1: number;
  f2: number;
  f3: number;
  reverbWet: number;
  gravelHz: number;
}

const PIECE_FORMANTS: Record<ChessPieceType, FormantSpec> = {
  king: { f0: 112, f1: 420, f2: 920, f3: 2250, reverbWet: 0.25, gravelHz: 0 },
  queen: { f0: 215, f1: 580, f2: 1480, f3: 2680, reverbWet: 0.14, gravelHz: 0 },
  rook: { f0: 96, f1: 360, f2: 780, f3: 2050, reverbWet: 0.16, gravelHz: 32 },
  bishop: { f0: 148, f1: 490, f2: 1220, f3: 2450, reverbWet: 0.34, gravelHz: 0 },
  knight: { f0: 174, f1: 520, f2: 1350, f3: 2560, reverbWet: 0.12, gravelHz: 0 },
  pawn: { f0: 205, f1: 610, f2: 1580, f3: 2740, reverbWet: 0.06, gravelHz: 18 },
};

const MAX_AUDIO_CACHE = 120;
const PIECE_COOLDOWN_MS = 1650;
const GLOBAL_DUCK_COOLDOWN_MS = 480;

class WizardSoundFX {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private reverbBuffer: AudioBuffer | null = null;
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private activeSpeechSeq = 0;
  private isNeuralFetching = false;
  private isUtteranceSpeaking = false;
  private speechExpectedEndMs = 0;
  private speechSafetyTimer: number | null = null;

  private enabled = true;
  private voicesEnabled = true;
  private voiceEngine: VoiceEngineMode = 'auto';
  private voiceDucking = true;
  private neuralAvailable: boolean | null = null;
  private lastVoiceError: string | null = null;

  private audioCache = new Map<string, AudioBuffer>();
  private bundledBufferCache = new Map<string, AudioBuffer>();
  private bundledPreloadPromise: Promise<void> | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private inFlightTTS = new Map<string, Promise<AudioBuffer | null>>();
  private lastSpokenByPiece = new Map<string, number>();
  private lastGlobalSpeakMs = 0;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private voicesListenerAttached = false;

  setEnabled(val: boolean): void {
    this.enabled = Boolean(val);
    if (!this.enabled) {
      this.stopSpeech();
    }
  }

  setVoicesEnabled(val: boolean): void {
    this.voicesEnabled = Boolean(val);
    if (!this.voicesEnabled) {
      this.stopSpeech();
    }
  }

  setVoiceEngine(mode: VoiceEngineMode): void {
    this.voiceEngine = mode === 'neural' || mode === 'device' ? mode : 'auto';
  }

  setVoiceDucking(val: boolean): void {
    this.voiceDucking = Boolean(val);
    if (!this.voiceDucking && this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(1.0, this.ctx.currentTime, 0.06);
    }
  }

  getVoiceEngineStatus(): {
    mode: VoiceEngineMode;
    neuralAvailable: boolean | null;
    cachedCount: number;
    bundledCount: number;
    lastError: string | null;
  } {
    return {
      mode: this.voiceEngine,
      neuralAvailable: this.neuralAvailable,
      cachedCount: this.audioCache.size + this.bundledBufferCache.size,
      bundledCount: BUNDLED_VOICE_COUNT,
      lastError: this.lastVoiceError,
    };
  }

  /**
   * Unlocks Web Audio on first user gesture and lazily pre-loads all bundled MP3 voice recordings
   * into memory so Android WebViews play instant audible character voices offline.
   */
  unlockAudio(): void {
    this.ensureContext();
    void this.preloadBundledVoices();
  }

  preloadBundledVoices(): Promise<void> {
    if (typeof window === 'undefined' || typeof fetch !== 'function') {
      return Promise.resolve();
    }
    if (this.bundledPreloadPromise) return this.bundledPreloadPromise;
    const urls = listAllBundledVoiceUrls();
    this.bundledPreloadPromise = (async () => {
      await Promise.all(
        urls.map(async (url) => {
          if (this.bundledBufferCache.has(url)) return;
          try {
            const res = await fetch(url);
            if (!res.ok) return;
            const raw = await res.arrayBuffer();
            const ctx = this.ensureContext();
            if (!ctx) return;
            const decoded = await ctx.decodeAudioData(raw.slice(0));
            this.bundledBufferCache.set(url, decoded);
          } catch {
            // HTMLAudioElement fallback handles decode/gesture restrictions later
          }
        })
      );
    })();
    return this.bundledPreloadPromise;
  }

  /**
   * Picks a dialogue line that prefers an exact pre-recorded MP3 clip when available
   * on offline/Android sessions, while still drawing freely from all 1,008 unique phrases.
   */
  pickDialogueLine(
    pieceType: string,
    mood: DialogueMood,
    category: 'fearTargeted' | 'begAndScream' | 'tauntEnemy' | 'cheerAlly'
  ): string {
    const isMobile =
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
    const exactClip = pickExactBundledVoiceClip(pieceType, mood);
    if (exactClip && (isMobile || this.neuralAvailable === false) && Math.random() < 0.65) {
      return exactClip.text;
    }
    return pickPiecePhrase(pieceType, category);
  }

  private playBundledUrlWithFallback(
    url: string,
    pieceType: ChessPieceType,
    color: 'w' | 'b',
    mood: DialogueMood,
    seq: number
  ): boolean {
    const cached = this.bundledBufferCache.get(url);
    if (cached && this.ctx && this.ctx.state !== 'suspended') {
      this.playBufferThroughVocalChain(cached, pieceType, color, mood, seq);
      return true;
    }
    // Kick off WebAudio decode in background for next playback
    if (!cached && typeof fetch === 'function') {
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => {
          if (!ab) return null;
          const ctx = this.ensureContext();
          if (!ctx) return null;
          return ctx.decodeAudioData(ab.slice(0));
        })
        .then((buf) => {
          if (buf) this.bundledBufferCache.set(url, buf);
        })
        .catch(() => {});
    }
    // Reliable HTMLAudioElement fallback works immediately on Android WebViews without decode lag
    if (typeof Audio === 'undefined') return false;
    try {
      if (this.activeHtmlAudio) {
        this.activeHtmlAudio.pause();
        this.activeHtmlAudio = null;
      }
      const el = new Audio(url);
      el.preload = 'auto';
      // Distinct per-piece + White/Black playback cadence so every character feels unique
      const piecePitch: Record<ChessPieceType, number> = {
        king: 0.88,
        queen: 1.03,
        rook: 0.82,
        bishop: 0.94,
        knight: 1.05,
        pawn: 1.12,
      };
      const baseRate = piecePitch[pieceType] ?? 1.0;
      const sideShift = color === 'b' ? 0.94 : 1.02;
      el.playbackRate = Math.max(0.72, Math.min(1.32, baseRate * sideShift));
      el.volume = mood === 'fear' ? 0.85 : 1.0;

      const estMs = 1900;
      this.isNeuralFetching = false;
      this.isUtteranceSpeaking = true;
      this.speechExpectedEndMs = Date.now() + estMs;
      this.scheduleSpeechSafetyTimeout(seq, estMs + 900);
      this.duckSfxFor(1.9);
      this.activeHtmlAudio = el;

      el.onloadedmetadata = () => {
        if (seq !== this.activeSpeechSeq || !Number.isFinite(el.duration) || el.duration <= 0) return;
        const realMs = Math.ceil((el.duration / el.playbackRate) * 1000) + 140;
        this.speechExpectedEndMs = Date.now() + realMs;
        this.scheduleSpeechSafetyTimeout(seq, realMs + 320);
        this.duckSfxFor(realMs / 1000);
      };
      el.onended = () => {
        if (this.activeHtmlAudio === el) this.activeHtmlAudio = null;
        if (seq === this.activeSpeechSeq) this.clearSpeechTracking(true);
        this.releaseSfxDuck();
      };
      el.onerror = () => {
        if (this.activeHtmlAudio === el) this.activeHtmlAudio = null;
        if (seq === this.activeSpeechSeq) this.clearSpeechTracking(true);
        this.releaseSfxDuck();
      };
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (this.activeHtmlAudio === el) this.activeHtmlAudio = null;
          this.playFormantVocalCue(pieceType, mood, color);
        });
      }
      return true;
    } catch {
      return false;
    }
  }

  private clearSpeechTracking(releaseCooldown = false): void {
    if (this.speechSafetyTimer !== null) {
      if (typeof window !== 'undefined') window.clearTimeout(this.speechSafetyTimer);
      this.speechSafetyTimer = null;
    }
    this.isNeuralFetching = false;
    this.isUtteranceSpeaking = false;
    this.speechExpectedEndMs = 0;
    if (releaseCooldown) {
      this.lastGlobalSpeakMs = 0;
    }
  }

  private scheduleSpeechSafetyTimeout(seq: number, durationMs: number): void {
    if (this.speechSafetyTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.speechSafetyTimer);
    }
    if (typeof window === 'undefined') return;
    this.speechSafetyTimer = window.setTimeout(() => {
      if (seq === this.activeSpeechSeq) {
        this.clearSpeechTracking(true);
        this.releaseSfxDuck();
      }
    }, Math.max(250, durationMs));
  }

  private estimateSpeechDurationMs(text: string, rate = 1): number {
    const words = Math.max(1, text.trim().split(/\s+/).length);
    const charMs = text.length * 76;
    const wordMs = words * 330 + 360;
    return Math.min(4800, Math.max(1100, Math.round(Math.max(charMs, wordMs) / Math.max(0.7, rate))));
  }

  isSpeechActive(): boolean {
    if (!this.enabled || !this.voicesEnabled) return false;
    const now = Date.now();
    if (this.speechExpectedEndMs > 0 && now >= this.speechExpectedEndMs + 450) {
      this.clearSpeechTracking(true);
      return false;
    }
    if (this.isNeuralFetching) return true;
    if (this.activeVoiceSource) return true;
    if (this.isUtteranceSpeaking && now < this.speechExpectedEndMs + 250) return true;
    return now < this.speechExpectedEndMs;
  }

  getRemainingSpeechMs(): number {
    if (!this.isSpeechActive()) return 0;
    return Math.max(0, this.speechExpectedEndMs - Date.now());
  }

  stopSpeech(): void {
    this.activeSpeechSeq += 1;
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {
        // Ignore already-stopped AudioBufferSourceNode
      }
      this.activeVoiceSource = null;
    }
    if (this.activeHtmlAudio) {
      try {
        this.activeHtmlAudio.pause();
        this.activeHtmlAudio.currentTime = 0;
      } catch {
        // Ignore media pause error
      }
      this.activeHtmlAudio = null;
    }
    this.clearSpeechTracking(true);
    this.releaseSfxDuck();
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore speech synthesis errors in sandboxed webviews
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 1.0;
        this.sfxGain.connect(this.ctx.destination);

        this.voiceGain = this.ctx.createGain();
        this.voiceGain.gain.value = 1.0;
        this.voiceGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getSfxDestination(): AudioNode | null {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    return this.sfxGain || ctx.destination;
  }

  private getCathedralImpulse(ctx: AudioContext): AudioBuffer {
    if (this.reverbBuffer && this.reverbBuffer.sampleRate === ctx.sampleRate) {
      return this.reverbBuffer;
    }
    const dur = 0.85;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        const decay = Math.exp(-t * 5.2);
        const earlyTap =
          i === Math.floor(0.018 * ctx.sampleRate)
            ? 0.55
            : i === Math.floor(0.041 * ctx.sampleRate)
              ? 0.35
              : 0;
        data[i] = ((Math.random() * 2 - 1) * 0.45 * decay) + earlyTap * (ch === 0 ? 1 : -0.85);
      }
    }
    this.reverbBuffer = buf;
    return buf;
  }

  private duckSfxFor(durationSec: number): void {
    if (!this.voiceDucking || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.sfxGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.setTargetAtTime(0.38, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(1.0, now + Math.max(0.25, durationSec), 0.16);
  }

  private releaseSfxDuck(): void {
    if (!this.ctx || !this.sfxGain) return;
    this.sfxGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.sfxGain.gain.setTargetAtTime(1.0, this.ctx.currentTime, 0.08);
  }

  private cacheSet(key: string, buffer: AudioBuffer): void {
    if (this.audioCache.has(key)) this.audioCache.delete(key);
    while (this.audioCache.size >= MAX_AUDIO_CACHE) {
      const oldest = this.audioCache.keys().next().value;
      if (!oldest) break;
      this.audioCache.delete(oldest);
    }
    this.audioCache.set(key, buffer);
  }

  async probeNeuralTTS(): Promise<boolean> {
    if (typeof window === 'undefined' || typeof fetch !== 'function') {
      this.neuralAvailable = false;
      return false;
    }
    // Capacitor file/https local origin without API backend returns non-JSON or network error
    const proto = window.location.protocol;
    if (proto === 'capacitor:' || proto === 'file:') {
      this.neuralAvailable = false;
      return false;
    }
    try {
      const res = await fetch('/api/tts/status', { method: 'GET' });
      if (!res.ok) {
        this.neuralAvailable = false;
        return false;
      }
      const data = (await res.json()) as { available?: boolean };
      this.neuralAvailable = Boolean(data?.available);
      return this.neuralAvailable;
    } catch {
      this.neuralAvailable = false;
      return false;
    }
  }

  async prefetchPiecePhrases(): Promise<void> {
    if (this.voiceEngine === 'device' || this.neuralAvailable === false) return;
    const pieces: ChessPieceType[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
    for (const p of pieces) {
      const line = pickPiecePhrase(p, 'tauntEnemy');
      if (line) {
        void this.fetchNeuralBuffer(line, p, 'taunt', 'w');
      }
    }
  }

  private base64ToArrayBuffer(b64: string): ArrayBuffer {
    const binStr = atob(b64);
    const len = binStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return bytes.buffer;
  }

  private async fetchNeuralBuffer(
    text: string,
    pieceType: ChessPieceType,
    mood: DialogueMood,
    color: 'w' | 'b'
  ): Promise<AudioBuffer | null> {
    const key = `${pieceType}:${color}:${mood}:${text}`;
    const cached = this.audioCache.get(key);
    if (cached) {
      this.audioCache.delete(key);
      this.audioCache.set(key, cached);
      return cached;
    }

    const existing = this.inFlightTTS.get(key);
    if (existing) return existing;

    const task = (async () => {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3200);
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, pieceType, mood, color }),
          signal: controller.signal,
        });
        window.clearTimeout(timer);

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
          if (errBody?.code === 'MISSING_API_KEY' || res.status === 503 || res.status === 404) {
            this.neuralAvailable = false;
          }
          this.lastVoiceError = errBody?.error || `Voice server returned ${res.status}`;
          return null;
        }

        const data = (await res.json()) as { audioBase64?: string };
        if (!data?.audioBase64) return null;

        const ctx = this.ensureContext();
        if (!ctx) return null;
        const arrBuf = this.base64ToArrayBuffer(data.audioBase64);
        const decoded = await ctx.decodeAudioData(arrBuf);
        this.cacheSet(key, decoded);
        this.neuralAvailable = true;
        this.lastVoiceError = null;
        return decoded;
      } catch (err) {
        this.lastVoiceError = err instanceof Error ? err.message : 'Neural voice request failed';
        return null;
      } finally {
        this.inFlightTTS.delete(key);
      }
    })();

    this.inFlightTTS.set(key, task);
    return task;
  }

  private playBufferThroughVocalChain(
    buffer: AudioBuffer,
    pieceType: ChessPieceType,
    color: 'w' | 'b',
    mood: DialogueMood,
    seq: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceGain) {
      this.clearSpeechTracking(true);
      return;
    }
    const spec = PIECE_FORMANTS[pieceType] || PIECE_FORMANTS.pawn;
    const profile = getPieceVoiceProfile(pieceType);

    if (this.voiceDucking && this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {
        // Ignore already stopped
      }
      this.activeVoiceSource = null;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    // Slight White vs Black pitch/cadence separation so identical piece classes remain distinguishable
    src.playbackRate.value = color === 'b' ? 0.96 : 1.02;

    // Timbre separation filter chain: Low-shelf (Black weight vs White clarity) + Formant EQ + Cathedral Reverb
    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 185;
    lowShelf.gain.value = color === 'b' ? 3.5 : -1.0;

    const formantPeak = ctx.createBiquadFilter();
    formantPeak.type = 'peaking';
    formantPeak.frequency.value = profile.timberHz;
    formantPeak.Q.value = 1.6;
    formantPeak.gain.value = pieceType === 'rook' || pieceType === 'king' ? 3.2 : 2.2;

    const highShelf = ctx.createBiquadFilter();
    highShelf.type = 'highshelf';
    highShelf.frequency.value = 3100;
    highShelf.gain.value = color === 'b' ? -2.8 : 1.8;

    const dryGain = ctx.createGain();
    dryGain.gain.value = mood === 'fear' ? 0.78 : 0.96;

    const wetGain = ctx.createGain();
    wetGain.gain.value = spec.reverbWet;

    const convolver = ctx.createConvolver();
    convolver.buffer = this.getCathedralImpulse(ctx);

    src.connect(lowShelf).connect(formantPeak).connect(highShelf);
    highShelf.connect(dryGain).connect(this.voiceGain);
    highShelf.connect(convolver).connect(wetGain).connect(this.voiceGain);

    const playDurSec = buffer.duration / src.playbackRate.value;
    const playDurMs = Math.ceil(playDurSec * 1000) + 120;
    this.isNeuralFetching = false;
    this.isUtteranceSpeaking = false;
    this.speechExpectedEndMs = Date.now() + playDurMs;
    this.scheduleSpeechSafetyTimeout(seq, playDurMs + 260);

    this.duckSfxFor(playDurSec);
    this.activeVoiceSource = src;
    src.onended = () => {
      if (this.activeVoiceSource === src) {
        this.activeVoiceSource = null;
      }
      if (seq === this.activeSpeechSeq) {
        this.clearSpeechTracking(true);
      }
      this.releaseSfxDuck();
    };
    src.start(ctx.currentTime);
  }

  private ensureSpeechVoicesLoaded(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const synth = window.speechSynthesis;
    if (!this.voicesListenerAttached) {
      this.voicesListenerAttached = true;
      try {
        synth.addEventListener('voiceschanged', () => {
          this.cachedVoices = synth.getVoices();
        });
      } catch {
        // Ignore older browsers without addEventListener on speechSynthesis
      }
    }
    const list = synth.getVoices();
    if (list.length > 0) this.cachedVoices = list;
    return this.cachedVoices;
  }

  private pickDistinctSpeechVoice(
    pieceType: ChessPieceType,
    color: 'w' | 'b'
  ): SpeechSynthesisVoice | null {
    const voices = this.ensureSpeechVoicesLoaded();
    if (!voices || voices.length === 0) return null;

    const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    const pool = enVoices.length > 0 ? enVoices : voices;
    const hints = getPieceVoiceProfile(pieceType).voiceMatchHints;

    for (const hint of hints) {
      const match = pool.find((v) => v.name.toLowerCase().includes(hint.toLowerCase()));
      if (match) {
        // If matching same voice for Black & White, shift index by 1 when another voice exists
        if (color === 'b' && pool.length > 1) {
          const idx = pool.indexOf(match);
          return pool[(idx + 1) % pool.length];
        }
        return match;
      }
    }

    const order: Record<ChessPieceType, number> = {
      king: 0,
      queen: 1,
      rook: 2,
      bishop: 3,
      knight: 4,
      pawn: 5,
    };
    const baseIdx = order[pieceType] ?? 0;
    const sideOffset = color === 'b' ? 3 : 0;
    return pool[(baseIdx + sideOffset) % pool.length] || null;
  }

  /**
   * Low-latency bundled-style procedural formant vocal bank for offline / Android APK consistency.
   * Reinforces each piece's unique timbre (King baritone reverb, Queen alto swell, Rook stone gravel,
   * Bishop liturgical chime-echo, Knight theatrical cadence, Pawn scrappy grit).
   */
  private playFormantVocalCue(
    pieceType: ChessPieceType,
    mood: DialogueMood,
    color: 'w' | 'b'
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceGain) return;
    const spec = PIECE_FORMANTS[pieceType] || PIECE_FORMANTS.pawn;
    const now = ctx.currentTime;
    const dur = mood === 'beg' ? 0.34 : 0.22;

    const colorPitchMul = color === 'b' ? 0.87 : 1.05;
    const moodMul = mood === 'beg' ? 1.24 : mood === 'fear' ? 1.12 : mood === 'cheer' ? 1.08 : 0.96;
    const baseF0 = spec.f0 * colorPitchMul * moodMul;

    const src = ctx.createOscillator();
    src.type = pieceType === 'rook' || pieceType === 'pawn' ? 'sawtooth' : 'triangle';
    src.frequency.setValueAtTime(baseF0, now);
    if (mood === 'cheer') {
      src.frequency.exponentialRampToValueAtTime(baseF0 * 1.18, now + dur * 0.65);
    } else if (mood === 'taunt') {
      src.frequency.exponentialRampToValueAtTime(baseF0 * 0.86, now + dur);
    } else {
      src.frequency.exponentialRampToValueAtTime(baseF0 * 1.06, now + dur);
    }

    if (spec.gravelHz > 0) {
      const gravel = ctx.createOscillator();
      const gravelGain = ctx.createGain();
      gravel.type = 'sine';
      gravel.frequency.value = spec.gravelHz;
      gravelGain.gain.value = 14;
      gravel.connect(gravelGain).connect(src.frequency);
      gravel.start(now);
      gravel.stop(now + dur + 0.02);
    }

    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.value = spec.f1 * (color === 'b' ? 0.9 : 1.05);
    f1.Q.value = 4.2;

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.value = spec.f2 * (color === 'b' ? 0.92 : 1.04);
    f2.Q.value = 5.0;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.055, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(f1).connect(env);
    src.connect(f2).connect(env);
    env.connect(this.voiceGain);

    if (spec.reverbWet > 0.15) {
      const wet = ctx.createGain();
      wet.gain.value = spec.reverbWet * 0.55;
      const conv = ctx.createConvolver();
      conv.buffer = this.getCathedralImpulse(ctx);
      env.connect(conv).connect(wet).connect(this.voiceGain);
    }

    src.start(now);
    src.stop(now + dur + 0.03);
  }

  private speakDeviceFallback(
    text: string,
    pieceType: ChessPieceType,
    mood: DialogueMood,
    color: 'w' | 'b',
    interrupt: boolean,
    seq: number
  ): void {
    this.isNeuralFetching = false;

    // 1. Always play an exact bundled MP3 studio recording if the text matches one!
    const exactBundled = findBundledVoiceClipByText(pieceType, mood, text);
    if (exactBundled && this.playBundledUrlWithFallback(exactBundled.url, pieceType, color, mood, seq)) {
      return;
    }

    // 2. If device speechSynthesis has real voices installed, speak the exact expanded phrase
    //    using each piece's unique voice persona (pitch/rate/voice hint) + subtle formant cue.
    const availableVoices = this.ensureSpeechVoicesLoaded();
    const hasDeviceSynth =
      typeof window !== 'undefined' && 'speechSynthesis' in window && availableVoices.length > 0;

    if (!hasDeviceSynth) {
      // Android WebView / offline fallback with NO system TTS voices: play real bundled MP3 clip!
      const nearest = pickBundledVoiceClip(pieceType, mood);
      if (nearest && this.playBundledUrlWithFallback(nearest.url, pieceType, color, mood, seq)) {
        return;
      }
      this.playFormantVocalCue(pieceType, mood, color);
      const cueMs = mood === 'beg' ? 520 : 360;
      this.speechExpectedEndMs = Date.now() + cueMs;
      this.scheduleSpeechSafetyTimeout(seq, cueMs);
      return;
    }

    // Play a short subtle piece vocal timbre cue under the spoken phrase
    this.playFormantVocalCue(pieceType, mood, color);
    try {
      const synth = window.speechSynthesis;
      if (interrupt || this.voiceDucking) {
        synth.cancel();
      }
      const prof = getPieceVoiceProfile(pieceType);
      const utter = new SpeechSynthesisUtterance(text);
      const chosenVoice = this.pickDistinctSpeechVoice(pieceType, color);
      if (chosenVoice) {
        utter.voice = chosenVoice;
      }

      // Strong White vs Black vocal separation
      const colorPitchShift = color === 'w' ? 0.08 : -0.11;
      const moodPitch =
        mood === 'beg' ? 0.24 : mood === 'fear' ? 0.14 : mood === 'cheer' ? 0.10 : -0.06;
      const moodRate =
        mood === 'beg' ? 1.14 : mood === 'fear' ? 1.06 : mood === 'cheer' ? 1.06 : 0.96;

      utter.pitch = Math.max(0.45, Math.min(1.85, prof.pitch + colorPitchShift + moodPitch));
      utter.rate = Math.max(0.72, Math.min(1.45, prof.rate * moodRate));
      utter.volume = mood === 'fear' ? 0.78 : 0.96;

      const estMs = this.estimateSpeechDurationMs(text, utter.rate);
      this.isUtteranceSpeaking = true;
      this.speechExpectedEndMs = Date.now() + estMs;
      this.scheduleSpeechSafetyTimeout(seq, estMs + 350);

      let synthStarted = false;
      utter.onstart = () => {
        synthStarted = true;
      };
      this.duckSfxFor(Math.min(3.2, Math.max(0.8, estMs / 1000)));
      utter.onend = () => {
        if (seq === this.activeSpeechSeq) {
          this.clearSpeechTracking(true);
        }
        this.releaseSfxDuck();
      };
      utter.onerror = () => {
        if (seq !== this.activeSpeechSeq) return;
        const nearest = pickBundledVoiceClip(pieceType, mood);
        if (nearest && this.playBundledUrlWithFallback(nearest.url, pieceType, color, mood, seq)) {
          return;
        }
        this.clearSpeechTracking(true);
        this.releaseSfxDuck();
      };
      synth.speak(utter);

      // Guard against Android WebViews that swallow speechSynthesis silently without firing error
      window.setTimeout(() => {
        if (seq === this.activeSpeechSeq && !synthStarted && !synth.speaking) {
          const nearest = pickBundledVoiceClip(pieceType, mood);
          if (nearest) {
            this.playBundledUrlWithFallback(nearest.url, pieceType, color, mood, seq);
          }
        }
      }, 360);
    } catch {
      if (seq === this.activeSpeechSeq) {
        const nearest = pickBundledVoiceClip(pieceType, mood);
        if (!nearest || !this.playBundledUrlWithFallback(nearest.url, pieceType, color, mood, seq)) {
          this.clearSpeechTracking(true);
          this.releaseSfxDuck();
        }
      }
    }
  }

  playSelect(): void {
    const dest = this.getSfxDestination();
    const ctx = this.ctx;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.055);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(dest);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playStoneSlide(): void {
    const dest = this.getSfxDestination();
    const ctx = this.ctx;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;
    const dur = 0.24;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(280, now);
    filter.Q.setValueAtTime(1.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter).connect(gain).connect(dest);
    noise.start(now);
  }

  playFearTremor(): void {
    const dest = this.getSfxDestination();
    const ctx = this.ctx;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.linearRampToValueAtTime(165, now + 0.24);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(24, now);
    lfoGain.gain.setValueAtTime(18, now);
    lfo.connect(lfoGain).connect(osc.frequency);

    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain).connect(dest);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.28);
    lfo.stop(now + 0.28);
  }

  playFearScream(pieceType = 'pawn', color: 'w' | 'b' = 'w'): void {
    const ctx = this.ensureContext();
    const dest = this.getSfxDestination();
    if (!ctx || !dest) return;
    const now = ctx.currentTime;
    const normalized = (pieceType?.toLowerCase() || 'pawn') as ChessPieceType;
    const spec = PIECE_FORMANTS[normalized] || PIECE_FORMANTS.pawn;
    const colorScale = color === 'b' ? 0.88 : 1.06;
    const baseHz = spec.f0 * 2.1 * colorScale;

    // 3-formant human vocal tract scream/gasp + aspirated breath noise
    const glottal = ctx.createOscillator();
    const subHarmonic = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();

    glottal.type = 'sawtooth';
    subHarmonic.type = 'triangle';
    glottal.frequency.setValueAtTime(baseHz * 1.05, now);
    glottal.frequency.exponentialRampToValueAtTime(baseHz * 1.48, now + 0.09);
    glottal.frequency.exponentialRampToValueAtTime(baseHz * 0.68, now + 0.48);

    subHarmonic.frequency.setValueAtTime(baseHz * 0.5, now);
    subHarmonic.frequency.exponentialRampToValueAtTime(baseHz * 0.38, now + 0.48);

    vib.type = 'sine';
    vib.frequency.setValueAtTime(16, now);
    vibGain.gain.setValueAtTime(20, now);
    vib.connect(vibGain).connect(glottal.frequency);

    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(spec.f1 * 1.25 * colorScale, now);
    f1.Q.setValueAtTime(4.5, now);

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(spec.f2 * 1.15 * colorScale, now);
    f2.Q.setValueAtTime(5.2, now);

    const f3 = ctx.createBiquadFilter();
    f3.type = 'bandpass';
    f3.frequency.setValueAtTime(spec.f3, now);
    f3.Q.setValueAtTime(6.0, now);

    // Breath aspiration burst
    const breathLen = Math.floor(ctx.sampleRate * 0.32);
    const breathBuf = ctx.createBuffer(1, breathLen, ctx.sampleRate);
    const breathData = breathBuf.getChannelData(0);
    for (let i = 0; i < breathLen; i++) {
      breathData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / breathLen, 1.4);
    }
    const breathSrc = ctx.createBufferSource();
    breathSrc.buffer = breathBuf;
    const breathGain = ctx.createGain();
    breathGain.gain.value = 0.04;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.002, now);
    master.gain.linearRampToValueAtTime(0.075, now + 0.045);
    master.gain.exponentialRampToValueAtTime(0.001, now + 0.50);

    glottal.connect(f1).connect(master);
    glottal.connect(f2).connect(master);
    glottal.connect(f3).connect(master);
    subHarmonic.connect(f1);
    breathSrc.connect(breathGain).connect(f2);
    master.connect(dest);

    glottal.start(now);
    subHarmonic.start(now);
    vib.start(now);
    breathSrc.start(now);
    glottal.stop(now + 0.52);
    subHarmonic.stop(now + 0.52);
    vib.stop(now + 0.52);
  }

  playCheerFanfare(): void {
    const dest = this.getSfxDestination();
    const ctx = this.ctx;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;
    const freqs = [392.0, 493.88, 587.33];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + idx * 0.055;
      osc.frequency.setValueAtTime(f, t0);
      gain.gain.setValueAtTime(0.045, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      osc.connect(gain).connect(dest);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    });
  }

  playSwordStrike(): void {
    const dest = this.getSfxDestination();
    const ctx = this.ctx;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(860, now);
    osc1.frequency.exponentialRampToValueAtTime(240, now + 0.16);
    osc2.frequency.setValueAtTime(1420, now);
    osc2.frequency.exponentialRampToValueAtTime(510, now + 0.22);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(dest);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.25);
    osc2.stop(now + 0.25);
  }

  playBodyCollapse(): void {
    const dest = this.getSfxDestination();
    const ctx = this.ctx;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain).connect(dest);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playStoneCrumble(): void {
    const dest = this.getSfxDestination();
    const ctx = this.ctx;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;
    const dur = 0.42;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 1.5);
      const crackle = Math.random() > 0.85 ? 1.8 : 0.65;
      data[i] = (Math.random() * 2 - 1) * env * crackle;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter).connect(gain).connect(dest);
    noise.start(now);
  }

  playCheckmate(): void {
    const dest = this.getSfxDestination();
    const ctx = this.ctx;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;
    const notes = [220, 277.18, 329.63, 440];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.07, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
      osc.connect(gain).connect(dest);
      osc.start(now + idx * 0.06);
      osc.stop(now + 1.25);
    });
  }

  speakPieceLine(
    text: string,
    pieceType: string,
    mood: DialogueMood,
    color: 'w' | 'b' = 'w',
    interrupt = false
  ): void {
    if (!this.enabled || !this.voicesEnabled || !text) return;
    const normalized = (pieceType?.toLowerCase() || 'pawn') as ChessPieceType;
    const nowMs = Date.now();
    const cooldownKey = `${normalized}:${color}`;
    const lastPieceMs = this.lastSpokenByPiece.get(cooldownKey) || 0;

    // Enforce per-piece cooldowns & ducking overlap protection so chain captures never stack noise
    if (!interrupt) {
      if (nowMs - lastPieceMs < PIECE_COOLDOWN_MS) return;
      if (this.voiceDucking && nowMs - this.lastGlobalSpeakMs < GLOBAL_DUCK_COOLDOWN_MS) return;
    }

    this.lastSpokenByPiece.set(cooldownKey, nowMs);
    this.lastGlobalSpeakMs = nowMs;

    if (interrupt) {
      this.stopSpeech();
    }

    const seq = ++this.activeSpeechSeq;

    // Prioritize bundled studio MP3 recording immediately if exact text matches (instant, zero latency!)
    const exactBundled = findBundledVoiceClipByText(normalized, mood, text);
    if (exactBundled && this.voiceEngine !== 'neural') {
      if (this.playBundledUrlWithFallback(exactBundled.url, normalized, color, mood, seq)) {
        return;
      }
    }

    const shouldTryNeural = this.voiceEngine !== 'device' && this.neuralAvailable !== false;

    if (!shouldTryNeural) {
      this.speakDeviceFallback(text, normalized, mood, color, interrupt, seq);
      return;
    }

    const key = `${normalized}:${color}:${mood}:${text}`;
    const cachedBuf = this.audioCache.get(key);
    if (cachedBuf) {
      this.playBufferThroughVocalChain(cachedBuf, normalized, color, mood, seq);
      return;
    }

    // Fetch neural WAV; if fast (<680ms) & still current, play it cleanly, otherwise use offline fallback
    this.isNeuralFetching = true;
    this.speechExpectedEndMs = nowMs + this.estimateSpeechDurationMs(text, 1);
    let settled = false;
    const fallbackTimer =
      this.voiceEngine === 'auto'
        ? window.setTimeout(() => {
            if (settled || seq !== this.activeSpeechSeq) return;
            settled = true;
            this.speakDeviceFallback(text, normalized, mood, color, interrupt, seq);
          }, 680)
        : null;

    void this.fetchNeuralBuffer(text, normalized, mood, color).then((buf) => {
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      if (settled || seq !== this.activeSpeechSeq) return;
      settled = true;
      this.isNeuralFetching = false;

      if (buf) {
        this.playBufferThroughVocalChain(buf, normalized, color, mood, seq);
      } else if (this.voiceEngine === 'auto') {
        this.speakDeviceFallback(text, normalized, mood, color, interrupt, seq);
      } else {
        this.clearSpeechTracking(true);
      }
    });
  }

  auditionPieceVoice(pieceType: ChessPieceType, color: 'w' | 'b' = 'w'): string {
    const line = pickPiecePhrase(pieceType, 'tauntEnemy') || `${pieceType} ready for battle!`;
    const prevEnabled = this.enabled;
    const prevVoices = this.voicesEnabled;
    this.enabled = true;
    this.voicesEnabled = true;
    this.speakPieceLine(line, pieceType, 'taunt', color, true);
    this.enabled = prevEnabled;
    this.voicesEnabled = prevVoices;
    return buildPieceSpeechConfig(line, pieceType, 'taunt', color).voice;
  }
}

export const soundFX = new WizardSoundFX();
