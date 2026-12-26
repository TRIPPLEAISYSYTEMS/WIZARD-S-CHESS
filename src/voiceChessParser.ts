import { ChessPieceType } from './pieceDialogue';

export interface VoiceSquare {
  r: number;
  c: number;
  alg: string;
}

export interface LegalVoiceMove {
  pieceType: ChessPieceType;
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  capture: boolean;
  targetType?: ChessPieceType | null;
  castle?: boolean;
}

export type ParsedVoiceOutcome =
  | {
      kind: 'action';
      action:
        | 'reset'
        | 'ai_move'
        | 'undo'
        | 'confirm_pending'
        | 'cancel_pending'
        | 'side_white'
        | 'side_black'
        | 'side_toggle'
        | 'cam_player'
        | 'cam_top'
        | 'cam_side'
        | 'cam_wide'
        | 'hide_ui'
        | 'show_ui'
        | 'open_settings';
      label: string;
    }
  | {
      kind: 'move';
      move: LegalVoiceMove;
      label: string;
    }
  | {
      kind: 'pending_confirm';
      move: LegalVoiceMove;
      label: string;
      reason: string;
    }
  | {
      kind: 'select';
      fromR: number;
      fromC: number;
      pieceType: ChessPieceType;
      label: string;
    }
  | {
      kind: 'error';
      message: string;
    };

const PIECE_ALIASES: Record<string, ChessPieceType> = {
  pawn: 'pawn',
  pawns: 'pawn',
  pond: 'pawn',
  porn: 'pawn',
  pan: 'pawn',
  palm: 'pawn',
  upon: 'pawn',
  soldier: 'pawn',
  footman: 'pawn',
  knight: 'knight',
  knights: 'knight',
  night: 'knight',
  nite: 'knight',
  horse: 'knight',
  horseman: 'knight',
  steed: 'knight',
  cavalry: 'knight',
  rider: 'knight',
  bishop: 'bishop',
  bishops: 'bishop',
  priest: 'bishop',
  cleric: 'bishop',
  rook: 'rook',
  rooks: 'rook',
  rock: 'rook',
  brook: 'rook',
  castle: 'rook',
  tower: 'rook',
  fortress: 'rook',
  queen: 'queen',
  queens: 'queen',
  king: 'king',
  kings: 'king',
  monarch: 'king',
  sovereign: 'king',
};

const FILE_ALIASES: Record<string, string> = {
  a: 'a', alpha: 'a', ay: 'a',
  b: 'b', bravo: 'b', be: 'b', bee: 'b',
  c: 'c', charlie: 'c', see: 'c', sea: 'c', si: 'c',
  d: 'd', delta: 'd', dee: 'd',
  e: 'e', echo: 'e',
  f: 'f', foxtrot: 'f', eff: 'f', if: 'f',
  g: 'g', golf: 'g', gee: 'g', ji: 'g',
  h: 'h', hotel: 'h', aitch: 'h', age: 'h', eightch: 'h',
};

const RANK_ALIASES: Record<string, number> = {
  '1': 1, one: 1, won: 1,
  '2': 2, two: 2, too: 2,
  '3': 3, three: 3, tree: 3,
  '4': 4, four: 4, for: 4, fore: 4,
  '5': 5, five: 5,
  '6': 6, six: 6,
  '7': 7, seven: 7,
  '8': 8, eight: 8, ate: 8,
};

const CAPTURE_VERBS = new Set([
  'take', 'takes', 'took', 'capture', 'captures', 'captured',
  'attack', 'attacks', 'attacked', 'strike', 'strikes', 'struck',
  'kill', 'kills', 'killed', 'destroy', 'destroys', 'slay', 'slays',
  'eat', 'eats', 'hit', 'hits', 'smash', 'smashes', 'eliminate', 'x', 'by',
]);

const SELECT_VERBS = new Set(['select', 'choose', 'pick', 'target', 'aim', 'ready', 'focus']);

function parseSquareToken(fileRaw: string, rankRaw: string): VoiceSquare | null {
  const file = FILE_ALIASES[fileRaw.toLowerCase()];
  const rank = RANK_ALIASES[rankRaw.toLowerCase()];
  if (!file || !rank) return null;
  const c = 'abcdefgh'.indexOf(file);
  const r = 8 - rank;
  if (c < 0 || c > 7 || r < 0 || r > 7) return null;
  return { r, c, alg: `${file}${rank}` };
}

