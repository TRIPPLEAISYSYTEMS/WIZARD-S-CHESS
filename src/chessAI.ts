import { AI_LEVELS, AILevelConfig, getAILevelById } from './chessSettings';

export type PieceColor = 'w' | 'b';
export type PieceType = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';

export interface SimplePiece {
  type: PieceType;
  color: PieceColor;
  hasMoved: boolean;
}

export type SimpleBoard = (SimplePiece | null)[][];

export interface AIMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  capture: boolean;
  castle?: 'k' | 'q';
  score?: number;
}

const PIECE_VALUES: Record<PieceType, number> = {
  pawn: 100,
  knight: 320,
  bishop: 330,
  rook: 500,
  queen: 900,
  king: 20000,
};

// Piece-square tables from White's perspective (row 0 is rank 8, row 7 is rank 1)
const PAWN_PST = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5, 5, 10, 27, 27, 10, 5, 5],
  [0, 0, 0, 24, 24, 0, 0, 0],
  [5, -5, -10, 0, 0, -10, -5, 5],
  [5, 10, 10, -22, -22, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const KNIGHT_PST = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 0, 0, 0, -20, -40],
  [-30, 0, 12, 16, 16, 12, 0, -30],
  [-30, 5, 16, 22, 22, 16, 5, -30],
  [-30, 0, 16, 22, 22, 16, 0, -30],
  [-30, 5, 12, 16, 16, 12, 5, -30],
  [-40, -20, 0, 5, 5, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

const BISHOP_PST = [
  [-20, -10, -10, -10, -10, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 8, 12, 12, 8, 0, -10],
  [-10, 6, 6, 12, 12, 6, 6, -10],
  [-10, 0, 12, 12, 12, 12, 0, -10],
  [-10, 10, 10, 10, 10, 10, 10, -10],
  [-10, 6, 0, 0, 0, 0, 6, -10],
  [-20, -10, -10, -10, -10, -10, -10, -20],
];

const ROOK_PST = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [6, 12, 12, 12, 12, 12, 12, 6],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [0, 0, 4, 8, 8, 4, 0, 0],
];

const QUEEN_PST = [
  [-20, -10, -10, -5, -5, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 6, 6, 6, 6, 0, -10],
  [-5, 0, 6, 6, 6, 6, 0, -5],
  [0, 0, 6, 6, 6, 6, 0, -5],
  [-10, 6, 6, 6, 6, 6, 0, -10],
  [-10, 0, 6, 0, 0, 0, 0, -10],
  [-20, -10, -10, -5, -5, -10, -10, -20],
];

const KING_MID_PST = [
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-20, -30, -30, -40, -40, -30, -30, -20],
  [-10, -20, -20, -20, -20, -20, -20, -10],
  [20, 20, 0, 0, 0, 0, 20, 20],
  [20, 30, 10, 0, 0, 10, 30, 20],
];

const KING_END_PST = [
  [-50, -40, -30, -20, -20, -30, -40, -50],
  [-30, -20, -10, 0, 0, -10, -20, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -30, 0, 0, 0, 0, -30, -30],
  [-50, -30, -30, -30, -30, -30, -30, -50],
];

function getPstValue(type: PieceType, color: PieceColor, r: number, c: number, isEndgame: boolean): number {
  const row = color === 'w' ? r : 7 - r;
  switch (type) {
    case 'pawn':
      return PAWN_PST[row][c];
    case 'knight':
      return KNIGHT_PST[row][c];
    case 'bishop':
      return BISHOP_PST[row][c];
    case 'rook':
      return ROOK_PST[row][c];
    case 'queen':
      return QUEEN_PST[row][c];
    case 'king':
      return isEndgame ? KING_END_PST[row][c] : KING_MID_PST[row][c];
  }
}

export function cloneSimpleBoard(boardState: any[][]): SimpleBoard {
  const out: SimpleBoard = Array.from({ length: 8 }, () => Array<SimplePiece | null>(8).fill(null));
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = boardState[r]?.[c];
      if (p) {
        out[r][c] = {
          type: p.type,
          color: p.color,
          hasMoved: Boolean(p.hasMoved),
        };
      }
    }
  }
  return out;
}

