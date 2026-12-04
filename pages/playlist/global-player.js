const globalAudio = new Audio();
let globalSongs = [];
let currentSongIndex = 0;
let isPlaying = false;
let shuffleMode = 0;
let repeatMode = 0;
let previousVolume = 1;
let playerClosed = false;
let songsPromise = null;

/* ---------- site paths (multi-page structure) ----------
   Pages now live at clean URLs (/, /playlist/, /socials/) while shared
   player assets stay in pages/playlist/. Each page declares
   window.PLAYLIST_BASE before this script loads:
       root page:        'pages/playlist/'
       /playlist/ etc.:  '../pages/playlist/'
   songs.json entries ("songs/x.mp3", "covers/x.png") are relative to that
   folder and get prefixed at the point of use. */
/* Depth is derived from the live URL, not from per-page config: SPA swaps
   pushState to clean URLs at different depths and inline page scripts do
   not re-run, so anything captured at load time would go stale. */
window.siteBase = () => {
    const seg = location.pathname.replace(/\/+$/, '').split('/').pop();
    return (seg === 'playlist' || seg === 'socials' || seg === 'mainpage') ? '../' : '';
};
window.playlistBase = () => {
    if (typeof window.PLAYLIST_BASE === 'string' && window.PLAYLIST_BASE_CUSTOM) return window.PLAYLIST_BASE;
    return window.siteBase() + 'pages/playlist/';
};
window.resolvePlaylistPath = p => {
    if (!p || /^(https?:|data:|blob:|\/)/i.test(p)) return p;
    return window.playlistBase() + p;
};
const isPlaylistPage = () => /\/playlist(\/index\.html)?\/?$/.test(location.pathname);

function formatTime(sec) {
    if (!isFinite(sec) || sec <= 0) return '0:00';
    sec = Math.floor(sec);
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}

/* ---------- volume + fades ---------- */
let userVolume = 1;
try {
    const savedVol = parseFloat(localStorage.getItem('volume'));
    if (!isNaN(savedVol)) userVolume = Math.min(1, Math.max(0, savedVol));
} catch (e) { }
let fadeRAF = null;
let fading = false;

function applyVol(v) {
    globalAudio.volume = Math.min(1, Math.max(0, v));
}
function fadeTo(target, ms, done) {
    if (fadeRAF) cancelAnimationFrame(fadeRAF);
    const from = globalAudio.volume;
    const start = performance.now();
    fading = true;
    function step(now) {
        const k = Math.min(1, (now - start) / ms);
        const eased = k * k * (3 - 2 * k);
        applyVol(from + (target - from) * eased);
        if (k < 1) fadeRAF = requestAnimationFrame(step);
        else { fadeRAF = null; fading = false; if (done) done(); }
    }
    fadeRAF = requestAnimationFrame(step);
}
window.fadePause = () => {
    if (!globalAudio.src) return;
    fadeTo(0, 240, () => globalAudio.pause());
};

const fallbackCover = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='%231c141c'/%3E%3Ctext x='50' y='50' font-family='Arial' font-size='14' fill='%237a6d68' text-anchor='middle'%3ENo Cover%3C/text%3E%3C/svg%3E";

const miniPlayer = document.getElementById('mini-player');
const miniCover = document.getElementById('mini-cover');
const miniTitle = document.getElementById('mini-title');
const miniArtist = document.getElementById('mini-artist');
const miniPlay = document.getElementById('mini-play');

function showMiniPlayer() {
    if (miniPlayer && !playerClosed) miniPlayer.classList.add('active');
}

function hideMiniPlayer() {
    if (miniPlayer) miniPlayer.classList.remove('active');
}

function updateMiniPlayer(song) {
    if (!song) return;
    if (miniCover) miniCover.src = song.cover ? window.resolvePlaylistPath(song.cover) : fallbackCover;
    if (miniTitle) miniTitle.textContent = song.title;
    if (miniArtist) miniArtist.textContent = song.artist;
}
window.updateMiniPlayer = updateMiniPlayer;

