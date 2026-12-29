// ============================================================================
// LOCAL PLAYER INPUT, POINTER LOCK, STANCES (SPRINT/CROUCH/JUMP)
// ============================================================================
const LocalInput = {
    keys: {},
    mouseDown: false,
    freeAim: false,
    crossX: 0,
    crossY: 0,
    pointerCaptured: false,
    usingVirtualLock: false,
    nativeLockBlocked: false,
    escCooldownUntil: 0,
    lockClickGuardUntil: 0,
    edgeTurn: 0
};

function updatePointerLockUI() {
    const frame = document.getElementById('n64-frame');
    const prompt = document.getElementById('pointer-lock-prompt');
    const title = document.getElementById('pointer-lock-title');
    const pill = document.getElementById('lock-indicator');

    if (Match.state !== 'PLAYING') {
        frame.classList.remove('pointer-locked');
        prompt.classList.add('hidden');
        return;
    }

    if (LocalInput.pointerCaptured) {
        frame.classList.add('pointer-locked');
        prompt.classList.add('hidden');
        pill.textContent = LocalInput.usingVirtualLock ? 'MOUSE: PREVIEW LOCK [ESC]' : 'MOUSE: LOCKED [ESC TO RELEASE]';
        pill.className = 'hidden sm:inline-block text-[11px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-600/60';
    } else {
        frame.classList.remove('pointer-locked');
        prompt.classList.remove('hidden');
        title.textContent = Date.now() < LocalInput.escCooldownUntil
            ? 'ESC COOLDOWN — CLICK TO LOCK MOUSE'
            : 'CLICK TO LOCK MOUSE';
        pill.textContent = 'MOUSE: UNLOCKED (CLICK TO LOCK)';
        pill.className = 'hidden sm:inline-block text-[11px] px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-amber-600/50';
    }
}

function nativePointerLocked() {
    return !!(renderer && renderer.domElement && document.pointerLockElement === renderer.domElement);
}

function enableVirtualLock() {
    LocalInput.usingVirtualLock = true;
    LocalInput.pointerCaptured = Match.state === 'PLAYING';
    LocalInput.lockClickGuardUntil = Date.now() + 220;
    updatePointerLockUI();
}

function engagePointerLock() {
    if (Match.state !== 'PLAYING') return;
    if (nativePointerLocked()) {
        LocalInput.usingVirtualLock = false;
        LocalInput.pointerCaptured = true;
        updatePointerLockUI();
        return;
    }
    if (LocalInput.usingVirtualLock && LocalInput.pointerCaptured) return;

    window.focus();
    const canvas = renderer && renderer.domElement;
    if (!canvas) return;

    if (!LocalInput.nativeLockBlocked && canvas.requestPointerLock) {
        try {
            const pending = canvas.requestPointerLock();
            if (pending && typeof pending.then === 'function') {
                pending.then(() => {
                    if (nativePointerLocked()) {
                        LocalInput.usingVirtualLock = false;
                        LocalInput.pointerCaptured = true;
                    }
                    updatePointerLockUI();
                }).catch((err) => {
                    if (err && err.name === 'SecurityError') {
                        LocalInput.nativeLockBlocked = true;
                        enableVirtualLock();
                        return;
                    }
                    LocalInput.pointerCaptured = false;
                    LocalInput.usingVirtualLock = false;
                    updatePointerLockUI();
                });
            }
            return;
        } catch (err) {
            if (err && err.name === 'SecurityError') {
                LocalInput.nativeLockBlocked = true;
            } else {
                LocalInput.pointerCaptured = false;
                updatePointerLockUI();
                return;
            }
        }
    }

    if (LocalInput.nativeLockBlocked || !canvas.requestPointerLock) enableVirtualLock();
    else updatePointerLockUI();
}

function releasePointerLock() {
    LocalInput.pointerCaptured = false;
    LocalInput.usingVirtualLock = false;
    LocalInput.mouseDown = false;
    LocalInput.freeAim = false;
    LocalInput.lockClickGuardUntil = 0;
    setFreeAimCrosshair(false);
    LocalInput.edgeTurn = 0;
    document.getElementById('edge-turn-left').classList.add('hidden');
    document.getElementById('edge-turn-right').classList.add('hidden');
    if (document.pointerLockElement && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch (e) {}
    }
    updatePointerLockUI();
}

