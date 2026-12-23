import { chooseBotAttack, chooseBotDefense, chooseBotTransfer } from './ai';
import { BOSS_MAP, getBossForRound, pickQuip, TRICK_MAP } from './catalog';
import {
  canAttackWith,
  canTransferWith,
  cardStrength,
  createDeck,
  createRng,
  determineFirstAttacker,
  findStrongestCard,
  findWeakestCard,
  getUnbeatenIndices,
  getValidDefenseTargets,
  hasRelic,
  shuffleDeck,
  sortHand,
} from './rules';
import {
  Card,
  CardSpecial,
  RelicId,
  RoundState,
  SeatedCharacter,
  SeatPosition,
  Suit,
  ToastEvent,
  TrickId,
} from './types';

export const EFFECT_DURATION_MS = 7000;
export const SLOWMO_DURATION_MS = 5500;
export const BOT_PEEK_THREAT_MS = 2800;

let markedUidCounter = 1;

function nextMarkedId(prefix: string): string {
  markedUidCounter += 1;
  return `${prefix}_${markedUidCounter}`;
}

function withToast(
  state: RoundState,
  text: string,
  tone: ToastEvent['tone']
): RoundState {
  const nextId = state.eventCounter + 1;
  return {
    ...state,
    eventCounter: nextId,
    lastEvent: { id: nextId, text, tone },
  };
}

function createInitialSeats(): SeatedCharacter[] {
  return [
    {
      seat: 'center',
      name: 'Коля-Кепка',
      sprite: './assets/sprites/char_kolya.png',
      mood: 'normal',
      distractedTurns: 0,
      stunnedTurns: 0,
      effectEndsAtMs: 0,
      greed20: 85,
      greed50: 100,
      hatLost: false,
      quip: 'Ну чё, раскидаем один на один, не ссы!',
    },
  ];
}

function updateSeat(
  seats: SeatedCharacter[],
  seat: SeatPosition,
  updater: (s: SeatedCharacter) => SeatedCharacter
): SeatedCharacter[] {
  return seats.map((s) => (s.seat === seat ? updater(s) : s));
}

function isSeatVulnerable(mood: SeatedCharacter['mood']): boolean {
  return (
    mood === 'distracted' ||
    mood === 'bent_down' ||
    mood === 'fallen' ||
    mood === 'on_phone' ||
    mood === 'stunned'
  );
}

/** Real-time timer tick: expires 7s dizzy stars / bent_down / on_phone and 2.8s bot peek threat! */
export function tickSeatTimers(state: RoundState, nowMs: number): RoundState {
  let changed = false;
  let botPeekThreat = state.botPeekThreat;
  let nextState = state;

  if (botPeekThreat && nowMs >= botPeekThreat.endsAtMs) {
    // Player missed catching the peeking bot!
    const culprit = botPeekThreat.seat;
    botPeekThreat = null;
    changed = true;
    nextState = withToast(
      {
        ...nextState,
        botPeekThreat: null,
        seats: updateSeat(nextState.seats, culprit, (s) => ({
          ...s,
          mood: 'normal',
          quip: 'Хе-хе, подглядел твои карты!',
        })),
      },
      'Не успел вмазать — сосед подглядел твои карты!',
      'red'
    );
  }

  const nextSeats = nextState.seats.map((s) => {
    if (s.effectEndsAtMs > 0 && nowMs >= s.effectEndsAtMs) {
      changed = true;
      const recoveryQuip =
        s.mood === 'stunned'
          ? 'Ух... башка гудит! Ну держись!'
          : s.mood === 'fallen'
            ? 'Чёрт, стул кривой! Быстро собрал карты!'
            : s.mood === 'on_phone'
              ? 'Тьфу, сбросили! Кто звонил-то?!'
              : s.mood === 'bent_down'
                ? 'О, поднял! Так, на чём мы там?'
                : s.quip;
      return {
        ...s,
        mood: 'normal' as const,
        effectEndsAtMs: 0,
        stunnedTurns: 0,
        distractedTurns: 0,
        hatLost: false,
        quip: recoveryQuip,
      };
    }
    return s;
  });

  const slowMoExpired = nextState.slowMoEndsAtMs > 0 && nowMs >= nextState.slowMoEndsAtMs;
  if (!changed && !slowMoExpired) return state;

  return {
    ...nextState,
    seats: nextSeats,
    botPeekThreat,
    slowMoEndsAtMs: slowMoExpired ? 0 : nextState.slowMoEndsAtMs,
  };
}

function maybeSpawnTableAmbientEvent(state: RoundState, nowMs: number): RoundState {
  // Don't interrupt finished rounds or existing interactive prompts
  if (state.phase === 'round_won' || state.phase === 'round_lost') return state;
  if (state.botCoinOffer || state.botPeekThreat) return state;

  // Every 3rd turn: Kolya tosses 20₽ at YOU to try to distract you!
  if (state.turnNumber > 1 && state.turnNumber % 3 === 0) {
    const tosser = state.seats[0];
    if (tosser && tosser.mood === 'normal') {
      return {
        ...state,
        botCoinOffer: { seat: tosser.seat, amount: 20 },
        lastBotTossSeat: tosser.seat,
        seats: updateSeat(state.seats, tosser.seat, (s) => ({
          ...s,
          quip: 'Эй, у тебя двадцатка упала! Подними, не стесняйся!',
        })),
      };
    }
  }

  // Every 4th turn: Kolya stretches his neck trying to peek at YOUR cards -> 2.8s Counter-Slap window!
  if (state.turnNumber >= 2 && state.turnNumber % 4 === 2) {
    const peeker = state.seats[0];
    if (peeker && peeker.mood === 'normal') {
      return {
        ...state,
        botPeekThreat: { seat: peeker.seat, endsAtMs: nowMs + BOT_PEEK_THREAT_MS },
        seats: updateSeat(state.seats, peeker.seat, (s) => ({
          ...s,
          mood: 'peeking',
          quip: 'Хм, чё там у тебя за козыри...',
        })),
      };
    }
  }

  return state;
}

function ensureCardsMatching(
  hand: Card[],
  deck: Card[],
  predicate: (c: Card) => boolean,
  minCount: number
): { hand: Card[]; deck: Card[] } {
  const nextHand = [...hand];
  const nextDeck = [...deck];
  let current = nextHand.filter(predicate).length;

  while (current < minCount && nextDeck.length > 1) {
    const foundIdx = nextDeck.findIndex((c, idx) => idx > 0 && predicate(c));
    if (foundIdx === -1) break;
    const swapOutIdx = nextHand.findIndex((c) => !predicate(c));
    if (swapOutIdx === -1) break;
    const picked = nextDeck[foundIdx];
    const returned = nextHand[swapOutIdx];
    nextHand[swapOutIdx] = picked;
    nextDeck[foundIdx] = returned;
    current++;
  }

  return { hand: nextHand, deck: nextDeck };
}

