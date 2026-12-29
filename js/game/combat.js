// ============================================================================
// COMBAT: WEAPONS, HEAD/BODY/LIMB DAMAGE, RELOAD & PROXIMITY MINES
// ============================================================================
function startEntityReload(ent) {
    const wDef = WEAPONS[ent.activeWeapon];
    const st = ent.ammo[ent.activeWeapon];
    if (!wDef || !st || ent.reloadTimer > 0) return;
    if (st.mag >= wDef.magSize || st.reserve <= 0) return;

    ent.reloadTimer = wDef.reloadTime;
    if (ent.isLocal) {
        SoundFX.playReload(wDef.sound);
        showToast(`RELOADING ${wDef.short}...`);
    }
}

function finishEntityReload(ent) {
    const wDef = WEAPONS[ent.activeWeapon];
    const st = ent.ammo[ent.activeWeapon];
    if (!wDef || !st) return;
    const needed = wDef.magSize - st.mag;
    const load = Math.min(needed, st.reserve);
    st.mag += load;
    st.reserve -= load;
    if (ent.isLocal) updateHUD();
}

function switchLocalWeapon(slotNum) {
    const p = Match.localPlayer;
    if (!p || p.dead) return;
    const wDef = Object.values(WEAPONS).find(w => w.slot === slotNum);
    if (!wDef || !p.ownedWeapons.includes(wDef.id)) return;
    if (p.activeWeapon === wDef.id) return;
    p.activeWeapon = wDef.id;
    p.reloadTimer = 0;
    updateFirstPersonWeaponVisual(wDef.id);
    SoundFX.playWeaponSwap();
    updateHUD();
    if (typeof notePendingWeapon === 'function') notePendingWeapon(wDef.id);
    if (isHostedMatch() && !isHost()) noteLocalEdge('weapon', slotNum);
}

function botSpreadMultiplier() {
    if (LobbyConfig.botSkill === 0) return 4.6;
    if (LobbyConfig.botSkill === 2) return 1.35;
    return 2.5;
}

function botFirstShotDelay() {
    if (LobbyConfig.botSkill === 0) return 0.88;
    if (LobbyConfig.botSkill === 2) return 0.22;
    return 0.48;
}

function botShotInterval() {
    if (LobbyConfig.botSkill === 0) return 0.74;
    if (LobbyConfig.botSkill === 2) return 0.16;
    return 0.36;
}

function fireCombatantWeapon(shooter, aimDir) {
    if (shooter.dead || shooter.fireCooldown > 0 || shooter.reloadTimer > 0) return;
    const wDef = WEAPONS[shooter.activeWeapon];
    const st = shooter.ammo[shooter.activeWeapon];
    if (!wDef || !st) return;
    if (!isAuthoritativeSim()) {
        fireCosmeticShot(shooter, aimDir, wDef, st);
        return;
    }

    if (st.mag <= 0) {
        if (st.reserve > 0) startEntityReload(shooter);
        return;
    }

    const isDual = !!wDef.dual;
    const rounds = isDual ? Math.min(wDef.ammoPerShot || 2, st.mag) : 1;
    st.mag -= rounds;
    shooter.shotsFired += rounds;
    shooter.fireCooldown = wDef.fireRate;

    // Accuracy tightens when crouched or Free-Aiming
    let spread = wDef.spread;
    if (shooter.isCrouching) spread *= 0.62;
    if ((shooter.isLocal && LocalInput.freeAim) || shooter.freeAiming) spread *= 0.55;
    if (shooter.isBot) spread *= botSpreadMultiplier();

    const origin = new THREE.Vector3(shooter.pos.x, shooter.pos.y + shooter.eyeHeight, shooter.pos.z);

    if (shooter.isLocal) {
        SoundFX.playShoot(wDef.sound, 1.15, 0.0, 0.0);
        if (rounds > 1) SoundFX.playShoot(wDef.sound, 1.05, 0.0, 0.0);
        Match.recoilPitch = Math.min(0.14, Match.recoilPitch + (wDef.id === 'magnum' ? 0.08 : (isDual ? 0.03 : 0.025)));
        Match.muzzleTimer = 0.045;
        showFirstPersonMuzzleFlashes(isDual, rounds);
        updateHUD();
    } else if (Match.localPlayer) {
        const lp = Match.localPlayer;
        const dToP = shooter.pos.distanceTo(lp.pos);
        if (dToP < 48) {
            // Inverse-distance falloff: nearby enemies are loud & sharp, distant players are quieter & muffled
            const distVol = 1 / (1 + Math.pow(dToP / 7.5, 1.85));
            const distMuffle = Math.min(1, dToP / 36);
            const rightX = Math.cos(lp.yaw);
            const rightZ = -Math.sin(lp.yaw);
            const dx = shooter.pos.x - lp.pos.x;
            const dz = shooter.pos.z - lp.pos.z;
            const pan = dToP > 0.1 ? Math.max(-0.85, Math.min(0.85, (dx * rightX + dz * rightZ) / dToP)) : 0;
            SoundFX.playShoot(wDef.sound, Math.max(0.06, distVol * 0.92), distMuffle, pan);
            if (rounds > 1) SoundFX.playShoot(wDef.sound, Math.max(0.05, distVol * 0.82), distMuffle, pan);
        }
    }

    resolveHitscanShot(shooter, origin, aimDir, wDef, spread, isDual ? 0.045 : 0);
    if (rounds > 1) {
        resolveHitscanShot(shooter, origin, aimDir, wDef, spread, -0.045);
    }

    if (typeof emitHostEvent === 'function') {
        emitHostEvent({
            kind: 'shot',
            shooterId: shooter.id,
            weapon: shooter.activeWeapon,
            dual: isDual,
            rounds,
            x: origin.x, y: origin.y, z: origin.z,
            dx: aimDir.x, dy: aimDir.y, dz: aimDir.z
        }, false);
    }

    if (st.mag === 0 && st.reserve > 0) {
        startEntityReload(shooter);
    }
}

