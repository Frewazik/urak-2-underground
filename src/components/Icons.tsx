import React from 'react';
import { RELIC_SPRITE, TRICK_SPRITE } from '../engine/catalog';
import { RelicId, TrickId } from '../engine/types';

export const ChipIcon: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="10" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="2" />
    <circle cx="12" cy="12" r="6" stroke="#92400E" strokeWidth="1.5" strokeDasharray="3 2" />
    <circle cx="12" cy="12" r="2.5" fill="#FFFBEB" />
  </svg>
);

export const VideoAdIcon: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="2" y="4" width="20" height="16" rx="4" stroke="currentColor" strokeWidth="2" />
    <path d="M10 8.5L16 12L10 15.5V8.5Z" fill="currentColor" />
  </svg>
);

export const SoundIcon: React.FC<{ muted: boolean; size?: number }> = ({ muted, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M11 5L6 9H3V15H6L11 19V5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    {muted ? (
      <path d="M16 9L21 15M21 9L16 15" stroke="#EF4444" strokeWidth="2" strokeLinecap="round" />
    ) : (
      <>
        <path d="M15.5 8.5C16.8 9.8 16.8 14.2 15.5 15.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <path d="M18.5 6C21 8.5 21 15.5 18.5 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </>
    )}
  </svg>
);

export const HelpIcon: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="2" />
    <path d="M9.5 9.5C9.5 8.1 10.6 7 12 7C13.4 7 14.5 8.1 14.5 9.5C14.5 10.6 13.7 11.3 12.8 11.7C12.2 12 12 12.4 12 13.2V13.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <circle cx="12" cy="17" r="1.2" fill="currentColor" />
  </svg>
);

export const TrophyIcon: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <img
    src="./assets/sprites/icon_trophy.png"
    alt="Кубок"
    width={size}
    height={size}
    style={{ objectFit: 'contain', display: 'block', flexShrink: 0 }}
  />
);

export const TrickIcon: React.FC<{ id: TrickId; size?: number }> = ({ id, size = 22 }) => {
  if (id === 'distract') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <circle cx="12" cy="13" r="7" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="1.8" />
        <path d="M9 13H15M12 10V16" stroke="#78350F" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M5 6L7 8M19 6L17 8M12 3V5" stroke="#FDE68A" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'phone_call') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <rect x="6" y="2.5" width="12" height="19" rx="2.5" fill="#1E293B" stroke="#38BDF8" strokeWidth="1.8" />
        <rect x="8.5" y="5.5" width="7" height="6" rx="1" fill="#0EA5E9" />
        <circle cx="12" cy="16.5" r="1.4" fill="#94A3B8" />
        <path d="M3 6C2 8 2 11 3 13M21 6C22 8 22 11 21 13" stroke="#F59E0B" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <img
      src={TRICK_SPRITE[id]}
      alt={id}
      width={size}
      height={size}
      style={{ objectFit: 'contain', display: 'block', flexShrink: 0 }}
    />
  );
};

export const RelicIcon: React.FC<{ id: RelicId; size?: number }> = ({ id, size = 22 }) => (
  <img
    src={RELIC_SPRITE[id]}
    alt={id}
    width={size}
    height={size}
    style={{ objectFit: 'contain', display: 'block', flexShrink: 0 }}
  />
);
