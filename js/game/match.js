// ============================================================================
// MATCH STATE, ENTITIES, PICKUPS & PROXIMITY MINES
// ============================================================================
const Match = {
    state: 'LOBBY', // 'LOBBY' | 'PLAYING' | 'PAUSED' | 'DEBRIEF'
    elapsed: 0,
    wave: 1,
    teamScores: { GOLD: 0, RED: 0 },
    entities: [],
    localPlayer: null,
    aureateCarrierId: null,
    toastTimer: 0,
    recoilPitch: 0,
    muzzleTimer: 0,
    watchOpen: false,
    roundId: 0,
    winnerText: null,
    deferVictory: false,
    pendingVictory: false
};

const HUMAN_RESPAWN_SECONDS = 10;
const BOT_RESPAWN_SECONDS = 2.6;
const MAX_HEALTH = 120;
const START_ARMOR = 60;
const JUMP_VELOCITY = 7.4;

function respawnDelayFor(ent) {
    if (!ent || ent.isWaveEnemy) return 999;
    if (ent.isBot) return BOT_RESPAWN_SECONDS;
    return HUMAN_RESPAWN_SECONDS;
}

function createCombatant(slotCfg, idx) {
    const charDef = CHARACTERS[slotCfg.charIdx];
    const isLocal = slotCfg.type === 'LOCAL';
    const isRemote = slotCfg.type === 'REMOTE';
    const isBot = !isLocal && !isRemote;
    const team = isSoloDeathmatch()
        ? `SOLO_${idx}`
        : (LobbyConfig.mode === 'coop_survival' ? 'GOLD' : slotCfg.team);

    const displayName = slotDisplayName(slotCfg);
    const ent = {
        id: `op_${idx}`,
        name: isLocal ? `${displayName} (YOU)` : displayName,
        shortName: displayName,
        charDef,
        isLocal,
        isRemote,
        isBot,
        peerId: slotCfg.peerId || null,
        slotIndex: idx,
        isWaveEnemy: false,
        team,
        pos: new THREE.Vector3(0, 0, 0),
        velY: 0,
        grounded: true,
        yaw: 0,
        pitch: 0,
        health: MAX_HEALTH,
        maxHealth: MAX_HEALTH,
        armor: START_ARMOR,
        dead: false,
        respawnTimer: 0,
        lives: LobbyConfig.mode === 'live_twice' ? 2 : 99,
        lastFootstep: -1,
        slapCooldown: 0,
        freeAiming: false,
        flinchTimer: 0,
        walkCycle: 0,
        // Stance & Movement
        isCrouching: false,
        isSprinting: false,
        eyeHeight: 1.62,
        // Weapons & Inventory
        ownedWeapons: ['s9'],
        activeWeapon: 's9',
        ammo: {},
        mines: 2,
        fireCooldown: 0,
        reloadTimer: 0,
        // Match Stats
        kills: 0,
        deaths: 0,
        headshots: 0,
        shotsFired: 0,
        shotsHit: 0,
        // Bot AI State
        aiGoal: null,
        aiStrafeDir: Math.random() < 0.5 ? -1 : 1,
        aiStrafeTimer: 1.2,
        aiReactTimer: 0,
        aiTargetId: null,
        aiAcquireTimer: 0,
        mesh: null
    };

    if (!isLocal) {
        ent.mesh = createOperativeMesh(charDef, ent.id);
        dynamicGroup.add(ent.mesh);
    }

    initEntityLoadout(ent);
    return ent;
}

function initEntityLoadout(ent) {
    ent.ammo = {};
    Object.values(WEAPONS).forEach(w => {
        ent.ammo[w.id] = { mag: w.magSize, reserve: w.startReserve };
    });

    if (LobbyConfig.loadout === 'automatics') {
        ent.ownedWeapons = ['s9', 'kf7', 'zmg'];
        ent.activeWeapon = 'zmg';
        ent.mines = 2;
    } else if (LobbyConfig.loadout === 'heavy') {
        ent.ownedWeapons = ['s9', 'magnum'];
        ent.activeWeapon = 'magnum';
        ent.mines = 4;
    } else {
        ent.ownedWeapons = ['s9', 'kf7'];
        ent.activeWeapon = 's9';
        ent.mines = 2;
    }
    ent.reloadTimer = 0;
    ent.fireCooldown = 0;
}

