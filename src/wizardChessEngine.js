import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { chooseAIMoveForLevel } from './chessAI.ts';
import {
  getAILevelById,
  getLocationById,
  loadWizardSettings,
  saveWizardSettings,
} from './chessSettings.ts';
import { createFastWorld } from './fastGothicScene.ts';
import { soundFX } from './soundFX.ts';
import { parseVoiceCommand, squareToAlg } from './voiceChessParser.ts';

const FILES = 'abcdefgh';
const BOARD_SQ_SIZE = 0.34;
const BOARD_SURFACE_Y = 0.775;
const CATHEDRAL_Z_OFFSET = -0.65; // Centers Opt8_Obsidian_Altar_Table (z: -1.45..2.75) on world origin
const PIECE_SCALE = 0.36;

const PIECE_TYPES = ['pawn', 'rook', 'knight', 'bishop', 'queen', 'king'];
const PIECE_GLYPHS = {
  w: { king: '♔', queen: '♕', rook: '♖', bishop: '♗', knight: '♘', pawn: '♙' },
  b: { king: '♚', queen: '♛', rook: '♜', bishop: '♝', knight: '♞', pawn: '♟' },
};

function boardToWorld(r, c, out) {
  out.set((c - 3.5) * BOARD_SQ_SIZE, BOARD_SURFACE_Y, (r - 3.5) * BOARD_SQ_SIZE);
  return out;
}

function easeInOutCubic(x) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(x) {
  return 1 - Math.pow(1 - x, 3);
}

function cloneSimpleBoard(board) {
  return board.map((row) =>
    row.map((cell) =>
      cell
        ? { type: cell.type, color: cell.color, hasMoved: Boolean(cell.hasMoved) }
        : null
    )
  );
}

// Fast native browser gzip decompression for bundled .glb.gz.b64 assets
async function decodeCompressedGLB(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
  const b64 = (await res.text()).trim();
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return await new Response(stream).arrayBuffer();
  }
  throw new Error('Browser does not support native DecompressionStream.');
}