function setMiniPlayState(playing) {
    const iconPlay = document.getElementById('mini-icon-play');
    const iconPause = document.getElementById('mini-icon-pause');
    if (iconPlay) iconPlay.style.display = playing ? 'none' : 'block';
    if (iconPause) iconPause.style.display = playing ? 'block' : 'none';
}

/* Volume slider fix: while the user is dragging a slider (or a fade is
   running), `volumechange` events used to write back into the slider and
   snap the thumb around mid-drag (the reported "slider moves by itself"
   bug). These helpers let syncVolumeUI skip a slider that is actively
   being used, while still updating the OTHER sliders in sync. */
function sliderIsBusy(slider) {
    if (!slider) return false;
    return fading ||
        slider.dataset.dragging === '1' ||
        slider.dataset.kbFocus === '1' ||
        slider.matches(':active');
}

function bindSliderGuard(slider) {
    if (!slider || slider.dataset.guardBound) return;
    slider.dataset.guardBound = '1';
    slider.addEventListener('pointerdown', () => { slider.dataset.dragging = '1'; });
    const release = () => { delete slider.dataset.dragging; };
    slider.addEventListener('pointerup', release);
    slider.addEventListener('pointercancel', release);
    slider.addEventListener('focus', () => { slider.dataset.kbFocus = '1'; });
    slider.addEventListener('blur', () => { delete slider.dataset.kbFocus; });
}

function syncVolumeUI() {
    const muted = globalAudio.muted || globalAudio.volume === 0;
    const pairs = [
        ['mini-volume-icon', 'mini-volume-mute'],
        ['icon-volume', 'icon-mute']
    ];
    pairs.forEach(pair => {
        const onEl = document.getElementById(pair[0]);
        const offEl = document.getElementById(pair[1]);
        if (onEl) onEl.style.display = muted ? 'none' : 'block';
        if (offEl) offEl.style.display = muted ? 'block' : 'none';
    });
    const slider = document.getElementById('volume-slider');
    bindSliderGuard(slider);
    if (slider && !sliderIsBusy(slider)) slider.value = globalAudio.volume;
    const miniSlider = document.getElementById('mini-volume-slider');
    bindSliderGuard(miniSlider);
    if (miniSlider && !sliderIsBusy(miniSlider)) miniSlider.value = globalAudio.volume;
}
window.syncVolumeUI = syncVolumeUI;

window.setVolume = value => {
    globalAudio.muted = false;
    userVolume = Math.max(0, Math.min(1, value));
    localStorage.setItem('volume', String(userVolume));
    if (!fading) applyVol(userVolume);
};

window.toggleMute = () => {
    if (globalAudio.muted) {
        globalAudio.muted = false;
        if (globalAudio.volume === 0) {
            userVolume = previousVolume || 1;
            applyVol(userVolume);
        }
    } else {
        if (globalAudio.volume > 0) previousVolume = globalAudio.volume;
        globalAudio.muted = true;
    }
};

