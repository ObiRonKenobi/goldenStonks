// ============================================================================
// ROOM CODE LOBBY UI & MATCH LAUNCH / RESET
// ============================================================================
function renderLobbySlots() {
    const container = document.getElementById('lobby-slots');
    const isTeamMode = (LobbyConfig.mode === 'squad_versus' || LobbyConfig.modeChoice === 'surprise' || LobbyConfig.mode === 'surprise');
    container.innerHTML = LobbyConfig.slots.map((s, idx) => {
        const ch = CHARACTERS[clampCharIdx(s.charIdx)] || CHARACTERS[0];
        const teamColor = s.team === 'GOLD' ? 'text-amber-300 border-amber-500/60 bg-amber-950/60' : 'text-red-300 border-red-500/60 bg-red-950/60';
        const linkState = slotLinkLabel(s);
        const displayName = escapeHtml(slotDisplayName(s));
        const typeClass = s.type === 'LOCAL' ? 'text-emerald-400' : (s.type === 'REMOTE' ? 'text-sky-300' : 'text-stone-400');
        const seatButtons = s.type === 'OPEN' ? '' : `
                    <button data-cycle-char="${idx}" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] text-amber-200 cursor-pointer">SKIN</button>
                    ${isTeamMode ? `<button data-cycle-team="${idx}" class="px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${teamColor}">${escapeHtml(s.team === 'RED' ? 'RED' : 'GOLD')}</button>` : ''}`;
        return `
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-black/55 border ${s.type === 'LOCAL' ? 'border-emerald-500/60' : (s.type === 'REMOTE' ? 'border-sky-500/60' : 'border-slate-700')}">
                <div class="flex items-center gap-2">
                    <span class="w-3 h-3 rounded-sm inline-block border border-white/40" style="background:#${ch.suit.toString(16).padStart(6, '0')}"></span>
                    <div>
                        <div class="font-bold text-stone-100 leading-tight">${displayName} <span class="text-[10px] ${typeClass}">[${s.type}${linkState}]</span></div>
                    </div>
                </div>
                <div class="flex items-center gap-1">${seatButtons}
                </div>
            </div>
        `;
    }).join('');
    refreshHostedLobbyControls();

    container.querySelectorAll('[data-cycle-char]').forEach(btn => {
        btn.addEventListener('click', () => {
            const i = Number(btn.getAttribute('data-cycle-char'));
            if (isHostedMatch() && !isHost() && i !== NetworkAdapter.localSlotIndex) return;
            LobbyConfig.slots[i].charIdx = (LobbyConfig.slots[i].charIdx + 1) % CHARACTERS.length;
            renderLobbySlots();
            sendLocalSlotUpdate();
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

function slotLinkLabel(slot) {
    if (!isHostedMatch() || slot.type !== 'REMOTE' || !slot.peerId) return '';
    return NetworkAdapter.peerChannelsReady(slot.peerId) ? ' READY' : ' CONNECTING';
}

function refreshHostedLobbyControls() {
    const startBtn = document.getElementById('btn-start-match');
    const rematchBtn = document.getElementById('btn-rematch');
    const guest = isHostedMatch() && !isHost();
    if (startBtn) startBtn.disabled = guest;
    if (rematchBtn) rematchBtn.disabled = guest;
    const fillBtn = document.getElementById('lobby-bot-fill');
    if (fillBtn) {
        fillBtn.classList.toggle('hidden', humanSlotCount() < 2);
        fillBtn.textContent = LobbyConfig.botFill === 'fill' ? 'BOTS: FILL ALL' : 'BOTS: BALANCE ONLY';
    }
    const lobbyReturn = document.getElementById('btn-lobby-return');
    const watchLobby = document.getElementById('btn-watch-lobby');
    const backLobby = document.getElementById('btn-back-lobby');
    const leaveLabel = guest ? 'LEAVE ROOM' : 'LOBBY';
    if (lobbyReturn) lobbyReturn.textContent = leaveLabel;
    if (watchLobby) watchLobby.textContent = guest ? 'LEAVE ROOM' : 'RETURN TO ROOM LOBBY';
    if (backLobby) backLobby.textContent = guest ? 'LEAVE ROOM' : 'CONFIGURE LOBBY';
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
    const bigHeadBtn = document.getElementById('toggle-bighead');
    if (bigHeadBtn) {
        bigHeadBtn.textContent = `DK BIG HEADS: ${LobbyConfig.bigHeadMode ? 'ON' : 'OFF'}`;
        bigHeadBtn.classList.toggle('text-amber-300', LobbyConfig.bigHeadMode);
    }
    const paintballBtn = document.getElementById('toggle-paintball');
    if (paintballBtn) {
        paintballBtn.textContent = `PAINTBALL: ${LobbyConfig.paintballMode ? 'ON' : 'OFF'}`;
        paintballBtn.classList.toggle('text-amber-300', LobbyConfig.paintballMode);
    }
    const skillBtn = document.getElementById('lobby-bot-skill');
    if (skillBtn) skillBtn.textContent = `AI: ${['OPERATIVE', '00-AGENT', '00-STONKS'][LobbyConfig.botSkill] || 'OPERATIVE'}`;
    const fillBtn = document.getElementById('lobby-bot-fill');
    if (fillBtn) {
        const showFill = humanSlotCount() >= 2;
        fillBtn.classList.toggle('hidden', !showFill);
        fillBtn.textContent = LobbyConfig.botFill === 'fill' ? 'BOTS: FILL ALL' : 'BOTS: BALANCE ONLY';
    }
    const tagInput = document.getElementById('input-player-tag');
    if (tagInput && document.activeElement !== tagInput) tagInput.value = LobbyConfig.localTag || '';
    if (typeof fillWatchOptions === 'function') fillWatchOptions();
}

function commitLocalPlayerTag(raw) {
    LobbyConfig.localTag = sanitizePlayerTag(raw);
    applySessionTagToSlots();
    const tagInput = document.getElementById('input-player-tag');
    if (tagInput && document.activeElement !== tagInput) tagInput.value = LobbyConfig.localTag;
    renderLobbySlots();
    sendLocalSlotUpdate();
}

function signalErrorText(reason) {
    if (reason === 'unknown_code') return 'JOIN FAILED // UNKNOWN ROOM CODE';
    if (reason === 'room_full') return 'JOIN FAILED // ROOM FULL (4 HUMANS)';
    if (reason === 'already_in_room') return 'ALREADY IN A ROOM // LEAVE OR REFRESH TO SWITCH';
    if (reason === 'not_host') return 'ONLY THE HOST CAN DO THAT';
    if (reason === 'signaling_closed') return 'SIGNALING CLOSED // SOLO VS BOTS STILL AVAILABLE';
    if (reason === 'match_in_progress') return 'JOIN FAILED // MATCH IN PROGRESS';
    return `SIGNALING ERROR // ${String(reason || 'UNREACHABLE').toUpperCase()}`;
}

function hostedRoomActive() {
    return NetworkAdapter.mode === 'SIGNALING' && !!NetworkAdapter.roomCode;
}

function updateRoomCodeUI() {
    const hosted = hostedRoomActive();
    const code = hosted ? NetworkAdapter.roomCode : 'SOLO';
    document.getElementById('lobby-room-code').textContent = code;
    document.getElementById('top-room-pill').textContent = `ROOM: ${code}`;
    const copyBtn = document.getElementById('btn-copy-code');
    if (copyBtn) copyBtn.disabled = !hosted;
}

function requestLaunchMatch() {
    if (isHostedMatch() && !isHost()) {
        setLobbyStatus('WAITING FOR HOST TO LAUNCH');
        return;
    }
    if (isHostedMatch() && isHost()) {
        if (!NetworkAdapter.hostedHumansReady()) {
            setLobbyStatus('WAITING FOR ALL OPERATIVES TO CONNECT');
            renderLobbySlots();
            return;
        }
        applyLocalSlotPerspective();
        Match.roundId = (Match.roundId || 0) + 1;
        launchMatch(true);
        if (typeof syncBackgroundTicker === 'function') syncBackgroundTicker();
        NetworkAdapter.setRoomMatchState(true);
        NetworkAdapter.broadcastReliable({
            t: NetMsg.LAUNCH,
            roundId: Match.roundId,
            slots: serializeSlots(),
            config: lobbyConfigPayload()
        });
        return;
    }
    Match.roundId = (Match.roundId || 0) + 1;
    launchMatch(false);
}

function launchMatch(fromHosted) {
    if (!(fromHosted && isHostedMatch() && !isHost())) {
        resolveMatchSetup();
        buildRoundRoster();
    }
    resetNetSyncRound();
    Match.winnerText = null;
    Match.deferVictory = false;
    Match.pendingVictory = false;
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
    applyLocalSlotPerspective();
    Match.entities = activeCombatSlots().map(({ slot, idx }) => createCombatant(slot, idx));
    Match.localPlayer = Match.entities.find(e => e.isLocal)
        || Match.entities.find(e => e.slotIndex === NetworkAdapter.localSlotIndex)
        || null;
    Match.entities.forEach(respawnEntity);

    const surpriseBits = [];
    if (LobbyConfig.modeChoice === 'surprise') surpriseBits.push('SURPRISE MODE');
    if (LobbyConfig.loadoutChoice === 'surprise') surpriseBits.push('SURPRISE LOADOUT');
    const modeTitle = matchupTitle();
    document.getElementById('hud-mode-title').textContent = surpriseBits.length
        ? `${modeTitle} // ${surpriseBits.join(' + ')}`
        : modeTitle;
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
    if (typeof syncBackgroundTicker === 'function') syncBackgroundTicker();
    updateStanceHUD(Match.localPlayer);
    updateHUD();
    updatePointerLockUI();
    engagePointerLock();
}

function returnToRoomLobby(fromNet) {
    Match.state = 'LOBBY';
    if (typeof syncBackgroundTicker === 'function') syncBackgroundTicker();
    Match.watchOpen = false;
    Match.winnerText = null;
    releasePointerLock();
    clearHeldLocalInput();
    resetNetSyncRound();
    clearWorldTags();
    document.getElementById('ingame-hud').classList.add('hidden');
    document.getElementById('respawn-banner').classList.add('hidden');
    document.getElementById('watch-screen').classList.add('hidden');
    document.getElementById('debrief-screen').classList.add('hidden');
    document.getElementById('crimson-wipe').classList.remove('active');
    document.getElementById('lobby-screen').classList.remove('hidden');
    restoreLobbyChoices();
    refreshEmptySlotTypes();
    syncLobbyControlsFromConfig();
    if (fromNet !== true && isHostedMatch() && isHost()) {
        NetworkAdapter.setRoomMatchState(false);
        NetworkAdapter.broadcastReliable({ t: NetMsg.LOBBY_RETURN });
        NetworkAdapter.broadcastLobby();
    }
    renderLobbySlots();
    refreshHostedLobbyControls();
}

function requestLeaveOrLobby() {
    if (isHostedMatch() && !isHost()) {
        NetworkAdapter.leaveRoom();
        returnToRoomLobby(true);
        NetworkAdapter.roomCode = '';
        updateRoomCodeUI();
        setLobbyStatus('LEFT ROOM // SOLO VS BOTS AVAILABLE');
        return;
    }
    returnToRoomLobby(false);
}

function takeOverDepartedGuest(peerId, slotHint) {
    let slotIndex = slotHint;
    if (slotIndex == null || slotIndex < 0) {
        const found = Match.entities.find(e => e.peerId === peerId);
        slotIndex = found ? found.slotIndex : -1;
    }
    if (slotIndex >= 0 && Match.state !== 'LOBBY') convertRemoteToBot(slotIndex);
    LobbyConfig.slots.forEach(slot => {
        if (slot.type === 'LOCAL') return;
        if (slot.peerId === peerId || slot.idx === slotIndex) {
            slot.peerId = null;
            slot.type = Match.state === 'LOBBY' ? emptyLobbySlotType() : 'BOT';
            slot.tag = '';
            slot.active = slot.type === 'BOT';
        }
    });
    if (Match.state === 'LOBBY') refreshEmptySlotTypes();
}

function bindUIControls() {
    // Room Code Actions
    document.getElementById('btn-copy-code').addEventListener('click', () => {
        if (!hostedRoomActive()) return;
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
        applySessionTagToSlots();
        updateRoomCodeUI();
        refreshEmptySlotTypes();
        renderLobbySlots();
        refreshHostedLobbyControls();
        setLobbyStatus(`HOSTED ROOM ${NetworkAdapter.roomCode} // SHARE THE CODE // EMPTY SLOTS BECOME BOTS`);
        const netLine = document.getElementById('lobby-net-line');
        if (netLine) netLine.textContent = 'NetAdapter: Hosting P2P lobby';
    });
    NetworkAdapter.on('joined', () => {
        applySessionTagToSlots();
        updateRoomCodeUI();
        refreshHostedLobbyControls();
        setLobbyStatus(`JOINED ROOM ${NetworkAdapter.roomCode} // WAITING FOR HOST ROSTER`);
        const netLine = document.getElementById('lobby-net-line');
        if (netLine) netLine.textContent = 'NetAdapter: Joined P2P lobby';
    });
    NetworkAdapter.on('peer_joined', (msg) => {
        renderLobbySlots();
        if (isHost()) {
            refreshEmptySlotTypes();
            renderLobbySlots();
            setLobbyStatus(`OPERATIVE JOINED SLOT ${msg.slot + 1} // CONNECTING // ${humanSlotCount()} HUMANS IN ROOM`);
        }
    });
    NetworkAdapter.on('channel_open', () => {
        renderLobbySlots();
        if (isHostedMatch() && !isHost() && Match.state === 'LOBBY') sendLocalSlotUpdate();
        if (isHost() && Match.state === 'LOBBY' && NetworkAdapter.hostedHumansReady()) {
            const fillNote = humanSlotCount() >= 2 && LobbyConfig.botFill !== 'fill'
                ? 'BALANCE ONLY // BOTS ONLY IF A TEAM NEEDS ONE'
                : 'EMPTY SLOTS BECOME BOTS';
            setLobbyStatus(`ROOM ${NetworkAdapter.roomCode} READY // ${humanSlotCount()} HUMANS // ${fillNote}`);
        }
    });
    NetworkAdapter.on('peer_left', (msg) => {
        takeOverDepartedGuest(msg.peerId, msg.slot);
        renderLobbySlots();
        if (isHost()) {
            const lobbyLeave = Match.state === 'LOBBY';
            const seatNote = lobbyLeave
                ? (humanSlotCount() >= 2 && LobbyConfig.botFill !== 'fill'
                    ? 'SEAT OPEN'
                    : 'BOT TAKES THE SEAT AT LAUNCH')
                : 'BOT TAKES OVER THE SEAT';
            setLobbyStatus(lobbyLeave
                ? `OPERATIVE LEFT SLOT ${(msg.slot || 0) + 1} // ${seatNote}`
                : `OPERATIVE LEFT // ${seatNote}`);
        }
    });
    NetworkAdapter.on('peer_gone', (msg) => {
        takeOverDepartedGuest(msg.peerId);
        renderLobbySlots();
        if (isHost() && Match.state === 'LOBBY') {
            setLobbyStatus('CONNECTION DROPPED // SEAT OPEN FOR RETRY OR BOT');
        }
    });
    NetworkAdapter.on('peer_failed', (msg) => {
        takeOverDepartedGuest(msg.peerId);
        renderLobbySlots();
        if (isHost()) setLobbyStatus('CONNECTION FAILED // RETRY JOIN OR LAUNCH WITH BOTS');
    });
    NetworkAdapter.on('late_join', () => {
        if (isHost()) setLobbyStatus('LATE JOIN REJECTED // MATCH IN PROGRESS');
    });
    NetworkAdapter.on('error', (msg) => {
        setLobbyStatus(signalErrorText(msg && msg.reason));
        refreshHostedLobbyControls();
    });
    NetworkAdapter.on('host_left', () => {
        returnToRoomLobby(true);
        updateRoomCodeUI();
        renderLobbySlots();
        refreshHostedLobbyControls();
        setLobbyStatus('HOST LEFT // MATCH ENDED // SOLO VS BOTS AVAILABLE');
        const netLine = document.getElementById('lobby-net-line');
        if (netLine) netLine.textContent = 'NetAdapter: Local Sim // P2P when hosted';
    });
    NetworkAdapter.on('connect_failed', () => {
        returnToRoomLobby(true);
        updateRoomCodeUI();
        renderLobbySlots();
        refreshHostedLobbyControls();
        setLobbyStatus('DIRECT CONNECTION FAILED // SOLO VS BOTS AVAILABLE');
        const netLine = document.getElementById('lobby-net-line');
        if (netLine) netLine.textContent = 'NetAdapter: Local Sim // P2P when hosted';
    });
    NetworkAdapter.on('signaling_lost', () => {
        const live = Match.state === 'PLAYING' || Match.state === 'DEBRIEF' || Match.state === 'PAUSED';
        setLobbyStatus(live
            ? 'SIGNALING LOST // MATCH CONTINUES FOR CONNECTED PLAYERS'
            : 'SIGNALING LOST // CONNECTED PLAYERS CAN CONTINUE // NEW PLAYERS NEED A NEW ROOM');
    });
    NetworkAdapter.on('host_signaling_lost', () => {
        returnToRoomLobby(true);
        updateRoomCodeUI();
        renderLobbySlots();
        refreshHostedLobbyControls();
        setLobbyStatus('SIGNALING CLOSED // SOLO VS BOTS STILL AVAILABLE');
    });
    NetworkAdapter.on('left_room', () => {
        updateRoomCodeUI();
        renderLobbySlots();
        refreshHostedLobbyControls();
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

    const fillBtn = document.getElementById('lobby-bot-fill');
    if (fillBtn) {
        fillBtn.addEventListener('click', () => {
            if (isHostedMatch() && !isHost()) return;
            if (humanSlotCount() < 2) return;
            LobbyConfig.botFill = LobbyConfig.botFill === 'fill' ? 'balance' : 'fill';
            refreshEmptySlotTypes();
            syncLobbyControlsFromConfig();
            renderLobbySlots();
            if (isHost()) NetworkAdapter.broadcastLobby();
        });
    }

    // Launch, Watch & Debrief Buttons
    document.getElementById('btn-respawn').addEventListener('click', (e) => {
        e.stopPropagation();
        requestLocalRespawn();
    });
    document.getElementById('btn-start-match').addEventListener('click', () => requestLaunchMatch());
    document.getElementById('btn-rematch').addEventListener('click', () => requestLaunchMatch());
    document.getElementById('btn-back-lobby').addEventListener('click', () => requestLeaveOrLobby());
    document.getElementById('btn-watch-resume').addEventListener('click', () => toggleWatchMenu());
    document.getElementById('btn-watch-lobby').addEventListener('click', () => requestLeaveOrLobby());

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

    document.getElementById('btn-lobby-return').addEventListener('click', () => requestLeaveOrLobby());
    const tagInput = document.getElementById('input-player-tag');
    if (tagInput) {
        tagInput.value = LobbyConfig.localTag || '';
        tagInput.addEventListener('input', () => {
            LobbyConfig.localTag = sanitizePlayerTag(tagInput.value);
            applySessionTagToSlots();
            renderLobbySlots();
        });
        tagInput.addEventListener('change', () => commitLocalPlayerTag(tagInput.value));
        tagInput.addEventListener('blur', () => commitLocalPlayerTag(tagInput.value));
    }
    refreshHostedLobbyControls();
}
