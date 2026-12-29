// ============================================================================
// THREE.JS SCENE, ARENA GEOMETRY & COLLISION SYSTEM
// ============================================================================
let scene, camera, renderer;
let arenaGroup = null;
let dynamicGroup = null;
let weaponViewGroup = null;

const ARENA_HALF = 24;
const CATWALK_Y = 3.6;

let staticColliders = []; // { minX, maxX, minZ, maxZ, maxY, isCrate }
let blastDoors = [];      // { mesh, x, z, baseX, openAmount, isOpen, axis }
let pickups = [];         // { id, type, weaponId, mesh, pos, active, respawnTimer }
let activeMines = [];     // { mesh, led, pos, ownerId, team, armTimer, exploded }
let bulletsFX = [];       // { mesh, life }
let decalsFX = [];        // { mesh, life }

const SPAWN_POINTS = [
    { x: -18, z: -18, y: 0, yaw: -Math.PI * 0.75, team: 'GOLD' },
    { x: -18, z:  18, y: 0, yaw: -Math.PI * 0.25, team: 'GOLD' },
    { x:  18, z:  18, y: 0, yaw:  Math.PI * 0.25, team: 'RED'  },
    { x:  18, z: -18, y: 0, yaw:  Math.PI * 0.75, team: 'RED'  },
    { x:   0, z: -19, y: 0, yaw:  Math.PI,        team: 'ANY'  },
    { x:   0, z:  19, y: 0, yaw:  0,              team: 'ANY'  },
    { x: -19, z:   0, y: 0, yaw: -Math.PI * 0.5,  team: 'ANY'  },
    { x:  19, z:   0, y: 0, yaw:  Math.PI * 0.5,  team: 'ANY'  }
];

function initThree() {
    const wrap = document.getElementById('gl-canvas-wrap');
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141921);
    scene.fog = new THREE.FogExp2(0x141921, 0.034);

    camera = new THREE.PerspectiveCamera(68, 4 / 3, 0.08, 120);
    camera.rotation.order = 'YXZ';
    scene.add(camera);

    try {
        renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    } catch (err) {
        renderer = null;
    }
    if (!renderer || !renderer.getContext()) {
        wrap.innerHTML = '<div class="w-full h-full flex items-center justify-center text-amber-300 text-sm tracking-widest p-6 text-center">WEBGL UNAVAILABLE // THIS ARENA NEEDS A DESKTOP BROWSER WITH WEBGL</div>';
        return;
    }
    renderer.setPixelRatio(1);
    renderer.setSize(480, 360, false);
    wrap.innerHTML = '';
    wrap.appendChild(renderer.domElement);

    const amb = new THREE.AmbientLight(0x8892a2, 0.85);
    scene.add(amb);

    const dir = new THREE.DirectionalLight(0xdce6f5, 0.72);
    dir.position.set(14, 28, 12);
    scene.add(dir);

    const warmFill = new THREE.PointLight(0xffb85c, 0.55, 34);
    warmFill.position.set(0, 7.5, 0);
    scene.add(warmFill);

    arenaGroup = new THREE.Group();
    dynamicGroup = new THREE.Group();
    scene.add(arenaGroup);
    scene.add(dynamicGroup);

    buildFirstPersonWeaponMesh();
    buildBunkerComplexArena();

    window.addEventListener('resize', () => {
        const w = wrap.clientWidth || 800;
        const h = wrap.clientHeight || 600;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(480, 360, false);
    });
}

function addStaticBox(x, y, z, w, h, d, mat, collidable = true, isCrate = false) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.userData = { isWorld: true };
    arenaGroup.add(mesh);
    if (collidable) {
        staticColliders.push({
            minX: x - w / 2, maxX: x + w / 2,
            minZ: z - d / 2, maxZ: z + d / 2,
            maxY: y + h / 2,
            isCrate
        });
    }
    return mesh;
}