window.loadSongs = () => {
    if (!songsPromise) {
        /* Songs now come from the Cloudflare Worker (uploaded via /admin,
           streamed from /api/song/<id> which also counts plays/downloads).
           If the Worker is unreachable or has no songs yet, fall back to the
           local pages/playlist/songs.json so the player keeps working. */
        const ENDPOINT = (window.RF_ANALYTICS_ENDPOINT || '').replace(/\/+$/, '');
        const fromWorker = ENDPOINT
            ? fetch(ENDPOINT + '/api/songs?t=' + Date.now())
                .then(res => {
                    if (!res.ok) throw new Error('worker songs unavailable');
                    return res.json();
                })
                .then(data => {
                    const list = ((data && data.songs) || []).map(s => ({
                        title: s.title || 'Unknown Title',
                        artist: s.artist || 'Unknown Artist',
                        album: s.album || '',
                        cover: s.cover || '',
                        file: ENDPOINT + '/api/song/' + s.id
                    }));
                    if (!list.length) throw new Error('no songs uploaded yet');
                    return list;
                })
            : Promise.reject(new Error('no worker endpoint configured'));

        songsPromise = fromWorker.catch(() =>
            fetch(window.resolvePlaylistPath('songs.json') + '?t=' + Date.now())
                .then(res => {
                    if (!res.ok) throw new Error('songs.json not found');
                    return res.json();
                })
        ).then(data => {
            globalSongs = data.map(item => {
                const song = typeof item === 'string' ? { file: item } : item;
                const fileName = decodeURIComponent(String(song.file).split('/').pop() || '').replace(/\.[^.]+$/, '');
                return {
                    title: song.title || fileName || 'Unknown Title',
                    artist: song.artist || 'Unknown Artist',
                    album: song.album || '',
                    cover: song.cover || '',
                    file: song.file
                };
            });
            globalSongs.sort((a, b) => a.title.localeCompare(b.title));
            return globalSongs;
        });
        songsPromise.catch(() => {
            songsPromise = null;
        });
    }
    return songsPromise;
};

window.setCurrentSongIndex = index => {
    currentSongIndex = index;
};
window.getCurrentSongIndex = () => currentSongIndex;

window.setShuffleMode = mode => {
    shuffleMode = mode;
    const btnShuffle = document.getElementById('btn-shuffle');
    const btnSmart = document.getElementById('btn-smart-shuffle');
    if (btnShuffle) btnShuffle.classList.toggle('active', mode === 1);
    if (btnSmart) btnSmart.classList.toggle('active', mode === 2);
};
window.getShuffleMode = () => shuffleMode;

window.setRepeatMode = mode => {
    repeatMode = mode;
    const btn = document.getElementById('btn-repeat');
    const iconRepeat = document.getElementById('icon-repeat');
    const iconRepeat1 = document.getElementById('icon-repeat-1');
    if (btn) btn.classList.toggle('active', mode > 0);
    if (iconRepeat) iconRepeat.style.display = mode === 2 ? 'none' : 'block';
    if (iconRepeat1) iconRepeat1.style.display = mode === 2 ? 'block' : 'none';
};
window.getRepeatMode = () => repeatMode;

window.loadSong = index => {
    if (globalSongs.length === 0 || !globalSongs[index]) return;
    currentSongIndex = index;
    const song = globalSongs[index];
    globalAudio.src = window.resolvePlaylistPath(song.file);
    localStorage.setItem('savedSong', JSON.stringify(song));
    localStorage.setItem('currentTime', '0');
    playerClosed = false;
    localStorage.removeItem('playerClosed');
    updateMiniPlayer(song);
    updateMediaSession(song);
    if (window.onSongChange) window.onSongChange(song, index);
    if (!isPlaylistPage()) showMiniPlayer();
};

window.nextSong = (isAutomatic = false) => {
    if (globalSongs.length === 0) {
        window.loadSongs().then(() => window.nextSong(isAutomatic)).catch(() => { });
        return;
    }
    if (repeatMode === 2 && isAutomatic) {
        globalAudio.currentTime = 0;
        globalAudio.play().catch(() => { });
        return;
    }
    let nextIndex = currentSongIndex;
    if (shuffleMode === 1) {
        do {
            nextIndex = Math.floor(Math.random() * globalSongs.length);
        } while (globalSongs.length > 1 && nextIndex === currentSongIndex);
    } else if (shuffleMode === 2) {
        const current = globalSongs[currentSongIndex];
        const sameArtist = globalSongs.filter((s, i) => s.artist === current.artist && i !== currentSongIndex);
        if (sameArtist.length > 0 && Math.random() > 0.3) {
            nextIndex = globalSongs.findIndex(s => s.file === sameArtist[Math.floor(Math.random() * sameArtist.length)].file);
        } else {
            do {
                nextIndex = Math.floor(Math.random() * globalSongs.length);
            } while (globalSongs.length > 1 && nextIndex === currentSongIndex);
        }
    } else {
        nextIndex++;
        if (nextIndex >= globalSongs.length) {
            if (repeatMode === 1 || !isAutomatic) nextIndex = 0;
            else {
                globalAudio.pause();
                return;
            }
        }
    }
    window.loadSong(nextIndex);
    if (isPlaying || !isAutomatic) globalAudio.play().catch(() => { });
};

