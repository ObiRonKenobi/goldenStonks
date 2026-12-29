// ============================================================================
// HOST SNAPSHOTS, GUEST INPUT, PREDICTION & INTERPOLATION
// ============================================================================
const NetSync = {
    tick: 0,
    inputSeq: 0,
    actionSeq: 0,
    snapAccum: 0,
    snapshots: [],
    guestInputs: {},
    guestActions: {},
    lastInputSeq: {},
    lastInputAt: {},
    pendingEdges: { jump: false, reload: false, mine: false, door: false, slap: false, weapon: 0, respawn: false, fire: false },
    bound: false,
    appliedLaunchRound: 0,
    appliedEndRound: 0
};

function bindNetworkGameplay() {
    if (NetSync.bound) return;
    NetSync.bound = true;
    NetworkAdapter.on('game_message', ({ from, msg }) => handleGameMessage(from, msg));
}

function resetNetSyncRound() {
    NetSync.tick = 0;
    NetSync.snapAccum = 0;
    NetSync.snapshots = [];
    NetSync.guestInputs = {};
    NetSync.guestActions = {};
    NetSync.lastInputSeq = {};
    NetSync.lastInputAt = {};
    NetSync.pendingEdges = { jump: false, reload: false, mine: false, door: false, slap: false, weapon: 0, respawn: false, fire: false };
    clearHeldLocalInput();
}

function clearHeldLocalInput() {
    LocalInput.keys = {};
    LocalInput.mouseDown = false;
    LocalInput.freeAim = false;
    LocalInput.edgeTurn = 0;
}

function handleGameMessage(from, msg) {
    if (!msg || !msg.t) return;
    if (msg.t === NetMsg.LOBBY && NetworkAdapter.role === 'guest') {
        applyRemoteLobby(msg);
        return;
    }
    if (msg.t === NetMsg.LAUNCH && NetworkAdapter.role === 'guest') {
        applyRemoteLaunch(msg);
        return;
    }
    if (msg.t === NetMsg.LOBBY_RETURN && NetworkAdapter.role === 'guest') {
        returnToRoomLobby(true);
        setLobbyStatus('HOST RETURNED THE ROOM TO LOBBY');
        return;
    }
    if (msg.t === NetMsg.MATCH_END && NetworkAdapter.role === 'guest') {
        applyRemoteMatchEnd(msg);
        return;
    }
    if (msg.t === NetMsg.MATCH_BUSY && NetworkAdapter.role === 'guest') {
        setLobbyStatus('MATCH IN PROGRESS // TRY AGAIN AFTER THIS ROUND');
        NetworkAdapter.leaveRoom();
        returnToRoomLobby(true);
        return;
    }
    if (msg.t === NetMsg.HOST_LEFT) {
        NetworkAdapter.handleHostLeft();
        return;
    }
    if (msg.t === NetMsg.INPUT && NetworkAdapter.role === 'host') {
        applyGuestInput(from, msg);
        return;
    }
    if (msg.t === NetMsg.ACTION && NetworkAdapter.role === 'host') {
        queueGuestAction(from, msg);
        return;
    }
    if (msg.t === NetMsg.SLOT_UPDATE && NetworkAdapter.role === 'host') {
        applyGuestSlotUpdate(from, msg);
        return;
    }
    if (msg.t === NetMsg.SNAPSHOT && NetworkAdapter.role === 'guest') {
        if (msg.roundId && Match.roundId && msg.roundId !== Match.roundId) return;
        if (Match.state !== 'PLAYING') return;
        NetSync.snapshots.push({ recv: performance.now(), data: msg });
        if (NetSync.snapshots.length > 12) NetSync.snapshots.shift();
        applyGuestSnapshotWorld(msg);
    }
}

function applyGuestInput(from, msg) {
    if (msg.roundId && Match.roundId && msg.roundId !== Match.roundId) return;
    const slot = LobbyConfig.slots.find(s => s.peerId === from);
    if (!slot) return;
    const prev = NetSync.lastInputSeq[slot.idx] || 0;
    if (msg.seq != null && msg.seq <= prev) return;
    NetSync.lastInputSeq[slot.idx] = msg.seq || prev;
    NetSync.lastInputAt[slot.idx] = performance.now();
    NetSync.guestInputs[slot.idx] = msg;
}

