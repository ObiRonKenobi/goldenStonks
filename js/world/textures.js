// ============================================================================
// PROCEDURAL 1997 N64 TEXTURE GENERATORS (BILINEAR 64x64)
// ============================================================================
const TexCache = {};

function makeCanvasTex(key, size, drawFn, repeatX = 1, repeatY = 1) {
    if (TexCache[key]) return TexCache[key];
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    drawFn(g, size);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    if (repeatX > 1 || repeatY > 1) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
    }
    TexCache[key] = tex;
    return tex;
}

function getBunkerWallTex() {
    return makeCanvasTex('wall', 64, (g, s) => {
        g.fillStyle = '#474d56';
        g.fillRect(0, 0, s, s);
        for (let i = 0; i < 140; i++) {
            const v = 58 + Math.floor(Math.random() * 24);
            g.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
            g.fillRect(Math.random() * s, Math.random() * s, 3, 3);
        }
        g.strokeStyle = '#252a30';
        g.lineWidth = 2;
        g.strokeRect(2, 2, s - 4, s - 4);
        g.beginPath();
        g.moveTo(s / 2, 0); g.lineTo(s / 2, s);
        g.stroke();
        // Classic N64 bunker yellow hazard stripe
        g.fillStyle = '#9a7e24';
        g.fillRect(0, s - 14, s, 6);
        g.fillStyle = '#2c3138';
        g.fillRect(0, s - 8, s, 8);
    }, 1, 1);
}

function getFloorTileTex() {
    return makeCanvasTex('floor', 64, (g, s) => {
        g.fillStyle = '#383e47';
        g.fillRect(0, 0, s, s);
        g.strokeStyle = '#22262d';
        g.lineWidth = 2;
        g.strokeRect(1, 1, s - 2, s - 2);
        g.fillStyle = '#484f59';
        g.fillRect(6, 6, 4, 4);
        g.fillRect(s - 10, 6, 4, 4);
        g.fillRect(6, s - 10, 4, 4);
        g.fillRect(s - 10, s - 10, 4, 4);
    }, 14, 14);
}

function getGrateTex() {
    return makeCanvasTex('grate', 64, (g, s) => {
        g.fillStyle = '#2b3138';
        g.fillRect(0, 0, s, s);
        g.strokeStyle = '#5a636e';
        g.lineWidth = 2;
        for (let i = 0; i <= s; i += 8) {
            g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s); g.stroke();
            g.beginPath(); g.moveTo(0, i); g.lineTo(s, i); g.stroke();
        }
    }, 3, 3);
}

function getCrateTex() {
    return makeCanvasTex('crate', 64, (g, s) => {
        g.fillStyle = '#374832';
        g.fillRect(0, 0, s, s);
        g.strokeStyle = '#1f2b1c';
        g.lineWidth = 5;
        g.strokeRect(3, 3, s - 6, s - 6);
        g.beginPath();
        g.moveTo(6, 6); g.lineTo(s - 6, s - 6);
        g.stroke();
        g.fillStyle = '#9e8c3a';
        g.fillRect(14, 28, 36, 8);
    });
}

function getBlastDoorTex() {
    return makeCanvasTex('door', 64, (g, s) => {
        g.fillStyle = '#4a525c';
        g.fillRect(0, 0, s, s);
        g.strokeStyle = '#1d2228';
        g.lineWidth = 3;
        g.strokeRect(2, 2, s - 4, s - 4);
        g.fillStyle = '#6f2222';
        g.fillRect(8, 10, s - 16, 10);
        g.fillStyle = '#c5a038';
        g.fillRect(10, 13, s - 20, 4);
        g.strokeStyle = '#2d333b';
        g.beginPath();
        g.moveTo(8, 28); g.lineTo(s - 8, s - 8);
        g.moveTo(s - 8, 28); g.lineTo(8, s - 8);
        g.stroke();
    });
}

