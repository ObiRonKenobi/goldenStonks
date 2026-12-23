// ============================================================================
// HOST SNAPSHOTS, GUEST INPUT, PREDICTION & INTERPOLATION
// ============================================================================
const NetSync = {
    tick: 0,
    inputSeq: 0,
    snapAccum: 0,
    snapshots: [],
    guestInputs: {},
    pendingEdges: { jump: false, reload: false, mine: false, door: false, slap: false, weapon: 0, respawn: false },
    bound: false
};

function bindNetworkGameplay() {
    if (NetSync.bound) return;
    NetSync.bound = true;
    NetworkAdapter.on('game_message', ({ from, msg }) => handleGameMessage(from, msg));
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
    if (msg.t === NetMsg.HOST_LEFT) {
        NetworkAdapter.handleHostLeft();
        return;
    }
    if (msg.t === NetMsg.INPUT && NetworkAdapter.role === 'host') {
        const slot = LobbyConfig.slots.find(s => s.peerId === from);
        if (slot) NetSync.guestInputs[slot.idx] = msg;
        return;
    }
    if (msg.t === NetMsg.SNAPSHOT && NetworkAdapter.role === 'guest') {
        NetSync.snapshots.push({ recv: performance.now(), data: msg });
        if (NetSync.snapshots.length > 12) NetSync.snapshots.shift();
        applyGuestSnapshotWorld(msg);
    }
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
                ready: true
            };
        });
    }
    applyLocalSlotPerspective();
    syncLobbyControlsFromConfig();
    renderLobbySlots();
    const humans = humanSlotCount();
    setLobbyStatus(`JOINED ROOM ${NetworkAdapter.roomCode} // ${humans} HUMAN${humans === 1 ? '' : 'S'} // WAITING FOR HOST`);
}

function applyRemoteLaunch(msg) {
    applyLobbyConfigPayload(msg.config);
    if (Array.isArray(msg.slots)) {
        msg.slots.forEach((s, i) => {
            LobbyConfig.slots[i] = {
                idx: i,
                type: s.peerId && s.peerId === NetworkAdapter.peerId ? 'LOCAL' : (s.peerId ? 'REMOTE' : 'BOT'),
                peerId: s.peerId || null,
                charIdx: s.charIdx,
                team: s.team,
                ready: true
            };
        });
    }
    applyLocalSlotPerspective();
    launchMatch(true);
}

function collectLocalInputFrame() {
    const p = Match.localPlayer;
    const edges = NetSync.pendingEdges;
    const frame = {
        t: NetMsg.INPUT,
        seq: ++NetSync.inputSeq,
        yaw: p ? p.yaw : 0,
        pitch: p ? p.pitch : 0,
        fwd: !!(LocalInput.keys['KeyW'] || LocalInput.keys['ArrowUp']),
        back: !!(LocalInput.keys['KeyS'] || LocalInput.keys['ArrowDown']),
        left: !!(LocalInput.keys['KeyA'] || LocalInput.keys['ArrowLeft']),
        right: !!(LocalInput.keys['KeyD'] || LocalInput.keys['ArrowRight']),
        sprint: !!(p && p.isSprinting),
        crouch: !!(p && p.isCrouching),
        jump: edges.jump,
        fire: !!LocalInput.mouseDown,
        reload: edges.reload,
        mine: edges.mine,
        door: edges.door,
        weapon: edges.weapon,
        respawn: edges.respawn,
        slap: edges.slap,
        freeAim: !!LocalInput.freeAim,
        aimYaw: getLocalAimAngles().yaw,
        aimPitch: getLocalAimAngles().pitch
    };
    edges.jump = false;
    edges.reload = false;
    edges.mine = false;
    edges.door = false;
    edges.slap = false;
    edges.weapon = 0;
    edges.respawn = false;
    return frame;
}

