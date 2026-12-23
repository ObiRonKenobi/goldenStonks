// ============================================================================
// WEAPON STATS
// ============================================================================
const WEAPONS = {
    s9: {
        id: 's9', slot: 1, name: 'S-9 SILENCED', short: 'S-9',
        damage: 24, fireRate: 0.24, magSize: 7, startReserve: 56, maxReserve: 84,
        reloadTime: 1.05, spread: 0.011, auto: false, sound: 'silenced', range: 60
    },
    kf7: {
        id: 'kf7', slot: 2, name: 'KF-7 SOVIET', short: 'KF-7',
        damage: 19, fireRate: 0.11, magSize: 30, startReserve: 120, maxReserve: 180,
        reloadTime: 1.45, spread: 0.024, auto: true, sound: 'rifle', range: 65
    },
    zmg: {
        id: 'zmg', slot: 3, name: 'DUAL ZMG-9MM', short: 'DUAL ZMG',
        damage: 9, fireRate: 0.13, magSize: 64, startReserve: 192, maxReserve: 256,
        reloadTime: 1.65, spread: 0.034, auto: true, sound: 'smg', range: 48,
        dual: true, ammoPerShot: 2
    },
    magnum: {
        id: 'magnum', slot: 4, name: 'COUGAR .44 MAGNUM', short: 'MAGNUM',
        damage: 58, fireRate: 0.56, magSize: 6, startReserve: 36, maxReserve: 48,
        reloadTime: 1.55, spread: 0.008, auto: false, sound: 'magnum', range: 75
    },
    aureate: {
        id: 'aureate', slot: 5, name: 'THE AUREATE GUN', short: 'AUREATE',
        damage: 999, fireRate: 0.45, magSize: 1, startReserve: 24, maxReserve: 30,
        reloadTime: 0.85, spread: 0.004, auto: false, sound: 'aureate', range: 85, oneShot: true
    }
};
