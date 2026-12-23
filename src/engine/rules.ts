import { RANKS, SUITS } from './catalog';
import { Card, Rank, RelicId, Suit, TablePair } from './types';

/** Deterministic PRNG (Mulberry32) for seeded unit tests; falls back to Math.random when seed omitted */
export function createRng(seed?: number): () => number {
  if (seed === undefined) return Math.random;
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ id: `${suit}_${rank}`, suit, rank });
    }
  }
  return deck;
}

/** Fair Fisher-Yates shuffle */
export function shuffleDeck(cards: Card[], rng: () => number = Math.random): Card[] {
  const arr = [...cards];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Numeric strength of a card for sorting / weakest / strongest checks */
export function cardStrength(card: Card, trumpSuit: Suit): number {
  return card.rank + (card.suit === trumpSuit ? 20 : 0);
}

export function sortHand(hand: Card[], trumpSuit: Suit): Card[] {
  return [...hand].sort((a, b) => {
    const sa = cardStrength(a, trumpSuit);
    const sb = cardStrength(b, trumpSuit);
    if (sa !== sb) return sa - sb;
    return a.suit.localeCompare(b.suit);
  });
}

export function findWeakestCard(hand: Card[], trumpSuit: Suit): Card | null {
  if (hand.length === 0) return null;
  return sortHand(hand, trumpSuit)[0];
}

export function findStrongestCard(hand: Card[], trumpSuit: Suit): Card | null {
  if (hand.length === 0) return null;
  const sorted = sortHand(hand, trumpSuit);
  return sorted[sorted.length - 1];
}

/**
 * Checks if `defenseCard` can legally beat `attackCard`.
 * Supports the "Шестёрка на удачу" relic when `defenderHasLuckySix` is true:
 *   - Any 6 beats a non-trump Ace
 *   - A trump 6 beats even a trump Ace
 */
export function canBeat(
  attackCard: Card,
  defenseCard: Card,
  trumpSuit: Suit,
  defenderHasLuckySix = false
): boolean {
  // Mirror special card beats any non-trump card regardless of suit!
  if (defenseCard.special === 'mirror' && attackCard.suit !== trumpSuit) {
    return true;
  }

  if (defenderHasLuckySix && attackCard.rank === 14 && defenseCard.rank === 6) {
    if (attackCard.suit !== trumpSuit) return true;
    if (defenseCard.suit === trumpSuit) return true;
  }

  if (defenseCard.suit === attackCard.suit) {
    return defenseCard.rank > attackCard.rank;
  }
  return defenseCard.suit === trumpSuit && attackCard.suit !== trumpSuit;
}

export function getTableRanks(table: TablePair[]): Set<Rank> {
  const ranks = new Set<Rank>();
  for (const pair of table) {
    ranks.add(pair.attack.rank);
    if (pair.defense) ranks.add(pair.defense.rank);
  }
  return ranks;
}

export function getUnbeatenIndices(table: TablePair[]): number[] {
  const indices: number[] = [];
  for (let i = 0; i < table.length; i++) {
    if (!table[i].defense) indices.push(i);
  }
  return indices;
}

export function canAttackWith(
  card: Card,
  table: TablePair[],
  defenderHandCount: number,
  frozenCardId: string | null = null
): boolean {
  if (frozenCardId && card.id === frozenCardId) return false;
  if (table.length >= 6) return false;
  const unbeatenCount = getUnbeatenIndices(table).length;
  if (unbeatenCount >= defenderHandCount) return false;
  if (table.length === 0) return true;
  return getTableRanks(table).has(card.rank);
}

/**
 * Strict Transferable Durak (Переводной Дурак) rule:
 * - At least 1 card on table, < 6 cards on table
 * - ALL cards on table are unbeaten
 * - All cards on table share the same rank
 * - Card matches that rank (and is not frozen)
 * - Opponent has enough cards to defend all cards after transfer (`opponentHandCount >= table.length + 1`)
 */
export function canTransferWith(
  card: Card,
  table: TablePair[],
  opponentHandCount: number,
  frozenCardId: string | null = null,
  blockedByRelic = false
): boolean {
  if (blockedByRelic) return false;
  if (frozenCardId && card.id === frozenCardId) return false;
  if (table.length === 0 || table.length >= 6) return false;
  if (opponentHandCount < table.length + 1) return false;
  if (table.some((p) => p.defense !== undefined)) return false;
  const rank = table[0].attack.rank;
  if (table.some((p) => p.attack.rank !== rank)) return false;
  return card.rank === rank;
}

export function getValidDefenseTargets(
  card: Card,
  table: TablePair[],
  trumpSuit: Suit,
  defenderHasLuckySix = false,
  frozenCardId: string | null = null
): number[] {
  if (frozenCardId && card.id === frozenCardId) return [];
  const targets: number[] = [];
  for (let i = 0; i < table.length; i++) {
    if (!table[i].defense && canBeat(table[i].attack, card, trumpSuit, defenderHasLuckySix)) {
      targets.push(i);
    }
  }
  return targets;
}

export function hasRelic(relics: RelicId[], id: RelicId): boolean {
  return relics.includes(id);
}

/** Determines first attacker: holder of lowest trump card, or player if neither holds a trump */
export function determineFirstAttacker(
  playerHand: Card[],
  botHand: Card[],
  trumpSuit: Suit
): 'player' | 'bot' {
  const pTrumps = playerHand.filter((c) => c.suit === trumpSuit).sort((a, b) => a.rank - b.rank);
  const bTrumps = botHand.filter((c) => c.suit === trumpSuit).sort((a, b) => a.rank - b.rank);
  if (pTrumps.length === 0 && bTrumps.length === 0) return 'player';
  if (pTrumps.length > 0 && bTrumps.length === 0) return 'player';
  if (bTrumps.length > 0 && pTrumps.length === 0) return 'bot';
  return pTrumps[0].rank <= bTrumps[0].rank ? 'player' : 'bot';
}
