import { SeatPosition } from '../engine/types';
import { soundManager } from './soundManager';

export type VoiceEvent =
  | 'slap'
  | 'fall'
  | 'phone'
  | 'caught'
  | 'konch'
  | 'attack'
  | 'defend'
  | 'take'
  | 'slowmo'
  | 'idle'
  | 'smoke'
  | 'drink'
  | 'steal_caught';

interface VoiceClip {
  file: string;
  caption: string;
}

const KOLYA_CLIPS: Record<VoiceEvent, VoiceClip[]> = {
  attack: [
    { file: 'kolya_attack1', caption: 'На, держи подарочек!' },
    { file: 'kolya_attack2', caption: 'Ну чё, чем крыть будешь?' },
    { file: 'kolya_attack3', caption: 'Забирай, не стесняйся!' },
    { file: 'kolya_attack4', caption: 'Лови, браток, щас проверим!' },
    { file: 'kolya_attack5', caption: 'Опа, а вот такую видал?' },
    { file: 'kolya_attack6', caption: 'Ход конём! Отбивайся давай!' },
  ],
  defend: [
    { file: 'kolya_defend1', caption: 'Не на того напал, отбито!' },
    { file: 'kolya_defend2', caption: 'Слабовато кидаешь, держу!' },
    { file: 'kolya_defend3', caption: 'Ха! Легкотня, закрыто!' },
  ],
  take: [
    { file: 'kolya_take1', caption: 'Тьфу ты, ладно, забираю...' },
    { file: 'kolya_take2', caption: 'Ну погоди, я это запомнил!' },
    { file: 'kolya_take3', caption: 'Эх, придётся брать...' },
  ],
  slap: [
    { file: 'kolya_slap1', caption: 'Ай, бляха! Кепка улетела!' },
    { file: 'kolya_slap2', caption: 'Ой-ёй, рука тяжёлая, в глазах звёздочки!' },
    { file: 'kolya_slap3', caption: 'Эй, по кепке-то за что?!' },
  ],
  fall: [
    { file: 'kolya_fall', caption: 'Ай, полтинник! Ой, стул поехал, карты рассыпались!' },
  ],
  phone: [
    { file: 'kolya_phone', caption: 'Алло?! Кто это? Щас, погоди, я в дурака катаю!' },
  ],
  caught: [
    { file: 'kolya_caught', caption: 'Эй! Куда шею тянешь?! Глаза-то убери!' },
  ],
  konch: [
    { file: 'kolya_konch', caption: 'Ты чё, конч?! Мне мои же 20 рублей кидаешь?!' },
  ],
  idle: [
    { file: 'kolya_idle1', caption: 'Алё, ты уснул там что ли? Ходи давай!' },
    { file: 'kolya_idle2', caption: 'Чё резину тянешь? Карты уже протухли!' },
    { file: 'kolya_idle3', caption: 'Ну долго ты там думать будешь? Вечер кончается!' },
  ],
  smoke: [
    { file: 'kolya_smoke1', caption: 'Ух, дым пошёл! Дай тоже затянуться!' },
    { file: 'kolya_smoke2', caption: 'Эх, хороший табачок, аж полегчало!' },
  ],
  drink: [
    { file: 'kolya_drink1', caption: 'О, стопочка пошла! Ну давай, для храбрости!' },
    { file: 'kolya_drink2', caption: 'Красиво зашла! Мне тоже плесни потом!' },
  ],
  steal_caught: [
    { file: 'kolya_steal_caught1', caption: 'Ты чё, охуел?! Руки убрал от моих карт!' },
    { file: 'kolya_steal_caught2', caption: 'Ах ты жулик! На подзатыльник, клади обратно!' },
  ],
  slowmo: [
    { file: 'zhora_slowmo', caption: 'Вы не готовы! Я смотрю на всех вас... Вы не готовы!' },
  ],
};

const INTERRUPT_EVENTS = new Set<VoiceEvent>([
  'slap',
  'fall',
  'konch',
  'steal_caught',
  'caught',
  'slowmo',
]);

class VoiceManager {
  private currentAudio: HTMLAudioElement | null = null;
  private speakingUntilMs = 0;
  private lastPickedByEvent: Partial<Record<VoiceEvent, string>> = {};
  private queuedClip: VoiceClip | null = null;
  private queueTimer: number | null = null;

  isSpeaking(): boolean {
    return Date.now() < this.speakingUntilMs;
  }

  private pickClip(event: VoiceEvent): VoiceClip {
    const pool = KOLYA_CLIPS[event];
    if (pool.length <= 1) return pool[0];
    const lastFile = this.lastPickedByEvent[event];
    const candidates = pool.filter((c) => c.file !== lastFile);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
    this.lastPickedByEvent[event] = chosen.file;
    return chosen;
  }

  private playNow(clip: VoiceClip) {
    if (this.queueTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.queueTimer);
      this.queueTimer = null;
    }

    const src = `./assets/audio/voices/${clip.file}.wav`;
    try {
      if (this.currentAudio) {
        this.currentAudio.onended = null;
        this.currentAudio.onerror = null;
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      }
      const audio = new Audio(src);
      audio.volume = Math.min(1, soundManager.getVolume() * 1.15);
      this.currentAudio = audio;
      this.speakingUntilMs = Date.now() + 4500;

      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          this.speakingUntilMs = Date.now() + Math.ceil(audio.duration * 1000) + 120;
        }
      };

      const finish = () => {
        this.speakingUntilMs = 0;
        const next = this.queuedClip;
        this.queuedClip = null;
        if (next && typeof window !== 'undefined') {
          this.queueTimer = window.setTimeout(() => {
            this.queueTimer = null;
            this.playNow(next);
          }, 160);
        }
      };

      audio.onended = finish;
      audio.onerror = finish;
      audio.play().catch(finish);
    } catch {
      this.speakingUntilMs = 0;
    }
  }

  speak(_seat: SeatPosition, event: VoiceEvent): string {
    const clip = this.pickClip(event);

    if (typeof Audio === 'undefined' || soundManager.isMuted() || soundManager.getVolume() <= 0) {
      return clip.caption;
    }

    const isUrgent = INTERRUPT_EVENTS.has(event);
    if (this.isSpeaking() && !isUrgent) {
      // Never cut off Kolya mid-sentence! Skip idle nag if busy, or queue 1 latest gameplay line.
      if (event !== 'idle') {
        this.queuedClip = clip;
      }
      return clip.caption;
    }

    // Urgent action (slap, fall, caught cheating) interrupts immediately and clears stale queue
    if (isUrgent) {
      this.queuedClip = null;
    }
    this.playNow(clip);
    return clip.caption;
  }
}

export const voiceManager = new VoiceManager();