function getPseudoMoves(board: SimpleBoard, r: number, c: number): AIMove[] {
  const piece = board[r][c];
  if (!piece) return [];
  const moves: AIMove[] = [];
  const dir = piece.color === 'w' ? -1 : 1;
  const inBounds = (nr: number, nc: number) => nr >= 0 && nr < 8 && nc >= 0 && nc < 8;

  const pushSlide = (nr: number, nc: number) => {
    if (!inBounds(nr, nc)) return false;
    const t = board[nr][nc];
    if (!t) {
      moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, capture: false });
      return true;
    }
    if (t.color !== piece.color) {
      moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, capture: true });
    }
    return false;
  };

  if (piece.type === 'pawn') {
    if (inBounds(r + dir, c) && !board[r + dir][c]) {
      moves.push({ fromR: r, fromC: c, toR: r + dir, toC: c, capture: false });
      const startRow = piece.color === 'w' ? 6 : 1;
      if (r === startRow && !board[r + dir * 2][c]) {
        moves.push({ fromR: r, fromC: c, toR: r + dir * 2, toC: c, capture: false });
      }
    }
    for (const dc of [-1, 1]) {
      if (inBounds(r + dir, c + dc)) {
        const target = board[r + dir][c + dc];
        if (target && target.color !== piece.color) {
          moves.push({ fromR: r, fromC: c, toR: r + dir, toC: c + dc, capture: true });
        }
      }
    }
  } else if (piece.type === 'knight') {
    const jumps = [
      [-2, -1],
      [-2, 1],
      [-1, -2],
      [-1, 2],
      [1, -2],
      [1, 2],
      [2, -1],
      [2, 1],
    ];
    for (const [dr, dc] of jumps) {
      pushSlide(r + dr, c + dc);
    }
  } else if (piece.type === 'king') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr !== 0 || dc !== 0) pushSlide(r + dr, c + dc);
      }
    }
  } else {
    const dirs: [number, number][] = [];
    if (piece.type === 'rook' || piece.type === 'queen') {
      dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    }
    if (piece.type === 'bishop' || piece.type === 'queen') {
      dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    }
    for (const [dr, dc] of dirs) {
      for (let step = 1; step < 8; step++) {
        if (!pushSlide(r + dr * step, c + dc * step)) break;
      }
    }
  }
  return moves;
}

function isSquareAttacked(board: SimpleBoard, targetR: number, targetC: number, byColor: PieceColor): boolean {
  // Pawn attacks
  const pawnFromR = byColor === 'w' ? targetR + 1 : targetR - 1;
  if (pawnFromR >= 0 && pawnFromR < 8) {
    for (const dc of [-1, 1]) {
      const nc = targetC + dc;
      if (nc >= 0 && nc < 8) {
        const p = board[pawnFromR][nc];
        if (p && p.color === byColor && p.type === 'pawn') return true;
      }
    }
  }

  // Knight attacks
  const jumps = [
    [-2, -1],
    [-2, 1],
    [-1, -2],
    [-1, 2],
    [1, -2],
    [1, 2],
    [2, -1],
    [2, 1],
  ];
  for (const [dr, dc] of jumps) {
    const nr = targetR + dr;
    const nc = targetC + dc;
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'knight') return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = targetR + dr;
      const nc = targetC + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = board[nr][nc];
        if (p && p.color === byColor && p.type === 'king') return true;
      }
    }
  }

  // Orthogonal rays (rook/queen)
  for (const [dr, dc] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ]) {
    for (let s = 1; s < 8; s++) {
      const nr = targetR + dr * s;
      const nc = targetC + dc * s;
      if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) break;
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'rook' || p.type === 'queen')) return true;
        break;
      }
    }
  }

  // Diagonal rays (bishop/queen)
  for (const [dr, dc] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ]) {
    for (let s = 1; s < 8; s++) {
      const nr = targetR + dr * s;
      const nc = targetC + dc * s;
      if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) break;
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'bishop' || p.type === 'queen')) return true;
        break;
      }
    }
  }

  return false;
}

