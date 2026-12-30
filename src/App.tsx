import { useEffect, useRef, useState } from 'react';
import { initWizardChess } from './wizardChessEngine.js';
import {
  AI_LEVELS,
  getAILevelById,
  getLocationById,
  loadWizardSettings,
  LOCATION_PRESETS,
  LocationId,
  THEME_PRESETS,
  WizardChessSettings,
} from './chessSettings';
import { SettingsModal } from './SettingsModal';
import { MultiplayerModal } from './MultiplayerModal';
import {
  multiplayerManager,
  MultiplayerMovePayload,
  MultiplayerStatus,
} from './multiplayerManager';
import { OfflineIndicator, PWAInstallButton } from './usePWAInstall';
import { PendingVoiceMove, VoiceCommandBar } from './VoiceCommandBar';
import { HistoryMoveEntry, MoveHistoryDrawer } from './MoveHistoryDrawer';
import type { ParsedVoiceOutcome } from './voiceChessParser';

type GameStage = 'menu' | 'levels' | 'playing';

interface HistoryPayload {
  moves: HistoryMoveEntry[];
  pgnText: string;
  inspectingPly: number | null;
  canUndo: boolean;
  pendingVoiceMove: PendingVoiceMove | null;
  playerColor?: 'w' | 'b' | 'spectator';
  gameOver?: boolean;
}

type WizardWindow = Window & {
  wizardChess?: {
    toggleUI?: (force?: boolean) => void;
    applySettings?: (patch: Partial<WizardChessSettings>) => WizardChessSettings;
    getSettings?: () => WizardChessSettings;
    setLocation?: (id: LocationId) => LocationId;
    setMenuMode?: (paused: boolean) => void;
    setSinglePlayerSide?: (color: 'w' | 'b') => void;
    resetChessBoard?: (orientCamera?: boolean, preserveScript?: boolean) => void;
    executeRemoteMove?: (mv: MultiplayerMovePayload) => boolean;
    setMultiplayerState?: (st: {
      active: boolean;
      localColor: 'w' | 'b' | null;
      roomCode: string | null;
    }) => void;
    executeVoiceCommand?: (transcript: string) => ParsedVoiceOutcome;
    confirmPendingVoiceMove?: () => ParsedVoiceOutcome;
    cancelPendingVoiceMove?: () => ParsedVoiceOutcome;
    undoLastPlayerTurn?: () => { ok: boolean; reason?: string };
    inspectHistoryPly?: (ply: number) => boolean;
    exitHistoryInspect?: () => boolean;
  };
};

