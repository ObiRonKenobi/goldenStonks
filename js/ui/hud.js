// ============================================================================
// HUD, MOTION RADAR, WORLD TAGS, WATCH MENU & MATCH VICTORY
// ============================================================================
function updateHUD() {
    const p = Match.localPlayer;
    if (!p) return;
    if (!p.ammo) return;

    const wDef = WEAPONS[p.activeWeapon] || WEAPONS.s9;
    const st = p.ammo[p.activeWeapon] || { mag: 0, reserve: 0 };

    document.getElementById('hud-weapon-name').textContent = wDef.name;
    document.getElementById('hud-ammo').textContent = p.reloadTimer > 0 ? 'RELOAD' : `${st.mag} / ${st.reserve}`;
    document.getElementById('hud-mines').textContent = `[G] MINES: ${p.mines}`;

    const slotStr = p.ownedWeapons.map(id => {
        const w = WEAPONS[id];
        return id === p.activeWeapon ? `▶[${w.slot}] ${w.short}` : `[${w.slot}] ${w.short}`;
    }).join('  ');
    document.getElementById('hud-weapon-bar').textContent = slotStr;

    const maxHealth = p.maxHealth || 120;
    const healthPct = Math.max(0, Math.min(100, (p.health / maxHealth) * 100));
    document.getElementById('arc-health').setAttribute('stroke-dashoffset', 100 - healthPct);
    document.getElementById('arc-armor').setAttribute('stroke-dashoffset', Math.max(0, 100 - p.armor));

    // Score Strip
    const strip = document.getElementById('hud-score-strip');
    if (LobbyConfig.mode === 'squad_versus') {
        strip.innerHTML = `
            <span class="px-2 py-0.5 rounded bg-amber-950/80 border border-amber-500/60 text-amber-300">MI-6 GOLD: ${finiteNum(Match.teamScores.GOLD, 0)}</span>
            <span class="px-2 py-0.5 rounded bg-red-950/80 border border-red-500/60 text-red-300">SYNDICATE RED: ${finiteNum(Match.teamScores.RED, 0)}</span>
        `;
    } else if (LobbyConfig.mode === 'coop_survival') {
        strip.innerHTML = `
            <span class="px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/60 text-emerald-300">WAVE ${Math.max(1, finiteNum(Match.wave, 1) - 1)}</span>
            <span class="px-2 py-0.5 rounded bg-amber-950/80 border border-amber-500/60 text-amber-300">SQUAD KILLS: ${finiteNum(Match.teamScores.GOLD, 0)}</span>
        `;
    } else if (LobbyConfig.mode === 'live_twice') {
        const sorted = [...Match.entities].filter(e => !e.isWaveEnemy).sort((a, b) => b.lives - a.lives);
        strip.innerHTML = sorted.slice(0, 4).map(e => {
            const lives = Math.max(0, finiteNum(e.lives, 0));
            return `<span class="px-1.5 py-0.5 rounded bg-black/65 border ${e.isLocal ? 'border-emerald-400 text-emerald-300' : 'border-slate-600 text-stone-300'}">${escapeHtml(e.shortName)}: ${lives} ${lives === 1 ? 'LIFE' : 'LIVES'}</span>`;
        }).join('');
    } else {
        const sorted = [...Match.entities].sort((a, b) => b.kills - a.kills);
        strip.innerHTML = sorted.slice(0, 4).map(e => `
            <span class="px-1.5 py-0.5 rounded bg-black/65 border ${e.isLocal ? 'border-emerald-400 text-emerald-300' : 'border-slate-600 text-stone-300'}">${escapeHtml(e.shortName)}: ${Math.max(0, finiteNum(e.kills, 0))}</span>
        `).join('');
    }
}

