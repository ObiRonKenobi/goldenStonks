// ============================================================================
// GAME CHANNEL MESSAGE TYPES
// ============================================================================
const NetMsg = {
    LOBBY: 'lobby',
    LAUNCH: 'launch',
    LOBBY_RETURN: 'lobby_return',
    INPUT: 'input',
    ACTION: 'action',
    SNAPSHOT: 'snap',
    MATCH_END: 'match_end',
    SLOT_UPDATE: 'slot_update',
    MATCH_BUSY: 'match_busy',
    EVENT: 'event',
    HOST_LEFT: 'host_left',
    LEAVE: 'leave'
};

const ALLOWED_MODES = ['squad_versus', 'coop_survival', 'ffa', 'aureate_gun', 'live_twice', 'surprise'];
const ALLOWED_LOADOUTS = ['standard', 'automatics', 'heavy', 'surprise'];
const ALLOWED_WEAPONS = ['s9', 'kf7', 'zmg', 'magnum', 'aureate'];
const ALLOWED_SCORE_LIMITS = [10, 15, 20];
const ALLOWED_SLOT_TYPES = ['LOCAL', 'REMOTE', 'BOT', 'OPEN'];
const ALLOWED_BOT_FILL = ['balance', 'fill'];

function finiteNum(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function clampCharIdx(value) {
    const max = (typeof CHARACTERS !== 'undefined' ? CHARACTERS.length : 4) - 1;
    return Math.max(0, Math.min(max, Math.floor(finiteNum(value, 0))));
}

function sanitizeTeam(value) {
    if (value === 'RED') return 'RED';
    if (typeof value === 'string' && /^SOLO_[0-3]$/.test(value)) return value;
    return 'GOLD';
}

function sanitizeWeaponId(value, fallback) {
    return ALLOWED_WEAPONS.indexOf(value) >= 0 ? value : (fallback || 's9');
}

function sanitizeMode(value, fallback) {
    return ALLOWED_MODES.indexOf(value) >= 0 ? value : (fallback || 'squad_versus');
}

function sanitizeLoadout(value, fallback) {
    return ALLOWED_LOADOUTS.indexOf(value) >= 0 ? value : (fallback || 'standard');
}

function sanitizeScoreLimit(value, fallback) {
    const n = Math.floor(finiteNum(value, fallback || 10));
    return ALLOWED_SCORE_LIMITS.indexOf(n) >= 0 ? n : (fallback || 10);
}

function sanitizeSlotType(value) {
    return ALLOWED_SLOT_TYPES.indexOf(value) >= 0 ? value : 'BOT';
}

function sanitizePeerId(value) {
    if (value == null || value === '') return null;
    return String(value).slice(0, 64);
}

function sanitizeWinnerText(value) {
    return String(value || 'MATCH OVER').replace(/[<>&]/g, '').slice(0, 80);
}

function lobbyConfigPayload() {
    return {
        mode: LobbyConfig.modeChoice || LobbyConfig.mode,
        loadout: LobbyConfig.loadoutChoice || LobbyConfig.loadout,
        resolvedMode: LobbyConfig.mode,
        resolvedLoadout: LobbyConfig.loadout,
        scoreLimit: LobbyConfig.scoreLimit,
        licenseToKill: LobbyConfig.licenseToKill,
        radarEnabled: LobbyConfig.radarEnabled,
        autoAimEnabled: LobbyConfig.autoAimEnabled,
        bigHeadMode: LobbyConfig.bigHeadMode,
        paintballMode: LobbyConfig.paintballMode,
        botSkill: LobbyConfig.botSkill,
        botFill: LobbyConfig.botFill === 'fill' ? 'fill' : 'balance'
    };
}

function applyLobbyConfigPayload(cfg) {
    if (!cfg || typeof cfg !== 'object') return;
    LobbyConfig.modeChoice = sanitizeMode(cfg.mode, LobbyConfig.modeChoice);
    LobbyConfig.loadoutChoice = sanitizeLoadout(cfg.loadout, LobbyConfig.loadoutChoice);
    LobbyConfig.mode = sanitizeMode(cfg.resolvedMode || cfg.mode, LobbyConfig.mode);
    if (LobbyConfig.mode === 'surprise') LobbyConfig.mode = LobbyConfig.modeChoice === 'surprise' ? 'squad_versus' : LobbyConfig.modeChoice;
    LobbyConfig.loadout = sanitizeLoadout(cfg.resolvedLoadout || cfg.loadout, LobbyConfig.loadout);
    if (LobbyConfig.loadout === 'surprise') LobbyConfig.loadout = LobbyConfig.loadoutChoice === 'surprise' ? 'standard' : LobbyConfig.loadoutChoice;
    LobbyConfig.scoreLimit = sanitizeScoreLimit(cfg.scoreLimit, LobbyConfig.scoreLimit);
    LobbyConfig.licenseToKill = !!cfg.licenseToKill;
    LobbyConfig.radarEnabled = cfg.radarEnabled !== false;
    LobbyConfig.autoAimEnabled = cfg.autoAimEnabled !== false;
    LobbyConfig.bigHeadMode = !!cfg.bigHeadMode;
    LobbyConfig.paintballMode = !!cfg.paintballMode;
    LobbyConfig.botSkill = Math.max(0, Math.min(2, Math.floor(finiteNum(cfg.botSkill, LobbyConfig.botSkill))));
    LobbyConfig.botFill = ALLOWED_BOT_FILL.indexOf(cfg.botFill) >= 0 ? cfg.botFill : (LobbyConfig.botFill || 'balance');
}

function sanitizeRemoteSlot(raw, idx) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const tagFn = typeof sanitizePlayerTag === 'function' ? sanitizePlayerTag : (v => String(v || '').slice(0, 16));
    return {
        idx,
        type: sanitizeSlotType(s.type),
        peerId: sanitizePeerId(s.peerId),
        charIdx: clampCharIdx(s.charIdx),
        team: sanitizeTeam(s.team) === 'RED' ? 'RED' : 'GOLD',
        tag: tagFn(s.tag),
        ready: true,
        active: sanitizeSlotType(s.type) !== 'OPEN' && s.active !== false
    };
}