function buildBunkerComplexArena() {
    while (arenaGroup.children.length) arenaGroup.remove(arenaGroup.children[0]);
    staticColliders = [];
    blastDoors = [];

    const wallMat = new THREE.MeshLambertMaterial({ map: getBunkerWallTex() });
    const floorMat = new THREE.MeshLambertMaterial({ map: getFloorTileTex() });
    const ceilMat = new THREE.MeshLambertMaterial({ color: 0x1e232a });
    const grateMat = new THREE.MeshLambertMaterial({ map: getGrateTex() });
    const crateMat = new THREE.MeshLambertMaterial({ map: getCrateTex() });
    const doorMat = new THREE.MeshLambertMaterial({ map: getBlastDoorTex() });
    const railMat = new THREE.MeshLambertMaterial({ color: 0x6c7580 });

    // Main Floor & High Ceiling
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.userData = { isWorld: true };
    arenaGroup.add(floor);

    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2), ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 9.5;
    arenaGroup.add(ceil);

    // Outer Perimeter Bunker Walls
    addStaticBox(0, 4.75, -ARENA_HALF, ARENA_HALF * 2, 9.5, 1.2, wallMat);
    addStaticBox(0, 4.75,  ARENA_HALF, ARENA_HALF * 2, 9.5, 1.2, wallMat);
    addStaticBox(-ARENA_HALF, 4.75, 0, 1.2, 9.5, ARENA_HALF * 2, wallMat);
    addStaticBox( ARENA_HALF, 4.75, 0, 1.2, 9.5, ARENA_HALF * 2, wallMat);

    // Corner Tactical Rooms (NW & SE rooms with sliding blast doors)
    // NW Room (-24..-10, -24..-10)
    addStaticBox(-10, 2.5, -19.5, 0.9, 5.0, 9.0, wallMat);
    addStaticBox(-19.5, 2.5, -10, 9.0, 5.0, 0.9, wallMat);
    addStaticBox(-12.5, 2.5, -10, 5.0, 5.0, 0.9, wallMat); // doorway gap at x=-15..-10? Actually gap between -15 and -10
    createBlastDoor(-10, -12.5, 'z', doorMat);

    // SE Room (10..24, 10..24)
    addStaticBox(10, 2.5, 19.5, 0.9, 5.0, 9.0, wallMat);
    addStaticBox(19.5, 2.5, 10, 9.0, 5.0, 0.9, wallMat);
    addStaticBox(12.5, 2.5, 10, 5.0, 5.0, 0.9, wallMat);
    createBlastDoor(10, 12.5, 'z', doorMat);

    // Central Elevated Catwalk Platform (x: -5.5..5.5, z: -5.5..5.5, y: 3.6)
    const catwalk = new THREE.Mesh(new THREE.BoxGeometry(11, 0.4, 11), grateMat);
    catwalk.position.set(0, CATWALK_Y - 0.2, 0);
    catwalk.userData = { isWorld: true };
    arenaGroup.add(catwalk);

    // 4 Support Pillars under Catwalk
    [[-4.8, -4.8], [4.8, -4.8], [-4.8, 4.8], [4.8, 4.8]].forEach(([px, pz]) => {
        addStaticBox(px, (CATWALK_Y - 0.2) / 2, pz, 0.9, CATWALK_Y - 0.2, 0.9, wallMat);
    });

    // North & South Sloped Ramps up to Catwalk
    // North Ramp: z from -13.5 (y=0) to -5.5 (y=3.6), width 4.0
    const rampLen = Math.hypot(8.0, CATWALK_Y);
    const rampAngle = Math.atan2(CATWALK_Y, 8.0);

    const northRamp = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.3, rampLen), grateMat);
    northRamp.position.set(0, CATWALK_Y / 2 - 0.15, -9.5);
    northRamp.rotation.x = -rampAngle;
    northRamp.userData = { isWorld: true };
    arenaGroup.add(northRamp);

    const southRamp = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.3, rampLen), grateMat);
    southRamp.position.set(0, CATWALK_Y / 2 - 0.15, 9.5);
    southRamp.rotation.x = rampAngle;
    southRamp.userData = { isWorld: true };
    arenaGroup.add(southRamp);

    // Catwalk Side Railings (East & West edges, leaving North/South ramps open)
    const railW = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.9, 10.6), railMat);
    railW.position.set(-5.35, CATWALK_Y + 0.45, 0);
    arenaGroup.add(railW);
    const railE = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.9, 10.6), railMat);
    railE.position.set(5.35, CATWALK_Y + 0.45, 0);
    arenaGroup.add(railE);

    // Tactical Military Cover Crates (Jumpable! 1.5m - 1.7m tall)
    [
        [-11,  6, 2.2, 1.5, 2.2],
        [ 11, -6, 2.2, 1.5, 2.2],
        [ -7,  14, 2.4, 1.6, 1.8],
        [  7, -14, 2.4, 1.6, 1.8],
        [-16,  0, 2.0, 1.5, 2.6],
        [ 16,  0, 2.0, 1.5, 2.6],
        [  0,  0, 1.6, 1.2, 1.6] // Under-catwalk cover crate
    ].forEach(([cx, cz, w, h, d]) => {
        addStaticBox(cx, h / 2, cz, w, h, d, crateMat, true, true);
    });
}