function createProceduralMarbleMap(baseHex, veinHex) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = veinHex;
    for (let v = 0; v < 16; v++) {
      ctx.globalAlpha = 0.08 + Math.random() * 0.14;
      ctx.lineWidth = 0.8 + Math.random() * 2.2;
      ctx.beginPath();
      let x = Math.random() * size;
      let y = 0;
      ctx.moveTo(x, y);
      while (y < size) {
        x += (Math.random() - 0.5) * 28;
        y += 14 + Math.random() * 22;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function initWizardChess(engineCallbacks = {}) {
  let currentSettings = loadWizardSettings();
  soundFX.setEnabled(currentSettings.soundEnabled);
  soundFX.setVoicesEnabled(currentSettings.pieceVoicesEnabled);
  soundFX.setVoiceEngine(currentSettings.voiceEngine || 'auto');
  soundFX.setVoiceDucking(currentSettings.voiceDucking !== false);

  const container =
    document.getElementById('canvas-container') ||
    document.getElementById('viewport-container');
  if (container) container.innerHTML = '';

  const calloutsLayer = document.getElementById('piece-callouts-layer');
  const loaderOverlay = document.getElementById('loading-overlay');
  const loaderBar = document.getElementById('loader-bar');
  const loaderText = document.getElementById('loader-text');

  const setLoaderProgress = (pct, text) => {
    if (loaderBar) loaderBar.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    if (loaderText && text) loaderText.textContent = text;
  };

  const isAutomatedTest = Boolean(
    navigator.webdriver ||
      new URLSearchParams(window.location.search).get('autotest') === '1'
  );
  const isMobileDevice = Boolean(
    typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)')?.matches ||
        /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''))
  );
  const isSoftwareGl = (() => {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  })();

  function getViewportMetrics() {
    const rect = container?.getBoundingClientRect?.();
    const w = Math.max(
      1,
      Math.round(rect?.width || container?.clientWidth || window.innerWidth || 1)
    );
    const h = Math.max(
      1,
      Math.round(rect?.height || container?.clientHeight || window.innerHeight || 1)
    );
    return { width: w, height: h, aspect: w / h };
  }

  function targetDpr(quality) {
    if (isSoftwareGl) return 1;
    const raw = window.devicePixelRatio || 1;
    if (quality === 'battery_saver') return Math.min(raw, 1.0);
    if (quality === 'performance') return Math.min(raw, isMobileDevice ? 1.15 : 1.5);
    if (quality === 'balanced') return Math.min(raw, isMobileDevice ? 1.35 : 1.75);
    return Math.min(raw, isMobileDevice ? 1.75 : 2.0);
  }

  // =========================================================================
  // Renderer, Scene, Environment, Lighting & Camera
  // =========================================================================
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && currentSettings.graphicsQuality !== 'battery_saver',
    powerPreference: 'high-performance',
    preserveDrawingBuffer: isAutomatedTest,
  });
  const initVp = getViewportMetrics();
  renderer.setPixelRatio(targetDpr(currentSettings.graphicsQuality));
  renderer.setSize(initVp.width, initVp.height, false);
  renderer.shadowMap.enabled = !isSoftwareGl && currentSettings.graphicsQuality !== 'battery_saver';
  renderer.shadowMap.type = isMobileDevice ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  // Performance win with ZERO visual loss: only re-render shadow map when pieces actually move!
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container?.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(currentSettings.colors.fogColor || '#080b14');
  scene.fog = new THREE.FogExp2(currentSettings.colors.fogColor || '#080b14', 0.028);

  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.72;
    pmrem.dispose();
  } catch {
    // Graceful skip on restricted WebViews
  }

  const camera = new THREE.PerspectiveCamera(44, initVp.aspect, 0.08, 160);
  camera.position.set(0, 2.75, 3.85);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 1.4;
  controls.maxDistance = 16.5;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.target.set(0, 0.92, 0);

  // Cathedral Lighting Rig (matches original warm brazier fire vs cool rose-window moonlight)
  const hemiLight = new THREE.HemisphereLight(
    new THREE.Color(currentSettings.colors.ambientTint || '#9bc4ff'),
    0x241d29,
    0.95
  );
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff0d4, 1.95);
  keyLight.position.set(2.8, 5.6, 3.4);
  keyLight.castShadow = renderer.shadowMap.enabled;
  keyLight.shadow.mapSize.set(isMobileDevice ? 1024 : 2048, isMobileDevice ? 1024 : 2048);
  keyLight.shadow.camera.near = 0.8;
  keyLight.shadow.camera.far = 16;
  keyLight.shadow.camera.left = -2.4;
  keyLight.shadow.camera.right = 2.4;
  keyLight.shadow.camera.top = 2.4;
  keyLight.shadow.camera.bottom = -2.4;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x7ab4ff, 1.05);
  rimLight.position.set(-2.2, 3.4, -4.5);
  scene.add(rimLight);

  // Warm twin brazier lights flanking the obsidian altar
  const brazierLeftLight = new THREE.PointLight(
    new THREE.Color(currentSettings.colors.flameAccent || '#ff8e32'),
    5.2,
    14,
    1.6
  );
  brazierLeftLight.position.set(-3.92, 1.48, 0);
  scene.add(brazierLeftLight);

  const brazierRightLight = new THREE.PointLight(
    new THREE.Color(currentSettings.colors.flameAccent || '#ff8e32'),
    5.2,
    14,
    1.6
  );
  brazierRightLight.position.set(3.92, 1.48, 0);
  scene.add(brazierRightLight);

  // Back rose-window illumination
  const roseBackLight = new THREE.PointLight(0x78b0ff, 6.0, 22, 1.2);
  roseBackLight.position.set(0, 6.1, -16.5);
  scene.add(roseBackLight);

  // Original Cathedral GLB container (hidden only when viewing alternate arenas)
  const cathedralGroup = new THREE.Group();
  scene.add(cathedralGroup);
  // Original Obsidian Altar & Golden Runes stay visible in ALL 6 locations so the board always looks regal!
  const altarKeepGroup = new THREE.Group();
  scene.add(altarKeepGroup);
  let brazierFlameMeshes = [];

  // Alternate 5 arenas (Moon, Battlefield, Ocean, Desert, Astral Realm with roaming creatures)
  // Mounted at true 1:1 Cathedral world scale around Opt8_Obsidian_Altar_Table (floor y=0, landmarks z=-15..-24m)
  const altWorld = createFastWorld(scene, 'moon');
  altWorld.root.position.set(0, 0, 0);
  altWorld.root.visible = false;

  // =========================================================================
  // Shared PBR Piece & Board Materials (fast shader reuse, full visual craft!)
  // =========================================================================
  const lightMarbleTex = createProceduralMarbleMap('#ebe4d4', '#b4a58c');
  const darkMarbleTex = createProceduralMarbleMap('#232732', '#525b6e');

  function getFinishProps(finish) {
    if (finish === 'metallic') return { roughness: 0.22, metalness: 0.88 };
    if (finish === 'marble') return { roughness: 0.28, metalness: 0.08 };
    return { roughness: 0.72, metalness: 0.08 };
  }

  const lightPieceMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(currentSettings.colors.lightPiece),
    map: lightMarbleTex,
    ...getFinishProps(currentSettings.colors.lightFinish),
  });
  const darkPieceMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(currentSettings.colors.darkPiece),
    map: darkMarbleTex,
    ...getFinishProps(currentSettings.colors.darkFinish),
  });
  const trimGoldMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(currentSettings.colors.trimMetal),
    roughness: 0.28,
    metalness: 0.88,
  });
  const steelSilverMat = new THREE.MeshStandardMaterial({
    color: 0xc8d2de,
    roughness: 0.22,
    metalness: 0.92,
  });
  const whiteGlowMat = new THREE.MeshStandardMaterial({
    color: 0xd9f2ff,
    emissive: 0x6ecbff,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const blackGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd08a,
    emissive: 0xff7028,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const lightSqMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(currentSettings.colors.lightSquare),
    map: lightMarbleTex,
    roughness: 0.34,
    metalness: 0.06,
  });
  const darkSqMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(currentSettings.colors.darkSquare),
    map: darkMarbleTex,
    roughness: 0.28,
    metalness: 0.14,
  });

  // =========================================================================
  // Chess Board Squares & Selection Overlays (seated on Obsidian Altar at y=0.775)
  // =========================================================================
  const boardGroup = new THREE.Group();
  scene.add(boardGroup);

  const sqGeo = new THREE.BoxGeometry(BOARD_SQ_SIZE * 0.985, 0.052, BOARD_SQ_SIZE * 0.985);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const isLight = (r + c) % 2 === 0;
      const sq = new THREE.Mesh(sqGeo, isLight ? lightSqMat : darkSqMat);
      sq.position.set((c - 3.5) * BOARD_SQ_SIZE, BOARD_SURFACE_Y - 0.026, (r - 3.5) * BOARD_SQ_SIZE);
      sq.receiveShadow = true;
      sq.userData = { kind: 'square', r, c };
      boardGroup.add(sq);
    }
  }

  // Thin antique-gold frame around the 8x8 playing grid
  const frameBorder = new THREE.Mesh(
    new THREE.BoxGeometry(BOARD_SQ_SIZE * 8 + 0.08, 0.044, BOARD_SQ_SIZE * 8 + 0.08),
    trimGoldMat
  );
  frameBorder.position.set(0, BOARD_SURFACE_Y - 0.032, 0);
  frameBorder.receiveShadow = true;
  boardGroup.add(frameBorder);

  // Selection rings, legal dots, last-move highlights & check glow
  const ringGeo = new THREE.RingGeometry(BOARD_SQ_SIZE * 0.34, BOARD_SQ_SIZE * 0.46, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const selectedRing = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.92, side: THREE.DoubleSide })
  );
  selectedRing.position.y = BOARD_SURFACE_Y + 0.006;
  selectedRing.visible = false;
  scene.add(selectedRing);

  const markGeo = new THREE.PlaneGeometry(BOARD_SQ_SIZE * 0.94, BOARD_SQ_SIZE * 0.94);
  markGeo.rotateX(-Math.PI / 2);
  const lastFromMark = new THREE.Mesh(
    markGeo,
    new THREE.MeshBasicMaterial({ color: 0xd4af37, transparent: true, opacity: 0.2, depthWrite: false })
  );
  lastFromMark.position.y = BOARD_SURFACE_Y + 0.003;
  lastFromMark.visible = false;
  scene.add(lastFromMark);
  const lastToMark = lastFromMark.clone();
  scene.add(lastToMark);

  const legalMarkersGroup = new THREE.Group();
  scene.add(legalMarkersGroup);
  const threatArcsGroup = new THREE.Group();
  scene.add(threatArcsGroup);
  const dotGeo = new THREE.CircleGeometry(BOARD_SQ_SIZE * 0.16, 16);
  dotGeo.rotateX(-Math.PI / 2);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0x56f0b0, transparent: true, opacity: 0.8 });
  const capRingMat = new THREE.MeshBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0.9, side: THREE.DoubleSide });

  const checkGlow = new THREE.Mesh(
    new THREE.RingGeometry(BOARD_SQ_SIZE * 0.36, BOARD_SQ_SIZE * 0.56, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff2b2b, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  checkGlow.position.y = BOARD_SURFACE_Y + 0.008;
  checkGlow.visible = false;
  scene.add(checkGlow);

  // Shatter debris pool
  const debrisPool = [];
  const debrisGeo = new THREE.DodecahedronGeometry(0.036, 0);
  const debrisGroup = new THREE.Group();
  scene.add(debrisGroup);

  function spawnCrumbleDebris(worldPos, pieceColor, count = 16) {
    if (currentSettings.graphicsQuality === 'battery_saver') return;
    const mat = pieceColor === 'w' ? lightPieceMat : darkPieceMat;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(debrisGeo, mat);
      m.scale.setScalar(0.55 + Math.random() * 1.15);
      m.position.set(
        worldPos.x + (Math.random() - 0.5) * 0.18,
        BOARD_SURFACE_Y + 0.08 + Math.random() * 0.28,
        worldPos.z + (Math.random() - 0.5) * 0.18
      );
      debrisGroup.add(m);
      debrisPool.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 1.4,
        vy: 0.7 + Math.random() * 1.25,
        vz: (Math.random() - 0.5) * 1.4,
        rx: (Math.random() - 0.5) * 10,
        ry: (Math.random() - 0.5) * 10,
        life: 0,
        maxLife: 1.0 + Math.random() * 0.8,
      });
    }
  }

  // =========================================================================
  // Loaded Original GLB Prototypes
  // =========================================================================
  const pieceTemplates = {}; // type -> { scene, animations: { Idle, Move, Attack, Shatter } }
  let assetsLoaded = false;

  function applyLocationVisibility(locId) {
    const isCathedral = locId === 'cathedral';
    cathedralGroup.visible = isCathedral;
    altWorld.root.visible = !isCathedral;
    brazierLeftLight.visible = isCathedral;
    brazierRightLight.visible = isCathedral;
    roseBackLight.visible = isCathedral;

    if (isCathedral) {
      scene.background = new THREE.Color(currentSettings.colors.fogColor || '#080b14');
      scene.fog = new THREE.FogExp2(currentSettings.colors.fogColor || '#080b14', 0.028);
      hemiLight.color.set(currentSettings.colors.ambientTint || '#9bc4ff');
      hemiLight.groundColor.setHex(0x241d29);
      hemiLight.intensity = 0.95;
      keyLight.color.setHex(0xfff0d4);
      keyLight.position.set(2.8, 5.6, 3.4);
      keyLight.intensity = 1.95;
      rimLight.color.setHex(0x7ab4ff);
      rimLight.position.set(-2.2, 3.4, -4.5);
      rimLight.intensity = 1.05;
      scene.environmentIntensity = 0.72;
    } else {
      altWorld.setLocation(locId);
      const loc = getLocationById(locId);
      scene.background = new THREE.Color(loc.fogColor);

      // Warm-vs-cool chiaroscuro rigs & clear sightlines calibrated to 1:1 Cathedral scale
      const rig = {
        moon: {
          fog: 0.011,
          sky: 0x8bb8ff, ground: 0x161c28, hemi: 0.78,
          key: 0xf4f7ff, keyI: 2.35, keyPos: [4.2, 5.8, 3.6],
          rim: 0x4f8eff, rimI: 1.45, rimPos: [-3.4, 3.6, -5.2],
          env: 0.85,
        },
        battlefield: {
          fog: 0.02,
          sky: 0x5c729c, ground: 0x2a150e, hemi: 0.85,
          key: 0xffa057, keyI: 2.25, keyPos: [3.2, 4.8, 3.2],
          rim: 0x7394cc, rimI: 1.25, rimPos: [-3.0, 3.4, -5.0],
          env: 0.68,
        },
        ocean: {
          fog: 0.015,
          sky: 0x88b8e6, ground: 0x0b1f2e, hemi: 0.92,
          key: 0xdceeff, keyI: 2.05, keyPos: [-3.0, 5.2, -3.5],
          rim: 0xffb36b, rimI: 1.15, rimPos: [3.4, 2.8, 3.6],
          env: 0.82,
        },
        desert: {
          fog: 0.015,
          sky: 0xffc68a, ground: 0x422414, hemi: 1.08,
          key: 0xffd07a, keyI: 2.3, keyPos: [3.6, 4.4, -3.2],
          rim: 0x9b82ff, rimI: 0.98, rimPos: [-3.2, 3.6, 4.0],
          env: 0.8,
        },
        other_realm: {
          fog: 0.018,
          sky: 0xb978ff, ground: 0x180a2a, hemi: 0.95,
          key: 0xff8df0, keyI: 2.15, keyPos: [-2.4, 4.8, -3.8],
          rim: 0x4ae8ff, rimI: 1.5, rimPos: [3.6, 3.4, 3.8],
          env: 0.88,
        },
      }[locId] || {
        fog: 0.018,
        sky: 0x9bc4ff, ground: 0x241d29, hemi: 0.92,
        key: 0xfff0d4, keyI: 2.05, keyPos: [2.8, 5.6, 3.4],
        rim: 0x7ab4ff, rimI: 1.15, rimPos: [-2.2, 3.4, -4.5],
        env: 0.72,
      };

      scene.fog = new THREE.FogExp2(loc.fogColor, rig.fog);
      hemiLight.color.setHex(rig.sky);
      hemiLight.groundColor.setHex(rig.ground);
      hemiLight.intensity = rig.hemi;
      keyLight.color.setHex(rig.key);
      keyLight.position.set(rig.keyPos[0], rig.keyPos[1], rig.keyPos[2]);
      keyLight.intensity = rig.keyI;
      rimLight.color.setHex(rig.rim);
      rimLight.position.set(rig.rimPos[0], rig.rimPos[1], rig.rimPos[2]);
      rimLight.intensity = rig.rimI;
      scene.environmentIntensity = rig.env;
    }
    renderer.shadowMap.needsUpdate = true;
  }

  async function loadAllOriginalGLBs() {
    const loader = new GLTFLoader();
    const parseGLB = (buf) =>
      new Promise((resolve, reject) => loader.parse(buf, '', resolve, reject));

    setLoaderProgress(12, 'Decompressing Gothic Cathedral...');
    const catPromise = decodeCompressedGLB('./assets/glb/option8_cathedral.glb.gz.b64').then(parseGLB);

    setLoaderProgress(32, 'Summoning Sculpted Wizard Chess Pieces...');
    const piecePromises = PIECE_TYPES.map(async (type) => {
      const buf = await decodeCompressedGLB(`./assets/glb/${type}_white.glb.gz.b64`);
      const gltf = await parseGLB(buf);
      const animMap = {};
      for (const clip of gltf.animations || []) {
        animMap[clip.name] = clip;
      }
      pieceTemplates[type] = { scene: gltf.scene, animations: animMap };
    });

    const [catGltf] = await Promise.all([catPromise, ...piecePromises]);
    setLoaderProgress(85, 'Preparing Altar Lighting & Animations...');

    // Split Cathedral Altar vs surrounding Cathedral architecture so Altar stays in ALL 6 arenas!
    const rootChildren = [...catGltf.scene.children];
    for (const child of rootChildren) {
      const nm = child.name || '';
      child.position.z += CATHEDRAL_Z_OFFSET;
      if (nm.includes('Obsidian_Altar') || nm.includes('Altar_Golden_Runes')) {
        child.traverse((m) => {
          if (m.isMesh) {
            m.receiveShadow = true;
            m.castShadow = false;
          }
        });
        altarKeepGroup.add(child);
      } else {
        if (nm.includes('Brazier_Flame')) {
          brazierFlameMeshes.push(child);
        }
        child.traverse((m) => {
          if (m.isMesh) {
            m.receiveShadow = nm.includes('Floor') || nm.includes('Stone_Architecture');
            m.castShadow = false; // Huge GPU shadow optimization with zero loss on board pieces!
            if (m.material && m.material.map) {
              m.material.map.colorSpace = THREE.SRGBColorSpace;
            }
            if (nm.includes('Rose_Window') || nm.includes('Amber_Glass') || nm.includes('Lancet_Windows')) {
              if (m.material) {
                m.material.emissive = new THREE.Color(nm.includes('Rose') ? 0x6ea8ff : 0xff9b42);
                m.material.emissiveIntensity = nm.includes('Rose') ? 1.15 : 0.72;
              }
            }
          }
        });
        cathedralGroup.add(child);
      }
    }

    assetsLoaded = true;
    applyLocationVisibility(currentSettings.locationId || 'cathedral');
    resetChessBoard(true);
    setLoaderProgress(100, 'Sanctum Ready!');
    window.setTimeout(() => {
      loaderOverlay?.classList.add('hidden');
    }, 120);
  }

  // =========================================================================
  // Chess State & Rules (full legal chess, castling, en passant, promotion)
  // =========================================================================
  let board = Array.from({ length: 8 }, () => Array(8).fill(null));
  let turn = 'w';
  let singlePlayerColor = 'w';
  let enPassantTarget = null;
  let selectedSquare = null;
  let legalMovesForSelected = [];
  let hoveredSquare = null;
  let gameOver = false;
  let menuMode = false;
  let aiTimer = null;
  let activeAnimation = null;
  let activeCallouts = [];
  let capturedByWhite = [];
  let capturedByBlack = [];
  let historySnapshots = [];
  let historyEntries = [];
  let inspectingPly = null;
  let pendingVoiceMove = null;
  let lastMoveCoords = null;
  let lastCheckmatePayload = null;
  let camTransition = null;
  let camPresetKey = 'player';
  let camFlipSide = false;
  let shakeIntensity = 0;

  let mpState = { active: false, localColor: null, roomCode: null };

  function isHumanTurn() {
    if (gameOver || inspectingPly !== null) return false;
    if (mpState.active) return mpState.localColor === turn;
    return turn === singlePlayerColor;
  }

  function inBounds(r, c) {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  function findKing(color, brd = board) {
    if (!brd || brd.length < 8) return null;
    for (let r = 0; r < 8; r++) {
      const row = brd[r];
      if (!row) continue;
      for (let c = 0; c < 8; c++) {
        const p = row[c];
        if (p && p.color === color && p.type === 'king') return { r, c };
      }
    }
    return null;
  }

  function isSquareAttacked(r, c, byColor, brd = board) {
    if (!brd || brd.length < 8) return false;
    const pawnDir = byColor === 'w' ? 1 : -1;
    for (const dc of [-1, 1]) {
      const pr = r + pawnDir, pc = c + dc;
      if (inBounds(pr, pc) && brd[pr][pc]?.color === byColor && brd[pr][pc]?.type === 'pawn') return true;
    }
    for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
      const nr = r + dr, nc = c + dc;
      if (inBounds(nr, nc) && brd[nr][nc]?.color === byColor && brd[nr][nc]?.type === 'knight') return true;
    }
    for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
      let nr = r + dr, nc = c + dc;
      while (inBounds(nr, nc)) {
        const p = brd[nr][nc];
        if (p) { if (p.color === byColor && (p.type === 'rook' || p.type === 'queen')) return true; break; }
        nr += dr; nc += dc;
      }
    }
    for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
      let nr = r + dr, nc = c + dc;
      while (inBounds(nr, nc)) {
        const p = brd[nr][nc];
        if (p) { if (p.color === byColor && (p.type === 'bishop' || p.type === 'queen')) return true; break; }
        nr += dr; nc += dc;
      }
    }
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = r + dr, nc = c + dc;
        if (inBounds(nr, nc) && brd[nr][nc]?.color === byColor && brd[nr][nc]?.type === 'king') return true;
      }
    }
    return false;
  }

  function isInCheck(color, brd = board) {
    const k = findKing(color, brd);
    return k ? isSquareAttacked(k.r, k.c, color === 'w' ? 'b' : 'w', brd) : false;
  }

  function generatePseudoMoves(r, c, brd = board, epTarget = enPassantTarget) {
    const p = brd[r][c];
    if (!p) return [];
    const moves = [];
    const enemy = p.color === 'w' ? 'b' : 'w';
    if (p.type === 'pawn') {
      const dir = p.color === 'w' ? -1 : 1;
      const startRow = p.color === 'w' ? 6 : 1;
      const f1 = r + dir;
      if (inBounds(f1, c) && !brd[f1][c]) {
        moves.push({ fromR: r, fromC: c, toR: f1, toC: c, capture: false });
        const f2 = r + dir * 2;
        if (r === startRow && inBounds(f2, c) && !brd[f2][c]) {
          moves.push({ fromR: r, fromC: c, toR: f2, toC: c, capture: false, doublePawn: true });
        }
      }
      for (const dc of [-1, 1]) {
        const nc = c + dc;
        if (!inBounds(f1, nc)) continue;
        const t = brd[f1][nc];
        if (t && t.color === enemy) moves.push({ fromR: r, fromC: c, toR: f1, toC: nc, capture: true });
        else if (epTarget && epTarget.r === f1 && epTarget.c === nc) {
          moves.push({ fromR: r, fromC: c, toR: f1, toC: nc, capture: true, enPassant: true });
        }
      }
    } else if (p.type === 'knight') {
      for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
        const nr = r + dr, nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        const t = brd[nr][nc];
        if (!t || t.color === enemy) moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, capture: Boolean(t) });
      }
    } else if (p.type === 'bishop' || p.type === 'rook' || p.type === 'queen') {
      const dirs = [];
      if (p.type !== 'bishop') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
      if (p.type !== 'rook') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
      for (const [dr, dc] of dirs) {
        let nr = r + dr, nc = c + dc;
        while (inBounds(nr, nc)) {
          const t = brd[nr][nc];
          if (!t) moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, capture: false });
          else { if (t.color === enemy) moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, capture: true }); break; }
          nr += dr; nc += dc;
        }
      }
    } else if (p.type === 'king') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const nr = r + dr, nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const t = brd[nr][nc];
          if (!t || t.color === enemy) moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, capture: Boolean(t) });
        }
      }
      if (!p.hasMoved && !isSquareAttacked(r, c, enemy, brd)) {
        const kr = brd[r][7];
        if (kr && kr.type === 'rook' && kr.color === p.color && !kr.hasMoved && !brd[r][5] && !brd[r][6] && !isSquareAttacked(r, 5, enemy, brd) && !isSquareAttacked(r, 6, enemy, brd)) {
          moves.push({ fromR: r, fromC: c, toR: r, toC: 6, capture: false, castle: 'k' });
        }
        const qr = brd[r][0];
        if (qr && qr.type === 'rook' && qr.color === p.color && !qr.hasMoved && !brd[r][1] && !brd[r][2] && !brd[r][3] && !isSquareAttacked(r, 3, enemy, brd) && !isSquareAttacked(r, 2, enemy, brd)) {
          moves.push({ fromR: r, fromC: c, toR: r, toC: 2, capture: false, castle: 'q' });
        }
      }
    }
    return moves;
  }

  function getLegalMovesForSquare(r, c) {
    const p = board[r][c];
    if (!p) return [];
    const legal = [];
    for (const mv of generatePseudoMoves(r, c, board, enPassantTarget)) {
      const sim = cloneSimpleBoard(board);
      sim[mv.toR][mv.toC] = sim[mv.fromR][mv.fromC];
      sim[mv.fromR][mv.fromC] = null;
      if (mv.enPassant) sim[mv.fromR][mv.toC] = null;
      if (mv.castle === 'k') { sim[mv.fromR][5] = sim[mv.fromR][7]; sim[mv.fromR][7] = null; }
      else if (mv.castle === 'q') { sim[mv.fromR][3] = sim[mv.fromR][0]; sim[mv.fromR][0] = null; }
      if (!isInCheck(p.color, sim)) legal.push(mv);
    }
    return legal;
  }

  function getAllLegalMoves(color) {
    const all = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (board[r][c]?.color === color) all.push(...getLegalMovesForSquare(r, c));
      }
    }
    return all;
  }

  // =========================================================================
  // Rigged GLB Piece Instancing (Full Original Visuals + Shared Materials!)
  // =========================================================================
  const piecesGroup = new THREE.Group();
  scene.add(piecesGroup);
  const tmpVecA = new THREE.Vector3();
  const tmpVecB = new THREE.Vector3();
  const tmpProj = new THREE.Vector3();

  function clearAllPiecesFromScene() {
    while (piecesGroup.children.length > 0) {
      piecesGroup.remove(piecesGroup.children[0]);
    }
  }

  function createRiggedPieceRecord(type, color, r, c, hasMoved = false) {
    const tmpl = pieceTemplates[type];
    const root = new THREE.Group();
    const model = tmpl ? cloneSkeleton(tmpl.scene) : new THREE.Group();
    model.scale.setScalar(PIECE_SCALE);
    model.rotation.y = color === 'w' ? Math.PI : 0;

    // Map GLB material slots onto our SHARED PBR materials (huge speed win + live color themes!)
    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.userData = { kind: 'piece', r, c };
        const mapMat = (m) => {
          const nm = (m?.name || '').toLowerCase();
          if (nm.includes('trim') || nm.includes('gold')) return trimGoldMat;
          if (nm.includes('steel') || nm.includes('silver')) return steelSilverMat;
          if (nm.includes('glow')) return color === 'w' ? whiteGlowMat : blackGlowMat;
          return color === 'w' ? lightPieceMat : darkPieceMat;
        };
        if (Array.isArray(obj.material)) obj.material = obj.material.map(mapMat);
        else obj.material = mapMat(obj.material);
      }
    });

    root.add(model);
    boardToWorld(r, c, tmpVecA);
    root.position.copy(tmpVecA);
    root.userData = { kind: 'piece', r, c };
    piecesGroup.add(root);

    // Skeletal AnimationMixer with Idle, Move, Attack, Shatter clips
    let mixer = null;
    const actions = {};
    if (tmpl?.animations) {
      mixer = new THREE.AnimationMixer(model);
      for (const [name, clip] of Object.entries(tmpl.animations)) {
        const act = mixer.clipAction(clip);
        if (name === 'Attack' || name === 'Shatter') {
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
        }
        actions[name] = act;
      }
      if (actions.Idle) {
        actions.Idle.play();
      }
    }

    return {
      type,
      color,
      hasMoved,
      r,
      c,
      root,
      model,
      mixer,
      actions,
      activeAction: actions.Idle || null,
      phaseOffset: Math.random() * Math.PI * 2,
      fearUntil: 0,
      cheerUntil: 0,
      height: type === 'king' ? 0.68 : type === 'queen' ? 0.62 : type === 'pawn' ? 0.44 : 0.56,
    };
  }

  function playPieceAnim(piece, name, fadeSec = 0.16) {
    if (!piece?.actions?.[name]) return;
    const next = piece.actions[name];
    if (piece.activeAction === next && name === 'Idle') return;
    next.reset().fadeIn(fadeSec).play();
    if (piece.activeAction && piece.activeAction !== next) {
      piece.activeAction.fadeOut(fadeSec);
    }
    piece.activeAction = next;
  }

  function syncPieceUserData(piece) {
    if (!piece?.root) return;
    piece.root.userData.r = piece.r;
    piece.root.userData.c = piece.c;
    piece.root.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.r = piece.r;
        obj.userData.c = piece.c;
      }
    });
  }

  function buildBoardFromSimple(simple, ep = null, nextTurn = 'w') {
    clearAllPiecesFromScene();
    board = Array.from({ length: 8 }, () => Array(8).fill(null));
    if (!assetsLoaded) return;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sp = simple[r]?.[c];
        if (sp) board[r][c] = createRiggedPieceRecord(sp.type, sp.color, r, c, Boolean(sp.hasMoved));
      }
    }
    enPassantTarget = ep ? { r: ep.r, c: ep.c } : null;
    turn = nextTurn;
    updateCheckVisual();
    renderer.shadowMap.needsUpdate = true;
  }

  function initialSimpleBoard() {
    const back = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
    const brd = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (let c = 0; c < 8; c++) {
      brd[0][c] = { type: back[c], color: 'b', hasMoved: false };
      brd[1][c] = { type: 'pawn', color: 'b', hasMoved: false };
      brd[6][c] = { type: 'pawn', color: 'w', hasMoved: false };
      brd[7][c] = { type: back[c], color: 'w', hasMoved: false };
    }
    return brd;
  }

  // =========================================================================
  // Floating Speech Callouts
  // =========================================================================
  function showPieceCallout(piece, text, mood = 'fear', durationMs = 2800) {
    if (!calloutsLayer || !piece?.root || !text) return;
    while (activeCallouts.length >= 2) {
      activeCallouts.shift()?.el?.remove();
    }
    const el = document.createElement('div');
    el.className = `piece-callout callout-${mood}`;
    el.textContent = text;
    calloutsLayer.appendChild(el);
    activeCallouts.push({ el, piece, expiresAt: performance.now() + durationMs });
  }

  function triggerPieceVoice(piece, mood, category, interrupt = false) {
    if (!piece || !currentSettings.pieceVoicesEnabled) return '';
    const line = soundFX.pickDialogueLine(piece.type, mood, category);
    if (!line) return '';
    soundFX.speakPieceLine(line, piece.type, mood, piece.color, interrupt);
    showPieceCallout(piece, line, mood, mood === 'beg' ? 3200 : 2500);
    return line;
  }

  function updateCallouts(now) {
    for (let i = activeCallouts.length - 1; i >= 0; i--) {
      const c = activeCallouts[i];
      if (now >= c.expiresAt || !c.piece?.root) {
        c.el.remove();
        activeCallouts.splice(i, 1);
        continue;
      }
      c.piece.root.getWorldPosition(tmpProj);
      tmpProj.y += (c.piece.height || 0.56) + 0.14;
      tmpProj.project(camera);
      if (tmpProj.z > 1) {
        c.el.style.opacity = '0';
        continue;
      }
      const w = renderer.domElement.clientWidth || window.innerWidth;
      const h = renderer.domElement.clientHeight || window.innerHeight;
      c.el.style.opacity = '1';
      c.el.style.transform = `translate(${(tmpProj.x * 0.5 + 0.5) * w}px, ${(-tmpProj.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`;
    }
  }

  // =========================================================================
  // Markers & HUD Updates
  // =========================================================================
  function updateCheckVisual() {
    if (isInCheck(turn)) {
      const k = findKing(turn);
      if (k) {
        boardToWorld(k.r, k.c, tmpVecA);
        checkGlow.position.set(tmpVecA.x, BOARD_SURFACE_Y + 0.008, tmpVecA.z);
        checkGlow.visible = true;
        return;
      }
    }
    checkGlow.visible = false;
  }

  function refreshMarkers() {
    while (legalMarkersGroup.children.length > 0) legalMarkersGroup.remove(legalMarkersGroup.children[0]);
    while (threatArcsGroup.children.length > 0) threatArcsGroup.remove(threatArcsGroup.children[0]);

    if (selectedSquare) {
      boardToWorld(selectedSquare.r, selectedSquare.c, tmpVecA);
      selectedRing.position.set(tmpVecA.x, BOARD_SURFACE_Y + 0.006, tmpVecA.z);
      selectedRing.visible = true;

      for (const mv of legalMovesForSelected) {
        boardToWorld(mv.toR, mv.toC, tmpVecB);
        if (mv.capture) {
          const ring = new THREE.Mesh(ringGeo, capRingMat);
          ring.position.set(tmpVecB.x, BOARD_SURFACE_Y + 0.007, tmpVecB.z);
          legalMarkersGroup.add(ring);
          const mid = tmpVecA.clone().lerp(tmpVecB, 0.5);
          mid.y = BOARD_SURFACE_Y + 0.52;
          const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(tmpVecA.x, BOARD_SURFACE_Y + 0.25, tmpVecA.z),
            mid,
            new THREE.Vector3(tmpVecB.x, BOARD_SURFACE_Y + 0.25, tmpVecB.z)
          );
          threatArcsGroup.add(
            new THREE.Mesh(
              new THREE.TubeGeometry(curve, 14, 0.014, 6, false),
              new THREE.MeshBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0.65 })
            )
          );
        } else {
          const dot = new THREE.Mesh(dotGeo, dotMat);
          dot.position.set(tmpVecB.x, BOARD_SURFACE_Y + 0.005, tmpVecB.z);
          legalMarkersGroup.add(dot);
        }
      }
    } else {
      selectedRing.visible = false;
    }

    if (lastMoveCoords) {
      boardToWorld(lastMoveCoords.fromR, lastMoveCoords.fromC, tmpVecA);
      lastFromMark.position.set(tmpVecA.x, BOARD_SURFACE_Y + 0.003, tmpVecA.z);
      lastFromMark.visible = true;
      boardToWorld(lastMoveCoords.toR, lastMoveCoords.toC, tmpVecA);
      lastToMark.position.set(tmpVecA.x, BOARD_SURFACE_Y + 0.003, tmpVecA.z);
      lastToMark.visible = true;
    } else {
      lastFromMark.visible = false;
      lastToMark.visible = false;
    }
  }

  function formatMoveSAN(piece, mv, targetType, isCheck, isMate) {
    if (mv.castle === 'k') return isMate ? 'O-O#' : isCheck ? 'O-O+' : 'O-O';
    if (mv.castle === 'q') return isMate ? 'O-O-O#' : isCheck ? 'O-O-O+' : 'O-O-O';
    const letter =
      piece.type === 'knight' ? 'N' : piece.type === 'bishop' ? 'B' : piece.type === 'rook' ? 'R' : piece.type === 'queen' ? 'Q' : piece.type === 'king' ? 'K' : '';
    const dest = squareToAlg(mv.toR, mv.toC);
    const cap = mv.capture || targetType ? (letter ? 'x' : `${FILES[mv.fromC]}x`) : '';
    return `${letter}${cap}${dest}${isMate ? '#' : isCheck ? '+' : ''}`;
  }

  function updateHUD() {
    const turnDot = document.getElementById('turn-dot');
    const turnText = document.getElementById('turn-text');
    const modeBadge = document.getElementById('mode-badge');
    const sideBtn = document.getElementById('btn-side-toggle');
    const tray = document.getElementById('captured-tray');

    if (turnDot) {
      turnDot.style.background = turn === 'w' ? '#f5ecd7' : '#2d3345';
      turnDot.style.borderColor = turn === 'w' ? '#d4af37' : '#8da2c4';
    }
    if (turnText) {
      if (gameOver) turnText.textContent = lastCheckmatePayload?.title || 'Game Over';
      else if (isInCheck(turn)) turnText.textContent = `${turn === 'w' ? 'White' : 'Black'} in Check!`;
      else turnText.textContent = `${turn === 'w' ? 'White' : 'Black'} to Move`;
    }
    if (modeBadge) {
      if (mpState.active) {
        modeBadge.textContent = `${mpState.localColor === 'b' ? 'Black' : 'White'} · Live ${mpState.roomCode || 'Room'}`;
      } else {
        const lvl = getAILevelById(currentSettings.aiLevelId);
        modeBadge.textContent = `${singlePlayerColor === 'w' ? 'White' : 'Black'} · ${lvl.name} (${lvl.elo})`;
      }
    }
    if (sideBtn) {
      sideBtn.textContent = singlePlayerColor === 'w' ? 'Play as Black' : 'Play as White';
      sideBtn.style.display = mpState.active ? 'none' : '';
    }
    if (tray) {
      const wStr = capturedByWhite.map((t) => PIECE_GLYPHS.b[t] || '').join('');
      const bStr = capturedByBlack.map((t) => PIECE_GLYPHS.w[t] || '').join('');
      tray.textContent = [wStr, bStr].filter(Boolean).join('  ·  ') || 'No captures yet';
    }

    const pgnParts = [];
    for (let i = 0; i < historyEntries.length; i += 2) {
      pgnParts.push(`${Math.floor(i / 2) + 1}. ${historyEntries[i]?.san || ''}${historyEntries[i + 1] ? ' ' + historyEntries[i + 1].san : ''}`);
    }

    engineCallbacks.onHistoryChange?.({
      moves: historyEntries,
      pgnText: pgnParts.join(' '),
      inspectingPly,
      canUndo:
        !mpState.active && !gameOver && !activeAnimation &&
        currentSettings.aiLevelId <= 6 && historySnapshots.length > 0 && inspectingPly === null,
      pendingVoiceMove,
      playerColor: mpState.active ? mpState.localColor : singlePlayerColor,
      gameOver,
    });
  }

  // =========================================================================
  // Camera Presets & Responsive Android Aspect Framing
  // =========================================================================
  function getCameraPose(presetKey, flip) {
    const vp = getViewportMetrics();
    const isPortrait = vp.aspect < 0.92;
    const distMul = isPortrait ? Math.min(1.85, 1.12 / Math.max(0.46, vp.aspect)) : 1.0;
    const sideSign = (singlePlayerColor === 'b' ? -1 : 1) * (flip ? -1 : 1);

    if (presetKey === 'top') {
      return {
        pos: new THREE.Vector3(0, BOARD_SURFACE_Y + 4.35 * distMul, 0.16 * sideSign),
        target: new THREE.Vector3(0, BOARD_SURFACE_Y, 0),
      };
    }
    if (presetKey === 'side') {
      return {
        pos: new THREE.Vector3(3.65 * distMul * (flip ? -1 : 1), BOARD_SURFACE_Y + 1.85 * distMul, 0),
        target: new THREE.Vector3(0, BOARD_SURFACE_Y + 0.18, 0),
      };
    }
    if (presetKey === 'wide') {
      return {
        pos: new THREE.Vector3(-2.3 * distMul, 3.6 * distMul, 6.2 * distMul * sideSign),
        target: new THREE.Vector3(0, 1.15, -1.6 * sideSign),
      };
    }
    return {
      pos: new THREE.Vector3(0, BOARD_SURFACE_Y + 2.08 * distMul, 3.25 * distMul * sideSign),
      target: new THREE.Vector3(0, BOARD_SURFACE_Y + 0.16, 0),
    };
  }

  function applyCameraPreset(presetKey, toggleFlip = false) {
    if (toggleFlip && camPresetKey === presetKey) camFlipSide = !camFlipSide;
    else { camPresetKey = presetKey; camFlipSide = false; }
    const pose = getCameraPose(camPresetKey, camFlipSide);
    camTransition = {
      startPos: camera.position.clone(),
      endPos: pose.pos,
      startTarget: controls.target.clone(),
      endTarget: pose.target,
      t: 0,
      dur: 0.65,
    };
    ['player', 'top', 'side', 'wide'].forEach((k) => {
      document.getElementById(`btn-cam-${k}`)?.classList.toggle('active', k === camPresetKey);
    });
  }

  function handleResize() {
    const vp = getViewportMetrics();
    camera.aspect = vp.aspect;
    camera.fov = vp.aspect < 0.72 ? 52 : vp.aspect < 1.0 ? 48 : 44;
    camera.updateProjectionMatrix();
    renderer.setSize(vp.width, vp.height, false);
  }
  const resizeObserver = new ResizeObserver(handleResize);
  if (container) resizeObserver.observe(container);
  window.addEventListener('resize', handleResize);

  // =========================================================================
  // Animated Move & Combat (Original GLB Skeletal Attack/Shatter + Speech Holds!)
  // =========================================================================
  function startAnimatedMove(mv, options = {}) {
    const attacker = board[mv.fromR]?.[mv.fromC];
    if (!attacker) return false;
    const epCapturePos = mv.enPassant ? { r: mv.fromR, c: mv.toC } : null;
    const victim = epCapturePos ? board[epCapturePos.r][epCapturePos.c] : board[mv.toR][mv.toC];
    const castleRookFromC = mv.castle === 'k' ? 7 : mv.castle === 'q' ? 0 : null;
    const castleRookToC = mv.castle === 'k' ? 5 : mv.castle === 'q' ? 3 : null;
    const castleRook = castleRookFromC !== null ? board[mv.fromR][castleRookFromC] : null;

    if (!options.skipSnapshot) {
      historySnapshots.push({
        board: cloneSimpleBoard(board),
        turn,
        enPassantTarget: enPassantTarget ? { ...enPassantTarget } : null,
        capturedByWhite: [...capturedByWhite],
        capturedByBlack: [...capturedByBlack],
        lastMoveCoords: lastMoveCoords ? { ...lastMoveCoords } : null,
      });
    }

    selectedSquare = null;
    legalMovesForSelected = [];
    pendingVoiceMove = null;
    refreshMarkers();

    if (victim) {
      triggerPieceVoice(victim, 'beg', 'begAndScream', true);
      soundFX.playFearScream(victim.type, victim.color);
    } else {
      soundFX.playStoneSlide();
    }

    const fromPos = boardToWorld(mv.fromR, mv.fromC, new THREE.Vector3());
    const toPos = boardToWorld(mv.toR, mv.toC, new THREE.Vector3());
    const dirVec = toPos.clone().sub(fromPos);
    const faceAngle = Math.atan2(dirVec.x, dirVec.z);

    const savedCamPos = camera.position.clone();
    const savedTarget = controls.target.clone();
    const duelMode = currentSettings.duelCameraMode || 'cinematic';
    const isDuel = Boolean(victim && duelMode !== 'off');
    if (isDuel) {
      const mid = fromPos.clone().lerp(toPos, 0.5);
      const perp = new THREE.Vector3(-dirVec.z, 0, dirVec.x).normalize();
      if (perp.lengthSq() < 0.01) perp.set(1, 0, 0);
      const dist = duelMode === 'subtle' ? 2.1 : 1.48;
      const height = duelMode === 'subtle' ? 1.15 : 0.72;
      camTransition = {
        startPos: camera.position.clone(),
        endPos: mid.clone().addScaledVector(perp, dist).add(new THREE.Vector3(0, height, 0)),
        startTarget: controls.target.clone(),
        endTarget: new THREE.Vector3(mid.x, BOARD_SURFACE_Y + 0.25, mid.z),
        t: 0,
        dur: 0.55,
      };
    }

    activeAnimation = {
      mv,
      attacker,
      victim,
      epCapturePos,
      castleRook,
      castleRookFromPos: castleRook ? boardToWorld(mv.fromR, castleRookFromC, new THREE.Vector3()) : null,
      castleRookToPos: castleRook ? boardToWorld(mv.fromR, castleRookToC, new THREE.Vector3()) : null,
      castleRookToC,
      fromPos,
      toPos,
      faceAngle,
      isDuel,
      savedCamPos,
      savedTarget,
      phase: victim ? 'wait_pre_speech' : 'move',
      phaseTime: 0,
      preSpeechDone: !currentSettings.pieceVoicesEnabled || !victim,
      preStrikeDone: !currentSettings.pieceVoicesEnabled || !victim,
      taunted: false,
      struck: false,
      moveStarted: false,
      fromRemote: Boolean(options.fromRemote),
    };

    if (mpState.active && !options.fromRemote) {
      engineCallbacks.onLocalMove?.({
        fromR: mv.fromR, fromC: mv.fromC, toR: mv.toR, toC: mv.toC,
        castle: mv.castle || null, enPassant: Boolean(mv.enPassant),
      });
    }
    return true;
  }

  function finalizeMove(anim) {
    const { mv, attacker, victim, epCapturePos, castleRook, castleRookToC } = anim;
    board[mv.fromR][mv.fromC] = null;
    if (victim) {
      if (epCapturePos) board[epCapturePos.r][epCapturePos.c] = null;
      piecesGroup.remove(victim.root);
      if (attacker.color === 'w') capturedByWhite.push(victim.type);
      else capturedByBlack.push(victim.type);
    }
    board[mv.toR][mv.toC] = attacker;
    attacker.r = mv.toR;
    attacker.c = mv.toC;
    attacker.hasMoved = true;
    attacker.root.position.copy(anim.toPos);
    attacker.model.rotation.y = attacker.color === 'w' ? Math.PI : 0;
    playPieceAnim(attacker, 'Idle', 0.22);
    syncPieceUserData(attacker);

    if (castleRook && castleRookToC !== null) {
      board[mv.fromR][mv.castle === 'k' ? 7 : 0] = null;
      board[mv.fromR][castleRookToC] = castleRook;
      castleRook.c = castleRookToC;
      castleRook.hasMoved = true;
      castleRook.root.position.copy(anim.castleRookToPos);
      syncPieceUserData(castleRook);
    }

    if (attacker.type === 'pawn' && (mv.toR === 0 || mv.toR === 7)) {
      piecesGroup.remove(attacker.root);
      board[mv.toR][mv.toC] = createRiggedPieceRecord('queen', attacker.color, mv.toR, mv.toC, true);
    }

    enPassantTarget = mv.doublePawn ? { r: (mv.fromR + mv.toR) / 2, c: mv.fromC } : null;

    if (victim) {
      attacker.cheerUntil = performance.now() + 1800;
      soundFX.playCheerFanfare();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const ally = board[r][c];
          if (ally && ally.color === attacker.color && ally !== attacker && Math.random() < 0.25) {
            ally.cheerUntil = performance.now() + 1400;
          }
        }
      }
    }

    if (anim.isDuel && !gameOver) {
      camTransition = {
        startPos: camera.position.clone(),
        endPos: anim.savedCamPos,
        startTarget: controls.target.clone(),
        endTarget: anim.savedTarget,
        t: 0,
        dur: 0.72,
      };
    }

    lastMoveCoords = { fromR: mv.fromR, fromC: mv.fromC, toR: mv.toR, toC: mv.toC };
    turn = turn === 'w' ? 'b' : 'w';
    const oppMoves = getAllLegalMoves(turn);
    const oppCheck = isInCheck(turn);
    const isMate = oppCheck && oppMoves.length === 0;
    const isStale = !oppCheck && oppMoves.length === 0;

    historyEntries.push({
      ply: historyEntries.length + 1,
      san: formatMoveSAN(attacker, mv, victim?.type, oppCheck, isMate),
      fromAlg: squareToAlg(mv.fromR, mv.fromC),
      toAlg: squareToAlg(mv.toR, mv.toC),
      color: attacker.color,
      pieceType: attacker.type,
      capture: Boolean(victim),
      board: cloneSimpleBoard(board),
      turn,
    });

    updateCheckVisual();
    refreshMarkers();
    renderer.shadowMap.needsUpdate = true;

    if (isMate || isStale) {
      gameOver = true;
      if (isMate) {
        soundFX.playCheckmate();
        const winner = turn === 'w' ? 'Black' : 'White';
        lastCheckmatePayload = {
          title: 'Checkmate',
          subtitle: `${winner} Triumphs • The ${turn === 'w' ? 'White' : 'Black'} King Has Fallen`,
          crown: turn === 'w' ? '♚' : '♔',
        };
        const kpPos = findKing(turn);
        if (kpPos) {
          const kp = board[kpPos.r][kpPos.c];
          if (kp) {
            playPieceAnim(kp, 'Shatter', 0.12);
            spawnCrumbleDebris(kp.root.position, kp.color, 26);
            if (currentSettings.kingFallDramatic) shakeIntensity = 0.14;
          }
        }
      } else {
        lastCheckmatePayload = {
          title: 'Stalemate',
          subtitle: 'No legal moves remain — the match ends in a draw.',
          crown: '⚖',
        };
      }
      const overlay = document.getElementById('checkmate-overlay');
      const title = document.getElementById('checkmate-title');
      const sub = document.getElementById('checkmate-subtitle');
      const crown = document.getElementById('checkmate-crown');
      if (title) title.textContent = lastCheckmatePayload.title;
      if (sub) sub.textContent = lastCheckmatePayload.subtitle;
      if (crown) crown.textContent = lastCheckmatePayload.crown;
      overlay?.classList.add('visible');
    }

    activeAnimation = null;
    updateHUD();
    if (!gameOver && !mpState.active && !menuMode && turn !== singlePlayerColor) {
      scheduleAIMove();
    }
  }

  function scheduleAIMove(immediate = false) {
    if (aiTimer) { window.clearTimeout(aiTimer); aiTimer = null; }
    if (gameOver || activeAnimation || mpState.active || menuMode) return;
    aiTimer = window.setTimeout(() => {
      aiTimer = null;
      if (gameOver || activeAnimation || mpState.active || menuMode) return;
      const aiMove = chooseAIMoveForLevel(cloneSimpleBoard(board), turn, currentSettings.aiLevelId);
      if (aiMove) startAnimatedMove(aiMove);
    }, immediate ? 30 : Math.max(120, currentSettings.aiMoveDelayMs || 450));
  }

  // Pointer & Tap Interaction
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let pointerDownPos = null;

  function pickBoardCoords(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects([piecesGroup, boardGroup], true);
    for (const h of hits) {
      const ud = h.object.userData;
      if (ud && typeof ud.r === 'number' && typeof ud.c === 'number') return { r: ud.r, c: ud.c };
    }
    return null;
  }

  function handleBoardTap(r, c) {
    soundFX.unlockAudio();
    if (!isHumanTurn() || activeAnimation || menuMode) return;
    const clicked = board[r]?.[c];
    if (selectedSquare) {
      const mv = legalMovesForSelected.find((m) => m.toR === r && m.toC === c);
      if (mv) { startAnimatedMove(mv); return; }
    }
    if (clicked && clicked.color === turn) {
      selectedSquare = { r, c };
      legalMovesForSelected = getLegalMovesForSquare(r, c);
      soundFX.playSelect();
      const now = performance.now();
      const threatened = legalMovesForSelected.filter((m) => m.capture && board[m.toR]?.[m.toC]).map((m) => board[m.toR][m.toC]);
      threatened.forEach((tp) => { tp.fearUntil = now + 2600; });
      if (threatened.length > 0 && currentSettings.pieceVoicesEnabled) {
        triggerPieceVoice(threatened[0], 'fear', 'fearTargeted', false);
      }
      refreshMarkers();
      return;
    }
    selectedSquare = null;
    legalMovesForSelected = [];
    refreshMarkers();
  }

  renderer.domElement.addEventListener('pointerdown', (e) => {
    soundFX.unlockAudio();
    camTransition = null;
    pointerDownPos = { x: e.clientX, y: e.clientY };
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!pointerDownPos) return;
    const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    pointerDownPos = null;
    if (dist > 10) return;
    const coords = pickBoardCoords(e.clientX, e.clientY);
    if (coords) handleBoardTap(coords.r, coords.c);
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (isMobileDevice || menuMode) return;
    const coords = pickBoardCoords(e.clientX, e.clientY);
    hoveredSquare = coords;
    renderer.domElement.style.cursor =
      coords && board[coords.r]?.[coords.c]?.color === turn && isHumanTurn() ? 'pointer' : 'grab';
  });

  // Public Controls
  function resetChessBoard(orientCamera = true) {
    if (aiTimer) { window.clearTimeout(aiTimer); aiTimer = null; }
    activeAnimation = null;
    selectedSquare = null;
    legalMovesForSelected = [];
    pendingVoiceMove = null;
    capturedByWhite = [];
    capturedByBlack = [];
    historySnapshots = [];
    historyEntries = [];
    inspectingPly = null;
    lastMoveCoords = null;
    lastCheckmatePayload = null;
    gameOver = false;
    document.getElementById('checkmate-overlay')?.classList.remove('visible');
    soundFX.stopSpeech();
    buildBoardFromSimple(initialSimpleBoard(), null, 'w');
    refreshMarkers();
    if (orientCamera) applyCameraPreset('player', false);
    updateHUD();
    if (!mpState.active && !menuMode && turn !== singlePlayerColor) scheduleAIMove();
  }

  function undoLastPlayerTurn() {
    if (mpState.active || currentSettings.aiLevelId > 6 || activeAnimation || historySnapshots.length === 0) return { ok: false };
    if (aiTimer) { window.clearTimeout(aiTimer); aiTimer = null; }
    let snap = historySnapshots.pop();
    historyEntries.pop();
    if (snap && snap.turn !== singlePlayerColor && historySnapshots.length > 0) {
      snap = historySnapshots.pop();
      historyEntries.pop();
    }
    if (!snap) return { ok: false };
    capturedByWhite = [...snap.capturedByWhite];
    capturedByBlack = [...snap.capturedByBlack];
    lastMoveCoords = snap.lastMoveCoords ? { ...snap.lastMoveCoords } : null;
    buildBoardFromSimple(snap.board, snap.enPassantTarget, snap.turn);
    selectedSquare = null;
    legalMovesForSelected = [];
    gameOver = false;
    document.getElementById('checkmate-overlay')?.classList.remove('visible');
    refreshMarkers();
    updateHUD();
    return { ok: true };
  }

  function inspectHistoryPly(ply) {
    const entry = historyEntries.find((e) => e.ply === ply);
    if (!entry) return false;
    inspectingPly = ply;
    buildBoardFromSimple(entry.board, null, entry.turn);
    refreshMarkers();
    updateHUD();
    return true;
  }

  function exitHistoryInspect() {
    if (inspectingPly === null) return false;
    inspectingPly = null;
    const latest = historyEntries[historyEntries.length - 1];
    buildBoardFromSimple(latest ? latest.board : initialSimpleBoard(), null, latest ? latest.turn : 'w');
    refreshMarkers();
    updateHUD();
    return true;
  }

  function executeVoiceCommand(transcript) {
    const legalMoves = getAllLegalMoves(turn).map((m) => ({
      pieceType: board[m.fromR][m.fromC].type,
      fromR: m.fromR, fromC: m.fromC, toR: m.toR, toC: m.toC,
      capture: Boolean(m.capture), targetType: board[m.toR]?.[m.toC]?.type || null, castle: Boolean(m.castle),
    }));
    const outcome = parseVoiceCommand(transcript, legalMoves, { pendingMove: pendingVoiceMove, confirmBeforeBlunder: currentSettings.confirmBeforeBlunder });
    if (outcome.kind === 'action') {
      if (outcome.action === 'reset') resetChessBoard(true);
      else if (outcome.action === 'undo') undoLastPlayerTurn();
      else if (outcome.action === 'ai_move') scheduleAIMove(true);
      else if (outcome.action === 'cam_player') applyCameraPreset('player', false);
      else if (outcome.action === 'cam_top') applyCameraPreset('top', false);
      else if (outcome.action === 'cam_side') applyCameraPreset('side', false);
      else if (outcome.action === 'cam_wide') applyCameraPreset('wide', false);
      else if (outcome.action === 'open_settings') engineCallbacks.onOpenSettings?.();
      else if (outcome.action === 'hide_ui') toggleUI(true);
      else if (outcome.action === 'show_ui') toggleUI(false);
      else if (outcome.action === 'confirm_pending' && pendingVoiceMove) {
        const mv = getLegalMovesForSquare(pendingVoiceMove.fromR, pendingVoiceMove.fromC).find((m) => m.toR === pendingVoiceMove.toR && m.toC === pendingVoiceMove.toC);
        pendingVoiceMove = null;
        if (mv) startAnimatedMove(mv);
      } else if (outcome.action === 'cancel_pending') { pendingVoiceMove = null; updateHUD(); }
    } else if (outcome.kind === 'pending_confirm') {
      pendingVoiceMove = outcome.move;
      selectedSquare = { r: outcome.move.fromR, c: outcome.move.fromC };
      legalMovesForSelected = getLegalMovesForSquare(selectedSquare.r, selectedSquare.c);
      refreshMarkers();
      updateHUD();
    } else if (outcome.kind === 'move' && isHumanTurn()) {
      const mv = getLegalMovesForSquare(outcome.move.fromR, outcome.move.fromC).find((m) => m.toR === outcome.move.toR && m.toC === outcome.move.toC);
      if (mv) startAnimatedMove(mv);
    } else if (outcome.kind === 'select' && isHumanTurn()) handleBoardTap(outcome.fromR, outcome.fromC);
    return outcome;
  }

  function confirmPendingVoiceMove() {
    if (!pendingVoiceMove) return { kind: 'error', message: 'No pending move' };
    const mv = getLegalMovesForSquare(pendingVoiceMove.fromR, pendingVoiceMove.fromC).find((m) => m.toR === pendingVoiceMove.toR && m.toC === pendingVoiceMove.toC);
    pendingVoiceMove = null;
    if (mv) { startAnimatedMove(mv); return { kind: 'action', action: 'confirm_pending', label: 'Confirmed' }; }
    return { kind: 'error', message: 'Move no longer legal' };
  }

  function cancelPendingVoiceMove() {
    pendingVoiceMove = null;
    selectedSquare = null;
    legalMovesForSelected = [];
    refreshMarkers();
    updateHUD();
    return { kind: 'action', action: 'cancel_pending', label: 'Cancelled' };
  }

  function toggleUI(force) {
    const hidden = typeof force === 'boolean' ? force : !document.body.classList.contains('cinematic-ui-hidden');
    document.body.classList.toggle('cinematic-ui-hidden', hidden);
    const btn = document.getElementById('btn-hide-ui');
    if (btn) btn.textContent = hidden ? 'Show UI [H]' : 'Hide UI [H]';
  }

  function setLocation(locId) {
    const loc = getLocationById(locId);
    applyLocationVisibility(loc.id);
    currentSettings = { ...currentSettings, locationId: loc.id };
    saveWizardSettings(currentSettings);
    return loc.id;
  }

  function applySettings(patch) {
    currentSettings = {
      ...currentSettings,
      ...patch,
      colors: patch.colors ? { ...currentSettings.colors, ...patch.colors } : currentSettings.colors,
    };
    saveWizardSettings(currentSettings);

    lightPieceMat.color.set(currentSettings.colors.lightPiece);
    darkPieceMat.color.set(currentSettings.colors.darkPiece);
    Object.assign(lightPieceMat, getFinishProps(currentSettings.colors.lightFinish));
    Object.assign(darkPieceMat, getFinishProps(currentSettings.colors.darkFinish));
    trimGoldMat.color.set(currentSettings.colors.trimMetal);
    lightSqMat.color.set(currentSettings.colors.lightSquare);
    darkSqMat.color.set(currentSettings.colors.darkSquare);
    brazierLeftLight.color.set(currentSettings.colors.flameAccent);
    brazierRightLight.color.set(currentSettings.colors.flameAccent);

    if (patch.locationId) applyLocationVisibility(getLocationById(patch.locationId).id);
    else if (currentSettings.locationId === 'cathedral') {
      scene.background = new THREE.Color(currentSettings.colors.fogColor);
      scene.fog = new THREE.FogExp2(currentSettings.colors.fogColor, 0.028);
      hemiLight.color.set(currentSettings.colors.ambientTint);
    }

    if (patch.graphicsQuality) {
      renderer.setPixelRatio(targetDpr(currentSettings.graphicsQuality));
      const shadowsOn = !isSoftwareGl && currentSettings.graphicsQuality !== 'battery_saver';
      renderer.shadowMap.enabled = shadowsOn;
      keyLight.castShadow = shadowsOn;
      renderer.shadowMap.needsUpdate = true;
    }

    soundFX.setEnabled(currentSettings.soundEnabled);
    soundFX.setVoicesEnabled(currentSettings.pieceVoicesEnabled);
    soundFX.setVoiceEngine(currentSettings.voiceEngine || 'auto');
    soundFX.setVoiceDucking(currentSettings.voiceDucking !== false);
    updateHUD();
    return currentSettings;
  }

  function setSinglePlayerSide(color) { singlePlayerColor = color === 'b' ? 'b' : 'w'; resetChessBoard(true); }
  function setMenuMode(paused) {
    menuMode = Boolean(paused);
    if (!menuMode && !gameOver && !mpState.active && turn !== singlePlayerColor) scheduleAIMove();
  }
  function executeRemoteMove(moveData) {
    if (!moveData) return false;
    const mv = getLegalMovesForSquare(moveData.fromR, moveData.fromC).find((m) => m.toR === moveData.toR && m.toC === moveData.toC);
    return mv ? startAnimatedMove(mv, { fromRemote: true }) : false;
  }
  function setMultiplayerState(next) {
    mpState = {
      active: Boolean(next?.active),
      localColor: next?.localColor === 'b' ? 'b' : next?.localColor === 'w' ? 'w' : null,
      roomCode: next?.roomCode || null,
    };
    if (mpState.active && mpState.localColor) singlePlayerColor = mpState.localColor;
    updateHUD();
  }

  // Bind HUD buttons
  document.getElementById('btn-side-toggle')?.addEventListener('click', () => setSinglePlayerSide(singlePlayerColor === 'w' ? 'b' : 'w'));
  document.getElementById('btn-ai-move')?.addEventListener('click', () => scheduleAIMove(true));
  document.getElementById('btn-reset')?.addEventListener('click', () => resetChessBoard(true));
  document.getElementById('btn-cam-player')?.addEventListener('click', () => applyCameraPreset('player', true));
  document.getElementById('btn-cam-top')?.addEventListener('click', () => applyCameraPreset('top', true));
  document.getElementById('btn-cam-side')?.addEventListener('click', () => applyCameraPreset('side', true));
  document.getElementById('btn-cam-wide')?.addEventListener('click', () => applyCameraPreset('wide', true));
  document.getElementById('btn-hide-ui')?.addEventListener('click', () => toggleUI());
  document.getElementById('btn-checkmate-dismiss')?.addEventListener('click', () => document.getElementById('checkmate-overlay')?.classList.remove('visible'));
  document.getElementById('btn-checkmate-newgame')?.addEventListener('click', () => resetChessBoard(true));
  document.getElementById('btn-checkmate-replay')?.addEventListener('click', () => { shakeIntensity = 0.14; });

  const onKeyDown = (e) => {
    if (e.target?.tagName?.toLowerCase() === 'input') return;
    if (e.key === 'h' || e.key === 'H') toggleUI();
    else if (e.key === '1') applyCameraPreset('player', false);
    else if (e.key === '2') applyCameraPreset('top', false);
    else if (e.key === '3') applyCameraPreset('side', false);
    else if (e.key === '4') applyCameraPreset('wide', false);
  };
  window.addEventListener('keydown', onKeyDown);

  // Start loading ALL 7 original sculpted GLB assets in parallel + preload MP3 voices!
  void loadAllOriginalGLBs().catch((err) => {
    console.error('Failed loading Cathedral/Piece GLBs:', err);
    setLoaderProgress(100, 'Could not load 3D Sanctum assets.');
  });
  void soundFX.preloadBundledVoices();

  // =========================================================================
  // Optimized Render Loop (Full Original Visuals + Smart Idle Mixer Staggering!)
  // =========================================================================
  let lastTime = performance.now();
  let frameCount = 0;
  let idleDtAccum = 0;
  let disposed = false;

  function animate(now) {
    if (disposed) return;
    requestAnimationFrame(animate);

    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    const tSec = now * 0.001;
    frameCount += 1;

    // Gentle orbit sway when sitting on Main Menu
    if (menuMode && !camTransition) {
      const a = tSec * 0.14;
      const vp = getViewportMetrics();
      const rad = vp.aspect < 0.85 ? 5.2 : 4.15;
      camera.position.set(Math.sin(a) * rad, vp.aspect < 0.85 ? 2.85 : 2.35, Math.cos(a) * rad);
      controls.target.set(0, 0.96, 0);
    }

    if (camTransition) {
      camTransition.t += dt;
      const u = Math.min(1, camTransition.t / camTransition.dur);
      const e = easeInOutCubic(u);
      camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, e);
      controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, e);
      if (u >= 1) camTransition = null;
    }

    if (shakeIntensity > 0.001) {
      camera.position.x += (Math.random() - 0.5) * shakeIntensity;
      camera.position.y += (Math.random() - 0.5) * shakeIntensity * 0.6;
      shakeIntensity *= Math.pow(0.05, dt);
    }

    // Flicker Cathedral braziers warmly
    if (cathedralGroup.visible) {
      const flickL = 4.9 + Math.sin(tSec * 8.2) * 0.6 + Math.sin(tSec * 19.3) * 0.25;
      const flickR = 4.9 + Math.cos(tSec * 7.7) * 0.6 + Math.sin(tSec * 17.1) * 0.25;
      brazierLeftLight.intensity = flickL;
      brazierRightLight.intensity = flickR;
      for (let i = 0; i < brazierFlameMeshes.length; i++) {
        const fm = brazierFlameMeshes[i];
        fm.scale.y = 0.94 + Math.sin(tSec * 11.2 + i * 1.4) * 0.09;
      }
    } else {
      altWorld.update(tSec, dt);
    }

    // Active move & combat animation with speech-completion waits + full GLB Attack/Shatter clips
    if (activeAnimation) {
      const a = activeAnimation;
      a.phaseTime += dt;
      if (a.attacker?.mixer) a.attacker.mixer.update(dt);
      if (a.victim?.mixer) a.victim.mixer.update(dt);
      if (a.castleRook?.mixer) a.castleRook.mixer.update(dt);
      renderer.shadowMap.needsUpdate = true;

      if (a.phase === 'wait_pre_speech') {
        if (a.preSpeechDone || !soundFX.isSpeechActive() || a.phaseTime > 3.6) {
          a.preSpeechDone = true;
          a.phase = 'approach';
          a.phaseTime = 0;
        }
      } else if (a.phase === 'move') {
        if (!a.moveStarted) { a.moveStarted = true; playPieceAnim(a.attacker, 'Move', 0.12); }
        const dur = a.attacker.type === 'knight' ? 0.62 : 0.48;
        const u = Math.min(1, a.phaseTime / dur);
        const e = easeInOutCubic(u);
        a.attacker.root.position.lerpVectors(a.fromPos, a.toPos, e);
        if (a.attacker.type === 'knight') a.attacker.root.position.y = BOARD_SURFACE_Y + Math.sin(u * Math.PI) * 0.36;
        if (a.castleRook) a.castleRook.root.position.lerpVectors(a.castleRookFromPos, a.castleRookToPos, e);
        if (u >= 1) finalizeMove(a);
      } else if (a.phase === 'approach') {
        if (!a.moveStarted) { a.moveStarted = true; playPieceAnim(a.attacker, 'Move', 0.12); }
        const dur = 0.52;
        const u = Math.min(1, a.phaseTime / dur);
        const e = easeOutCubic(u);
        const stopPos = tmpVecA.copy(a.toPos).lerp(a.fromPos, 0.36);
        a.attacker.root.position.lerpVectors(a.fromPos, stopPos, e);
        a.attacker.model.rotation.y = a.faceAngle;
        if (a.attacker.type === 'knight') a.attacker.root.position.y = BOARD_SURFACE_Y + Math.sin(u * Math.PI) * 0.34;
        if (u >= 1) {
          playPieceAnim(a.attacker, 'Idle', 0.14);
          if (!a.taunted) {
            a.taunted = true;
            triggerPieceVoice(a.attacker, 'taunt', 'tauntEnemy', true);
          }
          a.phase = 'wait_strike_speech';
          a.phaseTime = 0;
        }
      } else if (a.phase === 'wait_strike_speech') {
        if ((a.preStrikeDone && a.phaseTime > 0.22) || !soundFX.isSpeechActive() || a.phaseTime > 3.2) {
          a.preStrikeDone = true;
          playPieceAnim(a.attacker, 'Attack', 0.08);
          a.phase = 'strike';
          a.phaseTime = 0;
        }
      } else if (a.phase === 'strike') {
        const dur = 0.85;
        const u = Math.min(1, a.phaseTime / dur);
        if (u >= 0.45 && !a.struck) {
          a.struck = true;
          soundFX.playSwordStrike();
          soundFX.playStoneCrumble();
          shakeIntensity = 0.065;
          if (a.victim) {
            playPieceAnim(a.victim, 'Shatter', 0.06);
            spawnCrumbleDebris(a.victim.root.position, a.victim.color, 20);
          }
        }
        if (u >= 1) finalizeMove(a);
      }
    }

    // Performance win with zero visual loss: throttle idle skeletal skinning updates on mobile!
    idleDtAccum += dt;
    const idleInterval = isMobileDevice ? 3 : 2;
    const updateIdleMixers = frameCount % idleInterval === 0;
    const stepDt = updateIdleMixers ? idleDtAccum : 0;
    if (updateIdleMixers) idleDtAccum = 0;

    for (let r = 0; r < 8; r++) {
      const row = board[r];
      if (!row) continue;
      for (let c = 0; c < 8; c++) {
        const p = row[c];
        if (!p?.root) continue;
        if (activeAnimation?.attacker === p || activeAnimation?.victim === p) continue;
        if (updateIdleMixers && p.mixer) p.mixer.update(stepDt);
        if (now < p.fearUntil) {
          p.model.position.x = Math.sin(tSec * 44 + p.phaseOffset) * 0.015;
          p.model.rotation.z = Math.sin(tSec * 36) * 0.04;
        } else if (now < p.cheerUntil) {
          p.model.position.x = 0;
          p.model.position.y = Math.abs(Math.sin(tSec * 9.5 + p.phaseOffset)) * 0.06;
          p.model.rotation.z = Math.sin(tSec * 9.5) * 0.05;
        } else {
          p.model.position.x = 0;
          p.model.position.y = 0;
          p.model.rotation.z = 0;
        }
      }
    }

    // Debris physics
    for (let i = debrisPool.length - 1; i >= 0; i--) {
      const d = debrisPool[i];
      d.life += dt;
      d.vy -= 4.2 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.y += d.ry * dt;
      if (d.mesh.position.y < BOARD_SURFACE_Y + 0.025) {
        d.mesh.position.y = BOARD_SURFACE_Y + 0.025;
        d.vy *= -0.3;
        d.vx *= 0.72;
        d.vz *= 0.72;
      }
      if (d.life >= d.maxLife) {
        debrisGroup.remove(d.mesh);
        debrisPool.splice(i, 1);
      }
    }

    if (selectedRing.visible) {
      const s = 0.96 + Math.sin(tSec * 5.2) * 0.05;
      selectedRing.scale.set(s, s, 1);
    }
    if (checkGlow.visible) {
      checkGlow.material.opacity = 0.45 + Math.sin(tSec * 7.5) * 0.35;
    }

    controls.update();
    renderer.render(scene, camera);
    updateCallouts(now);
  }
  requestAnimationFrame(animate);

  const api = {
    toggleUI,
    applySettings,
    getSettings: () => currentSettings,
    setLocation,
    setMenuMode,
    setSinglePlayerSide,
    resetChessBoard,
    executeVoiceCommand,
    confirmPendingVoiceMove,
    cancelPendingVoiceMove,
    undoLastPlayerTurn,
    inspectHistoryPly,
    exitHistoryInspect,
    executeRemoteMove,
    setMultiplayerState,
    getState: () => ({
      turn, gameOver, locationId: currentSettings.locationId,
      assetsLoaded, movesCount: historyEntries.length,
      hoveredSquare, multiplayer: { ...mpState },
    }),
    dispose: () => {
      disposed = true;
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', onKeyDown);
      altWorld.dispose();
      renderer.dispose();
    },
  };
  window.wizardChess = api;
  return api;
}