function injectSpecialCards(deck: Card[], rng: () => number): Card[] {
  const specials: CardSpecial[] = ['sticky', 'explosive', 'mirror'];
  const next = deck.map((c) => ({ ...c }));
  const used = new Set<number>();
  for (const sp of specials) {
    if (next.length <= 2) break;
    let tries = 0;
    while (tries < 20) {
      const idx = 1 + Math.floor(rng() * (next.length - 1));
      if (!used.has(idx)) {
        used.add(idx);
        next[idx].special = sp;
        break;
      }
      tries++;
    }
  }
  return next;
}

export interface InitRoundParams {
  roundNumber: number;
  loopNumber: number;
  ownedTricks: TrickId[];
  ownedRelics: RelicId[];
  rematchBonus?: boolean;
  seed?: number;
}

export function initRound(params: InitRoundParams): RoundState {
  const { roundNumber, loopNumber, ownedTricks, ownedRelics, rematchBonus = false, seed } = params;
  const rng = createRng(seed);
  const boss = getBossForRound(roundNumber);

  let deck = injectSpecialCards(shuffleDeck(createDeck(), rng), rng);
  const trumpCard = deck[0];
  const trumpSuit: Suit = trumpCard.suit;

  let playerHand: Card[] = [];
  let botHand: Card[] = [];
  for (let i = 0; i < 6; i++) {
    const p = deck.pop();
    if (p) playerHand.push(p);
    const b = deck.pop();
    if (b) botHand.push(b);
  }

  if (hasRelic(ownedRelics, 'trump_magnet')) {
    const res = ensureCardsMatching(playerHand, deck, (c) => c.suit === trumpSuit, 2);
    playerHand = res.hand;
    deck = res.deck;
  }

  if (boss.id === 'zina') {
    const res = ensureCardsMatching(botHand, deck, (c) => c.suit === trumpSuit && c.rank >= 11, 1);
    botHand = res.hand;
    deck = res.deck;
  } else if (boss.id === 'zhora') {
    const res = ensureCardsMatching(botHand, deck, (c) => c.suit === trumpSuit, 1);
    botHand = res.hand;
    deck = res.deck;
  } else if (boss.id === 'ded') {
    const res = ensureCardsMatching(botHand, deck, (c) => c.suit === trumpSuit, 2);
    botHand = res.hand;
    deck = res.deck;
  }

  playerHand = sortHand(playerHand, trumpSuit);
  botHand = sortHand(botHand, trumpSuit);

  const firstAttacker = determineFirstAttacker(playerHand, botHand, trumpSuit);

  const extraFromRelic = hasRelic(ownedRelics, 'spare_sleeve') ? 1 : 0;
  const extraFromRematch = rematchBonus ? 1 : 0;
  const trickCharges: Partial<Record<TrickId, number>> = {};
  const maxTrickCharges: Partial<Record<TrickId, number>> = {};

  for (const tid of ownedTricks) {
    const base = TRICK_MAP[tid].baseCharges;
    const maxC = base + extraFromRelic + extraFromRematch;
    trickCharges[tid] = maxC;
    maxTrickCharges[tid] = maxC;
  }

  const activeSeat: SeatPosition = 'center';
  const seats = createInitialSeats();

  return {
    bossId: boss.id,
    roundNumber,
    loopNumber,
    deck,
    trumpSuit,
    trumpCard,
    discardCount: 0,
    playerHand,
    botHand,
    table: [],
    attacker: firstAttacker,
    phase: firstAttacker === 'player' ? 'player_attack' : 'bot_attack',
    selectedTargetIndex: 0,
    transferMode: false,
    trickCharges,
    maxTrickCharges,
    peekActive: false,
    peekCardIds: [],
    snowdriftActive: false,
    antiRetransferActive: false,
    frozenPlayerCardId: null,
    seats,
    activeSeat,
    courage: 30, // Start with a taste of Courage (fills up to 100 through beats/transfers/counter-slaps!)
    slowMoEndsAtMs: 0,
    botCoinOffer: null,
    lastBotTossSeat: null,
    playerBentForBotCoins: false,
    botPeekThreat: null,
    lastSlapSeat: null,
    lastSlapEventId: 0,
    lastCaughtEventId: 0,
    lastDistractEventId: 0,
    lastPhoneEventId: 0,
    lastSmokeEventId: 0,
    lastDrinkEventId: 0,
    lastBotSlapEventId: 0,
    lastStealSwapEventId: 0,
    vodkaShotsLeft: 2,
    coolNervesEndsAtMs: 0,
    specialChipBonus: 0,
    madamPassiveUsed: false,
    dedPassiveUsed: false,
    emergencyAdUsed: false,
    rematchUsedThisRound: rematchBonus,
    x2ClaimedThisRound: false,
    pendingTransferBonus: 0,
    earnedChips: 0,
    botQuip: boss.quips.start,
    lastEvent: null,
    eventCounter: 0,
    turnNumber: 1,
    botPassedThrowIn: false,
  };
}

export function selectSeat(state: RoundState, seat: SeatPosition): RoundState {
  return { ...state, activeSeat: seat };
}

export function getTrickSuccessChance(state: RoundState, trickId: TrickId, nowMs = Date.now()): number {
  const seat = state.seats.find((s) => s.seat === state.activeSeat) ?? state.seats[0];
  const slowMoActive = state.slowMoEndsAtMs > nowMs;
  const smokeBonus = state.coolNervesEndsAtMs > nowMs ? 20 : 0;

  if (trickId === 'peek') {
    if (slowMoActive) return 96;
    const base = isSeatVulnerable(seat.mood) ? 92 : seat.mood === 'angry' ? 30 : 55;
    return Math.min(98, base + smokeBonus);
  }
  if (trickId === 'swap') {
    if (slowMoActive) return 95;
    const base = isSeatVulnerable(seat.mood) ? 90 : seat.mood === 'angry' ? 30 : 55;
    return Math.min(98, base + smokeBonus);
  }
  if (trickId === 'chapalah') {
    return seat.mood === 'angry' ? 80 : 100;
  }
  return 100;
}

