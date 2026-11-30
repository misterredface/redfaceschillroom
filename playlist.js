let filteredSongs = [];
let shuffleMode = 0;
let repeatMode = 0;
let isMuted = false;
let previousVolume = 1;
let isPlaylistInitialized = false;

window.resetPlaylistInit = () => {
    isPlaylistInitialized = false;
};

function initPlaylist() {
    if (isPlaylistInitialized) return;
    isPlaylistInitialized = true;

    requestAnimationFrame(() => {
        runPlaylistInit();
    });
}

function runPlaylistInit() {
    const btnPlay = document.getElementById('btn-play');
    const btnPrev = document.getElementById('btn-prev');
    const btnNext = document.getElementById('btn-next');
    const iconPlay = document.getElementById('icon-play');
    const iconPause = document.getElementById('icon-pause');
    const btnShuffle = document.getElementById('btn-shuffle');
    const btnSmartShuffle = document.getElementById('btn-smart-shuffle');
    const btnRepeat = document.getElementById('btn-repeat');
    const iconRepeat = document.getElementById('icon-repeat');
    const iconRepeat1 = document.getElementById('icon-repeat-1');
    const btnVolume = document.getElementById('btn-volume');
    const iconVolume = document.getElementById('icon-volume');
    const iconMute = document.getElementById('icon-mute');
    const volumeSlider = document.getElementById('volume-slider');
    const btnCompact = document.getElementById('btn-compact');
    const playlistLayout = document.getElementById('playlist-layout');
    const searchInput = document.getElementById('search-input');
    const songListEl = document.getElementById('song-list');
    const currentTitle = document.getElementById('current-title');
    const currentArtist = document.getElementById('current-artist');
    const currentCover = document.getElementById('current-cover');
    const playerCard = document.getElementById('player-card');
    const progressFill = document.getElementById('progress-fill');
    const progressContainer = document.getElementById('progress-container');
    const timeCurrent = document.getElementById('time-current');
    const timeTotal = document.getElementById('time-total');

    const defaultCover = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='%231c141c'/%3E%3Ctext x='50' y='50' font-family='Arial' font-size='14' fill='%237a6d68' text-anchor='middle'%3ENo Cover%3C/text%3E%3C/svg%3E";

    function getDominantColor(imgSrc) {
        return new Promise((resolve) => {
            if (!imgSrc || imgSrc.startsWith('data:image/svg')) return resolve("#b23a3a");
            const img = new Image();
            img.crossOrigin = "Anonymous";
            img.src = imgSrc;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = 1; canvas.height = 1;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                ctx.drawImage(img, 0, 0, 1, 1);
                let [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
                const brightness = (r * 299 + g * 587 + b * 114) / 1000;
                if (brightness < 80) {
                    r = Math.min(255, Math.floor(r * 1.8));
                    g = Math.min(255, Math.floor(g * 1.8));
                    b = Math.min(255, Math.floor(b * 1.8));
                }
                resolve("#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1));
            };
            img.onerror = () => resolve("#b23a3a");
        });
    }

    // ── FIX: Fetch songs.json instead of directory listing ──
    async function loadAutomaticSongs() {
        try {
            const response = await fetch('songs.json');
            if (!response.ok) throw new Error('songs.json not found');

            const audioFiles = await response.json();

            songListEl.innerHTML = '<li style="padding:20px;color:var(--text-muted);text-align:center;">Loading songs...</li>';

            const songPromises = audioFiles.map(async (fileName) => {
                const filePath = `songs/${encodeURIComponent(fileName)}`;
                const ext = fileName.split('.').pop().toLowerCase();

                const fallbackData = {
                    title: fileName.replace(/\.[^/.]+$/, ""),
                    artist: "Unknown Artist",
                    album: "Local File",
                    cover: defaultCover,
                    file: filePath
                };

                if (ext === 'wav') return fallbackData;

                try {
                    const fileResponse = await fetch(filePath);
                    const blob = await fileResponse.blob();

                    return new Promise((resolve) => {
                        jsmediatags.read(blob, {
                            onSuccess: (tag) => {
                                const tags = tag.tags;
                                let coverUrl = defaultCover;

                                if (tags.picture) {
                                    const { data, format } = tags.picture;
                                    let base64String = "";
                                    for (let i = 0; i < data.length; i++) base64String += String.fromCharCode(data[i]);
                                    coverUrl = `data:${format};base64,${window.btoa(base64String)}`;
                                }

                                resolve({
                                    title: tags.title || fallbackData.title,
                                    artist: tags.artist || fallbackData.artist,
                                    album: tags.album || fallbackData.album,
                                    cover: coverUrl,
                                    file: filePath
                                });
                            },
                            onError: () => resolve(fallbackData)
                        });
                    });
                } catch (e) {
                    return fallbackData;
                }
            });

            globalSongs = await Promise.all(songPromises);
            globalSongs.sort((a, b) => a.file.localeCompare(b.file));
            filteredSongs = [...globalSongs];
            renderPlaylist();

            if (globalAudio.src) {
                const currentFile = globalAudio.src.split('/').pop();
                const idx = globalSongs.findIndex(s => s.file.includes(currentFile));
                if (idx !== -1) {
                    currentSongIndex = idx;
                    loadSongUI(currentSongIndex);
                    if (!globalAudio.paused) {
                        iconPlay.style.display = 'none';
                        iconPause.style.display = 'block';
                    }
                }
            } else if (globalSongs.length > 0) {
                loadSong(0);
            }
        } catch (err) {
            console.error(err);
            songListEl.innerHTML = '<li style="padding:20px;color:var(--red-glow);text-align:center;">Failed to load songs.json. Run generate-songs.js and push it.</li>';
        }
    }

    async function loadSongUI(index) {
        if (globalSongs.length === 0) return;
        const song = globalSongs[index];
        currentTitle.textContent = song.title;
        currentArtist.textContent = song.artist;
        currentCover.src = song.cover;
        const color = await getDominantColor(song.cover);
        playerCard.style.setProperty('--grid-c1', color);
        document.querySelectorAll('.song-item').forEach((el) => {
            el.classList.remove('active', 'playing');
            if (el.getAttribute('data-file') === song.file) {
                el.classList.add('active');
                if (!globalAudio.paused) el.classList.add('playing');
            }
        });
    }

    function loadSong(index) {
        currentSongIndex = index;
        const song = globalSongs[index];
        globalAudio.src = song.file;
        localStorage.setItem('savedSong', JSON.stringify(song));
        localStorage.setItem('currentTime', 0);
        if (window.updateMiniPlayer) window.updateMiniPlayer(song);
        loadSongUI(index);
    }

    function playSong() {
        globalAudio.play().catch(e => console.log("Audio play failed:", e));
        iconPlay.style.display = 'none';
        iconPause.style.display = 'block';
        const activeItem = document.querySelector('.song-item.active');
        if (activeItem) activeItem.classList.add('playing');
    }

    function pauseSong() {
        globalAudio.pause();
        iconPlay.style.display = 'block';
        iconPause.style.display = 'none';
        const activeItem = document.querySelector('.song-item.active');
        if (activeItem) activeItem.classList.remove('playing');
    }

    window.nextSong = (isAutomatic = false) => {
        if (globalSongs.length === 0) return;
        if (repeatMode === 2 && isAutomatic) {
            globalAudio.currentTime = 0;
            playSong();
            return;
        }
        let nextIndex = currentSongIndex;
        if (shuffleMode === 1) {
            do { nextIndex = Math.floor(Math.random() * globalSongs.length); } while (globalSongs.length > 1 && nextIndex === currentSongIndex);
        } else if (shuffleMode === 2) {
            const current = globalSongs[currentSongIndex];
            const sameArtist = globalSongs.filter((s, i) => s.artist === current.artist && i !== currentSongIndex);
            if (sameArtist.length > 0 && Math.random() > 0.3) {
                nextIndex = globalSongs.findIndex(s => s.file === sameArtist[Math.floor(Math.random() * sameArtist.length)].file);
            } else {
                do { nextIndex = Math.floor(Math.random() * globalSongs.length); } while (globalSongs.length > 1 && nextIndex === currentSongIndex);
            }
        } else {
            nextIndex++;
            if (nextIndex >= globalSongs.length) {
                if (repeatMode === 1 || !isAutomatic) nextIndex = 0;
                else { pauseSong(); return; }
            }
        }
        loadSong(nextIndex);
        if (isPlaying || !isAutomatic) playSong();
    };

    window.prevSong = () => {
        currentSongIndex = currentSongIndex - 1 < 0 ? globalSongs.length - 1 : currentSongIndex - 1;
        loadSong(currentSongIndex);
        playSong();
    };

    btnPlay.addEventListener('click', () => { if (globalAudio.paused) playSong(); else pauseSong(); });
    btnNext.addEventListener('click', () => window.nextSong(false));
    btnPrev.addEventListener('click', () => window.prevSong());

    btnRepeat.addEventListener('click', () => {
        repeatMode = (repeatMode + 1) % 3;
        btnRepeat.classList.toggle('active', repeatMode > 0);
        iconRepeat.style.display = repeatMode === 2 ? 'none' : 'block';
        iconRepeat1.style.display = repeatMode === 2 ? 'block' : 'none';
    });

    btnShuffle.addEventListener('click', () => {
        shuffleMode = (shuffleMode === 1) ? 0 : 1;
        btnSmartShuffle.classList.remove('active');
        btnShuffle.classList.toggle('active', shuffleMode === 1);
    });

    btnSmartShuffle.addEventListener('click', () => {
        shuffleMode = (shuffleMode === 2) ? 0 : 2;
        btnShuffle.classList.remove('active');
        btnSmartShuffle.classList.toggle('active', shuffleMode === 2);
    });

    btnVolume.addEventListener('click', () => {
        if (isMuted) {
            globalAudio.volume = previousVolume;
            volumeSlider.value = previousVolume;
            iconVolume.style.display = 'block';
            iconMute.style.display = 'none';
        } else {
            previousVolume = globalAudio.volume;
            globalAudio.volume = 0;
            volumeSlider.value = 0;
            iconVolume.style.display = 'none';
            iconMute.style.display = 'block';
        }
        isMuted = !isMuted;
    });

    volumeSlider.addEventListener('input', (e) => {
        globalAudio.volume = parseFloat(e.target.value);
        isMuted = globalAudio.volume === 0;
        iconVolume.style.display = isMuted ? 'none' : 'block';
        iconMute.style.display = isMuted ? 'block' : 'none';
    });

    btnCompact.addEventListener('click', () => {
        playlistLayout.classList.toggle('compact');
        btnCompact.classList.toggle('active');
    });

    searchInput.addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase();
        filteredSongs = globalSongs.filter(s => s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q));
        renderPlaylist();
    });

    globalAudio.addEventListener('timeupdate', () => {
        if (!progressFill) return;
        progressFill.style.width = `${(globalAudio.currentTime / globalAudio.duration) * 100}%`;
        timeCurrent.textContent = formatTime(globalAudio.currentTime);
    });

    globalAudio.addEventListener('loadedmetadata', () => {
        if (timeTotal) timeTotal.textContent = formatTime(globalAudio.duration);
    });

    globalAudio.addEventListener('ended', () => window.nextSong(true));

    progressContainer.addEventListener('click', (e) => {
        const rect = progressContainer.getBoundingClientRect();
        globalAudio.currentTime = ((e.clientX - rect.left) / rect.width) * globalAudio.duration;
    });

    function formatTime(s) {
        if (isNaN(s)) return "0:00";
        return `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, '0')}`;
    }

    function renderPlaylist() {
        songListEl.innerHTML = '';
        filteredSongs.forEach((song) => {
            const masterIndex = globalSongs.findIndex(s => s.file === song.file);
            const li = document.createElement('li');
            li.className = `song-item ${masterIndex === currentSongIndex ? 'active' : ''} ${!globalAudio.paused && masterIndex === currentSongIndex ? 'playing' : ''}`;
            li.setAttribute('data-file', song.file);
            li.innerHTML = `
                <img class="song-cover" src="${song.cover}" alt="cover">
                <div class="song-details">
                    <div class="song-name">${song.title}</div>
                    <div class="song-artist">${song.artist}${song.album ? ' • ' + song.album : ''}</div>
                </div>
                <div class="song-eq"><div class="eq-bar"></div><div class="eq-bar"></div><div class="eq-bar"></div></div>
            `;
            li.addEventListener('click', () => { loadSong(masterIndex); playSong(); });
            songListEl.appendChild(li);
        });
    }

    loadAutomaticSongs();
}

window.initPlaylist = initPlaylist;

if (window.location.pathname.includes('playlist.html') || document.getElementById('playlist-layout')) {
    initPlaylist();
}