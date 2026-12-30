import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import {
  buildPieceSpeechConfig,
  type ChessPieceType,
  type DialogueMood,
} from './src/pieceDialogue.ts';

interface ChessRoomMember {
  ws: WebSocket;
  color: 'w' | 'b';
}

interface ChessRoom {
  code: string;
  members: ChessRoomMember[];
  moves: unknown[];
  createdAt: number;
}

const chessRooms = new Map<string, ChessRoom>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return chessRooms.has(code) ? generateRoomCode() : code;
}

function getLocalIPv4Addresses(): string[] {
  const ifaces = os.networkInterfaces();
  const ips: string[] = [];
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  return ips;
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const VALID_PIECES = new Set<ChessPieceType>(['pawn', 'knight', 'bishop', 'rook', 'queen', 'king']);
const VALID_MOODS = new Set<DialogueMood>(['fear', 'beg', 'taunt', 'cheer']);

// Bounded in-memory WAV cache for recurring chess piece phrases
const MAX_TTS_CACHE = 240;
const ttsCache = new Map<string, { audioBase64: string; mimeType: string; voice: string }>();

function cacheGet(key: string) {
  const val = ttsCache.get(key);
  if (!val) return null;
  ttsCache.delete(key);
  ttsCache.set(key, val);
  return val;
}

function cacheSet(key: string, val: { audioBase64: string; mimeType: string; voice: string }) {
  if (ttsCache.has(key)) ttsCache.delete(key);
  while (ttsCache.size >= MAX_TTS_CACHE) {
    const oldestKey = ttsCache.keys().next().value;
    if (!oldestKey) break;
    ttsCache.delete(oldestKey);
  }
  ttsCache.set(key, val);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/network/info', (_req, res) => {
    const ips = getLocalIPv4Addresses();
    res.json({
      port: PORT,
      addresses: ips,
      lanUrls: ips.map((ip) => `http://${ip}:${PORT}`),
      activeRooms: chessRooms.size,
    });
  });

  app.get('/api/tts/status', (_req, res) => {
    res.json({
      available: Boolean(audioAi),
      model: 'gemini-3.8-flash-tts',
    });
  });

  app.post('/api/tts', async (req, res) => {
    if (!audioAi) {
      res.status(503).json({
        error: 'Neural voice service requires GEMINI_API_KEY on the server.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const pieceTypeRaw = typeof req.body?.pieceType === 'string' ? req.body.pieceType.toLowerCase() : 'pawn';
    const moodRaw = typeof req.body?.mood === 'string' ? req.body.mood.toLowerCase() : 'taunt';
    const color = req.body?.color === 'b' ? 'b' : 'w';

    if (!rawText || rawText.length > 260) {
      res.status(400).json({ error: 'Invalid or overly long dialogue text.', code: 'BAD_INPUT' });
      return;
    }

    const pieceType: ChessPieceType = VALID_PIECES.has(pieceTypeRaw as ChessPieceType)
      ? (pieceTypeRaw as ChessPieceType)
      : 'pawn';
    const mood: DialogueMood = VALID_MOODS.has(moodRaw as DialogueMood)
      ? (moodRaw as DialogueMood)
      : 'taunt';

    const cacheKey = `${pieceType}:${color}:${mood}:${rawText}`;
    const cached = cacheGet(cacheKey);
    if (cached) {
      res.json({ ...cached, cached: true });
      return;
    }

    const { voice, style, spokenText } = buildPieceSpeechConfig(rawText, pieceType, mood, color);

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: [
          {
            type: 'text',
            text: spokenText,
            annotations: [
              {
                type: 'speech_metadata',
                style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'No audio returned by TTS model.', code: 'EMPTY_AUDIO' });
        return;
      }

      const payload = {
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
        voice,
      };
      cacheSet(cacheKey, payload);
      res.json({ ...payload, cached: false });
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      const status = typeof errObj?.status === 'number' ? errObj.status : 500;
      res.status(status).json({
        error: errObj?.message || 'Failed to synthesize piece character voice.',
        code: 'TTS_ERROR',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/api/ws' });

  wss.on('connection', (ws) => {
    let currentRoomCode: string | null = null;
    let memberColor: 'w' | 'b' | null = null;

    const leaveCurrentRoom = () => {
      if (!currentRoomCode) return;
      const room = chessRooms.get(currentRoomCode);
      if (room) {
        room.members = room.members.filter((m) => m.ws !== ws);
        room.members.forEach((m) => {
          if (m.ws.readyState === WebSocket.OPEN) {
            m.ws.send(JSON.stringify({ type: 'peer_left', roomCode: room.code }));
          }
        });
        if (room.members.length === 0) {
          chessRooms.delete(currentRoomCode);
        }
      }
      currentRoomCode = null;
      memberColor = null;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      const type = String(msg.type || '');

      if (type === 'create_room') {
        leaveCurrentRoom();
        const code = generateRoomCode();
        const color: 'w' | 'b' = msg.color === 'b' ? 'b' : 'w';
        const room: ChessRoom = {
          code,
          members: [{ ws, color }],
          moves: [],
          createdAt: Date.now(),
        };
        chessRooms.set(code, room);
        currentRoomCode = code;
        memberColor = color;
        ws.send(
          JSON.stringify({
            type: 'room_created',
            roomCode: code,
            color,
            peerCount: 1,
          })
        );
      } else if (type === 'join_room') {
        const code = String(msg.roomCode || '').trim().toUpperCase();
        const room = chessRooms.get(code);
        if (!room) {
          ws.send(JSON.stringify({ type: 'error', message: `Room ${code || '?'} not found.` }));
          return;
        }
        if (room.members.length >= 2) {
          ws.send(JSON.stringify({ type: 'error', message: `Room ${code} is already full.` }));
          return;
        }
        leaveCurrentRoom();
        const taken = room.members[0]?.color || 'w';
        const assigned: 'w' | 'b' = taken === 'w' ? 'b' : 'w';
        room.members.push({ ws, color: assigned });
        currentRoomCode = code;
        memberColor = assigned;
        ws.send(
          JSON.stringify({
            type: 'room_joined',
            roomCode: code,
            color: assigned,
            moves: room.moves,
            peerCount: room.members.length,
          })
        );
        room.members.forEach((m) => {
          if (m.ws !== ws && m.ws.readyState === WebSocket.OPEN) {
            m.ws.send(
              JSON.stringify({
                type: 'peer_joined',
                roomCode: code,
                peerCount: room.members.length,
              })
            );
          }
        });
      } else if (type === 'move' && currentRoomCode) {
        const room = chessRooms.get(currentRoomCode);
        if (!room) return;
        const move = msg.move;
        room.moves.push(move);
        room.members.forEach((m) => {
          if (m.ws !== ws && m.ws.readyState === WebSocket.OPEN) {
            m.ws.send(JSON.stringify({ type: 'move', move, fromColor: memberColor }));
          }
        });
      } else if (type === 'reset' && currentRoomCode) {
        const room = chessRooms.get(currentRoomCode);
        if (!room) return;
        room.moves = [];
        room.members.forEach((m) => {
          if (m.ws !== ws && m.ws.readyState === WebSocket.OPEN) {
            m.ws.send(JSON.stringify({ type: 'reset' }));
          }
        });
      } else if (type === 'leave_room') {
        leaveCurrentRoom();
      }
    });

    ws.on('close', leaveCurrentRoom);
    ws.on('error', leaveCurrentRoom);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Wizard Chess server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
