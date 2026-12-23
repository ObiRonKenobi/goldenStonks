// ============================================================================
// WEB AUDIO SYNTHESIZER (1997 N64 SFX + MULTI-SECTION SPY SOUNDTRACK)
// ============================================================================
const SoundFX = {
    ctx: null,
    sfxOn: true,
    musicOn: true,
    musicTimer: null,
    musicGain: null,
    sfxBus: null,
    nextNoteTime: 0,
    stepIdx: 0,
    noiseBuffer: null,
    n64NoiseBuffer: null,
    driveCurve: null,
    smgPanToggle: 1,

    init() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioCtx();
            const sr = this.ctx.sampleRate;
            const len = sr * 1.2;

            // Crisp broadband noise buffer (transients & room tails)
            const buf = this.ctx.createBuffer(1, len, sr);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
            this.noiseBuffer = buf;

            // Authentic 1997 N64 ~14kHz sample-and-hold crunched noise buffer for gritty PCM-style gunfire
            const n64Buf = this.ctx.createBuffer(1, len, sr);
            const n64Data = n64Buf.getChannelData(0);
            const holdSamples = Math.max(2, Math.round(sr / 14500));
            let held = 0;
            for (let i = 0; i < len; i++) {
                if (i % holdSamples === 0) {
                    // Quantize slightly to mimic 1997 N64 ADPCM grit
                    held = Math.round((Math.random() * 2 - 1) * 16) / 16;
                }
                n64Data[i] = held;
            }
            this.n64NoiseBuffer = n64Buf;

            // Hard-punch waveshaper curve for realistic gunpowder crack without arcade synth tone
            const samples = 512;
            const curve = new Float32Array(samples);
            for (let i = 0; i < samples; i++) {
                const x = (i * 2) / samples - 1;
                curve[i] = Math.tanh(x * 4.5);
            }
            this.driveCurve = curve;

            // Dedicated SFX master bus with compressor so gunshots punch loudly over the music
            const comp = this.ctx.createDynamicsCompressor();
            comp.threshold.value = -10;
            comp.knee.value = 12;
            comp.ratio.value = 6;
            comp.attack.value = 0.002;
            comp.release.value = 0.12;

            this.sfxBus = this.ctx.createGain();
            this.sfxBus.gain.value = 1.25;
            this.sfxBus.connect(comp);
            comp.connect(this.ctx.destination);

            // Lower music mix so gunfire and combat cues always cut cleanly through
            this.musicGain = this.ctx.createGain();
            this.musicGain.gain.value = this.musicOn ? 0.36 : 0.0;
            this.musicGain.connect(this.ctx.destination);
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        this.startMusicLoop();
    },

    setMusicEnabled(enabled) {
        this.musicOn = enabled;
        if (this.musicGain && this.ctx) {
            this.musicGain.gain.setTargetAtTime(enabled ? 0.36 : 0.0, this.ctx.currentTime, 0.04);
        }
    },

    // Helper: create a filtered noise burst layer (supports N64-crunched or crisp noise)
    _noiseLayer(dest, startT, dur, filterType, freqStart, freqEnd, q, gainAmt, attack = 0.0015, useN64 = true) {
        const buffer = (useN64 && this.n64NoiseBuffer) ? this.n64NoiseBuffer : this.noiseBuffer;
        if (!buffer) return;
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        const offset = Math.random() * 0.4;
        const flt = this.ctx.createBiquadFilter();
        flt.type = filterType;
        flt.Q.value = q;
        flt.frequency.setValueAtTime(freqStart, startT);
        if (freqEnd !== freqStart) {
            flt.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), startT + dur);
        }
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, startT);
        g.gain.linearRampToValueAtTime(gainAmt, startT + attack);
        g.gain.exponentialRampToValueAtTime(0.001, startT + dur);

        src.connect(flt);
        flt.connect(g);
        g.connect(dest);
        src.start(startT, offset, dur + 0.02);
    },

    // Helper: subtle low-end gunpowder chest thump or brief metallic action click
    _toneLayer(dest, startT, dur, type, fStart, fEnd, gainAmt) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(fStart, startT);
        if (fEnd !== fStart) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), startT + dur);
        }
        g.gain.setValueAtTime(gainAmt, startT);
        g.gain.exponentialRampToValueAtTime(0.001, startT + dur);
        osc.connect(g);
        g.connect(dest);
        osc.start(startT);
        osc.stop(startT + dur + 0.01);
    },

    // Authentic 1997 N64 PCM-Style Gunshot Synthesizer (Distance Muffling + Stereo Panning)
    playShoot(kind = 'silenced', vol = 1.0, distMuffle = 0.0, panVal = 0.0) {
        if (!this.sfxOn || !this.ctx || !this.sfxBus) return;
        const t = this.ctx.currentTime;
        const pitchVar = 0.96 + Math.random() * 0.08;

        // Per-shot gain + distance low-pass filter (distant shots lose high-end crack)
        const shotGain = this.ctx.createGain();
        shotGain.gain.value = vol;

        const distFilter = this.ctx.createBiquadFilter();
        distFilter.type = 'lowpass';
        // Close shots keep authentic N64 5.8kHz rolloff; far shots muffle down toward 950Hz
        distFilter.frequency.value = Math.max(900, 5800 * Math.pow(1 - distMuffle * 0.84, 1.5));

        const shaper = this.ctx.createWaveShaper();
        shaper.curve = this.driveCurve;
        shaper.oversample = '2x';

        let outNode = shotGain;
        shotGain.connect(distFilter);

        if (this.ctx.createStereoPanner) {
            const pan = this.ctx.createStereoPanner();
            let finalPan = panVal;
            if (kind === 'smg' && distMuffle < 0.05) {
                this.smgPanToggle *= -1;
                finalPan = this.smgPanToggle * 0.24; // Akimbo Left/Right ZMG-9mm
            }
            pan.pan.value = Math.max(-0.9, Math.min(0.9, finalPan));
            distFilter.connect(pan);
            pan.connect(this.sfxBus);
        } else {
            distFilter.connect(this.sfxBus);
        }
        shaper.connect(outNode);

        if (kind === 'silenced') {
            // S-9 SILENCED (1997 PP7 Silenced): crisp, dry, tight "pffft-chk" air snap
            this._noiseLayer(outNode, t, 0.052, 'bandpass', 2400 * pitchVar, 1100, 1.3, 0.62, 0.001, true);
            this._noiseLayer(outNode, t, 0.022, 'highpass', 3200, 2000, 0.9, 0.26, 0.001, false);
            this._toneLayer(outNode, t, 0.042, 'sine', 145 * pitchVar, 58, 0.34);
            // Dry slide snap
            this._noiseLayer(outNode, t + 0.014, 0.022, 'bandpass', 4100 * pitchVar, 2800, 2.2, 0.16, 0.001, false);

        } else if (kind === 'rifle') {
            // KF-7 SOVIET (1997 AK-47): gritty, punchy N64 mid-low bark + bolt rattle + bunker tail
            this._noiseLayer(shaper, t, 0.024, 'bandpass', 2300 * pitchVar, 1200, 0.7, 0.72, 0.001, true);
            this._noiseLayer(shaper, t, 0.145, 'lowpass', 1950 * pitchVar, 360, 0.8, 0.78, 0.001, true);
            this._toneLayer(shaper, t, 0.085, 'sine', 148 * pitchVar, 46, 0.55);
            // Metallic AK receiver rattle
            this._noiseLayer(outNode, t + 0.018, 0.04, 'bandpass', 3100 * pitchVar, 1900, 2.5, 0.14, 0.001, true);
            // Concrete bunker decay
            this._noiseLayer(outNode, t + 0.022, 0.24, 'lowpass', 820, 210, 0.6, 0.22, 0.008, true);

        } else if (kind === 'smg') {
            // DUAL ZMG-9MM: snappy, tight rapid-fire 9mm pop with crisp mechanical chatter
            this._noiseLayer(shaper, t, 0.068, 'bandpass', 2800 * pitchVar, 950, 0.9, 0.68, 0.001, true);
            this._toneLayer(shaper, t, 0.045, 'sine', 190 * pitchVar, 68, 0.38);
            this._noiseLayer(outNode, t + 0.01, 0.024, 'highpass', 3400, 2200, 1.0, 0.16, 0.001, true);
            this._noiseLayer(outNode, t + 0.015, 0.11, 'lowpass', 950, 280, 0.7, 0.14, 0.006, true);

        } else if (kind === 'magnum') {
            // COUGAR .44 MAGNUM: thunderous N64 hand-cannon CRACK-BOOM + heavy bunker echo
            this._noiseLayer(shaper, t, 0.042, 'highpass', 1800 * pitchVar, 650, 0.6, 0.85, 0.001, false);
            this._noiseLayer(shaper, t, 0.25, 'lowpass', 1650 * pitchVar, 200, 0.75, 0.95, 0.0015, true);
            this._toneLayer(shaper, t, 0.22, 'sine', 125 * pitchVar, 28, 0.85);
            this._noiseLayer(outNode, t + 0.032, 0.48, 'lowpass', 640, 130, 0.5, 0.36, 0.012, true);

        } else if (kind === 'aureate') {
            // THE AUREATE GUN: heavy single-shot dense crack + subtle classy brass resonance
            this._noiseLayer(shaper, t, 0.17, 'lowpass', 2400 * pitchVar, 380, 0.75, 0.85, 0.001, true);
            this._noiseLayer(shaper, t, 0.03, 'highpass', 2600, 1100, 0.8, 0.55, 0.001, false);
            this._toneLayer(shaper, t, 0.16, 'sine', 140 * pitchVar, 36, 0.72);
            // Subtle metallic gold chamber ring (buried inside the gunshot, not arcade-y)
            this._toneLayer(outNode, t + 0.005, 0.26, 'sine', 1568 * pitchVar, 1550, 0.09);
            this._noiseLayer(outNode, t + 0.025, 0.34, 'lowpass', 780, 190, 0.6, 0.26, 0.01, true);
        }
    },

    playReload(kind = 'silenced') {
        if (!this.sfxOn || !this.ctx || !this.sfxBus) return;
        const t = this.ctx.currentTime;
        if (kind === 'magnum') {
            this._noiseLayer(this.sfxBus, t, 0.035, 'bandpass', 2200, 1400, 2.5, 0.22, 0.001, true);
            this._noiseLayer(this.sfxBus, t + 0.14, 0.055, 'bandpass', 2900, 1800, 2.0, 0.20, 0.002, true);
            this._noiseLayer(this.sfxBus, t + 0.30, 0.04, 'bandpass', 1800, 900, 2.2, 0.28, 0.001, true);
        } else {
            // Tactile mag-out -> mag-seat thud -> metallic bolt/slide rack
            this._noiseLayer(this.sfxBus, t, 0.032, 'bandpass', 2400, 1500, 2.2, 0.20, 0.001, true);
            this._toneLayer(this.sfxBus, t + 0.14, 0.05, 'sine', 210, 85, 0.24);
            this._noiseLayer(this.sfxBus, t + 0.26, 0.055, 'bandpass', 3200, 1700, 1.8, 0.26, 0.001, true);
        }
    },

    playFootstep(crouched = false) {
        if (!this.sfxOn || !this.ctx || !this.sfxBus) return;
        const t = this.ctx.currentTime;
        this._noiseLayer(this.sfxBus, t, crouched ? 0.035 : 0.055, 'lowpass', crouched ? 280 : 420, 180, 0.9, crouched ? 0.08 : 0.13, 0.002, true);
    },

    playRadarPing(dist = 8) {
        if (!this.sfxOn || !this.ctx) return;
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(dist < 5 ? 1480 : 1180, t);
        g.gain.setValueAtTime(0.045, t);
        g.gain.exponentialRampToValueAtTime(0.002, t + 0.09);
        osc.connect(g); g.connect(this.ctx.destination);
        osc.start(t); osc.stop(t + 0.1);
    },

    playSlap() {
        if (!this.sfxOn || !this.ctx || !this.sfxBus) return;
        const t = this.ctx.currentTime;
        this._noiseLayer(this.sfxBus, t, 0.07, 'bandpass', 900, 400, 1.1, 0.28, 0.002, true);
    },

    playWeaponSwap() {
        if (!this.sfxOn || !this.ctx || !this.sfxBus) return;
        const t = this.ctx.currentTime;
        this._noiseLayer(this.sfxBus, t, 0.045, 'bandpass', 1700, 850, 1.3, 0.22, 0.002, true);
    },

    playHit(zone = 'BODY') {
        if (!this.sfxOn || !this.ctx) return;
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = zone === 'HEAD' ? 'square' : 'triangle';
        osc.frequency.setValueAtTime(zone === 'HEAD' ? 980 : (zone === 'LIMB' ? 160 : 240), t);
        osc.frequency.exponentialRampToValueAtTime(zone === 'HEAD' ? 520 : 55, t + 0.09);
        g.gain.setValueAtTime(zone === 'HEAD' ? 0.22 : 0.16, t);
        g.gain.exponentialRampToValueAtTime(0.003, t + 0.10);
        osc.connect(g); g.connect(this.ctx.destination);
        osc.start(t); osc.stop(t + 0.11);
    },

    playPickup(isGold = false) {
        if (!this.sfxOn || !this.ctx) return;
        const t = this.ctx.currentTime;
        const notes = isGold ? [523, 659, 784, 1046] : [440, 660];
        notes.forEach((f, i) => {
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(f, t + i * 0.06);
            g.gain.setValueAtTime(0.14, t + i * 0.06);
            g.gain.exponentialRampToValueAtTime(0.002, t + i * 0.06 + 0.16);
            osc.connect(g); g.connect(this.ctx.destination);
            osc.start(t + i * 0.06); osc.stop(t + i * 0.06 + 0.17);
        });
    },

    playMineArm() {
        if (!this.sfxOn || !this.ctx) return;
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1150, t);
        osc.frequency.setValueAtTime(1550, t + 0.06);
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.002, t + 0.14);
        osc.connect(g); g.connect(this.ctx.destination);
        osc.start(t); osc.stop(t + 0.15);
    },

    playExplosion() {
        if (!this.sfxOn || !this.ctx) return;
        const t = this.ctx.currentTime;
        if (this.noiseBuffer) {
            const n = this.ctx.createBufferSource();
            n.buffer = this.noiseBuffer;
            const lp = this.ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(650, t);
            lp.frequency.exponentialRampToValueAtTime(75, t + 0.55);
            const g = this.ctx.createGain();
            g.gain.setValueAtTime(0.45, t);
            g.gain.exponentialRampToValueAtTime(0.003, t + 0.58);
            n.connect(lp); lp.connect(g); g.connect(this.ctx.destination);
            n.start(t); n.stop(t + 0.6);
        }
        const sub = this.ctx.createOscillator();
        const sg = this.ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(110, t);
        sub.frequency.exponentialRampToValueAtTime(24, t + 0.45);
        sg.gain.setValueAtTime(0.42, t);
        sg.gain.exponentialRampToValueAtTime(0.003, t + 0.48);
        sub.connect(sg); sg.connect(this.ctx.destination);
        sub.start(t); sub.stop(t + 0.5);
    },

    playDoor() {
        if (!this.sfxOn || !this.ctx) return;
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(95, t);
        osc.frequency.linearRampToValueAtTime(135, t + 0.35);
        g.gain.setValueAtTime(0.08, t);
        g.gain.exponentialRampToValueAtTime(0.002, t + 0.38);
        osc.connect(g); g.connect(this.ctx.destination);
        osc.start(t); osc.stop(t + 0.4);
    },

    playEliminated() {
        if (!this.sfxOn || !this.ctx) return;
        const t = this.ctx.currentTime;
        [220, 196, 174, 146].forEach((f, i) => {
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(f, t + i * 0.11);
            g.gain.setValueAtTime(0.11, t + i * 0.11);
            g.gain.exponentialRampToValueAtTime(0.002, t + i * 0.11 + 0.18);
            osc.connect(g); g.connect(this.ctx.destination);
            osc.start(t + i * 0.11); osc.stop(t + i * 0.11 + 0.2);
        });
    },

    // 1997 N64 Espionage Multi-Section Soundtrack (Lookahead 16th-Note Sequencer)
    _midiToFreq(m) {
        return 440 * Math.pow(2, (m - 69) / 12);
    },

    _playKick(t, gainAmt = 0.24) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(145, t);
        osc.frequency.exponentialRampToValueAtTime(42, t + 0.09);
        g.gain.setValueAtTime(gainAmt, t);
        g.gain.exponentialRampToValueAtTime(0.002, t + 0.14);
        osc.connect(g); g.connect(this.musicGain);
        osc.start(t); osc.stop(t + 0.15);
    },

    _playSnare(t, gainAmt = 0.11) {
        if (!this.noiseBuffer) return;
        const n = this.ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1950, t);
        bp.Q.value = 1.1;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(gainAmt, t);
        ng.gain.exponentialRampToValueAtTime(0.002, t + 0.11);
        n.connect(bp); bp.connect(ng); ng.connect(this.musicGain);
        n.start(t); n.stop(t + 0.12);

        const body = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(210, t);
        body.frequency.exponentialRampToValueAtTime(105, t + 0.05);
        bg.gain.setValueAtTime(gainAmt * 0.65, t);
        bg.gain.exponentialRampToValueAtTime(0.002, t + 0.06);
        body.connect(bg); bg.connect(this.musicGain);
        body.start(t); body.stop(t + 0.07);
    },

    _playHiHat(t, open = false, gainAmt = 0.05) {
        if (!this.noiseBuffer) return;
        const n = this.ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(open ? 6800 : 8800, t);
        const g = this.ctx.createGain();
        const dur = open ? 0.14 : 0.038;
        g.gain.setValueAtTime(gainAmt, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        n.connect(hp); hp.connect(g); g.connect(this.musicGain);
        n.start(t); n.stop(t + dur + 0.01);
    },

    _playMetallicClang(t) {
        const freqs = [318, 507, 742];
        freqs.forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const bp = this.ctx.createBiquadFilter();
            const g = this.ctx.createGain();
            osc.type = idx === 0 ? 'square' : 'triangle';
            osc.frequency.setValueAtTime(freq, t);
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(1400, t);
            bp.Q.value = 3.2;
            g.gain.setValueAtTime(0.055 / (idx + 1), t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
            osc.connect(bp); bp.connect(g); g.connect(this.musicGain);
            osc.start(t); osc.stop(t + 0.23);
        });
    },

    _playSpyBass(t, midi, dur = 0.16, gainAmt = 0.15) {
        const osc = this.ctx.createOscillator();
        const sub = this.ctx.createOscillator();
        const f = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        const freq = this._midiToFreq(midi);

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        sub.type = 'triangle';
        sub.frequency.setValueAtTime(freq * 0.5, t);

        f.type = 'lowpass';
        f.frequency.setValueAtTime(980, t);
        f.frequency.exponentialRampToValueAtTime(240, t + dur);
        f.Q.value = 3.5;

        g.gain.setValueAtTime(gainAmt, t);
        g.gain.exponentialRampToValueAtTime(0.003, t + dur);

        osc.connect(f); sub.connect(f);
        f.connect(g); g.connect(this.musicGain);
        osc.start(t); sub.start(t);
        osc.stop(t + dur + 0.02); sub.stop(t + dur + 0.02);
    },

    _playSpyLead(t, midi, dur = 0.18, isBrass = false) {
        const osc = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const f = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        const freq = this._midiToFreq(midi);

        osc.type = isBrass ? 'sawtooth' : 'square';
        osc2.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        osc2.frequency.setValueAtTime(freq * 1.006, t);

        f.type = 'lowpass';
        f.frequency.setValueAtTime(isBrass ? 2100 : 1650, t);
        f.frequency.exponentialRampToValueAtTime(420, t + dur);

        g.gain.setValueAtTime(0.002, t);
        g.gain.linearRampToValueAtTime(isBrass ? 0.075 : 0.055, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.002, t + dur);

        osc.connect(f); osc2.connect(f);
        f.connect(g); g.connect(this.musicGain);
        osc.start(t); osc2.start(t);
        osc.stop(t + dur + 0.02); osc2.stop(t + dur + 0.02);
    },

    _playPadChord(t, midis, dur = 0.9, gainAmt = 0.032) {
        midis.forEach(m => {
            const osc = this.ctx.createOscillator();
            const f = this.ctx.createBiquadFilter();
            const g = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(this._midiToFreq(m), t);
            f.type = 'lowpass';
            f.frequency.value = 900;
            g.gain.setValueAtTime(0.001, t);
            g.gain.linearRampToValueAtTime(gainAmt, t + 0.06);
            g.gain.exponentialRampToValueAtTime(0.001, t + dur);
            osc.connect(f); f.connect(g); g.connect(this.musicGain);
            osc.start(t); osc.stop(t + dur + 0.03);
        });
    },

    _scheduleStep(step, t) {
        const s64 = step % 64;
        const bar = Math.floor(s64 / 16);
        const s16 = s64 % 16;

        // PAUSE / WATCH MENU: Chill 1997 N64 Pause-Screen Synth Groove
        if (Match.state === 'PAUSED') {
            if (s16 === 0 || s16 === 10) this._playKick(t, 0.14);
            if (s16 === 4 || s16 === 12) this._playSnare(t, 0.055);
            if (s16 % 2 === 0) this._playHiHat(t, s16 === 14, 0.03);
            if (s16 === 0) {
                const pauseChords = [
                    [50, 57, 60, 64],
                    [46, 53, 57, 60],
                    [48, 55, 58, 62],
                    [45, 52, 55, 61]
                ];
                this._playPadChord(t, pauseChords[bar], 1.15, 0.04);
            }
            const chillBass = [38, 0, 0, 38, 0, 0, 41, 0, 43, 0, 0, 41, 0, 0, 38, 0];
            if (chillBass[s16]) this._playSpyBass(t, chillBass[s16] + (bar === 1 ? -4 : (bar === 2 ? -2 : 0)), 0.18, 0.09);
            return;
        }

        // ACTIVE COMBAT ARENA: 130 BPM Spy Breakbeat
        if (Match.state !== 'PLAYING') return;

        if (s16 === 0 || s16 === 6 || s16 === 10 || (bar === 3 && s16 === 14)) {
            this._playKick(t, 0.23);
        }
        if (s16 === 4 || s16 === 12 || (bar === 3 && s16 === 15)) {
            this._playSnare(t, 0.105);
        }
        if (s16 % 2 === 0 || s16 === 15) {
            this._playHiHat(t, s16 === 14, s16 % 4 === 0 ? 0.055 : 0.032);
        }
        if ((bar % 2 === 0 && s16 === 11) || (bar % 2 === 1 && s16 === 7)) {
            this._playMetallicClang(t);
        }

        const bassBarA = [38, 0, 38, 41, 0, 43, 0, 44, 43, 0, 41, 0, 38, 0, 36, 0];
        const bassBarB = [38, 0, 38, 41, 0, 45, 0, 44, 43, 0, 41, 40, 38, 0, 43, 41];
        const bassBarC = [34, 0, 34, 38, 0, 41, 0, 40, 36, 0, 36, 40, 0, 43, 41, 40];
        const bassBarD = [38, 0, 41, 0, 43, 0, 44, 0, 45, 0, 43, 41, 40, 38, 37, 0];
        const bassRow = [bassBarA, bassBarB, bassBarC, bassBarD][bar];
        if (bassRow[s16]) {
            this._playSpyBass(t, bassRow[s16], 0.14, 0.145);
        }

        if (s16 === 0) {
            const chords = [
                [50, 57, 61],
                [50, 57, 60],
                [46, 53, 57],
                [45, 52, 56]
            ];
            this._playPadChord(t, chords[bar], 1.4, 0.028);
        }

        if (bar === 1) {
            const riff1 = { 0: 62, 3: 65, 6: 67, 8: 68, 10: 67, 12: 65, 14: 62 };
            if (riff1[s16]) this._playSpyLead(t, riff1[s16], 0.17, false);
        } else if (bar === 2) {
            if (s16 === 2 || s16 === 10) {
                this._playSpyLead(t, 65, 0.14, true);
                this._playSpyLead(t, 69, 0.14, true);
            }
        } else if (bar === 3) {
            const riff3 = { 0: 69, 2: 68, 4: 67, 6: 65, 8: 64, 10: 67, 12: 65, 14: 61 };
            if (riff3[s16]) this._playSpyLead(t, riff3[s16], 0.16, true);
        }
    },

    startMusicLoop() {
        if (this.musicTimer) return;
        this.nextNoteTime = this.ctx.currentTime + 0.05;

        this.musicTimer = setInterval(() => {
            if (!this.ctx || !this.musicGain) return;
            const activeState = (Match.state === 'PLAYING' || Match.state === 'PAUSED');
            if (!activeState || !this.musicOn) {
                this.nextNoteTime = this.ctx.currentTime + 0.05;
                return;
            }

            const bpm = Match.state === 'PAUSED' ? 96 : 130;
            const stepDur = 60 / bpm / 4;

            while (this.nextNoteTime < this.ctx.currentTime + 0.12) {
                this._scheduleStep(this.stepIdx, this.nextNoteTime);
                this.nextNoteTime += stepDur;
                this.stepIdx = (this.stepIdx + 1) % 64;
            }
        }, 25);
    }
};