export function squareToAlg(r: number, c: number): string {
  const file = 'abcdefgh'[c] || 'a';
  const rank = 8 - r;
  return `${file}${rank}`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function parseVoiceCommand(
  rawTranscript: string,
  legalMoves: LegalVoiceMove[],
  friendlyPieces: Array<{ type: ChessPieceType; r: number; c: number }>
): ParsedVoiceOutcome {
  const cleaned = rawTranscript
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return { kind: 'error', message: 'Did not catch a command. Try "Knight to f3" or "Queen takes Pawn".' };
  }

  // 1. Direct UI / Game / Camera / Confirm Commands
  if (/^(confirm|confirm move|execute move|lock it|lock in|yes|do it)$/.test(cleaned)) {
    return { kind: 'action', action: 'confirm_pending', label: 'Confirming Move' };
  }
  if (/^(cancel|cancel move|abort|nevermind|never mind|no|stop move)$/.test(cleaned)) {
    return { kind: 'action', action: 'cancel_pending', label: 'Move Cancelled' };
  }
  if (/\b(undo move|undo|takeback|take back|step back)\b/.test(cleaned)) {
    return { kind: 'action', action: 'undo', label: 'Taking Back Move' };
  }
  if (/\b(new game|reset board|restart game|reset)\b/.test(cleaned)) {
    return { kind: 'action', action: 'reset', label: 'Starting New Game' };
  }
  if (/\b(ai move|computer move|auto move|let ai move)\b/.test(cleaned)) {
    return { kind: 'action', action: 'ai_move', label: 'Triggering AI Move' };
  }
  if (/\b(play as white|switch to white|be white)\b/.test(cleaned)) {
    return { kind: 'action', action: 'side_white', label: 'Switching to White' };
  }
  if (/\b(play as black|switch to black|be black)\b/.test(cleaned)) {
    return { kind: 'action', action: 'side_black', label: 'Switching to Black' };
  }
  if (/\b(switch side|flip side|change side)\b/.test(cleaned)) {
    return { kind: 'action', action: 'side_toggle', label: 'Switching Sides' };
  }
  if (/\b(player cam|player camera|default camera)\b/.test(cleaned)) {
    return { kind: 'action', action: 'cam_player', label: 'Player Camera' };
  }
  if (/\b(overhead|top view|top camera|bird view)\b/.test(cleaned)) {
    return { kind: 'action', action: 'cam_top', label: 'Overhead View' };
  }
  if (/\b(side view|side camera|profile view)\b/.test(cleaned)) {
    return { kind: 'action', action: 'cam_side', label: 'Side View' };
  }
  if (/\b(cathedral|wide view|wide camera)\b/.test(cleaned)) {
    return { kind: 'action', action: 'cam_wide', label: 'Cathedral View' };
  }
  if (/\b(open settings|settings|preferences)\b/.test(cleaned)) {
    return { kind: 'action', action: 'open_settings', label: 'Opening Settings' };
  }
  if (/\b(hide ui|hide controls|cinema mode)\b/.test(cleaned)) {
    return { kind: 'action', action: 'hide_ui', label: 'Hiding HUD' };
  }
  if (/\b(show ui|show controls|restore ui)\b/.test(cleaned)) {
    return { kind: 'action', action: 'show_ui', label: 'Showing HUD' };
  }

  // 2. Castling Commands
  const wantsKingSide = /\b(kingside|king side|short|right)\b/.test(cleaned);
  const wantsQueenSide = /\b(queenside|queen side|long|left)\b/.test(cleaned);
  if (/\b(castle|castling)\b/.test(cleaned) && !/\b(to|take|takes|capture|attack|strike)\b/.test(cleaned)) {
    const castles = legalMoves.filter((m) => m.castle);
    if (castles.length === 0) {
      return { kind: 'error', message: 'Castling is not legal right now.' };
    }
    if (wantsKingSide) {
      const ks = castles.find((m) => m.toC > m.fromC);
      if (ks) return { kind: 'move', move: ks, label: 'King castles kingside' };
      return { kind: 'error', message: 'Kingside castling is not available.' };
    }
    if (wantsQueenSide) {
      const qs = castles.find((m) => m.toC < m.fromC);
      if (qs) return { kind: 'move', move: qs, label: 'King castles queenside' };
      return { kind: 'error', message: 'Queenside castling is not available.' };
    }
    return {
      kind: 'move',
      move: castles[0],
      label: castles[0].toC > castles[0].fromC ? 'King castles kingside' : 'King castles queenside',
    };
  }

  // 3. Tokenize words + compact squares (e.g., "f3", "e 4", "b two", "knight to f 3")
  const tokens = cleaned.split(' ');
  const squares: VoiceSquare[] = [];
  const detectedPieces: ChessPieceType[] = [];
  let wantsCapture = false;
  let wantsSelect = false;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];

    if (CAPTURE_VERBS.has(tok)) {
      wantsCapture = true;
      continue;
    }
    if (SELECT_VERBS.has(tok)) {
      wantsSelect = true;
      continue;
    }

    // Compact square like "e4", "f3", "c6"
    const compactMatch = /^([a-h])([1-8])$/.exec(tok);
    if (compactMatch) {
      const sq = parseSquareToken(compactMatch[1], compactMatch[2]);
      if (sq) squares.push(sq);
      continue;
    }

    // Split square like "f 3", "b two", "d four"
    const nextTok = tokens[i + 1];
    if (nextTok && FILE_ALIASES[tok] && RANK_ALIASES[nextTok]) {
      // Avoid misreading "b to f3" as "b2" when followed by a full square like f3 and preceded by "to" ambiguity
      const nextIsToConnector = nextTok === 'to' && tokens[i + 2] && /^([a-h])([1-8])$/.test(tokens[i + 2]);
      if (!nextIsToConnector) {
        const sq = parseSquareToken(tok, nextTok);
        if (sq) {
          squares.push(sq);
          i += 1;
          continue;
        }
      }
    }

    if (PIECE_ALIASES[tok]) {
      detectedPieces.push(PIECE_ALIASES[tok]);
    }
  }

  // Determine attacker piece, optional target piece, fromSquare, toSquare
  let attackerType: ChessPieceType | null = detectedPieces[0] || null;
  let targetPieceType: ChessPieceType | null = detectedPieces.length >= 2 ? detectedPieces[1] : null;
  if (!wantsCapture && detectedPieces.length >= 2 && /\b(take|takes|capture|attack|strike|kill)\b/.test(cleaned)) {
    wantsCapture = true;
  }

  const fromSquare = squares.length >= 2 ? squares[0] : null;
  const toSquare = squares.length >= 2 ? squares[1] : squares.length === 1 ? squares[0] : null;

  // 4. Selection-only command ("Select Queen", "Select Knight on g1")
  if (wantsSelect && !wantsCapture && squares.length <= 1) {
    let matches = friendlyPieces.filter((p) => (!attackerType ? true : p.type === attackerType));
    if (toSquare) {
      matches = matches.filter((p) => p.r === toSquare.r && p.c === toSquare.c);
    }
    if (matches.length > 0) {
      const picked = matches[0];
      return {
        kind: 'select',
        fromR: picked.r,
        fromC: picked.c,
        pieceType: picked.type,
        label: `Selected ${capitalize(picked.type)} on ${squareToAlg(picked.r, picked.c)}`,
      };
    }
  }

  // 5. Filter Legal Moves
  let candidates = [...legalMoves];

  if (attackerType) {
    candidates = candidates.filter((m) => m.pieceType === attackerType);
  }
  if (fromSquare) {
    candidates = candidates.filter((m) => m.fromR === fromSquare.r && m.fromC === fromSquare.c);
  }
  if (toSquare) {
    candidates = candidates.filter((m) => m.toR === toSquare.r && m.toC === toSquare.c);
  }
  if (wantsCapture) {
    const capOnly = candidates.filter((m) => m.capture);
    if (capOnly.length > 0 || targetPieceType) {
      candidates = capOnly;
    }
  }
  if (targetPieceType) {
    candidates = candidates.filter((m) => m.targetType === targetPieceType);
  }

  if (candidates.length === 0) {
    if (attackerType && wantsCapture && targetPieceType) {
      return {
        kind: 'error',
        message: `${capitalize(attackerType)} cannot legally capture ${capitalize(targetPieceType)} right now.`,
      };
    }
    if (attackerType && toSquare) {
      return {
        kind: 'error',
        message: `No legal move for ${capitalize(attackerType)} to ${toSquare.alg}.`,
      };
    }
    if (toSquare) {
      return {
        kind: 'error',
        message: `No piece can legally move to ${toSquare.alg}.`,
      };
    }
    return {
      kind: 'error',
      message: `Unrecognized command "${rawTranscript}". Try "Knight to f3" or "Queen takes Pawn".`,
    };
  }

  // Prefer captures first when "attack"/"takes" or when only capture fits, otherwise pick best unambiguous match
  const chosen = candidates[0];
  const fromAlg = squareToAlg(chosen.fromR, chosen.fromC);
  const toAlg = squareToAlg(chosen.toR, chosen.toC);
  const actionVerb = chosen.capture && chosen.targetType ? `strikes ${capitalize(chosen.targetType)} on` : 'moves to';

  return {
    kind: 'move',
    move: chosen,
    label: `${capitalize(chosen.pieceType)} (${fromAlg}) ${actionVerb} ${toAlg}`,
  };
}