function setupInputListeners() {
    document.addEventListener('pointerlockchange', () => {
        if (LocalInput.usingVirtualLock) return;
        const locked = nativePointerLocked();
        LocalInput.pointerCaptured = locked;
        if (locked) {
            LocalInput.usingVirtualLock = false;
            LocalInput.lockClickGuardUntil = Date.now() + 220;
        } else {
            LocalInput.mouseDown = false;
            LocalInput.freeAim = false;
            setFreeAimCrosshair(false);
        }
        updatePointerLockUI();
    });

    document.addEventListener('pointerlockerror', () => {
        if (LocalInput.usingVirtualLock) return;
        LocalInput.pointerCaptured = false;
        LocalInput.usingVirtualLock = false;
        updatePointerLockUI();
    });

    const frame = document.getElementById('n64-frame');
    frame.addEventListener('click', (e) => {
        if (Match.state !== 'PLAYING') return;
        if (e.target.closest('button')) return;
        SoundFX.init();
        if (!LocalInput.pointerCaptured) {
            e.preventDefault();
            engagePointerLock();
            LocalInput.lockClickGuardUntil = Date.now() + 220;
        }
    });

    frame.addEventListener('mousedown', (e) => {
        if (Match.state !== 'PLAYING' || !LocalInput.pointerCaptured) return;
        if (Date.now() < LocalInput.lockClickGuardUntil) return;
        if (e.target.closest('button')) return;
        if (e.button === 0) {
            LocalInput.mouseDown = true;
            fireLocalPlayer();
        } else if (e.button === 2) {
            LocalInput.freeAim = true;
            setFreeAimCrosshair(true);
        }
    });

    window.addEventListener('mouseup', (e) => {
        if (e.button === 0) LocalInput.mouseDown = false;
        if (e.button === 2) {
            LocalInput.freeAim = false;
            LocalInput.crossX = 0;
            LocalInput.crossY = 0;
            const ch = document.getElementById('hud-crosshair');
            ch.style.left = '50%';
            ch.style.top = '50%';
            setFreeAimCrosshair(false);
        }
    });

    frame.addEventListener('contextmenu', e => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
        if (Match.state !== 'PLAYING' || !LocalInput.pointerCaptured) return;
        const p = Match.localPlayer;
        if (!p || p.dead) return;

        const sens = (LocalInput.freeAim ? 0.0018 : 0.0024) * (LobbyConfig.lookSens || 1);
        if (LocalInput.freeAim) {
            LocalInput.crossX = Math.max(-140, Math.min(140, LocalInput.crossX + e.movementX * 0.75));
            LocalInput.crossY = Math.max(-105, Math.min(105, LocalInput.crossY + e.movementY * 0.75));
            const ch = document.getElementById('hud-crosshair');
            ch.style.left = `calc(50% + ${LocalInput.crossX}px)`;
            ch.style.top = `calc(50% + ${LocalInput.crossY}px)`;
        } else {
            p.yaw -= e.movementX * sens;
            p.pitch = Math.max(-1.25, Math.min(1.25, p.pitch - e.movementY * sens));
        }

        // Virtual-lock edge turning inside sandboxed iframes
        if (LocalInput.usingVirtualLock) {
            const rect = frame.getBoundingClientRect();
            const relX = (e.clientX - rect.left) / rect.width;
            if (relX < 0.14) LocalInput.edgeTurn = 1;
            else if (relX > 0.86) LocalInput.edgeTurn = -1;
            else LocalInput.edgeTurn = 0;
            document.getElementById('edge-turn-left').classList.toggle('hidden', LocalInput.edgeTurn !== 1);
            document.getElementById('edge-turn-right').classList.toggle('hidden', LocalInput.edgeTurn !== -1);
        }
    });

    window.addEventListener('keydown', (e) => {
        if (document.activeElement && document.activeElement.tagName === 'INPUT') return;

        if (e.code === 'Escape' || e.code === 'Backquote') {
            if (Match.state === 'PAUSED' || Match.watchOpen) {
                toggleWatchMenu();
            } else if (LocalInput.pointerCaptured) {
                LocalInput.escCooldownUntil = Date.now() + 900;
                releasePointerLock();
            }
            return;
        }

        if (e.code === 'Tab' || e.code === 'KeyP') {
            if (Match.state === 'PLAYING' || Match.state === 'PAUSED') {
                e.preventDefault();
                toggleWatchMenu();
            }
            return;
        }

        if (Match.state !== 'PLAYING') return;
        const p = Match.localPlayer;
        if (!p) return;

        if (p.dead && (e.code === 'Space' || e.code === 'Enter')) {
            e.preventDefault();
            requestLocalRespawn();
            return;
        }

        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
            e.preventDefault();
        }

        LocalInput.keys[e.code] = true;
        if (e.repeat) return;

        // Shift: Toggle Crouch
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
            p.isCrouching = !p.isCrouching;
            p.isSprinting = false;
            updateStanceHUD(p);
        }

        // Space: Jump
        if (e.code === 'Space' && p.grounded && !p.dead) {
            p.velY = JUMP_VELOCITY;
            p.grounded = false;
            p.isCrouching = false;
            updateStanceHUD(p);
            if (isHostedMatch() && !isHost()) noteLocalEdge('jump');
        }

        // Combat & Interaction Hotkeys
        if (e.code === 'KeyR') {
            startEntityReload(p);
            if (isHostedMatch() && !isHost()) noteLocalEdge('reload');
        }
        if (e.code === 'KeyG') {
            if (isHostedMatch() && !isHost()) noteLocalEdge('mine');
            else throwProximityMine(p);
        }
        if (e.code === 'KeyF') {
            if (isHostedMatch() && !isHost()) noteLocalEdge('door');
            else tryToggleNearestDoor(p);
        }
        if (e.code === 'KeyV') {
            if (isHostedMatch() && !isHost()) noteLocalEdge('slap');
            else trySlapAttack(p);
        }
        if (e.code === 'Digit1') switchLocalWeapon(1);
        if (e.code === 'Digit2') switchLocalWeapon(2);
        if (e.code === 'Digit3') switchLocalWeapon(3);
        if (e.code === 'Digit4') switchLocalWeapon(4);
        if (e.code === 'Digit5') switchLocalWeapon(5);
    });

    window.addEventListener('keyup', (e) => {
        LocalInput.keys[e.code] = false;
    });

    window.addEventListener('blur', () => {
        clearHeldLocalInput();
    });

    // Touch controls for mobile/tablet
    if ('ontouchstart' in window) {
        const tc = document.getElementById('touch-controls');
        tc.classList.remove('hidden');
        tc.classList.add('flex');
        tc.querySelectorAll('[data-touch]').forEach(btn => {
            const code = btn.getAttribute('data-touch');
            btn.addEventListener('touchstart', (e) => { e.preventDefault(); LocalInput.keys[code] = true; });
            btn.addEventListener('touchend', (e) => { e.preventDefault(); LocalInput.keys[code] = false; });
        });
        document.getElementById('touch-fire').addEventListener('touchstart', (e) => {
            e.preventDefault();
            LocalInput.mouseDown = true;
            fireLocalPlayer();
        });
        document.getElementById('touch-fire').addEventListener('touchend', (e) => {
            e.preventDefault();
            LocalInput.mouseDown = false;
        });
        document.getElementById('touch-mine').addEventListener('touchstart', (e) => {
            e.preventDefault();
            if (!Match.localPlayer) return;
            if (isHostedMatch() && !isHost()) noteLocalEdge('mine');
            else throwProximityMine(Match.localPlayer);
        });
        document.getElementById('touch-use').addEventListener('touchstart', (e) => {
            e.preventDefault();
            if (!Match.localPlayer) return;
            if (isHostedMatch() && !isHost()) noteLocalEdge('door');
            else tryToggleNearestDoor(Match.localPlayer);
        });
        document.getElementById('touch-swap').addEventListener('touchstart', (e) => {
            e.preventDefault();
            const p = Match.localPlayer;
            if (!p) return;
            const idx = (p.ownedWeapons.indexOf(p.activeWeapon) + 1) % p.ownedWeapons.length;
            switchLocalWeapon(WEAPONS[p.ownedWeapons[idx]].slot);
        });
    }
}

