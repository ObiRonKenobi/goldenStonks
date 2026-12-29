// ============================================================================
// ROOM CODES, SIGNALING & HOST-STAR WEBRTC
// ============================================================================
const STUN_SERVERS = [
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' }
];
const PEER_DISCONNECT_GRACE_MS = 2500;
const SIGNAL_PING_MS = 25000;
const PEER_CLOSE_FLUSH_MS = 80;

const NetworkAdapter = {
    mode: 'LOCAL_SIMULATION',
    role: null,
    roomCode: '',
    localSlotIndex: 0,
    peerId: null,
    hostPeerId: null,
    socket: null,
    peers: {},
    eventListeners: {},
    connecting: null,
    hostLeftHandled: false,
    signalingLost: false,
    pingTimer: null,

    generateRoomCode() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let suffix = '';
        for (let i = 0; i < 4; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
        this.roomCode = `00-${suffix}`;
        return this.roomCode;
    },

    getSignalUrl() {
        const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        const signalUrl = proto + '//' + location.host + '/signal';
        const host = location.hostname;
        if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
            const override = new URLSearchParams(location.search).get('signal');
            return override || 'ws://127.0.0.1:8787';
        }
        return signalUrl;
    },

    startSignalPing() {
        this.stopSignalPing();
        this.pingTimer = setInterval(() => {
            this.sendSignal({ type: 'ping' });
        }, SIGNAL_PING_MS);
    },

    stopSignalPing() {
        if (this.pingTimer) {
            clearInterval(this.pingTimer);
            this.pingTimer = null;
        }
    },

    connect() {
        if (this.socket && this.socket.readyState === 1) return Promise.resolve();
        if (this.connecting) return this.connecting;
        this.connecting = new Promise((resolve, reject) => {
            let settled = false;
            const url = this.getSignalUrl();
            let ws;
            try {
                ws = new WebSocket(url);
            } catch (err) {
                this.connecting = null;
                reject(err);
                return;
            }
            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    this.connecting = null;
                    try { ws.close(); } catch (e) {}
                    reject(new Error('SIGNALING TIMEOUT'));
                }
            }, 4000);
            ws.onopen = () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                this.socket = ws;
                this.connecting = null;
                this.signalingLost = false;
                this.startSignalPing();
                resolve();
            };
            ws.onerror = () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                this.connecting = null;
                reject(new Error('SIGNALING UNREACHABLE'));
            };
            ws.onmessage = (ev) => {
                try { this.onSignalMessage(JSON.parse(ev.data)); } catch (e) {}
            };
            ws.onclose = () => {
                this.socket = null;
                this.stopSignalPing();
                if (this.mode === 'SIGNALING') this.onSignalClosed();
            };
        });
        return this.connecting;
    },

    sendSignal(msg) {
        if (this.socket && this.socket.readyState === 1) {
            this.socket.send(JSON.stringify(msg));
        }
    },

    setRoomMatchState(matchInProgress) {
        if (this.role !== 'host') return;
        this.sendSignal({ type: 'room_state', matchInProgress: !!matchInProgress });
    },

    async hostRoom() {
        this.hostLeftHandled = false;
        this.signalingLost = false;
        await this.connect();
        this.generateRoomCode();
        this.sendSignal({ type: 'host', code: this.roomCode });
    },

    async joinRoom(code) {
        const clean = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
        if (clean.length < 3) {
            this.emit('error', { reason: 'unknown_code' });
            return false;
        }
        const roomCode = clean.includes('-') ? clean : `00-${clean.slice(0, 4)}`;
        this.hostLeftHandled = false;
        this.signalingLost = false;
        await this.connect();
        this.sendSignal({ type: 'join', code: roomCode });
        return true;
    },

    sendLeaveNotices() {
        if (this.role === 'host') {
            this.broadcastReliable({ t: NetMsg.HOST_LEFT });
        } else if (this.role === 'guest' && this.hostPeerId) {
            this.sendToHostReliable({ t: NetMsg.LEAVE });
        }
    },

    leaveRoom() {
        this.sendLeaveNotices();
        this.sendSignal({ type: 'leave' });
        const closing = Object.keys(this.peers).map(id => this.peers[id]);
        this.peers = {};
        setTimeout(() => {
            closing.forEach(entry => {
                if (entry.disconnectTimer) clearTimeout(entry.disconnectTimer);
                if (entry.connectTimer) clearTimeout(entry.connectTimer);
                try { entry.pc.close(); } catch (e) {}
            });
        }, PEER_CLOSE_FLUSH_MS);
        this.mode = 'LOCAL_SIMULATION';
        this.role = null;
        this.peerId = null;
        this.hostPeerId = null;
        this.localSlotIndex = 0;
        this.hostLeftHandled = false;
        this.signalingLost = false;
        this.roomCode = '';
        this.resetSoloSlots();
        this.emit('left_room', {});
    },

    resetSoloSlots() {
        LobbyConfig.slots.forEach((slot, idx) => {
            slot.idx = idx;
            slot.peerId = null;
            slot.type = idx === 0 ? 'LOCAL' : 'BOT';
            slot.tag = idx === 0 ? (LobbyConfig.localTag || '') : '';
            slot.active = true;
        });
        applySessionTagToSlots();
    },

    hasLivePeerChannels() {
        return Object.keys(this.peers).some(id => this.peerChannelsReady(id));
    },

    onSignalMessage(msg) {
        if (!msg || !msg.type) return;
        if (msg.type === 'pong') return;
        if (msg.type === 'hosted') {
            this.mode = 'SIGNALING';
            this.role = 'host';
            this.peerId = msg.peerId;
            this.hostPeerId = msg.peerId;
            this.localSlotIndex = 0;
            this.roomCode = msg.code;
            this.hostLeftHandled = false;
            this.signalingLost = false;
            LobbyConfig.slots.forEach((slot, idx) => {
                slot.idx = idx;
                slot.peerId = idx === 0 ? this.peerId : null;
                slot.type = idx === 0 ? 'LOCAL' : 'BOT';
                slot.tag = idx === 0 ? (LobbyConfig.localTag || '') : '';
                slot.active = true;
            });
            applySessionTagToSlots();
            if (typeof refreshEmptySlotTypes === 'function') refreshEmptySlotTypes();
            this.emit('hosted', msg);
            this.broadcastLobby();
            return;
        }
        if (msg.type === 'joined') {
            this.mode = 'SIGNALING';
            this.role = 'guest';
            this.peerId = msg.peerId;
            this.hostPeerId = msg.hostId;
            this.localSlotIndex = msg.slot;
            this.roomCode = msg.code;
            this.hostLeftHandled = false;
            this.signalingLost = false;
            this.emit('joined', msg);
            this.ensurePeer(msg.hostId, false);
            return;
        }
        if (msg.type === 'peer_joined') {
            if (this.role === 'host') {
                const live = typeof Match !== 'undefined' && (Match.state === 'PLAYING' || Match.state === 'DEBRIEF' || Match.state === 'PAUSED');
                if (live) {
                    this.ensurePeer(msg.peerId, true);
                    this.emit('late_join', msg);
                    return;
                }
                const slot = LobbyConfig.slots[msg.slot];
                if (slot) {
                    slot.type = 'REMOTE';
                    slot.peerId = msg.peerId;
                    slot.active = true;
                }
                if (typeof refreshEmptySlotTypes === 'function') refreshEmptySlotTypes();
                this.ensurePeer(msg.peerId, true);
                this.broadcastLobby();
            }
            this.emit('peer_joined', msg);
            return;
        }
        if (msg.type === 'peer_left') {
            if (this.peerChannelsReady(msg.peerId)) return;
            this.closePeer(msg.peerId);
            if (this.role === 'guest' && msg.peerId === this.hostPeerId) {
                this.handleHostLeft();
                return;
            }
            if (this.role === 'host') {
                LobbyConfig.slots.forEach(slot => {
                    if (slot.peerId === msg.peerId) {
                        slot.peerId = null;
                        slot.type = 'BOT';
                    }
                });
                if (typeof refreshEmptySlotTypes === 'function') refreshEmptySlotTypes();
                this.broadcastLobby();
            }
            this.emit('peer_left', msg);
            return;
        }
        if (msg.type === 'signal') {
            this.handleRtcSignal(msg.from, msg.data);
            return;
        }
        if (msg.type === 'error') {
            this.emit('error', msg);
        }
    },

    onSignalClosed() {
        if (this.hasLivePeerChannels()) {
            this.signalingLost = true;
            this.emit('signaling_lost', {});
            return;
        }
        if (this.role === 'guest') this.handleHostLeft();
        else if (this.role === 'host') {
            this.teardownPeers();
            this.mode = 'LOCAL_SIMULATION';
            this.role = null;
            this.peerId = null;
            this.hostPeerId = null;
            this.localSlotIndex = 0;
            this.signalingLost = false;
            this.roomCode = '';
            this.resetSoloSlots();
            this.emit('error', { reason: 'signaling_closed' });
            this.emit('host_signaling_lost', {});
        }
    },

    handleHostLeft() {
        if (this.hostLeftHandled) return;
        this.hostLeftHandled = true;
        this.sendSignal({ type: 'leave' });
        this.teardownPeers();
        this.mode = 'LOCAL_SIMULATION';
        this.role = null;
        this.peerId = null;
        this.hostPeerId = null;
        this.localSlotIndex = 0;
        this.signalingLost = false;
        this.roomCode = '';
        this.resetSoloSlots();
        this.emit('host_left', {});
    },

    handleConnectFailed() {
        if (this.hostLeftHandled) return;
        this.hostLeftHandled = true;
        this.sendSignal({ type: 'leave' });
        this.teardownPeers();
        this.mode = 'LOCAL_SIMULATION';
        this.role = null;
        this.peerId = null;
        this.hostPeerId = null;
        this.localSlotIndex = 0;
        this.signalingLost = false;
        this.roomCode = '';
        this.resetSoloSlots();
        this.emit('connect_failed', {});
    },

    peerChannelsReady(peerId) {
        const entry = this.peers[peerId];
        return !!(entry
            && entry.reliable && entry.reliable.readyState === 'open'
            && entry.unreliable && entry.unreliable.readyState === 'open');
    },

    hostedHumansReady() {
        return LobbyConfig.slots
            .filter(s => s.type === 'REMOTE' && s.peerId)
            .every(s => this.peerChannelsReady(s.peerId));
    },

    ensurePeer(peerId, isOfferer) {
        if (this.peers[peerId]) return this.peers[peerId];
        const pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });
        const entry = {
            pc,
            reliable: null,
            unreliable: null,
            peerId,
            pendingIce: [],
            remoteDescReady: false,
            disconnectTimer: null,
            connectTimer: null,
            wasReady: false
        };
        this.peers[peerId] = entry;
        entry.connectTimer = setTimeout(() => {
            if (!this.peers[peerId]) return;
            if (this.peerChannelsReady(peerId)) return;
            this.emit('peer_failed', { peerId });
            this.handlePeerGone(peerId);
        }, 12000);

        pc.onicecandidate = (ev) => {
            if (ev.candidate) {
                this.sendSignal({ type: 'signal', to: peerId, data: { kind: 'ice', candidate: ev.candidate } });
            }
        };
        pc.onconnectionstatechange = () => {
            const state = pc.connectionState;
            if (state === 'connected' || state === 'connecting') {
                if (entry.disconnectTimer) {
                    clearTimeout(entry.disconnectTimer);
                    entry.disconnectTimer = null;
                }
                return;
            }
            if (state === 'disconnected') {
                if (entry.disconnectTimer) return;
                entry.disconnectTimer = setTimeout(() => {
                    entry.disconnectTimer = null;
                    if (!this.peers[peerId]) return;
                    if (pc.connectionState === 'connected' || pc.connectionState === 'connecting') return;
                    this.handlePeerGone(peerId);
                }, PEER_DISCONNECT_GRACE_MS);
                return;
            }
            if (state === 'failed' || state === 'closed') {
                this.handlePeerGone(peerId);
            }
        };
        pc.ondatachannel = (ev) => this.attachChannel(entry, ev.channel);

        if (isOfferer) {
            entry.reliable = pc.createDataChannel('reliable', { ordered: true });
            entry.unreliable = pc.createDataChannel('state', { ordered: false, maxRetransmits: 0 });
            this.attachChannel(entry, entry.reliable);
            this.attachChannel(entry, entry.unreliable);
            pc.createOffer().then(offer => pc.setLocalDescription(offer)).then(() => {
                this.sendSignal({ type: 'signal', to: peerId, data: { kind: 'offer', sdp: pc.localDescription } });
            }).catch(() => {
                this.emit('peer_failed', { peerId });
            });
        }
        return entry;
    },

    handlePeerGone(peerId) {
        const entry = this.peers[peerId];
        if (!entry) return;
        const wasReady = !!entry.wasReady;
        if (this.role === 'guest' && peerId === this.hostPeerId) {
            if (!wasReady) this.handleConnectFailed();
            else this.handleHostLeft();
            return;
        }
        if (this.role === 'host') {
            this.closePeer(peerId);
            this.emit('peer_gone', { peerId });
        }
    },

    attachChannel(entry, channel) {
        if (channel.label === 'reliable') entry.reliable = channel;
        if (channel.label === 'state') entry.unreliable = channel;
        channel.onopen = () => {
            if (this.peerChannelsReady(entry.peerId)) entry.wasReady = true;
            if (this.role === 'host' && entry.reliable && entry.reliable.readyState === 'open') {
                const live = typeof Match !== 'undefined' && (Match.state === 'PLAYING' || Match.state === 'DEBRIEF' || Match.state === 'PAUSED');
                if (live) {
                    this.sendReliableTo(entry.peerId, { t: NetMsg.MATCH_BUSY, reason: 'match_in_progress' });
                } else {
                    this.sendReliableTo(entry.peerId, {
                        t: NetMsg.LOBBY,
                        slots: serializeSlots(),
                        config: lobbyConfigPayload(),
                        roomCode: this.roomCode
                    });
                }
            }
            if (this.peerChannelsReady(entry.peerId) && entry.connectTimer) {
                clearTimeout(entry.connectTimer);
                entry.connectTimer = null;
            }
            const live = typeof Match !== 'undefined' && (Match.state === 'PLAYING' || Match.state === 'DEBRIEF' || Match.state === 'PAUSED');
            if (this.role === 'host' && live && channel.label === 'reliable') {
                setTimeout(() => this.closePeer(entry.peerId), 350);
            }
            this.emit('channel_open', { peerId: entry.peerId, label: channel.label });
        };
        channel.onmessage = (ev) => {
            try {
                const msg = JSON.parse(ev.data);
                this.emit('game_message', { from: entry.peerId, msg, channel: channel.label });
            } catch (e) {}
        };
        channel.onclose = () => {
            if (!this.peers[entry.peerId]) return;
            this.handlePeerGone(entry.peerId);
        };
    },

    async flushPendingIce(entry) {
        const queued = entry.pendingIce.splice(0, entry.pendingIce.length);
        for (let i = 0; i < queued.length; i++) {
            try { await entry.pc.addIceCandidate(queued[i]); } catch (e) {}
        }
    },

    async handleRtcSignal(from, data) {
        if (!data) return;
        const entry = this.ensurePeer(from, false);
        const pc = entry.pc;
        try {
            if (data.kind === 'offer') {
                await pc.setRemoteDescription(data.sdp);
                entry.remoteDescReady = true;
                await this.flushPendingIce(entry);
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                this.sendSignal({ type: 'signal', to: from, data: { kind: 'answer', sdp: pc.localDescription } });
            } else if (data.kind === 'answer') {
                await pc.setRemoteDescription(data.sdp);
                entry.remoteDescReady = true;
                await this.flushPendingIce(entry);
            } else if (data.kind === 'ice' && data.candidate) {
                if (!entry.remoteDescReady) entry.pendingIce.push(data.candidate);
                else await pc.addIceCandidate(data.candidate);
            }
        } catch (e) {
            this.emit('peer_failed', { peerId: from });
        }
    },

    sendReliableTo(peerId, msg) {
        const entry = this.peers[peerId];
        if (entry && entry.reliable && entry.reliable.readyState === 'open') {
            entry.reliable.send(JSON.stringify(msg));
        }
    },

    sendUnreliableTo(peerId, msg) {
        const entry = this.peers[peerId];
        const ch = entry && entry.unreliable && entry.unreliable.readyState === 'open'
            ? entry.unreliable
            : (entry && entry.reliable);
        if (ch && ch.readyState === 'open') ch.send(JSON.stringify(msg));
    },

    broadcastReliable(msg) {
        Object.keys(this.peers).forEach(id => this.sendReliableTo(id, msg));
    },

    broadcastUnreliable(msg) {
        Object.keys(this.peers).forEach(id => this.sendUnreliableTo(id, msg));
    },

    sendToHostReliable(msg) {
        if (this.hostPeerId) this.sendReliableTo(this.hostPeerId, msg);
    },

    sendToHostUnreliable(msg) {
        if (this.hostPeerId) this.sendUnreliableTo(this.hostPeerId, msg);
    },

    broadcastLobby() {
        if (this.role !== 'host') return;
        this.broadcastReliable({
            t: NetMsg.LOBBY,
            slots: serializeSlots(),
            config: lobbyConfigPayload(),
            roomCode: this.roomCode
        });
    },

    closePeer(peerId) {
        const entry = this.peers[peerId];
        if (!entry) return;
        if (entry.disconnectTimer) clearTimeout(entry.disconnectTimer);
        if (entry.connectTimer) clearTimeout(entry.connectTimer);
        delete this.peers[peerId];
        try { entry.pc.close(); } catch (e) {}
    },

    teardownPeers() {
        Object.keys(this.peers).forEach(id => this.closePeer(id));
    },

    sendPacket(type, payload) {
        this.broadcastReliable({ t: type, payload });
    },

    on(event, cb) {
        if (!this.eventListeners[event]) this.eventListeners[event] = [];
        this.eventListeners[event].push(cb);
    },

    emit(event, data) {
        (this.eventListeners[event] || []).forEach(cb => cb(data));
    }
};
