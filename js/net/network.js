// ============================================================================
// ROOM CODES & NETWORK ADAPTER
// ============================================================================
const NetworkAdapter = {
    mode: 'LOCAL_SIMULATION',
    roomCode: '',
    localSlotIndex: 0,
    socket: null,
    eventListeners: {},

    generateRoomCode() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let suffix = '';
        for (let i = 0; i < 4; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
        this.roomCode = `00-${suffix}`;
        return this.roomCode;
    },

    joinRoom(code) {
        const clean = code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
        if (clean.length < 3) return false;
        this.roomCode = clean.includes('-') ? clean : `00-${clean.slice(0, 4)}`;
        this.emit('room_joined', { roomCode: this.roomCode });
        return true;
    },

    sendPacket(type, payload) {
        if (this.mode === 'WEBSOCKET' && this.socket && this.socket.readyState === 1) {
            this.socket.send(JSON.stringify({ room: this.roomCode, type, payload }));
        }
    },

    on(event, cb) {
        if (!this.eventListeners[event]) this.eventListeners[event] = [];
        this.eventListeners[event].push(cb);
    },

    emit(event, data) {
        (this.eventListeners[event] || []).forEach(cb => cb(data));
    }
};