function fireCosmeticShot(shooter, aimDir, wDef, st) {
    if (st.mag <= 0) {
        if (st.reserve > 0) startEntityReload(shooter);
        return;
    }
    const isDual = !!wDef.dual;
    const rounds = isDual ? Math.min(wDef.ammoPerShot || 2, st.mag) : 1;
    st.mag -= rounds;
    shooter.fireCooldown = wDef.fireRate;
    const origin = new THREE.Vector3(shooter.pos.x, shooter.pos.y + shooter.eyeHeight, shooter.pos.z);
    if (shooter.isLocal) {
        SoundFX.playShoot(wDef.sound, 1.15, 0.0, 0.0);
        if (rounds > 1) SoundFX.playShoot(wDef.sound, 1.05, 0.0, 0.0);
        Match.recoilPitch = Math.min(0.14, Match.recoilPitch + (wDef.id === 'magnum' ? 0.08 : (isDual ? 0.03 : 0.025)));
        Match.muzzleTimer = 0.045;
        showFirstPersonMuzzleFlashes(isDual, rounds);
        updateHUD();
    }
    const dir = aimDir.clone().normalize();
    spawnTracer(origin.clone().addScaledVector(dir, 0.55), origin.clone().addScaledVector(dir, wDef.range), wDef.id === 'aureate' ? 0xffd700 : 0xffe49e);
}

