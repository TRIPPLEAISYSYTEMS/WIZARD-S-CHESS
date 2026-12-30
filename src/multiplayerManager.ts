export type MultiplayerTransport = 'wifi_lan' | 'wifi_direct_p2p' | 'bluetooth';

export interface MultiplayerMovePayload {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  castle?: 'k' | 'q' | null;
  enPassant?: boolean;
}

export interface BluetoothDeviceItem {
  name: string;
  address: string;
}

export interface MultiplayerStatus {
  connected: boolean;
  transport: MultiplayerTransport | null;
  roomCode: string | null;
  localColor: 'w' | 'b' | null;
  statusText: string;
  waitingForPeer: boolean;
  lanUrls: string[];
  nativeBluetoothAvailable: boolean;
  p2pOfferCode: string;
  p2pAnswerCode: string;
}

interface CapacitorBluetoothPlugin {
  ensurePermissions: () => Promise<{ granted: boolean }>;
  listPairedDevices: () => Promise<{ devices: BluetoothDeviceItem[] }>;
  hostGame: () => Promise<{ listening: boolean }>;
  connectToDevice: (opts: { address: string }) => Promise<{ connected: boolean; deviceName?: string }>;
  sendMessage: (opts: { payload: string }) => Promise<{ sent: boolean }>;
  disconnect: () => Promise<{ disconnected: boolean }>;
  addListener: (
    eventName: 'bluetoothStatus' | 'bluetoothMessage',
    callback: (data: Record<string, string>) => void
  ) => Promise<{ remove: () => void }>;
}

function getNativeBluetooth(): CapacitorBluetoothPlugin | null {
  const cap = (window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: { BluetoothChess?: CapacitorBluetoothPlugin };
    };
  }).Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.BluetoothChess) {
    return cap.Plugins.BluetoothChess;
  }
  return null;
}

type Listener = (status: MultiplayerStatus) => void;
type RemoteMoveHandler = (mv: MultiplayerMovePayload) => void;
type RemoteResetHandler = () => void;

class MultiplayerManager {
  private ws: WebSocket | null = null;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private bc: BroadcastChannel | null = null;
  private btListenersReady = false;

  private onStatusListeners = new Set<Listener>();
  private onMoveHandler: RemoteMoveHandler | null = null;
  private onResetHandler: RemoteResetHandler | null = null;

  private state: MultiplayerStatus = {
    connected: false,
    transport: null,
    roomCode: null,
    localColor: null,
    statusText: 'Offline',
    waitingForPeer: false,
    lanUrls: [],
    nativeBluetoothAvailable: false,
    p2pOfferCode: '',
    p2pAnswerCode: '',
  };

  constructor() {
    if (typeof window !== 'undefined') {
      this.state.nativeBluetoothAvailable = Boolean(getNativeBluetooth());
    }
  }

  getStatus(): MultiplayerStatus {
    return { ...this.state };
  }

  subscribe(fn: Listener): () => void {
    this.onStatusListeners.add(fn);
    fn(this.getStatus());
    return () => this.onStatusListeners.delete(fn);
  }

  bindEngineHandlers(onMove: RemoteMoveHandler, onReset: RemoteResetHandler): void {
    this.onMoveHandler = onMove;
    this.onResetHandler = onReset;
  }

  private emit(patch: Partial<MultiplayerStatus>): void {
    this.state = { ...this.state, ...patch };
    const snap = this.getStatus();
    this.onStatusListeners.forEach((fn) => fn(snap));
  }

  async fetchLanInfo(): Promise<string[]> {
    try {
      const res = await fetch('/api/network/info');
      if (!res.ok) return [];
      const data = (await res.json()) as { lanUrls?: string[] };
      const urls = Array.isArray(data.lanUrls) ? data.lanUrls : [];
      this.emit({ lanUrls: urls });
      return urls;
    } catch {
      return [];
    }
  }

