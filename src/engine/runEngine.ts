import { BOSSES, CARD_SKIN_MAP, RELICS, TRICKS } from './catalog';
import { initRound } from './roundEngine';
import { createRng } from './rules';
import { CardSkinId, RelicId, RunState, ShopOffer, TrickId } from './types';

export const SAVE_STORAGE_KEY = 'durak2_save_v1';
export const MAX_OWNED_TRICKS = 4;

export function createInitialRunState(): RunState {
  return {
    screen: 'title',
    roundNumber: 1,
    loopNumber: 1,
    chips: 60, // Starting pocket money so player can immediately toss 20/50₽ in Round 1!
    ownedTricks: ['smoke_puff', 'phone_call', 'peek', 'chapalah'],
    ownedRelics: [],
    unlockedSkins: ['classic'],
    selectedSkin: 'classic',
    shopOffers: [],
    shopRerollAdUsed: false,
    completedRoundsTotal: 0,
    bestRoundReached: 1,
    totalWins: 0,
    round: null,
  };
}

export function startNewRun(prev?: RunState, seed?: number): RunState {
  const base = createInitialRunState();
  const round = initRound({
    roundNumber: 1,
    loopNumber: 1,
    ownedTricks: base.ownedTricks,
    ownedRelics: base.ownedRelics,
    seed,
  });

  return {
    ...base,
    screen: 'playing',
    unlockedSkins: prev?.unlockedSkins ?? ['classic'],
    selectedSkin: prev?.selectedSkin ?? 'classic',
    bestRoundReached: prev?.bestRoundReached ?? 1,
    totalWins: prev?.totalWins ?? 0,
    round,
  };
}

/**
 * Generates up to 4 shop offers (2 tricks + 2 relics when available).
 * Guarantees that after Round 1 (loop 1) at least 2 offers cost <= 130 chips
 * so the player can ALWAYS buy an upgrade without watching any ad.
 */
export function generateShopOffers(
  ownedTricks: TrickId[],
  ownedRelics: RelicId[],
  roundJustWon: number,
  loopNumber: number,
  seed?: number
): ShopOffer[] {
  const rng = createRng(seed);
  const canBuyMoreTricks = ownedTricks.length < MAX_OWNED_TRICKS;

  const availTricks = canBuyMoreTricks
    ? TRICKS.filter((t) => !ownedTricks.includes(t.id))
    : [];
  const availRelics = RELICS.filter((r) => !ownedRelics.includes(r.id));

  const pickRandom = <T,>(arr: T[], count: number): T[] => {
    const copy = [...arr];
    const picked: T[] = [];
    while (copy.length > 0 && picked.length < count) {
      const idx = Math.floor(rng() * copy.length);
      picked.push(copy.splice(idx, 1)[0]);
    }
    return picked;
  };

  let chosenTricks: typeof availTricks = [];
  let chosenRelics: typeof availRelics = [];

  if (roundJustWon === 1 && loopNumber === 1) {
    // Guarantee at least 1 affordable trick (<=130) and 1 affordable relic (<=130)
    const cheapTricks = availTricks.filter((t) => t.price <= 130);
    const cheapRelics = availRelics.filter((r) => r.price <= 130);

    if (cheapTricks.length > 0) {
      const t1 = pickRandom(cheapTricks, 1)[0];
      const restT = availTricks.filter((t) => t.id !== t1.id);
      chosenTricks = [t1, ...pickRandom(restT, 1)];
    } else {
      chosenTricks = pickRandom(availTricks, 2);
    }

    if (cheapRelics.length > 0) {
      const r1 = pickRandom(cheapRelics, 1)[0];
      const restR = availRelics.filter((r) => r.id !== r1.id);
      chosenRelics = [r1, ...pickRandom(restR, 1)];
    } else {
      chosenRelics = pickRandom(availRelics, 2);
    }
  } else {
    const trickTarget = Math.min(2, availTricks.length);
    const relicTarget = Math.min(4 - trickTarget, availRelics.length);
    chosenTricks = pickRandom(availTricks, trickTarget);
    chosenRelics = pickRandom(availRelics, relicTarget);
    // If still < 4 and more tricks available, top up
    if (chosenTricks.length + chosenRelics.length < 4 && availTricks.length > chosenTricks.length) {
      const remaining = availTricks.filter((t) => !chosenTricks.includes(t));
      chosenTricks.push(...pickRandom(remaining, 4 - chosenTricks.length - chosenRelics.length));
    }
  }

  const offers: ShopOffer[] = [
    ...chosenTricks.map((t) => ({
      kind: 'trick' as const,
      id: t.id,
      name: t.name,
      desc: t.shortDesc,
      price: t.price,
      purchased: false,
    })),
    ...chosenRelics.map((r) => ({
      kind: 'relic' as const,
      id: r.id,
      name: r.name,
      desc: r.shortDesc,
      price: r.price,
      purchased: false,
    })),
  ];

  return offers;
}

