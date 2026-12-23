import React, { useEffect, useState } from 'react';
import { DevAdRequest } from '../services/adService';
import { VideoAdIcon } from './Icons';

interface AdOverlayProps {
  request: DevAdRequest | null;
}

export const AdOverlay: React.FC<AdOverlayProps> = ({ request }) => {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!request) {
      setElapsed(0);
      return;
    }
    setElapsed(0);
    const stepMs = 100;
    const totalMs = request.durationSec * 1000;
    const timer = window.setInterval(() => {
      setElapsed((prev) => {
        const next = prev + stepMs;
        if (next >= totalMs) {
          window.clearInterval(timer);
          return totalMs;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [request]);

  if (!request) return null;

  const totalMs = request.durationSec * 1000;
  const pct = Math.min(100, (elapsed / totalMs) * 100);
  const remainingSec = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
  const ready = elapsed >= totalMs;

  return (
    <div className="modal-backdrop" data-testid="ad-overlay">
      <div className="modal-box" style={{ textAlign: 'center' }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            margin: '0 auto',
            padding: '6px 14px',
            borderRadius: 999,
            background: 'rgba(245, 196, 81, 0.16)',
            color: '#f5c451',
            fontWeight: 800,
            fontSize: 13,
          }}
        >
          <VideoAdIcon size={16} />
          {request.kind === 'rewarded' ? 'РЕКЛАМА ЗА НАГРАДУ (DEV-СИМУЛЯТОР)' : 'РЕКЛАМНАЯ ПАУЗА'}
        </div>

        <h2 style={{ fontSize: 22, fontWeight: 800 }}>
          {request.kind === 'rewarded' ? request.rewardLabel : 'Короткая пауза между раундами'}
        </h2>

        <p style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.4 }}>
          {request.kind === 'rewarded'
            ? 'В релизе здесь воспроизводится ролик Яндекс Игр / Poki SDK. Дождитесь окончания таймера для получения награды.'
            : 'Показывается редко и никогда не прерывает сам раунд.'}
        </p>

        <div className="ad-progress-track">
          <div className="ad-progress-fill" style={{ width: `${pct}%` }} />
        </div>

        <div style={{ fontSize: 15, fontWeight: 800, color: ready ? '#10b981' : '#fde68a' }}>
          {ready ? 'Награда готова!' : `Осталось ${remainingSec} сек...`}
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 4 }}>
          {ready ? (
            <button
              className="action-btn reward"
              style={{ flex: 1 }}
              data-testid="ad-claim-btn"
              onClick={() => request.resolve(true)}
            >
              {request.kind === 'rewarded' ? 'Получить награду!' : 'Продолжить игру'}
            </button>
          ) : (
            <button
              className="action-btn secondary"
              style={{ flex: 1 }}
              data-testid="ad-cancel-btn"
              onClick={() => request.resolve(false)}
            >
              Закрыть без награды
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
