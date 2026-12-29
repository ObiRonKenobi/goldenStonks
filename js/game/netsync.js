// ============================================================================
// HOST SNAPSHOTS, GUEST INPUT, PREDICTION & INTERPOLATION
// ============================================================================
const NetSync = {
    tick: 0,
    inputSeq: 0,
    actionSeq: 0,
    eventSeq: 0,
    snapAccum: 0,
    snapshots: [],
    guestInputs: {},
    guestActions: {},
    lastInputSeq: {},
    lastAppliedSeq: {},
    lastInputAt: {},
    pendingEdges: { jump: false, reload: false, mine: false, door: false, slap: false, weapon: 0, respawn: false, fire: false },
    bound: false,
    appliedLaunchRound: 0,
    appliedEndRound: 0,
    localHistory: [],
    pendingWeapon: null,
    pendingWeaponAt: 0,
    eventBatch: [],
    seenEvents: {},
    lastElimText: ''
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
    NetSync.lastAppliedSeq = {};
    NetSync.lastInputAt = {};
    NetSync.pendingEdges = { jump: false, reload: false, mine: false, door: false, slap: false, weapon: 0, respawn: false, fire: false };
    NetSync.localHistory = [];
    NetSync.pendingWeapon = null;
    NetSync.pendingWeaponAt = 0;
    NetSync.eventBatch = [];
    NetSync.seenEvents = {};
    NetSync.lastElimText = '';
    clearHeldLocalInput();
}

function clearHeldLocalInput() {
    LocalInput.keys = {};
    LocalInput.mouseDown = false;
    LocalInput.freeAim = false;
    LocalInput.edgeTurn = 0;
}

function notePendingWeapon(weaponId) {
    if (!isHostedMatch() || isHost()) return;
    NetSync.pendingWeapon = weaponId;
    NetSync.pendingWeaponAt = performance.now();
}

function emitHostEvent(payload, reliable) {
    if (!isHostedMatch() || !isHost() || !payload) return;
    const event = Object.assign({ seq: ++NetSync.eventSeq }, payload);
    if (reliable) {
        NetworkAdapter.broadcastReliable({
            t: NetMsg.EVENT,
            roundId: Match.roundId,
            events: [event]
        });
        return;
    }
    NetSync.eventBatch.push(event);
}

