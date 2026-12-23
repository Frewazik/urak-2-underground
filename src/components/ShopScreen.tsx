import React from 'react';
import { CARD_SKINS, RELIC_MAP, TRICK_MAP } from '../engine/catalog';
import { MAX_OWNED_TRICKS } from '../engine/runEngine';
import { CardSkinId, RelicId, RunState, TrickId } from '../engine/types';
import { ChipIcon, RelicIcon, TrickIcon, VideoAdIcon } from './Icons';

interface ShopScreenProps {
  run: RunState;
  onBuy: (offerIndex: number) => void;
  onRewardedReroll: () => void;
  onBuySkin: (skinId: CardSkinId) => void;
  onUnlockSkinAd: (skinId: CardSkinId) => void;
  onSelectSkin: (skinId: CardSkinId) => void;
  onNextRound: () => void;
}

export const ShopScreen: React.FC<ShopScreenProps> = ({
  run,
  onBuy,
  onRewardedReroll,
  onBuySkin,
  onUnlockSkinAd,
  onSelectSkin,
  onNextRound,
}) => {
  const allOwned = run.shopOffers.length === 0;

  return (
    <div className="center-screen">
      <div className="shop-container" data-testid="shop-screen">
        <div className="shop-header">
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#f5c451', letterSpacing: '0.05em' }}>
              ПОДПОЛЬНАЯ ЛАВКА · ПЕРЕД РАУНДОМ {run.roundNumber}/5
              {run.loopNumber > 1 ? ` (КРУГ ${run.loopNumber})` : ''}
            </div>
            <h2 style={{ fontSize: 22, fontWeight: 800 }}>Приёмы, талисманы и рубашки карт</h2>
          </div>

          <div className="hud-pill chips" style={{ fontSize: 17, padding: '7px 14px' }}>
            <ChipIcon size={20} />
            <span data-testid="shop-chips">{run.chips}</span>
          </div>
        </div>

        {/* Owned summary */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            fontSize: 12,
            color: '#cbd5e1',
            background: 'rgba(255,255,255,0.04)',
            padding: '7px 12px',
            borderRadius: 12,
          }}
        >
          <span>
            <strong>Приёмы ({run.ownedTricks.length}/{MAX_OWNED_TRICKS}):</strong>{' '}
            {run.ownedTricks.map((t) => TRICK_MAP[t].name).join(', ')}
          </span>
          {run.ownedRelics.length > 0 && (
            <span>
              · <strong>Талисманы:</strong>{' '}
              {run.ownedRelics.map((r) => RELIC_MAP[r].name).join(', ')}
            </span>
          )}
        </div>

        {allOwned ? (
          <div
            style={{
              padding: '20px 16px',
              textAlign: 'center',
              background: 'rgba(255,255,255,0.05)',
              borderRadius: 16,
              border: '1px dashed rgba(245,196,81,0.4)',
            }}
          >
            <div style={{ fontSize: 17, fontWeight: 800, color: '#f5c451', marginBottom: 4 }}>
              Лавка пуста — вы собрали все приёмы и талисманы!
            </div>
            <div style={{ fontSize: 13, color: '#cbd5e1' }}>
              Выбирайте рубашку карт ниже и врывайтесь в Новый круг!
            </div>
          </div>
        ) : (
          <div className="shop-grid">
            {run.shopOffers.map((offer, idx) => {
              const trickSlotsFull =
                offer.kind === 'trick' && run.ownedTricks.length >= MAX_OWNED_TRICKS;
              const canAfford = run.chips >= offer.price && !offer.purchased && !trickSlotsFull;

              return (
                <div
                  key={`${offer.kind}_${offer.id}_${idx}`}
                  className={`shop-card ${offer.purchased ? 'purchased' : ''}`}
                >
                  <div className="shop-card-top">
                    <div className={`shop-icon-box ${offer.kind}`}>
                      {offer.kind === 'trick' ? (
                        <TrickIcon id={offer.id as TrickId} size={32} />
                      ) : (
                        <RelicIcon id={offer.id as RelicId} size={32} />
                      )}
                    </div>
                    <div>
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: offer.kind === 'trick' ? '#f5c451' : '#c4b5fd',
                          textTransform: 'uppercase',
                        }}
                      >
                        {offer.kind === 'trick' ? 'Грязный приём' : 'Талисман (пассивка)'}
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 800 }}>{offer.name}</div>
                      <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 2, lineHeight: 1.3 }}>
                        {offer.desc}
                      </div>
                    </div>
                  </div>

                  <button
                    className={`action-btn ${offer.purchased ? 'secondary' : 'bito'}`}
                    style={{ padding: '8px 12px', fontSize: 13 }}
                    disabled={!canAfford}
                    data-testid={`shop-buy-${idx}`}
                    onClick={() => onBuy(idx)}
                  >
                    {offer.purchased ? (
                      'Куплено ✓'
                    ) : trickSlotsFull ? (
                      `Слоты приёмов полны (${MAX_OWNED_TRICKS}/${MAX_OWNED_TRICKS})`
                    ) : (
                      <>
                        <ChipIcon size={15} />
                        <span>Купить за {offer.price}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* CARD BACK SKINS SHOWCASE */}
        <div className="skins-section" data-testid="skins-section">
          <div style={{ fontSize: 12, fontWeight: 800, color: '#f5c451', letterSpacing: '0.04em' }}>
            РУБАШКИ КАРТ (КУПИ ЗА ФИШКИ ИЛИ ОТКРОЙ ЗА РЕКЛАМУ)
          </div>
          <div className="skins-grid">
            {CARD_SKINS.map((skin) => {
              const unlocked = run.unlockedSkins.includes(skin.id);
              const equipped = run.selectedSkin === skin.id;

              return (
                <div
                  key={skin.id}
                  className={`skin-card ${equipped ? 'equipped' : ''}`}
                  data-testid={`skin-card-${skin.id}`}
                >
                  <img src={skin.image} alt={skin.name} className="skin-thumb" />
                  <div style={{ fontSize: 12, fontWeight: 800, textAlign: 'center' }}>{skin.name}</div>
                  {unlocked ? (
                    <button
                      className={`action-btn ${equipped ? 'bito' : 'secondary'}`}
                      style={{ padding: '5px 8px', fontSize: 11, width: '100%' }}
                      data-testid={`skin-select-${skin.id}`}
                      onClick={() => onSelectSkin(skin.id)}
                    >
                      {equipped ? 'Выбрано ✓' : 'Надеть'}
                    </button>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
                      <button
                        className="action-btn secondary"
                        style={{ padding: '4px 6px', fontSize: 11, width: '100%' }}
                        disabled={run.chips < skin.price}
                        data-testid={`skin-buy-${skin.id}`}
                        onClick={() => onBuySkin(skin.id)}
                      >
                        <ChipIcon size={12} />
                        <span>{skin.price}</span>
                      </button>
                      <button
                        className="action-btn reward"
                        style={{ padding: '4px 6px', fontSize: 11, width: '100%' }}
                        data-testid={`skin-ad-${skin.id}`}
                        onClick={() => onUnlockSkinAd(skin.id)}
                      >
                        <VideoAdIcon size={12} />
                        <span>Бесплатно</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="shop-footer">
          <button
            className="action-btn reward"
            disabled={run.shopRerollAdUsed}
            data-testid="shop-reward-reroll-btn"
            onClick={onRewardedReroll}
            style={{ fontSize: 14, padding: '10px 16px' }}
          >
            <VideoAdIcon size={18} />
            <span>
              {run.shopRerollAdUsed
                ? 'Бонус уже получен ✓'
                : allOwned
                  ? 'Бонус +60 фишек'
                  : 'Обновить лавку + 60 фишек'}
            </span>
          </button>

          <button
            className="action-btn bito"
            data-testid="shop-next-round-btn"
            onClick={onNextRound}
            style={{ fontSize: 15, padding: '11px 22px' }}
          >
            За стол · Раунд {run.roundNumber}/5 →
          </button>
        </div>
      </div>
    </div>
  );
};