window.prevSong = () => {
    if (globalSongs.length === 0) {
        window.loadSongs().then(() => window.prevSong()).catch(() => { });
        return;
    }
    currentSongIndex = currentSongIndex - 1 < 0 ? globalSongs.length - 1 : currentSongIndex - 1;
    window.loadSong(currentSongIndex);
    globalAudio.play().catch(() => { });
};

globalAudio.addEventListener('play', () => {
    isPlaying = true;
    setMiniPlayState(true);
    localStorage.setItem('isPlaying', 'true');
    // fade in when the volume was ramped down (pause / song switch)
    if (!globalAudio.muted && globalAudio.volume < userVolume - 0.01) {
        fadeTo(userVolume, 420);
    }
});
globalAudio.addEventListener('pause', () => {
    isPlaying = false;
    setMiniPlayState(false);
    localStorage.setItem('isPlaying', 'false');
});
globalAudio.addEventListener('timeupdate', () => {
    localStorage.setItem('currentTime', String(globalAudio.currentTime));
});
globalAudio.addEventListener('ended', () => window.nextSong(true));
globalAudio.addEventListener('waiting', () => {
    if (window.onAudioLoadingChange) window.onAudioLoadingChange(true);
});
globalAudio.addEventListener('canplay', () => {
    if (window.onAudioLoadingChange) window.onAudioLoadingChange(false);
});
globalAudio.addEventListener('playing', () => {
    if (window.onAudioLoadingChange) window.onAudioLoadingChange(false);
});
globalAudio.addEventListener('error', () => {
    if (window.onAudioLoadingChange) window.onAudioLoadingChange(false);
});
globalAudio.addEventListener('volumechange', syncVolumeUI);

/* ---------- Media Session API (lock screen / OS media controls) ----------
   Shows title/artist/album/artwork in Android & Samsung notification
   players, iOS lock screen, etc. Handlers that a browser does not support
   are simply skipped (setActionHandler throws TypeError for unknown
   actions, caught below). Support differs per browser - see README. */
const mediaSessionSupported = 'mediaSession' in navigator;
let positionStateLast = 0;
const artworkCache = new Map();

function artworkForSong(song) {
    return new Promise(resolve => {
        const cover = song && song.cover ? window.resolvePlaylistPath(song.cover) : '';
        if (!cover || !mediaSessionSupported) return resolve([]);
        if (artworkCache.has(cover)) return resolve(artworkCache.get(cover));
        const img = new Image();
        img.onload = () => {
            const type = cover.split('.').pop().toLowerCase() === 'png' ? 'image/png' : 'image/jpeg';
            const art = [{
                src: new URL(cover, location.href).href,
                sizes: img.naturalWidth + 'x' + img.naturalHeight,
                type: type
            }];
            artworkCache.set(cover, art);
            resolve(art);
        };
        img.onerror = () => { artworkCache.set(cover, []); resolve([]); };
        img.src = cover;
    });
}

function updateMediaSession(song) {
    if (!mediaSessionSupported || !song) return;
    const meta = art => {
        try {
            navigator.mediaSession.metadata = new MediaMetadata({
                title: song.title || 'Unknown Title',
                artist: song.artist || 'Unknown Artist',
                album: song.album || "RedFace's Chill Room",
                artwork: art
            });
        } catch (e) { }
    };
    meta([]);
    artworkForSong(song).then(art => {
        if (art.length && navigator.mediaSession.metadata) meta(art);
    });
}