function drawRadar() {
    const wrap = document.getElementById('hud-radar-wrap');
    const canvas = document.getElementById('radar-canvas');
    if (!LobbyConfig.radarEnabled || !Match.localPlayer) {
        canvas.classList.add('hidden');
        return;
    }
    canvas.classList.remove('hidden');
    const ctx = canvas.getContext('2d');
    const r = canvas.width / 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Concentric rings + crosshairs
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.32)';
    ctx.lineWidth = 1;
    [r * 0.45, r * 0.85].forEach(rad => {
        ctx.beginPath(); ctx.arc(r, r, rad, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.beginPath();
    ctx.moveTo(r, 4); ctx.lineTo(r, canvas.height - 4);
    ctx.moveTo(4, r); ctx.lineTo(canvas.width - 4, r);
    ctx.stroke();

    const p = Match.localPlayer;
    const cosY = Math.cos(p.yaw);
    const sinY = Math.sin(p.yaw);
    let nearestEnemy = 999;

    Match.entities.forEach(ent => {
        if (ent.isLocal || ent.dead) return;
        if (ent.team !== p.team) nearestEnemy = Math.min(nearestEnemy, Math.hypot(ent.pos.x - p.pos.x, ent.pos.z - p.pos.z));
        const dx = ent.pos.x - p.pos.x;
        const dz = ent.pos.z - p.pos.z;
        // Rotate into player's forward-up radar space
        const rx =  dx * cosY - dz * sinY;
        const rz =  dx * sinY + dz * cosY;
        const scale = (r - 8) / 26;
        let px = r + rx * scale;
        let py = r + rz * scale;
        const distFromC = Math.hypot(px - r, py - r);
        if (distFromC > r - 6) {
            px = r + ((px - r) / distFromC) * (r - 6);
            py = r + ((py - r) / distFromC) * (r - 6);
        }

        ctx.fillStyle = (ent.id === Match.aureateCarrierId)
            ? '#facc15'
            : (ent.team === p.team ? '#38bdf8' : '#ef4444');
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fill();
    });

    // Center Local Agent Triangle
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(r, r - 5);
    ctx.lineTo(r - 4, r + 4);
    ctx.lineTo(r + 4, r + 4);
    ctx.closePath();
    ctx.fill();

    if (nearestEnemy < 11) {
        const now = Match.elapsed;
        if (!Match.radarPingAt || now - Match.radarPingAt > 0.72) {
            Match.radarPingAt = now;
            if (SoundFX.playRadarPing) SoundFX.playRadarPing(nearestEnemy);
        }
    }
}

const worldTagEls = {};
const ALLY_TAG_CLASS = 'absolute -translate-x-1/2 -translate-y-full px-1.5 py-0.5 rounded text-[10px] font-bold border bg-sky-950/80 border-sky-400/75 text-sky-300';
const AUREATE_TAG_CLASS = 'absolute -translate-x-1/2 -translate-y-full px-1.5 py-0.5 rounded text-[10px] font-bold border bg-amber-950/85 border-amber-400 text-amber-300';

function clearWorldTags() {
    const container = document.getElementById('world-tags');
    if (container) container.innerHTML = '';
    Object.keys(worldTagEls).forEach(id => { delete worldTagEls[id]; });
}

function updateWorldTags() {
    const container = document.getElementById('world-tags');
    const p = Match.localPlayer;
    if (!p || Match.state !== 'PLAYING') {
        clearWorldTags();
        return;
    }

    const frame = document.getElementById('n64-frame');
    const w = frame.clientWidth;
    const h = frame.clientHeight;
    const seen = {};

    Match.entities.forEach(ent => {
        if (ent.isLocal || ent.dead) return;
        const isAlly = (ent.team === p.team);
        const isAureate = (ent.id === Match.aureateCarrierId);
        if (!isAlly && !isAureate) return;

        const worldPos = new THREE.Vector3(ent.pos.x, ent.pos.y + 2.25, ent.pos.z);
        worldPos.project(camera);
        if (worldPos.z > 1) return;

        const sx = (worldPos.x * 0.5 + 0.5) * w;
        const sy = (-worldPos.y * 0.5 + 0.5) * h;
        let tag = worldTagEls[ent.id];
        if (!tag) {
            tag = document.createElement('div');
            container.appendChild(tag);
            worldTagEls[ent.id] = tag;
        }

        const nextClass = isAureate ? AUREATE_TAG_CLASS : ALLY_TAG_CLASS;
        if (tag.className !== nextClass) tag.className = nextClass;
        const nextText = isAureate ? `★ AUREATE: ${ent.shortName}` : `▲ ALLY: ${ent.shortName}`;
        if (tag.textContent !== nextText) tag.textContent = nextText;
        tag.style.left = `${sx}px`;
        tag.style.top = `${sy}px`;
        tag.hidden = false;
        seen[ent.id] = true;
    });

    Object.keys(worldTagEls).forEach(id => {
        if (seen[id]) return;
        const tag = worldTagEls[id];
        if (tag.parentNode) tag.parentNode.removeChild(tag);
        delete worldTagEls[id];
    });
}

function addKillFeed(text, color = '#fbbf24') {
    const kf = document.getElementById('hud-killfeed');
    const row = document.createElement('div');
    row.className = 'n64-font text-sm sm:text-base px-2 py-0.5 rounded bg-black/60 w-fit';
    row.style.color = color;
    row.textContent = text;
    kf.prepend(row);
    while (kf.children.length > 4) kf.removeChild(kf.lastChild);
    setTimeout(() => { if (row.parentNode) row.remove(); }, 5500);
}

function showToast(msg) {
    const el = document.getElementById('hud-toast');
    el.textContent = msg;
    el.style.opacity = '1';
    Match.toastTimer = 2.4;
}

function flashHitMarker(zone = 'BODY') {
    const hm = document.getElementById('hit-marker');
    if (zone === 'HEAD') {
        hm.style.borderColor = '#ff3b30';
        hm.style.transform = 'translateZ(0) scale(1.25) rotate(45deg)';
    } else if (zone === 'LIMB') {
        hm.style.borderColor = '#94a3b8';
        hm.style.transform = 'translateZ(0) scale(0.85) rotate(45deg)';
    } else {
        hm.style.borderColor = '#fbbf24';
        hm.style.transform = 'translateZ(0) scale(1.0) rotate(45deg)';
    }
    hm.style.opacity = '1';
    setTimeout(() => { hm.style.opacity = '0'; }, zone === 'HEAD' ? 140 : 95);
}

function flashScreen(rgba) {
    const sf = document.getElementById('screen-flash');
    sf.style.background = rgba;
    sf.style.opacity = '1';
    setTimeout(() => { sf.style.opacity = '0'; }, 95);
}

function rankMatchOperatives(list) {
    const ops = list || Match.entities.filter(e => !e.isWaveEnemy);
    if (LobbyConfig.mode === 'live_twice') {
        return [...ops].sort((a, b) => (b.lives - a.lives) || (b.kills - a.kills));
    }
    return [...ops].sort((a, b) => b.kills - a.kills);
}

function checkMatchVictory() {
    if (Match.state !== 'PLAYING') return;
    if (Match.deferVictory) {
        Match.pendingVictory = true;
        return;
    }
    const limit = LobbyConfig.scoreLimit;
    let winnerText = null;

    if (LobbyConfig.mode === 'squad_versus') {
        if (Match.teamScores.GOLD >= limit) winnerText = 'MI-6 GOLD SQUAD VICTORY';
        else if (Match.teamScores.RED >= limit) winnerText = 'RED SYNDICATE VICTORY';
    } else if (LobbyConfig.mode === 'coop_survival') {
        if (Match.teamScores.GOLD >= limit * 2) winnerText = 'SYNDICATE GARRISON NEUTRALIZED';
    } else if (LobbyConfig.mode === 'live_twice') {
        const remaining = Match.entities.filter(e => !e.isWaveEnemy && (e.lives || 0) > 0);
        if (remaining.length === 1) winnerText = `${remaining[0].shortName} WINS THE ARENA`;
        else if (remaining.length === 0) winnerText = 'NO SURVIVORS';
    } else {
        const leader = Match.entities.find(e => e.kills >= limit);
        if (leader) winnerText = `${leader.shortName} WINS THE ARENA`;
    }

    if (winnerText) {
        endMatchDebrief(winnerText);
    }
}

function endMatchDebrief(winnerText, fromNet) {
    if (Match.state === 'DEBRIEF' && Match.winnerText === winnerText) return;
    Match.state = 'DEBRIEF';
    if (typeof syncBackgroundTicker === 'function') syncBackgroundTicker();
    Match.winnerText = winnerText;
    Match.watchOpen = false;
    releasePointerLock();
    clearHeldLocalInput();
    clearWorldTags();
    document.getElementById('ingame-hud').classList.add('hidden');
    document.getElementById('respawn-banner').classList.add('hidden');
    document.getElementById('watch-screen').classList.add('hidden');
    document.getElementById('debrief-screen').classList.remove('hidden');
    document.getElementById('debrief-room').textContent = NetworkAdapter.roomCode;
    document.getElementById('debrief-winner').textContent = winnerText;
    if (!fromNet && isHostedMatch() && isHost()) {
        NetworkAdapter.setRoomMatchState(true);
        NetworkAdapter.broadcastReliable(buildMatchEndPayload(winnerText));
    }

    const operatives = rankMatchOperatives();
    document.getElementById('debrief-table').innerHTML = operatives.map((e, i) => `
        <div class="flex items-center justify-between px-2 py-1 rounded ${e.isLocal ? 'bg-emerald-950/60 border border-emerald-500/50 text-emerald-200' : 'bg-slate-900/60 text-stone-200'}">
            <span>#${i + 1} ${escapeHtml(e.name)}</span>
            <span>KILLS: <b>${Math.max(0, finiteNum(e.kills, 0))}</b> &bull; DEATHS: <b>${Math.max(0, finiteNum(e.deaths, 0))}</b> &bull; HS: <b>${Math.max(0, finiteNum(e.headshots, 0))}</b>${LobbyConfig.mode === 'live_twice' ? ` &bull; LIVES: <b>${Math.max(0, finiteNum(e.lives, 0))}</b>` : ''}</span>
        </div>
    `).join('');

    const mostLethal = operatives[0] || Match.localPlayer;
    const bestShot = [...operatives].sort((a, b) => (b.shotsHit / Math.max(1, b.shotsFired)) - (a.shotsHit / Math.max(1, a.shotsFired)))[0] || mostLethal;
    const lemming = [...operatives].sort((a, b) => b.deaths - a.deaths)[0] || mostLethal;

    document.getElementById('debrief-awards').innerHTML = `
        <div><div class="text-amber-400 font-bold">MOST LETHAL</div><div class="text-stone-200">${escapeHtml(mostLethal.shortName)}</div></div>
        <div><div class="text-emerald-400 font-bold">DEADLIEST SHOT</div><div class="text-stone-200">${escapeHtml(bestShot.shortName)}</div></div>
        <div><div class="text-red-400 font-bold">LEMMING AWARD</div><div class="text-stone-200">${escapeHtml(lemming.shortName)}</div></div>
    `;
}

function toggleWatchMenu() {
    if (Match.state === 'PLAYING' && isHostedMatch()) {
        Match.watchOpen = !Match.watchOpen;
        if (Match.watchOpen) {
            releasePointerLock();
            clearHeldLocalInput();
            document.getElementById('watch-screen').classList.remove('hidden');
            fillWatchScoreboard();
        } else {
            document.getElementById('watch-screen').classList.add('hidden');
            updatePointerLockUI();
        }
        return;
    }
    if (Match.state === 'PLAYING') {
        Match.state = 'PAUSED';
        releasePointerLock();
        clearHeldLocalInput();
        document.getElementById('watch-screen').classList.remove('hidden');
        fillWatchScoreboard();
    } else if (Match.state === 'PAUSED') {
        Match.state = 'PLAYING';
        document.getElementById('watch-screen').classList.add('hidden');
        updatePointerLockUI();
    }
}

function fillWatchOptions() {
    const radarBtn = document.getElementById('watch-radar');
    const aimBtn = document.getElementById('watch-autoaim');
    const sensBtn = document.getElementById('watch-sens');
    if (radarBtn) radarBtn.textContent = `RADAR: ${LobbyConfig.radarEnabled ? 'ON' : 'OFF'}`;
    if (aimBtn) aimBtn.textContent = `AUTO-AIM: ${LobbyConfig.autoAimEnabled ? 'ON' : 'OFF'}`;
    if (sensBtn) sensBtn.textContent = `LOOK: ${Number(LobbyConfig.lookSens || 1).toFixed(1)}`;
}

function fillWatchScoreboard() {
    fillWatchOptions();
    document.getElementById('watch-room-code').textContent = `ROOM: ${NetworkAdapter.roomCode}`;
    const mins = String(Math.floor(Match.elapsed / 60)).padStart(2, '0');
    const secs = String(Math.floor(Match.elapsed % 60)).padStart(2, '0');
    document.getElementById('watch-clock').textContent = `${mins}:${secs} ELAPSED`;

    const ops = rankMatchOperatives();
    document.getElementById('watch-scoreboard-rows').innerHTML = ops.map(e => `
        <div class="flex items-center justify-between px-3 py-1.5 rounded bg-emerald-950/50 border border-emerald-500/30">
            <span class="${e.isLocal ? 'text-amber-300 font-bold' : 'text-emerald-200'}">${escapeHtml(e.name)}</span>
            <span>K: <b>${Math.max(0, finiteNum(e.kills, 0))}</b> | D: <b>${Math.max(0, finiteNum(e.deaths, 0))}</b> | HS: <b>${Math.max(0, finiteNum(e.headshots, 0))}</b></span>
        </div>
    `).join('');
}
