// ============================================================================
// ROOM CODE LOBBY UI & MATCH LAUNCH / RESET
// ============================================================================
function renderLobbySlots() {
    const container = document.getElementById('lobby-slots');
    const isTeamMode = (LobbyConfig.mode === 'squad_versus');
    container.innerHTML = LobbyConfig.slots.map((s, idx) => {
        const ch = CHARACTERS[s.charIdx];
        const teamColor = s.team === 'GOLD' ? 'text-amber-300 border-amber-500/60 bg-amber-950/60' : 'text-red-300 border-red-500/60 bg-red-950/60';
        return `
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-black/55 border ${s.type === 'LOCAL' ? 'border-emerald-500/60' : 'border-slate-700'}">
                <div class="flex items-center gap-2">
                    <span class="w-3 h-3 rounded-sm inline-block border border-white/40" style="background:#${ch.suit.toString(16).padStart(6, '0')}"></span>
                    <div>
                        <div class="font-bold text-stone-100 leading-tight">${ch.name} <span class="text-[10px] ${s.type === 'LOCAL' ? 'text-emerald-400' : 'text-stone-400'}">[${s.type}]</span></div>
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
            LobbyConfig.slots[i].charIdx = (LobbyConfig.slots[i].charIdx + 1) % CHARACTERS.length;
            renderLobbySlots();
        });
    });

    container.querySelectorAll('[data-cycle-team]').forEach(btn => {
        btn.addEventListener('click', () => {
            const i = Number(btn.getAttribute('data-cycle-team'));
            LobbyConfig.slots[i].team = LobbyConfig.slots[i].team === 'GOLD' ? 'RED' : 'GOLD';
            renderLobbySlots();
        });
    });
}

function updateRoomCodeUI() {
    document.getElementById('lobby-room-code').textContent = NetworkAdapter.roomCode;
    document.getElementById('top-room-pill').textContent = `ROOM: ${NetworkAdapter.roomCode}`;
}

function launchMatch() {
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
    Match.entities = LobbyConfig.slots.map((slot, i) => createCombatant(slot, i));
    Match.localPlayer = Match.entities[0];
    Match.entities.forEach(respawnEntity);

    const modeTitles = {
        squad_versus: '2V2 SQUAD CO-OP VERSUS',
        coop_survival: 'CO-OP SYNDICATE WAVES',
        ffa: 'FREE-FOR-ALL DEATHMATCH',
        aureate_gun: 'MAN WITH THE AUREATE GUN'
    };
    document.getElementById('hud-mode-title').textContent = modeTitles[LobbyConfig.mode];
    document.getElementById('hud-timer').textContent = LobbyConfig.mode === 'coop_survival'
        ? `TARGET: ${LobbyConfig.scoreLimit * 2}`
        : `FIRST TO ${LobbyConfig.scoreLimit}`;

    document.getElementById('lobby-screen').classList.add('hidden');
    document.getElementById('debrief-screen').classList.add('hidden');
    document.getElementById('watch-screen').classList.add('hidden');
    document.getElementById('ingame-hud').classList.remove('hidden');
    document.getElementById('hud-killfeed').innerHTML = '';
    clearWorldTags();

    Match.state = 'PLAYING';
    updateStanceHUD(Match.localPlayer);
    updateHUD();
    updatePointerLockUI();
    engagePointerLock();
}

function returnToRoomLobby() {
    Match.state = 'LOBBY';
    releasePointerLock();
    clearWorldTags();
    document.getElementById('ingame-hud').classList.add('hidden');
    document.getElementById('watch-screen').classList.add('hidden');
    document.getElementById('debrief-screen').classList.add('hidden');
    document.getElementById('crimson-wipe').classList.remove('active');
    document.getElementById('lobby-screen').classList.remove('hidden');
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

    document.getElementById('btn-new-room').addEventListener('click', () => {
        NetworkAdapter.generateRoomCode();
        updateRoomCodeUI();
        document.getElementById('lobby-status-msg').textContent = `HOSTED NEW PRIVATE ROOM ${NetworkAdapter.roomCode}`;
    });

    document.getElementById('btn-join-code').addEventListener('click', () => {
        const inp = document.getElementById('input-join-code');
        if (NetworkAdapter.joinRoom(inp.value)) {
            updateRoomCodeUI();
            document.getElementById('lobby-status-msg').textContent = `CONNECTED TO ROOM ${NetworkAdapter.roomCode}`;
            inp.value = '';
        }
    });

    // Mode & Loadout Buttons
    document.querySelectorAll('.mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            LobbyConfig.mode = btn.getAttribute('data-mode');
            renderLobbySlots();
        });
    });

    document.querySelectorAll('.loadout-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.loadout-btn').forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            LobbyConfig.loadout = btn.getAttribute('data-loadout');
        });
    });

    // Rule Toggles
    const limits = [10, 15, 20];
    document.getElementById('toggle-limit').addEventListener('click', (e) => {
        const next = limits[(limits.indexOf(LobbyConfig.scoreLimit) + 1) % limits.length];
        LobbyConfig.scoreLimit = next;
        e.currentTarget.textContent = `LIMIT: ${next}`;
    });

    document.getElementById('toggle-ltk').addEventListener('click', (e) => {
        LobbyConfig.licenseToKill = !LobbyConfig.licenseToKill;
        e.currentTarget.textContent = `1-HIT LTK: ${LobbyConfig.licenseToKill ? 'ON' : 'OFF'}`;
        e.currentTarget.classList.toggle('selected', LobbyConfig.licenseToKill);
    });

    document.getElementById('toggle-radar').addEventListener('click', (e) => {
        LobbyConfig.radarEnabled = !LobbyConfig.radarEnabled;
        e.currentTarget.textContent = `RADAR: ${LobbyConfig.radarEnabled ? 'ON' : 'OFF'}`;
        e.currentTarget.classList.toggle('selected', LobbyConfig.radarEnabled);
    });

    document.getElementById('toggle-bighead').addEventListener('click', (e) => {
        LobbyConfig.bigHeadMode = !LobbyConfig.bigHeadMode;
        e.currentTarget.textContent = `DK BIG HEADS: ${LobbyConfig.bigHeadMode ? 'ON' : 'OFF'}`;
        e.currentTarget.classList.toggle('text-amber-300', LobbyConfig.bigHeadMode);
    });

    document.getElementById('toggle-paintball').addEventListener('click', (e) => {
        LobbyConfig.paintballMode = !LobbyConfig.paintballMode;
        e.currentTarget.textContent = `PAINTBALL: ${LobbyConfig.paintballMode ? 'ON' : 'OFF'}`;
        e.currentTarget.classList.toggle('text-amber-300', LobbyConfig.paintballMode);
    });

    const skillNames = ['OPERATIVE', '00-AGENT', '00-STONKS'];
    document.getElementById('lobby-bot-skill').addEventListener('click', (e) => {
        LobbyConfig.botSkill = (LobbyConfig.botSkill + 1) % 3;
        e.currentTarget.textContent = `AI: ${skillNames[LobbyConfig.botSkill]}`;
    });

    // Launch, Watch & Debrief Buttons
    document.getElementById('btn-start-match').addEventListener('click', launchMatch);
    document.getElementById('btn-rematch').addEventListener('click', launchMatch);
    document.getElementById('btn-back-lobby').addEventListener('click', returnToRoomLobby);
    document.getElementById('btn-watch-resume').addEventListener('click', toggleWatchMenu);
    document.getElementById('btn-watch-lobby').addEventListener('click', returnToRoomLobby);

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
