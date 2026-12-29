// ============================================================================
// DOORS, PICKUPS, MINES, EFFECTS & SURVIVAL WAVES
// ============================================================================
function updateWorldSystems(dt) {
    const authoritative = isAuthoritativeSim();
    // Animate Blast Doors
    blastDoors.forEach(d => {
        if (d.isOpen && d.autoCloseTimer > 0) {
            d.autoCloseTimer -= dt;
            if (d.autoCloseTimer <= 0) d.isOpen = false;
        }
        const target = d.isOpen ? 1 : 0;
        d.openAmount = THREE.MathUtils.lerp(d.openAmount, target, Math.min(1, dt * 4.5));
        d.mesh.position.y = d.baseY + d.openAmount * 3.85;
        d.mesh.userData.blocksShots = d.openAmount < 0.72;
    });

    // Animate & Collect Pickups
    pickups.forEach(pk => {
        if (!pk.active) {
            if (!authoritative) return;
            pk.respawnTimer -= dt;
            if (pk.respawnTimer <= 0 && (!pk.isAureate || !Match.aureateCarrierId)) {
                pk.active = true;
                pk.mesh.visible = true;
            }
            return;
        }
        pk.itemMesh.rotation.y += dt * 1.9;
        pk.itemMesh.position.y = Math.sin(Match.elapsed * 3.2) * 0.10;

        if (!authoritative) return;
        for (let i = 0; i < Match.entities.length; i++) {
            const ent = Match.entities[i];
            if (ent.dead) continue;
            if (Math.hypot(ent.pos.x - pk.pos.x, ent.pos.z - pk.pos.z) < 1.25 && Math.abs(ent.pos.y - (pk.pos.y - 0.5)) < 1.4) {
                let taken = false;
                if (pk.type === 'armor' && ent.armor < 100 && !LobbyConfig.licenseToKill) {
                    ent.armor = Math.min(100, ent.armor + 50);
                    taken = true;
                } else if (pk.type === 'mines' && ent.mines < 5) {
                    ent.mines = Math.min(5, ent.mines + 2);
                    taken = true;
                } else if (pk.type === 'ammo') {
                    Object.values(WEAPONS).forEach(w => {
                        if (ent.ammo[w.id]) ent.ammo[w.id].reserve = Math.min(w.maxReserve, ent.ammo[w.id].reserve + w.magSize * 2);
                    });
                    taken = true;
                } else if (pk.type === 'weapon' && !ent.isWaveEnemy) {
                    if (!ent.ownedWeapons.includes(pk.weaponId)) ent.ownedWeapons.push(pk.weaponId);
                    const w = WEAPONS[pk.weaponId];
                    ent.ammo[pk.weaponId].reserve = Math.min(w.maxReserve, ent.ammo[pk.weaponId].reserve + w.magSize * 2);
                    ent.activeWeapon = pk.weaponId;
                    if (pk.isAureate) Match.aureateCarrierId = ent.id;
                    if (ent.isLocal) updateFirstPersonWeaponVisual(pk.weaponId);
                    taken = true;
                }
                if (taken) {
                    pk.active = false;
                    pk.mesh.visible = false;
                    pk.respawnTimer = pk.isAureate ? 999 : 22;
                    if (ent.isLocal) {
                        SoundFX.playPickup(!!pk.isAureate);
                        flashScreen(pk.isAureate ? 'rgba(255,215,0,0.28)' : 'rgba(52,211,153,0.18)');
                        showToast(`PICKED UP ${pk.label}`);
                        updateHUD();
                    } else if (typeof emitHostEvent === 'function') {
                        emitHostEvent({
                            kind: 'pickup',
                            entityId: ent.id,
                            label: pk.label,
                            aureate: !!pk.isAureate
                        }, true);
                    }
                    break;
                }
            }
        }
    });

    // Update Proximity Mines
    for (let i = activeMines.length - 1; i >= 0; i--) {
        const m = activeMines[i];
        if (m.exploded) { activeMines.splice(i, 1); continue; }
        m.led.visible = Math.floor(Match.elapsed * 6) % 2 === 0;
        if (m.armTimer > 0) { m.armTimer -= dt; continue; }
        if (!authoritative) continue;

        for (let j = 0; j < Match.entities.length; j++) {
            const ent = Match.entities[j];
            if (ent.dead) continue;
            if (!isMineEnemy(m, ent)) continue;
            if (ent.pos.distanceTo(m.pos) < 2.2) {
                detonateMine(m, ent);
                break;
            }
        }
    }

    // Update Tracers & Fireballs
    for (let i = bulletsFX.length - 1; i >= 0; i--) {
        const fx = bulletsFX[i];
        fx.life -= dt;
        if (fx.grow) fx.mesh.scale.addScalar(dt * 3.5);
        if (fx.life <= 0) {
            dynamicGroup.remove(fx.mesh);
            bulletsFX.splice(i, 1);
        }
    }

    // Co-Op Survival Wave Spawner
    if (authoritative && LobbyConfig.mode === 'coop_survival') {
        const aliveEnemies = Match.entities.filter(e => e.isWaveEnemy && !e.dead).length;
        if (aliveEnemies === 0) {
            spawnSurvivalWave(Match.wave);
            Match.wave++;
        }
    }
}

function spawnSurvivalWave(waveNum) {
    // Clean old dead wave enemies
    Match.entities = Match.entities.filter(e => {
        if (e.isWaveEnemy && e.dead) {
            if (e.mesh) dynamicGroup.remove(e.mesh);
            return false;
        }
        return true;
    });

    const count = Math.min(6, 2 + waveNum);
    showToast(`SYNDICATE WAVE ${waveNum} INCOMING!`);
    for (let i = 0; i < count; i++) {
        const charDef = CHARACTERS[i % 2 === 0 ? 3 : 2];
        const enemy = {
            id: `wave_${waveNum}_${i}`,
            name: `SYNDICATE ${i + 1}`,
            shortName: `SYNDICATE`,
            charDef,
            isLocal: false, isRemote: false, isBot: true, isWaveEnemy: true, team: 'RED',
            pos: new THREE.Vector3(), velY: 0, grounded: true, yaw: 0, pitch: 0,
            health: 65 + waveNum * 10, armor: 0, dead: false, respawnTimer: 999,
            flinchTimer: 0, walkCycle: 0, isCrouching: false, isSprinting: false, eyeHeight: 1.62,
            ownedWeapons: ['kf7'], activeWeapon: 'kf7',
            ammo: { kf7: { mag: 30, reserve: 999 } },
            mines: 0, fireCooldown: 0.5, reloadTimer: 0,
            kills: 0, deaths: 0, headshots: 0, shotsFired: 0, shotsHit: 0,
            aiStrafeDir: 1, aiStrafeTimer: 1, aiReactTimer: 0.4,
            mesh: null
        };
        enemy.mesh = createOperativeMesh(charDef, enemy.id);
        dynamicGroup.add(enemy.mesh);
        const sp = SPAWN_POINTS[(2 + i) % SPAWN_POINTS.length];
        enemy.pos.set(sp.x, sp.y, sp.z);
        Match.entities.push(enemy);
    }
}