function noteLocalEdge(kind, value) {
    if (kind === 'weapon') NetSync.pendingEdges.weapon = value;
    else NetSync.pendingEdges[kind] = true;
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
        if (ent.dead) {
            ent.respawnTimer -= dt;
            const deadInput = NetSync.guestInputs[ent.slotIndex];
            if ((ent.lives || 0) > 0 && ((deadInput && deadInput.respawn) || ent.respawnTimer <= 0)) {
                if (deadInput) deadInput.respawn = false;
                respawnEntity(ent);
            } else {
                poseCombatantMesh(ent, dt);
            }
            return;
        }
        const input = NetSync.guestInputs[ent.slotIndex];
        if (!input) {
            poseCombatantMesh(ent, dt);
            return;
        }
        ent.yaw = input.yaw;
        ent.pitch = input.pitch;
        ent.isSprinting = !!input.sprint;
        ent.isCrouching = !!input.crouch;
        if (input.jump && ent.grounded) {
            ent.velY = 5.15;
            ent.grounded = false;
            ent.isCrouching = false;
            input.jump = false;
        }
        if (input.weapon) {
            const wDef = Object.values(WEAPONS).find(w => w.slot === input.weapon);
            if (wDef && ent.ownedWeapons.includes(wDef.id)) ent.activeWeapon = wDef.id;
            input.weapon = 0;
        }
        if (input.reload) {
            startEntityReload(ent);
            input.reload = false;
        }
        if (input.mine) {
            throwProximityMine(ent);
            input.mine = false;
        }
        if (input.door) {
            tryToggleNearestDoor(ent);
            input.door = false;
        }
        if (input.slap) {
            trySlapAttack(ent);
            input.slap = false;
        }
        ent.freeAiming = !!input.freeAim;
        if (!input.freeAim) applyAutoAim(ent, dt);
        applyCombatantMotion(ent, input, dt);
        if (input.fire) {
            const aimYaw = input.freeAim && input.aimYaw != null ? input.aimYaw : ent.yaw;
            const aimPitch = input.freeAim && input.aimPitch != null ? input.aimPitch : ent.pitch;
            const aimDir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(aimPitch, aimYaw, 0, 'YXZ')).normalize();
            fireCombatantWeapon(ent, aimDir);
        }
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

function buildSnapshot() {
    return {
        t: NetMsg.SNAPSHOT,
        tick: ++NetSync.tick,
        elapsed: Match.elapsed,
        wave: Match.wave,
        scores: { GOLD: Match.teamScores.GOLD, RED: Match.teamScores.RED },
        aureateCarrierId: Match.aureateCarrierId,
        state: Match.state,
        winnerHint: null,
        entities: Match.entities.map(e => ({
            id: e.id,
            x: e.pos.x, y: e.pos.y, z: e.pos.z,
            yaw: e.yaw, pitch: e.pitch,
            health: e.health, armor: e.armor,
            dead: e.dead, crouch: e.isCrouching,
            respawnTimer: e.respawnTimer,
            lives: e.lives,
            weapon: e.activeWeapon,
            mag: e.ammo[e.activeWeapon] ? e.ammo[e.activeWeapon].mag : 0,
            reserve: e.ammo[e.activeWeapon] ? e.ammo[e.activeWeapon].reserve : 0,
            mines: e.mines,
            kills: e.kills, deaths: e.deaths, headshots: e.headshots,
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

    snap.entities.forEach(se => {
        let ent = Match.entities.find(e => e.id === se.id);
        if (!ent && se.wave) ent = spawnGuestWaveEnemy(se);
        if (!ent) return;
        ent.health = se.health;
        ent.armor = se.armor;
        ent.dead = se.dead;
        if (se.respawnTimer != null) ent.respawnTimer = se.respawnTimer;
        if (se.lives != null) ent.lives = se.lives;
        ent.kills = se.kills;
        ent.deaths = se.deaths;
        ent.headshots = se.headshots;
        ent.activeWeapon = se.weapon;
        ent.mines = se.mines;
        ent.isCrouching = se.crouch;
        if (ent.ammo[se.weapon]) {
            ent.ammo[se.weapon].mag = se.mag;
            ent.ammo[se.weapon].reserve = se.reserve;
        }
        if (ent.isLocal) {
            reconcileLocalFromSnapshot(ent, se);
            updateHUD();
        }
    });

    if (snap.state === 'DEBRIEF' && Match.state === 'PLAYING') {
        checkMatchVictory();
    }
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

function reconcileLocalFromSnapshot(ent, se) {
    const dx = se.x - ent.pos.x;
    const dy = se.y - ent.pos.y;
    const dz = se.z - ent.pos.z;
    const err = Math.hypot(dx, dy, dz);
    if (se.dead && !ent.dead) {
        ent.dead = true;
        ent.health = 0;
        if (se.respawnTimer != null) ent.respawnTimer = se.respawnTimer;
        if (se.lives != null) ent.lives = se.lives;
        document.getElementById('respawn-killer').textContent = 'WAITING TO RESPAWN';
        showRespawnBanner(ent);
        releasePointerLock();
    }
    if (se.dead && ent.dead) updateRespawnCountdown(ent);
    if (!se.dead && ent.dead) {
        ent.dead = false;
        ent.pos.set(se.x, se.y, se.z);
        document.getElementById('crimson-wipe').classList.remove('active');
        document.getElementById('respawn-banner').classList.add('hidden');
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
    if (!isHostedMatch() || Match.state !== 'PLAYING') return;
    if (NetworkAdapter.role === 'host') {
        NetSync.snapAccum += dt;
        if (NetSync.snapAccum >= 0.055) {
            NetSync.snapAccum = 0;
            NetworkAdapter.broadcastUnreliable(buildSnapshot());
        }
    } else if (NetworkAdapter.role === 'guest') {
        NetworkAdapter.sendToHostUnreliable(collectLocalInputFrame());
        interpolateGuestEntities();
    }
}

bindNetworkGameplay();
