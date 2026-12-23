import { describe, expect, it } from 'vitest';
import {
  activateSlowMo,
  applyEmergencyCharge,
  botStep,
  canUseTrick,
  catchPeekingBot,
  checkWinner,
  drinkVodka,
  EFFECT_DURATION_MS,
  initRound,
  playerAttack,
  playerBito,
  playerDefend,
  playerTake,
  respondToBotCoinOffer,
  stealScatteredCard,
  tickSeatTimers,
  toggleTransferMode,
  tossCoinsAtSeat,
  useDirtyTrick,
} from '../roundEngine';
import {
  canAttackWith,
  canBeat,
  canTransferWith,
  createDeck,
  createRng,
  determineFirstAttacker,
  shuffleDeck,
} from '../rules';
import {
  applyRewardedRematch,
  applyShopRewardedReroll,
  buyCardSkin,
  buyShopOffer,
  claimX2RoundChips,
  generateShopOffers,
  proceedAfterRoundWin,
  selectCardSkin,
  startNewRun,
  unlockCardSkinByAd,
} from '../runEngine';
import { AdService } from '../../services/adService';
import { Card, RoundState } from '../types';

const c = (suit: Card['suit'], rank: Card['rank'], id?: string): Card => ({
  id: id ?? `${suit}_${rank}`,
  suit,
  rank,
});

describe('Durak Core Rules', () => {
  it('creates a valid 36-card deck with unique IDs and deterministic seeded shuffle', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(36);
    expect(new Set(deck.map((x) => x.id)).size).toBe(36);

    const s1 = shuffleDeck(deck, createRng(42));
    const s2 = shuffleDeck(deck, createRng(42));
    const s3 = shuffleDeck(deck, createRng(99));
    expect(s1.map((x) => x.id)).toEqual(s2.map((x) => x.id));
    expect(s1.map((x) => x.id)).not.toEqual(s3.map((x) => x.id));
  });

  it('enforces standard beating rules (same suit higher rank & trumps)', () => {
    expect(canBeat(c('spades', 8), c('spades', 10), 'hearts')).toBe(true);
    expect(canBeat(c('spades', 10), c('spades', 8), 'hearts')).toBe(false);
    expect(canBeat(c('spades', 14), c('hearts', 6), 'hearts')).toBe(true);
    expect(canBeat(c('hearts', 6), c('spades', 14), 'hearts')).toBe(false);
    expect(canBeat(c('hearts', 10), c('hearts', 11), 'hearts')).toBe(true);
    expect(canBeat(c('spades', 8), c('clubs', 14), 'hearts')).toBe(false);
  });

  it('supports Lucky Six relic: any 6 beats non-trump Ace, trump 6 beats trump Ace', () => {
    expect(canBeat(c('spades', 14), c('clubs', 6), 'hearts', true)).toBe(true);
    expect(canBeat(c('hearts', 14), c('clubs', 6), 'hearts', true)).toBe(false);
    expect(canBeat(c('hearts', 14), c('hearts', 6), 'hearts', true)).toBe(true);
    expect(canBeat(c('spades', 14), c('clubs', 6), 'hearts', false)).toBe(false);
  });

  it('validates attack & throw-in limits including frozen cards', () => {
    const card7 = c('spades', 7);
    const card9 = c('clubs', 9);
    expect(canAttackWith(card7, [], 6)).toBe(true);
    expect(canAttackWith(card7, [], 6, card7.id)).toBe(false);

    const table = [{ attack: c('hearts', 7), defense: c('hearts', 9) }];
    expect(canAttackWith(card7, table, 5)).toBe(true);
    expect(canAttackWith(card9, table, 5)).toBe(true);
    expect(canAttackWith(c('diamonds', 10), table, 5)).toBe(false);
    // Cannot exceed defender hand count of unbeaten cards
    expect(canAttackWith(card7, [{ attack: c('hearts', 7) }], 1)).toBe(false);
  });

  it('validates strict Transferable Durak conditions', () => {
    const table1 = [{ attack: c('spades', 8) }];
    expect(canTransferWith(c('clubs', 8), table1, 2)).toBe(true);
    expect(canTransferWith(c('clubs', 8), table1, 1)).toBe(false); // opponent only has 1 card, needs >= 2
    expect(canTransferWith(c('clubs', 9), table1, 5)).toBe(false);
    // Cannot transfer if any card is already beaten
    const beaten = [{ attack: c('spades', 8), defense: c('spades', 10) }];
    expect(canTransferWith(c('clubs', 8), beaten, 5)).toBe(false);
    // Blocked by Transfer Master relic anti-retransfer flag
    expect(canTransferWith(c('clubs', 8), table1, 5, null, true)).toBe(false);
  });

  it('determines first attacker by lowest trump card (player wins ties/no-trump)', () => {
    expect(determineFirstAttacker([c('hearts', 7)], [c('hearts', 6)], 'hearts')).toBe('bot');
    expect(determineFirstAttacker([c('hearts', 6)], [c('hearts', 10)], 'hearts')).toBe('player');
    expect(determineFirstAttacker([c('spades', 10)], [c('clubs', 6)], 'hearts')).toBe('player');
  });
});

