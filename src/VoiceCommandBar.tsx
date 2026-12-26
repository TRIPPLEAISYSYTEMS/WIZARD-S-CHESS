import React, { useEffect, useRef, useState } from 'react';
import type { LegalVoiceMove, ParsedVoiceOutcome } from './voiceChessParser';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}

export interface PendingVoiceMove {
  move: LegalVoiceMove;
  label: string;
  reason: string;
}

interface VoiceCommandBarProps {
  open: boolean;
  confirmBeforeBlunder: boolean;
  pendingMove: PendingVoiceMove | null;
  onToggleConfirmBeforeBlunder: (val: boolean) => void;
  onConfirmPendingMove: () => void;
  onCancelPendingMove: () => void;
  onClose: () => void;
  onExecuteCommand: (transcript: string) => ParsedVoiceOutcome | null;
}

const SAMPLE_VOICE_COMMANDS = [
  'Pawn to e4',
  'Knight to f3',
  'Queen takes d5',
  'Castle kingside',
];

const CHEAT_SHEET_ITEMS: Array<{ cmd: string; desc: string }> = [
  { cmd: '"Pawn to e4"', desc: 'Advance piece to square' },
  { cmd: '"Knight to f3"', desc: 'Jump piece to square' },
  { cmd: '"Queen takes d5"', desc: 'Capture on square or piece' },
  { cmd: '"Castle kingside"', desc: 'Short or long castling' },
  { cmd: '"Confirm" / "Cancel"', desc: 'Lock or abort risky moves' },
  { cmd: '"Undo move"', desc: 'Take back casual turn' },
];

