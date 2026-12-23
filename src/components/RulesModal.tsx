import React from 'react';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: '#f5c451' }}>
          Как играть за 15 секунд
        </h2>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14, lineHeight: 1.45, color: '#e2e8f0' }}>
          <div>
            <strong>1. Классический Дурак (36 карт):</strong> ходите подсвеченными картами, бейте картой той же масти старше или козырем (★). Первый без карт при пустой колоде побеждает!
          </div>
          <div>
            <strong>2. Переводной Дурак:</strong> если можете перевести атаку на соперника — нажмите фиолетовую кнопку <strong>«Перевести»</strong>.
          </div>
          <div>
            <strong>3. Грязные приёмы:</strong> используйте кнопки над рукой (<em>Подсмотреть</em>, <em>Чапалах</em>, <em>Подмена</em> и др.) — заряды восстанавливаются каждый раунд!
          </div>
          <div>
            <strong>4. Подпольная лавка:</strong> между раундами тратьте фишки на новые приёмы и пассивные талисманы, чтобы одолеть всех 5 шулеров до <strong>Деда Шулера</strong>.
          </div>
        </div>

        <button className="action-btn bito" onClick={onClose}>
          Всё понятно, за стол!
        </button>
      </div>
    </div>
  );
};