describe('Round Engine, Boss Passives & Dirty Tricks', () => {
  it('deals 6 cards each and applies boss & player starting passives', () => {
    const rZina = initRound({
      roundNumber: 2,
      loopNumber: 1,
      ownedTricks: ['peek'],
      ownedRelics: ['trump_magnet', 'spare_sleeve'],
      seed: 101,
    });
    expect(rZina.playerHand).toHaveLength(6);
    expect(rZina.botHand).toHaveLength(6);
    expect(rZina.deck).toHaveLength(24);
    // Player has >= 2 trumps from trump_magnet
    expect(rZina.playerHand.filter((x) => x.suit === rZina.trumpSuit).length).toBeGreaterThanOrEqual(2);
    // Baba Zina has >= 1 high trump (rank >= 11)
    expect(rZina.botHand.some((x) => x.suit === rZina.trumpSuit && x.rank >= 11)).toBe(true);
    // Spare sleeve gives +1 charge (peek base 2 -> 3)
    expect(rZina.trickCharges.peek).toBe(3);
  });

  it('executes attack -> bot defense -> Bito and refills both hands up to 6', () => {
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['peek'],
      ownedRelics: [],
      seed: 12,
    });
    state = {
      ...state,
      attacker: 'player',
      phase: 'player_attack',
      trumpSuit: 'hearts',
      playerHand: [c('spades', 7), c('clubs', 10)],
      botHand: [c('spades', 9), c('diamonds', 11)],
      table: [],
    };

    state = playerAttack(state, 'spades_7', []);
    expect(state.phase).toBe('bot_defend');
    expect(state.table).toHaveLength(1);

    state = botStep(state, []);
    expect(state.table[0].defense?.id).toBe('spades_9');
    expect(state.phase).toBe('player_attack');

    state = playerBito(state, []);
    expect(state.table).toHaveLength(0);
    expect(state.discardCount).toBe(2);
    expect(state.playerHand).toHaveLength(6);
    expect(state.botHand).toHaveLength(6);
    expect(state.attacker).toBe('bot');
  });

  it('handles playerTake immediately without trailing throw-ins', () => {
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['peek'],
      ownedRelics: [],
      seed: 15,
    });
    state = {
      ...state,
      attacker: 'bot',
      phase: 'player_defend',
      playerHand: [c('clubs', 6)],
      botHand: [c('spades', 10)],
      table: [{ attack: c('diamonds', 14) }],
    };

    state = playerTake(state, []);
    expect(state.table).toHaveLength(0);
    expect(state.playerHand).toHaveLength(2);
    expect(state.botHand).toHaveLength(6);
    expect(state.phase).toBe('bot_attack');
  });

  it('supports Transferable Durak UX (instant transfer on 1 card, mode toggle on 2+) and Transfer Master relic', () => {
    let state = initRound({
      roundNumber: 3,
      loopNumber: 1,
      ownedTricks: ['peek'],
      ownedRelics: ['transfer_master'],
      seed: 20,
    });
    state = {
      ...state,
      attacker: 'bot',
      phase: 'player_defend',
      trumpSuit: 'hearts',
      playerHand: [c('clubs', 8), c('diamonds', 10)],
      botHand: [c('spades', 8), c('spades', 12), c('hearts', 9)],
      table: [{ attack: c('diamonds', 8) }],
    };

    // Single valid transfer card -> toggleTransferMode transfers immediately!
    state = toggleTransferMode(state, ['transfer_master']);
    expect(state.attacker).toBe('player');
    expect(state.phase).toBe('bot_defend');
    expect(state.table).toHaveLength(2);
    expect(state.pendingTransferBonus).toBe(50);
    expect(state.antiRetransferActive).toBe(true);

    // Zhora has spades_8, but antiRetransferActive prevents re-transferring back!
    const afterBot = botStep(state, ['transfer_master']);
    expect(afterBot.attacker).toBe('player'); // did NOT transfer back to bot
  });

  it('allows multi-card transfer mode selection when player has 2+ matching cards', () => {
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['peek'],
      ownedRelics: [],
      seed: 21,
    });
    state = {
      ...state,
      attacker: 'bot',
      phase: 'player_defend',
      playerHand: [c('clubs', 8), c('spades', 8)],
      botHand: [c('spades', 12), c('hearts', 9)],
      table: [{ attack: c('diamonds', 8) }],
    };

    state = toggleTransferMode(state, []);
    expect(state.transferMode).toBe(true);
    state = playerDefend(state, 'clubs_8', []);
    expect(state.attacker).toBe('player');
    expect(state.table).toHaveLength(2);
  });

  it('Dirty Trick: Peek succeeds on lucky roll, catches player (+1 penalty card & angry mood) on failed roll, and Distract boosts chance to 92%', () => {
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['distract', 'peek'],
      ownedRelics: [],
      seed: 30,
    });
    state = { ...state, phase: 'player_attack' };

    // Failed peek roll (0.95 >= 0.55) -> caught! Player draws +1 penalty card & seat becomes angry
    const handBefore = state.playerHand.length;
    const caught = useDirtyTrick(state, 'peek', [], 0.95);
    expect(caught.peekActive).toBe(false);
    expect(caught.playerHand.length).toBe(handBefore + 1);
    expect(caught.lastCaughtEventId).toBe(1);

    // Distract first -> seat bends down for 7s -> peek succeeds on 0.85 (< 0.92) revealing 2 cards!
    const now = 1_000_000;
    const distracted = useDirtyTrick(state, 'distract', [], undefined, now);
    const activeSeat = distracted.seats.find((s) => s.seat === distracted.activeSeat);
    expect(activeSeat?.mood).toBe('bent_down');
    expect(activeSeat?.effectEndsAtMs).toBe(now + EFFECT_DURATION_MS);

    const peeked = useDirtyTrick(distracted, 'peek', [], 0.85, now);
    expect(peeked.peekActive).toBe(true);
    expect(peeked.peekCardIds).toHaveLength(2);
    expect(peeked.trickCharges.peek).toBe(1);

    // After 7 seconds pass -> seat recovers automatically!
    const recovered = tickSeatTimers(peeked, now + EFFECT_DURATION_MS + 10);
    const recSeat = recovered.seats.find((s) => s.seat === recovered.activeSeat);
    expect(recSeat?.mood).toBe('normal');
  });

  it('Phase 1 mechanics: 2-way 20₽ coin toss + "Ты чё, конч?!" easter egg, smoke puff buff, prank phone call, Courage Slow-Mo, and Counter-Slap', () => {
    const now = 2_000_000;
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['smoke_puff', 'phone_call', 'peek', 'chapalah'],
      ownedRelics: [],
      seed: 88,
    });
    state = { ...state, phase: 'player_attack', activeSeat: 'center' };

    // 0. Cigarette smoke puff adds +40 Courage (30 -> 70) and 10s Cool Nerves (+20% peek chance)
    const smoked = useDirtyTrick(state, 'smoke_puff', [], undefined, now);
    expect(smoked.courage).toBe(state.courage + 40);
    expect(smoked.coolNervesEndsAtMs).toBeGreaterThan(now);
    expect(smoked.lastSmokeEventId).toBe(1);

    // 1. Prank phone call puts Kolya on phone for 7s
    const called = useDirtyTrick(state, 'phone_call', [], undefined, now);
    expect(called.seats.find((s) => s.seat === 'center')?.mood).toBe('on_phone');

    // 2. Bot tosses 20₽ at player -> player bends down (+20₽) -> player tosses 20₽ RIGHT BACK -> Easter egg!
    const withOffer = {
      ...state,
      botCoinOffer: { seat: 'center' as const, amount: 20 },
      lastBotTossSeat: 'center' as const,
    };
    const bent = respondToBotCoinOffer(withOffer, 'bend');
    expect(bent.chipDelta).toBe(20);
    expect(bent.round.playerBentForBotCoins).toBe(true);

    const backAtHim = tossCoinsAtSeat(bent.round, 20, 80, now);
    expect(backAtHim.easterEgg).toBe(true);
    expect(backAtHim.round.seats.find((s) => s.seat === 'center')?.quip).toContain('конч');

    // 3. Courage Slow-Mo ("Зоркий глаз") activates at 100 Courage
    const slowMo = activateSlowMo({ ...state, courage: 100 }, now);
    expect(slowMo.courage).toBe(0);
    expect(slowMo.slowMoEndsAtMs).toBeGreaterThan(now);

    // 4. Counter-Slap catches peeking bot -> +30 chips, +35 courage, 7s dizzy stars
    const withThreat = {
      ...state,
      botPeekThreat: { seat: 'center' as const, endsAtMs: now + 2500 },
    };
    const caught = catchPeekingBot(withThreat, now);
    expect(caught.botPeekThreat).toBeNull();
    expect(caught.specialChipBonus).toBe(30);
    expect(caught.seats.find((s) => s.seat === 'center')?.mood).toBe('stunned');

    // 5. Vodka shot from 3D glass adds +45 Courage and consumes 1 of 2 shots
    const drunk = drinkVodka(state, now);
    expect(drunk.vodkaShotsLeft).toBe(1);
    expect(drunk.courage).toBe(state.courage + 45);
    expect(drunk.lastDrinkEventId).toBe(1);

    // 6. Distinct 20₽ (bent_down on chair) vs 50₽ (fallen with chair + 3 scattered cards!)
    const bent20 = tossCoinsAtSeat(state, 20, 80, now, 0.1);
    expect(bent20.round.seats[0].mood).toBe('bent_down');

    const fell50 = tossCoinsAtSeat(state, 50, 80, now, 0.1);
    expect(fell50.round.seats[0].mood).toBe('fallen');
    expect(fell50.round.peekCardIds.length).toBeGreaterThanOrEqual(3);

    // 7. Clicking a scattered face-up card: 65% stealth swap vs 35% caught ("Ты чё, охуел?!" + bot slap!)
    const targetCardId = fell50.round.peekCardIds[0];
    const stolenOk = stealScatteredCard(fell50.round, targetCardId, now, 0.2);
    expect(stolenOk.caught).toBe(false);
    expect(stolenOk.round.playerHand.some((x) => x.id === targetCardId)).toBe(true);
    expect(stolenOk.round.lastStealSwapEventId).toBe(1);

    const stolenCaught = stealScatteredCard(fell50.round, targetCardId, now, 0.9);
    expect(stolenCaught.caught).toBe(true);
    expect(stolenCaught.round.lastBotSlapEventId).toBe(1);
    expect(stolenCaught.round.seats[0].mood).toBe('angry');
    expect(stolenCaught.round.seats[0].quip).toContain('охуел');
  });

  it('Dirty Trick: Ballast discards weakest card and draws replacement', () => {
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['ballast'],
      ownedRelics: [],
      seed: 31,
    });
    state = {
      ...state,
      phase: 'player_attack',
      trumpSuit: 'hearts',
      playerHand: [c('spades', 6), c('hearts', 14)],
    };
    const deckBefore = state.deck.length;
    state = useDirtyTrick(state, 'ballast', []);
    expect(state.deck.length).toBe(deckBefore - 1);
    expect(state.playerHand.some((x) => x.id === 'spades_6')).toBe(false);
    expect(state.playerHand).toHaveLength(2);
    expect(state.discardCount).toBe(1);
  });

  it('Dirty Trick: Snowdrift can be activated anytime during defense and blocks bot throw-in', () => {
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['snowdrift'],
      ownedRelics: [],
      seed: 32,
    });
    state = {
      ...state,
      attacker: 'bot',
      phase: 'player_defend',
      trumpSuit: 'hearts',
      playerHand: [c('spades', 10), c('clubs', 7)],
      botHand: [c('clubs', 8), c('diamonds', 10)], // bot WOULD throw in 10
      table: [{ attack: c('spades', 8) }],
    };

    state = useDirtyTrick(state, 'snowdrift', []);
    expect(state.snowdriftActive).toBe(true);

    // Now player beats spades_8 with spades_10 -> instant Bito without bot throw-in!
    state = playerDefend(state, 'spades_10', []);
    expect(state.table).toHaveLength(0);
    expect(state.attacker).toBe('player');
    expect(state.phase).toBe('player_attack');
  });

  it('Dirty Trick: Chapalah stuns opponent (7s stars, cap flies off, blocks throw-ins) WITHOUT erasing table cards', () => {
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['chapalah'],
      ownedRelics: [],
      seed: 33,
    });
    state = {
      ...state,
      attacker: 'bot',
      phase: 'player_defend',
      table: [{ attack: c('hearts', 14) }],
    };

    state = useDirtyTrick(state, 'chapalah', []);
    expect(state.table).toHaveLength(1); // Cards stay on table — fair Durak rules!
    expect(state.snowdriftActive).toBe(true); // Stunned opponent cannot throw in extra cards
    expect(state.trickCharges.chapalah).toBe(1);
    const slappedSeat = state.seats.find((s) => s.seat === state.activeSeat);
    expect(slappedSeat?.hatLost).toBe(true);
    expect(slappedSeat?.mood).toBe('stunned');
  });

  it('Dirty Trick: Marked Trump creates unique marked Trump King and blocks self-nerf', () => {
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['marked_trump'],
      ownedRelics: [],
      seed: 34,
    });
    state = {
      ...state,
      phase: 'player_attack',
      trumpSuit: 'diamonds',
      playerHand: [c('clubs', 6), c('diamonds', 13)],
    };

    state = useDirtyTrick(state, 'marked_trump', []);
    const marked = state.playerHand.find((x) => x.isMarked);
    expect(marked).toBeDefined();
    expect(marked?.suit).toBe('diamonds');
    expect(marked?.rank).toBe(13);
    expect(marked?.id).not.toBe('diamonds_13'); // unique ID!

    // Now hand only has two Trump Kings -> cannot self-nerf!
    state = { ...state, trickCharges: { marked_trump: 1 } };
    expect(canUseTrick(state, 'marked_trump').ok).toBe(false);
  });

  it('Dirty Trick: Swap exchanges player weakest card for bot strongest card', () => {
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['swap'],
      ownedRelics: [],
      seed: 35,
    });
    state = {
      ...state,
      phase: 'player_attack',
      trumpSuit: 'hearts',
      playerHand: [c('clubs', 6), c('spades', 10)],
      botHand: [c('diamonds', 7), c('hearts', 14)],
    };

    state = useDirtyTrick(state, 'swap', [], 0.1);
    expect(state.playerHand.some((x) => x.id === 'hearts_14')).toBe(true);
    expect(state.botHand.some((x) => x.id === 'clubs_6')).toBe(true);
  });

  it('Ded Shuler freeze triggers on turn >= 3 with >= 2 player cards, but NEVER softlocks 1-card hand', () => {
    let state = initRound({
      roundNumber: 5,
      loopNumber: 1,
      ownedTricks: ['peek'],
      ownedRelics: [],
      seed: 40,
    });
    // Only 1 card in player hand and deck empty -> must NOT freeze
    state = {
      ...state,
      turnNumber: 4,
      deck: [],
      attacker: 'player',
      phase: 'player_attack',
      playerHand: [c('spades', 9)],
      botHand: [c('spades', 10)],
      table: [{ attack: c('clubs', 7), defense: c('clubs', 8) }],
    };
    const afterSafe = playerBito(state, []);
    expect(afterSafe.frozenPlayerCardId).toBeNull();

    // With 2 cards in hand -> freezes strongest card
    let state2: RoundState = {
      ...state,
      playerHand: [c('spades', 9), c('hearts', 14)],
      trumpSuit: 'hearts',
    };
    const afterFreeze = playerBito(state2, []);
    expect(afterFreeze.frozenPlayerCardId).toBe('hearts_14');
    expect(afterFreeze.dedPassiveUsed).toBe(true);
  });
});

