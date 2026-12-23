// ============================================================================
// ROOM CODE LOBBY UI & MATCH LAUNCH / RESET
// ============================================================================
function renderLobbySlots() {
    const container = document.getElementById('lobby-slots');
    const isTeamMode = (LobbyConfig.mode === 'squad_versus' || LobbyConfig.modeChoice === 'surprise' || LobbyConfig.mode === 'surprise');
    container.innerHTML = LobbyConfig.slots.map((s, idx) => {
        const ch = CHARACTERS[s.charIdx];
        const teamColor = s.team === 'GOLD' ? 'text-amber-300 border-amber-500/60 bg-amber-950/60' : 'text-red-300 border-red-500/60 bg-red-950/60';
        return `
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-black/55 border ${s.type === 'LOCAL' ? 'border-emerald-500/60' : (s.type === 'REMOTE' ? 'border-sky-500/60' : 'border-slate-700')}">
                <div class="flex items-center gap-2">
                    <span class="w-3 h-3 rounded-sm inline-block border border-white/40" style="background:#${ch.suit.toString(16).padStart(6, '0')}"></span>
                    <div>
                        <div class="font-bold text-stone-100 leading-tight">${ch.name} <span class="text-[10px] ${s.type === 'LOCAL' ? 'text-emerald-400' : (s.type === 'REMOTE' ? 'text-sky-300' : 'text-stone-400')}">[${s.type}]</span></div>
                    </div>
                </div>
                <div class="flex items-center gap-1">
                    <button data-cycle-char="${idx}" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] text-amber-200 cursor-pointer">SKIN</button>
                    ${isTeamMode ? `<button data-cycle-team="${idx}" class="px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${teamColor}">${s.team}</button>` : ''}
                </div>
            </div>
        `;
    }).join('');

    container.querySelectorAll('[data-cycle-char]').forEach(btn => {
        btn.addEventListener('click', () => {
            const i = Number(btn.getAttribute('data-cycle-char'));
            if (isHostedMatch() && !isHost() && i !== NetworkAdapter.localSlotIndex) return;
            LobbyConfig.slots[i].charIdx = (LobbyConfig.slots[i].charIdx + 1) % CHARACTERS.length;
            renderLobbySlots();
            if (isHost()) NetworkAdapter.broadcastLobby();
        });
    });

    container.querySelectorAll('[data-cycle-team]').forEach(btn => {
        btn.addEventListener('click', () => {
            if (isHostedMatch() && !isHost()) return;
            const i = Number(btn.getAttribute('data-cycle-team'));
            LobbyConfig.slots[i].team = LobbyConfig.slots[i].team === 'GOLD' ? 'RED' : 'GOLD';
            renderLobbySlots();
            if (isHost()) NetworkAdapter.broadcastLobby();
        });
    });
}

function setLobbyStatus(text) {
    const el = document.getElementById('lobby-status-msg');
    if (el) el.textContent = text;
}

function syncLobbyControlsFromConfig() {
    document.querySelectorAll('.mode-btn').forEach(b => {
        b.classList.toggle('selected', b.getAttribute('data-mode') === (LobbyConfig.modeChoice || LobbyConfig.mode));
    });
    document.querySelectorAll('.loadout-btn').forEach(b => {
        b.classList.toggle('selected', b.getAttribute('data-loadout') === (LobbyConfig.loadoutChoice || LobbyConfig.loadout));
    });
    document.getElementById('toggle-limit').textContent = `LIMIT: ${LobbyConfig.scoreLimit}`;
    document.getElementById('toggle-ltk').textContent = `1-HIT LTK: ${LobbyConfig.licenseToKill ? 'ON' : 'OFF'}`;
    document.getElementById('toggle-radar').textContent = `RADAR: ${LobbyConfig.radarEnabled ? 'ON' : 'OFF'}`;
    const autoAimBtn = document.getElementById('toggle-autoaim');
    if (autoAimBtn) {
        autoAimBtn.textContent = `AUTO-AIM: ${LobbyConfig.autoAimEnabled ? 'ON' : 'OFF'}`;
        autoAimBtn.classList.toggle('selected', LobbyConfig.autoAimEnabled);
    }
    if (typeof fillWatchOptions === 'function') fillWatchOptions();
}