  private handleIncomingJson(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.type === 'move' && msg.move) {
      this.onMoveHandler?.(msg.move as MultiplayerMovePayload);
    } else if (msg.type === 'reset') {
      this.onResetHandler?.();
    } else if (msg.type === 'room_created') {
      this.emit({
        connected: false,
        waitingForPeer: true,
        transport: 'wifi_lan',
        roomCode: String(msg.roomCode || ''),
        localColor: msg.color === 'b' ? 'b' : 'w',
        statusText: `Hosting room ${msg.roomCode} — waiting for opponent...`,
      });
    } else if (msg.type === 'room_joined') {
      this.emit({
        connected: true,
        waitingForPeer: false,
        transport: 'wifi_lan',
        roomCode: String(msg.roomCode || ''),
        localColor: msg.color === 'b' ? 'b' : 'w',
        statusText: `Joined room ${msg.roomCode} as ${msg.color === 'b' ? 'Black' : 'White'}`,
      });
    } else if (msg.type === 'peer_joined') {
      this.emit({
        connected: true,
        waitingForPeer: false,
        statusText: `Opponent joined room ${msg.roomCode} — match live!`,
      });
    } else if (msg.type === 'peer_left') {
      this.emit({
        connected: false,
        waitingForPeer: true,
        statusText: 'Opponent disconnected — waiting for reconnect...',
      });
    } else if (msg.type === 'error') {
      this.emit({
        statusText: String(msg.message || 'Multiplayer error'),
      });
    }
  }

  // -------------------------------------------------------------------
  // 1. Local Wi-Fi (WebSocket /api/ws)
  // -------------------------------------------------------------------
  private ensureWebSocket(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve(this.ws);
    }
    return new Promise((resolve, reject) => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/api/ws`;
      const socket = new WebSocket(url);
      const timer = window.setTimeout(() => {
        socket.close();
        reject(new Error('Could not reach local Wi-Fi match server.'));
      }, 4500);
      socket.onopen = () => {
        window.clearTimeout(timer);
        this.ws = socket;
        resolve(socket);
      };
      socket.onmessage = (ev) => this.handleIncomingJson(String(ev.data));
      socket.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Local Wi-Fi WebSocket connection failed.'));
      };
      socket.onclose = () => {
        if (this.ws === socket) this.ws = null;
      };
    });
  }

  async hostLanRoom(preferredColor: 'w' | 'b' = 'w'): Promise<void> {
    this.disconnect();
    void this.fetchLanInfo();
    try {
      const ws = await this.ensureWebSocket();
      ws.send(JSON.stringify({ type: 'create_room', color: preferredColor }));
    } catch {
      // Same-browser tab fallback via BroadcastChannel when running offline/static
      const code = Math.random().toString(36).slice(2, 6).toUpperCase();
      this.bc = new BroadcastChannel(`wizardchess-${code}`);
      this.bc.onmessage = (e) => this.handleIncomingJson(String(e.data));
      this.emit({
        connected: false,
        waitingForPeer: true,
        transport: 'wifi_lan',
        roomCode: code,
        localColor: preferredColor,
        statusText: `Room ${code} open locally (same device/tab fallback).`,
      });
    }
  }

  async joinLanRoom(roomCode: string): Promise<void> {
    const clean = roomCode.trim().toUpperCase();
    if (!clean) {
      this.emit({ statusText: 'Enter a 4-character room code.' });
      return;
    }
    this.disconnect();
    try {
      const ws = await this.ensureWebSocket();
      ws.send(JSON.stringify({ type: 'join_room', roomCode: clean }));
    } catch {
      this.emit({ statusText: 'Wi-Fi match server unreachable. Try Direct Hotspot P2P tab.' });
    }
  }

  // -------------------------------------------------------------------
  // 2. Direct Hotspot P2P (Serverless WebRTC DataChannel via Offer/Answer)
  // -------------------------------------------------------------------
  async createDirectOffer(): Promise<string> {
    this.disconnect();
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    const dc = pc.createDataChannel('chess');
    this.attachDataChannel(dc, 'w');

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this.waitForIceComplete(pc);
    const code = btoa(JSON.stringify(pc.localDescription));
    this.emit({
      transport: 'wifi_direct_p2p',
      localColor: 'w',
      roomCode: 'P2P',
      waitingForPeer: true,
      p2pOfferCode: code,
      statusText: 'Share this Offer Code with your opponent on the same Wi-Fi/hotspot.',
    });
    return code;
  }

  async acceptDirectOffer(offerCode: string): Promise<string> {
    this.disconnect();
    const desc = JSON.parse(atob(offerCode.trim())) as RTCSessionDescriptionInit;
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    pc.ondatachannel = (ev) => this.attachDataChannel(ev.channel, 'b');

    await pc.setRemoteDescription(desc);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this.waitForIceComplete(pc);
    const code = btoa(JSON.stringify(pc.localDescription));
    this.emit({
      transport: 'wifi_direct_p2p',
      localColor: 'b',
      roomCode: 'P2P',
      waitingForPeer: true,
      p2pAnswerCode: code,
      statusText: 'Send this Answer Code back to the host to connect!',
    });
    return code;
  }

  async finishDirectAnswer(answerCode: string): Promise<void> {
    if (!this.pc) {
      this.emit({ statusText: 'Create an Offer Code first.' });
      return;
    }
    const desc = JSON.parse(atob(answerCode.trim())) as RTCSessionDescriptionInit;
    await this.pc.setRemoteDescription(desc);
  }

  private waitForIceComplete(pc: RTCPeerConnection): Promise<void> {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        window.clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', check);
        resolve();
      };
      const check = () => {
        if (pc.iceGatheringState === 'complete') done();
      };
      const timer = window.setTimeout(done, 1800);
      pc.addEventListener('icegatheringstatechange', check);
    });
  }

  private attachDataChannel(dc: RTCDataChannel, color: 'w' | 'b'): void {
    this.dc = dc;
    dc.onopen = () => {
      this.emit({
        connected: true,
        waitingForPeer: false,
        transport: 'wifi_direct_p2p',
        localColor: color,
        roomCode: 'P2P',
        statusText: `Direct Hotspot P2P live! You play ${color === 'w' ? 'White' : 'Black'}.`,
      });
    };
    dc.onmessage = (ev) => this.handleIncomingJson(String(ev.data));
    dc.onclose = () => {
      this.emit({ connected: false, statusText: 'Direct P2P connection closed.' });
    };
  }

  // -------------------------------------------------------------------
  // 3. Bluetooth Direct (Native Android Capacitor RFCOMM Plugin)
  // -------------------------------------------------------------------
  private async bindBluetoothListeners(bt: CapacitorBluetoothPlugin): Promise<void> {
    if (this.btListenersReady) return;
    this.btListenersReady = true;
    await bt.addListener('bluetoothMessage', (data) => {
      if (data?.payload) this.handleIncomingJson(data.payload);
    });
    await bt.addListener('bluetoothStatus', (data) => {
      if (data?.status === 'listening') {
        this.emit({
          waitingForPeer: true,
          transport: 'bluetooth',
          localColor: 'w',
          roomCode: 'BT',
          statusText: 'Bluetooth host listening — have opponent select your phone.',
        });
      } else if (data?.status === 'connected') {
        const isHost = data.role === 'host';
        this.emit({
          connected: true,
          waitingForPeer: false,
          transport: 'bluetooth',
          localColor: isHost ? 'w' : 'b',
          roomCode: 'BT',
          statusText: `Bluetooth match live! You play ${isHost ? 'White' : 'Black'}.`,
        });
      } else if (data?.status === 'disconnected') {
        this.emit({
          connected: false,
          waitingForPeer: false,
          statusText: 'Bluetooth opponent disconnected.',
        });
      } else if (data?.status === 'error') {
        this.emit({ statusText: data.message || 'Bluetooth error.' });
      }
    });
  }

  async listBluetoothDevices(): Promise<BluetoothDeviceItem[]> {
    const bt = getNativeBluetooth();
    if (!bt) {
      this.emit({
        statusText: 'Classic Bluetooth RFCOMM runs inside the installed Android APK. In a browser, use Local Wi-Fi or Direct Hotspot P2P.',
      });
      return [];
    }
    await bt.ensurePermissions();
    await this.bindBluetoothListeners(bt);
    const res = await bt.listPairedDevices();
    return res.devices || [];
  }

  async hostBluetoothGame(): Promise<void> {
    const bt = getNativeBluetooth();
    if (!bt) {
      this.emit({
        statusText: 'Bluetooth hosting requires the Android APK build.',
      });
      return;
    }
    this.disconnect();
    await bt.ensurePermissions();
    await this.bindBluetoothListeners(bt);
    await bt.hostGame();
  }

  async connectBluetoothDevice(address: string): Promise<void> {
    const bt = getNativeBluetooth();
    if (!bt) return;
    this.disconnect();
    await bt.ensurePermissions();
    await this.bindBluetoothListeners(bt);
    await bt.connectToDevice({ address });
  }

  // -------------------------------------------------------------------
  // Unified Send & Disconnect
  // -------------------------------------------------------------------
  sendMove(move: MultiplayerMovePayload): void {
    const payload = JSON.stringify({ type: 'move', move });
    this.sendRaw(payload);
  }

  sendReset(): void {
    this.sendRaw(JSON.stringify({ type: 'reset' }));
  }

  private sendRaw(payload: string): void {
    if (this.state.transport === 'wifi_lan') {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(payload);
      } else if (this.bc) {
        this.bc.postMessage(payload);
      }
    } else if (this.state.transport === 'wifi_direct_p2p' && this.dc?.readyState === 'open') {
      this.dc.send(payload);
    } else if (this.state.transport === 'bluetooth') {
      const bt = getNativeBluetooth();
      if (bt) void bt.sendMessage({ payload });
    }
  }

  disconnect(): void {
    if (this.ws) {
      try {
        this.ws.send(JSON.stringify({ type: 'leave_room' }));
      } catch {
        // Ignore send failure on closing socket
      }
      this.ws.close();
      this.ws = null;
    }
    if (this.dc) {
      this.dc.close();
      this.dc = null;
    }
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
    if (this.bc) {
      this.bc.close();
      this.bc = null;
    }
    const bt = getNativeBluetooth();
    if (bt && this.state.transport === 'bluetooth') {
      void bt.disconnect();
    }
    this.emit({
      connected: false,
      waitingForPeer: false,
      transport: null,
      roomCode: null,
      localColor: null,
      p2pOfferCode: '',
      p2pAnswerCode: '',
      statusText: 'Offline',
    });
  }
}

export const multiplayerManager = new MultiplayerManager();