/** Toss 20₽, 50₽, or free lighter (0₽) to make the targeted seat bend down under the table for 7s! */
export function tossCoinsAtSeat(
  state: RoundState,
  amount: 0 | 20 | 50,
  playerChips: number,
  nowMs = Date.now(),
  roll?: number
): { round: RoundState; chipDelta: number; succeeded: boolean; easterEgg: boolean } {
  if (state.phase !== 'player_attack' && state.phase !== 'player_defend') {
    return { round: state, chipDelta: 0, succeeded: false, easterEgg: false };
  }
  if (amount > 0 && playerChips < amount) {
    return { round: state, chipDelta: 0, succeeded: false, easterEgg: false };
  }

  const targetSeat = state.seats.find((s) => s.seat === state.activeSeat) ?? state.seats[0];

  // Easter egg! Player bent down for bot's 20₽ and immediately tossed those same 20₽ right back!
  if (
    amount === 20 &&
    state.playerBentForBotCoins &&
    state.lastBotTossSeat === targetSeat.seat
  ) {
    const quip = 'Ты чё, конч?! Мои же 20 ₽ мне кинул?!';
    const next = withToast(
      {
        ...state,
        playerBentForBotCoins: false,
        lastDistractEventId: state.lastDistractEventId + 1,
        seats: updateSeat(state.seats, targetSeat.seat, (s) => ({
          ...s,
          mood: 'angry',
          effectEndsAtMs: nowMs + 5000,
          quip,
        })),
      },
      `${targetSeat.name}: «Ты чё, конч?!» 😂`,
      'purple'
    );
    return { round: next, chipDelta: 0, succeeded: false, easterEgg: true };
  }

  const chance =
    amount === 50 ? targetSeat.greed50 : amount === 20 ? targetSeat.greed20 : 75;
  const rngVal = roll !== undefined ? roll : Math.random();
  const bentDown = rngVal * 100 < chance;

  if (!bentDown) {
    const refuseQuip =
      amount === 20
        ? 'За двадцатку не нагибаюсь, сам поднимай!'
        : 'Не ведусь на дешёвые фокусы!';
    const next = withToast(
      {
        ...state,
        lastDistractEventId: state.lastDistractEventId + 1,
        seats: updateSeat(state.seats, targetSeat.seat, (s) => ({
          ...s,
          quip: refuseQuip,
        })),
      },
      `${targetSeat.name} не повёлся на ${amount > 0 ? `${amount} ₽` : 'зажигалку'}!`,
      'red'
    );
    return { round: next, chipDelta: 0, succeeded: false, easterEgg: false };
  }

  // 20₽ -> bends down carefully while staying on chair (bent_down);
  // 50₽ / lighter -> lunges greedily, TOPPLES SIDEWAYS WITH CHAIR (fallen) & scatters 3 face-up cards!
  if (amount === 20) {
    const next = withToast(
      {
        ...state,
        lastDistractEventId: state.lastDistractEventId + 1,
        seats: updateSeat(state.seats, targetSeat.seat, (s) => ({
          ...s,
          mood: 'bent_down',
          effectEndsAtMs: nowMs + EFFECT_DURATION_MS,
          quip: 'О, двадцаточка! Ща подберу...',
        })),
      },
      `${targetSeat.name} нагнулся за 20 ₽ (7 сек — шанс подсмотра 92%!)`,
      'green'
    );
    return { round: next, chipDelta: -amount, succeeded: true, easterEgg: false };
  }

  const scatteredIds = state.botHand.slice(0, 3).map((c) => c.id);
  const peekCardIds = Array.from(new Set([...state.peekCardIds, ...scatteredIds]));
  const fallQuip =
    amount > 0
      ? `Опа, ${amount} ₽! Ой, блин, падаю — карты рассыпались!!`
      : 'Э? Чё там упало — ой, стул поехал!!';
  const next = withToast(
    {
      ...state,
      peekActive: true,
      peekCardIds,
      lastDistractEventId: state.lastDistractEventId + 1,
      seats: updateSeat(state.seats, targetSeat.seat, (s) => ({
        ...s,
        mood: 'fallen',
        effectEndsAtMs: nowMs + EFFECT_DURATION_MS,
        quip: fallQuip,
      })),
    },
    `${targetSeat.name} грохнулся со стулом и рассыпал ${scatteredIds.length} карты! Кликни по карте на столе, чтобы подменить!`,
    'gold'
  );
  return { round: next, chipDelta: -amount, succeeded: true, easterEgg: false };
}

/** Drink a shot from the 3D vodka glass on the left of the table (hover & click right on the glass!) */
export function drinkVodka(state: RoundState, nowMs = Date.now()): RoundState {
  if (state.phase !== 'player_attack' && state.phase !== 'player_defend') return state;
  if (state.vodkaShotsLeft <= 0) {
    return withToast(state, 'Стакан уже пуст на этот раунд!', 'red');
  }
  return withToast(
    {
      ...state,
      vodkaShotsLeft: state.vodkaShotsLeft - 1,
      lastDrinkEventId: state.lastDrinkEventId + 1,
      courage: Math.min(100, state.courage + 45),
      coolNervesEndsAtMs: Math.max(state.coolNervesEndsAtMs, nowMs + 10_000),
      seats: updateSeat(state.seats, state.activeSeat, (s) => ({
        ...s,
        mood: s.mood === 'angry' ? 'normal' : s.mood,
        quip: 'О, стопочка пошла! Ну давай, для храбрости!',
      })),
    },
    '🥃 Хряпнул стопку! +45% Куража и +20% смелости на 10 сек!',
    'gold'
  );
}

/**
 * Click any face-up scattered 3D card while Kolya is fallen off his chair!
 * 65% chance: stealthily swap your weakest card for Kolya's card!
 * 35% chance: Kolya catches you, jumps up yelling "Ты чё, охуел?!", SLAPS YOU, and grabs his card back!
 */
export function stealScatteredCard(
  state: RoundState,
  targetCardId: string,
  nowMs = Date.now(),
  roll?: number
): { round: RoundState; caught: boolean } {
  if (state.phase !== 'player_attack' && state.phase !== 'player_defend') {
    return { round: state, caught: false };
  }
  const seat = state.seats[0];
  if (!seat || seat.mood !== 'fallen') {
    return { round: state, caught: false };
  }
  const targetCard = state.botHand.find((c) => c.id === targetCardId);
  if (!targetCard || !state.peekCardIds.includes(targetCardId) || state.playerHand.length === 0) {
    return { round: state, caught: false };
  }

  const rngVal = roll !== undefined ? roll : Math.random();
  const succeeded = rngVal < 0.65;

  if (!succeeded) {
    // CAUGHT! Kolya jumps up yelling "Ты чё, охуел?!", slaps YOU & grabs his card back!
    const nextDeck = [...state.deck];
    const nextPlayerHand = [...state.playerHand];
    const penaltyCard = nextDeck.pop();
    if (penaltyCard) nextPlayerHand.push(penaltyCard);

    const next = withToast(
      {
        ...state,
        deck: nextDeck,
        playerHand: sortHand(nextPlayerHand, state.trumpSuit),
        peekActive: false,
        peekCardIds: [],
        lastCaughtEventId: state.lastCaughtEventId + 1,
        lastBotSlapEventId: state.lastBotSlapEventId + 1,
        seats: updateSeat(state.seats, seat.seat, (s) => ({
          ...s,
          mood: 'angry',
          effectEndsAtMs: 0,
          quip: 'Ты чё, охуел?! Руки убрал от моих карт!!',
        })),
      },
      '👋 БЭЙМ!! Коля заметил, дал подзатыльник, забрал карту и накинул +1 штрафную!',
      'red'
    );
    return { round: next, caught: true };
  }

  // SUCCESS! Swap player's weakest card with Kolya's scattered card!
  const sortedPlayer = sortHand(state.playerHand, state.trumpSuit);
  const weakest = sortedPlayer[0];
  const nextPlayerHand = sortHand(
    [...state.playerHand.filter((c) => c.id !== weakest.id), targetCard],
    state.trumpSuit
  );
  const nextBotHand = sortHand(
    [...state.botHand.filter((c) => c.id !== targetCard.id), weakest],
    state.trumpSuit
  );
  const remainingPeek = state.peekCardIds.filter((id) => id !== targetCardId);

  const next = withToast(
    {
      ...state,
      playerHand: nextPlayerHand,
      botHand: nextBotHand,
      peekCardIds: remainingPeek,
      peekActive: remainingPeek.length > 0,
      lastStealSwapEventId: state.lastStealSwapEventId + 1,
      courage: Math.min(100, state.courage + 25),
      seats: updateSeat(state.seats, seat.seat, (s) => ({
        ...s,
        effectEndsAtMs: Math.max(s.effectEndsAtMs, nowMs + 1500),
      })),
    },
    '🃏 Ловкость рук! Незаметно подменил рассыпанную карту (+25 Куража)!',
    'gold'
  );
  return { round: next, caught: false };
}

