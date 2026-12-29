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
    botSkill: 0,            // 0: Operative, 1: 00-Agent, 2: 00-Stonks
    botFill: 'balance',     // 'balance' | 'fill'
    localTag: '',
    slots: [
        { idx: 0, type: 'LOCAL', peerId: null, charIdx: 0, team: 'GOLD', tag: '', ready: true, active: true },
        { idx: 1, type: 'BOT',   peerId: null, charIdx: 1, team: 'GOLD', tag: '', ready: true, active: true },
        { idx: 2, type: 'BOT',   peerId: null, charIdx: 2, team: 'RED',  tag: '', ready: true, active: true },
        { idx: 3, type: 'BOT',   peerId: null, charIdx: 3, team: 'RED',  tag: '', ready: true, active: true }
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

function isHumanSlot(slot) {
    return !!(slot && (slot.peerId || slot.type === 'LOCAL' || slot.type === 'REMOTE'));
}

function slotDisplayName(slot) {
    const ch = CHARACTERS[slot && slot.charIdx] || CHARACTERS[0];
    if (!slot || slot.type === 'OPEN') return 'OPEN SEAT';
    if (slot.type === 'BOT') return ch.name;
    return sanitizePlayerTag(slot.tag) || ch.name;
}

function applySessionTagToSlots() {
    const localIdx = (typeof NetworkAdapter !== 'undefined' && NetworkAdapter.localSlotIndex) || 0;
    LobbyConfig.slots.forEach((slot, idx) => {
        slot.tag = slot.tag || '';
        if (idx === localIdx && slot.type === 'LOCAL') slot.tag = LobbyConfig.localTag || '';
        if (slot.type === 'BOT' || slot.type === 'OPEN') slot.tag = '';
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
        if (!isHumanSlot(slot)) {
            slot.type = 'BOT';
            slot.peerId = null;
            slot.tag = '';
            slot.active = true;
        }
    });
}

function shouldFillAllBots() {
    return humanSlotCount() < 2 || LobbyConfig.botFill === 'fill';
}

function emptyLobbySlotType() {
    return shouldFillAllBots() ? 'BOT' : 'OPEN';
}

function refreshEmptySlotTypes() {
    const emptyType = emptyLobbySlotType();
    LobbyConfig.slots.forEach((slot, idx) => {
        slot.idx = idx;
        if (isHumanSlot(slot)) {
            slot.active = true;
            return;
        }
        slot.peerId = null;
        slot.tag = '';
        slot.type = emptyType;
        slot.active = emptyType === 'BOT';
    });
}

function smallerSquadTeam() {
    const active = LobbyConfig.slots.filter(s => s.active);
    const gold = active.filter(s => s.team === 'GOLD').length;
    const red = active.filter(s => s.team === 'RED').length;
    if (gold < red) return 'GOLD';
    return 'RED';
}

function addBotToTeam(team) {
    const slot = LobbyConfig.slots.find(s => !s.active && !isHumanSlot(s));
    if (!slot) return null;
    slot.type = 'BOT';
    slot.peerId = null;
    slot.tag = '';
    slot.active = true;
    slot.team = team === 'GOLD' ? 'GOLD' : 'RED';
    return slot;
}

function balanceHumanSquadTeams(humans) {
    humans.forEach(slot => {
        slot.team = slot.team === 'RED' ? 'RED' : 'GOLD';
    });
    if (humans.length < 2) return;

    const gold = humans.filter(s => s.team === 'GOLD');
    const red = humans.filter(s => s.team === 'RED');
    if (gold.length === 0 || red.length === 0) {
        humans.forEach((slot, i) => {
            slot.team = i % 2 === 0 ? 'GOLD' : 'RED';
        });
        return;
    }
    if (humans.length === 2 && (gold.length !== 1 || red.length !== 1)) {
        humans[0].team = 'GOLD';
        humans[1].team = 'RED';
    }
}

function buildRoundRoster() {
    const fillAll = shouldFillAllBots();
    const humans = [];

    LobbyConfig.slots.forEach((slot, idx) => {
        slot.idx = idx;
        if (isHumanSlot(slot)) {
            slot.active = true;
            humans.push(slot);
        } else {
            slot.peerId = null;
            slot.tag = '';
            slot.type = 'OPEN';
            slot.active = false;
        }
    });

    if (LobbyConfig.mode === 'squad_versus') {
        balanceHumanSquadTeams(humans);
        if (fillAll) {
            while (LobbyConfig.slots.some(s => !s.active)) addBotToTeam(smallerSquadTeam());
        } else if (humans.length === 3) {
            addBotToTeam(smallerSquadTeam());
        }
    } else if (LobbyConfig.mode === 'coop_survival') {
        humans.forEach(slot => { slot.team = 'GOLD'; });
        if (fillAll) {
            while (LobbyConfig.slots.some(s => !s.active)) addBotToTeam('GOLD');
        }
    } else if (fillAll) {
        while (LobbyConfig.slots.some(s => !s.active)) addBotToTeam('GOLD');
    }
}

function activeCombatSlots() {
    return LobbyConfig.slots
        .map((slot, idx) => ({ slot, idx }))
        .filter(({ slot }) => slot.active !== false && slot.type !== 'OPEN');
}

function matchupTitle() {
    const fighters = activeCombatSlots();
    if (LobbyConfig.mode === 'squad_versus') {
        const gold = fighters.filter(({ slot }) => slot.team === 'GOLD').length;
        const red = fighters.filter(({ slot }) => slot.team === 'RED').length;
        return `${gold}V${red} SQUAD VERSUS`;
    }
    if (LobbyConfig.mode === 'coop_survival') return 'CO-OP SYNDICATE WAVES';
    if (LobbyConfig.mode === 'ffa') return `${fighters.length}-WAY FREE-FOR-ALL`;
    if (LobbyConfig.mode === 'aureate_gun') return 'MAN WITH THE AUREATE GUN';
    if (LobbyConfig.mode === 'live_twice') return 'YOU ONLY LIVE TWICE';
    return 'ARENA MATCH';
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
            slot.active = true;
        } else if (slot.peerId && idx !== localIdx) {
            slot.type = 'REMOTE';
            slot.active = true;
        } else if (slot.type === 'OPEN' || slot.active === false) {
            slot.type = 'OPEN';
            slot.active = false;
        } else if (slot.type !== 'LOCAL' && slot.type !== 'REMOTE') {
            slot.type = 'BOT';
            slot.active = true;
        }
    });
}
