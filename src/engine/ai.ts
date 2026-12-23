import {
  canAttackWith,
  canBeat,
  canTransferWith,
  cardStrength,
  getUnbeatenIndices,
  sortHand,
} from './rules';
import { BossConfig, Card, Suit, TablePair } from './types';

/**
 * Honest Bot AI — inspects ONLY botHand, table, trumpSuit, deckSize, and playerHandCount.
 * Never peeks at the player's actual cards.
 */
export function chooseBotAttack(
  botHand: Card[],
  table: TablePair[],
  trumpSuit: Suit,
  playerHandCount: number,
  deckSize: number,
  boss: BossConfig
): Card | null {
  const valid = botHand.filter((c) => canAttackWith(c, table, playerHandCount));
  if (valid.length === 0) return null;

  const sorted = sortHand(valid, trumpSuit);

  if (table.length === 0) {
    // Opening attack: smarter bosses prefer leading with a pair of low non-trumps
    if (boss.aggression >= 0.6) {
      const rankCounts = new Map<number, number>();
      for (const c of botHand) {
        if (c.suit !== trumpSuit) {
          rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
        }
      }
      const pairCard = sorted.find(
        (c) => c.suit !== trumpSuit && (rankCounts.get(c.rank) ?? 0) >= 2 && c.rank <= 11
      );
      if (pairCard) return pairCard;
    }
    return sorted[0];
  }

  // Throw-in decision:
  // Always throw in non-trumps (or low non-trumps on early bosses).
  const nonTrumps = sorted.filter((c) => c.suit !== trumpSuit);
  if (nonTrumps.length > 0) {
    // Early bosses hold onto high non-trump Aces/Kings if deck still large
    if (deckSize > 10 && boss.aggression < 0.5 && nonTrumps[0].rank >= 13) {
      return null;
    }
    return nonTrumps[0];
  }

  // Only trumps match: throw in during endgame (deck empty or very small) or aggressive boss with low trump
  if (deckSize === 0) {
    return sorted[0];
  }
  if (deckSize <= 4 && boss.aggression >= 0.65 && sorted[0].rank <= 10) {
    return sorted[0];
  }
  return null;
}

export function chooseBotTransfer(
  botHand: Card[],
  table: TablePair[],
  trumpSuit: Suit,
  playerHandCount: number,
  boss: BossConfig,
  antiRetransferActive: boolean
): Card | null {
  if (!boss.canTransfer || antiRetransferActive) return null;
  const candidates = botHand.filter((c) =>
    canTransferWith(c, table, playerHandCount, null, antiRetransferActive)
  );
  if (candidates.length === 0) return null;
  // Prefer transferring with non-trump cards so bot keeps its trumps
  const nonTrumps = sortHand(
    candidates.filter((c) => c.suit !== trumpSuit),
    trumpSuit
  );
  if (nonTrumps.length > 0) return nonTrumps[0];
  // Aggressive bosses can even transfer with a low trump if facing 2+ cards
  if (boss.aggression >= 0.8 && table.length >= 2) {
    const lowTrump = sortHand(candidates, trumpSuit)[0];
    if (lowTrump.rank <= 9) return lowTrump;
  }
  return null;
}

export function chooseBotDefense(
  botHand: Card[],
  table: TablePair[],
  trumpSuit: Suit,
  deckSize: number,
  boss: BossConfig
): { card: Card; targetIndex: number } | null {
  const unbeaten = getUnbeatenIndices(table);
  if (unbeaten.length === 0) return null;

  const targetIndex = unbeaten[0];
  const attackCard = table[targetIndex].attack;

  const valid = sortHand(
    botHand.filter((c) => canBeat(attackCard, c, trumpSuit, false)),
    trumpSuit
  );
  if (valid.length === 0) return null;

  const chosen = valid[0];

  // Strategic take: if deck still has many cards, table already has >= 3 cards,
  // and bot would have to burn a high trump (Q/K/A), sometimes prefer taking
  if (
    deckSize > 12 &&
    table.length >= 3 &&
    chosen.suit === trumpSuit &&
    chosen.rank >= 12 &&
    boss.aggression < 0.75 &&
    cardStrength(chosen, trumpSuit) >= 32
  ) {
    return null;
  }

  return { card: chosen, targetIndex };
}