function isKingChecked(board: SimpleBoard, color: PieceColor): boolean {
  const opp: PieceColor = color === 'w' ? 'b' : 'w';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'king') {
        return isSquareAttacked(board, r, c, opp);
      }
    }
  }
  return true;
}

interface UndoRecord {
  moving: SimplePiece;
  captured: SimplePiece | null;
  wasMoved: boolean;
  wasPromoted: boolean;
  rookPiece: SimplePiece | null;
  rookWasMoved: boolean;
  rookFromC: number;
  rookToC: number;
}

function makeMove(board: SimpleBoard, m: AIMove): UndoRecord {
  const moving = board[m.fromR][m.fromC]!;
  const captured = board[m.toR][m.toC];
  const wasMoved = moving.hasMoved;
  let wasPromoted = false;

  board[m.fromR][m.fromC] = null;
  board[m.toR][m.toC] = moving;
  moving.hasMoved = true;

  if (moving.type === 'pawn' && (m.toR === 0 || m.toR === 7)) {
    moving.type = 'queen';
    wasPromoted = true;
  }

  let rookPiece: SimplePiece | null = null;
  let rookWasMoved = false;
  let rookFromC = -1;
  let rookToC = -1;
  if (m.castle) {
    rookFromC = m.castle === 'k' ? 7 : 0;
    rookToC = m.castle === 'k' ? 5 : 3;
    rookPiece = board[m.fromR][rookFromC];
    if (rookPiece) {
      rookWasMoved = rookPiece.hasMoved;
      board[m.fromR][rookFromC] = null;
      board[m.fromR][rookToC] = rookPiece;
      rookPiece.hasMoved = true;
    }
  }

  return {
    moving,
    captured,
    wasMoved,
    wasPromoted,
    rookPiece,
    rookWasMoved,
    rookFromC,
    rookToC,
  };
}

function unmakeMove(board: SimpleBoard, m: AIMove, undo: UndoRecord): void {
  if (undo.wasPromoted) {
    undo.moving.type = 'pawn';
  }
  undo.moving.hasMoved = undo.wasMoved;
  board[m.fromR][m.fromC] = undo.moving;
  board[m.toR][m.toC] = undo.captured;

  if (undo.rookPiece && undo.rookFromC >= 0) {
    undo.rookPiece.hasMoved = undo.rookWasMoved;
    board[m.fromR][undo.rookToC] = null;
    board[m.fromR][undo.rookFromC] = undo.rookPiece;
  }
}

function generateLegalMoves(board: SimpleBoard, color: PieceColor, capturesOnly = false): AIMove[] {
  const legal: AIMove[] = [];
  const opp: PieceColor = color === 'w' ? 'b' : 'w';

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== color) continue;

      const pseudo = getPseudoMoves(board, r, c);
      for (const m of pseudo) {
        if (capturesOnly && !m.capture && !(p.type === 'pawn' && (m.toR === 0 || m.toR === 7))) {
          continue;
        }
        const undo = makeMove(board, m);
        const inCheck = isKingChecked(board, color);
        unmakeMove(board, m, undo);
        if (!inCheck) legal.push(m);
      }

      if (!capturesOnly && p.type === 'king' && !p.hasMoved) {
        const homeRow = color === 'w' ? 7 : 0;
        if (r === homeRow && c === 4 && !isSquareAttacked(board, homeRow, 4, opp)) {
          const kRook = board[homeRow][7];
          if (
            kRook &&
            kRook.type === 'rook' &&
            kRook.color === color &&
            !kRook.hasMoved &&
            !board[homeRow][5] &&
            !board[homeRow][6] &&
            !isSquareAttacked(board, homeRow, 5, opp) &&
            !isSquareAttacked(board, homeRow, 6, opp)
          ) {
            legal.push({ fromR: homeRow, fromC: 4, toR: homeRow, toC: 6, capture: false, castle: 'k' });
          }

          const qRook = board[homeRow][0];
          if (
            qRook &&
            qRook.type === 'rook' &&
            qRook.color === color &&
            !qRook.hasMoved &&
            !board[homeRow][1] &&
            !board[homeRow][2] &&
            !board[homeRow][3] &&
            !isSquareAttacked(board, homeRow, 3, opp) &&
            !isSquareAttacked(board, homeRow, 2, opp)
          ) {
            legal.push({ fromR: homeRow, fromC: 4, toR: homeRow, toC: 2, capture: false, castle: 'q' });
          }
        }
      }
    }
  }

  return legal;
}