function bindMediaSessionHandlers() {
    if (!mediaSessionSupported || window.__mediaSessionBound) return;
    window.__mediaSessionBound = true;
    const set = (action, fn) => {
        try { navigator.mediaSession.setActionHandler(action, fn); } catch (e) { }
    };
    set('play', () => globalAudio.play().catch(() => { }));
    set('pause', () => globalAudio.pause());
    set('previoustrack', () => window.prevSong());
    set('nexttrack', () => window.nextSong(false));
    set('seekbackward', d => {
        try { globalAudio.currentTime = Math.max(0, globalAudio.currentTime - ((d && d.seekOffset) || 10)); } catch (e) { }
    });
    set('seekforward', d => {
        try { globalAudio.currentTime = Math.min(globalAudio.duration || 0, globalAudio.currentTime + ((d && d.seekOffset) || 10)); } catch (e) { }
    });
    set('seekto', d => {
        try { if (d && isFinite(d.seekTime)) globalAudio.currentTime = d.seekTime; } catch (e) { }
    });
    set('stop', () => globalAudio.pause());
}

function updatePositionState(force) {
    if (!mediaSessionSupported) return;
    const d = globalAudio.duration;
    if (!isFinite(d) || d <= 0) return;
    const now = performance.now();
    if (!force && now - positionStateLast < 1000) return;
    positionStateLast = now;
    try {
        navigator.mediaSession.setPositionState({
            duration: d,
            playbackRate: globalAudio.playbackRate,
            position: Math.min(globalAudio.currentTime, d)
        });
    } catch (e) { }
}

/* ---------- mini player timeline (progress + seek + times) ---------- */
const miniProgress = document.getElementById('mini-progress');
const miniProgressFill = document.getElementById('mini-progress-fill');
const miniTimeCur = document.getElementById('mini-time-current');
const miniTimeTotal = document.getElementById('mini-time-total');

function updateMiniTimeline() {
    if (!miniProgressFill) return;
    const d = globalAudio.duration;
    const pct = (isFinite(d) && d > 0) ? Math.min(100, (globalAudio.currentTime / d) * 100) : 0;
    miniProgressFill.style.width = pct.toFixed(2) + '%';
    if (miniTimeCur) miniTimeCur.textContent = formatTime(globalAudio.currentTime);
    if (miniTimeTotal) miniTimeTotal.textContent = formatTime(d);
}

function bindMiniTimeline() {
    if (!miniProgress) return;
    globalAudio.addEventListener('timeupdate', () => {
        updateMiniTimeline();
        updatePositionState(false);
    });
    globalAudio.addEventListener('loadedmetadata', () => {
        updateMiniTimeline();
        updatePositionState(true);
    });
    globalAudio.addEventListener('durationchange', updateMiniTimeline);
    let dragging = false;
    const seekTo = e => {
        const d = globalAudio.duration;
        if (!isFinite(d) || d <= 0) return;
        const rect = miniProgress.getBoundingClientRect();
        if (!rect.width || !isFinite(e.clientX)) return;
        const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        if (!isFinite(ratio)) return;
        globalAudio.currentTime = ratio * d;
        updateMiniTimeline();
    };
    miniProgress.addEventListener('pointerdown', e => {
        dragging = true;
        try { miniProgress.setPointerCapture(e.pointerId); } catch (err) { }
        seekTo(e);
    });
    miniProgress.addEventListener('pointermove', e => { if (dragging) seekTo(e); });
    const endDrag = e => {
        if (!dragging) return;
        dragging = false;
        try { miniProgress.releasePointerCapture(e.pointerId); } catch (err) { }
    };
    miniProgress.addEventListener('pointerup', endDrag);
    miniProgress.addEventListener('pointercancel', endDrag);
}