function queueGuestAction(from, msg) {
    if (msg.roundId && Match.roundId && msg.roundId !== Match.roundId) return;
    const slot = LobbyConfig.slots.find(s => s.peerId === from);
    if (!slot) return;
    if (!NetSync.guestActions[slot.idx]) NetSync.guestActions[slot.idx] = [];
    NetSync.guestActions[slot.idx].push(msg);
}

function applyGuestSlotUpdate(from, msg) {
    const slot = LobbyConfig.slots.find(s => s.peerId === from);
    if (!slot || Match.state !== 'LOBBY') return;
    if (msg.charIdx != null) slot.charIdx = Math.max(0, Math.min(CHARACTERS.length - 1, Number(msg.charIdx) || 0));
    if (msg.tag != null) slot.tag = sanitizePlayerTag(msg.tag);
    NetworkAdapter.broadcastLobby();
    renderLobbySlots();
}

function sendLocalSlotUpdate() {
    if (!isHostedMatch()) return;
    const slot = getLocalSlot();
    if (!slot) return;
    slot.tag = LobbyConfig.localTag || '';
    if (isHost()) {
        NetworkAdapter.broadcastLobby();
        return;
    }
    NetworkAdapter.sendToHostReliable({
        t: NetMsg.SLOT_UPDATE,
        charIdx: slot.charIdx,
        tag: LobbyConfig.localTag || ''
    });
}

function applyRemoteLobby(msg) {
    if (msg.roomCode) {
        NetworkAdapter.roomCode = msg.roomCode;
        updateRoomCodeUI();
    }
    applyLobbyConfigPayload(msg.config);
    if (Array.isArray(msg.slots)) {
        msg.slots.forEach((s, i) => {
            LobbyConfig.slots[i] = {
                idx: i,
                type: s.type,
                peerId: s.peerId || null,
                charIdx: s.charIdx,
                team: s.team,
                tag: s.tag || '',
                ready: true
            };
        });
    }
    applyLocalSlotPerspective();
    applySessionTagToSlots();
    syncLobbyControlsFromConfig();
    renderLobbySlots();
    refreshHostedLobbyControls();
    const humans = humanSlotCount();
    setLobbyStatus(`JOINED ROOM ${NetworkAdapter.roomCode} // ${humans} HUMAN${humans === 1 ? '' : 'S'} // WAITING FOR HOST`);
}

function applyRemoteLaunch(msg) {
    const roundId = msg.roundId || 0;
    if (roundId && roundId === NetSync.appliedLaunchRound && Match.state === 'PLAYING') return;
    applyLobbyConfigPayload(msg.config);
    if (Array.isArray(msg.slots)) {
        msg.slots.forEach((s, i) => {
            LobbyConfig.slots[i] = {
                idx: i,
                type: s.peerId && s.peerId === NetworkAdapter.peerId ? 'LOCAL' : (s.peerId ? 'REMOTE' : 'BOT'),
                peerId: s.peerId || null,
                charIdx: s.charIdx,
                team: s.team,
                tag: s.tag || '',
                ready: true
            };
        });
    }
    applyLocalSlotPerspective();
    applySessionTagToSlots();
    Match.roundId = roundId;
    NetSync.appliedLaunchRound = roundId;
    NetSync.appliedEndRound = 0;
    launchMatch(true);
}

function applyRemoteMatchEnd(msg) {
    if (msg.roundId && Match.roundId && msg.roundId !== Match.roundId) return;
    if (msg.roundId && msg.roundId === NetSync.appliedEndRound) return;
    NetSync.appliedEndRound = msg.roundId || Match.roundId;
    if (msg.scores) {
        Match.teamScores.GOLD = msg.scores.GOLD;
        Match.teamScores.RED = msg.scores.RED;
    }
    if (Array.isArray(msg.entities)) {
        msg.entities.forEach(se => {
            const ent = Match.entities.find(e => e.id === se.id);
            if (!ent) return;
            ent.kills = se.kills;
            ent.deaths = se.deaths;
            ent.headshots = se.headshots;
            ent.shotsFired = se.shotsFired;
            ent.shotsHit = se.shotsHit;
            if (se.lives != null) ent.lives = se.lives;
        });
    }
    endMatchDebrief(msg.winnerText || 'MATCH OVER', true);
}