function getOperativeFaceTex(charDef) {
    return makeCanvasTex(`face_${charDef.id}`, 64, (g, s) => {
        const hex = '#' + charDef.head.toString(16).padStart(6, '0');
        g.fillStyle = hex;
        g.fillRect(0, 0, s, s);

        // Cheekbone / jaw shading (classic N64 low-res face contour)
        g.fillStyle = 'rgba(40, 20, 12, 0.16)';
        g.fillRect(0, 44, s, 20);
        g.fillRect(0, 0, 8, s);
        g.fillRect(s - 8, 0, 8, s);

        // Forehead hairline shadow
        g.fillStyle = '#' + charDef.hair.toString(16).padStart(6, '0');
        g.fillRect(0, 0, s, 12);
        if (charDef.id === 'natalya') {
            g.fillRect(0, 0, 10, 34);
            g.fillRect(s - 10, 0, 10, 34);
        }

        // Brows
        g.fillStyle = '#1a1410';
        g.fillRect(13, 19, 13, 4);
        g.fillRect(38, 19, 13, 4);

        // Eyes
        g.fillStyle = '#e8e8e2';
        g.fillRect(15, 24, 10, 6);
        g.fillRect(39, 24, 10, 6);
        g.fillStyle = charDef.id === 'natalya' ? '#2c688a' : '#1b2833';
        g.fillRect(18, 25, 5, 5);
        g.fillRect(42, 25, 5, 5);

        // Nose bridge shadow
        g.fillStyle = 'rgba(55, 25, 10, 0.28)';
        g.fillRect(29, 24, 6, 15);

        // Character-specific facial details
        if (charDef.id === 'jimmy') {
            g.fillStyle = 'rgba(30, 22, 18, 0.2)';
            g.fillRect(14, 45, 36, 14); // 5-o'clock spy stubble
            g.fillStyle = '#5c3329';
            g.fillRect(23, 47, 18, 4);
        } else if (charDef.id === 'natalya') {
            g.fillStyle = '#a8444b';
            g.fillRect(24, 47, 16, 5);
        } else if (charDef.id === 'kratz') {
            // Dueling scar & goatee
            g.strokeStyle = '#752525';
            g.lineWidth = 2;
            g.beginPath(); g.moveTo(46, 16); g.lineTo(39, 44); g.stroke();
            g.fillStyle = '#191919';
            g.fillRect(22, 43, 20, 4);
            g.fillRect(25, 50, 14, 10);
        } else {
            // Siberian Guard winter mustache
            g.fillStyle = '#2b2018';
            g.fillRect(19, 42, 26, 6);
            g.fillStyle = '#5a2d24';
            g.fillRect(25, 49, 14, 3);
        }
    });
}

function getOperativeUniformTex(charDef) {
    return makeCanvasTex(`suit_${charDef.id}`, 64, (g, s) => {
        const suitHex = '#' + charDef.suit.toString(16).padStart(6, '0');
        const accHex = '#' + charDef.accent.toString(16).padStart(6, '0');
        g.fillStyle = suitHex;
        g.fillRect(0, 0, s, s);

        if (charDef.id === 'jimmy') {
            // Tuxedo shirt V + black tie + pocket square
            g.fillStyle = accHex;
            g.beginPath();
            g.moveTo(22, 0); g.lineTo(42, 0); g.lineTo(32, 34); g.closePath();
            g.fill();
            g.fillStyle = '#0e1014';
            g.fillRect(30, 2, 4, 28);
            g.fillStyle = '#f2f2f2';
            g.fillRect(44, 16, 8, 3);
        } else if (charDef.id === 'natalya') {
            // Tactical MI-6 jacket + badge
            g.fillStyle = accHex;
            g.fillRect(28, 0, 8, s);
            g.fillStyle = '#d4af37';
            g.fillRect(42, 16, 8, 10);
        } else if (charDef.id === 'kratz') {
            // Gold-trimmed Syndicate officer coat
            g.fillStyle = accHex;
            g.fillRect(29, 0, 6, s);
            g.fillRect(8, 14, 14, 3);
            g.fillRect(42, 14, 14, 3);
        } else {
            // Cross-belted Soviet greatcoat
            g.strokeStyle = '#1b1d1a';
            g.lineWidth = 6;
            g.beginPath(); g.moveTo(6, 0); g.lineTo(58, s); g.stroke();
            g.fillStyle = '#1b1d1a';
            g.fillRect(0, 44, s, 8);
            g.fillStyle = '#c5a038';
            g.fillRect(27, 44, 10, 8);
        }
    });
}
