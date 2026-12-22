// ============================================================================
// BOT PEER AI
// ============================================================================
function updateBots(dt) {
    Match.entities.forEach(bot => {
        if (!bot.isBot) return;
        if (bot.fireCooldown > 0) bot.fireCooldown -= dt;
        if (bot.reloadTimer > 0) {
            bot.reloadTimer -= dt;
            if (bot.reloadTimer <= 0) finishEntityReload(bot);
        }

        if (bot.dead) {
            bot.respawnTimer -= dt;
            if (bot.respawnTimer <= 0) respawnEntity(bot);
            return;
        }

        // Pick nearest live enemy
        let target = null;
        let bestDist = Infinity;
        Match.entities.forEach(other => {
            if (other.id === bot.id || other.dead) return;
            if (other.team === bot.team) return;
            const d = bot.pos.distanceTo(other.pos);
            if (d < bestDist) { bestDist = d; target = other; }
        });

        // Move toward Aureate Gun or Target
        let goalPos = target ? target.pos.clone() : new THREE.Vector3(0, 0, 0);
        if (LobbyConfig.mode === 'aureate_gun' && !Match.aureateCarrierId) {
            const ap = pickups.find(p => p.isAureate && p.active);
            if (ap) goalPos = ap.pos.clone();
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

        if (horizDist > 6.5) move.add(fwd);
        else if (horizDist < 3.5) move.sub(fwd);
        move.addScaledVector(right, bot.aiStrafeDir * 0.65);

        if (move.lengthSq() > 0.01) {
            move.normalize();
            const botSpeed = LobbyConfig.botSkill === 0 ? 3.8 : (LobbyConfig.botSkill === 1 ? 4.8 : 5.7);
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

        // Shoot if enemy is in sightline
        if (target && horizDist < 28 && Math.abs(diff) < 0.35) {
            const origin = new THREE.Vector3(bot.pos.x, bot.pos.y + 1.5, bot.pos.z);
            const aimPt = new THREE.Vector3(target.pos.x, target.pos.y + (target.isCrouching ? 0.85 : 1.3), target.pos.z);
            const dir = aimPt.sub(origin).normalize();
            const losRay = new THREE.Raycaster(origin, dir, 0.2, horizDist - 0.5);
            const blocked = losRay.intersectObjects(arenaGroup.children, true).length > 0;
            if (!blocked) {
                bot.aiReactTimer -= dt;
                if (bot.aiReactTimer <= 0) {
                    fireCombatantWeapon(bot, dir);
                    bot.aiReactTimer = LobbyConfig.botSkill === 0 ? 0.55 : (LobbyConfig.botSkill === 1 ? 0.28 : 0.14);
                }
            }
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
                if (ud.gunProp) {
                    ud.gunProp.material.color.setHex(bot.activeWeapon === 'aureate' ? 0xffd700 : 0x1b1e23);
                }
            }
        }
    });
}