function sanitizeAmmoMap(raw) {
    const ammo = {};
    ALLOWED_WEAPONS.forEach(id => {
        const src = raw && raw[id] ? raw[id] : {};
        ammo[id] = {
            mag: Math.max(0, finiteNum(src.mag, 0)),
            reserve: Math.max(0, finiteNum(src.reserve, 0))
        };
    });
    return ammo;
}

function sanitizeOwnedWeapons(raw) {
    if (!Array.isArray(raw)) return ['s9'];
    const owned = raw.filter(id => ALLOWED_WEAPONS.indexOf(id) >= 0);
    return owned.length ? owned : ['s9'];
}

function sanitizeSnapshotEntity(raw) {
    const se = raw && typeof raw === 'object' ? raw : {};
    return {
        id: String(se.id || '').slice(0, 32),
        x: finiteNum(se.x, 0),
        y: finiteNum(se.y, 0),
        z: finiteNum(se.z, 0),
        yaw: finiteNum(se.yaw, 0),
        pitch: finiteNum(se.pitch, 0),
        health: finiteNum(se.health, 0),
        armor: finiteNum(se.armor, 0),
        maxHealth: finiteNum(se.maxHealth, 120),
        dead: !!se.dead,
        crouch: !!se.crouch,
        respawnTimer: finiteNum(se.respawnTimer, 0),
        lives: finiteNum(se.lives, 0),
        weapon: sanitizeWeaponId(se.weapon, 's9'),
        ownedWeapons: sanitizeOwnedWeapons(se.ownedWeapons),
        ammo: sanitizeAmmoMap(se.ammo),
        reloadTimer: Math.max(0, finiteNum(se.reloadTimer, 0)),
        mines: Math.max(0, finiteNum(se.mines, 0)),
        kills: Math.max(0, finiteNum(se.kills, 0)),
        deaths: Math.max(0, finiteNum(se.deaths, 0)),
        headshots: Math.max(0, finiteNum(se.headshots, 0)),
        shotsFired: Math.max(0, finiteNum(se.shotsFired, 0)),
        shotsHit: Math.max(0, finiteNum(se.shotsHit, 0)),
        wave: !!se.wave,
        team: sanitizeTeam(se.team),
        slotIndex: Math.max(0, Math.min(3, Math.floor(finiteNum(se.slotIndex, 0)))),
        ackSeq: Math.max(0, Math.floor(finiteNum(se.ackSeq, 0)))
    };
}