function collectLocalInputFrame() {
    const p = Match.localPlayer;
    return {
        t: NetMsg.INPUT,
        roundId: Match.roundId,
        seq: ++NetSync.inputSeq,
        yaw: p ? p.yaw : 0,
        pitch: p ? p.pitch : 0,
        fwd: !!(LocalInput.keys['KeyW'] || LocalInput.keys['ArrowUp']),
        back: !!(LocalInput.keys['KeyS'] || LocalInput.keys['ArrowDown']),
        left: !!(LocalInput.keys['KeyA'] || LocalInput.keys['ArrowLeft']),
        right: !!(LocalInput.keys['KeyD'] || LocalInput.keys['ArrowRight']),
        crouch: !!(p && p.isCrouching),
        fire: !!LocalInput.mouseDown,
        freeAim: !!LocalInput.freeAim,
        aimYaw: getLocalAimAngles().yaw,
        aimPitch: getLocalAimAngles().pitch
    };
}

function noteLocalEdge(kind, value) {
    if (!isHostedMatch() || isHost()) return;
    NetSync.actionSeq += 1;
    NetworkAdapter.sendToHostReliable({
        t: NetMsg.ACTION,
        roundId: Match.roundId,
        seq: NetSync.actionSeq,
        kind,
        value: value == null ? true : value
    });
}

function consumeGuestActions(ent) {
    const queue = NetSync.guestActions[ent.slotIndex] || [];
    NetSync.guestActions[ent.slotIndex] = [];
    queue.forEach(action => {
        if (action.kind === 'respawn' && ent.dead && (ent.lives || 0) > 0) {
            respawnEntity(ent);
            return;
        }
        if (ent.dead) return;
        if (action.kind === 'jump' && ent.grounded) {
            ent.velY = JUMP_VELOCITY;
            ent.grounded = false;
            ent.isCrouching = false;
        } else if (action.kind === 'weapon') {
            const wDef = Object.values(WEAPONS).find(w => w.slot === action.value);
            if (wDef && ent.ownedWeapons.includes(wDef.id)) {
                ent.activeWeapon = wDef.id;
                ent.reloadTimer = 0;
            }
        } else if (action.kind === 'reload') {
            startEntityReload(ent);
        } else if (action.kind === 'mine') {
            throwProximityMine(ent);
        } else if (action.kind === 'door') {
            tryToggleNearestDoor(ent);
        } else if (action.kind === 'slap') {
            trySlapAttack(ent);
        } else if (action.kind === 'fire') {
            const input = NetSync.guestInputs[ent.slotIndex] || {};
            fireRemoteWeapon(ent, input);
        }
    });
}

function fireRemoteWeapon(ent, input) {
    const aimYaw = input.freeAim && input.aimYaw != null ? input.aimYaw : ent.yaw;
    const aimPitch = input.freeAim && input.aimPitch != null ? input.aimPitch : ent.pitch;
    const aimDir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(aimPitch, aimYaw, 0, 'YXZ')).normalize();
    fireCombatantWeapon(ent, aimDir);
}

function convertRemoteToBot(slotIndex) {
    const ent = Match.entities.find(e => e.slotIndex === slotIndex);
    if (!ent || ent.isLocal) return;
    ent.isRemote = false;
    ent.isBot = true;
    ent.peerId = null;
    if (ent.charDef) {
        ent.shortName = ent.charDef.name;
        ent.name = ent.charDef.name;
    }
    delete NetSync.guestInputs[slotIndex];
    delete NetSync.guestActions[slotIndex];
    delete NetSync.lastInputSeq[slotIndex];
    delete NetSync.lastInputAt[slotIndex];
}

function updateRemoteHumans(dt) {
    Match.entities.forEach(ent => {
        if (!ent.isRemote) return;
        if (ent.fireCooldown > 0) ent.fireCooldown -= dt;
        if (ent.slapCooldown > 0) ent.slapCooldown -= dt;
        if (ent.reloadTimer > 0) {
            ent.reloadTimer -= dt;
            if (ent.reloadTimer <= 0) finishEntityReload(ent);
        }
        consumeGuestActions(ent);
        if (ent.dead) {
            ent.respawnTimer -= dt;
            if ((ent.lives || 0) > 0 && ent.respawnTimer <= 0) respawnEntity(ent);
            else poseCombatantMesh(ent, dt);
            return;
        }
        const stale = !NetSync.lastInputAt[ent.slotIndex] || (performance.now() - NetSync.lastInputAt[ent.slotIndex] > 280);
        const input = stale ? null : NetSync.guestInputs[ent.slotIndex];
        if (!input) {
            poseCombatantMesh(ent, dt);
            return;
        }
        ent.yaw = input.yaw;
        ent.pitch = input.pitch;
        ent.isCrouching = !!input.crouch;
        ent.freeAiming = !!input.freeAim;
        applyCombatantMotion(ent, input, dt);
        const wDef = WEAPONS[ent.activeWeapon];
        if (wDef && wDef.auto && input.fire) fireRemoteWeapon(ent, input);
        poseCombatantMesh(ent, dt);
    });
}

