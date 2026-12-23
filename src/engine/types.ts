export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

// 6..14 where 11=В, 12=Д, 13=К, 14=Т
export type Rank = 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export type CardSpecial = 'sticky' | 'explosive' | 'mirror';

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
  isMarked?: boolean; // "КРАПЛ." badge for cheat-created cards
  special?: CardSpecial; // Gritty underground special card effect!
}

export type SeatPosition = 'left' | 'center' | 'right';

export type SeatMood =
  | 'normal'
  | 'distracted'
  | 'bent_down'
  | 'fallen'
  | 'on_phone'
  | 'stunned'
  | 'angry'
  | 'peeking';

export interface SeatedCharacter {
  seat: SeatPosition;
  name: string;
  sprite: string;
  mood: SeatMood;
  distractedTurns: number;
  stunnedTurns: number;
  effectEndsAtMs: number; // Real-time 7s timer for stars / bent_down / on_phone!
  greed20: number; // % chance to bend down for 20₽
  greed50: number; // % chance to bend down for 50₽
  hatLost: boolean;
  quip: string;
}

export interface TablePair {
  attack: Card;
  defense?: Card;
}

export type TrickId =
  | 'distract'
  | 'smoke_puff'
  | 'phone_call'
  | 'peek'
  | 'chapalah'
  | 'ballast'
  | 'snowdrift'
  | 'marked_trump'
  | 'swap';

export type RelicId =
  | 'transfer_master'
  | 'lucky_six'
  | 'gold_ring'
  | 'trump_magnet'
  | 'spare_sleeve';

export type BossId = 'kolya' | 'zina' | 'zhora' | 'madam' | 'ded';

export type CardSkinId = 'classic' | 'dragon' | 'frost' | 'neon';

export interface CardSkinConfig {
  id: CardSkinId;
  name: string;
  desc: string;
  price: number;
  image: string;
}

export interface BossConfig {
  id: BossId;
  roundNumber: number;
  name: string;
  title: string;
  avatar: string;
  passiveName: string;
  passiveDesc: string;
  reward: number;
  canTransfer: boolean;
  aggression: number; // 0..1
  quips: {
    start: string;
    attack: string[];
    defend: string[];
    take: string[];
    tricked: string[];
    chapalah: string[];
    transfer: string[];
    passive: string;
    win: string;
    lose: string;
  };
}

export interface TrickConfig {
  id: TrickId;
  name: string;
  shortDesc: string;
  price: number;
  baseCharges: number;
}

export interface RelicConfig {
  id: RelicId;
  name: string;
  shortDesc: string;
  price: number;
}

export type Actor = 'player' | 'bot';

export type RoundPhase =
  | 'player_attack'
  | 'player_defend'
  | 'bot_attack'
  | 'bot_defend'
  | 'round_won'
  | 'round_lost';

export interface ToastEvent {
  id: number;
  text: string;
  tone: 'gold' | 'green' | 'red' | 'purple' | 'ice';
}

export interface RoundState {
  bossId: BossId;
  roundNumber: number;
  loopNumber: number; // 1 = normal tournament, 2+ = New Loop
  deck: Card[];
  trumpSuit: Suit;
  trumpCard: Card; // Bottom card showing trump suit
  discardCount: number;
  playerHand: Card[];
  botHand: Card[];
  table: TablePair[];
  attacker: Actor;
  phase: RoundPhase;
  selectedTargetIndex: number; // Index of unbeaten table pair targeted when defending
  transferMode: boolean;

  // Dirty tricks & temporary bout/round effects
  trickCharges: Partial<Record<TrickId, number>>;
  maxTrickCharges: Partial<Record<TrickId, number>>;
  peekActive: boolean;
  snowdriftActive: boolean; // Bot cannot throw in during this bout
  antiRetransferActive: boolean; // From Transfer Master relic
  frozenPlayerCardId: string | null; // From Ded Shuler passive

  // First-person 4-seat table state (3 visible characters sitting across from player!)
  seats: SeatedCharacter[];
  activeSeat: SeatPosition; // Which seat is the main opponent / targeted for tricks
  peekCardIds: string[]; // Up to 2 cards (or 4 in Slow-Mo) revealed when peeking!
  courage: number; // 0..100 meter earned by skill -> activates "Зоркий глаз" Slow-Mo!
  slowMoEndsAtMs: number; // Epoch ms when Slow-Mo grayscale ends
  botCoinOffer: { seat: SeatPosition; amount: number } | null; // Bot tossed 20₽ at YOU!
  lastBotTossSeat: SeatPosition | null;
  playerBentForBotCoins: boolean; // Tracks easter egg "Ты чё, конч?!" if tossed back!
  botPeekThreat: { seat: SeatPosition; endsAtMs: number } | null; // 2.8s window to counter-slap peeking bot!
  lastSlapSeat: SeatPosition | null;
  lastSlapEventId: number;
  lastCaughtEventId: number;
  lastDistractEventId: number;
  lastPhoneEventId: number;
  lastSmokeEventId: number;
  lastDrinkEventId: number;
  lastBotSlapEventId: number;
  lastStealSwapEventId: number;
  vodkaShotsLeft: number;
  coolNervesEndsAtMs: number; // +20% peek chance buff from cigarette puff / vodka!
  specialChipBonus: number;

  // One-time boss passives & monetization guards
  madamPassiveUsed: boolean;
  dedPassiveUsed: boolean;
  emergencyAdUsed: boolean;
  rematchUsedThisRound: boolean;
  x2ClaimedThisRound: boolean;

  // Rewards & feedback
  pendingTransferBonus: number;
  earnedChips: number;
  botQuip: string;
  lastEvent: ToastEvent | null;
  eventCounter: number;
  turnNumber: number;
  botPassedThrowIn: boolean;
}

export interface ShopOffer {
  kind: 'trick' | 'relic';
  id: TrickId | RelicId;
  name: string;
  desc: string;
  price: number;
  purchased: boolean;
}

export type AppScreen = 'title' | 'playing' | 'shop' | 'champion';

export interface RunState {
  screen: AppScreen;
  roundNumber: number; // 1..5
  loopNumber: number; // 1+
  chips: number;
  ownedTricks: TrickId[];
  ownedRelics: RelicId[];
  unlockedSkins: CardSkinId[];
  selectedSkin: CardSkinId;
  shopOffers: ShopOffer[];
  shopRerollAdUsed: boolean;
  completedRoundsTotal: number;
  bestRoundReached: number;
  totalWins: number;
  round: RoundState | null;
}
