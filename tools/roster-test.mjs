// Repeatable roster checks for 1-4 humans, both bot-fill policies, and Surprise rematches.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const context = {
    CHARACTERS: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }],
    NetworkAdapter: { localSlotIndex: 0, mode: 'LOCAL_SIMULATION', role: null },
    console
};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'js/config/lobby.js'), 'utf8'), context);
context.LobbyConfig = vm.runInContext('LobbyConfig', context);
context.buildRoundRoster = vm.runInContext('buildRoundRoster', context);
context.isHumanSlot = vm.runInContext('isHumanSlot', context);

function fail(msg) {
    throw new Error(msg);
}

function resetSlots(humans, teams) {
    context.LobbyConfig.botFill = 'balance';
    context.LobbyConfig.mode = 'squad_versus';
    context.LobbyConfig.slots.forEach((slot, idx) => {
        const human = humans.includes(idx);
        slot.idx = idx;
        slot.peerId = human ? `p${idx}` : null;
        slot.type = idx === 0 && human ? 'LOCAL' : (human ? 'REMOTE' : 'BOT');
        slot.team = (teams && teams[idx]) || (idx < 2 ? 'GOLD' : 'RED');
        slot.tag = '';
        slot.active = human || slot.type === 'BOT';
        if (idx === 0) {
            slot.type = 'LOCAL';
            slot.peerId = 'p0';
        }
    });
}

function snapshot() {
    return context.LobbyConfig.slots.map(s => ({
        idx: s.idx,
        type: s.type,
        team: s.team,
        active: !!s.active,
        human: context.isHumanSlot(s)
    }));
}

function activeSummary() {
    const active = snapshot().filter(s => s.active);
    return {
        count: active.length,
        humans: active.filter(s => s.human).length,
        bots: active.filter(s => s.type === 'BOT').length,
        gold: active.filter(s => s.team === 'GOLD').length,
        red: active.filter(s => s.team === 'RED').length,
        open: snapshot().filter(s => s.type === 'OPEN').length,
        types: active.map(s => s.type).join(',')
    };
}

function expect(label, cond, detail) {
    if (!cond) fail(`${label}: ${detail || 'failed'}`);
}

// Solo always fills bots.
resetSlots([0]);
context.LobbyConfig.mode = 'squad_versus';
context.buildRoundRoster();
let sum = activeSummary();
expect('solo squad fill', sum.count === 4 && sum.bots === 3, JSON.stringify(sum));

// Two humans, balance, squad: 1v1 no bots.
resetSlots([0, 1], { 0: 'GOLD', 1: 'RED' });
context.LobbyConfig.botFill = 'balance';
context.LobbyConfig.mode = 'squad_versus';
context.buildRoundRoster();
sum = activeSummary();
expect('2p balance squad 1v1', sum.count === 2 && sum.bots === 0 && sum.gold === 1 && sum.red === 1, JSON.stringify(sum));

resetSlots([0, 1], { 0: 'GOLD', 1: 'GOLD' });
context.buildRoundRoster();
sum = activeSummary();
expect('2p same team rebalance', sum.gold === 1 && sum.red === 1 && sum.bots === 0, JSON.stringify(sum));

// Two humans fill all: 2v2.
resetSlots([0, 1], { 0: 'GOLD', 1: 'RED' });
context.LobbyConfig.botFill = 'fill';
context.buildRoundRoster();
sum = activeSummary();
expect('2p fill squad 2v2', sum.count === 4 && sum.bots === 2 && sum.gold === 2 && sum.red === 2, JSON.stringify(sum));

// Three humans balance squad: 2v2 with one bot on the smaller team.
resetSlots([0, 1, 2], { 0: 'GOLD', 1: 'GOLD', 2: 'RED' });
context.LobbyConfig.botFill = 'balance';
context.LobbyConfig.mode = 'squad_versus';
context.buildRoundRoster();
sum = activeSummary();
expect('3p balance squad 2v2', sum.count === 4 && sum.humans === 3 && sum.bots === 1 && sum.gold === 2 && sum.red === 2, JSON.stringify(sum));
expect('3p bot on smaller team', context.LobbyConfig.slots.find(s => s.type === 'BOT').team === 'RED', snapshot());

// Three humans FFA balance: humans only.
context.LobbyConfig.mode = 'ffa';
context.buildRoundRoster();
sum = activeSummary();
expect('3p balance ffa', sum.count === 3 && sum.bots === 0 && sum.open === 1, JSON.stringify(sum));

// Surprise rematch sequence: squad -> FFA -> squad, no leftover bot.
context.LobbyConfig.mode = 'squad_versus';
context.buildRoundRoster();
const squadA = activeSummary();
context.LobbyConfig.mode = 'ffa';
context.buildRoundRoster();
const ffa = activeSummary();
context.LobbyConfig.mode = 'squad_versus';
context.buildRoundRoster();
const squadB = activeSummary();
expect('surprise squad A', squadA.bots === 1 && squadA.count === 4, JSON.stringify(squadA));
expect('surprise ffa no bot', ffa.bots === 0 && ffa.count === 3, JSON.stringify(ffa));
expect('surprise squad B', squadB.bots === 1 && squadB.count === 4, JSON.stringify(squadB));

// Four humans: no bots in either policy.
resetSlots([0, 1, 2, 3]);
context.LobbyConfig.botFill = 'balance';
context.LobbyConfig.mode = 'squad_versus';
context.buildRoundRoster();
sum = activeSummary();
expect('4p balance', sum.count === 4 && sum.bots === 0, JSON.stringify(sum));
context.LobbyConfig.botFill = 'fill';
context.buildRoundRoster();
sum = activeSummary();
expect('4p fill', sum.count === 4 && sum.bots === 0, JSON.stringify(sum));

// Gap after a departure: humans in slots 0 and 2.
resetSlots([0, 2], { 0: 'GOLD', 2: 'RED' });
context.LobbyConfig.botFill = 'balance';
context.LobbyConfig.mode = 'ffa';
context.buildRoundRoster();
sum = activeSummary();
expect('gap ffa humans only', sum.count === 2 && sum.bots === 0 && context.LobbyConfig.slots[1].type === 'OPEN', JSON.stringify(snapshot()));

// Co-op balance: humans only, waves stay separate.
resetSlots([0, 1, 2]);
context.LobbyConfig.mode = 'coop_survival';
context.LobbyConfig.botFill = 'balance';
context.buildRoundRoster();
sum = activeSummary();
expect('3p coop balance', sum.count === 3 && sum.bots === 0, JSON.stringify(sum));

// Aureate / live twice balance: humans only.
['aureate_gun', 'live_twice'].forEach(mode => {
    context.LobbyConfig.mode = mode;
    context.buildRoundRoster();
    sum = activeSummary();
    expect(`3p ${mode} balance`, sum.count === 3 && sum.bots === 0, JSON.stringify(sum));
});

console.log('roster-test ok');