/* ---------- mini player controls ---------- */
if (miniPlay) {
    miniPlay.addEventListener('click', () => {
        if (!globalAudio.src) {
            window.loadSongs().then(() => {
                if (globalSongs.length > 0) {
                    window.loadSong(0);
                    globalAudio.play().catch(() => { });
                }
            }).catch(() => { });
            return;
        }
        if (globalAudio.paused) globalAudio.play().catch(() => { });
        else window.fadePause();
    });
}

const miniPrev = document.getElementById('mini-prev');
if (miniPrev) miniPrev.addEventListener('click', () => window.prevSong());

const miniNext = document.getElementById('mini-next');
if (miniNext) miniNext.addEventListener('click', () => window.nextSong(false));

const miniVolume = document.getElementById('mini-volume');
if (miniVolume) {
    const volumeWrap = miniVolume.closest('.mini-volume-wrap');
    const isCoarsePointer = window.matchMedia('(hover: none)').matches;
    if (isCoarsePointer && volumeWrap) {
        // Touch devices have no hover, so the popup volume slider can never
        // open by hovering. First tap on the icon opens the popover, the
        // next tap toggles mute, and tapping anywhere else closes it.
        // (Registered BEFORE the mute listener below; stopImmediatePropagation
        // stops the mute toggle from running on the opening tap.)
        miniVolume.addEventListener('click', e => {
            if (!volumeWrap.classList.contains('open')) {
                e.stopImmediatePropagation();
                volumeWrap.classList.add('open');
            }
        });
        document.addEventListener('pointerdown', e => {
            if (!volumeWrap.contains(e.target)) volumeWrap.classList.remove('open');
        });
        window.addEventListener('blur', () => volumeWrap.classList.remove('open'));
    }
    miniVolume.addEventListener('click', () => window.toggleMute());
}

const miniVolSlider = document.getElementById('mini-volume-slider');
if (miniVolSlider) miniVolSlider.addEventListener('input', e => window.setVolume(parseFloat(e.target.value)));

const miniOpen = document.getElementById('mini-open');
if (miniOpen) {
    miniOpen.addEventListener('click', () => {
        const playlistLink = document.querySelector('a.nav-item[data-nav="playlist"]') ||
            document.querySelector('a.nav-item[href*="playlist"]');
        if (playlistLink) playlistLink.click();
    });
}

const miniClose = document.getElementById('mini-close');
if (miniClose) {
    miniClose.addEventListener('click', () => {
        playerClosed = true;
        localStorage.setItem('playerClosed', 'true');
        window.fadePause();
        hideMiniPlayer();
    });
}

/* ---------- themes (dark / light / coral), remembered ---------- */
const THEMES = ['dark', 'light', 'coral'];
function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
    if (window.refreshAtmosphere) window.refreshAtmosphere();
}

