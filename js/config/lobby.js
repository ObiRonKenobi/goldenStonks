// ============================================================================
// MATCH SETTINGS & ROOM SLOTS
// ============================================================================
const LobbyConfig = {
    mode: 'squad_versus',   // 'squad_versus' | 'coop_survival' | 'ffa' | 'aureate_gun'
    loadout: 'standard',    // 'standard' | 'automatics' | 'heavy'
    scoreLimit: 10,
    licenseToKill: false,
    radarEnabled: true,
    bigHeadMode: false,
    paintballMode: false,
    botSkill: 1,            // 0: Operative, 1: 00-Agent, 2: 00-Stonks
    slots: [
        { idx: 0, type: 'LOCAL', charIdx: 0, team: 'GOLD', ready: true },
        { idx: 1, type: 'BOT',   charIdx: 1, team: 'GOLD', ready: true },
        { idx: 2, type: 'BOT',   charIdx: 2, team: 'RED',  ready: true },
        { idx: 3, type: 'BOT',   charIdx: 3, team: 'RED',  ready: true }
    ]
};