describe('Economy, Shop & Rewarded Video Monetization', () => {
  it('guarantees Round 1 win awards 150 chips and shop has >= 2 affordable items <= 130', () => {
    let run = startNewRun(undefined, 50);
    // Simulate Round 1 win
    run = {
      ...run,
      round: checkWinner(
        { ...run.round!, deck: [], playerHand: [], botHand: [c('clubs', 6)] },
        run.ownedRelics
      ),
    };
    expect(run.round?.phase).toBe('round_won');
    expect(run.round?.earnedChips).toBe(150);

    const shopRun = proceedAfterRoundWin(run, 51);
    expect(shopRun.screen).toBe('shop');
    expect(shopRun.chips).toBe(210); // 60 starting pocket money + 150 Round 1 reward
    expect(shopRun.shopOffers.length).toBeGreaterThanOrEqual(2);
    const affordable = shopRun.shopOffers.filter((o) => o.price <= 130);
    expect(affordable.length).toBeGreaterThanOrEqual(2);

    // Player can buy an affordable item without watching any ad
    const idx = shopRun.shopOffers.findIndex((o) => o.price <= 130);
    const bought = buyShopOffer(shopRun, idx);
    expect(bought.chips).toBe(210 - shopRun.shopOffers[idx].price);
    expect(bought.shopOffers[idx].purchased).toBe(true);
  });

  it('hides tricks from shop once player reaches 4/4 tricks cap', () => {
    const offers = generateShopOffers(
      ['peek', 'ballast', 'snowdrift', 'chapalah'],
      [],
      3,
      1,
      60
    );
    expect(offers.every((o) => o.kind === 'relic')).toBe(true);
  });

  it('Rewarded x2 chips doubles reward once and ignores duplicate claims', () => {
    let run = startNewRun(undefined, 61);
    run = {
      ...run,
      round: { ...run.round!, phase: 'round_won', earnedChips: 150, x2ClaimedThisRound: false },
    };
    const doubled = claimX2RoundChips(run);
    expect(doubled.round?.earnedChips).toBe(300);
    expect(doubled.round?.x2ClaimedThisRound).toBe(true);
    const doubledAgain = claimX2RoundChips(doubled);
    expect(doubledAgain.round?.earnedChips).toBe(300);
  });

  it('Rewarded Rematch restarts round with +1 non-stacking bonus charge and max 1 per round', () => {
    let run = startNewRun(undefined, 62);
    run = {
      ...run,
      round: {
        ...run.round!,
        phase: 'round_lost',
        pendingTransferBonus: 100, // lost round -> must NOT be kept!
        rematchUsedThisRound: false,
      },
    };
    const rematched = applyRewardedRematch(run, 63);
    expect(rematched.round?.phase).not.toBe('round_lost');
    expect(rematched.round?.rematchUsedThisRound).toBe(true);
    expect(rematched.round?.trickCharges.peek).toBe(3); // base 2 + 1 rematch bonus
    expect(rematched.round?.pendingTransferBonus).toBe(0); // anti-farm!

    // Second rematch in same round is blocked
    const lostAgain = { ...rematched, round: { ...rematched.round!, phase: 'round_lost' as const } };
    const blocked = applyRewardedRematch(lostAgain, 64);
    expect(blocked.round?.phase).toBe('round_lost');
  });

  it('Rewarded Emergency Charge restores +1 charge once per round when empty', () => {
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['peek'],
      ownedRelics: [],
      seed: 65,
    });
    state = { ...state, trickCharges: { peek: 0 } };
    const refilled = applyEmergencyCharge(state, 'peek');
    expect(refilled.trickCharges.peek).toBe(1);
    expect(refilled.emergencyAdUsed).toBe(true);
    // Second call ignored
    const again = applyEmergencyCharge({ ...refilled, trickCharges: { peek: 0 } }, 'peek');
    expect(again.trickCharges.peek).toBe(0);
  });

  it('Rewarded Shop Reroll adds +60 chips and refreshes offers once per shop visit', () => {
    let run = startNewRun(undefined, 66);
    run = {
      ...run,
      round: { ...run.round!, phase: 'round_won', earnedChips: 150 },
    };
    const shop = proceedAfterRoundWin(run, 67);
    const rerolled = applyShopRewardedReroll(shop, 68);
    expect(rerolled.chips).toBe(270); // 60 start + 150 win + 60 reroll
    expect(rerolled.shopRerollAdUsed).toBe(true);
    // Second call ignored
    const again = applyShopRewardedReroll(rerolled, 69);
    expect(again.chips).toBe(270);
  });

  it('AdService enforces First Session Rule and 120s interstitial cooldown', async () => {
    const svc = new AdService();
    expect(svc.canShowInterstitial(0, 1000)).toBe(false);
    expect(svc.canShowInterstitial(1, 1000)).toBe(false); // Never after Round 1!
    expect(svc.canShowInterstitial(2, 1000)).toBe(true);

    const res = await svc.maybeShowInterstitial(2, 1000);
    expect(res?.completed).toBe(true);
    // Within 120s cooldown -> blocked
    expect(svc.canShowInterstitial(4, 60_000)).toBe(false);
    // After 120s cooldown -> allowed on even completed rounds
    expect(svc.canShowInterstitial(4, 130_000)).toBe(true);
    expect(svc.canShowInterstitial(3, 130_000)).toBe(false);
  });

  it('supports unlocking, buying, and equipping Card Back Skins via chips or Rewarded Ad', () => {
    let run = startNewRun(undefined, 70);
    run = { ...run, chips: 150 };
    expect(run.selectedSkin).toBe('classic');
    expect(run.unlockedSkins).toEqual(['classic']);

    // Buy Dragon skin (120 chips)
    const bought = buyCardSkin(run, 'dragon');
    expect(bought.chips).toBe(30);
    expect(bought.unlockedSkins).toContain('dragon');
    expect(bought.selectedSkin).toBe('dragon');

    // Unlock Frost skin via Rewarded Ad (free!)
    const adUnlocked = unlockCardSkinByAd(bought, 'frost');
    expect(adUnlocked.chips).toBe(30);
    expect(adUnlocked.unlockedSkins).toContain('frost');
    expect(adUnlocked.selectedSkin).toBe('frost');

    // Equip Classic again
    const equipped = selectCardSkin(adUnlocked, 'classic');
    expect(equipped.selectedSkin).toBe('classic');
  });

  it('completes full simulated rounds cleanly without infinite loops or crashes', () => {
    let state = initRound({
      roundNumber: 1,
      loopNumber: 1,
      ownedTricks: ['peek'],
      ownedRelics: [],
      seed: 777,
    });
    let steps = 0;
    while (state.phase !== 'round_won' && state.phase !== 'round_lost' && steps < 400) {
      steps++;
      if (state.phase === 'bot_attack' || state.phase === 'bot_defend') {
        state = botStep(state, []);
      } else if (state.phase === 'player_attack') {
        const playable = state.playerHand.find((card) =>
          canAttackWith(card, state.table, state.botHand.length, state.frozenPlayerCardId)
        );
        if (state.table.length > 0 && !playable) {
          state = playerBito(state, []);
        } else if (playable) {
          state = playerAttack(state, playable.id, []);
        } else {
          state = playerBito(state, []);
        }
      } else if (state.phase === 'player_defend') {
        const defender = state.playerHand.find((card) =>
          state.table.some((p) => !p.defense && canBeat(p.attack, card, state.trumpSuit))
        );
        if (defender) {
          state = playerDefend(state, defender.id, []);
        } else {
          state = playerTake(state, []);
        }
      }
    }
    expect(['round_won', 'round_lost']).toContain(state.phase);
    expect(steps).toBeLessThan(400);
  });
});
