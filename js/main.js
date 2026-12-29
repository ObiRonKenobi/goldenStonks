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
let lastSimTime = 0;
let simBusy = false;
let tickerWorker = null;
let tickerFallback = null;

function shouldBackgroundSim() {
    return typeof isHostedMatch === 'function'
        && isHostedMatch()
        && Match.state === 'PLAYING'
        && document.hidden;
}

function stepSimulation(dt) {
    if (simBusy) return;
    simBusy = true;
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
            const angle = performance.now() * 0.00022;
            camera.position.set(Math.sin(angle) * 19, 7.2, Math.cos(angle) * 19);
            camera.lookAt(0, 2.2, 0);
        }
    } catch (err) {
        console.error('Frame update error:', err);
    }
    simBusy = false;
}

function renderFrame() {
    if (renderer && scene && camera) {
        renderer.render(scene, camera);
    }
}

function runBackgroundTick() {
    if (!shouldBackgroundSim()) {
        stopBackgroundTicker();
        return;
    }
    const now = performance.now();
    const dt = Math.min(0.05, (now - lastSimTime) / 1000 || 0.033);
    lastSimTime = now;
    lastFrameTime = now;
    stepSimulation(dt);
}

function startBackgroundTicker() {
    if (tickerWorker || tickerFallback) return;
    lastSimTime = performance.now();
    try {
        tickerWorker = new Worker('js/net/ticker-worker.js');
        tickerWorker.onmessage = () => runBackgroundTick();
        tickerWorker.postMessage('start');
    } catch (err) {
        tickerWorker = null;
        tickerFallback = setInterval(runBackgroundTick, 33);
    }
}

function stopBackgroundTicker() {
    if (tickerWorker) {
        try { tickerWorker.postMessage('stop'); } catch (e) {}
        try { tickerWorker.terminate(); } catch (e) {}
        tickerWorker = null;
    }
    if (tickerFallback) {
        clearInterval(tickerFallback);
        tickerFallback = null;
    }
}

function syncBackgroundTicker() {
    if (shouldBackgroundSim()) startBackgroundTicker();
    else stopBackgroundTicker();
}

function animate(now) {
    requestAnimationFrame(animate);
    if (shouldBackgroundSim()) return;
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000 || 0.016);
    lastFrameTime = now;
    lastSimTime = now;
    stepSimulation(dt);
    renderFrame();
}

window.onload = function () {
    NetworkAdapter.roomCode = '';
    updateRoomCodeUI();
    initThree();
    setupInputListeners();
    bindUIControls();
    renderLobbySlots();
    document.addEventListener('visibilitychange', syncBackgroundTicker);
    requestAnimationFrame(animate);
};