function showRespawnBanner(ent) {
    const banner = document.getElementById('respawn-banner');
    if (banner) banner.classList.remove('hidden');
    updateRespawnCountdown(ent || Match.localPlayer);
}

function updateRespawnCountdown(ent) {
    const el = document.getElementById('respawn-countdown');
    const btn = document.getElementById('btn-respawn');
    if (!el || !ent) return;
    if ((ent.lives || 0) <= 0) {
        el.textContent = 'OUT OF LIVES';
        if (btn) btn.classList.add('hidden');
        const hint = document.getElementById('respawn-hint');
        if (hint) hint.classList.add('hidden');
        return;
    }
    const hint = document.getElementById('respawn-hint');
    if (hint) hint.classList.remove('hidden');
    if (btn) btn.classList.remove('hidden');
    el.textContent = `AUTO RESPAWN IN ${Math.max(0, Math.ceil(ent.respawnTimer))}...`;
}

function requestLocalRespawn() {
    const p = Match.localPlayer;
    if (!p || !p.dead || Match.state !== 'PLAYING') return;
    if ((p.lives || 0) <= 0) return;
    if (isHostedMatch() && !isHost()) {
        noteLocalEdge('respawn');
        return;
    }
    respawnEntity(p);
}

function setFreeAimCrosshair(on) {
    const reticle = document.getElementById('crosshair-reticle');
    const dot = document.getElementById('cross-dot');
    if (reticle) reticle.classList.toggle('hidden', !on);
    if (dot) dot.classList.toggle('hidden', !on);
}