export function claimX2RoundChips(run: RunState): RunState {
  if (!run.round || run.round.phase !== 'round_won' || run.round.x2ClaimedThisRound) {
    return run;
  }
  const doubled = run.round.earnedChips * 2;
  return {
    ...run,
    round: {
      ...run.round,
      earnedChips: doubled,
      x2ClaimedThisRound: true,
    },
  };
}

export function proceedAfterRoundWin(run: RunState, seed?: number): RunState {
  if (!run.round || run.round.phase !== 'round_won') return run;

  const newChips = run.chips + run.round.earnedChips;
  const completedRoundsTotal = run.completedRoundsTotal + 1;
  const totalWins = run.totalWins + 1;

  // Beat Round 5 (Ded Shuler) -> Champion celebration screen!
  if (run.roundNumber >= BOSSES.length) {
    return {
      ...run,
      screen: 'champion',
      chips: newChips,
      completedRoundsTotal,
      totalWins,
      bestRoundReached: Math.max(run.bestRoundReached, BOSSES.length),
      round: null,
    };
  }

  const nextRoundNumber = run.roundNumber + 1;
  const shopOffers = generateShopOffers(
    run.ownedTricks,
    run.ownedRelics,
    run.roundNumber,
    run.loopNumber,
    seed
  );

  return {
    ...run,
    screen: 'shop',
    roundNumber: nextRoundNumber,
    chips: newChips,
    shopOffers,
    shopRerollAdUsed: false,
    completedRoundsTotal,
    totalWins,
    bestRoundReached: Math.max(run.bestRoundReached, nextRoundNumber),
    round: null,
  };
}

export function buyShopOffer(run: RunState, offerIndex: number): RunState {
  if (run.screen !== 'shop') return run;
  const offer = run.shopOffers[offerIndex];
  if (!offer || offer.purchased) return run;
  if (run.chips < offer.price) return run;

  if (offer.kind === 'trick' && run.ownedTricks.length >= MAX_OWNED_TRICKS) {
    return run;
  }

  const ownedTricks =
    offer.kind === 'trick'
      ? [...run.ownedTricks, offer.id as TrickId]
      : run.ownedTricks;
  const ownedRelics =
    offer.kind === 'relic'
      ? [...run.ownedRelics, offer.id as RelicId]
      : run.ownedRelics;

  const shopOffers = run.shopOffers.map((o, idx) =>
    idx === offerIndex ? { ...o, purchased: true } : o
  );

  return {
    ...run,
    chips: run.chips - offer.price,
    ownedTricks,
    ownedRelics,
    shopOffers,
  };
}

export function applyShopRewardedReroll(run: RunState, seed?: number): RunState {
  if (run.screen !== 'shop' || run.shopRerollAdUsed) return run;
  const freshOffers = generateShopOffers(
    run.ownedTricks,
    run.ownedRelics,
    Math.max(1, run.roundNumber - 1),
    run.loopNumber,
    seed
  );
  return {
    ...run,
    chips: run.chips + 60,
    shopOffers: freshOffers,
    shopRerollAdUsed: true,
  };
}

export function startNextRoundFromShop(run: RunState, seed?: number): RunState {
  if (run.screen !== 'shop') return run;
  const round = initRound({
    roundNumber: run.roundNumber,
    loopNumber: run.loopNumber,
    ownedTricks: run.ownedTricks,
    ownedRelics: run.ownedRelics,
    seed,
  });
  return {
    ...run,
    screen: 'playing',
    round,
  };
}

export function startNewLoopFromChampion(run: RunState, seed?: number): RunState {
  if (run.screen !== 'champion') return run;
  const nextLoop = run.loopNumber + 1;
  const shopOffers = generateShopOffers(
    run.ownedTricks,
    run.ownedRelics,
    5,
    nextLoop,
    seed
  );
  return {
    ...run,
    screen: 'shop',
    roundNumber: 1,
    loopNumber: nextLoop,
    shopOffers,
    shopRerollAdUsed: false,
    round: null,
  };
}