function createBlastDoor(x, z, axis, mat) {
    const w = axis === 'z' ? 0.55 : 4.2;
    const d = axis === 'z' ? 4.2 : 0.55;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 4.2, d), mat);
    mesh.position.set(x, 2.1, z);
    mesh.userData = { isWorld: true, blocksShots: true };
    arenaGroup.add(mesh);

    blastDoors.push({
        mesh, x, z, baseY: 2.1, openAmount: 0, isOpen: false, autoCloseTimer: 0, w, d
    });
}

// Compute exact floor elevation (Ground, Catwalk, Ramps, or Vaulted Crates)
function getArenaFloorHeight(x, z, currentY = 0) {
    let h = 0;

    // Central Catwalk top
    if (Math.abs(x) <= 5.5 && Math.abs(z) <= 5.5 && currentY >= CATWALK_Y - 1.35) {
        h = Math.max(h, CATWALK_Y);
    }

    // North Ramp (z: -13.5 to -5.5)
    if (Math.abs(x) <= 2.1 && z >= -13.5 && z <= -5.5) {
        const t = (z - (-13.5)) / 8.0;
        const rampY = Math.max(0, Math.min(CATWALK_Y, t * CATWALK_Y));
        if (currentY >= rampY - 1.2) h = Math.max(h, rampY);
    }

    // South Ramp (z: 5.5 to 13.5)
    if (Math.abs(x) <= 2.1 && z >= 5.5 && z <= 13.5) {
        const t = (13.5 - z) / 8.0;
        const rampY = Math.max(0, Math.min(CATWALK_Y, t * CATWALK_Y));
        if (currentY >= rampY - 1.2) h = Math.max(h, rampY);
    }

    // Jumpable Crates
    for (let i = 0; i < staticColliders.length; i++) {
        const c = staticColliders[i];
        if (c.isCrate && x >= c.minX - 0.25 && x <= c.maxX + 0.25 && z >= c.minZ - 0.25 && z <= c.maxZ + 0.25) {
            if (currentY >= c.maxY - 0.55) {
                h = Math.max(h, c.maxY);
            }
        }
    }
    return h;
}

function resolveHorizontalCollisions(pos, radius = 0.52) {
    // Clamp inside outer walls
    pos.x = Math.max(-ARENA_HALF + 1.1, Math.min(ARENA_HALF - 1.1, pos.x));
    pos.z = Math.max(-ARENA_HALF + 1.1, Math.min(ARENA_HALF - 1.1, pos.z));

    const pushOutBox = (minX, maxX, minZ, maxZ, maxY) => {
        if (pos.y >= maxY - 0.42) return; // Standing on top of crate/obstacle
        const closestX = Math.max(minX, Math.min(pos.x, maxX));
        const closestZ = Math.max(minZ, Math.min(pos.z, maxZ));
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius) {
            const dist = Math.sqrt(distSq);
            if (dist > 0.0001) {
                const push = radius - dist;
                pos.x += (dx / dist) * push;
                pos.z += (dz / dist) * push;
            } else {
                pos.x += radius;
            }
        }
    };

    for (let i = 0; i < staticColliders.length; i++) {
        const c = staticColliders[i];
        pushOutBox(c.minX, c.maxX, c.minZ, c.maxZ, c.maxY);
    }

    for (let i = 0; i < blastDoors.length; i++) {
        const d = blastDoors[i];
        if (d.openAmount < 0.72) {
            pushOutBox(d.x - d.w / 2, d.x + d.w / 2, d.z - d.d / 2, d.z + d.d / 2, 4.2);
        }
    }
}
