export type RewardedPlacement =
  | 'rematch_second_chance'
  | 'x2_round_chips'
  | 'emergency_trick_charge'
  | 'shop_reroll_bonus'
  | 'unlock_card_skin';

export type InterstitialPlacement = 'between_rounds';

export interface AdResult {
  completed: boolean;
  provider: 'yandex' | 'poki' | 'dev_mock';
}

export interface DevAdRequest {
  kind: 'rewarded' | 'interstitial';
  placement: string;
  rewardLabel: string;
  durationSec: number;
  resolve: (completed: boolean) => void;
}

export interface IAdProvider {
  readonly name: 'yandex' | 'poki' | 'dev_mock';
  init(): Promise<void>;
  showRewarded(placement: RewardedPlacement, rewardLabel: string): Promise<AdResult>;
  showInterstitial(placement: InterstitialPlacement): Promise<AdResult>;
}

declare global {
  interface Window {
    YaGames?: {
      init: () => Promise<{
        adv: {
          showRewardedVideo: (opts: {
            callbacks: {
              onRewarded?: () => void;
              onClose?: () => void;
              onError?: () => void;
            };
          }) => void;
          showFullscreenAdv: (opts: {
            callbacks: {
              onClose?: (wasShown: boolean) => void;
              onError?: () => void;
            };
          }) => void;
        };
      }>;
    };
    PokiSDK?: {
      init: () => Promise<void>;
      rewardedBreak: () => Promise<boolean>;
      commercialBreak: () => Promise<void>;
    };
  }
}

class YandexGamesAdProvider implements IAdProvider {
  readonly name = 'yandex' as const;
  private ysdk: Awaited<ReturnType<NonNullable<Window['YaGames']>['init']>> | null = null;

  async init(): Promise<void> {
    if (typeof window !== 'undefined' && window.YaGames) {
      this.ysdk = await window.YaGames.init();
    }
  }

  async showRewarded(_placement: RewardedPlacement, _rewardLabel: string): Promise<AdResult> {
    if (!this.ysdk) return { completed: false, provider: 'yandex' };
    return new Promise((resolve) => {
      let rewarded = false;
      this.ysdk!.adv.showRewardedVideo({
        callbacks: {
          onRewarded: () => {
            rewarded = true;
          },
          onClose: () => resolve({ completed: rewarded, provider: 'yandex' }),
          onError: () => resolve({ completed: false, provider: 'yandex' }),
        },
      });
    });
  }

  async showInterstitial(_placement: InterstitialPlacement): Promise<AdResult> {
    if (!this.ysdk) return { completed: false, provider: 'yandex' };
    return new Promise((resolve) => {
      this.ysdk!.adv.showFullscreenAdv({
        callbacks: {
          onClose: (wasShown) => resolve({ completed: wasShown, provider: 'yandex' }),
          onError: () => resolve({ completed: false, provider: 'yandex' }),
        },
      });
    });
  }
}

class PokiAdProvider implements IAdProvider {
  readonly name = 'poki' as const;

  async init(): Promise<void> {
    if (typeof window !== 'undefined' && window.PokiSDK) {
      await window.PokiSDK.init();
    }
  }

  async showRewarded(_placement: RewardedPlacement, _rewardLabel: string): Promise<AdResult> {
    if (typeof window === 'undefined' || !window.PokiSDK) {
      return { completed: false, provider: 'poki' };
    }
    const ok = await window.PokiSDK.rewardedBreak();
    return { completed: ok, provider: 'poki' };
  }

  async showInterstitial(_placement: InterstitialPlacement): Promise<AdResult> {
    if (typeof window === 'undefined' || !window.PokiSDK) {
      return { completed: false, provider: 'poki' };
    }
    await window.PokiSDK.commercialBreak();
    return { completed: true, provider: 'poki' };
  }
}

class DevMockAdProvider implements IAdProvider {
  readonly name = 'dev_mock' as const;
  private listener: ((req: DevAdRequest | null) => void) | null = null;

  subscribe(fn: (req: DevAdRequest | null) => void): () => void {
    this.listener = fn;
    return () => {
      if (this.listener === fn) this.listener = null;
    };
  }

  async init(): Promise<void> {
    // Ready immediately in dev mode
  }

  async showRewarded(placement: RewardedPlacement, rewardLabel: string): Promise<AdResult> {
    if (!this.listener) {
      return { completed: true, provider: 'dev_mock' };
    }
    return new Promise((resolve) => {
      this.listener!({
        kind: 'rewarded',
        placement,
        rewardLabel,
        durationSec: 3,
        resolve: (completed) => {
          this.listener?.(null);
          resolve({ completed, provider: 'dev_mock' });
        },
      });
    });
  }

  async showInterstitial(placement: InterstitialPlacement): Promise<AdResult> {
    if (!this.listener) {
      return { completed: true, provider: 'dev_mock' };
    }
    return new Promise((resolve) => {
      this.listener!({
        kind: 'interstitial',
        placement,
        rewardLabel: 'Короткая рекламная пауза',
        durationSec: 2,
        resolve: (completed) => {
          this.listener?.(null);
          resolve({ completed, provider: 'dev_mock' });
        },
      });
    });
  }
}

export class AdService {
  private provider: IAdProvider;
  private devProvider = new DevMockAdProvider();
  private lastInterstitialAt = 0;
  private readonly interstitialCooldownMs = 120_000;

  constructor(customProvider?: IAdProvider) {
    if (customProvider) {
      this.provider = customProvider;
    } else if (typeof window !== 'undefined' && window.YaGames) {
      this.provider = new YandexGamesAdProvider();
    } else if (typeof window !== 'undefined' && window.PokiSDK) {
      this.provider = new PokiAdProvider();
    } else {
      this.provider = this.devProvider;
    }
  }

  getProviderName(): IAdProvider['name'] {
    return this.provider.name;
  }

  subscribeDevOverlay(fn: (req: DevAdRequest | null) => void): () => void {
    return this.devProvider.subscribe(fn);
  }

  async init(): Promise<void> {
    await this.provider.init();
  }

  async showRewarded(placement: RewardedPlacement, rewardLabel: string): Promise<AdResult> {
    return this.provider.showRewarded(placement, rewardLabel);
  }

  /**
   * First Session Rule + Cooldown Guard:
   * - Never shows after Round 1 (completedRoundsTotal < 2)
   * - Shows at most once every 2 completed rounds AND respects 120s cooldown
   */
  canShowInterstitial(completedRoundsTotal: number, nowMs = Date.now()): boolean {
    if (completedRoundsTotal < 2) return false;
    if (completedRoundsTotal % 2 !== 0) return false;
    if (this.lastInterstitialAt > 0 && nowMs - this.lastInterstitialAt < this.interstitialCooldownMs) {
      return false;
    }
    return true;
  }

  async maybeShowInterstitial(
    completedRoundsTotal: number,
    nowMs = Date.now()
  ): Promise<AdResult | null> {
    if (!this.canShowInterstitial(completedRoundsTotal, nowMs)) {
      return null;
    }
    this.lastInterstitialAt = nowMs;
    return this.provider.showInterstitial('between_rounds');
  }
}

export const adService = new AdService();
