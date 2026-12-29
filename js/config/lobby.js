// ============================================================================
// MATCH SETTINGS & ROOM SLOTS
// ============================================================================
const MATCH_MODES = ['squad_versus', 'coop_survival', 'ffa', 'aureate_gun', 'live_twice'];
const LOADOUT_SETS = ['standard', 'automatics', 'heavy'];

const LobbyConfig = {
    mode: 'squad_versus',   // lobby choice, including 'surprise'
    loadout: 'standard',    // lobby choice, including 'surprise'
    modeChoice: 'squad_versus',
    loadoutChoice: 'standard',
    scoreLimit: 10,
    licenseToKill: false,
    radarEnabled: true,
    autoAimEnabled: true,
    lookSens: 1,
    bigHeadMode: false,
    paintballMode: false,
    botSkill: 1,            // 0: Operative, 1: 00-Agent, 2: 00-Stonks
    localTag: '',
    slots: [
        { idx: 0, type: 'LOCAL', peerId: null, charIdx: 0, team: 'GOLD', tag: '', ready: true },
        { idx: 1, type: 'BOT',   peerId: null, charIdx: 1, team: 'GOLD', tag: '', ready: true },
        { idx: 2, type: 'BOT',   peerId: null, charIdx: 2, team: 'RED',  tag: '', ready: true },
        { idx: 3, type: 'BOT',   peerId: null, charIdx: 3, team: 'RED',  tag: '', ready: true }
    ]
};

const PLAYER_TAG_MAX = 16;

function sanitizePlayerTag(raw) {
    return String(raw || '')
        .toUpperCase()
        .replace(/[^A-Z0-9 _-]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, PLAYER_TAG_MAX);
}

function escapeHtml(text) {
    return String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function slotDisplayName(slot) {
    const ch = CHARACTERS[slot && slot.charIdx] || CHARACTERS[0];
    if (!slot || slot.type === 'BOT') return ch.name;
    return sanitizePlayerTag(slot.tag) || ch.name;
}

function applySessionTagToSlots() {
    const localIdx = (typeof NetworkAdapter !== 'undefined' && NetworkAdapter.localSlotIndex) || 0;
    LobbyConfig.slots.forEach((slot, idx) => {
        slot.tag = slot.tag || '';
        if (idx === localIdx && slot.type === 'LOCAL') slot.tag = LobbyConfig.localTag || '';
        if (slot.type === 'BOT') slot.tag = '';
    });
}

function getLocalSlot() {
    return LobbyConfig.slots[NetworkAdapter.localSlotIndex] || LobbyConfig.slots[0];
}

function isHost() {
    return NetworkAdapter.mode === 'LOCAL_SIMULATION' || NetworkAdapter.role === 'host';
}

function isHostedMatch() {
    return NetworkAdapter.mode === 'SIGNALING' && NetworkAdapter.role !== null;
}

function isAuthoritativeSim() {
    return !isHostedMatch() || isHost();
}

function isRemoteHuman(ent) {
    return !!(ent && ent.isRemote);
}

function isSoloDeathmatch() {
    return LobbyConfig.mode === 'ffa' || LobbyConfig.mode === 'aureate_gun' || LobbyConfig.mode === 'live_twice';
}

function humanSlotCount() {
    return LobbyConfig.slots.filter(s => s.type === 'LOCAL' || s.type === 'REMOTE').length;
}

function fillEmptySlotsAsBots() {
    LobbyConfig.slots.forEach(slot => {
        if (slot.type !== 'LOCAL' && slot.type !== 'REMOTE') {
            slot.type = 'BOT';
            slot.peerId = null;
            slot.tag = '';
        }
    });
}

let lastSurpriseMode = null;
let lastSurpriseLoadout = null;

function pickRandomEntry(list, avoid) {
    const pool = (avoid && list.length > 1) ? list.filter(item => item !== avoid) : list;
    return pool[Math.floor(Math.random() * pool.length)];
}

function resolveMatchSetup() {
    // Surprise stays a lobby choice. Each launch or rematch rolls a fresh mode/loadout.
    LobbyConfig.modeChoice = LobbyConfig.modeChoice || LobbyConfig.mode;
    LobbyConfig.loadoutChoice = LobbyConfig.loadoutChoice || LobbyConfig.loadout;
    if (LobbyConfig.modeChoice === 'surprise') {
        LobbyConfig.mode = pickRandomEntry(MATCH_MODES, lastSurpriseMode);
        lastSurpriseMode = LobbyConfig.mode;
    } else {
        LobbyConfig.mode = LobbyConfig.modeChoice;
    }
    if (LobbyConfig.loadoutChoice === 'surprise') {
        LobbyConfig.loadout = pickRandomEntry(LOADOUT_SETS, lastSurpriseLoadout);
        lastSurpriseLoadout = LobbyConfig.loadout;
    } else {
        LobbyConfig.loadout = LobbyConfig.loadoutChoice;
    }
}

function restoreLobbyChoices() {
    LobbyConfig.mode = LobbyConfig.modeChoice || LobbyConfig.mode;
    LobbyConfig.loadout = LobbyConfig.loadoutChoice || LobbyConfig.loadout;
}

function applyLocalSlotPerspective() {
    const localIdx = NetworkAdapter.localSlotIndex;
    LobbyConfig.slots.forEach((slot, idx) => {
        slot.idx = idx;
        if (idx === localIdx && (slot.type === 'LOCAL' || slot.type === 'REMOTE' || slot.peerId)) {
            slot.type = 'LOCAL';
        } else if (slot.peerId && idx !== localIdx) {
            slot.type = 'REMOTE';
        } else if (slot.type !== 'LOCAL' && slot.type !== 'REMOTE') {
            slot.type = 'BOT';
        }
    });
}
