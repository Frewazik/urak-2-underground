export type SfxKey =
  | 'card_deal'
  | 'card_play'
  | 'card_beat'
  | 'card_take'
  | 'card_special'
  | 'coin_gain'
  | 'trick_slap'
  | 'trick_magic'
  | 'caught_alarm'
  | 'distract_clink'
  | 'phone_ring'
  | 'clock_slowmo'
  | 'glass_rattle'
  | 'smoke_puff'
  | 'vodka_gulp'
  | 'ui_click'
  | 'win_fanfare'
  | 'lose_wah'
  | 'reward_chime';

const SFX_PATHS: Record<SfxKey, string> = {
  card_deal: './assets/audio/card_deal.ogg',
  card_play: './assets/audio/card_play.ogg',
  card_beat: './assets/audio/card_beat.ogg',
  card_take: './assets/audio/card_take.ogg',
  card_special: './assets/audio/card_special.wav',
  coin_gain: './assets/audio/coin_gain.ogg',
  trick_slap: './assets/audio/trick_slap.wav',
  trick_magic: './assets/audio/trick_magic.wav',
  caught_alarm: './assets/audio/caught_alarm.wav',
  distract_clink: './assets/audio/distract_clink.wav',
  phone_ring: './assets/audio/phone_ring.wav',
  clock_slowmo: './assets/audio/clock_slowmo.wav',
  glass_rattle: './assets/audio/glass_rattle.wav',
  smoke_puff: './assets/audio/smoke_puff.wav',
  vodka_gulp: './assets/audio/vodka_gulp.wav',
  ui_click: './assets/audio/ui_click.wav',
  win_fanfare: './assets/audio/win_fanfare.wav',
  lose_wah: './assets/audio/lose_wah.wav',
  reward_chime: './assets/audio/reward_chime.wav',
};

const BGM_PATH = './assets/audio/bgm_lounge.wav';
const AUDIO_PREFS_KEY = 'durak2_audio_v1';

class SoundManager {
  private muted = false;
  private volume = 0.65;
  private bgm: HTMLAudioElement | null = null;
  private bgmStarted = false;

  constructor() {
    this.loadPrefs();
  }

  private loadPrefs() {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(AUDIO_PREFS_KEY);
      if (!raw) return;
      const p = JSON.parse(raw) as { muted?: boolean; volume?: number };
      if (typeof p.muted === 'boolean') this.muted = p.muted;
      if (typeof p.volume === 'number') this.volume = Math.max(0, Math.min(1, p.volume));
    } catch {
      // ignore
    }
  }

  private savePrefs() {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(
        AUDIO_PREFS_KEY,
        JSON.stringify({ muted: this.muted, volume: this.volume })
      );
    } catch {
      // ignore
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.savePrefs();
    if (this.bgm) {
      this.bgm.muted = muted;
    }
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    this.savePrefs();
    if (this.bgm) {
      this.bgm.volume = this.volume * 0.28;
    }
  }

  ensureBgmStarted() {
    if (typeof Audio === 'undefined' || this.bgmStarted) return;
    this.bgmStarted = true;
    try {
      const audio = new Audio(BGM_PATH);
      audio.loop = true;
      audio.volume = this.volume * 0.28;
      audio.muted = this.muted;
      this.bgm = audio;
      audio.play().catch(() => {
        // Browser autoplay policy may block until next click
        this.bgmStarted = false;
      });
    } catch {
      this.bgmStarted = false;
    }
  }

  play(key: SfxKey) {
    if (typeof Audio === 'undefined' || this.muted || this.volume <= 0) return;
    try {
      const a = new Audio(SFX_PATHS[key]);
      a.volume = this.volume;
      a.play().catch(() => {
        // ignore autoplay rejections
      });
    } catch {
      // ignore
    }
  }
}

export const soundManager = new SoundManager();
