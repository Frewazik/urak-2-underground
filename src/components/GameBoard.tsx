import React from 'react';
import { isRedSuit, SUIT_NAME_RU, SUIT_SYMBOL, TRICK_MAP } from '../engine/catalog';
import { canUseTrick, getTrickSuccessChance } from '../engine/roundEngine';
import {
  canAttackWith,
  canTransferWith,
  getUnbeatenIndices,
  getValidDefenseTargets,
  hasRelic,
} from '../engine/rules';
import { Card, CardSkinId, RelicId, RoundState, SeatPosition, TrickId } from '../engine/types';
import { TrickIcon } from './Icons';
import { PlayingCard } from './PlayingCard';
import { Table3DCanvas } from './Table3DCanvas';

export type CameraAction =
  | 'idle'
  | 'lean_left'
  | 'lean_center'
  | 'lean_right'
  | 'slap_left'
  | 'slap_center'
  | 'slap_right'
  | 'bend_down';

interface GameBoardProps {
  round: RoundState;
  playerChips: number;
  ownedTricks: TrickId[];
  ownedRelics: RelicId[];
  selectedSkin: CardSkinId;
  slapVfxSeat: SeatPosition | null;
  cameraAction: CameraAction;
  propsBounce: boolean;
  impatient: boolean;
  nowMs: number;
  onSelectSeat: (seat: SeatPosition) => void;
  onPlayCard: (cardId: string) => void;
  onSelectTarget: (pairIdx: number) => void;
  onBito: () => void;
  onTake: () => void;
  onToggleTransfer: () => void;
  onUseTrick: (trickId: TrickId) => void;
  onTossCoins: (amount: 0 | 20 | 50) => void;
  onRespondBotCoins: (choice: 'bend' | 'kick_back') => void;
  onCatchPeekingBot: () => void;
  onActivateSlowMo: () => void;
  onToggleBaitLean: () => void;
  onDrinkVodka: () => void;
  onStealScatteredCard: (cardId: string) => void;
}

function getMoodLabel(mood: string, remSec: number): string {
  const s = remSec > 0 ? ` ${remSec}с` : '';
  switch (mood) {
    case 'fallen':
      return `💥 УПАЛ СО СТУЛА${s}!`;
    case 'bent_down':
      return `🪙 НАГНУЛСЯ${s}`;
    case 'on_phone':
      return `📞 «АЛЛО?!»${s}`;
    case 'stunned':
      return `⭐ ЗВЁЗДОЧКИ${s}`;
    case 'angry':
      return '💢 ЗЛОЙ · 30%';
    case 'peeking':
      return '👀 ЛЕЗЕТ В КАРТЫ!';
    default:
      return 'СМОТРИТ · 55%';
  }
}

