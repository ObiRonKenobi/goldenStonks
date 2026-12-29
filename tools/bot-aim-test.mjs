// Compare old vs new bot aim against standing and crouching local-player hit zones.
function hitZone(originY, aimY, dist, crouch) {
    const height = crouch ? 1.25 : 1.85;
    const t = dist / Math.max(0.001, dist);
    const y = originY + (aimY - originY) * t;
    const relY = y; // player feet at 0
    if (relY < 0 || relY > height) return 'MISS';
    if (relY >= height - 0.38) return 'HEAD';
    if (relY <= 0.65) return 'LIMB';
    return 'BODY';
}

function fail(msg) {
    throw new Error(msg);
}

const distances = [4, 8, 14, 22];
const cases = [
    { name: 'stand', crouch: false, oldAim: 1.3, newAim: 1.16 },
    { name: 'crouch', crouch: true, oldAim: 0.85, newAim: 0.76 }
];

let oldHeads = 0;
let newHeads = 0;
let oldHits = 0;
let newHits = 0;

cases.forEach(scenario => {
    distances.forEach(dist => {
        // Old bots built the shot direction from y+1.5, then fired from eye height 1.62.
        const oldZone = hitZone(1.62, scenario.oldAim + (1.62 - 1.5), dist, scenario.crouch);
        const newZone = hitZone(1.62, scenario.newAim, dist, scenario.crouch);
        if (oldZone !== 'MISS') oldHits++;
        if (newZone !== 'MISS') newHits++;
        if (oldZone === 'HEAD') oldHeads++;
        if (newZone === 'HEAD') newHeads++;
        if (newZone === 'HEAD') {
            fail(`new ${scenario.name} aim still headshots at ${dist}m`);
        }
        if (newZone !== 'BODY') {
            fail(`new ${scenario.name} aim expected BODY at ${dist}m, got ${newZone}`);
        }
    });
});

if (newHeads >= oldHeads && oldHeads > 0) {
    fail(`new aim did not reduce headshot geometry (${newHeads} vs ${oldHeads})`);
}

console.log('bot-aim-test ok', { oldHeads, newHeads, oldHits, newHits, samples: cases.length * distances.length });