function angleDelta(from, to) {
    let d = to - from;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
}

function hasCombatLos(origin, aimPt, dist) {
    const dir = aimPt.clone().sub(origin);
    if (dir.lengthSq() < 0.0001) return true;
    dir.normalize();
    const losRay = new THREE.Raycaster(origin, dir, 0.15, Math.max(0.2, dist - 0.25));
    return !losRay.intersectObjects(arenaGroup.children, true).some(h => h.object.userData.blocksShots !== false);
}

function findAutoAimTarget(ent) {
    if (!LobbyConfig.autoAimEnabled || !ent) return null;
    const origin = new THREE.Vector3(ent.pos.x, ent.pos.y + ent.eyeHeight, ent.pos.z);
    const look = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(ent.pitch, ent.yaw, 0, 'YXZ'));
    let best = null;
    let bestScore = -1;
    Match.entities.forEach(other => {
        if (other.id === ent.id || other.dead) return;
        if (other.team === ent.team) return;
        const aimPt = new THREE.Vector3(other.pos.x, other.pos.y + (other.isCrouching ? 0.95 : 1.38), other.pos.z);
        const to = aimPt.clone().sub(origin);
        const dist = to.length();
        if (dist < 0.45 || dist > 42) return;
        to.normalize();
        const align = look.dot(to);
        if (align < 0.84) return;
        if (!hasCombatLos(origin, aimPt, dist)) return;
        const score = align - dist * 0.0025;
        if (score > bestScore) {
            bestScore = score;
            best = { other, aimPt, dist };
        }
    });
    return best;
}

function applyAutoAim(ent, dt) {
    const target = findAutoAimTarget(ent);
    if (!target) return;
    const dx = target.aimPt.x - ent.pos.x;
    const dy = target.aimPt.y - (ent.pos.y + ent.eyeHeight);
    const dz = target.aimPt.z - ent.pos.z;
    const desiredYaw = Math.atan2(-dx, -dz);
    const desiredPitch = Math.atan2(dy, Math.hypot(dx, dz));
    const pull = Math.min(1, dt * 7.2);
    ent.yaw += angleDelta(ent.yaw, desiredYaw) * pull;
    ent.pitch += (desiredPitch - ent.pitch) * pull;
    ent.pitch = Math.max(-1.25, Math.min(1.25, ent.pitch));
}

function getLocalAimAngles() {
    const p = Match.localPlayer;
    if (!p) return { yaw: 0, pitch: 0 };
    if (!LocalInput.freeAim) return { yaw: p.yaw, pitch: p.pitch };
    const rect = document.getElementById('n64-frame').getBoundingClientRect();
    const ndcX = (LocalInput.crossX / (rect.width / 2));
    const ndcY = -(LocalInput.crossY / (rect.height / 2));
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const dir = rc.ray.direction;
    return {
        yaw: Math.atan2(-dir.x, -dir.z),
        pitch: Math.atan2(dir.y, Math.hypot(dir.x, dir.z))
    };
}