export const VoiceCommandBar: React.FC<VoiceCommandBarProps> = ({
  open,
  confirmBeforeBlunder,
  pendingMove,
  onToggleConfirmBeforeBlunder,
  onConfirmPendingMove,
  onCancelPendingMove,
  onClose,
  onExecuteCommand,
}) => {
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [confidencePct, setConfidencePct] = useState<number | null>(null);
  const [transcriptInput, setTranscriptInput] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err' | 'info' | 'warn'; text: string }>({
    tone: 'info',
    text: 'Tap Start Mic when ready, or type / pick a command below.',
  });

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onExecuteRef = useRef(onExecuteCommand);
  onExecuteRef.current = onExecuteCommand;

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if already stopped
      }
    }
    setListening(false);
  };

  const runCommand = (text: string, confidenceScore?: number) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (typeof confidenceScore === 'number' && !Number.isNaN(confidenceScore) && confidenceScore > 0) {
      setConfidencePct(Math.max(12, Math.min(100, Math.round(confidenceScore * 100))));
    } else {
      setConfidencePct(100);
    }
    const res = onExecuteRef.current(trimmed);
    if (!res) return;
    if (res.kind === 'error') {
      setFeedback({ tone: 'err', text: res.message });
    } else if (res.kind === 'pending_confirm') {
      setFeedback({ tone: 'warn', text: `${res.label} — tap Confirm or say "Confirm".` });
    } else {
      setFeedback({ tone: 'ok', text: res.label });
    }
  };

  // Microphone permission is requested LAZILY only when the user explicitly clicks Start Mic
  const startListening = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setSpeechSupported(false);
      setListening(false);
      setFeedback({
        tone: 'info',
        text: 'Browser speech mic unavailable here — type a voice command below or tap a quick phrase.',
      });
      return;
    }

    stopListening();
    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      rec.maxAlternatives = 2;

      rec.onstart = () => {
        setListening(true);
        setFeedback({
          tone: 'info',
          text: 'Listening... say a piece & move (e.g. "Knight to f3", "Queen takes d5").',
        });
      };

      rec.onresult = (event) => {
        let interim = '';
        let finalText = '';
        let bestConf = 0;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const alt = result[0];
          const text = alt?.transcript || '';
          if (typeof alt?.confidence === 'number' && alt.confidence > 0) {
            bestConf = Math.max(bestConf, alt.confidence);
          }
          if (result.isFinal) {
            finalText += ` ${text}`;
          } else {
            interim += ` ${text}`;
          }
        }
        if (bestConf > 0) {
          setConfidencePct(Math.max(10, Math.min(100, Math.round(bestConf * 100))));
        }
        const display = (finalText || interim).trim();
        if (display) {
          setTranscriptInput(display);
        }
        if (finalText.trim()) {
          runCommand(finalText.trim(), bestConf > 0 ? bestConf : 0.92);
        }
      };

      rec.onerror = (ev) => {
        const errCode = ev?.error || 'unknown';
        setListening(false);
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          setFeedback({
            tone: 'err',
            text: 'Microphone permission denied. Allow mic access or type your command below.',
          });
        } else if (errCode === 'no-speech') {
          setFeedback({
            tone: 'info',
            text: 'No speech detected. Tap Start Mic to try again or type a command.',
          });
        } else {
          setFeedback({
            tone: 'err',
            text: `Voice input paused (${errCode}). Type a command or tap Start Mic.`,
          });
        }
      };

      rec.onend = () => {
        setListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setSpeechSupported(false);
      setListening(false);
      setFeedback({
        tone: 'info',
        text: 'Voice mic unavailable — type your command below.',
      });
    }
  };

  useEffect(() => {
    if (!open) {
      stopListening();
    }
    return () => {
      stopListening();
    };
  }, [open]);

  if (!open) return null;

  const confValue = confidencePct ?? 0;
  const confTone =
    confValue >= 80 ? 'high' : confValue >= 55 ? 'mid' : confValue > 0 ? 'low' : 'idle';

  return (
    <div className="voice-dock" role="region" aria-label="Voice Command Controls">
      <div className="voice-dock-top">
        <div className="voice-dock-status">
          <button
            type="button"
            className={`voice-mic-btn ${listening ? 'listening' : ''}`}
            disabled={!speechSupported && listening}
            onClick={() => (listening ? stopListening() : startListening())}
          >
            {listening ? 'Stop Mic' : 'Start Mic'}
          </button>
          <span className={`voice-feedback tone-${feedback.tone}`}>{feedback.text}</span>
        </div>
        <div className="voice-dock-actions">
          <button
            type="button"
            className={`voice-chip-btn ${confirmBeforeBlunder ? 'active' : ''}`}
            onClick={() => onToggleConfirmBeforeBlunder(!confirmBeforeBlunder)}
            title="Require confirmation before voice-triggered captures or King moves"
          >
            Guard: {confirmBeforeBlunder ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            className={`voice-chip-btn ${cheatSheetOpen ? 'active' : ''}`}
            onClick={() => setCheatSheetOpen((prev) => !prev)}
          >
            Commands
          </button>
          <button type="button" className="voice-close-btn" onClick={onClose} aria-label="Close Voice Command Bar">
            Close
          </button>
        </div>
      </div>

      {pendingMove && (
        <div className="voice-confirm-banner" role="alert">
          <div className="voice-confirm-copy">
            <strong>Confirm Move</strong>
            <span>{pendingMove.label} ({pendingMove.reason})</span>
          </div>
          <div className="voice-confirm-btns">
            <button
              type="button"
              className="voice-confirm-accept"
              onClick={onConfirmPendingMove}
            >
              Confirm
            </button>
            <button
              type="button"
              className="voice-confirm-cancel"
              onClick={onCancelPendingMove}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <form
        className="voice-form"
        onSubmit={(e) => {
          e.preventDefault();
          runCommand(transcriptInput, 1);
        }}
      >
        <input
          type="text"
          className="voice-text-input"
          value={transcriptInput}
          onChange={(e) => setTranscriptInput(e.target.value)}
          placeholder='Speak or type: "Knight to f3", "Queen takes d5", "Castle kingside"...'
          aria-label="Voice command text"
        />
        <button type="submit" className="voice-submit-btn">
          Execute
        </button>
      </form>

      <div className="voice-bottom-row">
        <div className="voice-samples">
          {SAMPLE_VOICE_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              className="voice-sample-btn"
              onClick={() => {
                setTranscriptInput(cmd);
                runCommand(cmd, 1);
              }}
            >
              {cmd}
            </button>
          ))}
        </div>

        <div className="voice-confidence" title="Voice recognition confidence">
          <span className="voice-confidence-label">
            Confidence {confidencePct !== null ? `${confidencePct}%` : '—'}
          </span>
          <div className="voice-confidence-track" aria-hidden="true">
            <div
              className={`voice-confidence-fill tone-${confTone}`}
              style={{ width: `${confValue}%` }}
            />
          </div>
        </div>
      </div>

      {cheatSheetOpen && (
        <div className="voice-cheatsheet">
          {CHEAT_SHEET_ITEMS.map((item) => (
            <button
              key={item.cmd}
              type="button"
              className="voice-cheatsheet-item"
              onClick={() => {
                const clean = item.cmd.replace(/"/g, '').split('/')[0].trim();
                setTranscriptInput(clean);
                runCommand(clean, 1);
              }}
            >
              <code>{item.cmd}</code>
              <span>{item.desc}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
