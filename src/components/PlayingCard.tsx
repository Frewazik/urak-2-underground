import React from 'react';
import {
  CARD_SKIN_MAP,
  COURT_ART,
  isRedSuit,
  RANK_LABEL,
  SUIT_SYMBOL,
} from '../engine/catalog';
import { Card, CardSkinId, Suit } from '../engine/types';

interface PlayingCardProps {
  card?: Card;
  trumpSuit?: Suit;
  skinId?: CardSkinId;
  faceDown?: boolean;
  size?: 'sm' | 'md' | 'lg';
  playable?: boolean;
  transferHighlight?: boolean;
  frozen?: boolean;
  onClick?: () => void;
}

const SPECIAL_LABEL: Record<string, { text: string; cls: string; tip: string }> = {
  sticky: { text: 'ЛИПКАЯ', cls: 'special-sticky', tip: '+25 фишек со стола при розыгрыше' },
  explosive: { text: 'ВЗРЫВ!', cls: 'special-explosive', tip: 'Кто возьмёт эту карту — тянет +1 лишнюю!' },
  mirror: { text: 'ЗЕРКАЛО', cls: 'special-mirror', tip: 'Бьёт любую некозырную карту любой масти!' },
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  trumpSuit,
  skinId = 'classic',
  faceDown = false,
  size = 'lg',
  playable = false,
  transferHighlight = false,
  frozen = false,
  onClick,
}) => {
  const sizeClass = size === 'lg' ? '' : size;

  if (faceDown || !card) {
    const skin = CARD_SKIN_MAP[skinId] ?? CARD_SKIN_MAP.classic;
    return (
      <div className={`playing-card back-skin ${sizeClass}`} onClick={onClick}>
        <img
          src={skin.image}
          alt={skin.name}
          className="card-back-img"
          draggable={false}
        />
      </div>
    );
  }

  const red = isRedSuit(card.suit);
  const colorClass = red ? 'card-red' : 'card-black';
  const isTrump = trumpSuit !== undefined && card.suit === trumpSuit;
  const rankText = RANK_LABEL[card.rank];
  const suitChar = SUIT_SYMBOL[card.suit];
  const courtImg = COURT_ART[card.rank];
  const specialMeta = card.special ? SPECIAL_LABEL[card.special] : null;

  const classes = [
    'playing-card',
    sizeClass,
    isTrump ? 'trump' : '',
    specialMeta ? specialMeta.cls : '',
    playable && !transferHighlight ? 'playable-glow' : '',
    transferHighlight ? 'transfer-glow' : '',
    frozen ? 'frozen' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={classes}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      title={specialMeta ? `${rankText}${suitChar} — ${specialMeta.tip}` : undefined}
      aria-label={`${rankText} ${suitChar}${isTrump ? ' козырь' : ''}`}
    >
      <div className={`card-corner ${colorClass}`}>
        <span className="rank">{rankText}</span>
        <span className="suit">{suitChar}</span>
      </div>

      {isTrump && <span className="card-trump-crown" title="Козырь">★</span>}

      {courtImg && size !== 'sm' ? (
        <div className="card-court-wrap">
          <img
            src={courtImg}
            alt={rankText}
            className="card-court-img"
            draggable={false}
          />
          <span className={`card-court-suit-pip ${colorClass}`}>{suitChar}</span>
        </div>
      ) : (
        <div className={`card-center-suit ${colorClass}`}>{suitChar}</div>
      )}

      {card.isMarked && <span className="card-marked-stamp">КРАПЛ.</span>}
      {!card.isMarked && specialMeta && size !== 'sm' && (
        <span className={`card-special-stamp ${specialMeta.cls}`}>{specialMeta.text}</span>
      )}

      {frozen && <div className="card-frozen-overlay">❄ ЛЁД</div>}
    </div>
  );
};
