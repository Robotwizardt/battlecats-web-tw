import type { BattleAudioEvent } from '../battle/types';

/**
 * Lightweight Web Audio + HTMLAudio BGM manager.
 * Plays original OGG BGM tracks from /assets/audio/ and synthesizes clean retro SFX via Web Audio API.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private bgmAudio: HTMLAudioElement | null = null;
  private currentBgmId: number | null = null;
  private muted = false;
  private volume = 0.45;
  private lastHitSoundTime = 0;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.bgmAudio) {
      this.bgmAudio.muted = muted;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playBgm(bgmId: number): void {
    if (typeof window === 'undefined') return;
    if (this.currentBgmId === bgmId && this.bgmAudio) {
      if (!this.muted && this.bgmAudio.paused) {
        void this.bgmAudio.play().catch(() => {});
      }
      return;
    }
    this.stopBgm();
    this.currentBgmId = bgmId;
    const filename = `${String(bgmId).padStart(3, '0')}.ogg`;
    const audio = new Audio(`/assets/audio/${filename}`);
    audio.loop = true;
    audio.volume = this.volume * 0.65;
    audio.muted = this.muted;
    this.bgmAudio = audio;
    void audio.play().catch(() => {
      // Browser autoplay policy may wait until first user interaction
    });
  }

  unlockFromGesture(): void {
    this.ensureContext();
    if (this.bgmAudio && !this.muted && this.bgmAudio.paused) {
      void this.bgmAudio.play().catch(() => {});
    }
  }

  stopBgm(): void {
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio.currentTime = 0;
      this.bgmAudio = null;
    }
    this.currentBgmId = null;
  }

  playEvent(ev: BattleAudioEvent): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (ev === 'hit') {
      // Throttle rapid multi-hit sounds to avoid clipping
      if (now - this.lastHitSoundTime < 0.055) return;
      this.lastHitSoundTime = now;
    }

    switch (ev) {
      case 'spawn':
        this.tone(ctx, 520, 740, 0.07, 'triangle', 0.16);
        break;
      case 'wallet':
        this.tone(ctx, 660, 990, 0.11, 'sine', 0.18);
        break;
      case 'hit':
        this.tone(ctx, 180, 90, 0.06, 'square', 0.1);
        break;
      case 'crit':
        this.tone(ctx, 980, 1480, 0.14, 'sawtooth', 0.18);
        break;
      case 'wave':
        this.tone(ctx, 320, 140, 0.16, 'sawtooth', 0.14);
        break;
      case 'baseHit':
        this.tone(ctx, 130, 55, 0.11, 'sawtooth', 0.16);
        break;
      case 'cannon':
        this.tone(ctx, 880, 180, 0.42, 'sawtooth', 0.22);
        break;
      case 'boss':
        this.tone(ctx, 140, 42, 0.55, 'sawtooth', 0.28);
        break;
      case 'victory':
        this.tone(ctx, 523, 523, 0.12, 'triangle', 0.2, 0);
        this.tone(ctx, 659, 659, 0.12, 'triangle', 0.2, 0.12);
        this.tone(ctx, 784, 1046, 0.3, 'triangle', 0.22, 0.24);
        break;
      case 'defeat':
        this.tone(ctx, 330, 293, 0.18, 'sawtooth', 0.18, 0);
        this.tone(ctx, 261, 196, 0.35, 'sawtooth', 0.2, 0.2);
        break;
    }
  }

  private tone(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak * this.volume, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }
}
