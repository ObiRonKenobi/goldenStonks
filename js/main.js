/**
 * ============================================================================
 * goldenStonks: VERSUS & CO-OP ARENA (1997 N64 PROTOTYPE)
 * ============================================================================
 * CURSOR DEPLOYMENT ARCHITECTURE NOTES:
 * 1. `LobbyConfig` & `NetworkAdapter` handle 6-char room codes, 4 player slots,
 *    character skins, teams (MI-6 Gold vs Red Syndicate), and rulesets.
 * 2. `NetworkAdapter` runs solo in `LOCAL_SIMULATION`. Host/Join uses same-origin
 *    `/signal` plus host-star WebRTC data channels. No PartyKit or Supabase.
 * ============================================================================
 */

// ============================================================================
// MAIN ANIMATION LOOP & BOOTSTRAP
// ============================================================================
let lastFrameTime = 0;

function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000 || 0.016);
    lastFrameTime = now;

    try {
        if (Match.state === 'PLAYING') {
            if (isAuthoritativeSim()) Match.elapsed += dt;
            if (Match.toastTimer > 0) {
                Match.toastTimer -= dt;
                if (Match.toastTimer <= 0) document.getElementById('hud-toast').style.opacity = '0';
            }
            updateLocalPlayer(dt);
            if (isAuthoritativeSim()) {
                updateRemoteHumans(dt);
                updateBots(dt);
            }
            updateWorldSystems(dt);
            updateNetSync(dt);
            drawRadar();
            updateWorldTags();
            if (Match.watchOpen) fillWatchScoreboard();
        } else if (Match.state === 'LOBBY') {
            // Smooth orbiting preview camera over the Bunker Complex
            const angle = now * 0.00022;
            camera.position.set(Math.sin(angle) * 19, 7.2, Math.cos(angle) * 19);
            camera.lookAt(0, 2.2, 0);
        }
    } catch (err) {
        console.error('Frame update error:', err);
    }

    if (renderer && scene && camera) {
        renderer.render(scene, camera);
    }
}

window.onload = function () {
    NetworkAdapter.generateRoomCode();
    updateRoomCodeUI();
    initThree();
    setupInputListeners();
    bindUIControls();
    renderLobbySlots();
    requestAnimationFrame(animate);
};
