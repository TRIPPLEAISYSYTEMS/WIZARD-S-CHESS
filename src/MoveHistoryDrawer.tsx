import React, { useState } from 'react';

export interface HistoryMoveEntry {
  ply: number;
  color: 'w' | 'b';
  san: string;
  pieceType: string;
  fromAlg: string;
  toAlg: string;
  capture: boolean;
}

interface MoveHistoryDrawerProps {
  open: boolean;
  moves: HistoryMoveEntry[];
  pgnText: string;
  inspectingPly: number | null;
  onInspectPly: (ply: number) => void;
  onExitInspect: () => void;
  onUndoMove: () => void;
  canUndo: boolean;
  onClose: () => void;
}

export const MoveHistoryDrawer: React.FC<MoveHistoryDrawerProps> = ({
  open,
  moves,
  pgnText,
  inspectingPly,
  onInspectPly,
  onExitInspect,
  onUndoMove,
  canUndo,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const pairs: Array<{
    moveNum: number;
    white?: HistoryMoveEntry;
    black?: HistoryMoveEntry;
  }> = [];

  for (let i = 0; i < moves.length; i += 2) {
    pairs.push({
      moveNum: Math.floor(i / 2) + 1,
      white: moves[i],
      black: moves[i + 1],
    });
  }

  const handleCopyPgn = async () => {
    try {
      await navigator.clipboard?.writeText(pgnText || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure in restricted iframes
    }
  };

  return (
    <aside className="history-drawer" role="region" aria-label="Move History & PGN">
      <div className="history-drawer-header">
        <div>
          <h3 className="history-drawer-title">Chronicle &amp; PGN</h3>
          <p className="history-drawer-sub">
            {moves.length} {moves.length === 1 ? 'ply' : 'plies'} recorded · Tap any move to inspect board
          </p>
        </div>
        <button
          type="button"
          className="history-close-btn"
          onClick={onClose}
          aria-label="Close Move History"
        >
          Close
        </button>
      </div>

      {inspectingPly !== null && (
        <div className="history-inspect-bar">
          <span>Inspecting move #{inspectingPly}</span>
          <button
            type="button"
            className="history-live-btn"
            onClick={onExitInspect}
          >
            Return to Live
          </button>
        </div>
      )}

      <div className="history-toolbar">
        <button
          type="button"
          className="history-tool-btn"
          disabled={!canUndo}
          onClick={onUndoMove}
          title={canUndo ? 'Take back last turn' : 'Undo is available in Casual tiers (Beginner–Knight)'}
        >
          Undo Turn
        </button>
        <button
          type="button"
          className="history-tool-btn"
          disabled={!pgnText}
          onClick={handleCopyPgn}
        >
          {copied ? 'Copied PGN' : 'Copy PGN'}
        </button>
      </div>

      <div className="history-move-list">
        {pairs.length === 0 ? (
          <div className="history-empty">
            No moves played yet. Make a move on the altar or speak a command to begin the chronicle.
          </div>
        ) : (
          pairs.map((row) => (
            <div className="history-pair-row" key={row.moveNum}>
              <span className="history-move-num">{row.moveNum}.</span>
              {row.white ? (
                <button
                  type="button"
                  className={`history-ply-btn ${inspectingPly === row.white.ply ? 'active' : ''}`}
                  onClick={() => onInspectPly(row.white!.ply)}
                >
                  {row.white.san}
                </button>
              ) : (
                <span className="history-ply-empty">…</span>
              )}
              {row.black ? (
                <button
                  type="button"
                  className={`history-ply-btn ${inspectingPly === row.black.ply ? 'active' : ''}`}
                  onClick={() => onInspectPly(row.black!.ply)}
                >
                  {row.black.san}
                </button>
              ) : (
                <span className="history-ply-empty" />
              )}
            </div>
          ))
        )}
      </div>

      {pgnText && (
        <div className="history-pgn-box" title="PGN Notation">
          {pgnText}
        </div>
      )}
    </aside>
  );
};