/** Respond when a bot tosses 20₽ onto YOUR side of the table! */
export function respondToBotCoinOffer(
  state: RoundState,
  choice: 'bend' | 'kick_back'
): { round: RoundState; chipDelta: number } {
  if (!state.botCoinOffer) return { round: state, chipDelta: 0 };
  const { seat, amount } = state.botCoinOffer;

  if (choice === 'bend') {
    const next = withToast(
      {
        ...state,
        botCoinOffer: null,
        playerBentForBotCoins: true,
        seats: updateSeat(state.seats, seat, (s) => ({
          ...s,
          quip: 'Ха! Повёлся на двадцатку! Ща гляну твои карты...',
        })),
      },
      `Вы нагнулись и забрали +${amount} ₽! (Можете кинуть ему обратно 😈)`,
      'gold'
    );
    return { round: next, chipDelta: amount };
  }

  const next = withToast(
    {
      ...state,
      botCoinOffer: null,
      playerBentForBotCoins: false,
      courage: Math.min(100, state.courage + 15),
      seats: updateSeat(state.seats, seat, (s) => ({
        ...s,
        quip: 'Ого, гордый какой! Не повёлся.',
      })),
    },
    'Пнули монету обратно! (+15 Куража)',
    'green'
  );
  return { round: next, chipDelta: 0 };
}

/** Counter-slap a bot who stretched their neck to peek at YOUR cards! */
export function catchPeekingBot(state: RoundState, nowMs = Date.now()): RoundState {
  if (!state.botPeekThreat) return state;
  const culprit = state.botPeekThreat.seat;
  const next = withToast(
    {
      ...state,
      botPeekThreat: null,
      lastSlapSeat: culprit,
      lastSlapEventId: state.lastSlapEventId + 1,
      specialChipBonus: state.specialChipBonus + 30,
      courage: Math.min(100, state.courage + 35),
      seats: updateSeat(state.seats, culprit, (s) => ({
        ...s,
        mood: 'stunned',
        effectEndsAtMs: nowMs + EFFECT_DURATION_MS,
        hatLost: true,
        quip: 'АЙ!! Поймал! Больше не подглядываю!!',
      })),
    },
    'ПОЙМАЛ ШУЛЕРА!! БЭЙМ! +30 ₽ и +35 Куража!',
    'gold'
  );
  return next;
}

/** Activate "Зоркий глаз" Slow-Mo when Courage reaches 100 (ZERO ads, pure skill!) */
export function activateSlowMo(state: RoundState, nowMs = Date.now()): RoundState {
  if (state.courage < 100) return state;
  return withToast(
    {
      ...state,
      courage: 0,
      slowMoEndsAtMs: nowMs + SLOWMO_DURATION_MS,
      seats: updateSeat(state.seats, state.activeSeat, (s) => ({
        ...s,
        quip: 'Вы не готовы... Я смотрю на вас всех — вы не готовы.',
      })),
    },
    '👁 ЗОРКИЙ ГЛАЗ! Слоу-мо 5 сек (подсмотр 4 карт · 96%)!',
    'purple'
  );
}

function drawUpToSix(
  deck: Card[],
  firstHand: Card[],
  secondHand: Card[],
  trumpSuit: Suit
): { deck: Card[]; firstHand: Card[]; secondHand: Card[] } {
  const nextDeck = [...deck];
  const h1 = [...firstHand];
  const h2 = [...secondHand];

  while (h1.length < 6 && nextDeck.length > 0) {
    const c = nextDeck.pop();
    if (c) h1.push(c);
  }
  while (h2.length < 6 && nextDeck.length > 0) {
    const c = nextDeck.pop();
    if (c) h2.push(c);
  }

  return {
    deck: nextDeck,
    firstHand: sortHand(h1, trumpSuit),
    secondHand: sortHand(h2, trumpSuit),
  };
}

export function computeRoundReward(state: RoundState, ownedRelics: RelicId[]): number {
  const boss = BOSS_MAP[state.bossId];
  const loopMult = state.loopNumber > 1 ? Math.pow(1.5, state.loopNumber - 1) : 1;
  const ringMult = hasRelic(ownedRelics, 'gold_ring') ? 1.4 : 1;
  const base = Math.round(boss.reward * loopMult * ringMult);
  return base + state.pendingTransferBonus + state.specialChipBonus;
}

export function checkWinner(state: RoundState, ownedRelics: RelicId[]): RoundState {
  if (state.phase === 'round_won' || state.phase === 'round_lost') return state;
  if (state.deck.length > 0) return state;

  const boss = BOSS_MAP[state.bossId];
  const pEmpty = state.playerHand.length === 0;
  const bEmpty = state.botHand.length === 0;

  if (pEmpty) {
    const reward = computeRoundReward(state, ownedRelics);
    return withToast(
      {
        ...state,
        phase: 'round_won',
        earnedChips: reward,
        botQuip: boss.quips.lose,
        transferMode: false,
        peekActive: false,
        peekCardIds: [],
        botCoinOffer: null,
        botPeekThreat: null,
        frozenPlayerCardId: null,
      },
      `ПОБЕДА! +${reward} ₽`,
      'gold'
    );
  }

  if (bEmpty) {
    return withToast(
      {
        ...state,
        phase: 'round_lost',
        earnedChips: 0,
        botQuip: boss.quips.win,
        transferMode: false,
        peekActive: false,
        peekCardIds: [],
        botCoinOffer: null,
        botPeekThreat: null,
        frozenPlayerCardId: null,
      },
      'Вы остались в дураках!',
      'red'
    );
  }

  return state;
}

function finishBoutBito(
  state: RoundState,
  ownedRelics: RelicId[],
  nextAttacker: 'player' | 'bot',
  nowMs = Date.now()
): RoundState {
  const clearedCards = state.table.reduce(
    (sum, p) => sum + 1 + (p.defense ? 1 : 0),
    0
  );

  let nextDeck = state.deck;
  let playerHand = state.playerHand;
  let botHand = state.botHand;

  if (state.attacker === 'player') {
    const res = drawUpToSix(nextDeck, playerHand, botHand, state.trumpSuit);
    nextDeck = res.deck;
    playerHand = res.firstHand;
    botHand = res.secondHand;
  } else {
    const res = drawUpToSix(nextDeck, botHand, playerHand, state.trumpSuit);
    nextDeck = res.deck;
    botHand = res.firstHand;
    playerHand = res.secondHand;
  }

  const nextTurn = state.turnNumber + 1;
  let next: RoundState = {
    ...state,
    deck: nextDeck,
    playerHand,
    botHand,
    table: [],
    discardCount: state.discardCount + clearedCards,
    attacker: nextAttacker,
    phase: nextAttacker === 'player' ? 'player_attack' : 'bot_attack',
    selectedTargetIndex: 0,
    transferMode: false,
    peekActive: false,
    peekCardIds: [],
    snowdriftActive: false,
    antiRetransferActive: false,
    frozenPlayerCardId: null,
    turnNumber: nextTurn,
    botPassedThrowIn: false,
  };

  next = maybeTriggerBossMidRoundPassives(next);
  next = maybeSpawnTableAmbientEvent(next, nowMs);
  return checkWinner(next, ownedRelics);
}

