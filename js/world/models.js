// ============================================================================
// FIRST-PERSON VIEWMODEL & DETAILED 1997 N64 OPERATIVE CHARACTER MODELS
// ============================================================================
let fpWeaponParts = {};

function makeSmgViewmodel(metalDark, metalLight, gloveMat) {
    const gun = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.092, 0.27), metalDark);
    body.position.set(0, 0, -0.05);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.20, 8), metalLight);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.018, -0.26);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.046), metalLight);
    mag.position.set(0, -0.11, -0.03);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.05), metalDark);
    grip.position.set(0, -0.09, 0.05);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.10), gloveMat);
    hand.position.set(0, -0.12, 0.07);
    const flash = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.055, 0),
        new THREE.MeshBasicMaterial({ color: 0xffd25a })
    );
    flash.position.set(0, 0.018, -0.38);
    flash.visible = false;
    gun.add(body, barrel, mag, grip, hand, flash);
    gun.userData.flash = flash;
    return gun;
}

function buildFirstPersonWeaponMesh() {
    weaponViewGroup = new THREE.Group();
    weaponViewGroup.position.set(0.24, -0.22, -0.45);
    camera.add(weaponViewGroup);

    const metalDark = new THREE.MeshLambertMaterial({ color: 0x22262c });
    const metalLight = new THREE.MeshLambertMaterial({ color: 0x7b828c });
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x6b4423 });
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xf0c43c, emissive: 0x4a3500 });
    const gloveMat = new THREE.MeshLambertMaterial({ color: 0x1a1816 });

    const singleGun = new THREE.Group();
    weaponViewGroup.add(singleGun);

    // Hand / Glove grip
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.11), gloveMat);
    hand.position.set(0, -0.11, 0.06);
    singleGun.add(hand);

    // Main Receiver
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.10, 0.34), metalLight);
    body.position.set(0, 0, -0.06);
    singleGun.add(body);

    // Suppressor / Barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.36, 8), metalDark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.36);
    singleGun.add(barrel);

    // Wood Handguard (KF-7)
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.08, 0.26), woodMat);
    handguard.position.set(0, -0.01, -0.28);
    handguard.visible = false;
    singleGun.add(handguard);

    // Muzzle Flash Star
    const flash = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.07, 0),
        new THREE.MeshBasicMaterial({ color: 0xffd25a })
    );
    flash.position.set(0, 0.02, -0.58);
    flash.visible = false;
    singleGun.add(flash);

    const rightSmg = makeSmgViewmodel(metalDark, metalLight, gloveMat);
    rightSmg.position.set(0.16, -0.01, 0.02);
    rightSmg.visible = false;
    weaponViewGroup.add(rightSmg);

    const leftSmg = makeSmgViewmodel(metalDark, metalLight, gloveMat);
    leftSmg.position.set(-0.28, -0.01, 0.02);
    leftSmg.visible = false;
    weaponViewGroup.add(leftSmg);

    fpWeaponParts = {
        singleGun, body, barrel, handguard, flash,
        rightSmg, leftSmg,
        flashL: leftSmg.userData.flash,
        flashR: rightSmg.userData.flash,
        metalDark, metalLight, goldMat
    };
}

function hideFirstPersonMuzzleFlashes() {
    if (fpWeaponParts.flash) fpWeaponParts.flash.visible = false;
    if (fpWeaponParts.flashL) fpWeaponParts.flashL.visible = false;
    if (fpWeaponParts.flashR) fpWeaponParts.flashR.visible = false;
}

function showFirstPersonMuzzleFlashes(isDual, rounds) {
    hideFirstPersonMuzzleFlashes();
    if (isDual) {
        if (fpWeaponParts.flashR) fpWeaponParts.flashR.visible = true;
        if (rounds > 1 && fpWeaponParts.flashL) fpWeaponParts.flashL.visible = true;
    } else if (fpWeaponParts.flash) {
        fpWeaponParts.flash.visible = true;
    }
}

function updateFirstPersonWeaponVisual(weaponId) {
    if (!fpWeaponParts.body) return;
    const isGold = weaponId === 'aureate';
    const isRifle = weaponId === 'kf7';
    const isDual = weaponId === 'zmg';
    const isMag = weaponId === 'magnum';

    fpWeaponParts.singleGun.visible = !isDual;
    fpWeaponParts.rightSmg.visible = isDual;
    fpWeaponParts.leftSmg.visible = isDual;
    hideFirstPersonMuzzleFlashes();

    if (isDual) return;

    fpWeaponParts.body.material = isGold ? fpWeaponParts.goldMat : fpWeaponParts.metalLight;
    fpWeaponParts.barrel.material = isGold ? fpWeaponParts.goldMat : (isMag ? fpWeaponParts.metalLight : fpWeaponParts.metalDark);
    fpWeaponParts.barrel.scale.set(isMag ? 1.35 : 1, isRifle ? 1.35 : 1, isMag ? 1.35 : 1);
    fpWeaponParts.handguard.visible = isRifle;
}

function syncOperativeWeaponProp(ent) {
    if (!ent || !ent.mesh || !ent.mesh.userData) return;
    const ud = ent.mesh.userData;
    const isDual = ent.activeWeapon === 'zmg';
    const color = ent.activeWeapon === 'aureate' ? 0xffd700 : 0x1b1e23;
    if (ud.gunProp) {
        ud.gunProp.material.color.setHex(color);
        ud.gunProp.scale.set(isDual ? 0.82 : 1, isDual ? 0.82 : 1, isDual ? 0.62 : 1);
    }
    if (ud.gunPropL) {
        ud.gunPropL.visible = isDual;
        ud.gunPropL.material.color.setHex(color);
    }
}