function flushHostEvents() {
    if (!NetSync.eventBatch.length) return;
    NetworkAdapter.broadcastUnreliable({
        t: NetMsg.EVENT,
        roundId: Match.roundId,
        events: NetSync.eventBatch.splice(0, NetSync.eventBatch.length)
    });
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
    if (msg.t === NetMsg.LEAVE && NetworkAdapter.role === 'host') {
        if (typeof takeOverDepartedGuest === 'function') takeOverDepartedGuest(from);
        NetworkAdapter.closePeer(from);
        return;
    }
    if (msg.t === NetMsg.EVENT && NetworkAdapter.role === 'guest') {
        applyRemoteEvents(msg);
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
        const snap = sanitizeSnapshot(msg);
        if (snap.roundId && Match.roundId && snap.roundId !== Match.roundId) return;
        if (Match.state !== 'PLAYING') return;
        NetSync.snapshots.push({ recv: performance.now(), data: snap });
        if (NetSync.snapshots.length > 12) NetSync.snapshots.shift();
        applyGuestSnapshotWorld(snap);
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
    if (msg.charIdx != null) slot.charIdx = clampCharIdx(msg.charIdx);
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

function applyRemoteSlots(slots) {
    if (!Array.isArray(slots)) return;
    slots.forEach((s, i) => {
        if (i > 3) return;
        LobbyConfig.slots[i] = sanitizeRemoteSlot(s, i);
    });
}

function applyRemoteLobby(msg) {
    if (msg.roomCode) {
        NetworkAdapter.roomCode = String(msg.roomCode).slice(0, 12);
        updateRoomCodeUI();
    }
    applyLobbyConfigPayload(msg.config);
    applyRemoteSlots(msg.slots);
    applyLocalSlotPerspective();
    applySessionTagToSlots();
    syncLobbyControlsFromConfig();
    renderLobbySlots();
    refreshHostedLobbyControls();
    const humans = humanSlotCount();
    setLobbyStatus(`JOINED ROOM ${NetworkAdapter.roomCode} // ${humans} HUMAN${humans === 1 ? '' : 'S'} // WAITING FOR HOST`);
}

function applyRemoteLaunch(msg) {
    const roundId = Math.max(0, Math.floor(finiteNum(msg.roundId, 0)));
    if (roundId && roundId === NetSync.appliedLaunchRound && Match.state === 'PLAYING') return;
    applyLobbyConfigPayload(msg.config);
    if (Array.isArray(msg.slots)) {
        msg.slots.forEach((s, i) => {
            if (i > 3) return;
            const clean = sanitizeRemoteSlot(s, i);
            const human = !!clean.peerId;
            LobbyConfig.slots[i] = {
                idx: i,
                type: human
                    ? (clean.peerId === NetworkAdapter.peerId ? 'LOCAL' : 'REMOTE')
                    : (clean.type === 'OPEN' || clean.active === false ? 'OPEN' : 'BOT'),
                peerId: clean.peerId,
                charIdx: clean.charIdx,
                team: clean.team,
                tag: clean.tag,
                ready: true,
                active: human ? true : (clean.type !== 'OPEN' && clean.active !== false)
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
    const clean = sanitizeMatchEnd(msg);
    if (clean.roundId && Match.roundId && clean.roundId !== Match.roundId) return;
    if (clean.roundId && clean.roundId === NetSync.appliedEndRound) return;
    NetSync.appliedEndRound = clean.roundId || Match.roundId;
    Match.teamScores.GOLD = clean.scores.GOLD;
    Match.teamScores.RED = clean.scores.RED;
    clean.entities.forEach(se => {
        const ent = Match.entities.find(e => e.id === se.id);
        if (!ent) return;
        ent.kills = se.kills;
        ent.deaths = se.deaths;
        ent.headshots = se.headshots;
        ent.shotsFired = se.shotsFired;
        ent.shotsHit = se.shotsHit;
        if (se.lives != null) ent.lives = se.lives;
    });
    endMatchDebrief(clean.winnerText || 'MATCH OVER', true);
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

function recordLocalPrediction(seq) {
    const p = Match.localPlayer;
    if (!p) return;
    NetSync.localHistory.push({ seq, x: p.pos.x, y: p.pos.y, z: p.pos.z });
    if (NetSync.localHistory.length > 90) NetSync.localHistory.shift();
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
    delete NetSync.lastAppliedSeq[slotIndex];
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
        if (input.seq != null) NetSync.lastAppliedSeq[ent.slotIndex] = input.seq;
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
            slotIndex: e.slotIndex,
            ackSeq: e.isRemote ? (NetSync.lastAppliedSeq[e.slotIndex] || 0) : 0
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
        if (ent.isLocal) {
            const pendingFresh = NetSync.pendingWeapon && (performance.now() - NetSync.pendingWeaponAt < 900);
            if (pendingFresh && se.weapon !== NetSync.pendingWeapon && ent.ownedWeapons.includes(NetSync.pendingWeapon)) {
                ent.activeWeapon = NetSync.pendingWeapon;
            } else {
                ent.activeWeapon = se.weapon;
                if (!pendingFresh || se.weapon === NetSync.pendingWeapon) NetSync.pendingWeapon = null;
            }
        } else {
            ent.activeWeapon = se.weapon;
        }
        if (se.ammo) {
            Object.keys(se.ammo).forEach(id => {
                if (!ent.ammo[id]) ent.ammo[id] = { mag: 0, reserve: 0 };
                ent.ammo[id].mag = se.ammo[id].mag;
                ent.ammo[id].reserve = se.ammo[id].reserve;
            });
        }
        if (se.reloadTimer != null) ent.reloadTimer = se.reloadTimer;
        ent.mines = se.mines;
        if (!ent.isLocal || se.dead || wasDead) ent.isCrouching = se.crouch;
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

function historyPoseForAck(ackSeq) {
    if (!ackSeq) return null;
    for (let i = NetSync.localHistory.length - 1; i >= 0; i--) {
        if (NetSync.localHistory[i].seq === ackSeq) return NetSync.localHistory[i];
    }
    return null;
}

function reconcileLocalFromSnapshot(ent, se, wasDead, prevWeapon, prevOwned) {
    const hist = historyPoseForAck(se.ackSeq);
    const baseX = hist ? hist.x : ent.pos.x;
    const baseY = hist ? hist.y : ent.pos.y;
    const baseZ = hist ? hist.z : ent.pos.z;
    const dx = se.x - baseX;
    const dy = se.y - baseY;
    const dz = se.z - baseZ;
    const err = Math.hypot(dx, dy, dz);
    if (se.dead && !wasDead) {
        ent.dead = true;
        ent.health = 0;
        if (se.respawnTimer != null) ent.respawnTimer = se.respawnTimer;
        if (se.lives != null) ent.lives = se.lives;
        document.getElementById('crimson-wipe').classList.add('active');
        document.getElementById('respawn-killer').textContent = NetSync.lastElimText || 'WAITING TO RESPAWN';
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
        NetSync.localHistory = [];
        NetSync.lastElimText = '';
        document.getElementById('crimson-wipe').classList.remove('active');
        document.getElementById('respawn-banner').classList.add('hidden');
        updateFirstPersonWeaponVisual(ent.activeWeapon);
        updatePointerLockUI();
    }
    if (ent.activeWeapon !== prevWeapon || (ent.ownedWeapons || []).join(',') !== prevOwned) {
        updateFirstPersonWeaponVisual(ent.activeWeapon);
    }
    if (!ent.dead && (wasDead || err > 1.15)) {
        if (wasDead) {
            ent.pos.set(se.x, se.y, se.z);
        } else {
            ent.pos.x += dx;
            ent.pos.y += dy;
            ent.pos.z += dz;
        }
    } else if (!ent.dead && err > 0.28) {
        ent.pos.x += dx * 0.18;
        ent.pos.y += dy * 0.18;
        ent.pos.z += dz * 0.18;
    }
    if (se.ackSeq) {
        NetSync.localHistory = NetSync.localHistory.filter(h => h.seq > se.ackSeq);
    }
}

function playRemoteShotFx(shooter, weaponId, origin, dir, rounds) {
    const wDef = WEAPONS[weaponId] || WEAPONS.s9;
    const lp = Match.localPlayer;
    if (lp) {
        const dToP = origin.distanceTo(lp.pos);
        if (dToP < 48) {
            const distVol = 1 / (1 + Math.pow(dToP / 7.5, 1.85));
            const distMuffle = Math.min(1, dToP / 36);
            const rightX = Math.cos(lp.yaw);
            const rightZ = -Math.sin(lp.yaw);
            const dx = origin.x - lp.pos.x;
            const dz = origin.z - lp.pos.z;
            const pan = dToP > 0.1 ? Math.max(-0.85, Math.min(0.85, (dx * rightX + dz * rightZ) / dToP)) : 0;
            SoundFX.playShoot(wDef.sound, Math.max(0.06, distVol * 0.92), distMuffle, pan);
            if (rounds > 1) SoundFX.playShoot(wDef.sound, Math.max(0.05, distVol * 0.82), distMuffle, pan);
        }
    }
    const end = origin.clone().addScaledVector(dir, wDef.range);
    spawnTracer(origin.clone().addScaledVector(dir, 0.55), end, weaponId === 'aureate' ? 0xffd700 : 0xffe49e);
}

function applyOneGuestEvent(ev) {
    if (!ev) return;
    const key = ev.seq ? `${ev.kind}:${ev.seq}` : '';
    if (key) {
        if (NetSync.seenEvents[key]) return;
        NetSync.seenEvents[key] = true;
    }
    const local = Match.localPlayer;
    if (ev.kind === 'shot') {
        if (local && ev.shooterId === local.id) return;
        const origin = new THREE.Vector3(ev.x, ev.y, ev.z);
        const dir = new THREE.Vector3(ev.dx, ev.dy, ev.dz);
        if (dir.lengthSq() < 0.0001) dir.set(0, 0, -1);
        else dir.normalize();
        const shooter = Match.entities.find(e => e.id === ev.shooterId);
        playRemoteShotFx(shooter, ev.weapon, origin, dir, ev.rounds);
        return;
    }
    if (ev.kind === 'hit' && local && ev.shooterId === local.id) {
        SoundFX.playHit(ev.zone);
        flashHitMarker(ev.zone);
        return;
    }
    if (ev.kind === 'damage' && local && ev.victimId === local.id) {
        flashScreen('rgba(210, 20, 20, 0.36)');
        updateHUD();
        return;
    }
    if (ev.kind === 'explode') {
        SoundFX.playExplosion();
        const boom = new THREE.Mesh(
            new THREE.SphereGeometry(2.6, 10, 8),
            new THREE.MeshBasicMaterial({ color: 0xff7b24, transparent: true, opacity: 0.78 })
        );
        boom.position.set(ev.x, ev.y, ev.z);
        dynamicGroup.add(boom);
        bulletsFX.push({ mesh: boom, life: 0.26, grow: true });
        if (local && !local.dead && local.pos.distanceTo(boom.position) < 4.8) {
            flashScreen('rgba(255, 110, 20, 0.45)');
        }
        return;
    }
    if (ev.kind === 'pickup' && local && ev.entityId === local.id) {
        SoundFX.playPickup(!!ev.aureate);
        flashScreen(ev.aureate ? 'rgba(255,215,0,0.28)' : 'rgba(52,211,153,0.18)');
        showToast(`PICKED UP ${ev.label || 'ITEM'}`);
        updateHUD();
        return;
    }
    if (ev.kind === 'door') {
        SoundFX.playDoor();
        return;
    }
    if (ev.kind === 'slap') {
        SoundFX.playSlap();
        return;
    }
    if (ev.kind === 'elim' && local && ev.victimId === local.id) {
        NetSync.lastElimText = ev.self
            ? 'SELF-ELIMINATED'
            : `NEUTRALIZED BY ${ev.killerName || 'ENEMY'} (${(WEAPONS[ev.weapon] && WEAPONS[ev.weapon].short) || ev.label || 'WEAPON'})`;
        const killerEl = document.getElementById('respawn-killer');
        if (killerEl) killerEl.textContent = NetSync.lastElimText;
    }
}

function applyRemoteEvents(msg) {
    if (msg.roundId && Match.roundId && msg.roundId !== Match.roundId) return;
    const list = Array.isArray(msg.events) ? msg.events : [msg];
    list.forEach(raw => applyOneGuestEvent(sanitizeGameEvent(raw)));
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
            flushHostEvents();
            NetworkAdapter.broadcastUnreliable(buildSnapshot());
        }
    } else if (NetworkAdapter.role === 'guest' && Match.state === 'PLAYING') {
        const frame = collectLocalInputFrame();
        NetworkAdapter.sendToHostUnreliable(frame);
        recordLocalPrediction(frame.seq);
        interpolateGuestEntities();
    }
}

bindNetworkGameplay();