function fireLocalPlayer() {
    const p = Match.localPlayer;
    if (!p || p.dead) return;
    let aimDir;
    if (LocalInput.freeAim) {
        const rect = document.getElementById('n64-frame').getBoundingClientRect();
        const ndcX = (LocalInput.crossX / (rect.width / 2));
        const ndcY = -(LocalInput.crossY / (rect.height / 2));
        const rc = new THREE.Raycaster();
        rc.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
        aimDir = rc.ray.direction.clone();
    } else {
        aimDir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(p.pitch, p.yaw, 0, 'YXZ')).normalize();
    }
    fireCombatantWeapon(p, aimDir);
    if (isHostedMatch() && !isHost()) noteLocalEdge('fire');
}

function applyCombatantMotion(ent, input, dt) {
    const fwd = new THREE.Vector3(-Math.sin(ent.yaw), 0, -Math.cos(ent.yaw));
    const right = new THREE.Vector3(Math.cos(ent.yaw), 0, -Math.sin(ent.yaw));
    const move = new THREE.Vector3();

    if (input.fwd) move.add(fwd);
    if (input.back) move.sub(fwd);
    if (input.left) move.sub(right);
    if (input.right) move.add(right);

    const moving = move.lengthSq() > 0.001;
    let speed = 4.85;
    if (ent.isCrouching) speed = 2.85;
    if (input.freeAim) speed *= 0.45;

    if (moving) {
        move.normalize();
        ent.pos.addScaledVector(move, speed * dt);
        ent.walkCycle += (ent.isCrouching ? 6 : 9) * dt;
        if (ent.isLocal && ent.grounded) {
            const step = Math.floor(ent.walkCycle / Math.PI);
            if (step !== ent.lastFootstep) {
                ent.lastFootstep = step;
                if (SoundFX.playFootstep) SoundFX.playFootstep(ent.isCrouching);
            }
        }
    }

    ent.velY -= 19.5 * dt;
    ent.pos.y += ent.velY * dt;
    resolveHorizontalCollisions(ent.pos, 0.52);

    const floorY = getArenaFloorHeight(ent.pos.x, ent.pos.z, ent.pos.y);
    if (ent.pos.y <= floorY) {
        ent.pos.y = floorY;
        ent.velY = 0;
        if (!ent.grounded) {
            ent.grounded = true;
            if (ent.isLocal) updateStanceHUD(ent);
        }
    } else {
        ent.grounded = false;
    }
    return moving;
}

function tryToggleNearestDoor(ent) {
    let best = null;
    let bestD = 4.2;
    blastDoors.forEach(d => {
        const dist = Math.hypot(ent.pos.x - d.x, ent.pos.z - d.z);
        if (dist < bestD) { bestD = dist; best = d; }
    });
    if (best) {
        best.isOpen = !best.isOpen;
        best.autoCloseTimer = best.isOpen ? 5.5 : 0;
        SoundFX.playDoor();
        if (typeof emitHostEvent === 'function') emitHostEvent({ kind: 'door' }, true);
    }
}

function updateStanceHUD(p) {
    const pill = document.getElementById('hud-stance-pill');
    if (!pill || !p) return;
    if (!p.grounded) {
        pill.textContent = 'STANCE: AIRBORNE';
        pill.className = 'n64-font text-sm sm:text-lg px-2.5 py-0.5 rounded bg-black/70 border border-amber-400/70 text-amber-300 tracking-wider';
    } else if (p.isCrouching) {
        pill.textContent = 'STANCE: CROUCHED';
        pill.className = 'n64-font text-sm sm:text-lg px-2.5 py-0.5 rounded bg-black/70 border border-sky-400/70 text-sky-300 tracking-wider';
    } else if (p.isSprinting) {
        pill.textContent = 'STANCE: SPRINTING';
        pill.className = 'n64-font text-sm sm:text-lg px-2.5 py-0.5 rounded bg-black/70 border border-emerald-400/70 text-emerald-300 tracking-wider';
    } else {
        pill.textContent = 'STANCE: STAND';
        pill.className = 'n64-font text-sm sm:text-lg px-2.5 py-0.5 rounded bg-black/70 border border-amber-500/40 text-amber-200 tracking-wider';
    }
}

