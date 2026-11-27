import type { BattleAudioEvent } from '../battle/types';

/**
 * 1:1 Authentic PONOS Battle Cats Audio Manager.
 * Plays universal MP3 BGM/SFX tracks (/assets/audio/XXX.mp3, 100% iOS/Safari/Chrome/Firefox compatible)
 * with automatic fallback to legacy .ogg / .wav assets if present.
 */

const AUDIO_PREFS_KEY = 'nyanko_audio_prefs_v1';

export interface AudioPrefs {
  bgmMuted: boolean;
  sfxMuted: boolean;
  bgmVolume: number;
  sfxVolume: number;
}

const DEFAULT_AUDIO_PREFS: AudioPrefs = {
  bgmMuted: false,
  sfxMuted: false,
  bgmVolume: 0.4,
  sfxVolume: 0.55,
};

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function loadAudioPrefs(): AudioPrefs {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_AUDIO_PREFS };
    const raw = localStorage.getItem(AUDIO_PREFS_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_PREFS };
    const parsed = JSON.parse(raw) as Partial<AudioPrefs> | null;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_AUDIO_PREFS };
    return {
      bgmMuted:
        typeof parsed.bgmMuted === 'boolean' ? parsed.bgmMuted : DEFAULT_AUDIO_PREFS.bgmMuted,
      sfxMuted:
        typeof parsed.sfxMuted === 'boolean' ? parsed.sfxMuted : DEFAULT_AUDIO_PREFS.sfxMuted,
      bgmVolume:
        typeof parsed.bgmVolume === 'number'
          ? clampVolume(parsed.bgmVolume)
          : DEFAULT_AUDIO_PREFS.bgmVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? clampVolume(parsed.sfxVolume)
          : DEFAULT_AUDIO_PREFS.sfxVolume,
    };
  } catch {
    return { ...DEFAULT_AUDIO_PREFS };
  }
}

function saveAudioPrefs(prefs: AudioPrefs): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(prefs));
    }
  } catch {
    // Storage unavailable / quota exceeded: keep preferences in memory only.
  }
}

// Prefs are shared by every SoundManager instance so toggling mute or volume in
// one screen (menu, battle, settings) is reflected everywhere immediately.
let audioPrefs: AudioPrefs = loadAudioPrefs();
const prefsListeners = new Set<(prefs: AudioPrefs) => void>();

function commitPrefs(patch: Partial<AudioPrefs>): void {
  audioPrefs = { ...audioPrefs, ...patch };
  saveAudioPrefs(audioPrefs);
  const snapshot = { ...audioPrefs };
  for (const listener of prefsListeners) {
    try {
      listener(snapshot);
    } catch {
      // A faulty subscriber must never break audio playback.
    }
  }
}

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
  private lastHitTime = 0;

  getPrefs(): AudioPrefs {
    return { ...audioPrefs };
  }

  subscribe(listener: (prefs: AudioPrefs) => void): () => void {
    prefsListeners.add(listener);
    return () => {
      prefsListeners.delete(listener);
    };
  }

  isMuted(): boolean {
    return audioPrefs.bgmMuted && audioPrefs.sfxMuted;
  }

  setMuted(muted: boolean): void {
    commitPrefs({ bgmMuted: muted, sfxMuted: muted });
    if (this.bgmAudio) {
      this.bgmAudio.muted = muted;
      if (!muted && this.bgmAudio.paused) {
        void this.bgmAudio.play().catch(() => {});
      }
    }
  }

  setBgmMuted(muted: boolean): void {
    commitPrefs({ bgmMuted: muted });
    if (this.bgmAudio) {
      this.bgmAudio.muted = muted;
      if (!muted && this.bgmAudio.paused) {
        void this.bgmAudio.play().catch(() => {});
      }
    }
  }

  setSfxMuted(muted: boolean): void {
    commitPrefs({ sfxMuted: muted });
  }

  setBgmVolume(vol: number): void {
    const bgmVolume = clampVolume(vol);
    commitPrefs({ bgmVolume });
    if (this.bgmAudio) {
      this.bgmAudio.volume = bgmVolume;
    }
  }

  setSfxVolume(vol: number): void {
    commitPrefs({ sfxVolume: clampVolume(vol) });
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

    const padded = String(id).padStart(3, '0');
    const fetchAudioArrayBuffer = async (): Promise<ArrayBuffer | null> => {
      for (const ext of ['mp3', 'wav'] as const) {
        const res = await fetch(`/assets/audio/${padded}.${ext}`);
        if (res.ok) return res.arrayBuffer();
      }
      return null;
    };
    const p = fetchAudioArrayBuffer()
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
    if (audioPrefs.sfxMuted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const buf = this.buffers.get(id);
    if (!buf) {
      void this.loadSfxBuffer(id).then((loaded) => {
        if (loaded && !audioPrefs.sfxMuted) this.playBuffer(ctx, loaded, gainScale);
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
      gain.gain.value = Math.max(0, Math.min(1, audioPrefs.sfxVolume * gainScale));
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
      this.bgmAudio.muted = audioPrefs.bgmMuted;
      if (!audioPrefs.bgmMuted && this.bgmAudio.paused) {
        void this.bgmAudio.play().catch(() => {});
      }
      return;
    }
    this.stopBgm();
    this.currentBgmId = bgmId;
    const padded = String(bgmId).padStart(3, '0');
    const audio = new Audio(`/assets/audio/${padded}.mp3`);
    audio.preload = 'auto';
    audio.loop = true;
    audio.volume = audioPrefs.bgmVolume;
    audio.muted = audioPrefs.bgmMuted;
    let triedLegacyFallback = false;
    audio.addEventListener('error', () => {
      if (triedLegacyFallback || this.bgmAudio !== audio) return;
      triedLegacyFallback = true;
      if (audio.canPlayType('audio/ogg; codecs="vorbis"') !== '') {
        audio.src = `/assets/audio/${padded}.ogg`;
        if (!audioPrefs.bgmMuted) {
          void audio.play().catch(() => {});
        }
      }
    });
    this.bgmAudio = audio;
    if (!audioPrefs.bgmMuted) {
      void audio.play().catch(() => {});
    }
  }

  unlockFromGesture(): void {
    this.ensureContext();
    this.preloadBattleSfx();
    if (this.bgmAudio && !audioPrefs.bgmMuted && this.bgmAudio.paused) {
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
    if (audioPrefs.sfxMuted) return;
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

export const soundManager = new SoundManager();