function resolveHitscanShot(shooter, origin, aimDir, wDef, spread, yawOffset) {
    const dir = aimDir.clone();
    if (yawOffset) {
        const right = new THREE.Vector3(Math.cos(shooter.yaw), 0, -Math.sin(shooter.yaw));
        dir.addScaledVector(right, yawOffset);
    }
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();

    const shotOrigin = origin.clone();
    if (yawOffset) {
        const right = new THREE.Vector3(Math.cos(shooter.yaw), 0, -Math.sin(shooter.yaw));
        shotOrigin.addScaledVector(right, yawOffset * 2.4);
    }

    // Build raycast targets (arena geometry, enemy operatives, and active proximity mines)
    const ray = new THREE.Raycaster(shotOrigin, dir, 0.1, wDef.range);
    const targets = [arenaGroup];
    Match.entities.forEach(e => {
        if (e.id !== shooter.id && !e.dead && e.mesh) targets.push(e.mesh);
    });
    activeMines.forEach(m => {
        if (!m.exploded && m.mesh) targets.push(m.mesh);
    });

    const hits = ray.intersectObjects(targets, true).filter(h => h.object.userData.blocksShots !== false);
    let endPoint = shotOrigin.clone().addScaledVector(dir, wDef.range);
    let hitLocalPlayer = false;
    let localHitDist = Infinity;
    let localZone = 'BODY';

    // Check incoming enemy fire against the local player's bounding box (with crouch + hit zones)
    if (!shooter.isLocal && Match.localPlayer && !Match.localPlayer.dead) {
        const lp = Match.localPlayer;
        const pHeight = lp.isCrouching ? 1.25 : 1.85;
        const pBox = new THREE.Box3(
            new THREE.Vector3(lp.pos.x - 0.42, lp.pos.y, lp.pos.z - 0.42),
            new THREE.Vector3(lp.pos.x + 0.42, lp.pos.y + pHeight, lp.pos.z + 0.42)
        );
        const hitPt = new THREE.Vector3();
        if (ray.ray.intersectBox(pBox, hitPt)) {
            const d = shotOrigin.distanceTo(hitPt);
            if (d <= wDef.range) {
                hitLocalPlayer = true;
                localHitDist = d;
                const relY = hitPt.y - lp.pos.y;
                if (relY >= pHeight - 0.38) localZone = 'HEAD';
                else if (relY <= 0.65) localZone = 'LIMB';
                else localZone = 'BODY';
            }
        }
    }

    let firstHit = hits.length > 0 ? hits[0] : null;
    if (hitLocalPlayer && (!firstHit || localHitDist < firstHit.distance)) {
        endPoint = shotOrigin.clone().addScaledVector(dir, localHitDist);
        applyBulletDamage(shooter, Match.localPlayer, wDef, localZone);
    } else if (firstHit) {
        endPoint = firstHit.point.clone();
        const ud = firstHit.object.userData || {};
        if (ud.mineRef) {
            if (isMineEnemy(ud.mineRef, shooter)) detonateMine(ud.mineRef, shooter);
            else spawnImpactDecal(firstHit.point, firstHit.face ? firstHit.face.normal : new THREE.Vector3(0, 1, 0));
        } else if (ud.entityId) {
            const victim = Match.entities.find(e => e.id === ud.entityId);
            if (victim && !victim.dead) {
                applyBulletDamage(shooter, victim, wDef, ud.hitZone || 'BODY');
            }
        } else {
            spawnImpactDecal(firstHit.point, firstHit.face ? firstHit.face.normal : new THREE.Vector3(0, 1, 0));
        }
    }

    spawnTracer(shotOrigin.clone().addScaledVector(dir, 0.55), endPoint, wDef.id === 'aureate' ? 0xffd700 : 0xffe49e);
}

// Headshots (3.1x) > Torso (1.0x) > Limbs (0.45x)
function applyBulletDamage(attacker, victim, wDef, zone = 'BODY') {
    if (victim.dead) return;
    // Prevent friendly fire in team/co-op modes
    if (attacker.id !== victim.id && attacker.team === victim.team) return;

    attacker.shotsHit++;

    const isInstantKill = LobbyConfig.licenseToKill || wDef.oneShot;
    let dmg = wDef.damage;
    let armorSplit = 0.65;

    if (zone === 'HEAD') {
        dmg *= 3.1;
        armorSplit = 0.35; // Headshots punch through body armor
    } else if (zone === 'LIMB') {
        dmg *= 0.45;
        armorSplit = 0.80; // Grazing limbs deals minimal damage
    }

    if (isInstantKill) {
        victim.armor = 0;
        victim.health = 0;
    } else {
        if (victim.armor > 0) {
            const absorbed = Math.min(victim.armor, dmg * armorSplit);
            victim.armor = Math.max(0, victim.armor - absorbed);
            victim.health = Math.max(0, victim.health - (dmg - absorbed));
        } else {
            victim.health = Math.max(0, victim.health - dmg);
        }
    }

    victim.flinchTimer = 0.22;

    if (attacker.isLocal) {
        SoundFX.playHit(zone);
        flashHitMarker(zone);
    } else if (typeof emitHostEvent === 'function') {
        emitHostEvent({ kind: 'hit', shooterId: attacker.id, zone }, true);
    }
    if (victim.isLocal) {
        flashScreen('rgba(210, 20, 20, 0.36)');
        updateHUD();
    } else if (typeof emitHostEvent === 'function') {
        emitHostEvent({ kind: 'damage', victimId: victim.id }, true);
    }

    if (victim.health <= 0) {
        handleElimination(attacker, victim, wDef.short, zone === 'HEAD');
    }
}

