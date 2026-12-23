import React, { useEffect, useRef, useState } from 'react';
import { soundManager } from './audio/soundManager';
import { voiceManager } from './audio/voiceManager';
import { AdOverlay } from './components/AdOverlay';
import { CameraAction, GameBoard } from './components/GameBoard';
import { ChipIcon, HelpIcon, RelicIcon, SoundIcon, TrophyIcon } from './components/Icons';
import { RoundResultModal } from './components/RoundResultModal';
import { RulesModal } from './components/RulesModal';
import { ShopScreen } from './components/ShopScreen';
import { TitleScreen } from './components/TitleScreen';
import { RELIC_MAP } from './engine/catalog';
import {
  activateSlowMo,
  botStep,
  catchPeekingBot,
  drinkVodka,
  playerAttack,
  playerBito,
  playerDefend,
  playerTake,
  respondToBotCoinOffer,
  selectDefenseTarget,
  selectSeat,
  stealScatteredCard,
  tickSeatTimers,
  toggleTransferMode,
  tossCoinsAtSeat,
  useDirtyTrick,
} from './engine/roundEngine';
import {
  applyRewardedRematch,
  applyShopRewardedReroll,
  buyCardSkin,
  buyShopOffer,
  claimX2RoundChips,
  createInitialRunState,
  loadSavedRun,
  proceedAfterRoundWin,
  resumeSavedRun,
  saveRunToStorage,
  selectCardSkin,
  startNewLoopFromChampion,
  startNewRun,
  startNextRoundFromShop,
  unlockCardSkinByAd,
} from './engine/runEngine';
import { CardSkinId, RunState, SeatPosition, TrickId } from './engine/types';
import { adService, DevAdRequest } from './services/adService';

