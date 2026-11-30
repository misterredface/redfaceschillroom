const globalAudio = new Audio();
let globalSongs = [];
let currentSongIndex = 0;
let isPlaying = false;
let fadeInterval = null;

const miniPlayer = document.getElementById('mini-player');
const miniCover = document.getElementById('mini-cover');
const miniTitle = document.getElementById('mini-title');
const miniArtist = document.getElementById('mini-artist');
const miniPlay = document.getElementById('mini-play');
const miniIconPlay = document.getElementById('mini-icon-play');
const miniIconPause = document.getElementById('mini-icon-pause');
const miniOpen = document.getElementById('mini-open');
const miniClose = document.getElementById('mini-close');
const miniPrev = document.getElementById('mini-prev');
const miniNext = document.getElementById('mini-next');
const miniVolume = document.getElementById('mini-volume');
const miniVolumeIcon = document.getElementById('mini-volume-icon');
const miniVolumeMute = document.getElementById('mini-volume-mute');

document.addEventListener('DOMContentLoaded', () => {
    const themeToggle = document.getElementById('theme-toggle');
    const root = document.documentElement;
    if (!themeToggle) return;

    const savedTheme = localStorage.getItem('theme');
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

    if (savedTheme === 'light' || (!savedTheme && !systemPrefersDark)) {
        root.setAttribute('data-theme', 'light');
    } else {
        root.setAttribute('data-theme', 'dark');
    }

    themeToggle.addEventListener('click', () => {
        const currentTheme = root.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        root.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
    });
});

function showMiniPlayer() {
    if (miniPlayer) miniPlayer.classList.add('active');
}
function hideMiniPlayer() {
    if (miniPlayer) miniPlayer.classList.remove('active');
}
function updateMiniPlayer(song) {
    if (!song) return;
    miniCover.src = song.cover;
    miniTitle.textContent = song.title;
    miniArtist.textContent = song.artist;
}
function setMiniPlayState(playing) {
    if (playing) {
        miniIconPlay.style.display = 'none';
        miniIconPause.style.display = 'block';
    } else {
        miniIconPlay.style.display = 'block';
        miniIconPause.style.display = 'none';
    }
}

function fadeInAudio(duration = 400) {
    if (fadeInterval) clearInterval(fadeInterval);
    globalAudio.volume = 0;
    const steps = 20;
    const stepTime = duration / steps;
    let step = 0;
    fadeInterval = setInterval(() => {
        step++;
        globalAudio.volume = step / steps;
        if (step >= steps) {
            clearInterval(fadeInterval);
            fadeInterval = null;
            const volSlider = document.getElementById('volume-slider');
            if (volSlider) volSlider.value = 1;
        }
    }, stepTime);
}
function fadeOutAudio(duration = 400, callback) {
    if (fadeInterval) clearInterval(fadeInterval);
    const startVol = globalAudio.volume;
    const steps = 20;
    const stepTime = duration / steps;
    let step = 0;
    fadeInterval = setInterval(() => {
        step++;
        globalAudio.volume = startVol * (1 - step / steps);
        if (step >= steps) {
            clearInterval(fadeInterval);
            fadeInterval = null;
            globalAudio.pause();
            globalAudio.volume = startVol;
            if (callback) callback();
        }
    }, stepTime);
}

if (miniPlay) {
    miniPlay.addEventListener('click', () => {
        if (globalAudio.paused) {
            globalAudio.play().then(() => {
                if (globalAudio.volume === 0) fadeInAudio();
            }).catch(e => console.log("Audio play failed:", e));
        } else {
            fadeOutAudio(300);
        }
    });
}

if (miniOpen) {
    miniOpen.addEventListener('click', (e) => {
        e.preventDefault();
        const playlistLink = document.querySelector('a.nav-item[href="playlist.html"]');
        if (playlistLink) {
            playlistLink.click();
        } else {
            window.location.href = 'playlist.html';
        }
    });
}

if (miniClose) {
    miniClose.addEventListener('click', () => {
        fadeOutAudio(300, () => {
            hideMiniPlayer();
        });
        const iconPlay = document.getElementById('icon-play');
        const iconPause = document.getElementById('icon-pause');
        if (iconPlay && iconPause) {
            iconPlay.style.display = 'block';
            iconPause.style.display = 'none';
        }
        const activeItem = document.querySelector('.song-item.active');
        if (activeItem) activeItem.classList.remove('playing');
    });
}

if (miniPrev) {
    miniPrev.addEventListener('click', () => {
        if (window.prevSong) window.prevSong();
    });
}
if (miniNext) {
    miniNext.addEventListener('click', () => {
        if (window.nextSong) window.nextSong();
    });
}

let miniIsMuted = false;
let miniPreviousVolume = 1;
if (miniVolume) {
    miniVolume.addEventListener('click', () => {
        if (miniIsMuted) {
            globalAudio.volume = miniPreviousVolume || 1;
            miniVolumeIcon.style.display = 'block';
            miniVolumeMute.style.display = 'none';
        } else {
            miniPreviousVolume = globalAudio.volume;
            globalAudio.volume = 0;
            miniVolumeIcon.style.display = 'none';
            miniVolumeMute.style.display = 'block';
        }
        miniIsMuted = !miniIsMuted;
    });
}

