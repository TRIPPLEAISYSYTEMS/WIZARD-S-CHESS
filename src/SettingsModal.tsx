import React, { useState } from 'react';
import {
  AI_LEVELS,
  DEFAULT_SETTINGS,
  DuelCameraMode,
  GraphicsQuality,
  LOCATION_PRESETS,
  PieceFinish,
  THEME_PRESETS,
  ThemeColors,
  WizardChessSettings,
} from './chessSettings';
import { getTotalUniquePhraseCount } from './pieceDialogue';
import { ChessPieceType, getPieceVoiceProfile } from './pieceDialogue';
import { soundFX, VoiceEngineMode } from './soundFX';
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

const AUDITION_PIECES: ChessPieceType[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onClose,
  onUpdateSettings,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('ai');
  const [auditionColor, setAuditionColor] = useState<'w' | 'b'>('w');
  const [lastAuditioned, setLastAuditioned] = useState<string>('');

  if (!open) return null;

  const voiceStatus = soundFX.getVoiceEngineStatus();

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

  const handleAudition = (pieceType: ChessPieceType) => {
    const prof = getPieceVoiceProfile(pieceType);
    soundFX.auditionPieceVoice(pieceType, auditionColor);
    setLastAuditioned(
      `${auditionColor === 'w' ? 'White' : 'Black'} ${prof.title} (${prof.characterLabel})`
    );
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
              10-Tier AI Ladder · Live Board &amp; Piece Themes · Audio &amp; Battery Presets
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
            AI &amp; Match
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
            Voices, Graphics &amp; App
          </button>
        </div>

        <div className="settings-body">
          {activeTab === 'ai' && (
            <div className="settings-section">
              <div className="settings-section-head">
                <h3>Select Opponent Strength</h3>
                <span className="settings-meta-note">10 Tiers · Beginner to Champion (Undo enabled Levels 1–6)</span>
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

              <div className="settings-divider" />

              <div className="app-control-list">
                <div className="app-control-row">
                  <div>
                    <div className="app-control-title">AI Move Delay ({settings.aiMoveDelayMs} ms)</div>
                    <div className="app-control-desc">Pause before opponent pieces reply so strikes and dialogue settle</div>
                  </div>
                  <div className="slider-control-wrap">
                    <input
                      type="range"
                      min={0}
                      max={2000}
                      step={50}
                      value={settings.aiMoveDelayMs}
                      onChange={(e) => onUpdateSettings({ aiMoveDelayMs: Number(e.target.value) })}
                      aria-label="AI Move Delay in milliseconds"
                    />
                  </div>
                </div>

                <div className="app-control-row">
                  <div>
                    <div className="app-control-title">Confirm Before Blunder (Voice)</div>
                    <div className="app-control-desc">Highlight target square and ask to confirm voice captures or King moves</div>
                  </div>
                  <div className="segmented-control">
                    <button
                      type="button"
                      className={settings.confirmBeforeBlunder ? 'active' : ''}
                      onClick={() => onUpdateSettings({ confirmBeforeBlunder: true })}
                    >
                      On
                    </button>
                    <button
                      type="button"
                      className={!settings.confirmBeforeBlunder ? 'active' : ''}
                      onClick={() => onUpdateSettings({ confirmBeforeBlunder: false })}
                    >
                      Off
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'theme' && (
            <div className="settings-section">
              <div className="settings-section-head">
                <h3>3D Arena Locations (6 Worlds)</h3>
                <span className="settings-meta-note">Instant swap · Zero reload</span>
              </div>

              <div className="location-grid">
                {LOCATION_PRESETS.map((loc) => {
                  const active = settings.locationId === loc.id;
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      className={`location-card ${active ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ locationId: loc.id })}
                    >
                      <div
                        className="location-swatch"
                        style={{
                          background: `linear-gradient(180deg, ${loc.skyTop}, ${loc.skyBottom})`,
                          borderColor: loc.accentColor,
                        }}
                        aria-hidden="true"
                      />
                      <div className="location-copy">
                        <span className="location-name">{loc.name}</span>
                        <span className="location-sub">{loc.subtitle}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="settings-divider" />

              <div className="settings-section-head">
                <h3>Curated Piece &amp; Board Themes</h3>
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
                    <div className="app-control-desc">Fast is tuned for smooth 60 FPS on phones; Battery disables shadows &amp; motes</div>
                  </div>
                  <div className="segmented-control">
                    {(['high', 'balanced', 'performance', 'battery_saver'] as GraphicsQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        className={settings.graphicsQuality === q ? 'active' : ''}
                        onClick={() => onUpdateSettings({ graphicsQuality: q })}
                      >
                        {q === 'high'
                          ? 'High'
                          : q === 'balanced'
                            ? 'Balanced'
                            : q === 'performance'
                              ? 'Fast'
                              : 'Battery'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="app-control-row">
                  <div>
                    <div className="app-control-title">Duel Capture Auto-Focus</div>
                    <div className="app-control-desc">Camera framing during melee strikes and ground collapses</div>
                  </div>
                  <div className="segmented-control">
                    {(['cinematic', 'subtle', 'off'] as DuelCameraMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={settings.duelCameraMode === m ? 'active' : ''}
                        onClick={() => onUpdateSettings({ duelCameraMode: m })}
                      >
                        {m === 'cinematic' ? 'Cinematic' : m === 'subtle' ? 'Subtle' : 'Off'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="app-control-row">
                  <div>
                    <div className="app-control-title">King Fall Slow-Mo &amp; Shake</div>
                    <div className="app-control-desc">Dramatic slow-motion collapse and stone tremor upon Checkmate</div>
                  </div>
                  <div className="segmented-control">
                    <button
                      type="button"
                      className={settings.kingFallDramatic ? 'active' : ''}
                      onClick={() => onUpdateSettings({ kingFallDramatic: true })}
                    >
                      Dramatic
                    </button>
                    <button
                      type="button"
                      className={!settings.kingFallDramatic ? 'active' : ''}
                      onClick={() => onUpdateSettings({ kingFallDramatic: false })}
                    >
                      Calm
                    </button>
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
                    <div className="app-control-desc">Unique vocal personas for King, Queen, Rook, Bishop, Knight &amp; Pawn</div>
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

                <div className="app-control-row">
                  <div>
                    <div className="app-control-title">Voice Ducking &amp; Cooldowns</div>
                    <div className="app-control-desc">Lowers combat SFX while speaking and prevents stacked chain voices</div>
                  </div>
                  <div className="segmented-control">
                    <button
                      type="button"
                      className={settings.voiceDucking ? 'active' : ''}
                      onClick={() => onUpdateSettings({ voiceDucking: true })}
                    >
                      On
                    </button>
                    <button
                      type="button"
                      className={!settings.voiceDucking ? 'active' : ''}
                      onClick={() => onUpdateSettings({ voiceDucking: false })}
                    >
                      Off
                    </button>
                  </div>
                </div>

                <div className="app-control-row">
                  <div>
                    <div className="app-control-title">Voice Engine</div>
                    <div className="app-control-desc">
                      {voiceStatus.bundledCount} bundled studio MP3s · {getTotalUniquePhraseCount().toLocaleString()} unique phrases
                      {voiceStatus.neuralAvailable ? ` · Live AI ready` : ' · Offline Ready'}
                    </div>
                  </div>
                  <div className="segmented-control">
                    {(['auto', 'neural', 'device'] as VoiceEngineMode[]).map((ve) => (
                      <button
                        key={ve}
                        type="button"
                        className={settings.voiceEngine === ve ? 'active' : ''}
                        onClick={() => onUpdateSettings({ voiceEngine: ve })}
                      >
                        {ve === 'auto' ? 'Auto' : ve === 'neural' ? 'Studio AI' : 'Offline'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="audition-card">
                <div className="settings-section-head">
                  <h3>Audition Piece Voices</h3>
                  <div className="segmented-control">
                    <button
                      type="button"
                      className={auditionColor === 'w' ? 'active' : ''}
                      onClick={() => setAuditionColor('w')}
                    >
                      White
                    </button>
                    <button
                      type="button"
                      className={auditionColor === 'b' ? 'active' : ''}
                      onClick={() => setAuditionColor('b')}
                    >
                      Black
                    </button>
                  </div>
                </div>
                <div className="audition-grid">
                  {AUDITION_PIECES.map((p) => {
                    const prof = getPieceVoiceProfile(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        className="audition-btn"
                        onClick={() => handleAudition(p)}
                      >
                        <strong>{prof.title}</strong>
                        <span>{prof.characterLabel}</span>
                      </button>
                    );
                  })}
                </div>
                {lastAuditioned && (
                  <div className="audition-status">Speaking: {lastAuditioned}</div>
                )}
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
                  Native Android Capacitor project and GitHub Actions APK pipeline are included. Debug builds assemble cleanly with <code>npm run apk:debug</code>, and signed release APKs build automatically when GitHub keystore secrets are provided.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