function maybeTriggerBossMidRoundPassives(state: RoundState): RoundState {
  const boss = BOSS_MAP[state.bossId];
  let next = state;

  if (
    boss.id === 'madam' &&
    !next.madamPassiveUsed &&
    next.deck.length <= 12 &&
    next.botHand.length > 0
  ) {
    const weakest = findWeakestCard(next.botHand, next.trumpSuit);
    const trumpJackStrength = 11 + 20;
    if (weakest && cardStrength(weakest, next.trumpSuit) < trumpJackStrength) {
      const markedCard: Card = {
        id: nextMarkedId('madam_jack'),
        suit: next.trumpSuit,
        rank: 11,
        isMarked: true,
      };
      const botHand = sortHand(
        next.botHand.map((c) => (c.id === weakest.id ? markedCard : c)),
        next.trumpSuit
      );
      next = withToast(
        {
          ...next,
          botHand,
          madamPassiveUsed: true,
          botQuip: boss.quips.passive,
        },
        'Туз в рукаве! У соперника краплёный козырь В!',
        'purple'
      );
    }
  }

  if (
    boss.id === 'ded' &&
    !next.dedPassiveUsed &&
    next.turnNumber >= 3 &&
    next.playerHand.length >= 2
  ) {
    const target = findStrongestCard(next.playerHand, next.trumpSuit);
    if (target) {
      next = withToast(
        {
          ...next,
          frozenPlayerCardId: target.id,
          dedPassiveUsed: true,
          botQuip: boss.quips.passive,
        },
        'Морозный козырь! Одна ваша карта замёрзла на ход!',
        'ice'
      );
    }
  }

  return next;
}

export function selectDefenseTarget(state: RoundState, pairIndex: number): RoundState {
  if (state.phase !== 'player_defend') return state;
  if (pairIndex < 0 || pairIndex >= state.table.length) return state;
  if (state.table[pairIndex].defense) return state;
  return { ...state, selectedTargetIndex: pairIndex };
}

export function toggleTransferMode(state: RoundState, ownedRelics: RelicId[]): RoundState {
  if (state.phase !== 'player_defend') return state;
  const transferCards = state.playerHand.filter((c) =>
    canTransferWith(c, state.table, state.botHand.length, state.frozenPlayerCardId, false)
  );
  if (transferCards.length === 0) return { ...state, transferMode: false };

  if (transferCards.length === 1) {
    return playerTransfer(state, transferCards[0].id, ownedRelics);
  }
  return { ...state, transferMode: !state.transferMode };
}

export function playerAttack(
  state: RoundState,
  cardId: string,
  ownedRelics: RelicId[]
): RoundState {
  if (state.phase !== 'player_attack') return state;
  const card = state.playerHand.find((c) => c.id === cardId);
  if (!card) return state;
  if (!canAttackWith(card, state.table, state.botHand.length, state.frozenPlayerCardId)) {
    return state;
  }

  const playerHand = state.playerHand.filter((c) => c.id !== cardId);
  const table = [...state.table, { attack: card }];
  const stickyGain = card.special === 'sticky' ? 25 : 0;

  let next: RoundState = {
    ...state,
    playerHand,
    table,
    phase: 'bot_defend',
    transferMode: false,
    courage: Math.min(100, state.courage + 10),
    specialChipBonus: state.specialChipBonus + stickyGain,
  };

  if (stickyGain > 0) {
    next = withToast(next, 'ЛИПКАЯ КАРТА! +25 ₽ со стола!', 'green');
  }
  return checkWinner(next, ownedRelics);
}

export function playerDefend(
  state: RoundState,
  cardId: string,
  ownedRelics: RelicId[]
): RoundState {
  if (state.phase !== 'player_defend') return state;
  const card = state.playerHand.find((c) => c.id === cardId);
  if (!card) return state;

  if (
    state.transferMode &&
    canTransferWith(card, state.table, state.botHand.length, state.frozenPlayerCardId, false)
  ) {
    return playerTransfer(state, cardId, ownedRelics);
  }

  const luckySix = hasRelic(ownedRelics, 'lucky_six');
  const validTargets = getValidDefenseTargets(
    card,
    state.table,
    state.trumpSuit,
    luckySix,
    state.frozenPlayerCardId
  );
  if (validTargets.length === 0) return state;

  const targetIdx =
    validTargets.length === 1
      ? validTargets[0]
      : validTargets.includes(state.selectedTargetIndex)
        ? state.selectedTargetIndex
        : validTargets[0];

  const playerHand = state.playerHand.filter((c) => c.id !== cardId);
  const table = state.table.map((p, idx) =>
    idx === targetIdx ? { ...p, defense: card } : p
  );
  const stickyGain = card.special === 'sticky' ? 25 : 0;

  const remainingUnbeaten = getUnbeatenIndices(table);
  let next: RoundState = {
    ...state,
    playerHand,
    table,
    transferMode: false,
    selectedTargetIndex: remainingUnbeaten[0] ?? 0,
    courage: Math.min(100, state.courage + 25), // Rewarding skillful defense!
    specialChipBonus: state.specialChipBonus + stickyGain,
  };

  next = checkWinner(next, ownedRelics);
  if (next.phase === 'round_won' || next.phase === 'round_lost') return next;

  if (remainingUnbeaten.length === 0) {
    if (next.snowdriftActive || next.table.length >= 6 || next.playerHand.length === 0) {
      const msg = next.snowdriftActive ? 'Соперник в отключке — Бито!' : 'Бито!';
      return withToast(
        finishBoutBito(next, ownedRelics, 'player'),
        msg,
        next.snowdriftActive ? 'ice' : 'green'
      );
    }
    return { ...next, phase: 'bot_attack' };
  }

  return next;
}

