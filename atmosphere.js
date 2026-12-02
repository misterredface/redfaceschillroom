/* RedFace — Atmospheric Identity
   60% dark base & shadows (CSS, style.css)
   25% drifting smoke          -> smoke canvas (blurred, low-res)
   10% ambient red/green light -> tinted smoke plumes + CSS gradients
   05% floating dust particles -> dust canvas (sharp, full-res)
   Composition & speed vary slightly per page. */
(function () {
    "use strict";

    var smokeCvs = document.getElementById('smoke-canvas');
    var dustCvs = document.getElementById('dust-canvas');
    if (!smokeCvs || !dustCvs) return;

    var isPlaylist = /\/playlist(\/index\.html)?\/?$/.test(location.pathname);
    // Each page gets its own character: same identity, different composition.
    var PAGE = isPlaylist
        ? { speed: 0.72, drift: 0.014, plumeShift: 2.1, dustCount: 55 }
        : { speed: 1.0, drift: 0.011, plumeShift: 0.0, dustCount: 75 };

    var theme = { red: [143, 29, 44], green: [55, 107, 82], dust: [234, 228, 229] };

    window.refreshAtmosphere = function () {
        var s = getComputedStyle(document.documentElement);
        function rgb(varName, fallback) {
            var v = (s.getPropertyValue(varName) || '').trim();
            var m = v.match(/#([0-9a-f]{6})/i);
            if (m) {
                var h = m[1];
                return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
            }
            m = v.match(/rgba?\(([^)]+)\)/);
            if (m) return m[1].split(',').slice(0, 3).map(Number);
            return fallback;
        }
        theme.red = rgb('--red-accent', theme.red);
        theme.green = rgb('--green-soft', theme.green);
        theme.dust = rgb('--text', theme.dust);
    };
    window.refreshAtmosphere();

    /* ---------- value noise (tiny, seeded) ---------- */
    var seed = isPlaylist ? 1337 : 4242;
    function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    var perm = new Uint8Array(512);
    (function () {
        var p = [], i;
        for (i = 0; i < 256; i++) p[i] = i;
        for (i = 255; i > 0; i--) { var k = Math.floor(rand() * (i + 1)), t = p[i]; p[i] = p[k]; p[k] = t; }
        for (i = 0; i < 512; i++) perm[i] = p[i & 255];
    })();
    function fade(t) { return t * t * (3 - 2 * t); }
    function noise2(x, y) {
        var xi = Math.floor(x) & 255, yi = Math.floor(y) & 255;
        var xf = x - Math.floor(x), yf = y - Math.floor(y);
        var u = fade(xf), v = fade(yf);
        var a = perm[xi + perm[yi]] / 255, b = perm[xi + 1 + perm[yi]] / 255;
        var c = perm[xi + perm[yi + 1]] / 255, d = perm[xi + 1 + perm[yi + 1]] / 255;
        return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
    }

    /* ---------- smoke ---------- */
    var sctx = smokeCvs.getContext('2d');
    var DPR_SMOKE = 0.34; // internal resolution kept low, CSS blur does the rest
    var plumes = [];
    var PLUME_N = 4;
    for (var i = 0; i < PLUME_N; i++) {
        var green = (i % 2 === 1); // alternate red / green lighting
        plumes.push({
            green: green,
            bx: 0.12 + rand() * 0.76,
            by: 0.10 + rand() * 0.80,
            r: 0.30 + rand() * 0.28,
            phase: rand() * 100 + PAGE.plumeShift,
            speed: (0.5 + rand() * 0.7) * PAGE.speed,
            ampX: 0.10 + rand() * 0.14,
            ampY: 0.07 + rand() * 0.12,
            alpha: green ? 0.10 : 0.16
        });
    }

    function resizeSmoke() {
        smokeCvs.width = Math.max(2, Math.floor(innerWidth * DPR_SMOKE));
        smokeCvs.height = Math.max(2, Math.floor(innerHeight * DPR_SMOKE));
    }

    function drawSmoke(t) {
        var w = smokeCvs.width, h = smokeCvs.height;
        sctx.clearRect(0, 0, w, h);
        sctx.globalCompositeOperation = 'lighter';
        for (var i = 0; i < plumes.length; i++) {
            var p = plumes[i];
            var nx = noise2(p.phase + t * 0.05 * p.speed, p.phase * 0.7);
            var ny = noise2(p.phase * 1.3, p.phase + t * 0.04 * p.speed);
            var breathe = 0.85 + 0.15 * Math.sin(t * 0.22 * p.speed + p.phase);
            var cx = (p.bx + (nx - 0.5) * 2 * p.ampX) * w;
            var cy = (p.by + (ny - 0.5) * 2 * p.ampY) * h;
            var r = Math.max(4, p.r * breathe * Math.min(w, h) * (0.9 + 0.35 * nx));
            var col = p.green ? theme.green : theme.red;
            var a = p.alpha * (0.55 + 0.45 * Math.sin(t * 0.3 * p.speed + p.phase * 2));
            var g = sctx.createRadialGradient(cx, cy, 0, cx, cy, r);
            g.addColorStop(0, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + a.toFixed(3) + ')');
            g.addColorStop(0.55, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (a * 0.45).toFixed(3) + ')');
            g.addColorStop(1, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0)');
            sctx.fillStyle = g;
            sctx.beginPath();
            sctx.arc(cx, cy, r, 0, Math.PI * 2);
            sctx.fill();
        }
        sctx.globalCompositeOperation = 'source-over';
    }

    /* ---------- dust ---------- */
    var dctx = dustCvs.getContext('2d');
    var dust = [];
    function resizeDust() {
        dustCvs.width = innerWidth;
        dustCvs.height = innerHeight;
    }
    function initDust() {
        dust = [];
        for (var i = 0; i < PAGE.dustCount; i++) {
            dust.push({
                x: Math.random() * innerWidth,
                y: Math.random() * innerHeight,
                r: 0.5 + Math.random() * 1.4,
                vy: 4 + Math.random() * 9,          // px per second, slow upward drift
                sway: 8 + Math.random() * 22,
                swaySpeed: 0.15 + Math.random() * 0.5,
                phase: Math.random() * Math.PI * 2,
                twSpeed: 0.4 + Math.random() * 1.4,
                warm: Math.random() < 0.22           // a few warm red sparks
            });
        }
    }
    function drawDust(t, dt) {
        dctx.clearRect(0, 0, dustCvs.width, dustCvs.height);
        for (var i = 0; i < dust.length; i++) {
            var p = dust[i];
            p.y -= p.vy * PAGE.speed * dt;
            if (p.y < -6) { p.y = innerHeight + 6; p.x = Math.random() * innerWidth; }
            var x = p.x + Math.sin(t * p.swaySpeed + p.phase) * p.sway;
            var tw = 0.5 + 0.5 * Math.sin(t * p.twSpeed * PAGE.speed + p.phase * 3);
            var a = 0.05 + 0.16 * tw;
            var col = p.warm ? theme.red : theme.dust;
            dctx.beginPath();
            dctx.arc(x, p.y, p.r, 0, Math.PI * 2);
            dctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + a.toFixed(3) + ')';
            dctx.fill();
        }
    }

    resizeSmoke(); resizeDust(); initDust();
    window.addEventListener('resize', function () { resizeSmoke(); resizeDust(); initDust(); });

    // follow SPA page swaps so each page keeps its own composition
    window.addEventListener('rf:navigate', function (e) {
        var path = e.detail && e.detail.path ? e.detail.path : location.pathname;
        var nowPlaylist = /\/playlist(\/index\.html)?\/?$/.test(path);
        if (nowPlaylist !== isPlaylist) {
            isPlaylist = nowPlaylist;
            PAGE = isPlaylist
                ? { speed: 0.72, drift: 0.014, plumeShift: 2.1, dustCount: 55 }
                : { speed: 1.0, drift: 0.011, plumeShift: 0.0, dustCount: 75 };
            initDust();
        }
    });

    var last = performance.now(), start = last;
    function frame(now) {
        var dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        var t = (now - start) / 1000;
        if (!document.hidden) {
            drawSmoke(t);
            drawDust(t, dt);
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
})();