function trySlapAttack(attacker) {
    if (!attacker || attacker.dead || attacker.slapCooldown > 0) return;
    attacker.slapCooldown = 0.55;
    if (attacker.isLocal || (typeof isHostedMatch === 'function' && isHostedMatch() && isHost())) SoundFX.playSlap();

    const origin = new THREE.Vector3(attacker.pos.x, attacker.pos.y + attacker.eyeHeight, attacker.pos.z);
    const look = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(attacker.pitch, attacker.yaw, 0, 'YXZ'));
    let best = null;
    let bestDist = 1.9;
    Match.entities.forEach(other => {
        if (other.id === attacker.id || other.dead) return;
        if (other.team === attacker.team) return;
        const dist = attacker.pos.distanceTo(other.pos);
        if (dist > bestDist) return;
        const to = new THREE.Vector3(other.pos.x - attacker.pos.x, 0, other.pos.z - attacker.pos.z).normalize();
        if (look.dot(to) < 0.35) return;
        bestDist = dist;
        best = other;
    });
    if (typeof emitHostEvent === 'function') {
        emitHostEvent({ kind: 'slap', attackerId: attacker.id }, true);
    }
    if (!best) return;
    if (attacker.isLocal) {
        flashHitMarker('BODY');
        SoundFX.playHit('BODY');
    }
    applyBulletDamage(attacker, best, { damage: 34, oneShot: false, short: 'SLAP' }, 'BODY');
}

function handleElimination(killer, victim, weaponLabel, isHeadshot) {
    if (victim.dead) return;
    victim.dead = true;
    victim.deaths++;
    if (typeof victim.lives === 'number') victim.lives = Math.max(0, victim.lives - 1);
    victim.respawnTimer = (victim.lives <= 0) ? 999 : respawnDelayFor(victim);

    if (victim.mesh) {
        victim.mesh.rotation.x = -Math.PI * 0.48;
        victim.mesh.position.y = victim.pos.y + 0.2;
    }

    // Drop Aureate Gun back to catwalk if carrier dies
    if (Match.aureateCarrierId === victim.id) {
        Match.aureateCarrierId = null;
        const ap = pickups.find(p => p.isAureate);
        if (ap) {
            ap.active = true;
            ap.mesh.visible = true;
            ap.respawnTimer = 0;
        }
        addKillFeed('THE AUREATE GUN RETURNED TO CATWALK!', '#facc15');
    }

    const enemyKill = killer && killer.id !== victim.id && killer.team !== victim.team;
    if (enemyKill) {
        killer.kills++;
        if (isHeadshot) killer.headshots++;
        if (LobbyConfig.mode === 'squad_versus' || LobbyConfig.mode === 'coop_survival') {
            if (killer.team === 'GOLD') Match.teamScores.GOLD++;
            else if (killer.team === 'RED') Match.teamScores.RED++;
        }
        const hsTag = isHeadshot ? ' [HEADSHOT]' : '';
        addKillFeed(`${killer.shortName} [${weaponLabel}] ${victim.shortName}${hsTag}`, killer.isLocal ? '#4ade80' : '#fbbf24');
    } else if (killer && killer.id !== victim.id) {
        addKillFeed(`${killer.shortName} [${weaponLabel}] ${victim.shortName}`, '#f87171');
    } else {
        addKillFeed(`${victim.shortName} SELF-ELIMINATED`, '#f87171');
    }

    if (typeof emitHostEvent === 'function') {
        emitHostEvent({
            kind: 'elim',
            victimId: victim.id,
            killerName: killer && killer.id !== victim.id ? killer.shortName : '',
            weapon: killer ? killer.activeWeapon : 's9',
            label: weaponLabel,
            self: !killer || killer.id === victim.id
        }, true);
    }

    if (victim.isLocal) {
        SoundFX.playEliminated();
        document.getElementById('crimson-wipe').classList.add('active');
        document.getElementById('respawn-killer').textContent = killer && killer.id !== victim.id
            ? `NEUTRALIZED BY ${killer.shortName} (${weaponLabel})`
            : 'SELF-ELIMINATED';
        showRespawnBanner(victim);
        releasePointerLock();
    }

    updateHUD();
    checkMatchVictory();
}