export function playerTransfer(
  state: RoundState,
  cardId: string,
  ownedRelics: RelicId[]
): RoundState {
  if (state.phase !== 'player_defend') return state;
  const card = state.playerHand.find((c) => c.id === cardId);
  if (!card) return state;
  if (!canTransferWith(card, state.table, state.botHand.length, state.frozenPlayerCardId, false)) {
    return state;
  }

  const hasTransferMaster = hasRelic(ownedRelics, 'transfer_master');
  const playerHand = state.playerHand.filter((c) => c.id !== cardId);
  const table = [...state.table, { attack: card }];
  const boss = BOSS_MAP[state.bossId];
  const quip = pickQuip(boss.quips.transfer, state.turnNumber + state.eventCounter);

  let next: RoundState = {
    ...state,
    playerHand,
    table,
    attacker: 'player',
    phase: 'bot_defend',
    transferMode: false,
    selectedTargetIndex: 0,
    courage: Math.min(100, state.courage + 35),
    antiRetransferActive: hasTransferMaster,
    pendingTransferBonus: state.pendingTransferBonus + (hasTransferMaster ? 50 : 0),
    botQuip: quip,
    seats: updateSeat(state.seats, state.activeSeat, (s) => ({ ...s, quip })),
  };

  next = withToast(
    next,
    hasTransferMaster ? 'ПЕРЕВОД! (+50 ₽ и +35 Куража)' : 'ПЕРЕВОД! (+35 Куража)',
    'purple'
  );
  return checkWinner(next, ownedRelics);
}

export function playerBito(state: RoundState, ownedRelics: RelicId[]): RoundState {
  if (state.phase !== 'player_attack') return state;
  if (state.table.length === 0) return state;
  if (getUnbeatenIndices(state.table).length > 0) return state;
  return withToast(finishBoutBito(state, ownedRelics, 'bot'), 'Бито!', 'green');
}

export function playerTake(state: RoundState, ownedRelics: RelicId[]): RoundState {
  if (state.phase !== 'player_defend') return state;
  if (state.table.length === 0) return state;

  const takenCards: Card[] = [];
  let hasExplosive = false;
  for (const p of state.table) {
    takenCards.push(p.attack);
    if (p.attack.special === 'explosive') hasExplosive = true;
    if (p.defense) takenCards.push(p.defense);
  }

  const nextDeck = [...state.deck];
  if (hasExplosive && nextDeck.length > 0) {
    const extra = nextDeck.pop();
    if (extra) takenCards.push(extra);
  }

  const botHand = [...state.botHand];
  while (botHand.length < 6 && nextDeck.length > 0) {
    const c = nextDeck.pop();
    if (c) botHand.push(c);
  }

  const nextTurn = state.turnNumber + 1;
  let next: RoundState = {
    ...state,
    deck: nextDeck,
    playerHand: sortHand([...state.playerHand, ...takenCards], state.trumpSuit),
    botHand: sortHand(botHand, state.trumpSuit),
    table: [],
    attacker: 'bot',
    phase: 'bot_attack',
    selectedTargetIndex: 0,
    transferMode: false,
    peekActive: false,
    peekCardIds: [],
    snowdriftActive: false,
    antiRetransferActive: false,
    frozenPlayerCardId: null,
    turnNumber: nextTurn,
    botPassedThrowIn: false,
  };

  if (hasExplosive) {
    next = withToast(next, 'ВЗРЫВНАЯ КАРТА! Вы взяли +1 лишнюю карту!', 'red');
  }
  next = maybeTriggerBossMidRoundPassives(next);
  next = maybeSpawnTableAmbientEvent(next, Date.now());
  return checkWinner(next, ownedRelics);
}

export function botStep(state: RoundState, ownedRelics: RelicId[]): RoundState {
  if (state.phase === 'round_won' || state.phase === 'round_lost') return state;
  const boss = BOSS_MAP[state.bossId];

  if (state.phase === 'bot_attack') {
    if (state.snowdriftActive && state.table.length > 0 && getUnbeatenIndices(state.table).length === 0) {
      return withToast(finishBoutBito(state, ownedRelics, 'player'), 'Бито!', 'ice');
    }

    const attackCard = chooseBotAttack(
      state.botHand,
      state.table,
      state.trumpSuit,
      state.playerHand.length,
      state.deck.length,
      boss
    );

    if (!attackCard) {
      if (state.table.length > 0 && getUnbeatenIndices(state.table).length === 0) {
        return withToast(finishBoutBito(state, ownedRelics, 'player'), 'Соперник: Бито!', 'green');
      }
      return checkWinner(state, ownedRelics);
    }

    const botHand = state.botHand.filter((c) => c.id !== attackCard.id);
    const table = [...state.table, { attack: attackCard }];
    const unbeaten = getUnbeatenIndices(table);
    const quip = pickQuip(boss.quips.attack, state.turnNumber + state.table.length);

    let next: RoundState = {
      ...state,
      botHand,
      table,
      attacker: 'bot',
      phase: 'player_defend',
      selectedTargetIndex: unbeaten[0] ?? 0,
      transferMode: false,
      botQuip: quip,
      seats: updateSeat(state.seats, state.activeSeat, (s) =>
        s.mood === 'normal' ? { ...s, quip } : s
      ),
    };

    return checkWinner(next, ownedRelics);
  }

  if (state.phase === 'bot_defend') {
    const transferCard = chooseBotTransfer(
      state.botHand,
      state.table,
      state.trumpSuit,
      state.playerHand.length,
      boss,
      state.antiRetransferActive
    );
    if (transferCard) {
      const botHand = state.botHand.filter((c) => c.id !== transferCard.id);
      const table = [...state.table, { attack: transferCard }];
      let next: RoundState = {
        ...state,
        botHand,
        table,
        attacker: 'bot',
        phase: 'player_defend',
        selectedTargetIndex: 0,
        transferMode: false,
        botQuip: boss.quips.passive,
        seats: updateSeat(state.seats, state.activeSeat, (s) => ({
          ...s,
          quip: boss.quips.passive,
        })),
      };
      next = withToast(next, 'Соперник перевёл атаку обратно!', 'purple');
      return checkWinner(next, ownedRelics);
    }

    const defense = chooseBotDefense(
      state.botHand,
      state.table,
      state.trumpSuit,
      state.deck.length,
      boss
    );

    if (!defense) {
      const takenCards: Card[] = [];
      let hasExplosive = false;
      for (const p of state.table) {
        takenCards.push(p.attack);
        if (p.attack.special === 'explosive') hasExplosive = true;
        if (p.defense) takenCards.push(p.defense);
      }
      const nextDeck = [...state.deck];
      if (hasExplosive && nextDeck.length > 0) {
        const extra = nextDeck.pop();
        if (extra) takenCards.push(extra);
      }

      const playerHand = [...state.playerHand];
      while (playerHand.length < 6 && nextDeck.length > 0) {
        const c = nextDeck.pop();
        if (c) playerHand.push(c);
      }

      const quip = pickQuip(boss.quips.take, state.turnNumber);
      const nextTurn = state.turnNumber + 1;
      let next: RoundState = {
        ...state,
        deck: nextDeck,
        playerHand: sortHand(playerHand, state.trumpSuit),
        botHand: sortHand([...state.botHand, ...takenCards], state.trumpSuit),
        table: [],
        attacker: 'player',
        phase: 'player_attack',
        selectedTargetIndex: 0,
        transferMode: false,
        peekActive: false,
        peekCardIds: [],
        snowdriftActive: false,
        antiRetransferActive: false,
        frozenPlayerCardId: null,
        botQuip: quip,
        seats: updateSeat(state.seats, state.activeSeat, (s) =>
          s.mood === 'normal' ? { ...s, quip } : s
        ),
        turnNumber: nextTurn,
      };
      next = withToast(
        next,
        hasExplosive ? 'ВЗРЫВНАЯ КАРТА! Соперник забрал +1 лишнюю карту!' : 'Соперник забирает карты!',
        'gold'
      );
      next = maybeTriggerBossMidRoundPassives(next);
      next = maybeSpawnTableAmbientEvent(next, Date.now());
      return checkWinner(next, ownedRelics);
    }

    const botHand = state.botHand.filter((c) => c.id !== defense.card.id);
    const table = state.table.map((p, idx) =>
      idx === defense.targetIndex ? { ...p, defense: defense.card } : p
    );
    const stillUnbeaten = getUnbeatenIndices(table);
    const quip = pickQuip(boss.quips.defend, state.turnNumber + state.table.length);

    let next: RoundState = {
      ...state,
      botHand,
      table,
      botQuip: quip,
      seats: updateSeat(state.seats, state.activeSeat, (s) =>
        s.mood === 'normal' ? { ...s, quip } : s
      ),
      phase: stillUnbeaten.length > 0 ? 'bot_defend' : 'player_attack',
    };

    next = checkWinner(next, ownedRelics);
    if (next.phase === 'round_won' || next.phase === 'round_lost') return next;

    if (stillUnbeaten.length === 0 && (next.table.length >= 6 || next.botHand.length === 0)) {
      return withToast(finishBoutBito(next, ownedRelics, 'bot'), 'Бито!', 'green');
    }

    return next;
  }

  return state;
}

