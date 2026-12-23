import React from 'react';
import { PersistedRun } from '../engine/runEngine';
import { TrophyIcon } from './Icons';

interface TitleScreenProps {
  savedRun: PersistedRun | null;
  onStartNew: () => void;
  onContinue: () => void;
  onOpenRules: () => void;
}

const TABLE_CREW = [
  { name: 'Коля-Кепка', img: './assets/sprites/char_kolya.png', role: 'Шулер со двора' },
  { name: 'Жора-Клык', img: './assets/sprites/char_zhora.png', role: 'Босс подвала' },
  { name: 'Тётя Люся', img: './assets/sprites/char_lyusya.png', role: 'Глазастая бабка' },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  savedRun,
  onStartNew,
  onContinue,
  onOpenRules,
}) => {
  return (
    <div className="center-screen">
      <div className="title-card fp-title-card">
        <div className="title-badge">
          <TrophyIcon size={18} />
          <span>ВИД ОТ ПЕРВОГО ЛИЦА · 4 ЗА СТОЛОМ · РИСК И ЧАПАЛАХ</span>
        </div>

        <h1 className="title-h1">ДУРАК 2: ПОДПОЛЬНЫЙ СТОЛ</h1>

        <p className="title-sub">
          Садись за прокуренный стол против трёх мутных типов. Отвлекай их, подсматривай карты на свой страх и риск (спалят — получишь штраф!) или просто вмажь соседу по башке так, чтобы слетела кепка!
        </p>

        <div className="fp-title-crew">
          {TABLE_CREW.map((c) => (
            <div key={c.name} className="fp-crew-card">
              <img src={c.img} alt={c.name} />
              <strong>{c.name}</strong>
              <span>{c.role}</span>
            </div>
          ))}
        </div>

        <div className="title-cta-row">
          <button
            className="btn-primary-big"
            data-testid="start-new-btn"
            onClick={onStartNew}
          >
            СЕСТЬ ЗА СТОЛ
          </button>

          {savedRun && (
            <button
              className="btn-secondary-big"
              data-testid="continue-run-btn"
              onClick={onContinue}
            >
              Продолжить (Раунд {savedRun.roundNumber}/5)
            </button>
          )}

          <button
            className="btn-secondary-big"
            disabled
            title="В разработке: Фаза 2 — онлайн-комнаты на 4 друзей для Steam!"
            style={{ opacity: 0.65, borderColor: '#64748b', background: 'rgba(15,23,42,0.55)' }}
          >
            С друзьями (скоро · Steam)
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 13, color: '#94a3b8' }}>
          <button
            onClick={onOpenRules}
            style={{
              background: 'none',
              color: '#f5c451',
              fontWeight: 700,
              fontSize: 13,
              textDecoration: 'underline',
            }}
          >
            Правила и грязные приёмы
          </button>
          {savedRun && savedRun.totalWins > 0 && (
            <span>Побед за столом: {savedRun.totalWins}</span>
          )}
        </div>
      </div>
    </div>
  );
};
