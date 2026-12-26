import { useEffect, useRef, useState } from 'react';
import { initWizardChess } from './wizardChessEngine.js';
import { loadWizardSettings, WizardChessSettings } from './chessSettings';
import { SettingsModal } from './SettingsModal';
import { OfflineIndicator, PWAInstallButton } from './usePWAInstall';
import { VoiceCommandBar } from './VoiceCommandBar';
import type { ParsedVoiceOutcome } from './voiceChessParser';

type WizardWindow = Window & {
  wizardChess?: {
    toggleUI?: (force?: boolean) => void;
    applySettings?: (patch: Partial<WizardChessSettings>) => WizardChessSettings;
    getSettings?: () => WizardChessSettings;
    executeVoiceCommand?: (transcript: string) => ParsedVoiceOutcome;
  };
};

export default function App() {
  const initializedRef = useRef(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [voiceBarOpen, setVoiceBarOpen] = useState(false);
  const [settings, setSettings] = useState<WizardChessSettings>(() => loadWizardSettings());

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    initWizardChess({
      onOpenSettings: () => setSettingsOpen(true),
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      const typingInInput = targetTag === 'input' || targetTag === 'textarea';
      if (e.key === 'Escape') {
        setMobileSheetOpen(false);
        setSettingsOpen(false);
        setVoiceBarOpen(false);
        return;
      }
      if (!typingInInput && (e.key === 'v' || e.key === 'V')) {
        setVoiceBarOpen((prev) => !prev);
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
  }, []);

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

  return (
    <>
      <div id="loading-overlay">
        <div className="loader-title">Wizard Chess</div>
        <div className="loader-bar-wrap">
          <div className="loader-bar" id="loader-bar"></div>
        </div>
        <div id="loader-text">Summoning Sanctum Architecture &amp; Sculpted Pieces...</div>
      </div>

      <div id="canvas-container"></div>
      <div id="piece-callouts-layer" aria-live="polite"></div>

      <button
        type="button"
        className="hud-btn mobile-only-restore-ui"
        id="btn-mobile-show-ui"
        onClick={handleRestoreUI}
        title="Show HUD Controls"
      >
        Show UI
      </button>

      <div id="hud-top">
        <div className="hud-group" id="hud-left">
          <div className="brand-pill">
            <span className="brand-title">Wizard Chess</span>
          </div>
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
            <span className="mobile-sheet-title">Controls</span>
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
          <div className="mobile-sheet-section-label">Voice, Display &amp; Settings</div>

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

      <VoiceCommandBar
        open={voiceBarOpen}
        onClose={() => setVoiceBarOpen(false)}
        onExecuteCommand={handleExecuteVoiceCommand}
      />

      <div id="hud-bottom">
        <div className="hint-pill" id="controls-hint">
          <strong>Controls:</strong> Click Piece to Move &nbsp;•&nbsp; V: Voice Cmd &nbsp;•&nbsp; Left-Drag: Orbit &nbsp;•&nbsp; Scroll: Zoom &nbsp;•&nbsp; H: Hide UI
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

      <OfflineIndicator />
    </>
  );
}