// Detailed 1997 N64 Low-Poly Character Model with Hit Zones ('HEAD', 'BODY', 'LIMB')
function createOperativeMesh(charDef, entityId) {
    const root = new THREE.Group();

    const suitMat = new THREE.MeshLambertMaterial({ color: charDef.suit });
    const uniformFrontMat = new THREE.MeshLambertMaterial({ map: getOperativeUniformTex(charDef) });
    const faceMat = new THREE.MeshLambertMaterial({ map: getOperativeFaceTex(charDef) });
    const skinMat = new THREE.MeshLambertMaterial({ color: charDef.head });
    const hairMat = new THREE.MeshLambertMaterial({ color: charDef.hair });
    const bootMat = new THREE.MeshLambertMaterial({ color: 0x16181c });
    const gunMat = new THREE.MeshLambertMaterial({ color: 0x1b1e23 });

    const tagZone = (mesh, zone) => {
        mesh.userData = { entityId, hitZone: zone };
        return mesh;
    };

    // Upper Body Pivot (for N64 hit-flinch animation)
    const upperBody = new THREE.Group();
    upperBody.position.y = 0.86;
    root.add(upperBody);

    // Tapered Torso with Painted Front Uniform Texture
    const torsoMats = [suitMat, suitMat, suitMat, suitMat, suitMat, uniformFrontMat]; // -Z is forward
    const torso = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.66, 0.32), torsoMats), 'BODY');
    torso.position.y = 0.34;
    upperBody.add(torso);

    // Waist / Belt + Holster
    const waist = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.30), bootMat), 'BODY');
    waist.position.y = -0.02;
    upperBody.add(waist);

    // Neck + Head Group (supports DK Big Head Mode)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.72, 0);
    upperBody.add(headGroup);

    const headMats = [skinMat, skinMat, hairMat, skinMat, hairMat, faceMat];
    const headBox = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.32), headMats), 'HEAD');
    headBox.position.y = 0.18;
    headGroup.add(headBox);

    // 3D Low-Poly Nose Bridge
    const nose = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.07), skinMat), 'HEAD');
    nose.position.set(0, 0.17, -0.17);
    headGroup.add(nose);

    // Character-Specific Headgear / Hair
    if (charDef.id === 'guard') {
        // Soviet Fur Ushanka + Earflaps + Red Star
        const ushanka = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.17, 0.38), hairMat), 'HEAD');
        ushanka.position.y = 0.38;
        headGroup.add(ushanka);
        const flapL = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.16), hairMat), 'HEAD');
        flapL.position.set(-0.20, 0.24, 0.02);
        const flapR = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.16), hairMat), 'HEAD');
        flapR.position.set(0.20, 0.24, 0.02);
        const star = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.04), new THREE.MeshBasicMaterial({ color: 0xcc2222 })), 'HEAD');
        star.position.set(0, 0.38, -0.20);
        headGroup.add(flapL, flapR, star);
    } else if (charDef.id === 'kratz') {
        // Officer Beret
        const beret = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.10, 0.36), suitMat), 'HEAD');
        beret.position.set(0.03, 0.39, 0);
        beret.rotation.z = -0.14;
        headGroup.add(beret);
    } else if (charDef.id === 'natalya') {
        // Blonde Ponytail
        const topHair = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.10, 0.35), hairMat), 'HEAD');
        topHair.position.y = 0.37;
        const pony = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.14), hairMat), 'HEAD');
        pony.position.set(0, 0.16, 0.20);
        headGroup.add(topHair, pony);
    } else {
        // Jimmy Stonks 90s Swept Hair
        const hairTop = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.11, 0.36), hairMat), 'HEAD');
        hairTop.position.set(0, 0.37, 0.01);
        headGroup.add(hairTop);
    }

    if (LobbyConfig.bigHeadMode) {
        headGroup.scale.set(2.15, 2.15, 2.15);
    }

    // Arms + Third-Person Weapon Prop
    const armL = new THREE.Group();
    armL.position.set(-0.37, 0.56, 0);
    const armLMesh = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.54, 0.17), suitMat), 'LIMB');
    armLMesh.position.set(0, -0.22, -0.10);
    armLMesh.rotation.x = 0.55;
    armL.add(armLMesh);
    upperBody.add(armL);

    const armR = new THREE.Group();
    armR.position.set(0.37, 0.56, 0);
    const armRMesh = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.54, 0.17), suitMat), 'LIMB');
    armRMesh.position.set(0, -0.20, -0.14);
    armRMesh.rotation.x = 1.15;
    const gunProp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.10, 0.58), gunMat);
    gunProp.position.set(-0.04, -0.22, -0.45);
    armR.add(armRMesh, gunProp);
    upperBody.add(armR);

    const gunPropL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.36), gunMat.clone());
    gunPropL.position.set(0.04, -0.20, -0.38);
    gunPropL.visible = false;
    armL.add(gunPropL);

    // Hip-Pivoted Legs & Boots
    const makeLeg = (xOff) => {
        const hip = new THREE.Group();
        hip.position.set(xOff, 0.84, 0);
        const leg = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.62, 0.22), suitMat), 'LIMB');
        leg.position.y = -0.31;
        const boot = tagZone(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.28), bootMat), 'LIMB');
        boot.position.set(0, -0.72, -0.03);
        hip.add(leg, boot);
        root.add(hip);
        return hip;
    };

    const legL = makeLeg(-0.16);
    const legR = makeLeg( 0.16);

    root.userData = { upperBody, headGroup, legL, legR, gunProp, gunPropL, gunMat };
    return root;
}