function scoreMoveHeuristic(board: SimpleBoard, m: AIMove): number {
  let s = 0;
  const moving = board[m.fromR][m.fromC];
  const victim = board[m.toR][m.toC];
  if (victim && moving) {
    // MVV-LVA (Most Valuable Victim - Least Valuable Attacker)
    s += 10000 + PIECE_VALUES[victim.type] * 10 - PIECE_VALUES[moving.type];
  }
  if (moving?.type === 'pawn' && (m.toR === 0 || m.toR === 7)) {
    s += 8500;
  }
  if (m.castle) {
    s += 450;
  }
  // Mild central pull for move ordering
  const centerBonus = 7 - (Math.abs(3.5 - m.toR) + Math.abs(3.5 - m.toC));
  s += centerBonus * 8;
  return s;
}

function orderMoves(board: SimpleBoard, moves: AIMove[], bestFirst?: AIMove | null): void {
  moves.sort((a, b) => {
    if (
      bestFirst &&
      a.fromR === bestFirst.fromR &&
      a.fromC === bestFirst.fromC &&
      a.toR === bestFirst.toR &&
      a.toC === bestFirst.toC
    ) {
      return -1;
    }
    if (
      bestFirst &&
      b.fromR === bestFirst.fromR &&
      b.fromC === bestFirst.fromC &&
      b.toR === bestFirst.toR &&
      b.toC === bestFirst.toC
    ) {
      return 1;
    }
    return scoreMoveHeuristic(board, b) - scoreMoveHeuristic(board, a);
  });
}

function evaluateBoard(board: SimpleBoard, perspective: PieceColor, positionalWeight = 1): number {
  let nonKingMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.type === 'king') continue;
      nonKingMaterial += PIECE_VALUES[p.type];
      if (p.type === 'bishop') {
        if (p.color === 'w') whiteBishops++;
        else blackBishops++;
      }
    }
  }

  const isEndgame = nonKingMaterial <= 2600;
  let scoreWhite = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const mat = PIECE_VALUES[p.type];
      const pst = getPstValue(p.type, p.color, r, c, isEndgame) * positionalWeight;
      const total = mat + pst;
      if (p.color === 'w') scoreWhite += total;
      else scoreWhite -= total;
    }
  }

  if (whiteBishops >= 2) scoreWhite += 32 * positionalWeight;
  if (blackBishops >= 2) scoreWhite -= 32 * positionalWeight;

  return perspective === 'w' ? scoreWhite : -scoreWhite;
}

interface SearchBudget {
  nodes: number;
  maxNodes: number;
  startTime: number;
  timeBudgetMs: number;
  aborted: boolean;
}

function quiescence(
  board: SimpleBoard,
  alpha: number,
  beta: number,
  turn: PieceColor,
  qDepthLeft: number,
  positionalWeight: number,
  budget: SearchBudget
): number {
  budget.nodes++;
  if ((budget.nodes & 255) === 0) {
    if (budget.nodes >= budget.maxNodes || performance.now() - budget.startTime >= budget.timeBudgetMs) {
      budget.aborted = true;
      return alpha;
    }
  }

  const standPat = evaluateBoard(board, turn, positionalWeight);
  if (qDepthLeft <= 0) return standPat;
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;

  const captures = generateLegalMoves(board, turn, true);
  if (captures.length === 0) return standPat;
  orderMoves(board, captures);

  const opp: PieceColor = turn === 'w' ? 'b' : 'w';
  for (const m of captures) {
    const undo = makeMove(board, m);
    const score = -quiescence(board, -beta, -alpha, opp, qDepthLeft - 1, positionalWeight, budget);
    unmakeMove(board, m, undo);
    if (budget.aborted) return alpha;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }

  return alpha;
}