export function canUseTrick(state: RoundState, trickId: TrickId): { ok: boolean; reason?: string } {
  if (state.phase !== 'player_attack' && state.phase !== 'player_defend') {
    return { ok: false, reason: 'Дождитесь своего хода' };
  }
  const charges = state.trickCharges[trickId] ?? 0;
  if (charges <= 0) {
    return { ok: false, reason: 'Нет зарядов' };
  }

  switch (trickId) {
    case 'distract':
    case 'smoke_puff':
    case 'phone_call':
      return { ok: true };

    case 'peek':
      if (state.botHand.length === 0) return { ok: false, reason: 'У соперника нет карт' };
      if (state.peekActive && state.peekCardIds.length >= state.botHand.length) {
        return { ok: false, reason: 'Карты уже видны' };
      }
      return { ok: true };

    case 'ballast':
      if (state.deck.length === 0) return { ok: false, reason: 'Колода пуста' };
      if (state.playerHand.length === 0) return { ok: false, reason: 'Рука пуста' };
      return { ok: true };

    case 'snowdrift':
      if (state.phase !== 'player_defend') return { ok: false, reason: 'Только при защите' };
      if (state.snowdriftActive) return { ok: false, reason: 'Занос уже активен' };
      return { ok: true };

    case 'chapalah':
      return { ok: true };

    case 'marked_trump': {
      const weakest = findWeakestCard(state.playerHand, state.trumpSuit);
      if (!weakest) return { ok: false, reason: 'Рука пуста' };
      const trumpKingStrength = 13 + 20;
      if (cardStrength(weakest, state.trumpSuit) >= trumpKingStrength) {
        return { ok: false, reason: 'Все карты уже не слабее козырного Короля' };
      }
      return { ok: true };
    }

    case 'swap':
      if (state.playerHand.length === 0 || state.botHand.length === 0) {
        return { ok: false, reason: 'Нужны карты в обеих руках' };
      }
      return { ok: true };
  }
}