function updateLocalPlayer(dt) {
    const p = Match.localPlayer;
    if (!p) return;

    if (p.fireCooldown > 0) p.fireCooldown -= dt;
    if (p.slapCooldown > 0) p.slapCooldown -= dt;
    if (p.reloadTimer > 0) {
        p.reloadTimer -= dt;
        if (p.reloadTimer <= 0) finishEntityReload(p);
    }

    if (p.dead) {
        if (isAuthoritativeSim()) p.respawnTimer -= dt;
        updateRespawnCountdown(p);
        if (p.respawnTimer <= 0 && (p.lives || 0) > 0 && isAuthoritativeSim()) respawnEntity(p);
        return;
    }

    if (LocalInput.usingVirtualLock && LocalInput.edgeTurn !== 0 && LocalInput.pointerCaptured) {
        p.yaw += LocalInput.edgeTurn * 2.1 * dt;
    }

    if (!LocalInput.freeAim) applyAutoAim(p, dt);

    // Automatic fire when holding LMB
    if (LocalInput.mouseDown && WEAPONS[p.activeWeapon].auto) {
        fireLocalPlayer();
    }

    const moving = applyCombatantMotion(p, {
        fwd: !!(LocalInput.keys['KeyW'] || LocalInput.keys['ArrowUp']),
        back: !!(LocalInput.keys['KeyS'] || LocalInput.keys['ArrowDown']),
        left: !!(LocalInput.keys['KeyA'] || LocalInput.keys['ArrowLeft']),
        right: !!(LocalInput.keys['KeyD'] || LocalInput.keys['ArrowRight']),
        freeAim: !!LocalInput.freeAim
    }, dt);

    // Smooth Crouch Eye-Height & Sprint FOV Kick
    const targetEye = p.isCrouching ? 1.02 : 1.62;
    p.eyeHeight = THREE.MathUtils.lerp(p.eyeHeight, targetEye, Math.min(1, dt * 12));

    const targetFov = LocalInput.freeAim ? 58 : 68;
    if (Math.abs(camera.fov - targetFov) > 0.08) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 10));
        camera.updateProjectionMatrix();
    }

    // Recoil recovery & Camera Horizon Lock (zero Z roll)
    Match.recoilPitch = Math.max(0, Match.recoilPitch - dt * 0.45);
    camera.position.set(p.pos.x, p.pos.y + p.eyeHeight, p.pos.z);
    camera.rotation.set(p.pitch + Match.recoilPitch, p.yaw, 0, 'YXZ');

    // Viewmodel Bob & Reload Dip
    const bobX = moving && p.grounded ? Math.cos(p.walkCycle * 0.5) * 0.016 : 0;
    const bobY = moving && p.grounded ? Math.sin(p.walkCycle) * 0.014 : 0;
    const reloadDip = p.reloadTimer > 0 ? -0.18 : 0;
    const dualHold = p.activeWeapon === 'zmg';
    const holdX = dualHold ? (LocalInput.freeAim ? 0.04 : 0.10) : (LocalInput.freeAim ? 0.10 : 0.24);
    weaponViewGroup.position.x = THREE.MathUtils.lerp(weaponViewGroup.position.x, holdX + bobX, 0.18);
    weaponViewGroup.position.y = THREE.MathUtils.lerp(weaponViewGroup.position.y, -0.22 + bobY + reloadDip, 0.18);
    weaponViewGroup.position.z = THREE.MathUtils.lerp(weaponViewGroup.position.z, -0.45 + Match.recoilPitch * 0.6, 0.22);

    if (Match.muzzleTimer > 0) {
        Match.muzzleTimer -= dt;
        if (Match.muzzleTimer <= 0) hideFirstPersonMuzzleFlashes();
    }

    // Blast Door Prompt
    let nearDoor = false;
    blastDoors.forEach(d => {
        if (Math.hypot(p.pos.x - d.x, p.pos.z - d.z) < 4.0) nearDoor = true;
    });
    document.getElementById('hud-center-prompt').classList.toggle('hidden', !nearDoor);
}
