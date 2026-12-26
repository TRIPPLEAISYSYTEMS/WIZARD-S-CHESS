import React, { useState } from 'react';
import {
  AI_LEVELS,
  DEFAULT_SETTINGS,
  DuelCameraMode,
  GraphicsQuality,
  PieceFinish,
  THEME_PRESETS,
  ThemeColors,
  WizardChessSettings,
} from './chessSettings';
import { PWAInstallButton } from './usePWAInstall';

type SettingsTab = 'ai' | 'theme' | 'app';

interface SettingsModalProps {
  open: boolean;
  settings: WizardChessSettings;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<WizardChessSettings>) => void;
}

const FINISH_OPTIONS: { id: PieceFinish; label: string }[] = [
  { id: 'stone', label: 'Stone' },
  { id: 'marble', label: 'Marble' },
  { id: 'metallic', label: 'Metallic' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onClose,
  onUpdateSettings,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('ai');

  if (!open) return null;

  const updateColor = <K extends keyof ThemeColors>(key: K, value: ThemeColors[K]) => {
    onUpdateSettings({
      themePresetId: 'custom',
      colors: {
        ...settings.colors,
        [key]: value,
      },
    });
  };

  const applyPreset = (presetId: string) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onUpdateSettings({
      themePresetId: preset.id,
      colors: { ...preset.colors },
    });
  };

  const resetTheme = () => {
    onUpdateSettings({
      themePresetId: DEFAULT_SETTINGS.themePresetId,
      colors: { ...DEFAULT_SETTINGS.colors },
    });
  };

  return (
    <div
      className="settings-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div className="settings-panel" onClick={(e) => e.stopPropagation()}>
        <div className="settings-header">
          <div>
            <h2 id="settings-modal-title" className="settings-title">
              Sanctuary Settings
            </h2>
            <p className="settings-subtitle">
              10-Tier AI Ladder · Live Board &amp; Piece Themes · Android &amp; Graphics
            </p>
          </div>
          <button
            type="button"
            className="settings-close-btn"
            onClick={onClose}
            aria-label="Close Settings"
          >
            Close
          </button>
        </div>

        <div className="settings-tabs" role="tablist" aria-label="Settings Categories">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ai'}
            className={`settings-tab ${activeTab === 'ai' ? 'active' : ''}`}
            onClick={() => setActiveTab('ai')}
          >
            AI Opponent
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'theme'}
            className={`settings-tab ${activeTab === 'theme' ? 'active' : ''}`}
            onClick={() => setActiveTab('theme')}
          >
            Themes &amp; Colors
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'app'}
            className={`settings-tab ${activeTab === 'app' ? 'active' : ''}`}
            onClick={() => setActiveTab('app')}
          >
            Graphics &amp; App
          </button>
        </div>

        <div className="settings-body">
          {activeTab === 'ai' && (
            <div className="settings-section">
              <div className="settings-section-head">
                <h3>Select Opponent Strength</h3>
                <span className="settings-meta-note">10 Tiers · Beginner to Champion</span>
              </div>
              <div className="ai-tier-grid">
                {AI_LEVELS.map((tier) => {
                  const selected = settings.aiLevelId === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      className={`ai-tier-row ${selected ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ aiLevelId: tier.id })}
                    >
                      <div className="ai-tier-main">
                        <span className="ai-tier-index">{String(tier.id).padStart(2, '0')}</span>
                        <div className="ai-tier-info">
                          <span className="ai-tier-name">{tier.name}</span>
                          <span className="ai-tier-tagline">{tier.tagline}</span>
                        </div>
                      </div>
                      <span className="ai-tier-elo">{tier.elo} ELO</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'theme' && (
            <div className="settings-section">
              <div className="settings-section-head">
                <h3>Curated Cathedral Themes</h3>
                <button type="button" className="settings-text-btn" onClick={resetTheme}>
                  Reset Default
                </button>
              </div>

              <div className="theme-preset-grid">
                {THEME_PRESETS.map((preset) => {
                  const active = settings.themePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`theme-preset-card ${active ? 'active' : ''}`}
                      onClick={() => applyPreset(preset.id)}
                    >
                      <div className="theme-swatches" aria-hidden="true">
                        <span style={{ background: preset.colors.lightPiece }} />
                        <span style={{ background: preset.colors.darkPiece }} />
                        <span style={{ background: preset.colors.lightSquare }} />
                        <span style={{ background: preset.colors.darkSquare }} />
                        <span style={{ background: preset.colors.trimMetal }} />
                      </div>
                      <div className="theme-preset-copy">
                        <span className="theme-preset-name">{preset.name}</span>
                        <span className="theme-preset-sub">{preset.subtitle}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="settings-divider" />

              <div className="settings-section-head">
                <h3>Custom Colors &amp; Material Finishes</h3>
                <span className="settings-meta-note">Updates 3D scene live</span>
              </div>

              <div className="custom-colors-grid">
                <label className="color-field">
                  <span>Light Pieces</span>
                  <div className="color-input-row">
                    <input
                      type="color"
                      value={settings.colors.lightPiece}
                      onChange={(e) => updateColor('lightPiece', e.target.value)}
                    />
                    <code>{settings.colors.lightPiece.toUpperCase()}</code>
                  </div>
                </label>

                <label className="color-field">
                  <span>Dark Pieces</span>
                  <div className="color-input-row">
                    <input
                      type="color"
                      value={settings.colors.darkPiece}
                      onChange={(e) => updateColor('darkPiece', e.target.value)}
                    />
                    <code>{settings.colors.darkPiece.toUpperCase()}</code>
                  </div>
                </label>

                <label className="color-field">
                  <span>Light Squares</span>
                  <div className="color-input-row">
                    <input
                      type="color"
                      value={settings.colors.lightSquare}
                      onChange={(e) => updateColor('lightSquare', e.target.value)}
                    />
                    <code>{settings.colors.lightSquare.toUpperCase()}</code>
                  </div>
                </label>

                <label className="color-field">
                  <span>Dark Squares</span>
                  <div className="color-input-row">
                    <input
                      type="color"
                      value={settings.colors.darkSquare}
                      onChange={(e) => updateColor('darkSquare', e.target.value)}
                    />
                    <code>{settings.colors.darkSquare.toUpperCase()}</code>
                  </div>
                </label>

                <label className="color-field">
                  <span>Altar Trim Metal</span>
                  <div className="color-input-row">
                    <input
                      type="color"
                      value={settings.colors.trimMetal}
                      onChange={(e) => updateColor('trimMetal', e.target.value)}
                    />
                    <code>{settings.colors.trimMetal.toUpperCase()}</code>
                  </div>
                </label>

                <label className="color-field">
                  <span>Brazier Fire Glow</span>
                  <div className="color-input-row">
                    <input
                      type="color"
                      value={settings.colors.flameAccent}
                      onChange={(e) => updateColor('flameAccent', e.target.value)}
                    />
                    <code>{settings.colors.flameAccent.toUpperCase()}</code>
                  </div>
                </label>

                <label className="color-field">
                  <span>Window Light Tint</span>
                  <div className="color-input-row">
                    <input
                      type="color"
                      value={settings.colors.ambientTint}
                      onChange={(e) => updateColor('ambientTint', e.target.value)}
                    />
                    <code>{settings.colors.ambientTint.toUpperCase()}</code>
                  </div>
                </label>

                <label className="color-field">
                  <span>HUD Accent Color</span>
                  <div className="color-input-row">
                    <input
                      type="color"
                      value={settings.colors.uiAccent}
                      onChange={(e) => updateColor('uiAccent', e.target.value)}
                    />
                    <code>{settings.colors.uiAccent.toUpperCase()}</code>
                  </div>
                </label>
              </div>

              <div className="finish-row-grid">
                <div className="finish-group">
                  <span className="finish-label">Light Piece Finish</span>
                  <div className="segmented-control">
                    {FINISH_OPTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={settings.colors.lightFinish === f.id ? 'active' : ''}
                        onClick={() => updateColor('lightFinish', f.id)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="finish-group">
                  <span className="finish-label">Dark Piece Finish</span>
                  <div className="segmented-control">
                    {FINISH_OPTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={settings.colors.darkFinish === f.id ? 'active' : ''}
                        onClick={() => updateColor('darkFinish', f.id)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'app' && (
            <div className="settings-section">
              <div className="settings-section-head">
                <h3>3D Graphics &amp; Combat Camera</h3>
              </div>

              <div className="app-control-list">
                <div className="app-control-row">
                  <div>
                    <div className="app-control-title">Graphics Quality</div>
                    <div className="app-control-desc">Controls resolution scaling, shadows, and ambient dust motes</div>
                  </div>
                  <div className="segmented-control">
                    {(['high', 'balanced', 'performance'] as GraphicsQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        className={settings.graphicsQuality === q ? 'active' : ''}
                        onClick={() => onUpdateSettings({ graphicsQuality: q })}
                      >
                        {q === 'high' ? 'High' : q === 'balanced' ? 'Balanced' : 'Fast'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="app-control-row">
                  <div>
                    <div className="app-control-title">Duel Capture Camera</div>
                    <div className="app-control-desc">Camera motion during melee strikes and piece collapses</div>
                  </div>
                  <div className="segmented-control">
                    {(['cinematic', 'subtle', 'off'] as DuelCameraMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={settings.duelCameraMode === m ? 'active' : ''}
                        onClick={() => onUpdateSettings({ duelCameraMode: m })}
                      >
                        {m === 'cinematic' ? 'Cinematic' : m === 'subtle' ? 'Subtle' : 'Static'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="app-control-row">
                  <div>
                    <div className="app-control-title">Sanctum Audio Effects</div>
                    <div className="app-control-desc">Synthesized stone slides, sword strikes, falls, and crumbles</div>
                  </div>
                  <div className="segmented-control">
                    <button
                      type="button"
                      className={settings.soundEnabled ? 'active' : ''}
                      onClick={() => onUpdateSettings({ soundEnabled: true })}
                    >
                      On
                    </button>
                    <button
                      type="button"
                      className={!settings.soundEnabled ? 'active' : ''}
                      onClick={() => onUpdateSettings({ soundEnabled: false })}
                    >
                      Off
                    </button>
                  </div>
                </div>

                <div className="app-control-row">
                  <div>
                    <div className="app-control-title">Spoken Piece Voices</div>
                    <div className="app-control-desc">Pieces tremble, beg in fear, taunt enemies, and cheer allies aloud</div>
                  </div>
                  <div className="segmented-control">
                    <button
                      type="button"
                      className={settings.pieceVoicesEnabled ? 'active' : ''}
                      onClick={() => onUpdateSettings({ pieceVoicesEnabled: true })}
                    >
                      On
                    </button>
                    <button
                      type="button"
                      className={!settings.pieceVoicesEnabled ? 'active' : ''}
                      onClick={() => onUpdateSettings({ pieceVoicesEnabled: false })}
                    >
                      Off
                    </button>
                  </div>
                </div>
              </div>

              <div className="settings-divider" />

              <div className="settings-section-head">
                <h3>Android App &amp; APK Packaging</h3>
              </div>

              <div className="apk-card">
                <div className="apk-card-row">
                  <PWAInstallButton variant="panel" />
                </div>
                <p className="apk-build-note">
                  Native Android Capacitor project and GitHub Actions APK pipeline are included. Push to GitHub or trigger the <strong>Build Android APK</strong> workflow to download the compiled <code>.apk</code> artifact, or run <code>npm run apk:debug</code> locally with Android SDK installed.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