export const GameBoard: React.FC<GameBoardProps> = ({
  round,
  playerChips,
  ownedTricks,
  ownedRelics,
  selectedSkin,
  slapVfxSeat,
  cameraAction,
  impatient,
  nowMs,
  onSelectSeat,
  onPlayCard,
  onSelectTarget,
  onBito,
  onTake,
  onToggleTransfer,
  onUseTrick,
  onTossCoins,
  onRespondBotCoins,
  onCatchPeekingBot,
  onActivateSlowMo,
  onToggleBaitLean,
  onDrinkVodka,
  onStealScatteredCard,
}) => {
  const unbeatenIndices = getUnbeatenIndices(round.table);
  const luckySix = hasRelic(ownedRelics, 'lucky_six');

  const isPlayerAttack = round.phase === 'player_attack';
  const isPlayerDefend = round.phase === 'player_defend';
  const isPlayerTurn = isPlayerAttack || isPlayerDefend;
  const slowMoActive = round.slowMoEndsAtMs > nowMs;
  const slowMoSec = slowMoActive ? Math.ceil((round.slowMoEndsAtMs - nowMs) / 1000) : 0;
  const coolNervesActive = round.coolNervesEndsAtMs > nowMs;
  const coolNervesSec = coolNervesActive
    ? Math.ceil((round.coolNervesEndsAtMs - nowMs) / 1000)
    : 0;

  const canPressBito =
    isPlayerAttack && round.table.length > 0 && unbeatenIndices.length === 0;
  const canPressTake = isPlayerDefend && round.table.length > 0;

  const transferCards = isPlayerDefend
    ? round.playerHand.filter((c) =>
        canTransferWith(c, round.table, round.botHand.length, round.frozenPlayerCardId, false)
      )
    : [];
  const canPressTransfer = isPlayerDefend && transferCards.length > 0;

  const activeSeatObj =
    round.seats.find((s) => s.seat === round.activeSeat) ?? round.seats[0];

  const isCardPlayable = (card: Card): boolean => {
    if (isPlayerAttack) {
      return canAttackWith(card, round.table, round.botHand.length, round.frozenPlayerCardId);
    }
    if (isPlayerDefend) {
      if (round.transferMode) {
        return canTransferWith(card, round.table, round.botHand.length, round.frozenPlayerCardId, false);
      }
      return (
        getValidDefenseTargets(
          card,
          round.table,
          round.trumpSuit,
          luckySix,
          round.frozenPlayerCardId
        ).length > 0
      );
    }
    return false;
  };

  let statusText = `${activeSeatObj.name} думает...`;
  if (slowMoActive) {
    statusText = `👁 ЗОРКИЙ ГЛАЗ (${slowMoSec}с): слоу-мо — подсмотри 4 карты (96%)!`;
  } else if (isPlayerAttack) {
    statusText =
      round.table.length === 0
        ? 'Твой ход: кидай карту на 3D-стол или проверни фокус!'
        : 'Подкидывай, вмажь соседу или жми «Бито»';
  } else if (isPlayerDefend) {
    statusText = round.transferMode
      ? 'Выбери фиолетовую карту для перевода'
      : canPressTransfer
        ? 'Отбейся, нажми «Перевести» или «ВМАЗАТЬ!»'
        : 'Отбейся, нажми «Беру» или «ВМАЗАТЬ!»';
  }

  const splitRows = round.playerHand.length > 8;
  const handRows: Card[][] = splitRows
    ? [
        round.playerHand.slice(0, Math.ceil(round.playerHand.length / 2)),
        round.playerHand.slice(Math.ceil(round.playerHand.length / 2)),
      ]
    : [round.playerHand];

  const trumpColor = isRedSuit(round.trumpSuit) ? '#f87171' : '#e2e8f0';

  return (
    <div
      className={`fp-3d-viewport ${slowMoActive ? 'slowmo-active' : ''}`}
      data-testid="game-board"
    >
      {/* FULL-SCREEN REAL 3D THREE.JS WEBGL CARD TABLE & SEATED CHARACTERS */}
      <Table3DCanvas
        round={round}
        selectedSkin={selectedSkin}
        cameraAction={cameraAction}
        impatient={impatient}
        onSelectSeat={onSelectSeat}
        onSelectTarget={onSelectTarget}
        onDrinkVodka={onDrinkVodka}
        onSmokeCigarette={() => onUseTrick('smoke_puff')}
        onStealScatteredCard={onStealScatteredCard}
      />

      {/* COMPACT DIEGETIC OVERLAY: SEAT SELECTOR CHIPS AT TOP (CLICK 3D CHARS OR PILLS) */}
      <div className="hud-3d-top-strip">
        <div className="seat-pills-row">
          {round.seats.map((seat) => {
            const isTargeted = seat.seat === round.activeSeat;
            const remSec =
              seat.effectEndsAtMs > nowMs
                ? Math.ceil((seat.effectEndsAtMs - nowMs) / 1000)
                : 0;
            return (
              <button
                key={seat.seat}
                className={`seat-pill-btn ${isTargeted ? 'active' : ''} mood-${seat.mood}`}
                data-testid={`seat-${seat.seat}`}
                onClick={() => onSelectSeat(seat.seat)}
              >
                <span>{isTargeted ? '🎯 ' : ''}{seat.name}</span>
                <span className="seat-pill-mood">{getMoodLabel(seat.mood, remSec)}</span>
              </button>
            );
          })}
        </div>

        <div className="hud-3d-info-bar">
          <span className="deck-pill">
            Колода: <strong>{round.deck.length}</strong> · Козырь:{' '}
            <strong style={{ color: trumpColor }}>
              {SUIT_SYMBOL[round.trumpSuit]} {SUIT_NAME_RU[round.trumpSuit]}
            </strong>{' '}
            · У врага: <strong>{round.botHand.length}</strong>
          </span>
          <span className="status-pill-3d" data-testid="status-pill">
            {coolNervesActive ? `🚬 Хладнокровие (${coolNervesSec}с · +20% подсмотр) · ` : ''}
            {activeSeatObj.mood === 'fallen'
              ? '🃏 Коля упал! Кликни по рассыпанной 3D-карте, чтобы подменить!'
              : statusText}
          </span>
        </div>
      </div>

      {/* LIVE SUBTITLE BAR (what the character is currently speaking via voice acting!) */}
      {activeSeatObj.quip && (
        <div className="voice-subtitle-bar" data-testid="boss-quip">
          <strong>{activeSeatObj.name}:</strong> «{activeSeatObj.quip}»
        </div>
      )}

      {/* COUNTER-SLAP POPUP WHEN A 3D BOT STRETCHES NECK TO PEEK YOUR CARDS! */}
      {round.botPeekThreat && (
        <button
          className="fp-3d-counter-slap"
          data-testid="counter-slap-btn"
          onClick={onCatchPeekingBot}
        >
          👋 ПОЙМАЛ! ДАТЬ ЧАПАЛАХ (+30 ₽)
        </button>
      )}

      {/* BЭЙМ!! IMPACT FLASH ON 3D SLAP */}
      {slapVfxSeat && (
        <div className="fp-3d-bam-flash" data-testid="chapalah-vfx">
          БЭЙМ!!
        </div>
      )}

      {/* BOT COIN TOSS PROMPT (Two-way 20₽ coin toss!) */}
      {round.botCoinOffer && (
        <div className="bot-coin-offer-bar fp-3d-coin-offer" data-testid="bot-coin-offer">
          <span>🪙 Сосед кинул тебе {round.botCoinOffer.amount} ₽ на пол!</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="action-btn reward"
              style={{ padding: '5px 12px', fontSize: 12 }}
              data-testid="bot-coin-bend-btn"
              onClick={() => onRespondBotCoins('bend')}
            >
              Нагнуться (+{round.botCoinOffer.amount} ₽)
            </button>
            <button
              className="action-btn secondary"
              style={{ padding: '5px 10px', fontSize: 12 }}
              data-testid="bot-coin-kick-btn"
              onClick={() => onRespondBotCoins('kick_back')}
            >
              Пнуть обратно
            </button>
          </div>
        </div>
      )}

      {/* FLOATING RIGHT-SIDE ACTION CONTROLS (Bito / Take / Transfer / Courage Slow-Mo) */}
      <div className="hud-3d-right-actions">
        {isPlayerAttack && (
          <button
            className="action-btn bito"
            disabled={!canPressBito}
            data-testid="btn-bito"
            onClick={onBito}
          >
            Бито ✓
          </button>
        )}

        {isPlayerDefend && (
          <>
            <button
              className="action-btn take"
              disabled={!canPressTake}
              data-testid="btn-take"
              onClick={onTake}
            >
              Беру ↓
            </button>

            {canPressTransfer && (
              <button
                className={`action-btn transfer ${round.transferMode ? 'active' : ''}`}
                data-testid="btn-transfer"
                onClick={onToggleTransfer}
              >
                {round.transferMode ? 'Отмена' : 'Перевести ⇄'}
              </button>
            )}
          </>
        )}

        <button
          className={`courage-btn ${round.courage >= 100 ? 'ready' : ''}`}
          disabled={round.courage < 100 || !isPlayerTurn}
          data-testid="btn-slowmo"
          onClick={onActivateSlowMo}
          title="Копится за отбой, переводы и чапалах. На 100% включает слоу-мо «Зоркий глаз»!"
        >
          <span>👁 Зоркий глаз</span>
          <div className="courage-bar">
            <div className="courage-fill" style={{ width: `${round.courage}%` }} />
          </div>
          <span className="courage-pct">{round.courage}%</span>
        </button>
      </div>

      {/* BOTTOM FIRST-PERSON HAND & EVERYDAY TRICKS BAR */}
      <div className="hud-3d-bottom">
        <div className="tricks-bar" data-testid="tricks-bar">
          {playerChips >= 20 ? (
            <button
              className="trick-btn"
              disabled={!isPlayerTurn}
              data-testid="btn-toss-20"
              onClick={() => onTossCoins(20)}
              title={`Кинуть 20 ₽ (${activeSeatObj.name}: ${activeSeatObj.greed20}% потянуться и грохнуться со стула!)`}
            >
              <span>🪙 Кинуть 20 ₽</span>
              <span className="trick-chance">{activeSeatObj.greed20}%</span>
            </button>
          ) : (
            <button
              className="trick-btn"
              disabled={!isPlayerTurn}
              data-testid="btn-toss-0"
              onClick={() => onTossCoins(0)}
            >
              <span>🔥 Зажигалка</span>
              <span className="trick-chance">75%</span>
            </button>
          )}

          {playerChips >= 50 && (
            <button
              className="trick-btn"
              disabled={!isPlayerTurn}
              data-testid="btn-toss-50"
              onClick={() => onTossCoins(50)}
              title={`Кинуть 50 ₽ (${activeSeatObj.name}: ${activeSeatObj.greed50}% грохнуться со стула и рассыпать карты!)`}
            >
              <span>💵 Кинуть 50 ₽</span>
              <span className="trick-chance high">{activeSeatObj.greed50}%</span>
            </button>
          )}

          <button
            className={`trick-btn ${cameraAction.startsWith('lean_') ? 'active-lean' : ''}`}
            disabled={!isPlayerTurn}
            data-testid="btn-lean-bait"
            onClick={onToggleBaitLean}
          >
            <span>👀 Выглянуть</span>
          </button>

          {ownedTricks
            .filter((tid) => tid !== 'smoke_puff')
            .map((tid) => {
            const cfg = TRICK_MAP[tid];
            const charges = round.trickCharges[tid] ?? 0;
            const check = canUseTrick(round, tid);
            const chance = getTrickSuccessChance(round, tid, nowMs);
            const showChance = tid === 'peek' || tid === 'swap';

            return (
              <button
                key={tid}
                className={`trick-btn ${tid === 'chapalah' ? 'trick-slap-btn' : ''}`}
                disabled={!check.ok}
                title={check.ok ? cfg.shortDesc : `${cfg.shortDesc} (${check.reason})`}
                data-testid={`trick-btn-${tid}`}
                onClick={() => onUseTrick(tid)}
              >
                <TrickIcon id={tid} size={20} />
                <span>{cfg.name}</span>
                {showChance && (
                  <span className={`trick-chance ${chance >= 85 ? 'high' : chance <= 35 ? 'low' : ''}`}>
                    {chance}%
                  </span>
                )}
                <span className="trick-charge">{charges}</span>
              </button>
            );
          })}
        </div>

        <div className="player-hand-wrap fp-gloved-hand-area" data-testid="player-hand">
          <div className="fp-glove-cradle" aria-hidden="true" />
          {handRows.map((row, rowIdx) => {
            const overlap = row.length <= 6 ? -8 : row.length <= 8 ? -18 : -22;
            return (
              <div key={rowIdx} className="player-hand-row">
                {row.map((card, idx) => {
                  const playable = isCardPlayable(card);
                  const frozen = round.frozenPlayerCardId === card.id;
                  const transferGlow =
                    round.transferMode &&
                    isPlayerDefend &&
                    canTransferWith(
                      card,
                      round.table,
                      round.botHand.length,
                      round.frozenPlayerCardId,
                      false
                    );

                  return (
                    <div
                      key={card.id}
                      className={`hand-card-slot ${playable ? 'playable' : 'unplayable'}`}
                      style={{
                        marginLeft: idx === 0 ? 0 : overlap,
                        zIndex: idx + 1,
                      }}
                    >
                      <PlayingCard
                        card={card}
                        trumpSuit={round.trumpSuit}
                        playable={playable}
                        transferHighlight={transferGlow}
                        frozen={frozen}
                        onClick={() => playable && onPlayCard(card.id)}
                      />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
