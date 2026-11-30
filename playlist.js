let filteredSongs = [];
let isPlaylistInitialized = false;
let playUiBound = false;

window.resetPlaylistInit = () => {
    isPlaylistInitialized = false;
    window.onSongChange = null;
    window.onAudioLoadingChange = null;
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
    const statusTitle = document.getElementById('status-title');
    const statusArtist = document.getElementById('status-artist');
    const loadingBar = document.getElementById('song-loading-bar');

    const defaultCover = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Crect width='300' height='300' fill='%231c141c'/%3E%3Ctext x='150' y='155' font-family='Arial' font-size='28' fill='%237a6d68' text-anchor='middle'%3ENo Cover%3C/text%3E%3C/svg%3E";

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
        if (statusTitle) statusTitle.classList.toggle('loading', loading);
        if (statusArtist) statusArtist.classList.toggle('loading', loading);
        if (loadingBar) loadingBar.classList.toggle('loading', loading);
    }

    function highlightActive(song) {
        document.querySelectorAll('.song-item').forEach(el => {
            const match = !!song && el.getAttribute('data-file') === song.file;
            el.classList.toggle('active', match);
            el.classList.toggle('playing', match && !globalAudio.paused);
        });
    }

    async function applyDominantColor(cover) {
        const color = await getDominantColor(cover || defaultCover);
        if (playerCard) playerCard.style.setProperty('--grid-c1', color);
    }

    window.onSongChange = song => {
        if (!song) return;
        if (currentTitle) currentTitle.textContent = song.title;
        if (currentArtist) currentArtist.textContent = song.artist;
        if (currentCover) currentCover.src = song.cover || defaultCover;
        if (statusTitle) statusTitle.textContent = song.title;
        if (statusArtist) statusArtist.textContent = song.artist;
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
            li.innerHTML = `
                <img class="song-cover" src="${song.cover || defaultCover}" alt="cover">
                <div class="song-details">
                    <div class="song-name">${song.title}</div>
                    <div class="song-artist">${song.artist}${song.album ? ' • ' + song.album : ''}</div>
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