function signalErrorText(reason) {
    if (reason === 'unknown_code') return 'JOIN FAILED // UNKNOWN ROOM CODE';
    if (reason === 'room_full') return 'JOIN FAILED // ROOM FULL (4 HUMANS)';
    if (reason === 'already_in_room') return 'ALREADY IN A ROOM // LEAVE OR REFRESH TO SWITCH';
    if (reason === 'not_host') return 'ONLY THE HOST CAN DO THAT';
    if (reason === 'signaling_closed') return 'SIGNALING CLOSED // SOLO VS BOTS STILL AVAILABLE';
    return `SIGNALING ERROR // ${String(reason || 'UNREACHABLE').toUpperCase()}`;
}

function updateRoomCodeUI() {
    document.getElementById('lobby-room-code').textContent = NetworkAdapter.roomCode;
    document.getElementById('top-room-pill').textContent = `ROOM: ${NetworkAdapter.roomCode}`;
}

function requestLaunchMatch() {
    if (isHostedMatch() && !isHost()) {
        setLobbyStatus('WAITING FOR HOST TO LAUNCH');
        return;
    }
    if (isHostedMatch() && isHost()) {
        fillEmptySlotsAsBots();
        applyLocalSlotPerspective();
        launchMatch(true);
        NetworkAdapter.broadcastReliable({
            t: NetMsg.LAUNCH,
            slots: serializeSlots(),
            config: lobbyConfigPayload()
        });
        return;
    }
    launchMatch(false);
}

function launchMatch(fromHosted) {
    if (!(fromHosted && isHostedMatch() && !isHost())) resolveMatchSetup();
    SoundFX.init();
    while (dynamicGroup.children.length) dynamicGroup.remove(dynamicGroup.children[0]);
    activeMines = [];
    bulletsFX = [];
    decalsFX = [];

    buildBunkerComplexArena();
    spawnArenaPickups();

    Match.elapsed = 0;
    Match.wave = 1;
    Match.teamScores = { GOLD: 0, RED: 0 };
    Match.aureateCarrierId = null;
    Match.watchOpen = false;
    fillEmptySlotsAsBots();
    applyLocalSlotPerspective();
    Match.entities = LobbyConfig.slots.map((slot, i) => createCombatant(slot, i));
    Match.localPlayer = Match.entities[NetworkAdapter.localSlotIndex] || Match.entities.find(e => e.isLocal);
    Match.entities.forEach(respawnEntity);

    const modeTitles = {
        squad_versus: '2V2 SQUAD CO-OP VERSUS',
        coop_survival: 'CO-OP SYNDICATE WAVES',
        ffa: 'FREE-FOR-ALL DEATHMATCH',
        aureate_gun: 'MAN WITH THE AUREATE GUN',
        live_twice: 'YOU ONLY LIVE TWICE'
    };
    const surpriseBits = [];
    if (LobbyConfig.modeChoice === 'surprise') surpriseBits.push('SURPRISE MODE');
    if (LobbyConfig.loadoutChoice === 'surprise') surpriseBits.push('SURPRISE LOADOUT');
    document.getElementById('hud-mode-title').textContent = surpriseBits.length
        ? `${modeTitles[LobbyConfig.mode]} // ${surpriseBits.join(' + ')}`
        : modeTitles[LobbyConfig.mode];
    document.getElementById('hud-timer').textContent = LobbyConfig.mode === 'coop_survival'
        ? `TARGET: ${LobbyConfig.scoreLimit * 2}`
        : (LobbyConfig.mode === 'live_twice' ? '2 LIVES' : `FIRST TO ${LobbyConfig.scoreLimit}`);

    document.getElementById('lobby-screen').classList.add('hidden');
    document.getElementById('debrief-screen').classList.add('hidden');
    document.getElementById('watch-screen').classList.add('hidden');
    document.getElementById('ingame-hud').classList.remove('hidden');
    document.getElementById('respawn-banner').classList.add('hidden');
    document.getElementById('hud-killfeed').innerHTML = '';
    setFreeAimCrosshair(false);
    clearWorldTags();

    Match.state = 'PLAYING';
    updateStanceHUD(Match.localPlayer);
    updateHUD();
    updatePointerLockUI();
    engagePointerLock();
}