// Throw Tactical Proximity Mine ([G] Key)
function throwProximityMine(owner) {
    if (owner.dead || owner.mines <= 0) return;
    owner.mines--;
    SoundFX.playMineArm();

    const dir = new THREE.Vector3(
        -Math.sin(owner.yaw) * Math.cos(owner.pitch),
        Math.sin(owner.pitch),
        -Math.cos(owner.yaw) * Math.cos(owner.pitch)
    );
    const px = owner.pos.x + dir.x * 1.45;
    const pz = owner.pos.z + dir.z * 1.45;
    const placePos = new THREE.Vector3(px, getArenaFloorHeight(px, pz, owner.pos.y) + 0.06, pz);

    const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.28, 0.10, 10),
        new THREE.MeshLambertMaterial({ color: 0x384634 })
    );
    disc.position.copy(placePos);

    const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.05, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xff2222 })
    );
    led.position.y = 0.07;
    disc.add(led);

    dynamicGroup.add(disc);
    const mineObj = {
        mesh: disc, led, pos: placePos, ownerId: owner.id, team: owner.team, armTimer: 1.1, exploded: false
    };
    disc.userData = { mineRef: mineObj };
    activeMines.push(mineObj);

    if (owner.isLocal) {
        showToast('PROXIMITY MINE ARMED');
        updateHUD();
    }
}

function isMineEnemy(mine, ent) {
    if (!mine || !ent || ent.dead) return false;
    if (ent.id === mine.ownerId) return false;
    return ent.team !== mine.team;
}

function detonateMine(mine, triggerAttacker = null) {
    if (mine.exploded) return;
    mine.exploded = true;
    dynamicGroup.remove(mine.mesh);
    SoundFX.playExplosion();

    // Explosion fireball visual
    const boom = new THREE.Mesh(
        new THREE.SphereGeometry(2.6, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xff7b24, transparent: true, opacity: 0.78 })
    );
    boom.position.copy(mine.pos);
    dynamicGroup.add(boom);
    bulletsFX.push({ mesh: boom, life: 0.26, grow: true });
    if (typeof emitHostEvent === 'function') {
        emitHostEvent({ kind: 'explode', x: mine.pos.x, y: mine.pos.y, z: mine.pos.z }, true);
    }

    const owner = Match.entities.find(e => e.id === mine.ownerId) || triggerAttacker || null;
    Match.deferVictory = true;
    Match.entities.forEach(ent => {
        if (ent.dead) return;
        const dist = ent.pos.distanceTo(mine.pos);
        if (dist < 4.8) {
            if (LobbyConfig.licenseToKill) {
                ent.armor = 0;
                ent.health = 0;
            } else {
                const dmg = Math.round((1 - dist / 4.8) * 145);
                if (ent.armor > 0) {
                    const ab = Math.min(ent.armor, dmg * 0.5);
                    ent.armor = Math.max(0, ent.armor - ab);
                    ent.health = Math.max(0, ent.health - (dmg - ab));
                } else {
                    ent.health = Math.max(0, ent.health - dmg);
                }
            }
            if (ent.isLocal) {
                flashScreen('rgba(255, 110, 20, 0.45)');
                updateHUD();
            }
            if (ent.health <= 0) {
                handleElimination(owner, ent, 'PROX MINE', false);
            }
        }
    });
    Match.deferVictory = false;
    if (Match.pendingVictory) {
        Match.pendingVictory = false;
        checkMatchVictory();
    }
}

function spawnTracer(start, end, colorHex) {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.75 }));
    dynamicGroup.add(line);
    bulletsFX.push({ mesh: line, life: 0.065 });
}

function spawnImpactDecal(point, normal) {
    const color = LobbyConfig.paintballMode
        ? [0xff3366, 0x33ddff, 0xffee33, 0x55ff55][Math.floor(Math.random() * 4)]
        : 0x16181c;
    const decal = new THREE.Mesh(
        new THREE.BoxGeometry(LobbyConfig.paintballMode ? 0.26 : 0.12, LobbyConfig.paintballMode ? 0.26 : 0.12, 0.03),
        new THREE.MeshBasicMaterial({ color })
    );
    decal.position.copy(point).addScaledVector(normal, 0.03);
    decal.lookAt(point.clone().add(normal));
    dynamicGroup.add(decal);
    decalsFX.push({ mesh: decal, life: 12 });
    if (decalsFX.length > 40) {
        const old = decalsFX.shift();
        dynamicGroup.remove(old.mesh);
    }
}