/* ---------- SPA navigation: cache + prefetch + fade ---------- */
const pageCache = new Map();
function prefetchPage(url) {
    const abs = new URL(url, location.href).href;
    if (!pageCache.has(abs)) {
        pageCache.set(abs, fetch(abs).then(r => r.text()).catch(() => null));
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const themeToggle = document.getElementById('theme-toggle');
    const savedTheme = localStorage.getItem('theme');
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(savedTheme || (systemPrefersDark ? 'dark' : 'light'));
    if (themeToggle) {
        themeToggle.addEventListener('click', () => {
            const current = document.documentElement.getAttribute('data-theme');
            const next = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length];
            applyTheme(next);
        });
    }

    // Freeze internal hrefs to absolute URLs now, while relative paths are
    // still guaranteed to resolve against the real, current page URL.
    // Without this, pushState to a deeper/shallower clean URL would change
    // the document base and break every relative link after a SPA swap.
    document.querySelectorAll('a[data-link], .nav-item').forEach(a => {
        const raw = a.getAttribute('href');
        if (raw && raw !== '#') a.href = new URL(raw, location.href).href;
    });
    // Same freeze for scripts, links and images: after pushState to a page
    // at a different depth, reading .src/.href of relative elements would
    // re-resolve against the NEW base and (a) break the "already loaded"
    // script check -> global-player.js would re-execute and throw
    // "globalAudio already declared", (b) double-load stylesheets.
    document.querySelectorAll('script[src]').forEach(s => {
        const raw = s.getAttribute('src');
        if (raw) s.src = new URL(raw, location.href).href;
    });
    document.querySelectorAll('link[href]').forEach(l => {
        const raw = l.getAttribute('href');
        if (raw && !/^(data:|https?:)/i.test(raw)) l.href = new URL(raw, location.href).href;
    });
    document.querySelectorAll('img[src]').forEach(i => {
        const raw = i.getAttribute('src');
        if (raw && !raw.startsWith('data:')) i.src = new URL(raw, location.href).href;
    });

    bindMediaSessionHandlers();
    bindMiniTimeline();

    // warm the caches so the first page switch feels instant:
    // prefetch whatever the current nav actually links to
    setTimeout(() => {
        document.querySelectorAll('a[data-link]').forEach(a => prefetchPage(a.href));
    }, 500);
    setTimeout(() => window.loadSongs(), 1200);

    // restore session
    playerClosed = localStorage.getItem('playerClosed') === 'true';
    const savedSong = localStorage.getItem('savedSong');
    if (savedSong) {
        try {
            const song = JSON.parse(savedSong);
            globalAudio.src = window.resolvePlaylistPath(song.file);
            updateMiniPlayer(song);
            updateMediaSession(song);
            const savedTime = parseFloat(localStorage.getItem('currentTime') || '0');
            globalAudio.addEventListener('loadedmetadata', () => {
                globalAudio.currentTime = savedTime;
            }, { once: true });
            if (!playerClosed) {
                if (!isPlaylistPage()) showMiniPlayer();
                if (localStorage.getItem('isPlaying') === 'true') globalAudio.play().catch(() => { });
            }
        } catch (e) { }
    }
    applyVol(userVolume);
    syncVolumeUI();

    const continueBtn = document.getElementById('continue-btn');
    if (continueBtn) {
        continueBtn.addEventListener('click', () => {
            const warning = document.getElementById('mobile-warning');
            if (warning) warning.classList.add('hidden');
        });
    }
});

