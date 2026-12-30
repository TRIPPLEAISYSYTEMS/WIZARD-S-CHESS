import type { ChessPieceType, DialogueMood } from './pieceDialogue';

export interface BundledVoiceClip {
  text: string;
  url: string;
  pieceType: ChessPieceType;
  mood: DialogueMood;
  playbackRateHint?: number;
}

/**
 * 18 pre-recorded studio MP3 voice clips bundled inside public/assets/voices/
 * so Android WebViews and offline sessions always play real recorded character voices
 * without requiring an API key or network connection.
 */
export const BUNDLED_VOICE_CLIPS: Record<
  ChessPieceType,
  Record<DialogueMood, BundledVoiceClip[]>
> = {
  pawn: {
    fear: [
      {
        pieceType: 'pawn',
        mood: 'fear',
        text: 'Wait—why is it staring right at me?!',
        url: './assets/voices/pawn_fear_0.mp3',
      },
      {
        pieceType: 'pawn',
        mood: 'fear',
        text: 'I am only a Pawn! Pick someone else!',
        url: './assets/voices/pawn_fear_1.mp3',
      },
    ],
    beg: [
      {
        pieceType: 'pawn',
        mood: 'beg',
        text: 'Nooo! Please, I beg you—spare me!',
        url: './assets/voices/pawn_beg_0.mp3',
      },
      {
        pieceType: 'pawn',
        mood: 'beg',
        text: 'Aaaah! Do not shatter me to dust!',
        url: './assets/voices/pawn_beg_1.mp3',
      },
    ],
    taunt: [
      {
        pieceType: 'pawn',
        mood: 'taunt',
        text: 'Eat granite, coward!',
        url: './assets/voices/pawn_taunt_0.mp3',
      },
      {
        pieceType: 'pawn',
        mood: 'taunt',
        text: 'Front line coming through—down you go!',
        url: './assets/voices/pawn_taunt_1.mp3',
      },
    ],
    cheer: [],
  },
  knight: {
    fear: [
      {
        pieceType: 'knight',
        mood: 'fear',
        text: 'Easy, steed... why are we in its sights?',
        url: './assets/voices/knight_fear_0.mp3',
      },
    ],
    beg: [],
    taunt: [
      {
        pieceType: 'knight',
        mood: 'taunt',
        text: 'Trampled beneath iron hooves!',
        url: './assets/voices/knight_taunt_0.mp3',
      },
    ],
    cheer: [
      {
        pieceType: 'knight',
        mood: 'cheer',
        text: 'Bravo! A magnificent charge!',
        url: './assets/voices/knight_cheer_0.mp3',
      },
    ],
  },
  bishop: {
    fear: [],
    beg: [],
    taunt: [],
    cheer: [],
  },
  rook: {
    fear: [
      {
        pieceType: 'rook',
        mood: 'fear',
        text: 'My mortar trembles beneath that cold stare...',
        url: './assets/voices/rook_fear_0.mp3',
      },
    ],
    beg: [
      {
        pieceType: 'rook',
        mood: 'beg',
        text: 'Nooo! Do not bring my tower down—please!',
        url: './assets/voices/rook_beg_0.mp3',
      },
    ],
    taunt: [
      {
        pieceType: 'rook',
        mood: 'taunt',
        text: 'Out of my lane—the siege arrives!',
        url: './assets/voices/rook_taunt_0.mp3',
      },
    ],
    cheer: [],
  },
  queen: {
    fear: [
      {
        pieceType: 'queen',
        mood: 'fear',
        text: 'How dare you threaten the Queen?! Stay back!',
        url: './assets/voices/queen_fear_0.mp3',
      },
    ],
    beg: [
      {
        pieceType: 'queen',
        mood: 'beg',
        text: 'Nooo! How dare you—please, spare me!',
        url: './assets/voices/queen_beg_0.mp3',
      },
    ],
    taunt: [
      {
        pieceType: 'queen',
        mood: 'taunt',
        text: 'Bow before true majesty and crumble!',
        url: './assets/voices/queen_taunt_0.mp3',
      },
    ],
    cheer: [
      {
        pieceType: 'queen',
        mood: 'cheer',
        text: 'Exquisite execution, my champion!',
        url: './assets/voices/queen_cheer_0.mp3',
      },
    ],
  },
  king: {
    fear: [
      {
        pieceType: 'king',
        mood: 'fear',
        text: 'Guards! Form a wall around your King!',
        url: './assets/voices/king_fear_0.mp3',
      },
    ],
    beg: [],
    taunt: [],
    cheer: [
      {
        pieceType: 'king',
        mood: 'cheer',
        text: 'Well struck, my loyal champion!',
        url: './assets/voices/king_cheer_0.mp3',
      },
    ],
  },
};

