// ============================================================================
// BOT PEER AI
// ============================================================================
const BOT_WEAPON_RANK = { s9: 1, kf7: 2, zmg: 3, magnum: 4, aureate: 5 };

function botWeaponRank(weaponId) {
    return BOT_WEAPON_RANK[weaponId] || 0;
}

function selectBestBotWeapon(bot) {
    if (!bot || !bot.ownedWeapons || !bot.ownedWeapons.length) return;
    let bestId = bot.activeWeapon;
    let bestRank = -1;
    bot.ownedWeapons.forEach(id => {
        const st = bot.ammo[id];
        if (!st || (st.mag <= 0 && st.reserve <= 0)) return;
        const rank = botWeaponRank(id);
        if (rank > bestRank) {
            bestRank = rank;
            bestId = id;
        }
    });
    if (bestId && bestId !== bot.activeWeapon) {
        bot.activeWeapon = bestId;
        bot.reloadTimer = 0;
    }
}

function botWantsPickup(bot, pk) {
    if (!bot || !pk || !pk.active) return false;
    if (pk.type === 'weapon') {
        if (bot.isWaveEnemy) return false;
        if (pk.isAureate) return LobbyConfig.mode === 'aureate_gun' && !bot.ownedWeapons.includes('aureate');
        return !bot.ownedWeapons.includes(pk.weaponId) || botWeaponRank(pk.weaponId) > botWeaponRank(bot.activeWeapon);
    }
    if (pk.type === 'armor') return bot.armor < 80 && !LobbyConfig.licenseToKill;
    if (pk.type === 'mines') return bot.mines < 2;
    if (pk.type === 'ammo') {
        const st = bot.ammo[bot.activeWeapon];
        const wDef = WEAPONS[bot.activeWeapon];
        return !!(st && wDef && (st.mag + st.reserve) < wDef.magSize * 2);
    }
    return false;
}

function findBotPickupGoal(bot) {
    if (!bot || bot.isWaveEnemy) return null;
    let best = null;
    let bestScore = -Infinity;
    pickups.forEach(pk => {
        if (!botWantsPickup(bot, pk)) return;
        const dist = Math.hypot(bot.pos.x - pk.pos.x, bot.pos.z - pk.pos.z);
        let score = 24 - dist;
        if (pk.type === 'weapon') score += 8 + botWeaponRank(pk.weaponId);
        if (pk.isAureate) score += 20;
        if (pk.type === 'armor' && bot.armor < 40) score += 6;
        if (score > bestScore) {
            bestScore = score;
            best = pk;
        }
    });
    return best;
}