export default function App() {
  const initializedRef = useRef(false);
  const [gameStage, setGameStage] = useState<GameStage>(() =>
    typeof navigator !== 'undefined' && navigator.webdriver ? 'playing' : 'menu'
  );
  const [hasEnteredMatch, setHasEnteredMatch] = useState(() =>
    typeof navigator !== 'undefined' && Boolean(navigator.webdriver)
  );
  const [selectedSide, setSelectedSide] = useState<'w' | 'b'>('w');
  const [draftLevelId, setDraftLevelId] = useState<number>(() => loadWizardSettings().aiLevelId);

  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [multiplayerOpen, setMultiplayerOpen] = useState(false);
  const [mpStatus, setMpStatus] = useState<MultiplayerStatus>(() => multiplayerManager.getStatus());
  const [voiceBarOpen, setVoiceBarOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settings, setSettings] = useState<WizardChessSettings>(() => loadWizardSettings());
  const [historyState, setHistoryState] = useState<HistoryPayload>({
    moves: [],
    pgnText: '',
    inspectingPly: null,
    canUndo: false,
    pendingVoiceMove: null,
    playerColor: 'w',
    gameOver: false,
  });

  useEffect(() => {
    const unsub = multiplayerManager.subscribe((st) => {
      setMpStatus(st);
      const win = window as unknown as WizardWindow;
      win.wizardChess?.setMultiplayerState?.({
        active: st.connected,
        localColor: st.localColor,
        roomCode: st.roomCode,
      });
    });
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    initWizardChess({
      onOpenSettings: () => setSettingsOpen(true),
      onLocalMove: (mv: MultiplayerMovePayload) => {
        multiplayerManager.sendMove(mv);
      },
      onHistoryChange: (payload: HistoryPayload) => {
        setHistoryState(payload);
        if (payload.playerColor === 'w' || payload.playerColor === 'b') {
          setSelectedSide(payload.playerColor);
        }
      },
    });
    multiplayerManager.bindEngineHandlers(
      (mv) => {
        const win = window as unknown as WizardWindow;
        win.wizardChess?.executeRemoteMove?.(mv);
      },
      () => {
        const win = window as unknown as WizardWindow;
        win.wizardChess?.resetChessBoard?.(false);
      }
    );
    const win = window as unknown as WizardWindow;
    win.wizardChess?.setMenuMode?.(gameStage !== 'playing');
  }, []);

  useEffect(() => {
    const isMenu = gameStage !== 'playing';
    document.body.classList.toggle('game-menu-active', isMenu);
    const win = window as unknown as WizardWindow;
    win.wizardChess?.setMenuMode?.(isMenu);
    if (isMenu) {
      setMobileSheetOpen(false);
      setVoiceBarOpen(false);
      setHistoryOpen(false);
    }
  }, [gameStage]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      const typingInInput = targetTag === 'input' || targetTag === 'textarea';
      if (e.key === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (mobileSheetOpen || voiceBarOpen || historyOpen) {
          setMobileSheetOpen(false);
          setVoiceBarOpen(false);
          setHistoryOpen(false);
          return;
        }
        if (gameStage === 'levels') {
          setGameStage('menu');
          return;
        }
        if (gameStage === 'playing') {
          setGameStage('menu');
          return;
        }
        return;
      }
      if (gameStage !== 'playing') return;
      if (!typingInInput && (e.key === 'v' || e.key === 'V')) {
        setVoiceBarOpen((prev) => !prev);
      } else if (!typingInInput && (e.key === 'm' || e.key === 'M')) {
        setHistoryOpen((prev) => !prev);
      }
    };
    const handleResize = () => {
      if (window.innerWidth > 768) {
        setMobileSheetOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [gameStage, settingsOpen, mobileSheetOpen, voiceBarOpen, historyOpen]);

  const handleRestoreUI = () => {
    const win = window as unknown as WizardWindow;
    if (win.wizardChess?.toggleUI) {
      win.wizardChess.toggleUI(false);
    } else {
      document.body.classList.remove('cinematic-ui-hidden');
      const btnHide = document.getElementById('btn-hide-ui');
      if (btnHide) btnHide.textContent = 'Hide UI [H]';
    }
  };

  const handleUpdateSettings = (patch: Partial<WizardChessSettings>) => {
    if (typeof patch.aiLevelId === 'number') {
      setDraftLevelId(patch.aiLevelId);
    }
    const win = window as unknown as WizardWindow;
    if (win.wizardChess?.applySettings) {
      const updated = win.wizardChess.applySettings(patch);
      setSettings(updated);
      return;
    }
    setSettings((prev) => ({
      ...prev,
      ...patch,
      colors: patch.colors ? { ...prev.colors, ...patch.colors } : prev.colors,
    }));
  };

  const handleExecuteVoiceCommand = (transcript: string): ParsedVoiceOutcome | null => {
    const win = window as unknown as WizardWindow;
    if (!win.wizardChess?.executeVoiceCommand) return null;
    return win.wizardChess.executeVoiceCommand(transcript);
  };

  const handleUndoTurn = () => {
    const win = window as unknown as WizardWindow;
    win.wizardChess?.undoLastPlayerTurn?.();
  };

  const startFreshMatch = (levelId: number, side: 'w' | 'b') => {
    const win = window as unknown as WizardWindow;
    handleUpdateSettings({ aiLevelId: levelId });
    setSelectedSide(side);
    setHasEnteredMatch(true);
    setGameStage('playing');
    win.wizardChess?.setSinglePlayerSide?.(side);
    win.wizardChess?.setMenuMode?.(false);
  };

  const resumeActiveMatch = () => {
    const win = window as unknown as WizardWindow;
    setHasEnteredMatch(true);
    setGameStage('playing');
    win.wizardChess?.setMenuMode?.(false);
  };

  const openMenuStage = () => {
    setMobileSheetOpen(false);
    setDraftLevelId(settings.aiLevelId);
    setGameStage('menu');
  };

  const openLevelsStage = () => {
    setMobileSheetOpen(false);
    setDraftLevelId(settings.aiLevelId);
    setGameStage('levels');
  };

  const activeLevel = getAILevelById(settings.aiLevelId);
  const draftLevel = getAILevelById(draftLevelId);
  const activeLocation = getLocationById(settings.locationId);
  const activeTheme =
    THEME_PRESETS.find((t) => t.id === settings.themePresetId)?.name || 'Custom Sanctuary';
  const canResumeMatch =
    hasEnteredMatch && historyState.moves.length > 0 && !historyState.gameOver;

  return (
    <>
      <div id="loading-overlay">
        <img
          src="/assets/wizard-chess-emblem.png"
          alt="Wizard Chess 3D"
          className="loader-emblem"
          width={112}
          height={112}
        />
        <div className="loader-title">Wizard Chess 3D</div>
        <div className="loader-bar-wrap">
          <div className="loader-bar" id="loader-bar"></div>
        </div>
        <div id="loader-text">Summoning Sanctum Architecture &amp; Sculpted Pieces...</div>
      </div>

      <div id="canvas-container"></div>
      <div id="piece-callouts-layer" aria-live="polite"></div>

      {/* Stage 1: Main Menu */}
      {gameStage === 'menu' && (
        <main className="stage-overlay menu-stage" aria-label="Main Menu">
          <div className="menu-shell">
            <img
              src="/assets/wizard-chess-logo.png"
              alt="Wizard Chess 3D"
              className="menu-hero-logo"
            />
            <p className="menu-meta-line">
              {activeLocation.name} · {activeLevel.name} ({activeLevel.elo} ELO) ·{' '}
              {selectedSide === 'w' ? 'White' : 'Black'} · {activeTheme}
            </p>

            <div className="menu-location-strip" role="group" aria-label="Choose Arena Location">
              {LOCATION_PRESETS.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  className={settings.locationId === loc.id ? 'active' : ''}
                  onClick={() => handleUpdateSettings({ locationId: loc.id })}
                >
                  {loc.name.replace('Gothic ', '').replace('Siege ', '').replace('Open ', '')}
                </button>
              ))}
            </div>

            <div className="menu-side-picker" role="group" aria-label="Choose Side">
              <button
                type="button"
                className={selectedSide === 'w' ? 'active' : ''}
                onClick={() => setSelectedSide('w')}
              >
                Play as White
              </button>
              <button
                type="button"
                className={selectedSide === 'b' ? 'active' : ''}
                onClick={() => setSelectedSide('b')}
              >
                Play as Black
              </button>
            </div>

            <div className="menu-actions-stack">
              {canResumeMatch ? (
                <>
                  <button
                    type="button"
                    className="stage-btn primary"
                    id="btn-menu-resume"
                    onClick={resumeActiveMatch}
                  >
                    Resume Match (Move {Math.ceil(historyState.moves.length / 2)})
                  </button>
                  <button
                    type="button"
                    className="stage-btn"
                    id="btn-menu-new-match"
                    onClick={() => startFreshMatch(settings.aiLevelId, selectedSide)}
                  >
                    New Match
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="stage-btn primary"
                  id="btn-menu-play"
                  onClick={() => startFreshMatch(settings.aiLevelId, selectedSide)}
                >
                  Play Match
                </button>
              )}

              <button
                type="button"
                className="stage-btn"
                id="btn-menu-multiplayer"
                onClick={() => setMultiplayerOpen(true)}
              >
                Wi-Fi &amp; Bluetooth Multiplayer
              </button>

              <button
                type="button"
                className="stage-btn"
                id="btn-menu-levels"
                onClick={openLevelsStage}
              >
                Levels (1–10)
              </button>

              <button
                type="button"
                className="stage-btn"
                id="btn-menu-settings"
                onClick={() => setSettingsOpen(true)}
              >
                Settings, Worlds &amp; Themes
              </button>

              <div className="menu-install-slot">
                <PWAInstallButton variant="compact" />
              </div>
            </div>
          </div>
        </main>
      )}

      {/* Stage 2: 10-Tier Campaign Levels Screen */}
      {gameStage === 'levels' && (
        <section className="stage-overlay levels-stage" aria-label="Select AI Stage">
          <div className="levels-panel">
            <header className="levels-header">
              <button
                type="button"
                className="levels-back-btn"
                onClick={() => setGameStage('menu')}
              >
                Back
              </button>
              <div className="levels-title-wrap">
                <h1 className="levels-title">Select Stage</h1>
                <p className="levels-subtitle">
                  10 Tiers from Beginner (400) to Champion (2650) · Undo active on Tiers 1–6
                </p>
              </div>
              <div className="levels-side-toggle" role="group" aria-label="Select Piece Color">
                <button
                  type="button"
                  className={selectedSide === 'w' ? 'active' : ''}
                  onClick={() => setSelectedSide('w')}
                >
                  White
                </button>
                <button
                  type="button"
                  className={selectedSide === 'b' ? 'active' : ''}
                  onClick={() => setSelectedSide('b')}
                >
                  Black
                </button>
              </div>
            </header>

            <div className="levels-grid">
              {AI_LEVELS.map((tier) => {
                const selected = draftLevelId === tier.id;
                const casualUndo = tier.id <= 6;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    className={`level-card ${selected ? 'active' : ''}`}
                    onClick={() => setDraftLevelId(tier.id)}
                  >
                    <div className="level-card-top">
                      <span className="ai-tier-index">{String(tier.id).padStart(2, '0')}</span>
                      <span className="level-card-name">{tier.name}</span>
                      <span className="ai-tier-elo">{tier.elo} ELO</span>
                    </div>
                    <p className="level-card-tagline">{tier.tagline}</p>
                    <div className="level-card-meta">
                      {casualUndo ? 'Casual · Undo Enabled' : 'Ranked · No Takebacks'}
                    </div>
                  </button>
                );
              })}
            </div>

            <footer className="levels-footer">
              <div className="levels-footer-summary">
                <strong>
                  Stage {String(draftLevel.id).padStart(2, '0')} · {draftLevel.name} ({draftLevel.elo} ELO)
                </strong>
                <span>Playing {selectedSide === 'w' ? 'White' : 'Black'}</span>
              </div>
              <button
                type="button"
                className="stage-btn primary levels-start-btn"
                id="btn-levels-start"
                onClick={() => startFreshMatch(draftLevel.id, selectedSide)}
              >
                Start Stage {String(draftLevel.id).padStart(2, '0')}
              </button>
            </footer>
          </div>
        </section>
      )}

      {/* Stage 3: Active Match HUD (always mounted for engine bindings & hidden during menus) */}
      <button
        type="button"
        className="hud-btn mobile-only-restore-ui"
        id="btn-mobile-show-ui"
        onClick={handleRestoreUI}
        title="Show HUD Controls"
      >
        Show UI
      </button>

      {gameStage === 'playing' && historyState.inspectingPly !== null && (
        <div className="inspect-floating-pill">
          <span>Inspecting Move #{historyState.inspectingPly}</span>
          <button
            type="button"
            onClick={() => {
              const win = window as unknown as WizardWindow;
              win.wizardChess?.exitHistoryInspect?.();
            }}
          >
            Return to Live
          </button>
        </div>
      )}

      <div id="hud-top">
        <div className="hud-group" id="hud-left">
          <button
            type="button"
            className="brand-pill brand-menu-btn"
            onClick={openMenuStage}
            title="Return to Main Menu"
          >
            <img
              src="/assets/wizard-chess-emblem.png"
              alt=""
              className="brand-emblem-mini"
              width={20}
              height={20}
            />
            <span className="brand-title">Menu</span>
          </button>
          <div className="status-pill" id="status-pill">
            <span className="turn-dot" id="turn-dot"></span>
            <span id="turn-text">White to Move</span>
            <span className="mode-badge" id="mode-badge">White · Tactician (1400)</span>
          </div>
        </div>

        <button
          type="button"
          className={`hud-btn mobile-controls-trigger ${mobileSheetOpen ? 'active' : ''}`}
          id="btn-mobile-controls"
          aria-expanded={mobileSheetOpen}
          aria-controls="hud-right"
          onClick={() => setMobileSheetOpen((prev) => !prev)}
        >
          {mobileSheetOpen ? 'Close' : 'Controls'}
        </button>

        <div
          className={`mobile-sheet-backdrop ${mobileSheetOpen ? 'open' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            setMobileSheetOpen(false);
          }}
          aria-hidden="true"
        ></div>

        <div
          className={`hud-group ${mobileSheetOpen ? 'mobile-sheet-open' : ''}`}
          id="hud-right"
        >
          <div
            className="mobile-sheet-handle-wrap"
            onClick={(e) => {
              e.stopPropagation();
              setMobileSheetOpen(false);
            }}
            aria-hidden="true"
          >
            <div className="mobile-sheet-handle"></div>
          </div>

          <div className="mobile-sheet-header">
            <span className="mobile-sheet-title">Match Controls</span>
            <button
              type="button"
              className="mobile-sheet-close"
              id="btn-mobile-sheet-close"
              onClick={(e) => {
                e.stopPropagation();
                setMobileSheetOpen(false);
              }}
              aria-label="Close Controls"
            >
              Close
            </button>
          </div>

          <div className="mobile-sheet-section-label">Game Actions</div>

          <button
            className="hud-btn"
            id="btn-side-toggle"
            title="Switch between Playing as White and Playing as Black"
            onClick={() => setMobileSheetOpen(false)}
          >
            Play as Black
          </button>
          <button
            type="button"
            className="hud-btn"
            id="btn-undo"
            disabled={!historyState.canUndo}
            title={historyState.canUndo ? 'Take back last turn (Casual Tiers 1–6)' : 'Undo available in Casual tiers when moves exist'}
            onClick={() => {
              setMobileSheetOpen(false);
              handleUndoTurn();
            }}
          >
            Undo
          </button>
          <button
            className="hud-btn"
            id="btn-ai-move"
            title="Let the AI make the next move immediately"
            onClick={() => setMobileSheetOpen(false)}
          >
            AI Move
          </button>
          <button
            className="hud-btn"
            id="btn-reset"
            title="Start a fresh game on the altar"
            onClick={() => setMobileSheetOpen(false)}
          >
            New Game
          </button>

          <div className="hud-divider" aria-hidden="true"></div>
          <div className="mobile-sheet-section-label">
            <span>Camera Views</span>
            <span className="mobile-sheet-section-sub">Tap active view to flip</span>
          </div>

          <button
            className="hud-btn active"
            id="btn-cam-player"
            title="Player Camera (Click again to flip White / Black view)"
          >
            Player Cam
          </button>
          <button
            className="hud-btn"
            id="btn-cam-top"
            title="Overhead Board View (Click again to flip White / Black orientation)"
          >
            Overhead
          </button>
          <button
            className="hud-btn"
            id="btn-cam-side"
            title="Side Profile View (Click again to switch East / West side)"
          >
            Side
          </button>
          <button
            className="hud-btn"
            id="btn-cam-wide"
            title="Wide Cathedral View (Click again to switch North Rose / South Narthex)"
          >
            Cathedral
          </button>

          <div className="hud-divider" aria-hidden="true"></div>
          <div className="mobile-sheet-section-label">Voice, Stages &amp; Settings</div>

          <button
            type="button"
            className={`hud-btn ${voiceBarOpen ? 'active' : ''}`}
            id="btn-voice-cmd"
            title="Speak piece names and actions (Shortcut: V)"
            onClick={() => {
              setMobileSheetOpen(false);
              setVoiceBarOpen((prev) => !prev);
            }}
          >
            Voice [V]
          </button>

          <button
            type="button"
            className={`hud-btn ${historyOpen ? 'active' : ''}`}
            id="btn-history"
            title="Open Move History & PGN Chronicle (Shortcut: M)"
            onClick={() => {
              setMobileSheetOpen(false);
              setHistoryOpen((prev) => !prev);
            }}
          >
            Moves [M]
          </button>

          <button
            type="button"
            className={`hud-btn ${mpStatus.connected ? 'active' : ''}`}
            id="btn-multiplayer"
            title="Local Wi-Fi, Hotspot P2P & Bluetooth Multiplayer"
            onClick={() => {
              setMobileSheetOpen(false);
              setMultiplayerOpen(true);
            }}
          >
            {mpStatus.connected ? 'Live Peer' : 'Play Friend'}
          </button>

          <button
            type="button"
            className="hud-btn"
            id="btn-levels-nav"
            title="Switch Stage / AI Tier (1–10)"
            onClick={openLevelsStage}
          >
            Levels
          </button>

          <button
            type="button"
            className="hud-btn"
            id="btn-settings"
            title="Open AI Strength, Themes, Colors, and App Settings"
            onClick={() => {
              setMobileSheetOpen(false);
              setSettingsOpen(true);
            }}
          >
            Settings
          </button>

          <button
            className="hud-btn"
            id="btn-hide-ui"
            title="Toggle HUD visibility (Shortcut: H)"
            onClick={() => setMobileSheetOpen(false)}
          >
            Hide UI [H]
          </button>

          <PWAInstallButton variant="compact" />

          <div className="mobile-sheet-hint">
            <strong>Touch:</strong> Tap Piece to Move &nbsp;•&nbsp; 1-Finger Drag: Orbit &nbsp;•&nbsp; 2-Finger Drag: Pan &nbsp;•&nbsp; Pinch: Zoom
          </div>
        </div>
      </div>

      {gameStage === 'playing' && (
        <>
          <VoiceCommandBar
            open={voiceBarOpen}
            confirmBeforeBlunder={settings.confirmBeforeBlunder}
            pendingMove={historyState.pendingVoiceMove}
            onToggleConfirmBeforeBlunder={(val) => handleUpdateSettings({ confirmBeforeBlunder: val })}
            onConfirmPendingMove={() => {
              const win = window as unknown as WizardWindow;
              win.wizardChess?.confirmPendingVoiceMove?.();
            }}
            onCancelPendingMove={() => {
              const win = window as unknown as WizardWindow;
              win.wizardChess?.cancelPendingVoiceMove?.();
            }}
            onClose={() => setVoiceBarOpen(false)}
            onExecuteCommand={handleExecuteVoiceCommand}
          />

          <MoveHistoryDrawer
            open={historyOpen}
            moves={historyState.moves}
            pgnText={historyState.pgnText}
            inspectingPly={historyState.inspectingPly}
            onInspectPly={(ply) => {
              const win = window as unknown as WizardWindow;
              win.wizardChess?.inspectHistoryPly?.(ply);
            }}
            onExitInspect={() => {
              const win = window as unknown as WizardWindow;
              win.wizardChess?.exitHistoryInspect?.();
            }}
            onUndoMove={handleUndoTurn}
            canUndo={historyState.canUndo}
            onClose={() => setHistoryOpen(false)}
          />
        </>
      )}

      <div id="hud-bottom">
        <div className="hint-pill" id="controls-hint">
          <strong>Controls:</strong> Click Piece to Move &nbsp;•&nbsp; V: Voice &nbsp;•&nbsp; M: Moves &nbsp;•&nbsp; H: Hide UI
        </div>
        <div className="captured-pill" id="captured-tray"></div>
      </div>

      <div id="checkmate-overlay" role="status" aria-live="polite">
        <div className="checkmate-banner">
          <div className="checkmate-ornament">✦ &nbsp; Sanctum Judgment &nbsp; ✦</div>
          <div className="checkmate-crown" id="checkmate-crown">♔</div>
          <div className="checkmate-title" id="checkmate-title">Checkmate</div>
          <div className="checkmate-rule"></div>
          <div className="checkmate-subtitle" id="checkmate-subtitle">
            White Triumphs • The Black King Has Fallen
          </div>
          <div className="checkmate-actions">
            <button className="checkmate-btn" id="btn-checkmate-replay">
              Replay King Fall
            </button>
            <button className="checkmate-btn" id="btn-checkmate-newgame">
              New Game
            </button>
            <button
              type="button"
              className="checkmate-btn secondary"
              onClick={openLevelsStage}
            >
              Levels
            </button>
            <button className="checkmate-btn secondary" id="btn-checkmate-dismiss">
              Dismiss
            </button>
          </div>
        </div>
      </div>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={handleUpdateSettings}
      />

      <MultiplayerModal
        open={multiplayerOpen}
        status={mpStatus}
        onClose={() => setMultiplayerOpen(false)}
        onMatchReady={(color) => {
          setSelectedSide(color);
          setHasEnteredMatch(true);
          setGameStage('playing');
          const win = window as unknown as WizardWindow;
          win.wizardChess?.setSinglePlayerSide?.(color);
          win.wizardChess?.setMenuMode?.(false);
        }}
      />

      <OfflineIndicator />
    </>
  );
}
