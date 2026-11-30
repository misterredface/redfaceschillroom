const globalAudio = new Audio();
let globalSongs = [];
let currentSongIndex = 0;
let isPlaying = false;
let shuffleMode = 0;
let repeatMode = 0;
let previousVolume = 1;
let playerClosed = false;
let songsPromise = null;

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
    if (miniCover) miniCover.src = song.cover || fallbackCover;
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
    if (slider) slider.value = globalAudio.volume;
    const miniSlider = document.getElementById('mini-volume-slider');
    if (miniSlider) miniSlider.value = globalAudio.volume;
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
        songsPromise = fetch('songs.json?t=' + Date.now())
            .then(res => {
                if (!res.ok) throw new Error('songs.json not found');
                return res.json();
            })
            .then(data => {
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
    globalAudio.src = song.file;
    localStorage.setItem('savedSong', JSON.stringify(song));
    localStorage.setItem('currentTime', '0');
    playerClosed = false;
    localStorage.removeItem('playerClosed');
    updateMiniPlayer(song);
    if (window.onSongChange) window.onSongChange(song, index);
    if (!window.location.pathname.includes('playlist.html')) showMiniPlayer();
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
if (miniVolume) miniVolume.addEventListener('click', () => window.toggleMute());

const miniVolSlider = document.getElementById('mini-volume-slider');
if (miniVolSlider) miniVolSlider.addEventListener('input', e => window.setVolume(parseFloat(e.target.value)));

const miniOpen = document.getElementById('mini-open');
if (miniOpen) {
    miniOpen.addEventListener('click', () => {
        const playlistLink = document.querySelector('a.nav-item[href="playlist.html"]');
        if (playlistLink) playlistLink.click();
        else window.location.href = 'playlist.html';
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

    // warm the caches so the first page switch feels instant
    setTimeout(() => { prefetchPage('index.html'); prefetchPage('playlist.html'); }, 500);
    setTimeout(() => window.loadSongs(), 1200);

    // restore session
    playerClosed = localStorage.getItem('playerClosed') === 'true';
    const savedSong = localStorage.getItem('savedSong');
    if (savedSong) {
        try {
            const song = JSON.parse(savedSong);
            globalAudio.src = song.file;
            updateMiniPlayer(song);
            const savedTime = parseFloat(localStorage.getItem('currentTime') || '0');
            globalAudio.addEventListener('loadedmetadata', () => {
                globalAudio.currentTime = savedTime;
            }, { once: true });
            if (!playerClosed) {
                if (!window.location.pathname.includes('playlist.html')) showMiniPlayer();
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

        doc.querySelectorAll('link[rel="stylesheet"]').forEach(newLink => {
            const href = newLink.href;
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

        const isPlaylist = url.includes('playlist.html');
        if (isPlaylist) {
            if (window.resetPlaylistInit) window.resetPlaylistInit();
        } else {
            if (window.resetMainInit) window.resetMainInit();
        }

        const scriptsToLoad = [];
        doc.querySelectorAll('script[src]').forEach(oldScript => {
            const src = oldScript.src;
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
            } else {
                if (globalAudio.src) showMiniPlayer();
                if (window.initMain) window.initMain();
            }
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