function returnToRoomLobby(fromNet) {
    Match.state = 'LOBBY';
    Match.watchOpen = false;
    releasePointerLock();
    clearWorldTags();
    document.getElementById('ingame-hud').classList.add('hidden');
    document.getElementById('respawn-banner').classList.add('hidden');
    document.getElementById('watch-screen').classList.add('hidden');
    document.getElementById('debrief-screen').classList.add('hidden');
    document.getElementById('crimson-wipe').classList.remove('active');
    document.getElementById('lobby-screen').classList.remove('hidden');
    restoreLobbyChoices();
    syncLobbyControlsFromConfig();
    if (!fromNet && isHostedMatch() && isHost()) {
        NetworkAdapter.broadcastReliable({ t: NetMsg.LOBBY_RETURN });
        NetworkAdapter.broadcastLobby();
    }
    renderLobbySlots();
}

function bindUIControls() {
    // Room Code Actions
    document.getElementById('btn-copy-code').addEventListener('click', () => {
        const ta = document.createElement('textarea');
        ta.value = NetworkAdapter.roomCode;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
        document.getElementById('lobby-status-msg').textContent = `COPIED ROOM CODE ${NetworkAdapter.roomCode} TO CLIPBOARD`;
    });

    document.getElementById('btn-new-room').addEventListener('click', async () => {
        setLobbyStatus('CONNECTING TO SIGNALING...');
        try {
            if (NetworkAdapter.mode === 'SIGNALING') NetworkAdapter.leaveRoom();
            await NetworkAdapter.hostRoom();
        } catch (err) {
            setLobbyStatus('SIGNALING OFFLINE // SOLO VS BOTS STILL AVAILABLE');
        }
    });

    document.getElementById('btn-join-code').addEventListener('click', async () => {
        const inp = document.getElementById('input-join-code');
        setLobbyStatus('JOINING ROOM...');
        try {
            if (NetworkAdapter.mode === 'SIGNALING') NetworkAdapter.leaveRoom();
            const ok = await NetworkAdapter.joinRoom(inp.value);
            if (ok) inp.value = '';
        } catch (err) {
            setLobbyStatus('SIGNALING OFFLINE // JOIN FAILED // SOLO VS BOTS STILL AVAILABLE');
        }
    });

    NetworkAdapter.on('hosted', () => {
        updateRoomCodeUI();
        renderLobbySlots();
        setLobbyStatus(`HOSTED ROOM ${NetworkAdapter.roomCode} // SHARE THE CODE // EMPTY SLOTS BECOME BOTS`);
        const netLine = document.getElementById('lobby-net-line');
        if (netLine) netLine.textContent = 'NetAdapter: Hosting P2P lobby';
    });
    NetworkAdapter.on('joined', () => {
        updateRoomCodeUI();
        setLobbyStatus(`JOINED ROOM ${NetworkAdapter.roomCode} // WAITING FOR HOST ROSTER`);
        const netLine = document.getElementById('lobby-net-line');
        if (netLine) netLine.textContent = 'NetAdapter: Joined P2P lobby';
    });
    NetworkAdapter.on('peer_joined', (msg) => {
        renderLobbySlots();
        if (isHost()) setLobbyStatus(`OPERATIVE JOINED SLOT ${msg.slot + 1} // ${humanSlotCount()} HUMANS IN ROOM`);
    });
    NetworkAdapter.on('peer_left', (msg) => {
        renderLobbySlots();
        if (isHost()) setLobbyStatus(`OPERATIVE LEFT SLOT ${(msg.slot || 0) + 1} // BOT TAKES THE SEAT AT LAUNCH`);
    });
    NetworkAdapter.on('error', (msg) => {
        setLobbyStatus(signalErrorText(msg && msg.reason));
    });
    NetworkAdapter.on('host_left', () => {
        returnToRoomLobby(true);
        updateRoomCodeUI();
        renderLobbySlots();
        setLobbyStatus('HOST LEFT // MATCH ENDED');
        const netLine = document.getElementById('lobby-net-line');
        if (netLine) netLine.textContent = 'NetAdapter: Local Sim // P2P when hosted';
    });
    NetworkAdapter.on('left_room', () => {
        updateRoomCodeUI();
        renderLobbySlots();
    });

    // Mode & Loadout Buttons
    document.querySelectorAll('.mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            if (isHostedMatch() && !isHost()) {
                syncLobbyControlsFromConfig();
                return;
            }
            LobbyConfig.modeChoice = btn.getAttribute('data-mode');
            LobbyConfig.mode = LobbyConfig.modeChoice;
            renderLobbySlots();
            if (isHost()) NetworkAdapter.broadcastLobby();
        });
    });

    document.querySelectorAll('.loadout-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.loadout-btn').forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            if (isHostedMatch() && !isHost()) {
                syncLobbyControlsFromConfig();
                return;
            }
            LobbyConfig.loadoutChoice = btn.getAttribute('data-loadout');
            LobbyConfig.loadout = LobbyConfig.loadoutChoice;
            if (isHost()) NetworkAdapter.broadcastLobby();
        });
    });

    // Rule Toggles
    const limits = [10, 15, 20];
    document.getElementById('toggle-limit').addEventListener('click', (e) => {
        const next = limits[(limits.indexOf(LobbyConfig.scoreLimit) + 1) % limits.length];
        if (isHostedMatch() && !isHost()) return;
        LobbyConfig.scoreLimit = next;
        e.currentTarget.textContent = `LIMIT: ${next}`;
        if (isHost()) NetworkAdapter.broadcastLobby();
    });

    document.getElementById('toggle-ltk').addEventListener('click', (e) => {
        if (isHostedMatch() && !isHost()) return;
        LobbyConfig.licenseToKill = !LobbyConfig.licenseToKill;
        e.currentTarget.textContent = `1-HIT LTK: ${LobbyConfig.licenseToKill ? 'ON' : 'OFF'}`;
        e.currentTarget.classList.toggle('selected', LobbyConfig.licenseToKill);
        if (isHost()) NetworkAdapter.broadcastLobby();
    });

    document.getElementById('toggle-radar').addEventListener('click', (e) => {
        if (isHostedMatch() && !isHost()) return;
        LobbyConfig.radarEnabled = !LobbyConfig.radarEnabled;
        e.currentTarget.textContent = `RADAR: ${LobbyConfig.radarEnabled ? 'ON' : 'OFF'}`;
        e.currentTarget.classList.toggle('selected', LobbyConfig.radarEnabled);
        if (isHost()) NetworkAdapter.broadcastLobby();
    });

    document.getElementById('toggle-autoaim').addEventListener('click', (e) => {
        if (isHostedMatch() && !isHost()) return;
        LobbyConfig.autoAimEnabled = !LobbyConfig.autoAimEnabled;
        e.currentTarget.textContent = `AUTO-AIM: ${LobbyConfig.autoAimEnabled ? 'ON' : 'OFF'}`;
        e.currentTarget.classList.toggle('selected', LobbyConfig.autoAimEnabled);
        if (isHost()) NetworkAdapter.broadcastLobby();
    });

    document.getElementById('toggle-bighead').addEventListener('click', (e) => {
        if (isHostedMatch() && !isHost()) return;
        LobbyConfig.bigHeadMode = !LobbyConfig.bigHeadMode;
        e.currentTarget.textContent = `DK BIG HEADS: ${LobbyConfig.bigHeadMode ? 'ON' : 'OFF'}`;
        e.currentTarget.classList.toggle('text-amber-300', LobbyConfig.bigHeadMode);
        if (isHost()) NetworkAdapter.broadcastLobby();
    });

    document.getElementById('toggle-paintball').addEventListener('click', (e) => {
        if (isHostedMatch() && !isHost()) return;
        LobbyConfig.paintballMode = !LobbyConfig.paintballMode;
        e.currentTarget.textContent = `PAINTBALL: ${LobbyConfig.paintballMode ? 'ON' : 'OFF'}`;
        e.currentTarget.classList.toggle('text-amber-300', LobbyConfig.paintballMode);
        if (isHost()) NetworkAdapter.broadcastLobby();
    });

    const skillNames = ['OPERATIVE', '00-AGENT', '00-STONKS'];
    document.getElementById('lobby-bot-skill').addEventListener('click', (e) => {
        if (isHostedMatch() && !isHost()) return;
        LobbyConfig.botSkill = (LobbyConfig.botSkill + 1) % 3;
        e.currentTarget.textContent = `AI: ${skillNames[LobbyConfig.botSkill]}`;
        if (isHost()) NetworkAdapter.broadcastLobby();
    });

    // Launch, Watch & Debrief Buttons
    document.getElementById('btn-respawn').addEventListener('click', (e) => {
        e.stopPropagation();
        requestLocalRespawn();
    });
    document.getElementById('btn-start-match').addEventListener('click', requestLaunchMatch);
    document.getElementById('btn-rematch').addEventListener('click', requestLaunchMatch);
    document.getElementById('btn-back-lobby').addEventListener('click', returnToRoomLobby);
    document.getElementById('btn-watch-resume').addEventListener('click', toggleWatchMenu);
    document.getElementById('btn-watch-lobby').addEventListener('click', returnToRoomLobby);

    document.getElementById('watch-radar').addEventListener('click', () => {
        if (isHostedMatch() && !isHost()) return;
        LobbyConfig.radarEnabled = !LobbyConfig.radarEnabled;
        fillWatchOptions();
        syncLobbyControlsFromConfig();
        if (isHost()) NetworkAdapter.broadcastLobby();
    });
    document.getElementById('watch-autoaim').addEventListener('click', () => {
        if (isHostedMatch() && !isHost()) return;
        LobbyConfig.autoAimEnabled = !LobbyConfig.autoAimEnabled;
        fillWatchOptions();
        syncLobbyControlsFromConfig();
        if (isHost()) NetworkAdapter.broadcastLobby();
    });
    document.getElementById('watch-sens').addEventListener('click', () => {
        const steps = [0.6, 0.8, 1.0, 1.3, 1.6];
        const idx = steps.indexOf(Number(LobbyConfig.lookSens) || 1);
        LobbyConfig.lookSens = steps[(idx + 1) % steps.length];
        fillWatchOptions();
    });

    // Top Bar Controls
    document.getElementById('btn-music').addEventListener('click', (e) => {
        SoundFX.init();
        SoundFX.setMusicEnabled(!SoundFX.musicOn);
        e.currentTarget.textContent = `MUSIC: ${SoundFX.musicOn ? 'ON' : 'OFF'}`;
    });

    document.getElementById('btn-sfx').addEventListener('click', (e) => {
        SoundFX.init();
        SoundFX.sfxOn = !SoundFX.sfxOn;
        e.currentTarget.textContent = `SFX: ${SoundFX.sfxOn ? 'ON' : 'OFF'}`;
    });

    document.getElementById('btn-watch').addEventListener('click', () => {
        if (Match.state === 'PLAYING' || Match.state === 'PAUSED') toggleWatchMenu();
    });

    document.getElementById('btn-lobby-return').addEventListener('click', returnToRoomLobby);
}
