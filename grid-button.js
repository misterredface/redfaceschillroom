(function () {
    "use strict";
    var perm = new Uint8Array(512);
    (function seed() {
        var p = [];
        for (var i = 0; i < 256; i++) p[i] = i;
        for (var j = 255; j > 0; j--) {
            var k = Math.floor(Math.random() * (j + 1));
            var t = p[j]; p[j] = p[k]; p[k] = t;
        }
        for (var m = 0; m < 512; m++) perm[m] = p[m & 255];
    })();
    function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
    function lerp(a, b, t) { return (1 - t) * a + t * b; }
    function grad(h, x, y) { var v = h & 3; return ((v & 1) ? -x : x) + ((v & 2) ? -y : y); }
    function perlin(x, y) {
        var xi = Math.floor(x) & 255, yi = Math.floor(y) & 255;
        var xf = x - Math.floor(x), yf = y - Math.floor(y);
        var u = fade(xf), v = fade(yf);
        var aa = perm[perm[xi] + yi], ab = perm[perm[xi] + yi + 1];
        var ba = perm[perm[xi + 1] + yi], bb = perm[perm[xi + 1] + yi + 1];
        return lerp(
            lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u),
            lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u),
            v
        );
    }
    var CELL_SIZE = 10;
    var PAD = 40;
    var REPEL_RADIUS = 90;
    function setupGrid(containerEl, triggerEl, defaultMinOpacity) {
        var cvs = containerEl.querySelector("canvas");
        if (!cvs) return;
        var style = getComputedStyle(containerEl);
        var c1 = style.getPropertyValue('--grid-c1').trim() || "#b23a3a";
        var c2 = style.getPropertyValue('--grid-c2').trim() || "#1a0707";
        // every surface gets its own wave character so nothing feels copy-pasted
        var rndA = Math.random() * Math.PI * 2;
        var rndB = Math.random() * Math.PI * 2;
        var waveSpeed1 = 0.9 + Math.random() * 0.7;
        var waveSpeed2 = 0.6 + Math.random() * 0.6;
        var w1Angle = rndA, w2Angle = rndB;
        var w1x = Math.cos(w1Angle), w1y = Math.sin(w1Angle);
        var w2x = Math.cos(w2Angle), w2y = Math.sin(w2Angle);
        var isVisible = false;
        var fadeToOpacity = (defaultMinOpacity !== undefined) ? defaultMinOpacity : 0;
        var ctx = null;
        var points = null;
        var COLS = 20, ROWS = 10;
        var elapsedSecs = 0, prevTs = 0, animId = null;
        var mouseX = 0, mouseY = 0;
        var smX = 0, smY = 0, mSpeed = 0;
        var alphaVal = fadeToOpacity;
        var targetAlpha = fadeToOpacity;
        var initialized = false;
        var BASE_W = 220, BASE_H = 64;
        var target = triggerEl || containerEl;
        var ripples = [];
        function buildGrid(w, h) {
            var totalW = w + PAD * 2;
            var totalH = h + PAD * 2;
            COLS = Math.max(10, Math.round(totalW / CELL_SIZE));
            ROWS = Math.max(6, Math.round(totalH / CELL_SIZE));
            var cW = totalW / COLS;
            var cH = totalH / ROWS;
            points = [];
            for (var li = 0; li <= COLS; li++) {
                var row = [];
                for (var pi = 0; pi <= ROWS; pi++) {
                    row.push({
                        bx: -PAD + cW * li,
                        by: -PAD + cH * pi,
                        wx: 0, wy: 0, cx: 0, cy: 0,
                        e: 0
                    });
                }
                points.push(row);
            }
        }
        function update(ts) {
            var ddx = mouseX - smX, ddy = mouseY - smY;
            mSpeed += (Math.sqrt(ddx * ddx + ddy * ddy) - mSpeed) * 0.2;
            mSpeed = Math.max(0, Math.min(60, mSpeed));
            smX += (mouseX - smX) * 0.1;
            smY += (mouseY - smY) * 0.1;
            // expire old ripples
            for (var ri = ripples.length - 1; ri >= 0; ri--) {
                if (ts - ripples[ri].t0 > 2.2) ripples.splice(ri, 1);
            }
            for (var li = 0; li <= COLS; li++) {
                for (var pi = 0; pi <= ROWS; pi++) {
                    var pt = points[li][pi];
                    var bx = pt.bx, by = pt.by;
                    // layer 1: ambient perlin flow
                    var flow = perlin(bx * 0.03 + ts * 0.5, by * 0.03 + ts * 0.4) * 9;
                    // layer 2: slow, large breathing swell
                    var swell = perlin(bx * 0.011 - ts * 0.22 + rndA, by * 0.011 + ts * 0.17) * 11;
                    // layer 3 + 4: two traveling diagonal waves
                    var w1 = Math.sin((bx * w1x + by * w1y) * 0.045 + ts * waveSpeed1) * 4.5;
                    var w2 = Math.sin((bx * w2x + by * w2y) * 0.028 - ts * waveSpeed2 + rndB) * 6;
                    var dx = flow + swell * w1x + w1 * w1x + w2 * w2x;
                    var dy = perlin(bx * 0.03 + 7.3, by * 0.03 + ts * 0.4) * 9
                        + swell * w1y + w1 * w1y + w2 * w2y;
                    // layer 5: click ripples
                    for (var r = 0; r < ripples.length; r++) {
                        var rp = ripples[r];
                        var age = ts - rp.t0;
                        var rdx = bx - rp.x, rdy = by - rp.y;
                        var rd = Math.sqrt(rdx * rdx + rdy * rdy);
                        var front = age * 160;
                        var band = Math.exp(-((rd - front) * (rd - front)) / 2600);
                        var decay = Math.exp(-age * 1.6);
                        var push = Math.sin((rd - front) * 0.05) * band * decay * 22;
                        if (rd > 0.5) { dx += (rdx / rd) * push; dy += (rdy / rd) * push; }
                    }
                    pt.wx = dx; pt.wy = dy;
                    // mouse repulsion
                    var pdx = bx - smX, pdy = by - smY;
                    var dist = Math.sqrt(pdx * pdx + pdy * pdy);
                    if (dist < REPEL_RADIUS && dist > 0.5) {
                        var s = 1 - dist / REPEL_RADIUS;
                        pt.cx += (pdx > 0 ? 1 : -1) * s * mSpeed * 0.012;
                        pt.cy += (pdy > 0 ? 1 : -1) * s * mSpeed * 0.012;
                    }
                    pt.cx *= 0.925;
                    pt.cy *= 0.925;
                    var mag = Math.sqrt(dx * dx + dy * dy);
                    pt.e += (Math.min(1, mag / 20) - pt.e) * 0.2;
                }
            }
        }
        function mixColor(cA, cB, t) {
            // cA/cB as [r,g,b] ints
            var r = Math.round(cA[0] + (cB[0] - cA[0]) * t);
            var g = Math.round(cA[1] + (cB[1] - cA[1]) * t);
            var b = Math.round(cA[2] + (cB[2] - cA[2]) * t);
            return 'rgba(' + r + ',' + g + ',' + b + ',';
        }
        function toRGB(hex) {
            var h = (hex || '').replace('#', '');
            if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
            if (h.length !== 6) return [178, 58, 58];
            return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
        }
        function draw(cw, ch) {
            ctx.clearRect(0, 0, cw, ch);
            var dynamicC1 = containerEl.style.getPropertyValue('--grid-c1').trim() || c1;
            var dynamicC2 = containerEl.style.getPropertyValue('--grid-c2').trim() || c2;
            var rgb1 = toRGB(dynamicC1), rgb2 = toRGB(dynamicC2);
            ctx.shadowColor = dynamicC1;
            function lineColor(energy, alpha) {
                return mixColor(rgb2, rgb1, energy) + alpha + ')';
            }
            var r, c;
            // horizontal lines
            for (r = 0; r <= ROWS; r++) {
                var eH = 0;
                for (c = 0; c <= COLS; c++) eH += points[c][r].e;
                eH /= (COLS + 1);
                ctx.beginPath();
                ctx.lineWidth = 0.7 + eH * 1.1;
                ctx.shadowBlur = 2 + eH * 9;
                ctx.strokeStyle = lineColor(eH, (0.35 + eH * 0.6).toFixed(3));
                var f = points[0][r];
                ctx.moveTo(f.bx + f.wx + f.cx, f.by + f.wy + f.cy);
                for (c = 1; c <= COLS; c++) {
                    var p = points[c][r];
                    ctx.lineTo(p.bx + p.wx + p.cx, p.by + p.wy + p.cy);
                }
                ctx.stroke();
            }
            // vertical lines
            for (c = 0; c <= COLS; c++) {
                var eV = 0;
                for (r = 0; r <= ROWS; r++) eV += points[c][r].e;
                eV /= (ROWS + 1);
                ctx.beginPath();
                ctx.lineWidth = 0.7 + eV * 1.1;
                ctx.shadowBlur = 2 + eV * 9;
                ctx.strokeStyle = lineColor(eV, (0.35 + eV * 0.6).toFixed(3));
                var f2 = points[c][0];
                ctx.moveTo(f2.bx + f2.wx + f2.cx, f2.by + f2.wy + f2.cy);
                for (r = 1; r <= ROWS; r++) {
                    var p2 = points[c][r];
                    ctx.lineTo(p2.bx + p2.wx + p2.cx, p2.by + p2.wy + p2.cy);
                }
                ctx.stroke();
            }
            // glowing nodes where the waves intersect with high energy
            ctx.shadowBlur = 6;
            for (c = 0; c <= COLS; c++) {
                for (r = 0; r <= ROWS; r++) {
                    var pt = points[c][r];
                    if (pt.e > 0.62) {
                        var a = ((pt.e - 0.62) / 0.38) * 0.85;
                        ctx.fillStyle = lineColor(1, a.toFixed(3));
                        ctx.beginPath();
                        ctx.arc(pt.bx + pt.wx + pt.cx, pt.by + pt.wy + pt.cy, 1 + pt.e * 1.8, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }
            ctx.shadowBlur = 0;
        }
        function tick(ts) {
            if (containerEl.clientWidth > 0 &&
                (containerEl.clientWidth !== BASE_W || containerEl.clientHeight !== BASE_H)) {
                BASE_W = containerEl.clientWidth;
                BASE_H = containerEl.clientHeight;
                cvs.width = BASE_W;
                cvs.height = BASE_H;
                if (!ctx) ctx = cvs.getContext("2d");
                buildGrid(BASE_W, BASE_H);
                initialized = true;
            }
            elapsedSecs += (ts - prevTs) * 0.001;
            prevTs = ts;
            update(elapsedSecs);
            if (alphaVal < targetAlpha) alphaVal = Math.min(targetAlpha, alphaVal + 0.1);
            else if (alphaVal > targetAlpha) alphaVal = Math.max(targetAlpha, alphaVal - 0.1);
            cvs.style.opacity = alphaVal.toFixed(3);
            if (targetAlpha === 0 && alphaVal < 0.02) {
                cancelAnimationFrame(animId);
                animId = null;
                ctx.clearRect(0, 0, cvs.width, cvs.height);
                return;
            }
            if (initialized && isVisible) draw(cvs.width, cvs.height);
            animId = requestAnimationFrame(tick);
        }
        function activate(e) {
            if (!initialized) {
                BASE_W = containerEl.clientWidth || 220;
                BASE_H = containerEl.clientHeight || 64;
                cvs.width = BASE_W;
                cvs.height = BASE_H;
                ctx = cvs.getContext("2d");
                buildGrid(BASE_W, BASE_H);
                initialized = true;
            }
            if (e.type === "focus") {
                mouseX = BASE_W / 2;
                mouseY = BASE_H / 2;
            } else {
                var rect = containerEl.getBoundingClientRect();
                mouseX = e.clientX - rect.left;
                mouseY = e.clientY - rect.top;
            }
            smX = mouseX; smY = mouseY; mSpeed = 0;
            targetAlpha = 1;
            if (!animId && isVisible) {
                prevTs = performance.now();
                animId = requestAnimationFrame(tick);
            }
        }
        function onPointerMove(e) {
            var rect = containerEl.getBoundingClientRect();
            mouseX = e.clientX - rect.left;
            mouseY = e.clientY - rect.top;
        }
        function onPointerDown(e) {
            var rect = containerEl.getBoundingClientRect();
            ripples.push({ x: e.clientX - rect.left, y: e.clientY - rect.top, t0: elapsedSecs });
            if (ripples.length > 4) ripples.shift();
            targetAlpha = 1;
            if (!animId && isVisible) {
                prevTs = performance.now();
                animId = requestAnimationFrame(tick);
            }
        }
        function deactivate() {
            targetAlpha = fadeToOpacity;
        }
        target.addEventListener("pointerenter", activate);
        target.addEventListener("pointermove", onPointerMove);
        target.addEventListener("pointerleave", deactivate);
        target.addEventListener("pointerdown", onPointerDown);
        target.addEventListener("focus", activate);
        target.addEventListener("blur", deactivate);
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                isVisible = entry.isIntersecting;
                if (isVisible && !animId) {
                    prevTs = performance.now();
                    animId = requestAnimationFrame(tick);
                } else if (!isVisible && animId && targetAlpha === 0 && alphaVal < 0.02) {
                    cancelAnimationFrame(animId);
                    animId = null;
                    if (ctx) ctx.clearRect(0, 0, cvs.width, cvs.height);
                }
            });
        }, { threshold: 0 });
        observer.observe(containerEl);
        if (fadeToOpacity > 0) {
            prevTs = performance.now();
            animId = requestAnimationFrame(tick);
        }
    }

    function init() {
        var buttons = document.querySelectorAll(".grid-button");
        for (var i = 0; i < buttons.length; i++) {
            if (buttons[i].dataset.gridBound) continue;
            buttons[i].dataset.gridBound = "1";
            var opacity = parseFloat(buttons[i].getAttribute('data-opacity')) || 0;
            setupGrid(buttons[i], null, opacity);
        }

        var navBar = document.querySelector(".nav-bar");
        var highlight = document.querySelector(".nav-highlight");
        if (navBar && highlight && !highlight.dataset.gridBound) {
            highlight.dataset.gridBound = "1";
            setupGrid(highlight, navBar, 0.3);
        }

        var boxes = document.querySelectorAll(".grid-box, .grid-text-bg");
        for (var j = 0; j < boxes.length; j++) {
            if (boxes[j].dataset.gridBound) continue;
            boxes[j].dataset.gridBound = "1";
            var boxOpacity = parseFloat(boxes[j].getAttribute('data-opacity')) || 0;
            setupGrid(boxes[j], null, boxOpacity);
        }
    }

    window.initGrid = init;

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