export const App: React.FC = () => {
  const [run, setRun] = useState<RunState>(() => createInitialRunState());
  const [savedRun, setSavedRun] = useState(() => loadSavedRun());
  const [adRequest, setAdRequest] = useState<DevAdRequest | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [muted, setMuted] = useState(() => soundManager.isMuted());
  const [volume, setVolume] = useState(() => soundManager.getVolume());
  const [shaking, setShaking] = useState(false);
  const [slapVfxSeat, setSlapVfxSeat] = useState<SeatPosition | null>(null);
  const [caughtFlash, setCaughtFlash] = useState(false);
  const [cameraAction, setCameraAction] = useState<CameraAction>('idle');
  const [propsBounce, setPropsBounce] = useState(false);
  const [impatient, setImpatient] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [visibleToast, setVisibleToast] = useState<{ id: number; text: string; tone: string } | null>(
    null
  );
  const adBusyRef = useRef(false);
  const lastPlayerActionRef = useRef<number>(Date.now());

  const markPlayerActive = () => {
    lastPlayerActionRef.current = Date.now();
    setImpatient(false);
  };

  // Clear stale toast immediately whenever screen or round changes
  useEffect(() => {
    setVisibleToast(null);
  }, [run.screen, run.roundNumber]);

  useEffect(() => {
    adService.init();
    return adService.subscribeDevOverlay(setAdRequest);
  }, []);

  // Autosave whenever run progresses outside title screen
  useEffect(() => {
    if (run.screen !== 'title') {
      saveRunToStorage(run);
      setSavedRun(loadSavedRun());
    }
  }, [run.screen, run.roundNumber, run.loopNumber, run.chips, run.ownedTricks, run.ownedRelics, run.unlockedSkins, run.selectedSkin, run.totalWins]);

  // Toast auto-hide
  useEffect(() => {
    const evt = run.round?.lastEvent;
    if (!evt) return;
    setVisibleToast(evt);
    const t = window.setTimeout(() => {
      setVisibleToast((cur) => (cur?.id === evt.id ? null : cur));
    }, 2300);
    return () => window.clearTimeout(t);
  }, [run.round?.lastEvent?.id]);

  // Play win/lose fanfare on round end
  useEffect(() => {
    if (!run.round) return;
    if (run.round.phase === 'round_won') {
      soundManager.play('win_fanfare');
    } else if (run.round.phase === 'round_lost') {
      soundManager.play('lose_wah');
    }
  }, [run.round?.phase]);

  // Real-time 250ms ticker for 7s dizzy stars / bent_down / on_phone / 2.8s bot peek / Slow-Mo / Kolya idle taunt!
  useEffect(() => {
    if (run.screen !== 'playing' || !run.round) return;
    lastPlayerActionRef.current = Date.now();
    const interval = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      setRun((prev) => {
        if (!prev.round) return prev;
        let nextRound = tickSeatTimers(prev.round, now);
        const isPlayerWaiting =
          nextRound.phase === 'player_attack' || nextRound.phase === 'player_defend';
        if (isPlayerWaiting && now - lastPlayerActionRef.current > 9000) {
          // Reset timer so Kolya taunts again only every 11s if still idle
          lastPlayerActionRef.current = now + 2000;
          setImpatient(true);
          const tauntLine = voiceManager.speak('center', 'idle');
          nextRound = {
            ...nextRound,
            seats: nextRound.seats.map((s) =>
              s.seat === 'center' ? { ...s, quip: tauntLine } : s
            ),
          };
        } else if (!isPlayerWaiting) {
          lastPlayerActionRef.current = now;
          setImpatient(false);
        }
        return nextRound === prev.round ? prev : { ...prev, round: nextRound };
      });
    }, 250);
    return () => window.clearInterval(interval);
  }, [run.screen, run.round !== null]);

  // Bot turn timer (pauses cleanly while ad overlay or rules modal is open; slows down in Slow-Mo!)
  useEffect(() => {
    if (run.screen !== 'playing' || !run.round || adRequest || rulesOpen) return;
    if (run.round.phase !== 'bot_attack' && run.round.phase !== 'bot_defend') return;
    const delay = run.round.slowMoEndsAtMs > Date.now() ? 1350 : 760;

    const timer = window.setTimeout(() => {
      setRun((prev) => {
        if (!prev.round) return prev;
        const beforeTable = prev.round.table.length;
        const beforeDefCount = prev.round.table.filter((p) => Boolean(p.defense)).length;
        let nextRound = botStep(prev.round, prev.ownedRelics);
        const afterDefCount = nextRound.table.filter((p) => Boolean(p.defense)).length;

        let spokenLine: string | null = null;
        if (nextRound.table.length > beforeTable) {
          soundManager.play('card_play');
          if (Math.random() < 0.72) {
            spokenLine = voiceManager.speak(nextRound.activeSeat, 'attack');
          }
        } else if (nextRound.table.length === 0 && beforeTable > 0) {
          soundManager.play('card_take');
          spokenLine = voiceManager.speak(nextRound.activeSeat, 'take');
        } else if (afterDefCount > beforeDefCount) {
          soundManager.play('card_beat');
          if (Math.random() < 0.65) {
            spokenLine = voiceManager.speak(nextRound.activeSeat, 'defend');
          }
        } else {
          soundManager.play('card_beat');
        }

        if (spokenLine) {
          nextRound = {
            ...nextRound,
            seats: nextRound.seats.map((s) =>
              s.seat === 'center' ? { ...s, quip: spokenLine! } : s
            ),
          };
        }
        return { ...prev, round: nextRound };
      });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [run.screen, run.round, adRequest, rulesOpen]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundManager.setMuted(next);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    soundManager.setVolume(val);
    if (val > 0 && muted) {
      setMuted(false);
      soundManager.setMuted(false);
    }
  };

  const handleStartNew = () => {
    soundManager.ensureBgmStarted();
    soundManager.play('card_deal');
    setRun((prev) => startNewRun(prev));
  };

  const handleContinue = () => {
    if (!savedRun) return;
    soundManager.ensureBgmStarted();
    soundManager.play('card_deal');
    setRun(resumeSavedRun(savedRun));
  };

  const handleSelectSeat = (seat: SeatPosition) => {
    soundManager.play('ui_click');
    setRun((prev) =>
      prev.round ? { ...prev, round: selectSeat(prev.round, seat) } : prev
    );
  };

  const handlePlayCard = (cardId: string) => {
    markPlayerActive();
    soundManager.ensureBgmStarted();
    setRun((prev) => {
      if (!prev.round) return prev;
      const card = prev.round.playerHand.find((c) => c.id === cardId);
      if (prev.round.phase === 'player_attack') {
        const nextRound = playerAttack(prev.round, cardId, prev.ownedRelics);
        if (nextRound !== prev.round) {
          soundManager.play(card?.special ? 'card_special' : 'card_play');
        }
        return { ...prev, round: nextRound };
      }
      if (prev.round.phase === 'player_defend') {
        const nextRound = playerDefend(prev.round, cardId, prev.ownedRelics);
        if (nextRound !== prev.round) {
          soundManager.play(card?.special ? 'card_special' : 'card_beat');
        }
        return { ...prev, round: nextRound };
      }
      return prev;
    });
  };

  const handleSelectTarget = (pairIdx: number) => {
    soundManager.play('ui_click');
    setRun((prev) =>
      prev.round ? { ...prev, round: selectDefenseTarget(prev.round, pairIdx) } : prev
    );
  };

  const handleBito = () => {
    markPlayerActive();
    setRun((prev) => {
      if (!prev.round) return prev;
      const nextRound = playerBito(prev.round, prev.ownedRelics);
      if (nextRound !== prev.round) soundManager.play('card_deal');
      return { ...prev, round: nextRound };
    });
  };

  const handleTake = () => {
    markPlayerActive();
    setRun((prev) => {
      if (!prev.round) return prev;
      const nextRound = playerTake(prev.round, prev.ownedRelics);
      if (nextRound !== prev.round) soundManager.play('card_take');
      return { ...prev, round: nextRound };
    });
  };

  const handleToggleTransfer = () => {
    setRun((prev) => {
      if (!prev.round) return prev;
      const nextRound = toggleTransferMode(prev.round, prev.ownedRelics);
      if (nextRound !== prev.round) soundManager.play('trick_magic');
      return { ...prev, round: nextRound };
    });
  };

  const triggerSlapCameraAndProps = (seat: SeatPosition) => {
    // Slap SFX & glass rattle are triggered at exact palm-to-face contact inside Durak3DScene (k=0.44, ~275ms)
    window.setTimeout(() => {
      const cap = voiceManager.speak(seat, 'slap');
      setRun((prev) =>
        prev.round
          ? {
              ...prev,
              round: {
                ...prev.round,
                seats: prev.round.seats.map((s) => (s.seat === 'center' ? { ...s, quip: cap } : s)),
              },
            }
          : prev
      );
    }, 420);
    window.setTimeout(() => {
      setShaking(true);
      setPropsBounce(true);
      setSlapVfxSeat(seat);
    }, 250);
    setCameraAction(`slap_${seat}` as CameraAction);
    window.setTimeout(() => setShaking(false), 730);
    window.setTimeout(() => setPropsBounce(false), 890);
    window.setTimeout(() => setCameraAction('idle'), 780);
    window.setTimeout(() => setSlapVfxSeat(null), 1100);
  };

  const handleUseTrick = (trickId: TrickId) => {
    markPlayerActive();
    soundManager.ensureBgmStarted();
    const now = Date.now();
    setNowMs(now);
    setRun((prev) => {
      if (!prev.round) return prev;
      const prevCaught = prev.round.lastCaughtEventId;
      const nextRound = useDirtyTrick(prev.round, trickId, prev.ownedRelics, undefined, now);
      if (nextRound !== prev.round) {
        if (trickId === 'chapalah') {
          triggerSlapCameraAndProps(nextRound.lastSlapSeat ?? nextRound.activeSeat);
        } else if (trickId === 'smoke_puff') {
          // Smoke puff SFX plays inside Durak3DScene right when cigarette reaches lips (k=0.50)
          window.setTimeout(() => {
            const cap = voiceManager.speak('center', 'smoke');
            setRun((p) =>
              p.round
                ? {
                    ...p,
                    round: {
                      ...p.round,
                      seats: p.round.seats.map((s) => (s.seat === 'center' ? { ...s, quip: cap } : s)),
                    },
                  }
                : p
            );
          }, 2550);
        } else if (nextRound.lastCaughtEventId > prevCaught) {
          soundManager.play('caught_alarm');
          soundManager.play('glass_rattle');
          voiceManager.speak(nextRound.activeSeat, 'caught');
          setShaking(true);
          setPropsBounce(true);
          setCaughtFlash(true);
          window.setTimeout(() => setShaking(false), 380);
          window.setTimeout(() => setPropsBounce(false), 550);
          window.setTimeout(() => setCaughtFlash(false), 650);
        } else if (trickId === 'phone_call') {
          soundManager.play('phone_ring');
          window.setTimeout(() => voiceManager.speak(nextRound.activeSeat, 'phone'), 320);
        } else if (trickId === 'distract') {
          soundManager.play('distract_clink');
        } else if (trickId === 'peek') {
          soundManager.play('trick_magic');
          setCameraAction(`lean_${nextRound.activeSeat}` as CameraAction);
          window.setTimeout(() => setCameraAction('idle'), 1100);
        } else {
          soundManager.play('trick_magic');
        }
      }
      return { ...prev, round: nextRound };
    });
  };

  const handleTossCoins = (amount: 0 | 20 | 50) => {
    markPlayerActive();
    soundManager.ensureBgmStarted();
    const now = Date.now();
    setNowMs(now);
    setRun((prev) => {
      if (!prev.round) return prev;
      const res = tossCoinsAtSeat(prev.round, amount, prev.chips, now);
      if (res.round !== prev.round) {
        soundManager.play(res.easterEgg ? 'caught_alarm' : 'distract_clink');
        if (res.easterEgg) {
          voiceManager.speak(res.round.activeSeat, 'konch');
        } else if (res.succeeded) {
          window.setTimeout(() => soundManager.play('glass_rattle'), 260);
          window.setTimeout(() => voiceManager.speak(res.round.activeSeat, 'fall'), 200);
        }
      }
      return {
        ...prev,
        chips: Math.max(0, prev.chips + res.chipDelta),
        round: res.round,
      };
    });
  };

  const handleRespondBotCoins = (choice: 'bend' | 'kick_back') => {
    soundManager.ensureBgmStarted();
    setRun((prev) => {
      if (!prev.round) return prev;
      const res = respondToBotCoinOffer(prev.round, choice);
      if (choice === 'bend') {
        soundManager.play('coin_gain');
        setCameraAction('bend_down');
        window.setTimeout(() => setCameraAction('idle'), 780);
      } else {
        soundManager.play('distract_clink');
      }
      return {
        ...prev,
        chips: prev.chips + res.chipDelta,
        round: res.round,
      };
    });
  };

  const handleCatchPeekingBot = () => {
    soundManager.ensureBgmStarted();
    const now = Date.now();
    setNowMs(now);
    setRun((prev) => {
      if (!prev.round || !prev.round.botPeekThreat) return prev;
      const culprit = prev.round.botPeekThreat.seat;
      const nextRound = catchPeekingBot(prev.round, now);
      triggerSlapCameraAndProps(culprit);
      return { ...prev, round: nextRound };
    });
  };

  const handleActivateSlowMo = () => {
    soundManager.ensureBgmStarted();
    const now = Date.now();
    setNowMs(now);
    setRun((prev) => {
      if (!prev.round || prev.round.courage < 100) return prev;
      soundManager.play('clock_slowmo');
      voiceManager.speak(prev.round.activeSeat, 'slowmo');
      return { ...prev, round: activateSlowMo(prev.round, now) };
    });
  };

  const handleToggleBaitLean = () => {
    markPlayerActive();
    soundManager.play('ui_click');
    setCameraAction((cur) => {
      if (cur.startsWith('lean_')) return 'idle';
      const seat = run.round?.activeSeat ?? 'center';
      return `lean_${seat}` as CameraAction;
    });
  };

  const handleDrinkVodka = () => {
    markPlayerActive();
    soundManager.ensureBgmStarted();
    const now = Date.now();
    setNowMs(now);
    setRun((prev) => {
      if (!prev.round) return prev;
      const nextRound = drinkVodka(prev.round, now);
      if (nextRound.lastDrinkEventId > prev.round.lastDrinkEventId) {
        // Vodka gulp SFX plays inside Durak3DScene right when glass tilts to lips (k=0.57)
        window.setTimeout(() => {
          const cap = voiceManager.speak('center', 'drink');
          setRun((p) =>
            p.round
              ? {
                  ...p,
                  round: {
                    ...p.round,
                    seats: p.round.seats.map((s) => (s.seat === 'center' ? { ...s, quip: cap } : s)),
                  },
                }
              : p
          );
        }, 1850);
      }
      return { ...prev, round: nextRound };
    });
  };

  const handleStealScatteredCard = (cardId: string) => {
    markPlayerActive();
    soundManager.ensureBgmStarted();
    const now = Date.now();
    setNowMs(now);
    setRun((prev) => {
      if (!prev.round) return prev;
      const res = stealScatteredCard(prev.round, cardId, now);
      if (res.round === prev.round) return prev;
      if (res.caught) {
        soundManager.play('trick_slap');
        soundManager.play('caught_alarm');
        soundManager.play('glass_rattle');
        const cap = voiceManager.speak('center', 'steal_caught');
        setShaking(true);
        setCaughtFlash(true);
        window.setTimeout(() => setShaking(false), 520);
        window.setTimeout(() => setCaughtFlash(false), 720);
        return {
          ...prev,
          round: {
            ...res.round,
            seats: res.round.seats.map((s) => (s.seat === 'center' ? { ...s, quip: cap } : s)),
          },
        };
      }
      soundManager.play('trick_magic');
      return { ...prev, round: res.round };
    });
  };

  const handleClaimX2 = async () => {
    if (adBusyRef.current) return;
    adBusyRef.current = true;
    try {
      const res = await adService.showRewarded(
        'x2_round_chips',
        '×2 Фишек за победу в раунде!'
      );
      if (res.completed) {
        soundManager.play('reward_chime');
        setRun((prev) => claimX2RoundChips(prev));
      }
    } finally {
      adBusyRef.current = false;
    }
  };

  const handleProceedWin = () => {
    soundManager.play('coin_gain');
    setRun((prev) => proceedAfterRoundWin(prev));
  };

  const handleRewardedRematch = async () => {
    if (adBusyRef.current) return;
    adBusyRef.current = true;
    try {
      const res = await adService.showRewarded(
        'rematch_second_chance',
        'Реванш с +1 зарядом ко всем приёмам!'
      );
      if (res.completed) {
        soundManager.play('reward_chime');
        setRun((prev) => applyRewardedRematch(prev));
      }
    } finally {
      adBusyRef.current = false;
    }
  };

  const handleBuyOffer = (idx: number) => {
    setRun((prev) => {
      const next = buyShopOffer(prev, idx);
      if (next !== prev) soundManager.play('coin_gain');
      return next;
    });
  };

  const handleShopRewardedReroll = async () => {
    if (adBusyRef.current) return;
    adBusyRef.current = true;
    try {
      const res = await adService.showRewarded(
        'shop_reroll_bonus',
        'Обновление лавки + 60 фишек!'
      );
      if (res.completed) {
        soundManager.play('reward_chime');
        setRun((prev) => applyShopRewardedReroll(prev));
      }
    } finally {
      adBusyRef.current = false;
    }
  };

  const handleBuySkin = (skinId: CardSkinId) => {
    setRun((prev) => {
      const next = buyCardSkin(prev, skinId);
      if (next !== prev) soundManager.play('coin_gain');
      return next;
    });
  };

  const handleUnlockSkinAd = async (skinId: CardSkinId) => {
    if (adBusyRef.current) return;
    adBusyRef.current = true;
    try {
      const res = await adService.showRewarded(
        'unlock_card_skin',
        'Открытие стильной рубашки карт!'
      );
      if (res.completed) {
        soundManager.play('reward_chime');
        setRun((prev) => unlockCardSkinByAd(prev, skinId));
      }
    } finally {
      adBusyRef.current = false;
    }
  };

  const handleSelectSkin = (skinId: CardSkinId) => {
    soundManager.play('ui_click');
    setRun((prev) => selectCardSkin(prev, skinId));
  };

  const handleNextRoundFromShop = async () => {
    if (adBusyRef.current) return;
    adBusyRef.current = true;
    try {
      // Respects First Session Rule (never after Round 1) & 120s cooldown
      await adService.maybeShowInterstitial(run.completedRoundsTotal);
      soundManager.play('card_deal');
      setRun((prev) => startNextRoundFromShop(prev));
    } finally {
      adBusyRef.current = false;
    }
  };

  const handleStartNewLoop = () => {
    soundManager.play('win_fanfare');
    setRun((prev) => startNewLoopFromChampion(prev));
  };

  return (
    <div className={`app-shell ${shaking ? 'shake' : ''} ${caughtFlash ? 'caught-flash' : ''}`}>
      {/* TOP HUD */}
      <header className="top-hud">
        <div className="hud-group">
          <button
            className="hud-pill"
            style={{ cursor: 'pointer', color: '#f5c451' }}
            onClick={() => {
              soundManager.play('ui_click');
              setRun((prev) => ({ ...prev, screen: 'title' }));
            }}
            title="На главный экран"
          >
            ♦ Дурак 2
          </button>

          {run.screen !== 'title' && (
            <>
              <div className="hud-pill" data-testid="hud-round">
                Раунд {run.roundNumber}/5{run.loopNumber > 1 ? ` · К${run.loopNumber}` : ''}
              </div>
              <div className="hud-pill chips" data-testid="hud-chips">
                <ChipIcon size={16} />
                <span>{run.chips}</span>
              </div>
            </>
          )}

          {run.ownedRelics.length > 0 && run.screen === 'playing' && (
            <div className="hud-relics">
              {run.ownedRelics.map((rid) => (
                <div
                  key={rid}
                  className="relic-chip"
                  title={`${RELIC_MAP[rid].name}: ${RELIC_MAP[rid].shortDesc}`}
                >
                  <RelicIcon id={rid} size={16} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="hud-group">
          <button
            className="hud-icon-btn"
            aria-label="Правила"
            title="Правила за 15 секунд"
            onClick={() => {
              soundManager.play('ui_click');
              setRulesOpen(true);
            }}
          >
            <HelpIcon size={18} />
          </button>

          <button
            className="hud-icon-btn"
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            title={muted ? 'Включить звук' : 'Выключить звук'}
            onClick={handleToggleMute}
          >
            <SoundIcon muted={muted} size={18} />
          </button>

          <input
            type="range"
            className="volume-slider"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            aria-label="Громкость"
            onChange={handleVolumeChange}
          />
        </div>
      </header>

      {/* TOAST BANNER */}
      {visibleToast && (
        <div className={`toast-banner ${visibleToast.tone}`} data-testid="toast-banner">
          {visibleToast.text}
        </div>
      )}

      {/* MAIN SCREEN */}
      {run.screen === 'title' && (
        <TitleScreen
          savedRun={savedRun}
          onStartNew={handleStartNew}
          onContinue={handleContinue}
          onOpenRules={() => setRulesOpen(true)}
        />
      )}

      {run.screen === 'playing' && run.round && (
        <>
          <GameBoard
            round={run.round}
            playerChips={run.chips}
            ownedTricks={run.ownedTricks}
            ownedRelics={run.ownedRelics}
            selectedSkin={run.selectedSkin}
            slapVfxSeat={slapVfxSeat}
            cameraAction={cameraAction}
            propsBounce={propsBounce}
            impatient={impatient}
            nowMs={nowMs}
            onSelectSeat={handleSelectSeat}
            onPlayCard={handlePlayCard}
            onSelectTarget={handleSelectTarget}
            onBito={handleBito}
            onTake={handleTake}
            onToggleTransfer={handleToggleTransfer}
            onUseTrick={handleUseTrick}
            onTossCoins={handleTossCoins}
            onRespondBotCoins={handleRespondBotCoins}
            onCatchPeekingBot={handleCatchPeekingBot}
            onActivateSlowMo={handleActivateSlowMo}
            onToggleBaitLean={handleToggleBaitLean}
            onDrinkVodka={handleDrinkVodka}
            onStealScatteredCard={handleStealScatteredCard}
          />

          <RoundResultModal
            round={run.round}
            onClaimX2={handleClaimX2}
            onProceedWin={handleProceedWin}
            onRewardedRematch={handleRewardedRematch}
            onRestartRun={handleStartNew}
          />
        </>
      )}

      {run.screen === 'shop' && (
        <ShopScreen
          run={run}
          onBuy={handleBuyOffer}
          onRewardedReroll={handleShopRewardedReroll}
          onBuySkin={handleBuySkin}
          onUnlockSkinAd={handleUnlockSkinAd}
          onSelectSkin={handleSelectSkin}
          onNextRound={handleNextRoundFromShop}
        />
      )}

      {run.screen === 'champion' && (
        <div className="center-screen">
          <div className="title-card" data-testid="champion-screen">
            <TrophyIcon size={56} />
            <h1 className="title-h1">ЧЕМПИОН СТОЛА!</h1>
            <p className="title-sub">
              Вы обыграли всех 5 шулеров, включая Деда Шулера! На счету:{' '}
              <strong style={{ color: '#f5c451' }}>{run.chips} фишек</strong>.
            </p>
            <div className="title-cta-row">
              <button className="btn-primary-big" onClick={handleStartNewLoop}>
                Новый круг (+1, награды ×1.5) →
              </button>
              <button className="btn-secondary-big" onClick={handleStartNew}>
                Начать заново
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALS & DEV AD SIMULATOR */}
      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <AdOverlay request={adRequest} />
    </div>
  );
};

export default App;