function sanitizeSnapshot(msg) {
    const src = msg && typeof msg === 'object' ? msg : {};
    const scores = src.scores && typeof src.scores === 'object' ? src.scores : {};
    return {
        t: NetMsg.SNAPSHOT,
        roundId: Math.max(0, Math.floor(finiteNum(src.roundId, 0))),
        tick: Math.max(0, Math.floor(finiteNum(src.tick, 0))),
        elapsed: Math.max(0, finiteNum(src.elapsed, 0)),
        wave: Math.max(1, Math.floor(finiteNum(src.wave, 1))),
        scores: {
            GOLD: Math.max(0, finiteNum(scores.GOLD, 0)),
            RED: Math.max(0, finiteNum(scores.RED, 0))
        },
        aureateCarrierId: src.aureateCarrierId == null ? null : String(src.aureateCarrierId).slice(0, 32),
        state: src.state === 'PLAYING' ? 'PLAYING' : 'PLAYING',
        entities: Array.isArray(src.entities) ? src.entities.map(sanitizeSnapshotEntity).filter(e => e.id) : [],
        pickups: Array.isArray(src.pickups) ? src.pickups.map(sp => ({
            id: String((sp && sp.id) || '').slice(0, 24),
            active: !!(sp && sp.active)
        })) : [],
        doors: Array.isArray(src.doors) ? src.doors.map(sd => ({ isOpen: !!(sd && sd.isOpen) })) : [],
        mines: Array.isArray(src.mines) ? src.mines.map(m => ({
            x: finiteNum(m && m.x, 0),
            y: finiteNum(m && m.y, 0),
            z: finiteNum(m && m.z, 0),
            ownerId: String((m && m.ownerId) || '').slice(0, 32),
            team: sanitizeTeam(m && m.team)
        })) : []
    };
}

function sanitizeMatchEnd(msg) {
    const src = msg && typeof msg === 'object' ? msg : {};
    const scores = src.scores && typeof src.scores === 'object' ? src.scores : {};
    return {
        t: NetMsg.MATCH_END,
        roundId: Math.max(0, Math.floor(finiteNum(src.roundId, 0))),
        winnerText: sanitizeWinnerText(src.winnerText),
        scores: {
            GOLD: Math.max(0, finiteNum(scores.GOLD, 0)),
            RED: Math.max(0, finiteNum(scores.RED, 0))
        },
        entities: Array.isArray(src.entities) ? src.entities.map(se => ({
            id: String((se && se.id) || '').slice(0, 32),
            kills: Math.max(0, finiteNum(se && se.kills, 0)),
            deaths: Math.max(0, finiteNum(se && se.deaths, 0)),
            headshots: Math.max(0, finiteNum(se && se.headshots, 0)),
            shotsFired: Math.max(0, finiteNum(se && se.shotsFired, 0)),
            shotsHit: Math.max(0, finiteNum(se && se.shotsHit, 0)),
            lives: Math.max(0, finiteNum(se && se.lives, 0))
        })) : []
    };
}

function sanitizeGameEvent(raw) {
    const ev = raw && typeof raw === 'object' ? raw : {};
    const kind = String(ev.kind || '');
    const allowed = ['shot', 'hit', 'damage', 'explode', 'pickup', 'door', 'slap', 'elim'];
    if (allowed.indexOf(kind) < 0) return null;
    return {
        kind,
        seq: Math.max(0, Math.floor(finiteNum(ev.seq, 0))),
        shooterId: ev.shooterId == null ? '' : String(ev.shooterId).slice(0, 32),
        victimId: ev.victimId == null ? '' : String(ev.victimId).slice(0, 32),
        entityId: ev.entityId == null ? '' : String(ev.entityId).slice(0, 32),
        attackerId: ev.attackerId == null ? '' : String(ev.attackerId).slice(0, 32),
        killerName: String(ev.killerName || '').replace(/[<>&]/g, '').slice(0, 24),
        weapon: sanitizeWeaponId(ev.weapon, 's9'),
        zone: ev.zone === 'HEAD' || ev.zone === 'LIMB' ? ev.zone : 'BODY',
        label: String(ev.label || '').replace(/[<>&]/g, '').slice(0, 32),
        aureate: !!ev.aureate,
        dual: !!ev.dual,
        rounds: Math.max(1, Math.min(2, Math.floor(finiteNum(ev.rounds, 1)))),
        x: finiteNum(ev.x, 0),
        y: finiteNum(ev.y, 0),
        z: finiteNum(ev.z, 0),
        dx: finiteNum(ev.dx, 0),
        dy: finiteNum(ev.dy, 0),
        dz: finiteNum(ev.dz, -1),
        self: !!ev.self
    };
}

function serializeSlots() {
    return LobbyConfig.slots.map(s => ({
        idx: s.idx,
        type: s.type,
        peerId: s.peerId || null,
        charIdx: s.charIdx,
        team: s.team,
        tag: (s.type === 'BOT' || s.type === 'OPEN') ? '' : sanitizePlayerTag(s.tag),
        ready: true,
        active: s.type !== 'OPEN' && s.active !== false
    }));
}