document.addEventListener('click', e => {
    const link = e.target.closest('a');
    if (!link || !link.hasAttribute('data-link')) return;
    e.preventDefault();
    const url = link.href;

    // clicking the tab of the page you are already on: do nothing
    if (new URL(url).pathname === location.pathname) return;

    const currentMain = document.querySelector('main');
    const swapStart = performance.now();
    if (currentMain) currentMain.classList.add('page-out');

    let promise = pageCache.get(url);
    if (!promise) {
        promise = fetch(url).then(res => res.text()).catch(() => null);
        pageCache.set(url, promise);
    }

    promise.then(html => {
        if (!html) { window.location.href = url; return; }
        // let the fade-out breathe, but never slower than 260ms
        const wait = Math.max(0, 260 - (performance.now() - swapStart));
        setTimeout(() => swapPage(html, url), wait);
    });

    function swapPage(html, url) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        // Relative URLs inside the fetched page must resolve against the
        // FETCHED page's directory, not against our (possibly different)
        // current depth - otherwise clean-URL pages at different levels
        // would break each other's assets after a SPA swap.
        const fetchedBase = url.replace(/[^/]*$/, '');
        const abs = (raw) => { try { return new URL(raw, fetchedBase).href; } catch (e) { return raw; } };

        doc.querySelectorAll('link[rel="stylesheet"]').forEach(newLink => {
            const href = abs(newLink.getAttribute('href'));
            const alreadyLoaded = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some(l => l.href === href);
            if (!alreadyLoaded) {
                const el = document.createElement('link');
                el.rel = 'stylesheet';
                el.href = href;
                document.head.appendChild(el);
            }
        });

        const newMain = doc.querySelector('main');
        const mainNow = document.querySelector('main');
        if (newMain && mainNow) {
            newMain.querySelectorAll('a[href]').forEach(a => {
                const raw = a.getAttribute('href');
                if (raw && raw !== '#') a.href = abs(raw);
            });
            newMain.querySelectorAll('img[src]').forEach(img => {
                img.src = abs(img.getAttribute('src'));
            });
            mainNow.replaceWith(newMain);
            requestAnimationFrame(() => requestAnimationFrame(() => newMain.classList.add('page-in')));
        }

        document.title = doc.title;
        window.scrollTo(0, 0);
        const backToTop = document.getElementById('back-to-top');
        if (backToTop) backToTop.classList.remove('visible');

        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.toggle('active', item.href === url);
        });
        if (window.moveHighlight) {
            const activeItem = document.querySelector('.nav-item.active');
            window.moveHighlight(activeItem);
            requestAnimationFrame(() => window.moveHighlight(activeItem));
        }

        history.pushState({}, '', url);

        const targetPath = new URL(url).pathname;
        const isPlaylist = /\/playlist(\/index\.html)?\/?$/.test(targetPath);
        const isSocials = /\/socials(\/index\.html)?\/?$/.test(targetPath);
        if (isPlaylist) {
            if (window.resetPlaylistInit) window.resetPlaylistInit();
        } else if (isSocials) {
            if (window.resetSocialsInit) window.resetSocialsInit();
        } else {
            if (window.resetMainInit) window.resetMainInit();
        }

        const scriptsToLoad = [];
        doc.querySelectorAll('script[src]').forEach(oldScript => {
            const src = abs(oldScript.getAttribute('src'));
            const alreadyLoaded = Array.from(document.querySelectorAll('script[src]')).some(s => s.src === src);
            if (!alreadyLoaded) {
                scriptsToLoad.push(new Promise(resolve => {
                    const el = document.createElement('script');
                    el.src = src;
                    el.onload = resolve;
                    el.onerror = resolve;
                    document.body.appendChild(el);
                }));
            }
        });

        Promise.all(scriptsToLoad).then(() => {
            if (window.initGrid) window.initGrid();
            if (isPlaylist) {
                hideMiniPlayer();
                if (window.initPlaylist) window.initPlaylist();
            } else if (isSocials) {
                if (globalAudio.src) showMiniPlayer();
                if (window.initSocials) window.initSocials();
            } else {
                if (globalAudio.src) showMiniPlayer();
                if (window.initMain) window.initMain();
            }
            // let the analytics tracker follow SPA page changes
            window.dispatchEvent(new CustomEvent('rf:navigate', { detail: { url: url, path: targetPath } }));
        });
    }
});

window.addEventListener('popstate', () => window.location.reload());

function setupNavigation() {
    const navBar = document.querySelector('.nav-bar');
    const highlight = document.querySelector('.nav-highlight');
    if (!navBar || !highlight) return;

    function moveHighlight(element) {
        if (!element) return;
        highlight.style.width = element.offsetWidth + 'px';
        highlight.style.transform = 'translateX(' + element.offsetLeft + 'px)';
    }
    window.moveHighlight = moveHighlight;

    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('pointerenter', () => moveHighlight(item));
    });

    navBar.addEventListener('pointerleave', () => {
        moveHighlight(document.querySelector('.nav-item.active'));
    });

    window.addEventListener('resize', () => {
        moveHighlight(document.querySelector('.nav-item.active'));
    });
    window.addEventListener('load', () => {
        moveHighlight(document.querySelector('.nav-item.active'));
    });
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
            moveHighlight(document.querySelector('.nav-item.active'));
        });
    }

    moveHighlight(document.querySelector('.nav-item.active'));
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupNavigation);
} else {
    setupNavigation();
}