function poseCombatantMesh(ent, dt) {
    if (!ent.mesh) return;
    if (ent.dead) {
        ent.mesh.rotation.x = -Math.PI * 0.48;
        ent.mesh.position.set(ent.pos.x, ent.pos.y + 0.2, ent.pos.z);
        return;
    }
    ent.mesh.visible = true;
    ent.mesh.position.copy(ent.pos);
    ent.mesh.rotation.set(0, ent.yaw, 0);
    const ud = ent.mesh.userData;
    if (!ud) return;
    const swing = Math.sin(ent.walkCycle) * 0.55;
    ud.legL.rotation.x = swing;
    ud.legR.rotation.x = -swing;
    if (ent.flinchTimer > 0) {
        ent.flinchTimer -= dt;
        ud.upperBody.rotation.x = -0.35;
        ud.headGroup.rotation.x = -0.3;
    } else {
        ud.upperBody.rotation.x = THREE.MathUtils.lerp(ud.upperBody.rotation.x, 0, 0.2);
        ud.headGroup.rotation.x = THREE.MathUtils.lerp(ud.headGroup.rotation.x, 0, 0.2);
    }
    syncOperativeWeaponProp(ent);
}

function serializeAmmo(ent) {
    const ammo = {};
    Object.keys(ent.ammo || {}).forEach(id => {
        ammo[id] = { mag: ent.ammo[id].mag, reserve: ent.ammo[id].reserve };
    });
    return ammo;
}

function buildSnapshot() {
    return {
        t: NetMsg.SNAPSHOT,
        roundId: Match.roundId,
        tick: ++NetSync.tick,
        elapsed: Match.elapsed,
        wave: Match.wave,
        scores: { GOLD: Match.teamScores.GOLD, RED: Match.teamScores.RED },
        aureateCarrierId: Match.aureateCarrierId,
        state: Match.state,
        entities: Match.entities.map(e => ({
            id: e.id,
            x: e.pos.x, y: e.pos.y, z: e.pos.z,
            yaw: e.yaw, pitch: e.pitch,
            health: e.health, armor: e.armor,
            maxHealth: e.maxHealth || MAX_HEALTH,
            dead: e.dead, crouch: e.isCrouching,
            respawnTimer: e.respawnTimer,
            lives: e.lives,
            weapon: e.activeWeapon,
            ownedWeapons: (e.ownedWeapons || []).slice(),
            ammo: serializeAmmo(e),
            reloadTimer: e.reloadTimer,
            mines: e.mines,
            kills: e.kills, deaths: e.deaths, headshots: e.headshots,
            shotsFired: e.shotsFired, shotsHit: e.shotsHit,
            wave: !!e.isWaveEnemy,
            team: e.team,
            slotIndex: e.slotIndex
        })),
        pickups: pickups.map(pk => ({ id: pk.id, active: pk.active })),
        doors: blastDoors.map(d => ({ isOpen: d.isOpen })),
        mines: activeMines.filter(m => !m.exploded).map(m => ({
            x: m.pos.x, y: m.pos.y, z: m.pos.z, ownerId: m.ownerId, team: m.team
        }))
    };
}

function buildMatchEndPayload(winnerText) {
    return {
        t: NetMsg.MATCH_END,
        roundId: Match.roundId,
        winnerText,
        scores: { GOLD: Match.teamScores.GOLD, RED: Match.teamScores.RED },
        entities: Match.entities.filter(e => !e.isWaveEnemy).map(e => ({
            id: e.id,
            kills: e.kills,
            deaths: e.deaths,
            headshots: e.headshots,
            shotsFired: e.shotsFired,
            shotsHit: e.shotsHit,
            lives: e.lives
        }))
    };
}

