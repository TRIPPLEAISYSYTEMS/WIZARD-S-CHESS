import { DialogueMood, getPieceVoiceProfile } from './pieceDialogue';

class WizardSoundFX {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private voicesEnabled = true;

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

  stopSpeech(): void {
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
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playSelect(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.055);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playStoneSlide(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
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

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
  }

  playFearTremor(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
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

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.28);
    lfo.stop(now + 0.28);
  }

  playFearScream(pieceType = 'pawn'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const prof = getPieceVoiceProfile(pieceType);
    const baseHz = 360 * prof.pitch;

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    const formant = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(baseHz * 1.15, now);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 1.55, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.62, now + 0.44);

    osc2.frequency.setValueAtTime(baseHz * 2.02, now);
    osc2.frequency.exponentialRampToValueAtTime(baseHz * 1.1, now + 0.44);

    vib.type = 'sine';
    vib.frequency.setValueAtTime(19, now);
    vibGain.gain.setValueAtTime(22, now);
    vib.connect(vibGain).connect(osc.frequency);

    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1050 * prof.pitch, now);
    formant.Q.setValueAtTime(2.6, now);

    gain.gain.setValueAtTime(0.002, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);

    osc.connect(formant);
    osc2.connect(formant);
    formant.connect(gain).connect(ctx.destination);

    osc.start(now);
    osc2.start(now);
    vib.start(now);
    osc.stop(now + 0.48);
    osc2.stop(now + 0.48);
    vib.stop(now + 0.48);
  }

  playCheerFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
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
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    });
  }

  playSwordStrike(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Metallic blade ring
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
    gain.connect(ctx.destination);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.25);
    osc2.stop(now + 0.25);
  }

  playBodyCollapse(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Heavy stone thud on the altar
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playStoneCrumble(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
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

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
  }

  playCheckmate(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [220, 277.18, 329.63, 440];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.07, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
      osc.connect(gain).connect(ctx.destination);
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
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      if (interrupt) {
        synth.cancel();
      }
      const prof = getPieceVoiceProfile(pieceType);
      const utter = new SpeechSynthesisUtterance(text);
      const colorShift = color === 'w' ? 0.05 : -0.06;
      const moodPitch =
        mood === 'beg' ? 0.22 : mood === 'fear' ? 0.14 : mood === 'cheer' ? 0.09 : -0.05;
      const moodRate =
        mood === 'beg' ? 1.12 : mood === 'fear' ? 1.05 : mood === 'cheer' ? 1.06 : 0.98;

      utter.pitch = Math.max(0.5, Math.min(1.85, prof.pitch + colorShift + moodPitch));
      utter.rate = Math.max(0.75, Math.min(1.45, prof.rate * moodRate));
      utter.volume = mood === 'fear' ? 0.68 : 0.92;
      synth.speak(utter);
    } catch {
      // Ignore synthesis restrictions in headless or restricted webviews
    }
  }
}

export const soundFX = new WizardSoundFX();
