// Local signaling stub for smoke tests. Not a game server.
import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.SIGNAL_PORT || 8787);
const rooms = new Map();

function send(ws, msg) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function peerId() {
    return `p_${Math.random().toString(36).slice(2, 10)}`;
}

function nextSlot(room) {
    const used = new Set([...room.peers.values()].map(p => p.slot));
    for (let i = 0; i < 4; i++) {
        if (!used.has(i)) return i;
    }
    return -1;
}

function leaveRoom(ws) {
    const code = ws.roomCode;
    const id = ws.peerId;
    if (!code || !rooms.has(code)) return;
    const room = rooms.get(code);
    room.peers.delete(id);
    for (const peer of room.peers.values()) {
        send(peer.ws, { type: 'peer_left', peerId: id, slot: ws.slot });
    }
    if (room.peers.size === 0) rooms.delete(code);
    ws.roomCode = null;
    ws.slot = null;
}

const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('goldenStonks signaling stub\n');
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
    ws.peerId = peerId();
    ws.roomCode = null;
    ws.slot = null;

    ws.on('message', (raw) => {
        let msg;
        try { msg = JSON.parse(String(raw)); } catch (e) { return; }
        const type = msg && msg.type;

        if (type === 'host') {
            if (ws.roomCode) {
                send(ws, { type: 'error', reason: 'already_in_room' });
                return;
            }
            const code = String(msg.code || '').toUpperCase();
            if (!code) {
                send(ws, { type: 'error', reason: 'unknown_code' });
                return;
            }
            if (rooms.has(code)) {
                send(ws, { type: 'error', reason: 'already_in_room' });
                return;
            }
            const room = { hostId: ws.peerId, peers: new Map(), matchInProgress: false };
            ws.roomCode = code;
            ws.slot = 0;
            room.peers.set(ws.peerId, { ws, slot: 0 });
            rooms.set(code, room);
            send(ws, { type: 'hosted', code, peerId: ws.peerId, slot: 0 });
            return;
        }

        if (type === 'join') {
            if (ws.roomCode) {
                send(ws, { type: 'error', reason: 'already_in_room' });
                return;
            }
            const code = String(msg.code || '').toUpperCase();
            const room = rooms.get(code);
            if (!room) {
                send(ws, { type: 'error', reason: 'unknown_code' });
                return;
            }
            if (room.matchInProgress) {
                send(ws, { type: 'error', reason: 'match_in_progress' });
                return;
            }
            const slot = nextSlot(room);
            if (slot < 0) {
                send(ws, { type: 'error', reason: 'room_full' });
                return;
            }
            ws.roomCode = code;
            ws.slot = slot;
            const peers = [...room.peers.entries()].map(([id, p]) => ({ peerId: id, slot: p.slot }));
            room.peers.set(ws.peerId, { ws, slot });
            send(ws, { type: 'joined', code, peerId: ws.peerId, slot, hostId: room.hostId, peers });
            for (const peer of room.peers.values()) {
                if (peer.ws !== ws) send(peer.ws, { type: 'peer_joined', peerId: ws.peerId, slot });
            }
            return;
        }

        if (type === 'signal') {
            if (!ws.roomCode || !rooms.has(ws.roomCode)) {
                send(ws, { type: 'error', reason: 'unknown_code' });
                return;
            }
            const room = rooms.get(ws.roomCode);
            const target = room.peers.get(msg.to);
            if (target) send(target.ws, { type: 'signal', from: ws.peerId, data: msg.data });
            return;
        }

        if (type === 'room_state') {
            if (!ws.roomCode || !rooms.has(ws.roomCode)) return;
            const room = rooms.get(ws.roomCode);
            if (room.hostId !== ws.peerId) {
                send(ws, { type: 'error', reason: 'not_host' });
                return;
            }
            room.matchInProgress = !!msg.matchInProgress;
            return;
        }

        if (type === 'ping') {
            send(ws, { type: 'pong' });
            return;
        }

        if (type === 'leave') {
            leaveRoom(ws);
        }
    });

    ws.on('close', () => leaveRoom(ws));
});

server.listen(PORT, '127.0.0.1', () => {
    console.log(`goldenStonks signaling stub on ws://127.0.0.1:${PORT}`);
});