export function useDirtyTrick(
  state: RoundState,
  trickId: TrickId,
  _ownedRelics: RelicId[],
  roll?: number,
  nowMs = Date.now()
): RoundState {
  const check = canUseTrick(state, trickId);
  if (!check.ok) return state;

  const boss = BOSS_MAP[state.bossId];
  const nextCharges = {
    ...state.trickCharges,
    [trickId]: Math.max(0, (state.trickCharges[trickId] ?? 0) - 1),
  };
  const rngVal = roll !== undefined ? roll : Math.random();
  const chancePct = getTrickSuccessChance(state, trickId, nowMs);
  const succeeded = rngVal * 100 < chancePct;

  switch (trickId) {
    case 'distract': {
      const targetSeat = state.activeSeat;
      const seats = updateSeat(state.seats, targetSeat, (s) => ({
        ...s,
        mood: 'bent_down',
        effectEndsAtMs: nowMs + EFFECT_DURATION_MS,
        quip: 'Э? Чё там упало под стол?!',
      }));
      return withToast(
        {
          ...state,
          trickCharges: nextCharges,
          seats,
          lastDistractEventId: state.lastDistractEventId + 1,
        },
        'Отвлёкся на 7 сек! Шанс подсмотреть → 92%!',
        'gold'
      );
    }

    case 'smoke_puff': {
      const targetSeat = state.activeSeat;
      const seats = updateSeat(state.seats, targetSeat, (s) => ({
        ...s,
        mood: s.mood === 'angry' ? 'normal' : s.mood,
        quip: 'Ух, дым пошёл! Дай тоже затянуться!',
      }));
      return withToast(
        {
          ...state,
          trickCharges: nextCharges,
          courage: Math.min(100, state.courage + 40),
          coolNervesEndsAtMs: nowMs + 10000,
          lastSmokeEventId: state.lastSmokeEventId + 1,
          seats,
        },
        '🚬 Затянулся! +40 Куража и +20% к подсмотру на 10 сек!',
        'green'
      );
    }

    case 'phone_call': {
      const targetSeat = state.activeSeat;
      const seats = updateSeat(state.seats, targetSeat, (s) => ({
        ...s,
        mood: 'on_phone',
        effectEndsAtMs: nowMs + EFFECT_DURATION_MS,
        quip: 'Алло? Алло?! Да кто молчит-то?!',
      }));
      return withToast(
        {
          ...state,
          trickCharges: nextCharges,
          seats,
          lastPhoneEventId: state.lastPhoneEventId + 1,
        },
        '📞 Звонок под столом! Сосед на телефоне 7 сек (92%)!',
        'gold'
      );
    }

    case 'peek': {
      if (!succeeded) {
        const nextDeck = [...state.deck];
        const nextHand = [...state.playerHand];
        if (nextDeck.length > 0) {
          const penalty = nextDeck.pop();
          if (penalty) nextHand.push(penalty);
        }
        const angryQuip = 'ТЫ ЧЁ, ПАДЛА, В КАРТЫ ЛЕЗЕШЬ?!';
        const seats = updateSeat(state.seats, state.activeSeat, (s) => ({
          ...s,
          mood: 'angry',
          effectEndsAtMs: nowMs + 6000,
          quip: angryQuip,
        }));
        return withToast(
          {
            ...state,
            deck: nextDeck,
            playerHand: sortHand(nextHand, state.trumpSuit),
            trickCharges: nextCharges,
            botQuip: angryQuip,
            seats,
            lastCaughtEventId: state.lastCaughtEventId + 1,
          },
          'СПАЛИЛИ! Сосед застукал вас (+1 штрафная карта)!',
          'red'
        );
      }

      // Reveal 2 unrevealed cards (or 4 in Slow-Mo!)
      const revealCount = state.slowMoEndsAtMs > nowMs ? 4 : 2;
      const hidden = state.botHand.filter((c) => !state.peekCardIds.includes(c.id));
      const newlyRevealed = hidden.slice(0, revealCount).map((c) => c.id);
      const peekCardIds = [...state.peekCardIds, ...newlyRevealed];
      const quip = pickQuip(boss.quips.tricked, state.turnNumber + state.eventCounter);
      return withToast(
        {
          ...state,
          trickCharges: nextCharges,
          peekActive: true,
          peekCardIds,
          botQuip: quip,
          seats: updateSeat(state.seats, state.activeSeat, (s) =>
            s.mood === 'normal' ? { ...s, quip } : s
          ),
        },
        `Подсмотрели ${newlyRevealed.length} карты (${chancePct}%)!`,
        'purple'
      );
    }

    case 'ballast': {
      const weakest = findWeakestCard(state.playerHand, state.trumpSuit);
      if (!weakest) return state;
      const nextDeck = [...state.deck];
      const drawn = nextDeck.pop();
      if (!drawn) return state;
      const playerHand = sortHand(
        [...state.playerHand.filter((c) => c.id !== weakest.id), drawn],
        state.trumpSuit
      );
      const frozenPlayerCardId =
        state.frozenPlayerCardId === weakest.id ? null : state.frozenPlayerCardId;
      return withToast(
        {
          ...state,
          deck: nextDeck,
          playerHand,
          discardCount: state.discardCount + 1,
          trickCharges: nextCharges,
          frozenPlayerCardId,
        },
        'Скинули мусор под стол! Добрана новая карта.',
        'green'
      );
    }

    case 'snowdrift':
      return withToast(
        {
          ...state,
          trickCharges: nextCharges,
          snowdriftActive: true,
          botQuip: pickQuip(boss.quips.tricked, state.turnNumber + state.eventCounter),
        },
        'Снежный занос! Соперник не сможет подкинуть!',
        'ice'
      );

    case 'chapalah': {
      const slapSeat = state.activeSeat;
      const slapQuip = pickQuip(boss.quips.chapalah, state.turnNumber + state.eventCounter);
      const seats = updateSeat(state.seats, slapSeat, (s) => ({
        ...s,
        mood: 'stunned',
        effectEndsAtMs: nowMs + EFFECT_DURATION_MS,
        hatLost: true,
        quip: slapQuip,
      }));
      const slapEventId = state.lastSlapEventId + 1;

      // Fair tactical rule: Slap stuns Kolya for 7s (flying cap, 92% peek chance, +20 Courage,
      // blocks extra throw-ins!) WITHOUT magically erasing the cards already on the table!
      return withToast(
        {
          ...state,
          trickCharges: nextCharges,
          botQuip: slapQuip,
          seats,
          lastSlapSeat: slapSeat,
          lastSlapEventId: slapEventId,
          courage: Math.min(100, state.courage + 20),
          snowdriftActive: state.phase === 'player_defend' ? true : state.snowdriftActive,
          specialChipBonus: state.specialChipBonus + 15,
        },
        state.phase === 'player_defend'
          ? 'БЭЙМ!! Звёздочки 7 сек (подкидывать не сможет, шанс подсмотра 92%!) — но карты со стола сам бей или бери!'
          : 'БЭЙМ!! 7 сек звёздочек — успей подсмотреть 2 карты (+15 ₽)!',
        'gold'
      );
    }

    case 'marked_trump': {
      const weakest = findWeakestCard(state.playerHand, state.trumpSuit);
      if (!weakest) return state;
      const markedKing: Card = {
        id: nextMarkedId('marked_king'),
        suit: state.trumpSuit,
        rank: 13,
        isMarked: true,
      };
      const playerHand = sortHand(
        state.playerHand.map((c) => (c.id === weakest.id ? markedKing : c)),
        state.trumpSuit
      );
      const frozenPlayerCardId =
        state.frozenPlayerCardId === weakest.id ? null : state.frozenPlayerCardId;
      return withToast(
        {
          ...state,
          playerHand,
          trickCharges: nextCharges,
          frozenPlayerCardId,
          botQuip: pickQuip(boss.quips.tricked, state.turnNumber + state.eventCounter),
        },
        'КРАПЛЁНЫЙ КОЗЫРЬ! У вас козырной Король!',
        'gold'
      );
    }

    case 'swap': {
      if (!succeeded) {
        const nextDeck = [...state.deck];
        const nextHand = [...state.playerHand];
        if (nextDeck.length > 0) {
          const penalty = nextDeck.pop();
          if (penalty) nextHand.push(penalty);
        }
        const angryQuip = 'РУКИ УБРАЛ ОТ МОИХ КАРТ!!';
        return withToast(
          {
            ...state,
            deck: nextDeck,
            playerHand: sortHand(nextHand, state.trumpSuit),
            trickCharges: nextCharges,
            botQuip: angryQuip,
            seats: updateSeat(state.seats, state.activeSeat, (s) => ({
              ...s,
              mood: 'angry',
              effectEndsAtMs: nowMs + 6000,
              quip: angryQuip,
            })),
            lastCaughtEventId: state.lastCaughtEventId + 1,
          },
          'СПАЛИЛИ ПРИ ПОДМЕНЕ! (+1 штрафная карта)!',
          'red'
        );
      }

      const pWeak = findWeakestCard(state.playerHand, state.trumpSuit);
      const bStrong = findStrongestCard(state.botHand, state.trumpSuit);
      if (!pWeak || !bStrong) return state;
      const playerHand = sortHand(
        [...state.playerHand.filter((c) => c.id !== pWeak.id), bStrong],
        state.trumpSuit
      );
      const botHand = sortHand(
        [...state.botHand.filter((c) => c.id !== bStrong.id), pWeak],
        state.trumpSuit
      );
      const frozenPlayerCardId =
        state.frozenPlayerCardId === pWeak.id ? null : state.frozenPlayerCardId;
      const quip = pickQuip(boss.quips.tricked, state.turnNumber + state.eventCounter);
      return withToast(
        {
          ...state,
          playerHand,
          botHand,
          trickCharges: nextCharges,
          frozenPlayerCardId,
          botQuip: quip,
          seats: updateSeat(state.seats, state.activeSeat, (s) => ({ ...s, quip })),
        },
        `ПОДМЕНА (${chancePct}%)! Забрали лучшую карту!`,
        'purple'
      );
    }
  }
}

export function applyEmergencyCharge(state: RoundState, trickId: TrickId): RoundState {
  if (state.emergencyAdUsed) return state;
  const current = state.trickCharges[trickId];
  if (current === undefined || current > 0) return state;

  return withToast(
    {
      ...state,
      emergencyAdUsed: true,
      trickCharges: {
        ...state.trickCharges,
        [trickId]: 1,
      },
    },
    `+1 заряд «${TRICK_MAP[trickId].name}»!`,
    'gold'
  );
}
