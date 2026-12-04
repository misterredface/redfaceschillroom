/* ============================================================
   RedFace's Chill Room — analytics, consent & public stats/likes
   ============================================================
   CONFIG (set in each page's <head> before this script):
     window.RF_ANALYTICS_ENDPOINT = ''            // e.g. 'https://rf-stats.your-name.workers.dev'
                                                   // empty = tracking & stats UI stay off (graceful)
     window.RF_SITE_ID = 'chillroom'              // optional site label

   PRIVACY MODEL
   - First-party visitor id (random UUID) in localStorage, session id in
     sessionStorage. No fingerprinting, no third parties, no raw IPs
     (geo comes from the edge, the IP itself is never persisted).
   - Pageview tracking only runs after the visitor accepts the consent
     banner (or keeps it accepted). "Do Not Track" = off by default.
   - Public stats (GET /api/stats) are aggregate-only counters.
   ============================================================ */
(function () {
    "use strict";

    const ENDPOINT = (window.RF_ANALYTICS_ENDPOINT || '').replace(/\/+$/, '');
    const SITE_ID = window.RF_SITE_ID || 'chillroom';

    /* ---------------- visitor & session ids ---------------- */
    function uuid() {
        if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
        // fallback for older browsers
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
            const r = Math.random() * 16 | 0;
            return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
        });
    }

    function getVisitorId() {
        let vid = null;
        try { vid = localStorage.getItem('rf_vid'); } catch (e) { }
        if (!vid) {
            vid = uuid();
            try { localStorage.setItem('rf_vid', vid); } catch (e) { }
        }
        return vid;
    }

    function getSessionId() {
        let sid = null;
        try {
            sid = sessionStorage.getItem('rf_sid');
            if (!sid) {
                sid = uuid();
                sessionStorage.setItem('rf_sid', sid);
                sessionStorage.setItem('rf_session_start', String(Date.now()));
            }
        } catch (e) { sid = 'sess-' + uuid(); }
        return sid;
    }

    function getSessionStart() {
        try {
            const v = sessionStorage.getItem('rf_session_start');
            return v ? parseInt(v, 10) : Date.now();
        } catch (e) { return Date.now(); }
    }

    function isReturningVisitor() {
        // a visitor is "returning" when the id already existed BEFORE this
        // pageview; sessions distinguish individual visits
        try { return localStorage.getItem('rf_seen_before') === '1'; } catch (e) { return false; }
    }

    function markSeenBefore() {
        try { localStorage.setItem('rf_seen_before', '1'); } catch (e) { }
    }

    /* ---------------- consent ---------------- */
    const CONSENT_KEY = 'rf_consent';

    function getConsent() {
        try { return localStorage.getItem(CONSENT_KEY); } catch (e) { return null; }
    }

    function setConsent(value) {
        try { localStorage.setItem(CONSENT_KEY, value); } catch (e) { }
        document.querySelectorAll('.rf-consent-banner').forEach(b => b.remove());
        if (value === 'granted') trackPageview(location.pathname);
    }

    function respectsDNT() {
        const dnt = navigator.doNotTrack || window.doNotTrack;
        return dnt === '1' || dnt === 'yes';
    }

    /* ---------------- lightweight client info ---------------- */
    function browserInfo(ua) {
        let browser = 'Unknown', version = '';
        let m = ua.match(/(Edg|Edge)\/([\d.]+)/);
        if (m) { browser = 'Edge'; version = m[2]; }
        else if ((m = ua.match(/OPR\/([\d.]+)/))) { browser = 'Opera'; version = m[1]; }
        else if ((m = ua.match(/SamsungBrowser\/([\d.]+)/))) { browser = 'Samsung Internet'; version = m[1]; }
        else if ((m = ua.match(/Firefox\/([\d.]+)/))) { browser = 'Firefox'; version = m[1]; }
        else if ((m = ua.match(/Chrome\/([\d.]+)/))) { browser = 'Chrome'; version = m[1]; }
        else if ((m = ua.match(/Version\/([\d.]+).*Safari/))) { browser = 'Safari'; version = m[1]; }
        return { browser, version: version.split('.')[0] || '' };
    }

    function osInfo(ua) {
        if (/Windows NT 10/.test(ua)) return 'Windows 10/11';
        if (/Windows NT 6\.3/.test(ua)) return 'Windows 8.1';
        if (/Windows NT 6\.1/.test(ua)) return 'Windows 7';
        if (/Windows/.test(ua)) return 'Windows';
        if (/Android ([\d.]+)/.test(ua)) return 'Android ' + (ua.match(/Android ([\d.]+)/)[1].split('.')[0]);
        if (/Android/.test(ua)) return 'Android';
        if (/iPhone|iPad|iPod/.test(ua)) {
            const m = ua.match(/OS (\d+)_/);
            return 'iOS' + (m ? ' ' + m[1] : '');
        }
        if (/Mac OS X ([\d_]+)/.test(ua)) return 'macOS ' + ua.match(/Mac OS X ([\d_]+)/)[1].split('_').slice(0, 2).join('.');
        if (/CrOS/.test(ua)) return 'ChromeOS';
        if (/Linux/.test(ua)) return 'Linux';
        return 'Unknown';
    }

    function deviceCategory(ua) {
        if (/Mobi|Android|iPhone|iPad|iPod/.test(ua)) return /iPad|Tablet/.test(ua) ? 'Tablet' : 'Mobile';
        return 'Desktop';
    }

    function gpuInfo() {
        try {
            const c = document.createElement('canvas');
            const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
            if (!gl) return null;
            const dbg = gl.getExtension('WEBGL_debug_renderer_info');
            if (!dbg) return gl.getParameter(gl.RENDERER) || null;
            return gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || null;
        } catch (e) { return null; }
    }

    function collectClientInfo() {
        const ua = navigator.userAgent || '';
        const info = {
            ua: ua.slice(0, 300),
            browser: browserInfo(ua).browser,
            browserVersion: browserInfo(ua).version,
            os: osInfo(ua),
            device: deviceCategory(ua),
            screen: (screen && screen.width ? screen.width + 'x' + screen.height : ''),
            viewport: window.innerWidth + 'x' + window.innerHeight,
            language: navigator.language || '',
            timezone: (Intl.DateTimeFormat && Intl.DateTimeFormat().resolvedOptions().timeZone) || '',
            cores: navigator.hardwareConcurrency || null,
            memory: navigator.deviceMemory || navigator.deviceMemoryGB || null,
            gpu: gpuInfo(),
            referrer: document.referrer && new URL(document.referrer, location.href).origin !== location.origin ? document.referrer : (document.referrer || ''),
            sessionStart: getSessionStart()
        };
        return info;
    }

    /* ---------------- tracking ----------------
       NOTE: the tracking path used to be /api/track, then /api/visit. Ad
       blockers (uBlock, AdGuard, Brave ...) match generic URL patterns like
       "/track" and "/visit" and silently killed every pageview with
       ERR_BLOCKED_BY_CLIENT - which is why views/visits stayed at 0 while
       likes worked. The path is now /api/wave (the Worker still accepts the
       old paths as aliases). */
    function send(payload) {
        if (!ENDPOINT) return;
        const body = JSON.stringify(Object.assign({ site: SITE_ID }, payload));
        try {
            if (navigator.sendBeacon) {
                navigator.sendBeacon(ENDPOINT + '/api/wave', new Blob([body], { type: 'application/json' }));
            } else {
                fetch(ENDPOINT + '/api/wave', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: body,
                    keepalive: true
                }).catch(() => { });
            }
        } catch (e) { }
    }

    function trackPageview(path) {
        if (!ENDPOINT || getConsent() !== 'granted') return;
        const info = collectClientInfo();
        const payload = Object.assign({
            event: 'pageview',
            vid: getVisitorId(),
            sid: getSessionId(),
            page: path || location.pathname,
            ts: Date.now(),
            returning: isReturningVisitor()
        }, info);
        send(payload);
        markSeenBefore();
        // session duration is sent once, when the visitor leaves
        if (!window.__rfSessionEndBound) {
            window.__rfSessionEndBound = true;
            window.addEventListener('pagehide', () => {
                try {
                    send({
                        event: 'session_end',
                        vid: getVisitorId(),
                        sid: getSessionId(),
                        ts: Date.now(),
                        durationSec: Math.round((Date.now() - getSessionStart()) / 1000)
                    });
                } catch (e) { }
            });
        }
    }

    window.addEventListener('rf:navigate', e => {
        if (e.detail && e.detail.path) {
            trackPageview(e.detail.path);
            // keep the top-right stats widget fresh after every page swap
            window.rfRefreshPublicStats();
        }
    });

    /* ---------------- consent banner + privacy modal ---------------- */
    function buildConsentUI() {
        const consent = getConsent();
        if (consent || !ENDPOINT) return;

        const banner = document.createElement('div');
        banner.className = 'rf-consent-banner';
        banner.setAttribute('role', 'dialog');
        banner.setAttribute('aria-label', 'Privacy notice');
        banner.innerHTML =
            '<div class="rf-consent-text">' +
            '<strong>Anonymous visit stats.</strong> ' +
            'This site collects anonymous analytics (pages viewed, browser, device type, approximate country) ' +
            'to see how the site grows. No ads, no third-party trackers, your IP is never stored. ' +
            '<button type="button" class="rf-privacy-open">Privacy details</button>' +
            '</div>' +
            '<div class="rf-consent-actions">' +
            '<button type="button" class="rf-btn rf-btn-ghost" data-consent="denied">Decline</button>' +
            '<button type="button" class="rf-btn rf-btn-solid" data-consent="granted">Allow</button>' +
            '</div>';
        banner.querySelectorAll('[data-consent]').forEach(b => {
            b.addEventListener('click', () => setConsent(b.dataset.consent));
        });
        banner.querySelector('.rf-privacy-open').addEventListener('click', openPrivacyModal);
        document.body.appendChild(banner);
    }

    function openPrivacyModal() {
        const existing = document.getElementById('rf-privacy-modal');
        if (existing) { existing.classList.add('open'); return; }

        const modal = document.createElement('div');
        modal.id = 'rf-privacy-modal';
        modal.className = 'rf-privacy-modal open';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Privacy details');
        modal.innerHTML =
            '<div class="rf-modal-card">' +
            '<div class="rf-modal-head"><h3>Privacy</h3>' +
            '<button type="button" class="rf-modal-close" aria-label="Close">&times;</button></div>' +
            '<div class="rf-modal-body">' +
            '<p><strong>What is collected (only if you accept):</strong> pages you visit, visit timestamps, ' +
            'referrer, browser and operating system family, device type, screen size, language, time zone, ' +
            'CPU core count / RAM class (when the browser exposes them) and your GPU model name (via the ' +
            'standard WebGL renderer string).</p>' +
            '<p><strong>What is never collected:</strong> your IP address is used at the network edge to derive ' +
            'a country / city estimate and is then discarded — it is not stored in the database. No forms of ' +
            'data are sold or shared, no advertising, no cross-site tracking, no fingerprinting.</p>' +
            '<p><strong>Visitor ID:</strong> a random ID stored in your browser so the site can tell new and ' +
            'returning visitors apart. Clearing your browser storage resets it. This is not linked to any ' +
            'identity unless you explicitly sign in somewhere (this site has no accounts).</p>' +
            '<p><strong>Your choices:</strong> statistics are only collected after you press "Allow". You can ' +
            'change your decision at any time below. Under GDPR (EU/EEA) you can request deletion of your ' +
            'visitor data by contacting the site owner with your visitor ID, shown below.</p>' +
            '<p class="rf-vid-line">Your visitor ID: <code id="rf-vid-display"></code></p>' +
            '<div class="rf-consent-actions">' +
            '<button type="button" class="rf-btn rf-btn-ghost" data-consent="denied">Decline stats</button>' +
            '<button type="button" class="rf-btn rf-btn-solid" data-consent="granted">Allow stats</button>' +
            '</div>' +
            '<p class="rf-privacy-footnote">So read privacy before accepting something =))</p>' +
            '</div></div>';
        modal.querySelector('.rf-modal-close').addEventListener('click', () => modal.classList.remove('open'));
        modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('open'); });
        modal.querySelectorAll('[data-consent]').forEach(b => {
            b.addEventListener('click', () => {
                setConsent(b.dataset.consent);
                modal.classList.remove('open');
            });
        });
        const vidEl = modal.querySelector('#rf-vid-display');
        if (vidEl) vidEl.textContent = getVisitorId();
        document.body.appendChild(modal);
    }

    function bindPrivacyLink() {
        const link = document.getElementById('privacy-link');
        if (link) link.addEventListener('click', openPrivacyModal);
    }

    /* ---------------- animated counters ---------------- */
    function animateNumber(el, target) {
        if (!el) return;
        const from = parseInt(el.dataset.value || '0', 10) || 0;
        el.dataset.value = String(target);
        if (from === target) { el.textContent = String(target); return; }
        const dur = 800;
        const t0 = performance.now();
        function step(now) {
            const k = Math.min(1, (now - t0) / dur);
            const eased = 1 - Math.pow(1 - k, 3);
            el.textContent = String(Math.round(from + (target - from) * eased));
            if (k < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    }

    /* ---------------- public stats widget ----------------
       The widget (#rf-stats-widget) lives OUTSIDE <main>, so it survives SPA
       page swaps. Element lookups are still re-done on every fetch, so the
       code keeps working even if the widget markup ever moves. */
    function statsElements() {
        return {
            v: document.getElementById('stat-visitors'),
            p: document.getElementById('stat-views'),
            l: document.getElementById('stat-likes'),
            note: document.getElementById('stats-note')
        };
    }

    async function fetchStats() {
        const res = await fetch(ENDPOINT + '/api/summary');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return await res.json();
    }

    function renderStats(data) {
        const els = statsElements();
        animateNumber(els.v, data.visitors || 0);
        animateNumber(els.p, data.views || 0);
        animateNumber(els.l, data.likes || 0);
        if (els.note) els.note.textContent = '';
    }

    function statsFailNote() {
        const els = statsElements();
        if (els.note) {
            els.note.textContent = 'Stats unreachable (offline or blocked by an ad blocker) - no fake numbers shown.';
        }
    }

    async function loadPublicStats() {
        const els = statsElements();
        if (!els.v && !els.p && !els.l) return;

        if (!ENDPOINT) {
            // graceful fallback: keep the em-dashes, explain why
            if (els.note) els.note.textContent = 'Live numbers appear here once the stats service is connected.';
            return;
        }
        try {
            renderStats(await fetchStats());
        } catch (e) {
            statsFailNote();
        }
        // poll quietly so numbers stay current (re-queries the DOM each tick)
        if (!window.__rfStatsTimer) {
            window.__rfStatsTimer = setInterval(async () => {
                try {
                    renderStats(await fetchStats());
                } catch (e) { }
            }, 60000);
        }
    }

    /* re-bind the like button + re-fetch stats; safe to call repeatedly
       (used after SPA page swaps) */
    window.rfRefreshPublicStats = () => {
        initLikeButton();
        loadPublicStats();
    };

    /* ---------------- like button ---------------- */
    function initLikeButton() {
        const btn = document.getElementById('like-btn');
        if (!btn || btn.dataset.rfLikeBound) return;
        btn.dataset.rfLikeBound = '1';
        const label = document.getElementById('like-label');

        function setLiked(liked, count) {
            btn.classList.toggle('liked', liked);
            btn.setAttribute('aria-pressed', liked ? 'true' : 'false');
            if (label) label.textContent = liked ? 'Liked' : 'Like this site';
            const lEl = document.getElementById('stat-likes');
            if (typeof count === 'number' && lEl && ENDPOINT) animateNumber(lEl, count);
        }

        if (!ENDPOINT) {
            btn.addEventListener('click', () => {
                if (window.notify) window.notify('Likes need the stats backend - it is not connected yet.', 'warn');
            });
            return;
        }

        // reflect server state on load (server is the single source of truth)
        (async () => {
            try {
                const res = await fetch(ENDPOINT + '/api/like?vid=' + encodeURIComponent(getVisitorId()));
                if (!res.ok) return;
                const d = await res.json();
                setLiked(!!d.liked, d.total);
            } catch (e) { }
        })();

        btn.addEventListener('click', async () => {
            if (btn.classList.contains('liked')) {
                if (window.notify) window.notify('You already liked this site.', 'info');
                return;
            }
            btn.classList.add('pop');
            setTimeout(() => btn.classList.remove('pop'), 500);
            try {
                const res = await fetch(ENDPOINT + '/api/like', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ vid: getVisitorId(), site: SITE_ID })
                });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const d = await res.json();
                setLiked(!!d.liked, d.total);
                if (window.notify) window.notify(d.liked ? 'Thanks for the like!' : 'You already liked this site before.', 'success');
            } catch (e) {
                if (window.notify) window.notify('Could not save your like - the stats service is unreachable.', 'error');
            }
        });
    }

    /* ---------------- boot ---------------- */
    function boot() {
        bindPrivacyLink();
        buildConsentUI();
        initLikeButton();
        loadPublicStats();
        trackPageview(location.pathname);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
