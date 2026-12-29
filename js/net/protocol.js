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
    HOST_LEFT: 'host_left'
};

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
        botSkill: LobbyConfig.botSkill
    };
}

function applyLobbyConfigPayload(cfg) {
    if (!cfg) return;
    LobbyConfig.modeChoice = cfg.mode || LobbyConfig.modeChoice;
    LobbyConfig.loadoutChoice = cfg.loadout || LobbyConfig.loadoutChoice;
    LobbyConfig.mode = cfg.resolvedMode || cfg.mode || LobbyConfig.mode;
    LobbyConfig.loadout = cfg.resolvedLoadout || cfg.loadout || LobbyConfig.loadout;
    LobbyConfig.scoreLimit = cfg.scoreLimit || LobbyConfig.scoreLimit;
    LobbyConfig.licenseToKill = !!cfg.licenseToKill;
    LobbyConfig.radarEnabled = cfg.radarEnabled !== false;
    LobbyConfig.autoAimEnabled = cfg.autoAimEnabled !== false;
    LobbyConfig.bigHeadMode = !!cfg.bigHeadMode;
    LobbyConfig.paintballMode = !!cfg.paintballMode;
    LobbyConfig.botSkill = cfg.botSkill == null ? LobbyConfig.botSkill : cfg.botSkill;
}

function serializeSlots() {
    return LobbyConfig.slots.map(s => ({
        idx: s.idx,
        type: s.type,
        peerId: s.peerId || null,
        charIdx: s.charIdx,
        team: s.team,
        tag: s.type === 'BOT' ? '' : sanitizePlayerTag(s.tag),
        ready: true
    }));
}
