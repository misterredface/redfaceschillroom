let filteredSongs = [];
let isPlaylistInitialized = false;
let playUiBound = false;
let timelineAudioBound = false;
let tl = null; // live timeline elements of the current playlist page

window.resetPlaylistInit = () => {
    isPlaylistInitialized = false;
    window.onSongChange = null;
    window.onAudioLoadingChange = null;
    tl = null;
};

function syncPlayUI() {
    const iconPlay = document.getElementById('icon-play');
    const iconPause = document.getElementById('icon-pause');
    const playing = !globalAudio.paused && !!globalAudio.src;
    if (iconPlay) iconPlay.style.display = playing ? 'none' : 'block';
    if (iconPause) iconPause.style.display = playing ? 'block' : 'none';
    document.querySelectorAll('.song-item.active').forEach(el => {
        el.classList.toggle('playing', playing);
    });
}

// escape text that comes from song tags before it goes through innerHTML
function escapeHtml(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ---------- download button ----------
   Downloads the currently loaded song as a blob so failures (404, offline,
   empty player) can be detected and reported, and so the browser keeps the
   original filename + extension from songs.json. */
async function downloadCurrentSong() {
    const idx = window.getCurrentSongIndex();
    const song = globalSongs[idx];
    if (!song || !song.file) {
        if (window.notify) window.notify('Load a song first, then download it.', 'warn');
        return;
    }
    const url = window.resolvePlaylistPath(song.file);
    // Worker songs stream from /api/song/<id>, which has no file extension;
    // in that case build a friendly filename from the song title instead.
    const baseName = decodeURIComponent(String(song.file).split('/').pop() || 'song');
    const hasExt = /\.(mp3|ogg|wav|m4a|aac|flac|webm)$/i.test(baseName);
    const fileName = hasExt ? baseName
        : ((song.title || baseName || 'song').replace(/[\\/:*?"<>|]/g, '').trim() || 'song') + '.mp3';
    const btn = document.getElementById('btn-download');
    if (btn) btn.classList.add('busy');
    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
        if (window.notify) window.notify('Downloading "' + fileName + '"', 'success');
    } catch (err) {
        // last resort: plain link with download attribute (works same-origin
        // in most browsers, but we cannot detect its failure)
        try {
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            a.remove();
        } catch (e) { }
        // tell the owner exactly WHY it failed (404 = the mp3 is not on the
        // server, e.g. not uploaded to the repo / wrong name or folder case)
        const m = /HTTP (\d+)/.exec(err && err.message);
        const status = m ? m[1] : null;
        if (window.notify) {
            if (status === '404') {
                window.notify('"' + fileName + '" is missing on the server (404). Upload it to pages/playlist/songs/ with the exact name from songs.json.', 'error');
            } else {
                window.notify('Download failed' + (status ? ' (HTTP ' + status + ')' : '') + ' - the file could not be read.', 'error');
            }
        }
    } finally {
        if (btn) btn.classList.remove('busy');
    }
}

/* ---------- timeline: song info + seekable progress + times ---------- */
function formatTime(sec) {
    if (!isFinite(sec) || sec <= 0) return '0:00';
    sec = Math.floor(sec);
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}

function bindTimelineEls() {
    tl = {
        infoBg: document.getElementById('timeline-info-bg'),
        title: document.getElementById('timeline-title'),
        artist: document.getElementById('timeline-artist'),
        bar: document.getElementById('timeline-progress-container'),
        fill: document.getElementById('timeline-progress-fill'),
        cur: document.getElementById('timeline-current'),
        total: document.getElementById('timeline-total')
    };
}

function setTimelineLoading(loading) {
    if (!tl) return;
    if (tl.title) tl.title.classList.toggle('loading', loading);
    if (tl.artist) tl.artist.classList.toggle('loading', loading);
    if (tl.bar) tl.bar.classList.toggle('loading', loading);
    if (tl.infoBg) tl.infoBg.classList.toggle('loading', loading);
    const times = tl.infoBg ? tl.infoBg.querySelector('.timeline-times') : null;
    if (times) times.classList.toggle('loading', loading);
}

function updateTimelineProgress() {
    if (!tl || !tl.fill || !tl.fill.isConnected) return;
    const d = globalAudio.duration;
    const pct = (isFinite(d) && d > 0) ? Math.min(100, (globalAudio.currentTime / d) * 100) : 0;
    tl.fill.style.width = pct.toFixed(2) + '%';
    if (tl.cur) tl.cur.textContent = formatTime(globalAudio.currentTime);
}

function updateTimelineTotal() {
    if (!tl || !tl.total || !tl.total.isConnected) return;
    tl.total.textContent = formatTime(globalAudio.duration);
    updateTimelineProgress();
}

// The audio events fire on the ONE shared <audio> element created in
// global-player.js, so these listeners are attached exactly once no matter
// how many times the playlist page is (re)entered via the SPA navigation.
function bindTimelineAudio() {
    if (timelineAudioBound) return;
    timelineAudioBound = true;
    globalAudio.addEventListener('loadedmetadata', updateTimelineTotal);
    globalAudio.addEventListener('durationchange', updateTimelineTotal);
    globalAudio.addEventListener('timeupdate', updateTimelineProgress);
    globalAudio.addEventListener('emptied', () => {
        if (tl && tl.fill && tl.fill.isConnected) tl.fill.style.width = '0%';
    });
}

// click or drag on the progress bar to seek
function bindTimelineSeek() {
    if (!tl || !tl.bar) return;
    let dragging = false;
    const seekTo = e => {
        const d = globalAudio.duration;
        if (!isFinite(d) || d <= 0) return;
        const rect = tl.bar.getBoundingClientRect();
        if (!rect.width || !isFinite(e.clientX)) return;
        const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        if (!isFinite(ratio)) return;
        globalAudio.currentTime = ratio * d;
        updateTimelineProgress();
    };
    tl.bar.addEventListener('pointerdown', e => {
        dragging = true;
        try { tl.bar.setPointerCapture(e.pointerId); } catch (err) { }
        seekTo(e);
    });
    tl.bar.addEventListener('pointermove', e => { if (dragging) seekTo(e); });
    const endDrag = e => {
        if (!dragging) return;
        dragging = false;
        try { tl.bar.releasePointerCapture(e.pointerId); } catch (err) { }
    };
    tl.bar.addEventListener('pointerup', endDrag);
    tl.bar.addEventListener('pointercancel', endDrag);
}

function initPlaylist() {
    if (isPlaylistInitialized) return;
    isPlaylistInitialized = true;
    requestAnimationFrame(runPlaylistInit);
}
window.initPlaylist = initPlaylist;

function runPlaylistInit() {
    const btnPlay = document.getElementById('btn-play');
    const btnPrev = document.getElementById('btn-prev');
    const btnNext = document.getElementById('btn-next');
    const btnShuffle = document.getElementById('btn-shuffle');
    const btnSmartShuffle = document.getElementById('btn-smart-shuffle');
    const btnRepeat = document.getElementById('btn-repeat');
    const btnVolume = document.getElementById('btn-volume');
    const volumeSlider = document.getElementById('volume-slider');
    const btnCompact = document.getElementById('btn-compact');
    const playlistLayout = document.getElementById('playlist-layout');
    const searchInput = document.getElementById('search-input');
    const songListEl = document.getElementById('song-list');
    const currentTitle = document.getElementById('current-title');
    const currentArtist = document.getElementById('current-artist');
    const currentCover = document.getElementById('current-cover');
    const playerCard = document.getElementById('player-card');

    const defaultCover = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Crect width='300' height='300' fill='%231c141c'/%3E%3Ctext x='150' y='155' font-family='Arial' font-size='28' fill='%237a6d68' text-anchor='middle'%3ENo Cover%3C/text%3E%3C/svg%3E";

    bindTimelineEls();
    bindTimelineAudio();
    bindTimelineSeek();

    function getDominantColor(imgSrc) {
        return new Promise(resolve => {
            if (!imgSrc || imgSrc.startsWith('data:image/svg')) return resolve('#b23a3a');
            const img = new Image();
            img.crossOrigin = 'Anonymous';
            img.src = imgSrc;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = 1;
                canvas.height = 1;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                ctx.drawImage(img, 0, 0, 1, 1);
                let [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
                const brightness = (r * 299 + g * 587 + b * 114) / 1000;
                if (brightness < 80) {
                    r = Math.min(255, Math.floor(r * 1.8));
                    g = Math.min(255, Math.floor(g * 1.8));
                    b = Math.min(255, Math.floor(b * 1.8));
                }
                resolve('#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1));
            };
            img.onerror = () => resolve('#b23a3a');
        });
    }

    function setStatusLoading(loading) {
        setTimelineLoading(loading);
    }

    function highlightActive(song) {
        document.querySelectorAll('.song-item').forEach(el => {
            const match = !!song && el.getAttribute('data-file') === song.file;
            el.classList.toggle('active', match);
            el.classList.toggle('playing', match && !globalAudio.paused);
        });
    }

    async function applyDominantColor(cover) {
        const color = await getDominantColor(cover ? window.resolvePlaylistPath(cover) : defaultCover);
        if (playerCard) playerCard.style.setProperty('--grid-c1', color);
    }

    window.onSongChange = song => {
        if (!song) return;
        if (currentTitle) currentTitle.textContent = song.title;
        if (currentArtist) currentArtist.textContent = song.artist;
        if (currentCover) currentCover.src = song.cover ? window.resolvePlaylistPath(song.cover) : defaultCover;
        if (tl && tl.title && tl.title.isConnected) {
            if (tl.title) tl.title.textContent = song.title;
            if (tl.artist) tl.artist.textContent = song.artist;
            // reset the readout until the metadata of the new track arrives
            if (tl.fill) tl.fill.style.width = '0%';
            if (tl.cur) tl.cur.textContent = '0:00';
            if (tl.total) tl.total.textContent = '0:00';
        }
        setStatusLoading(true);
        highlightActive(song);
        applyDominantColor(song.cover);
    };
    window.onAudioLoadingChange = setStatusLoading;

    if (!playUiBound) {
        playUiBound = true;
        globalAudio.addEventListener('play', syncPlayUI);
        globalAudio.addEventListener('pause', syncPlayUI);
    }

    function renderPlaylist() {
        if (!songListEl) return;
        songListEl.innerHTML = '';
        if (filteredSongs.length === 0) {
            songListEl.innerHTML = '<li class="song-status-msg">No songs found.</li>';
            return;
        }
        filteredSongs.forEach(song => {
            const masterIndex = globalSongs.findIndex(s => s.file === song.file);
            const isCurrent = masterIndex === window.getCurrentSongIndex();
            const li = document.createElement('li');
            li.className = 'song-item' + (isCurrent ? ' active' : '') + (!globalAudio.paused && isCurrent ? ' playing' : '');
            li.setAttribute('data-file', song.file);
            const coverSrc = song.cover ? window.resolvePlaylistPath(song.cover) : defaultCover;
            li.innerHTML = `
                <img class="song-cover" src="${coverSrc}" alt="cover">
                <div class="song-details">
                    <div class="song-name">${escapeHtml(song.title)}</div>
                    <div class="song-artist">${escapeHtml(song.artist)}${song.album ? ' • ' + escapeHtml(song.album) : ''}</div>
                </div>
                <div class="song-eq"><div class="eq-bar"></div><div class="eq-bar"></div><div class="eq-bar"></div></div>
            `;
            li.addEventListener('click', () => {
                window.loadSong(masterIndex);
                globalAudio.play().catch(() => { });
            });
            songListEl.appendChild(li);
        });
    }

    if (songListEl) {
        songListEl.innerHTML = '<li class="song-status-msg">Loading songs...</li>';
    }

    window.loadSongs().then(() => {
        filteredSongs = [...globalSongs];
        renderPlaylist();
        if (globalAudio.src) {
            const currentFile = globalAudio.src.split('/').pop();
            const idx = globalSongs.findIndex(s => s.file.includes(currentFile));
            if (idx !== -1) {
                window.setCurrentSongIndex(idx);
                window.onSongChange(globalSongs[idx]);
                syncPlayUI();
                // returning to the page via SPA: metadata may already be known
                if (globalAudio.readyState >= 1 && isFinite(globalAudio.duration)) {
                    updateTimelineTotal();
                    setStatusLoading(false);
                }
            }
        } else if (globalSongs.length > 0) {
            window.loadSong(0);
        }
    }).catch(() => {
        if (songListEl) songListEl.innerHTML = '<li class="song-status-msg error">Failed to load songs.json.</li>';
    });

    if (btnPlay) {
        btnPlay.addEventListener('click', () => {
            if (!globalAudio.src) {
                const startFirst = () => {
                    if (globalSongs.length > 0) {
                        window.loadSong(0);
                        globalAudio.play().catch(() => { });
                    }
                };
                if (globalSongs.length > 0) startFirst();
                else window.loadSongs().then(startFirst).catch(() => { });
                return;
            }
            if (globalAudio.paused) globalAudio.play().catch(() => { });
            else globalAudio.pause();
        });
    }
    if (btnNext) btnNext.addEventListener('click', () => window.nextSong(false));
    if (btnPrev) btnPrev.addEventListener('click', () => window.prevSong());
    const btnDownload = document.getElementById('btn-download');
    if (btnDownload) btnDownload.addEventListener('click', downloadCurrentSong);
    if (btnRepeat) btnRepeat.addEventListener('click', () => window.setRepeatMode((window.getRepeatMode() + 1) % 3));
    if (btnShuffle) btnShuffle.addEventListener('click', () => window.setShuffleMode(window.getShuffleMode() === 1 ? 0 : 1));
    if (btnSmartShuffle) btnSmartShuffle.addEventListener('click', () => window.setShuffleMode(window.getShuffleMode() === 2 ? 0 : 2));
    if (btnVolume) btnVolume.addEventListener('click', () => window.toggleMute());
    if (volumeSlider) volumeSlider.addEventListener('input', e => window.setVolume(parseFloat(e.target.value)));
    if (btnCompact && playlistLayout) {
        btnCompact.addEventListener('click', () => {
            playlistLayout.classList.toggle('compact');
            btnCompact.classList.toggle('active');
        });
    }
    if (searchInput) {
        searchInput.addEventListener('input', e => {
            const q = e.target.value.toLowerCase();
            filteredSongs = globalSongs.filter(s => s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q));
            renderPlaylist();
        });
    }

    if (window.syncVolumeUI) window.syncVolumeUI();
}

if (document.getElementById('playlist-layout')) {
    initPlaylist();
}
