import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();

test('Simplified Single-Player HUD in src/App.tsx excludes speed sliders, notation script bar, and multiplayer lobby', () => {
  const appTsx = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');

  // Must include simplified game & camera controls + new match flow controls
  for (const requiredId of [
    'btn-side-toggle',
    'btn-undo',
    'btn-ai-move',
    'btn-reset',
    'btn-cam-player',
    'btn-cam-top',
    'btn-cam-side',
    'btn-cam-wide',
    'btn-history',
    'btn-hide-ui',
    'controls-hint',
    'captured-tray',
  ]) {
    assert.ok(appTsx.includes(`id="${requiredId}"`), `Missing required HUD control #${requiredId}`);
  }

  // Must NOT include camera speed sliders, script mode bar, or multiplayer lobby
  for (const forbiddenId of [
    'cam-speed-wrap',
    'input-cam-speed',
    'rot-speed-wrap',
    'input-rot-speed',
    'script-bar',
    'btn-script-modal',
    'btn-script-prev',
    'btn-script-next',
    'btn-lobby',
    'lobby-modal',
    'room-pill',
    'btn-checkmate-stepback',
  ]) {
    assert.ok(!appTsx.includes(forbiddenId), `Forbidden UI element #${forbiddenId} found in App.tsx`);
  }
});

test('All 7 compressed 3D assets (.glb.gz.b64) decode and gunzip to valid glTF 2.0 binary models', () => {
  const expectedModels = [
    'option8_cathedral',
    'pawn_white',
    'rook_white',
    'knight_white',
    'bishop_white',
    'queen_white',
    'king_white',
  ];

  for (const name of expectedModels) {
    const b64Path = path.join(ROOT, 'public/assets/glb', `${name}.glb.gz.b64`);
    assert.ok(fs.existsSync(b64Path), `Missing 3D asset ${b64Path}`);
    const b64Text = fs.readFileSync(b64Path, 'utf-8').trim();
    assert.ok(b64Text.length > 1000, `Asset ${name}.glb.gz.b64 is unexpectedly small`);

    const gzBuf = Buffer.from(b64Text, 'base64');
    const glbBuf = zlib.gunzipSync(gzBuf);

    const magic = glbBuf.toString('ascii', 0, 4);
    const version = glbBuf.readUInt32LE(4);
    const totalLen = glbBuf.readUInt32LE(8);
    assert.equal(magic, 'glTF', `Invalid glTF magic header for ${name}`);
    assert.equal(version, 2, `Invalid glTF version for ${name}`);
    assert.equal(totalLen, glbBuf.length, `Mismatched glTF byte length for ${name}`);
  }
});

test('Piece phrase library, per-piece voice personas, and TTS server endpoint are properly wired', () => {
  const dialogueSrc = fs.readFileSync(path.join(ROOT, 'src/pieceDialogue.ts'), 'utf-8');
  const parserSrc = fs.readFileSync(path.join(ROOT, 'src/voiceChessParser.ts'), 'utf-8');
  const soundSrc = fs.readFileSync(path.join(ROOT, 'src/soundFX.ts'), 'utf-8');
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf-8');

  for (const piece of ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king']) {
    assert.ok(dialogueSrc.includes(`${piece}: {`), `Missing dialogue bank for ${piece}`);
  }
  for (const cat of ['fearTargeted', 'begAndScream', 'tauntEnemy', 'cheerAlly']) {
    assert.ok(dialogueSrc.includes(`${cat}:`), `Missing dialogue category ${cat}`);
  }
  assert.ok(dialogueSrc.includes('buildPieceSpeechConfig'), 'Missing buildPieceSpeechConfig helper');
  assert.ok(parserSrc.includes('export function parseVoiceCommand'), 'Missing parseVoiceCommand export');
  assert.ok(parserSrc.includes("'pending_confirm'"), 'Missing pending_confirm voice guard type');
  assert.ok(parserSrc.includes("'confirm_pending'"), 'Missing confirm_pending voice action');
  assert.ok(soundSrc.includes('playFormantVocalCue'), 'Missing procedural vocal bank fallback in soundFX.ts');
  assert.ok(soundSrc.includes('setVoiceDucking'), 'Missing voice ducking control in soundFX.ts');
  assert.ok(soundSrc.includes('isSpeechActive'), 'Missing active speech completion tracking in soundFX.ts');
  const engineSrc = fs.readFileSync(path.join(ROOT, 'src/wizardChessEngine.js'), 'utf-8');
  assert.ok(engineSrc.includes('preSpeechDone') && engineSrc.includes('preStrikeDone'), 'Missing pre-move/pre-strike speech completion wait in wizardChessEngine.js');
  assert.ok(serverSrc.includes('/api/tts'), 'Missing /api/tts endpoint in server.ts');
});

test('Voice bar requests mic lazily and GitHub Actions separates Debug from Signed Release APK', () => {
  const voiceBarSrc = fs.readFileSync(path.join(ROOT, 'src/VoiceCommandBar.tsx'), 'utf-8');
  const settingsSrc = fs.readFileSync(path.join(ROOT, 'src/chessSettings.ts'), 'utf-8');
  const workflowSrc = fs.readFileSync(path.join(ROOT, '.github/workflows/build-android-apk.yml'), 'utf-8');

  assert.ok(!/if\s*\(\s*open\s*\)\s*\{\s*startListening\(\)/.test(voiceBarSrc), 'Voice bar must not auto-start mic on open');
  assert.ok(voiceBarSrc.includes('voice-confidence'), 'Missing recognition confidence meter');
  assert.ok(voiceBarSrc.includes('voice-cheatsheet'), 'Missing compact command cheat sheet');
  assert.ok(settingsSrc.includes('battery_saver'), 'Missing battery_saver graphics preset');
  assert.ok(workflowSrc.includes('build-debug-apk:'), 'Missing separated debug APK job');
  assert.ok(workflowSrc.includes('build-signed-release-apk:'), 'Missing secret-backed signed release APK job');
});