function negamax(
  board: SimpleBoard,
  depth: number,
  alpha: number,
  beta: number,
  turn: PieceColor,
  qDepth: number,
  positionalWeight: number,
  ply: number,
  budget: SearchBudget
): number {
  budget.nodes++;
  if ((budget.nodes & 255) === 0) {
    if (budget.nodes >= budget.maxNodes || performance.now() - budget.startTime >= budget.timeBudgetMs) {
      budget.aborted = true;
      return alpha;
    }
  }

  const legal = generateLegalMoves(board, turn, false);
  if (legal.length === 0) {
    if (isKingChecked(board, turn)) {
      return -50000 + ply * 100;
    }
    return 0; // Stalemate
  }

  if (depth <= 0) {
    return quiescence(board, alpha, beta, turn, qDepth, positionalWeight, budget);
  }

  orderMoves(board, legal);
  const opp: PieceColor = turn === 'w' ? 'b' : 'w';

  for (const m of legal) {
    const undo = makeMove(board, m);
    const score = -negamax(
      board,
      depth - 1,
      -beta,
      -alpha,
      opp,
      qDepth,
      positionalWeight,
      ply + 1,
      budget
    );
    unmakeMove(board, m, undo);

    if (budget.aborted) return alpha;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }

  return alpha;
}

export function chooseAIMoveForLevel(
  boardState: any[][],
  color: PieceColor,
  levelId: number
): AIMove | null {
  const cfg: AILevelConfig = getAILevelById(levelId);
  const board = cloneSimpleBoard(boardState);
  const legal = generateLegalMoves(board, color, false);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  // Beginner / Casual occasional natural blunder for realistic human-like lower tiers
  if (cfg.blunderRate > 0 && Math.random() < cfg.blunderRate) {
    const pool = legal.slice();
    // Still slightly prefer captures/checks less often than pure chaos, just pick among shuffled legal moves
    const idx = Math.floor(Math.random() * Math.min(pool.length, cfg.id === 1 ? pool.length : 5));
    return pool[idx];
  }

  const positionalWeight = cfg.id <= 2 ? 0.35 : cfg.id <= 4 ? 0.75 : 1.0;
  const opp: PieceColor = color === 'w' ? 'b' : 'w';

  const budget: SearchBudget = {
    nodes: 0,
    maxNodes: cfg.maxNodes,
    startTime: performance.now(),
    timeBudgetMs: cfg.timeBudgetMs,
    aborted: false,
  };

  let bestMove = legal[0];
  let bestScore = -Infinity;
  let pvMove: AIMove | null = null;

  // Iterative deepening up to cfg.depth so higher tiers can always return a complete best move cleanly within budget
  const maxDepth = Math.max(1, cfg.depth);
  for (let d = 1; d <= maxDepth; d++) {
    orderMoves(board, legal, pvMove);
    let iterBestMove = legal[0];
    let iterBestScore = -Infinity;
    let alpha = -100000;
    const beta = 100000;

    const scoredCandidates: { move: AIMove; score: number }[] = [];

    for (const m of legal) {
      const undo = makeMove(board, m);
      let score = -negamax(
        board,
        d - 1,
        -beta,
        -alpha,
        opp,
        cfg.quiescenceDepth,
        positionalWeight,
        1,
        budget
      );
      unmakeMove(board, m, undo);

      if (budget.aborted) break;

      if (cfg.noiseCp > 0) {
        score += (Math.random() - 0.5) * cfg.noiseCp;
      }

      scoredCandidates.push({ move: m, score });
      if (score > iterBestScore) {
        iterBestScore = score;
        iterBestMove = m;
      }
      if (score > alpha) {
        alpha = score;
      }
    }

    if (!budget.aborted && scoredCandidates.length > 0) {
      pvMove = iterBestMove;
      bestMove = iterBestMove;
      bestScore = iterBestScore;
      bestMove.score = bestScore;

      // If forced checkmate found, no need to search deeper
      if (bestScore > 40000) break;
    } else {
      break;
    }
  }

  return bestMove;
}

export { AI_LEVELS };
