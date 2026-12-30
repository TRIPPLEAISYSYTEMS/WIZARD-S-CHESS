import React, { useEffect, useState } from 'react';
import {
  BluetoothDeviceItem,
  multiplayerManager,
  MultiplayerStatus,
} from './multiplayerManager';

type MPTab = 'wifi' | 'p2p' | 'bluetooth';

interface MultiplayerModalProps {
  open: boolean;
  status: MultiplayerStatus;
  onClose: () => void;
  onMatchReady: (color: 'w' | 'b') => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  open,
  status,
  onClose,
  onMatchReady,
}) => {
  const [tab, setTab] = useState<MPTab>('wifi');
  const [roomInput, setRoomInput] = useState('');
  const [hostColor, setHostColor] = useState<'w' | 'b'>('w');
  const [remoteOfferInput, setRemoteOfferInput] = useState('');
  const [remoteAnswerInput, setRemoteAnswerInput] = useState('');
  const [btDevices, setBtDevices] = useState<BluetoothDeviceItem[]>([]);
  const [localMsg, setLocalMsg] = useState('');

  useEffect(() => {
    if (open && tab === 'wifi') {
      void multiplayerManager.fetchLanInfo();
    }
  }, [open, tab]);

  if (!open) return null;

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setLocalMsg(`${label} copied.`);
    } catch {
      setLocalMsg(`Select and copy the ${label} manually.`);
    }
  };

  const handleHostWifi = async () => {
    setLocalMsg('');
    await multiplayerManager.hostLanRoom(hostColor);
  };

  const handleJoinWifi = async () => {
    setLocalMsg('');
    await multiplayerManager.joinLanRoom(roomInput);
  };

  const handleCreateOffer = async () => {
    setLocalMsg('');
    try {
      await multiplayerManager.createDirectOffer();
    } catch (e) {
      setLocalMsg(e instanceof Error ? e.message : 'Could not create hotspot offer.');
    }
  };

  const handleAcceptOffer = async () => {
    setLocalMsg('');
    if (!remoteOfferInput.trim()) {
      setLocalMsg('Paste the host Offer Code first.');
      return;
    }
    try {
      await multiplayerManager.acceptDirectOffer(remoteOfferInput);
    } catch {
      setLocalMsg('Invalid Offer Code. Copy the full text from the host.');
    }
  };

  const handleFinishAnswer = async () => {
    setLocalMsg('');
    if (!remoteAnswerInput.trim()) {
      setLocalMsg('Paste the guest Answer Code first.');
      return;
    }
    try {
      await multiplayerManager.finishDirectAnswer(remoteAnswerInput);
    } catch {
      setLocalMsg('Invalid Answer Code.');
    }
  };

  const handleScanBt = async () => {
    setLocalMsg('');
    try {
      const list = await multiplayerManager.listBluetoothDevices();
      setBtDevices(list);
      if (list.length === 0) {
        setLocalMsg(
          status.nativeBluetoothAvailable
            ? 'No paired Bluetooth devices found. Pair both phones in Android Settings first.'
            : 'Classic Bluetooth RFCOMM runs in the installed Android APK. On web, use Local Wi-Fi or Hotspot P2P.'
        );
      }
    } catch (e) {
      setLocalMsg(e instanceof Error ? e.message : 'Bluetooth scan failed.');
    }
  };

  const handleHostBt = async () => {
    setLocalMsg('');
    try {
      await multiplayerManager.hostBluetoothGame();
    } catch (e) {
      setLocalMsg(e instanceof Error ? e.message : 'Could not start Bluetooth host.');
    }
  };

  const handleConnectBt = async (address: string) => {
    setLocalMsg('');
    try {
      await multiplayerManager.connectBluetoothDevice(address);
    } catch (e) {
      setLocalMsg(e instanceof Error ? e.message : 'Bluetooth connection failed.');
    }
  };

  return (
    <div
      className="settings-backdrop"
      id="multiplayer-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mp-modal-title"
      onClick={onClose}
    >
      <div className="settings-panel mp-panel" onClick={(e) => e.stopPropagation()}>
        <div className="settings-header">
          <div>
            <h2 id="mp-modal-title" className="settings-title">
              Multiplayer Match
            </h2>
            <p className="settings-subtitle">
              Local Wi-Fi · Serverless Hotspot P2P · Bluetooth RFCOMM
            </p>
          </div>
          <button
            type="button"
            className="settings-close-btn"
            onClick={onClose}
            aria-label="Close Multiplayer"
          >
            Close
          </button>
        </div>

        <div className="mp-status-bar">
          <div className="mp-status-main">
            <strong className={status.connected ? 'mp-online' : ''}>
              {status.connected
                ? `Connected · ${status.localColor === 'b' ? 'Black' : 'White'}`
                : status.waitingForPeer
                  ? 'Waiting for opponent...'
                  : 'Offline'}
            </strong>
            <span className="mp-status-sub">{localMsg || status.statusText}</span>
          </div>
          {status.roomCode && (
            <span id="mp-room-code-display" className="mp-code-box">
              {status.roomCode}
            </span>
          )}
        </div>

        <div className="settings-tabs" role="tablist" aria-label="Multiplayer Transports">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'wifi'}
            className={`settings-tab ${tab === 'wifi' ? 'active' : ''}`}
            onClick={() => setTab('wifi')}
          >
            Local Wi-Fi
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'p2p'}
            className={`settings-tab ${tab === 'p2p' ? 'active' : ''}`}
            onClick={() => setTab('p2p')}
          >
            Hotspot P2P
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'bluetooth'}
            className={`settings-tab ${tab === 'bluetooth' ? 'active' : ''}`}
            onClick={() => setTab('bluetooth')}
          >
            Bluetooth
          </button>
        </div>

        <div className="settings-body mp-body">
          {tab === 'wifi' && (
            <div className="mp-section">
              <div className="mp-card">
                <h3>Host a Local Wi-Fi Room</h3>
                <p>Both players connect to the same Wi-Fi router and open the address below.</p>
                <div className="mp-row">
                  <div className="segmented-control">
                    <button
                      type="button"
                      className={hostColor === 'w' ? 'active' : ''}
                      onClick={() => setHostColor('w')}
                    >
                      Play White
                    </button>
                    <button
                      type="button"
                      className={hostColor === 'b' ? 'active' : ''}
                      onClick={() => setHostColor('b')}
                    >
                      Play Black
                    </button>
                  </div>
                  <button type="button" className="stage-btn primary mp-inline-btn" onClick={handleHostWifi}>
                    Host Room
                  </button>
                </div>
                {status.lanUrls.length > 0 && (
                  <div className="mp-url-list">
                    <span className="mp-mini-label">Same Wi-Fi Join URL:</span>
                    {status.lanUrls.map((url) => (
                      <div key={url} className="mp-url-row">
                        <code>{url}</code>
                        <button
                          type="button"
                          className="settings-text-btn"
                          onClick={() => handleCopy(url, 'Wi-Fi URL')}
                        >
                          Copy
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mp-card">
                <h3>Join by Room Code</h3>
                <div className="mp-row">
                  <input
                    type="text"
                    className="mp-input"
                    maxLength={6}
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                    placeholder="e.g. A7K2"
                    aria-label="Room Code"
                  />
                  <button type="button" className="stage-btn mp-inline-btn" onClick={handleJoinWifi}>
                    Join Room
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'p2p' && (
            <div className="mp-section">
              <div className="mp-card">
                <h3>Direct Hotspot Play (No Server Needed)</h3>
                <p>Exchange a one-time Offer &amp; Answer code over chat/QR to connect two phones directly on a hotspot.</p>
                <div className="mp-row">
                  <button type="button" className="stage-btn primary mp-inline-btn" onClick={handleCreateOffer}>
                    1. Host: Create Offer
                  </button>
                  {status.p2pOfferCode && (
                    <button
                      type="button"
                      className="stage-btn mp-inline-btn"
                      onClick={() => handleCopy(status.p2pOfferCode, 'Offer Code')}
                    >
                      Copy Offer Code
                    </button>
                  )}
                </div>
                {status.p2pOfferCode && (
                  <textarea
                    className="mp-textarea"
                    readOnly
                    value={status.p2pOfferCode}
                    rows={2}
                    aria-label="Generated Offer Code"
                  />
                )}
                <div className="mp-row">
                  <input
                    type="text"
                    className="mp-input"
                    value={remoteAnswerInput}
                    onChange={(e) => setRemoteAnswerInput(e.target.value)}
                    placeholder="Host: paste Guest Answer Code"
                    aria-label="Guest Answer Code"
                  />
                  <button type="button" className="stage-btn mp-inline-btn" onClick={handleFinishAnswer}>
                    Complete Link
                  </button>
                </div>
              </div>

              <div className="mp-card">
                <h3>Guest: Paste Host Offer</h3>
                <div className="mp-row">
                  <input
                    type="text"
                    className="mp-input"
                    value={remoteOfferInput}
                    onChange={(e) => setRemoteOfferInput(e.target.value)}
                    placeholder="Paste Host Offer Code"
                    aria-label="Host Offer Code"
                  />
                  <button type="button" className="stage-btn mp-inline-btn" onClick={handleAcceptOffer}>
                    2. Create Answer
                  </button>
                </div>
                {status.p2pAnswerCode && (
                  <div className="mp-row">
                    <textarea
                      className="mp-textarea"
                      readOnly
                      value={status.p2pAnswerCode}
                      rows={2}
                      aria-label="Generated Answer Code"
                    />
                    <button
                      type="button"
                      className="stage-btn mp-inline-btn"
                      onClick={() => handleCopy(status.p2pAnswerCode, 'Answer Code')}
                    >
                      Copy Answer
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'bluetooth' && (
            <div className="mp-section">
              <div className="mp-card">
                <h3>Classic Bluetooth Direct (Android APK)</h3>
                <p>
                  {status.nativeBluetoothAvailable
                    ? 'Pair both Android phones in Bluetooth settings, then host or tap your opponent below.'
                    : 'Bluetooth RFCOMM sockets activate automatically inside the Android APK. In a web browser, switch to Local Wi-Fi or Hotspot P2P.'}
                </p>
                <div className="mp-row">
                  <button type="button" className="stage-btn primary mp-inline-btn" onClick={handleHostBt}>
                    Host via Bluetooth
                  </button>
                  <button type="button" className="stage-btn mp-inline-btn" onClick={handleScanBt}>
                    List Paired Phones
                  </button>
                </div>
                {btDevices.length > 0 && (
                  <div className="mp-bt-list">
                    {btDevices.map((d) => (
                      <button
                        key={d.address}
                        type="button"
                        className="mp-bt-item"
                        onClick={() => handleConnectBt(d.address)}
                      >
                        <strong>{d.name}</strong>
                        <span>{d.address}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {(status.connected || status.waitingForPeer || status.roomCode) && (
            <div className="mp-footer-actions">
              {status.connected && status.localColor && (
                <button
                  type="button"
                  className="stage-btn primary mp-inline-btn"
                  onClick={() => {
                    onMatchReady(status.localColor || 'w');
                    onClose();
                  }}
                >
                  Enter Match
                </button>
              )}
              <button
                type="button"
                className="stage-btn mp-inline-btn"
                onClick={() => multiplayerManager.disconnect()}
              >
                Disconnect
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