function updateBots(dt) {
    Match.entities.forEach(bot => {
        if (!bot.isBot) return;
        if (bot.fireCooldown > 0) bot.fireCooldown -= dt;
        if (bot.reloadTimer > 0) {
            bot.reloadTimer -= dt;
            if (bot.reloadTimer <= 0) finishEntityReload(bot);
        }

        if (bot.slapCooldown > 0) bot.slapCooldown -= dt;
        if (bot.dead) {
            if (bot.isWaveEnemy) return;
            if ((bot.lives || 0) <= 0) return;
            bot.respawnTimer -= dt;
            if (bot.respawnTimer <= 0) respawnEntity(bot);
            return;
        }

        if (!bot.isWaveEnemy) selectBestBotWeapon(bot);

        // Pick nearest live enemy
        let target = null;
        let bestDist = Infinity;
        Match.entities.forEach(other => {
            if (other.id === bot.id || other.dead) return;
            if (other.team === bot.team) return;
            const d = bot.pos.distanceTo(other.pos);
            if (d < bestDist) { bestDist = d; target = other; }
        });

        // Move toward Aureate Gun, a useful pickup, or Target
        let goalPos = target ? target.pos.clone() : new THREE.Vector3(0, 0, 0);
        let seekingPickup = false;
        const pickup = findBotPickupGoal(bot);
        if (LobbyConfig.mode === 'aureate_gun' && !Match.aureateCarrierId) {
            const ap = pickups.find(p => p.isAureate && p.active);
            if (ap) {
                goalPos = ap.pos.clone();
                seekingPickup = true;
            }
        } else if (pickup) {
            const pickupDist = Math.hypot(bot.pos.x - pickup.pos.x, bot.pos.z - pickup.pos.z);
            const enemyClose = target && bestDist < 5.5 && bestDist < pickupDist;
            const wantsNow = !target || pickupDist < 12 || bot.health < 55 || bot.armor < 35 || pickup.isAureate;
            if (!enemyClose && wantsNow) {
                goalPos = pickup.pos.clone();
                seekingPickup = true;
            }
        }

        const toGoal = new THREE.Vector3().subVectors(goalPos, bot.pos);
        const horizDist = Math.hypot(toGoal.x, toGoal.z);
        const desiredYaw = Math.atan2(-toGoal.x, -toGoal.z);

        // Smooth Yaw Turn
        let diff = desiredYaw - bot.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        bot.yaw += diff * Math.min(1, dt * 6.5);

        // Strafe & Advance
        bot.aiStrafeTimer -= dt;
        if (bot.aiStrafeTimer <= 0) {
            bot.aiStrafeTimer = 0.9 + Math.random() * 1.4;
            bot.aiStrafeDir *= -1;
        }

        const fwd = new THREE.Vector3(-Math.sin(bot.yaw), 0, -Math.cos(bot.yaw));
        const right = new THREE.Vector3(Math.cos(bot.yaw), 0, -Math.sin(bot.yaw));
        const move = new THREE.Vector3();

        if (seekingPickup) {
            if (horizDist > 0.7) move.add(fwd);
        } else {
            if (horizDist > 6.5) move.add(fwd);
            else if (horizDist < 3.5) move.sub(fwd);
            move.addScaledVector(right, bot.aiStrafeDir * 0.65);
        }

        if (move.lengthSq() > 0.01) {
            move.normalize();
            const botSpeed = LobbyConfig.botSkill === 0 ? 3.05 : (LobbyConfig.botSkill === 1 ? 3.7 : 4.35);
            bot.pos.addScaledVector(move, botSpeed * dt);
            bot.walkCycle += 9.5 * dt;
        }

        // Open blast doors automatically if close
        blastDoors.forEach(d => {
            if (!d.isOpen && Math.hypot(bot.pos.x - d.x, bot.pos.z - d.z) < 2.6) {
                d.isOpen = true;
                d.autoCloseTimer = 4.0;
            }
        });

        resolveHorizontalCollisions(bot.pos, 0.52);
        const floorY = getArenaFloorHeight(bot.pos.x, bot.pos.z, bot.pos.y + 0.5);
        bot.pos.y = THREE.MathUtils.lerp(bot.pos.y, floorY, Math.min(1, dt * 10));

        // Shoot if the enemy, not a pickup goal, is in sight
        if (target) {
            const origin = new THREE.Vector3(bot.pos.x, bot.pos.y + (bot.eyeHeight || 1.62), bot.pos.z);
            const torsoY = target.pos.y + (target.isCrouching ? 0.76 : 1.16);
            const aimPt = new THREE.Vector3(target.pos.x, torsoY, target.pos.z);
            const toEnemy = aimPt.clone().sub(origin);
            const enemyDist = toEnemy.length();
            const dir = toEnemy.normalize();
            const facing = Math.abs(angleDelta(bot.yaw, Math.atan2(-(target.pos.x - bot.pos.x), -(target.pos.z - bot.pos.z))));
            if (bot.aiTargetId !== target.id) {
                bot.aiTargetId = target.id;
                bot.aiAcquireTimer = botFirstShotDelay();
            }
            if (enemyDist < 28 && facing < 0.38) {
                const losRay = new THREE.Raycaster(origin, dir, 0.2, Math.max(0.2, enemyDist - 0.35));
                const blocked = losRay.intersectObjects(arenaGroup.children, true).some(h => h.object.userData.blocksShots !== false);
                if (!blocked) {
                    bot.aiAcquireTimer -= dt;
                    bot.aiReactTimer -= dt;
                    if (bot.aiAcquireTimer <= 0 && bot.aiReactTimer <= 0) {
                        fireCombatantWeapon(bot, dir);
                        bot.aiReactTimer = botShotInterval();
                    }
                } else {
                    bot.aiAcquireTimer = Math.max(bot.aiAcquireTimer, botFirstShotDelay() * 0.45);
                }
            }
        } else {
            bot.aiTargetId = null;
            bot.aiAcquireTimer = botFirstShotDelay();
        }

        // Animate 3D N64 Character Mesh
        if (bot.mesh) {
            bot.mesh.position.copy(bot.pos);
            bot.mesh.rotation.set(0, bot.yaw, 0);
            const ud = bot.mesh.userData;
            if (ud) {
                const swing = Math.sin(bot.walkCycle) * 0.55;
                ud.legL.rotation.x = swing;
                ud.legR.rotation.x = -swing;
                if (bot.flinchTimer > 0) {
                    bot.flinchTimer -= dt;
                    ud.upperBody.rotation.x = -0.35;
                    ud.headGroup.rotation.x = -0.3;
                } else {
                    ud.upperBody.rotation.x = THREE.MathUtils.lerp(ud.upperBody.rotation.x, 0, 0.2);
                    ud.headGroup.rotation.x = THREE.MathUtils.lerp(ud.headGroup.rotation.x, 0, 0.2);
                }
                syncOperativeWeaponProp(bot);
            }
        }
    });
}