function pickBestSpawnPoint(ent) {
    let best = SPAWN_POINTS[0];
    let bestScore = -1e9;
    SPAWN_POINTS.forEach(sp => {
        let minEnemyDist = 999;
        Match.entities.forEach(other => {
            if (other.id === ent.id || other.dead) return;
            const d = Math.hypot(other.pos.x - sp.x, other.pos.z - sp.z);
            if (d < minEnemyDist) minEnemyDist = d;
        });
        const teamBonus = (sp.team === ent.team) ? 6 : 0;
        const score = minEnemyDist + teamBonus + Math.random() * 4;
        if (score > bestScore) {
            bestScore = score;
            best = sp;
        }
    });
    return best;
}

function respawnEntity(ent) {
    if (ent && typeof ent.lives === 'number' && ent.lives <= 0 && ent.dead) return;
    const sp = pickBestSpawnPoint(ent);
    ent.pos.set(sp.x, sp.y, sp.z);
    ent.velY = 0;
    ent.grounded = true;
    ent.yaw = sp.yaw;
    ent.pitch = 0;
    ent.health = ent.maxHealth || MAX_HEALTH;
    ent.armor = LobbyConfig.licenseToKill ? 0 : START_ARMOR;
    ent.dead = false;
    ent.isCrouching = false;
    ent.isSprinting = false;
    ent.eyeHeight = 1.62;
    ent.flinchTimer = 0;

    // Strip Aureate Gun on respawn
    if (ent.ownedWeapons.includes('aureate')) {
        ent.ownedWeapons = ent.ownedWeapons.filter(id => id !== 'aureate');
    }
    initEntityLoadout(ent);

    if (ent.mesh) {
        ent.mesh.visible = true;
        ent.mesh.rotation.set(0, ent.yaw, 0);
        ent.mesh.position.copy(ent.pos);
    }
    if (ent.isLocal) {
        document.getElementById('crimson-wipe').classList.remove('active');
        document.getElementById('respawn-banner').classList.add('hidden');
        updateFirstPersonWeaponVisual(ent.activeWeapon);
        updateHUD();
    }
}

function spawnArenaPickups() {
    pickups = [];
    const padDefs = [
        { type: 'armor',  x: -16, z: -16, y: 0.45, color: 0x2f6df2, label: 'BODY ARMOR' },
        { type: 'armor',  x:  16, z:  16, y: 0.45, color: 0x2f6df2, label: 'BODY ARMOR' },
        { type: 'weapon', weaponId: 'zmg',    x: -14, z:  14, y: 0.5, color: 0x34d399, label: 'DUAL ZMG-9MM' },
        { type: 'weapon', weaponId: 'magnum', x:  14, z: -14, y: 0.5, color: 0xf59e0b, label: 'COUGAR .44 MAGNUM' },
        { type: 'weapon', weaponId: 'kf7',    x: -8,  z:  18, y: 0.5, color: 0x94a3b8, label: 'KF-7 SOVIET' },
        { type: 'weapon', weaponId: 's9',     x:  8,  z: -18, y: 0.5, color: 0xcbd5e1, label: 'S-9 SILENCED' },
        { type: 'mines',  x:   0, z: -18, y: 0.45, color: 0x84cc16, label: 'PROXIMITY MINES' },
        { type: 'ammo',   x:   0, z:  18, y: 0.45, color: 0x94a3b8, label: 'AMMO CRATE' }
    ];

    if (LobbyConfig.mode === 'aureate_gun') {
        padDefs.push({
            type: 'weapon', weaponId: 'aureate',
            x: 0, z: 0, y: CATWALK_Y + 0.65,
            color: 0xffd700, label: 'THE AUREATE GUN', isAureate: true
        });
    }

    padDefs.forEach((p, idx) => {
        const g = new THREE.Group();
        g.position.set(p.x, p.y, p.z);

        const pad = new THREE.Mesh(
            new THREE.CylinderGeometry(0.62, 0.72, 0.08, 12),
            new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.35 })
        );
        pad.position.y = -0.35;
        g.add(pad);

        const itemMesh = new THREE.Mesh(
            p.type === 'armor'
                ? new THREE.BoxGeometry(0.55, 0.62, 0.28)
                : (p.isAureate ? new THREE.OctahedronGeometry(0.36, 0) : new THREE.BoxGeometry(0.58, 0.24, 0.24)),
            new THREE.MeshLambertMaterial({ color: p.color, emissive: p.isAureate ? 0x664d00 : 0x111111 })
        );
        g.add(itemMesh);

        dynamicGroup.add(g);
        pickups.push({
            id: `pk_${idx}`, ...p, mesh: g, itemMesh, pos: new THREE.Vector3(p.x, p.y, p.z),
            active: true, respawnTimer: 0
        });
    });
}
