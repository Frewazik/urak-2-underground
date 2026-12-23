import React from 'react';
import { BOSS_MAP } from '../engine/catalog';
import { RoundState } from '../engine/types';
import { ChipIcon, TrophyIcon, VideoAdIcon } from './Icons';

interface RoundResultModalProps {
  round: RoundState;
  onClaimX2: () => void;
  onProceedWin: () => void;
  onRewardedRematch: () => void;
  onRestartRun: () => void;
}

export const RoundResultModal: React.FC<RoundResultModalProps> = ({
  round,
  onClaimX2,
  onProceedWin,
  onRewardedRematch,
  onRestartRun,
}) => {
  if (round.phase !== 'round_won' && round.phase !== 'round_lost') return null;

  const boss = BOSS_MAP[round.bossId];
  const won = round.phase === 'round_won';
  const isFinal = round.roundNumber >= 5;

  return (
    <div className="modal-backdrop" data-testid="round-result-modal">
      <div className="modal-box" style={{ textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <img
            src={boss.avatar}
            alt={boss.name}
            style={{ width: 84, height: 84, borderRadius: '50%' }}
          />
        </div>

        <h2
          style={{
            fontSize: 28,
            fontWeight: 800,
            color: won ? '#f5c451' : '#f87171',
          }}
        >
          {won ? (isFinal ? 'ПОБЕДА В ФИНАЛЕ!' : 'РАУНД ВЫИГРАН!') : 'ВЫ ОСТАЛИСЬ В ДУРАКАХ!'}
        </h2>

        <p style={{ fontSize: 14, color: '#cbd5e1', fontStyle: 'italic' }}>
          «{round.botQuip}» — {boss.name}
        </p>

        {won ? (
          <>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                margin: '0 auto',
                padding: '10px 20px',
                borderRadius: 16,
                background: 'rgba(245, 196, 81, 0.16)',
                border: '1.5px solid rgba(245, 196, 81, 0.5)',
                color: '#f5c451',
                fontSize: 22,
                fontWeight: 800,
              }}
            >
              <ChipIcon size={24} />
              <span>+{round.earnedChips} фишек</span>
            </div>

            {round.pendingTransferBonus > 0 && (
              <div style={{ fontSize: 12, color: '#c4b5fd' }}>
                Включая +{round.pendingTransferBonus} фишек за «Мастер перевода»!
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
              {!round.x2ClaimedThisRound && (
                <button
                  className="action-btn reward"
                  data-testid="reward-x2-btn"
                  onClick={onClaimX2}
                >
                  <VideoAdIcon size={18} />
                  <span>×2 Фишек (+{round.earnedChips} за рекламу)</span>
                </button>
              )}

              <button
                className="action-btn bito"
                data-testid="proceed-after-win-btn"
                onClick={onProceedWin}
              >
                {isFinal ? (
                  <>
                    <TrophyIcon size={18} />
                    <span>Забрать Кубок Чемпиона!</span>
                  </>
                ) : (
                  'В подпольную лавку →'
                )}
              </button>
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
            {!round.rematchUsedThisRound && (
              <button
                className="action-btn reward"
                data-testid="reward-rematch-btn"
                onClick={onRewardedRematch}
              >
                <VideoAdIcon size={18} />
                <span>Реванш (+1 заряд ко всем приёмам)</span>
              </button>
            )}

            <button
              className="action-btn secondary"
              data-testid="restart-run-btn"
              onClick={onRestartRun}
            >
              Начать новый забег с Раунда 1
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