function applyGuestSnapshotWorld(snap) {
    Match.elapsed = snap.elapsed;
    Match.wave = snap.wave;
    Match.teamScores.GOLD = snap.scores.GOLD;
    Match.teamScores.RED = snap.scores.RED;
    Match.aureateCarrierId = snap.aureateCarrierId;

    snap.pickups.forEach(sp => {
        const pk = pickups.find(p => p.id === sp.id);
        if (!pk) return;
        pk.active = sp.active;
        pk.mesh.visible = sp.active;
    });
    snap.doors.forEach((sd, i) => {
        if (blastDoors[i]) blastDoors[i].isOpen = sd.isOpen;
    });
    syncGuestMines(snap.mines || []);

    const seen = {};
    snap.entities.forEach(se => {
        seen[se.id] = true;
        let ent = Match.entities.find(e => e.id === se.id);
        if (!ent && se.wave) ent = spawnGuestWaveEnemy(se);
        if (!ent) return;
        const wasDead = !!ent.dead;
        const prevWeapon = ent.activeWeapon;
        const prevOwned = (ent.ownedWeapons || []).join(',');
        ent.health = se.health;
        ent.armor = se.armor;
        if (se.maxHealth != null) ent.maxHealth = se.maxHealth;
        if (se.respawnTimer != null) ent.respawnTimer = se.respawnTimer;
        if (se.lives != null) ent.lives = se.lives;
        ent.kills = se.kills;
        ent.deaths = se.deaths;
        ent.headshots = se.headshots;
        if (se.shotsFired != null) ent.shotsFired = se.shotsFired;
        if (se.shotsHit != null) ent.shotsHit = se.shotsHit;
        if (Array.isArray(se.ownedWeapons)) ent.ownedWeapons = se.ownedWeapons.slice();
        ent.activeWeapon = se.weapon;
        if (se.ammo) {
            Object.keys(se.ammo).forEach(id => {
                if (!ent.ammo[id]) ent.ammo[id] = { mag: 0, reserve: 0 };
                ent.ammo[id].mag = se.ammo[id].mag;
                ent.ammo[id].reserve = se.ammo[id].reserve;
            });
        } else if (ent.ammo[se.weapon]) {
            ent.ammo[se.weapon].mag = se.mag;
            ent.ammo[se.weapon].reserve = se.reserve;
        }
        if (se.reloadTimer != null) ent.reloadTimer = se.reloadTimer;
        ent.mines = se.mines;
        ent.isCrouching = se.crouch;
        if (ent.isLocal) {
            reconcileLocalFromSnapshot(ent, se, wasDead, prevWeapon, prevOwned);
            updateHUD();
        } else {
            ent.dead = se.dead;
        }
    });

    Match.entities = Match.entities.filter(ent => {
        if (!ent.isWaveEnemy) return true;
        if (seen[ent.id]) return true;
        if (ent.mesh) dynamicGroup.remove(ent.mesh);
        return false;
    });
}

function syncGuestMines(list) {
    activeMines.forEach(m => {
        const found = list.some(s => Math.hypot(s.x - m.pos.x, s.z - m.pos.z) < 0.25);
        if (!found && !m.exploded) {
            m.exploded = true;
            if (m.mesh) dynamicGroup.remove(m.mesh);
        }
    });
    list.forEach(s => {
        const exists = activeMines.some(m => !m.exploded && Math.hypot(s.x - m.pos.x, s.z - m.pos.z) < 0.25);
        if (exists) return;
        const disc = new THREE.Mesh(
            new THREE.CylinderGeometry(0.24, 0.28, 0.10, 10),
            new THREE.MeshLambertMaterial({ color: 0x384634 })
        );
        disc.position.set(s.x, s.y, s.z);
        const led = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.05, 0.08),
            new THREE.MeshBasicMaterial({ color: 0xff2222 })
        );
        led.position.y = 0.07;
        disc.add(led);
        dynamicGroup.add(disc);
        const mineObj = {
            mesh: disc, led, pos: disc.position.clone(), ownerId: s.ownerId, team: s.team, armTimer: 0, exploded: false
        };
        disc.userData = { mineRef: mineObj };
        activeMines.push(mineObj);
    });
}

function spawnGuestWaveEnemy(se) {
    const charDef = CHARACTERS[2];
    const enemy = {
        id: se.id,
        name: 'SYNDICATE',
        shortName: 'SYNDICATE',
        charDef,
        isLocal: false, isRemote: false, isBot: true, isWaveEnemy: true, team: 'RED',
        pos: new THREE.Vector3(se.x, se.y, se.z), velY: 0, grounded: true, yaw: se.yaw, pitch: 0,
        health: se.health, armor: 0, dead: se.dead, respawnTimer: 999,
        flinchTimer: 0, walkCycle: 0, isCrouching: false, isSprinting: false, eyeHeight: 1.62,
        ownedWeapons: ['kf7'], activeWeapon: 'kf7',
        ammo: { kf7: { mag: 30, reserve: 999 } },
        mines: 0, fireCooldown: 0.5, reloadTimer: 0,
        kills: 0, deaths: 0, headshots: 0, shotsFired: 0, shotsHit: 0,
        mesh: null
    };
    enemy.mesh = createOperativeMesh(charDef, enemy.id);
    dynamicGroup.add(enemy.mesh);
    Match.entities.push(enemy);
    return enemy;
}