// Piece personality fallback order so every piece/mood resolves to an audible recording
const PIECE_VOICE_FALLBACK_ORDER: Record<ChessPieceType, ChessPieceType[]> = {
  king: ['king', 'rook', 'knight', 'pawn', 'queen', 'bishop'],
  queen: ['queen', 'king', 'knight', 'pawn', 'rook', 'bishop'],
  rook: ['rook', 'king', 'knight', 'pawn', 'queen', 'bishop'],
  bishop: ['king', 'queen', 'knight', 'rook', 'pawn', 'bishop'],
  knight: ['knight', 'king', 'pawn', 'rook', 'queen', 'bishop'],
  pawn: ['pawn', 'knight', 'rook', 'king', 'queen', 'bishop'],
};

const MOOD_FALLBACK_ORDER: Record<DialogueMood, DialogueMood[]> = {
  fear: ['fear', 'beg', 'taunt', 'cheer'],
  beg: ['beg', 'fear', 'taunt', 'cheer'],
  taunt: ['taunt', 'cheer', 'fear', 'beg'],
  cheer: ['cheer', 'taunt', 'fear', 'beg'],
};

const lastClipIndex: Record<string, number> = {};

function pickFromList(key: string, list: BundledVoiceClip[]): BundledVoiceClip | null {
  if (!list || list.length === 0) return null;
  const prev = lastClipIndex[key] ?? -1;
  let idx = Math.floor(Math.random() * list.length);
  if (list.length > 1 && idx === prev) {
    idx = (idx + 1) % list.length;
  }
  lastClipIndex[key] = idx;
  return list[idx];
}

export function pickExactBundledVoiceClip(
  pieceType: string,
  mood: DialogueMood
): BundledVoiceClip | null {
  const normalized = (pieceType?.toLowerCase() || 'pawn') as ChessPieceType;
  const list = BUNDLED_VOICE_CLIPS[normalized]?.[mood];
  if (!list || list.length === 0) return null;
  return pickFromList(`${normalized}:${mood}`, list);
}

/**
 * Resolves the best bundled MP3 clip for any piece/mood.
 * Tries exact piece+mood first, then same piece other mood, then closest vocal personality.
 */
export function pickBundledVoiceClip(
  pieceType: string,
  mood: DialogueMood
): BundledVoiceClip | null {
  const normalized = (pieceType?.toLowerCase() || 'pawn') as ChessPieceType;
  const exact = pickExactBundledVoiceClip(normalized, mood);
  if (exact) return exact;

  // Same piece, fallback mood
  for (const m of MOOD_FALLBACK_ORDER[mood] || ['fear', 'taunt']) {
    const list = BUNDLED_VOICE_CLIPS[normalized]?.[m];
    if (list && list.length > 0) {
      return pickFromList(`${normalized}:${m}`, list);
    }
  }

  // Closest vocal personality, same mood
  const pieceOrder = PIECE_VOICE_FALLBACK_ORDER[normalized] || ['pawn'];
  for (const fallbackPiece of pieceOrder) {
    const list = BUNDLED_VOICE_CLIPS[fallbackPiece]?.[mood];
    if (list && list.length > 0) {
      return pickFromList(`${fallbackPiece}:${mood}`, list);
    }
  }

  // Any clip from closest personality
  for (const fallbackPiece of pieceOrder) {
    for (const m of MOOD_FALLBACK_ORDER[mood] || ['fear', 'beg', 'taunt', 'cheer']) {
      const list = BUNDLED_VOICE_CLIPS[fallbackPiece]?.[m];
      if (list && list.length > 0) {
        return pickFromList(`${fallbackPiece}:${m}`, list);
      }
    }
  }
  return null;
}

export function findBundledVoiceClipByText(
  pieceType: string,
  mood: DialogueMood,
  text: string
): BundledVoiceClip | null {
  const normalized = (pieceType?.toLowerCase() || 'pawn') as ChessPieceType;
  const target = text.trim();
  const exactList = BUNDLED_VOICE_CLIPS[normalized]?.[mood];
  if (exactList && exactList.length > 0) {
    const hit = exactList.find((c) => c.text === target);
    if (hit) return hit;
  }
  // Also search all moods for this piece
  const byMood = BUNDLED_VOICE_CLIPS[normalized];
  if (byMood) {
    for (const clips of Object.values(byMood)) {
      const hit = clips.find((c) => c.text === target);
      if (hit) return hit;
    }
  }
  return null;
}

export function listAllBundledVoiceUrls(): string[] {
  const seen = new Set<string>();
  for (const byMood of Object.values(BUNDLED_VOICE_CLIPS)) {
    for (const clips of Object.values(byMood)) {
      for (const clip of clips) {
        seen.add(clip.url);
      }
    }
  }
  return Array.from(seen);
}

export const BUNDLED_VOICE_COUNT = listAllBundledVoiceUrls().length;
