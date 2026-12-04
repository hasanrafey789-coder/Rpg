import type { ElementType, ReactionType } from './types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const pitchVar = 0.94 + Math.random() * 0.12;

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart * pitchVar), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd * pitchVar), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.02, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoiseBurst(duration: number, filterFreq: number, volume: number, q = 1.2): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = q;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public playAttack(element: ElementType, comboStep: number): void {
    if (element === 'anemo') {
      this.playNoiseBurst(0.11, 1400 + comboStep * 250, 0.09, 1.8);
      this.playTone(440 + comboStep * 70, 260, 0.11, 'triangle', 0.07);
    } else if (element === 'pyro') {
      this.playNoiseBurst(0.13, 800 + comboStep * 120, 0.1, 1.0);
      this.playTone(300 + comboStep * 45, 140, 0.14, 'sawtooth', 0.06);
    } else {
      this.playTone(980 + comboStep * 140, 620, 0.13, 'sine', 0.08);
      this.playTone(1480, 1120, 0.1, 'triangle', 0.04, 0.02);
    }
  }

  public playHit(heavy: boolean): void {
    this.playNoiseBurst(heavy ? 0.14 : 0.07, heavy ? 520 : 950, heavy ? 0.14 : 0.08, 1.1);
    this.playTone(heavy ? 180 : 250, 65, heavy ? 0.16 : 0.09, 'triangle', heavy ? 0.12 : 0.07);
  }

  public playSkill(element: ElementType): void {
    if (element === 'anemo') {
      this.playNoiseBurst(0.32, 1100, 0.13, 2.5);
      this.playTone(520, 880, 0.26, 'sine', 0.09);
      this.playTone(780, 1180, 0.24, 'triangle', 0.06, 0.05);
    } else if (element === 'pyro') {
      this.playNoiseBurst(0.28, 600, 0.15, 0.9);
      this.playTone(240, 95, 0.28, 'sawtooth', 0.1);
      this.playTone(420, 180, 0.2, 'triangle', 0.07, 0.03);
    } else {
      this.playTone(1046, 1568, 0.22, 'sine', 0.09);
      this.playTone(784, 1175, 0.26, 'triangle', 0.07, 0.04);
      this.playNoiseBurst(0.16, 2800, 0.07, 3.0);
    }
  }

  public playBurst(element: ElementType): void {
    this.playTone(261.6, 523.2, 0.35, 'triangle', 0.12);
    this.playTone(392.0, 784.0, 0.4, 'sine', 0.1, 0.05);
    if (element === 'pyro') {
      this.playNoiseBurst(0.45, 420, 0.18, 0.8);
    } else if (element === 'anemo') {
      this.playNoiseBurst(0.5, 1300, 0.16, 2.0);
    } else {
      this.playTone(1318.5, 1760, 0.45, 'sine', 0.09, 0.08);
    }
  }

  public playReaction(reaction: ReactionType): void {
    if (reaction === 'melt') {
      this.playNoiseBurst(0.25, 1800, 0.16, 1.4);
      this.playTone(620, 220, 0.24, 'sawtooth', 0.1);
      this.playTone(880, 1320, 0.18, 'sine', 0.08, 0.04);
    } else if (reaction === 'swirl') {
      this.playNoiseBurst(0.28, 1600, 0.14, 2.8);
      this.playTone(587, 987, 0.22, 'sine', 0.09);
    }
  }

  public playSwitch(): void {
    this.playTone(440, 660, 0.09, 'sine', 0.06);
  }

  public playJump(): void {
    this.playTone(260, 460, 0.11, 'sine', 0.07);
  }

  public playGliderOpen(): void {
    this.playNoiseBurst(0.22, 950, 0.1, 1.5);
    this.playTone(380, 560, 0.16, 'triangle', 0.06);
  }

  public playCollect(): void {
    this.playTone(659.25, 659.25, 0.12, 'sine', 0.09, 0);
    this.playTone(880, 880, 0.14, 'sine', 0.09, 0.07);
    this.playTone(1318.5, 1318.5, 0.25, 'sine', 0.1, 0.14);
  }

  public playPurify(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.02, 0.35, 'triangle', 0.09, idx * 0.08);
    });
  }

  public playHurt(): void {
    this.playTone(190, 90, 0.18, 'sawtooth', 0.11);
    this.playNoiseBurst(0.12, 420, 0.1, 1.0);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n, 0.45, 'triangle', 0.1, idx * 0.1);
    });
  }

  public playDefeat(): void {
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 0.96, 0.4, 'sine', 0.1, idx * 0.14);
    });
  }
}

export const soundEngine = new SoundEngine();