function reconcileLocalFromSnapshot(ent, se, wasDead, prevWeapon, prevOwned) {
    const dx = se.x - ent.pos.x;
    const dy = se.y - ent.pos.y;
    const dz = se.z - ent.pos.z;
    const err = Math.hypot(dx, dy, dz);
    if (se.dead && !wasDead) {
        ent.dead = true;
        ent.health = 0;
        if (se.respawnTimer != null) ent.respawnTimer = se.respawnTimer;
        if (se.lives != null) ent.lives = se.lives;
        document.getElementById('crimson-wipe').classList.add('active');
        document.getElementById('respawn-killer').textContent = 'WAITING TO RESPAWN';
        showRespawnBanner(ent);
        releasePointerLock();
        SoundFX.playEliminated();
    } else {
        ent.dead = !!se.dead;
    }
    if (se.dead) updateRespawnCountdown(ent);
    if (!se.dead && wasDead) {
        ent.dead = false;
        ent.pos.set(se.x, se.y, se.z);
        document.getElementById('crimson-wipe').classList.remove('active');
        document.getElementById('respawn-banner').classList.add('hidden');
        updateFirstPersonWeaponVisual(ent.activeWeapon);
        updatePointerLockUI();
    }
    if (ent.activeWeapon !== prevWeapon || (ent.ownedWeapons || []).join(',') !== prevOwned) {
        updateFirstPersonWeaponVisual(ent.activeWeapon);
    }
    if (!ent.dead && err > 1.15) {
        ent.pos.set(se.x, se.y, se.z);
    } else if (!ent.dead && err > 0.28) {
        ent.pos.x += dx * 0.18;
        ent.pos.y += dy * 0.18;
        ent.pos.z += dz * 0.18;
    }
}

function interpolateGuestEntities() {
    if (NetSync.snapshots.length === 0) return;
    const renderAt = performance.now() - 100;
    let a = NetSync.snapshots[0];
    let b = NetSync.snapshots[NetSync.snapshots.length - 1];
    for (let i = 0; i < NetSync.snapshots.length - 1; i++) {
        if (NetSync.snapshots[i].recv <= renderAt && NetSync.snapshots[i + 1].recv >= renderAt) {
            a = NetSync.snapshots[i];
            b = NetSync.snapshots[i + 1];
            break;
        }
    }
    const span = Math.max(1, b.recv - a.recv);
    const t = Math.max(0, Math.min(1, (renderAt - a.recv) / span));
    b.data.entities.forEach(sb => {
        const ent = Match.entities.find(e => e.id === sb.id);
        if (!ent || ent.isLocal) return;
        const sa = a.data.entities.find(e => e.id === sb.id) || sb;
        ent.pos.set(
            sa.x + (sb.x - sa.x) * t,
            sa.y + (sb.y - sa.y) * t,
            sa.z + (sb.z - sa.z) * t
        );
        let dyaw = sb.yaw - sa.yaw;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        ent.yaw = sa.yaw + dyaw * t;
        ent.pitch = sb.pitch;
        ent.dead = sb.dead;
        ent.walkCycle += 0.18;
        poseCombatantMesh(ent, 0.016);
    });
}

function updateNetSync(dt) {
    if (!isHostedMatch()) return;
    if (Match.state !== 'PLAYING' && Match.state !== 'DEBRIEF') return;
    if (NetworkAdapter.role === 'host') {
        if (Match.state !== 'PLAYING') return;
        NetSync.snapAccum += dt;
        if (NetSync.snapAccum >= 0.055) {
            NetSync.snapAccum = 0;
            NetworkAdapter.broadcastUnreliable(buildSnapshot());
        }
    } else if (NetworkAdapter.role === 'guest' && Match.state === 'PLAYING') {
        NetworkAdapter.sendToHostUnreliable(collectLocalInputFrame());
        interpolateGuestEntities();
    }
}

bindNetworkGameplay();
