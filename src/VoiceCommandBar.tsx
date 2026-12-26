import React, { useEffect, useRef, useState } from 'react';
import type { ParsedVoiceOutcome } from './voiceChessParser';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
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

interface VoiceCommandBarProps {
  open: boolean;
  onClose: () => void;
  onExecuteCommand: (transcript: string) => ParsedVoiceOutcome | null;
}

const SAMPLE_VOICE_COMMANDS = [
  'Pawn to e4',
  'Knight to f3',
  'Queen takes Pawn',
  'Castle kingside',
];

export const VoiceCommandBar: React.FC<VoiceCommandBarProps> = ({
  open,
  onClose,
  onExecuteCommand,
}) => {
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [transcriptInput, setTranscriptInput] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err' | 'info'; text: string }>({
    tone: 'info',
    text: 'Name a piece and action, e.g. "Knight to f3" or "Queen takes Pawn".',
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

  const runCommand = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const res = onExecuteRef.current(trimmed);
    if (!res) return;
    if (res.kind === 'error') {
      setFeedback({ tone: 'err', text: res.message });
    } else {
      setFeedback({ tone: 'ok', text: res.label });
    }
  };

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
          text: 'Listening... say a piece & move (e.g. "Knight to f3", "Queen takes Bishop").',
        });
      };

      rec.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript || '';
          if (result.isFinal) {
            finalText += ` ${text}`;
          } else {
            interim += ` ${text}`;
          }
        }
        const display = (finalText || interim).trim();
        if (display) {
          setTranscriptInput(display);
        }
        if (finalText.trim()) {
          runCommand(finalText.trim());
        }
      };

      rec.onerror = (ev) => {
        const errCode = ev?.error || 'unknown';
        setListening(false);
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          setFeedback({
            tone: 'err',
            text: 'Microphone permission blocked. Allow mic access or type your command below.',
          });
        } else if (errCode === 'no-speech') {
          setFeedback({
            tone: 'info',
            text: 'No speech detected. Tap Listen to try again or type a command.',
          });
        } else {
          setFeedback({
            tone: 'err',
            text: `Voice input paused (${errCode}). Type a command or tap Listen again.`,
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
    if (open) {
      startListening();
    } else {
      stopListening();
    }
    return () => {
      stopListening();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="voice-dock" role="region" aria-label="Voice Command Controls">
      <div className="voice-dock-top">
        <div className="voice-dock-status">
          <button
            type="button"
            className={`voice-mic-btn ${listening ? 'listening' : ''}`}
            onClick={() => (listening ? stopListening() : startListening())}
          >
            {listening ? 'Stop Mic' : 'Listen'}
          </button>
          <span className={`voice-feedback tone-${feedback.tone}`}>{feedback.text}</span>
        </div>
        <button type="button" className="voice-close-btn" onClick={onClose} aria-label="Close Voice Command Bar">
          Close
        </button>
      </div>

      <form
        className="voice-form"
        onSubmit={(e) => {
          e.preventDefault();
          runCommand(transcriptInput);
        }}
      >
        <input
          type="text"
          className="voice-text-input"
          value={transcriptInput}
          onChange={(e) => setTranscriptInput(e.target.value)}
          placeholder='Speak or type: "Knight to f3", "Queen takes Pawn", "Castle kingside"...'
          aria-label="Voice command text"
        />
        <button type="submit" className="voice-submit-btn">
          Execute
        </button>
      </form>

      <div className="voice-samples">
        {SAMPLE_VOICE_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            className="voice-sample-btn"
            onClick={() => {
              setTranscriptInput(cmd);
              runCommand(cmd);
            }}
          >
            {cmd}
          </button>
        ))}
      </div>
    </div>
  );
};