/** Rewarded Rematch: restart current round with +1 non-stacking bonus charge (max 1 per round) */
export function applyRewardedRematch(run: RunState, seed?: number): RunState {
  if (!run.round || run.round.phase !== 'round_lost') return run;
  if (run.round.rematchUsedThisRound) return run;

  const round = initRound({
    roundNumber: run.roundNumber,
    loopNumber: run.loopNumber,
    ownedTricks: run.ownedTricks,
    ownedRelics: run.ownedRelics,
    rematchBonus: true,
    seed,
  });

  return {
    ...run,
    screen: 'playing',
    round,
  };
}

export function buyCardSkin(run: RunState, skinId: CardSkinId): RunState {
  if (run.unlockedSkins.includes(skinId)) {
    return { ...run, selectedSkin: skinId };
  }
  const skin = CARD_SKIN_MAP[skinId];
  if (!skin || run.chips < skin.price) return run;
  return {
    ...run,
    chips: run.chips - skin.price,
    unlockedSkins: [...run.unlockedSkins, skinId],
    selectedSkin: skinId,
  };
}

export function unlockCardSkinByAd(run: RunState, skinId: CardSkinId): RunState {
  if (run.unlockedSkins.includes(skinId)) {
    return { ...run, selectedSkin: skinId };
  }
  return {
    ...run,
    unlockedSkins: [...run.unlockedSkins, skinId],
    selectedSkin: skinId,
  };
}

export function selectCardSkin(run: RunState, skinId: CardSkinId): RunState {
  if (!run.unlockedSkins.includes(skinId)) return run;
  return { ...run, selectedSkin: skinId };
}

export interface PersistedRun {
  roundNumber: number;
  loopNumber: number;
  chips: number;
  ownedTricks: TrickId[];
  ownedRelics: RelicId[];
  unlockedSkins?: CardSkinId[];
  selectedSkin?: CardSkinId;
  completedRoundsTotal: number;
  bestRoundReached: number;
  totalWins: number;
  inShop: boolean;
}

export function saveRunToStorage(run: RunState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (run.screen === 'title') return;
    const payload: PersistedRun = {
      roundNumber: run.roundNumber,
      loopNumber: run.loopNumber,
      chips: run.chips,
      ownedTricks: run.ownedTricks,
      ownedRelics: run.ownedRelics,
      unlockedSkins: run.unlockedSkins,
      selectedSkin: run.selectedSkin,
      completedRoundsTotal: run.completedRoundsTotal,
      bestRoundReached: run.bestRoundReached,
      totalWins: run.totalWins,
      inShop: run.screen === 'shop',
    };
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export function loadSavedRun(): PersistedRun | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedRun;
    if (!parsed || typeof parsed.roundNumber !== 'number' || !Array.isArray(parsed.ownedTricks)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function resumeSavedRun(saved: PersistedRun, seed?: number): RunState {
  if (saved.inShop) {
    return {
      screen: 'shop',
      roundNumber: saved.roundNumber,
      loopNumber: saved.loopNumber,
      chips: saved.chips,
      ownedTricks: saved.ownedTricks,
      ownedRelics: saved.ownedRelics,
      unlockedSkins: saved.unlockedSkins ?? ['classic'],
      selectedSkin: saved.selectedSkin ?? 'classic',
      shopOffers: generateShopOffers(
        saved.ownedTricks,
        saved.ownedRelics,
        Math.max(1, saved.roundNumber - 1),
        saved.loopNumber,
        seed
      ),
      shopRerollAdUsed: false,
      completedRoundsTotal: saved.completedRoundsTotal,
      bestRoundReached: saved.bestRoundReached,
      totalWins: saved.totalWins,
      round: null,
    };
  }

  return {
    screen: 'playing',
    roundNumber: saved.roundNumber,
    loopNumber: saved.loopNumber,
    chips: saved.chips,
    ownedTricks: saved.ownedTricks,
    ownedRelics: saved.ownedRelics,
    unlockedSkins: saved.unlockedSkins ?? ['classic'],
    selectedSkin: saved.selectedSkin ?? 'classic',
    shopOffers: [],
    shopRerollAdUsed: false,
    completedRoundsTotal: saved.completedRoundsTotal,
    bestRoundReached: saved.bestRoundReached,
    totalWins: saved.totalWins,
    round: initRound({
      roundNumber: saved.roundNumber,
      loopNumber: saved.loopNumber,
      ownedTricks: saved.ownedTricks,
      ownedRelics: saved.ownedRelics,
      seed,
    }),
  };
}