globalAudio.addEventListener('play', () => {
    isPlaying = true;
    setMiniPlayState(true);
    localStorage.setItem('isPlaying', 'true');
});
globalAudio.addEventListener('pause', () => {
    isPlaying = false;
    setMiniPlayState(false);
    localStorage.setItem('isPlaying', 'false');
});
globalAudio.addEventListener('timeupdate', () => {
    localStorage.setItem('currentTime', globalAudio.currentTime);
});

document.addEventListener('DOMContentLoaded', () => {
    const savedSong = localStorage.getItem('savedSong');
    const savedTime = parseFloat(localStorage.getItem('currentTime') || 0);
    if (savedSong) {
        const song = JSON.parse(savedSong);
        globalAudio.src = song.file;
        updateMiniPlayer(song);
        globalAudio.addEventListener('loadedmetadata', () => {
            globalAudio.currentTime = savedTime;
        }, { once: true });
        if (!window.location.pathname.includes('playlist.html')) {
            showMiniPlayer();
        }
    }
});

document.addEventListener('click', (e) => {
    const link = e.target.closest('a');
    if (link && link.hasAttribute('data-link')) {
        e.preventDefault();
        const url = link.href;

        fetch(url)
            .then(res => res.text())
            .then(html => {
                const parser = new DOMParser();
                const doc = parser.parseFromString(html, 'text/html');

                // 1. Load missing CSS files
                const newLinks = doc.querySelectorAll('link[rel="stylesheet"]');
                newLinks.forEach(oldLink => {
                    const href = oldLink.href;
                    const isLoaded = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some(l => l.href === href);
                    if (!isLoaded) {
                        const newLink = document.createElement('link');
                        newLink.rel = 'stylesheet';
                        newLink.href = href;
                        document.head.appendChild(newLink);
                    }
                });

                // 2. Swap Main Content
                const newMain = doc.querySelector('main');
                if (newMain) document.querySelector('main').replaceWith(newMain);

                // 3. Update Active Nav Tab & Highlight
                document.querySelectorAll('.nav-item').forEach(item => {
                    item.classList.toggle('active', item.href === url);
                });
                if (window.moveHighlight) {
                    window.moveHighlight(document.querySelector('.nav-item.active'));
                }

                // 4. Update URL
                history.pushState({}, '', url);

                // 5. Reset init guards for SPA
                if (url.includes('playlist.html')) {
                    if (window.resetMainInit) window.resetMainInit();
                } else {
                    if (window.resetPlaylistInit) window.resetPlaylistInit();
                }

                // 6. Dynamically load page-specific scripts
                const newScripts = doc.querySelectorAll('script[src]');
                let scriptsToLoad = [];

                newScripts.forEach(oldScript => {
                    const src = oldScript.src;
                    const isLoaded = Array.from(document.querySelectorAll('script[src]')).some(s => s.src === src);
                    if (!isLoaded) {
                        scriptsToLoad.push(new Promise((resolve) => {
                            const newScript = document.createElement('script');
                            newScript.src = src;
                            newScript.onload = resolve;
                            newScript.onerror = resolve;
                            document.body.appendChild(newScript);
                        }));
                    }
                });

                // 7. Wait for scripts, then init UI
                Promise.all(scriptsToLoad).then(() => {
                    if (window.initGrid) window.initGrid();

                    if (url.includes('playlist.html')) {
                        hideMiniPlayer();
                        if (window.initPlaylist) window.initPlaylist();
                    } else {
                        if (globalAudio.src) showMiniPlayer();
                        if (window.initMain) window.initMain();
                    }
                });
            })
            // ── CRITICAL FIX: .catch() belongs here, at the end of the fetch chain ──
            .catch(err => {
                console.error('Router failed, falling back to normal navigation:', err);
                window.location.href = url;
            });



        // ── Navigation Highlight Logic (Moved from HTML to fix GitHub Pages SPA bug) ──
        function setupNavigation() {
            const navBar = document.querySelector('.nav-bar');
            const highlight = document.querySelector('.nav-highlight');
            const navItems = document.querySelectorAll('.nav-item');

            if (!navBar || !highlight) return;

            function moveHighlight(element) {
                if (!element) return;
                const navRect = navBar.getBoundingClientRect();
                const elRect = element.getBoundingClientRect();
                const scrollOffset = navBar.scrollLeft;
                highlight.style.width = `${elRect.width}px`;
                highlight.style.transform = `translateX(${elRect.left - navRect.left + scrollOffset}px)`;
            }

            // Expose to window for the router
            window.moveHighlight = moveHighlight;

            navItems.forEach(item => {
                item.addEventListener('pointerenter', () => moveHighlight(item));
                item.addEventListener('click', (e) => moveHighlight(item));
            });

            navBar.addEventListener('pointerleave', () => {
                const activeItem = document.querySelector('.nav-item.active');
                moveHighlight(activeItem);
            });

            let scrollTimeout;
            navBar.addEventListener('scroll', () => {
                highlight.style.transition = 'none';
                const currentItem = document.querySelector('.nav-item:hover') || document.querySelector('.nav-item.active');
                if (currentItem) moveHighlight(currentItem);
                clearTimeout(scrollTimeout);
                scrollTimeout = setTimeout(() => {
                    highlight.style.transition = 'transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1), width 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)';
                }, 100);
            });

            window.addEventListener('load', () => {
                moveHighlight(document.querySelector('.nav-item.active'));
            });
        }

        // Run navigation setup immediately
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', setupNavigation);
        } else {
            setupNavigation();
        }


        window.addEventListener('popstate', () => {
            window.location.reload();
        });

