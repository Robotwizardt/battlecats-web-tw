import type { BattleAudioEvent } from '../battle/types';

/**
 * 1:1 Authentic PONOS Battle Cats Audio Manager.
 * Plays original OGG BGM tracks (/assets/audio/XXX.ogg) and lossless-converted
 * original CAF->WAV SFX (/assets/audio/XXX.wav) via Web Audio API.
 */

// Canonical PONOS sound IDs (verified in Server/Audio & BCU SoundHandler)
const SFX_ID_MAP: Record<BattleAudioEvent, number> = {
  spawn: 11,     // 011.wav: cat deploy / button confirm
  wallet: 19,    // 019.wav: worker cat upgrade / cash register
  hit: 20,       // 020.wav: attack impact
  crit: 44,      // 044.wav: critical hit clang
  wave: 45,      // 045.wav: wave / shockwave
  baseHit: 22,   // 022.wav: castle impact
  cannon: 26,    // 026.wav: cat cannon beam fire
  boss: 36,      // 036.wav: boss shockwave roar
  victory: 8,    // 008.wav: stage victory fanfare
  defeat: 9,     // 009.wav: stage defeat sting
};

export const UI_SFX = {
  tap: 10,
  confirm: 11,
  cancel: 12,
  error: 14,
  cannonReady: 28,
  combo: 27,
} as const;

export class SoundManager {
  private ctx: AudioContext | null = null;
  private bgmAudio: HTMLAudioElement | null = null;
  private currentBgmId: number | null = null;
  private buffers = new Map<number, AudioBuffer>();
  private loading = new Map<number, Promise<AudioBuffer | null>>();
  private muted = false;
  private bgmVolume = 0.4;
  private sfxVolume = 0.55;
  private lastHitTime = 0;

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
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private async loadSfxBuffer(id: number): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(id);
    if (cached) return cached;
    const inflight = this.loading.get(id);
    if (inflight) return inflight;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const url = `/assets/audio/${String(id).padStart(3, '0')}.wav`;
    const p = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
      .then((buf) => {
        if (buf) this.buffers.set(id, buf);
        this.loading.delete(id);
        return buf;
      })
      .catch(() => {
        this.loading.delete(id);
        return null;
      });
    this.loading.set(id, p);
    return p;
  }

  preloadBattleSfx(): void {
    const ids = new Set<number>([...Object.values(SFX_ID_MAP), ...Object.values(UI_SFX)]);
    for (const id of ids) {
      void this.loadSfxBuffer(id);
    }
  }

  playSfxId(id: number, gainScale = 1): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const buf = this.buffers.get(id);
    if (!buf) {
      void this.loadSfxBuffer(id).then((loaded) => {
        if (loaded && !this.muted) this.playBuffer(ctx, loaded, gainScale);
      });
      return;
    }
    this.playBuffer(ctx, buf, gainScale);
  }

  private playBuffer(ctx: AudioContext, buf: AudioBuffer, gainScale: number): void {
    try {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = buf;
      gain.gain.value = Math.max(0, Math.min(1, this.sfxVolume * gainScale));
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore audio context races
    }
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
    audio.volume = this.bgmVolume;
    audio.muted = this.muted;
    this.bgmAudio = audio;
    void audio.play().catch(() => {});
  }

  unlockFromGesture(): void {
    this.ensureContext();
    this.preloadBattleSfx();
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
    if (this.muted) return;
    if (ev === 'hit') {
      const now = performance.now();
      if (now - this.lastHitTime < 65) return;
      this.lastHitTime = now;
    }
    if (ev === 'victory' || ev === 'defeat') {
      this.stopBgm();
    }
    const id = SFX_ID_MAP[ev];
    if (id !== undefined) {
      this.playSfxId(id, ev === 'hit' ? 0.72 : 1);
    }
  }
}
