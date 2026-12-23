import React, { useEffect, useRef, useState } from 'react';
import { CardSkinId, RoundState, SeatPosition } from '../engine/types';
import { Durak3DScene, HoverHint } from '../three/Durak3DScene';
import { CameraAction } from './GameBoard';

interface Table3DCanvasProps {
  round: RoundState;
  selectedSkin: CardSkinId;
  cameraAction: CameraAction;
  impatient?: boolean;
  onSelectSeat: (seat: SeatPosition) => void;
  onSelectTarget: (pairIdx: number) => void;
  onDrinkVodka: () => void;
  onSmokeCigarette: () => void;
  onStealScatteredCard: (cardId: string) => void;
}

export const Table3DCanvas: React.FC<Table3DCanvasProps> = ({
  round,
  selectedSkin,
  cameraAction,
  impatient = false,
  onSelectSeat,
  onSelectTarget,
  onDrinkVodka,
  onSmokeCigarette,
  onStealScatteredCard,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<Durak3DScene | null>(null);
  const [hoverHint, setHoverHint] = useState<HoverHint | null>(null);
  const cbRef = useRef({
    onSelectSeat,
    onSelectTarget,
    onDrinkVodka,
    onSmokeCigarette,
    onStealScatteredCard,
  });
  cbRef.current = {
    onSelectSeat,
    onSelectTarget,
    onDrinkVodka,
    onSmokeCigarette,
    onStealScatteredCard,
  };

  useEffect(() => {
    if (!containerRef.current) return;
    const scene = new Durak3DScene(containerRef.current, {
      onSelectSeat: (seat) => cbRef.current.onSelectSeat(seat),
      onSelectTablePair: (idx) => cbRef.current.onSelectTarget(idx),
      onDrinkVodka: () => cbRef.current.onDrinkVodka(),
      onSmokeCigarette: () => cbRef.current.onSmokeCigarette(),
      onStealScatteredCard: (cardId) => cbRef.current.onStealScatteredCard(cardId),
      onHoverHint: (hint) => setHoverHint(hint),
    });
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.syncState(round, selectedSkin);
  }, [round, selectedSkin]);

  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraAction);
  }, [cameraAction]);

  useEffect(() => {
    sceneRef.current?.setImpatient(impatient);
  }, [impatient]);

  return (
    <>
      <div
        ref={containerRef}
        className="three-canvas-host"
        data-testid="three-canvas-host"
        aria-label="3D карточный стол от первого лица"
      />
      {hoverHint && (
        <div
          className={`fp-3d-hover-tooltip kind-${hoverHint.kind}`}
          style={{ left: hoverHint.x, top: Math.max(48, hoverHint.y - 42) }}
          data-testid="prop-hover-tooltip"
        >
          {hoverHint.label}
        </div>
      )}
    </>
  );
};
