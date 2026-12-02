// generate-songs.js
const fs = require('fs');
const path = require('path');
const mm = require('music-metadata');

const songsDir = path.join(__dirname, 'songs');
const coversDir = path.join(__dirname, 'covers');
const outputFile = path.join(__dirname, 'songs.json');
const validExt = ['.mp3', '.m4a', '.ogg', '.wav', '.flac'];

if (!fs.existsSync(coversDir)) fs.mkdirSync(coversDir);

async function generate() {
    const files = fs.readdirSync(songsDir).filter(f => validExt.includes(path.extname(f).toLowerCase()));
    const songs = [];

    for (const file of files) {
        const entry = {
            file: `songs/${encodeURIComponent(file)}`,
            title: path.parse(file).name,
            artist: 'Unknown Artist',
            album: '',
            cover: ''
        };

        try {
            const parsed = await mm.parseFile(path.join(songsDir, file));
            entry.title = parsed.common.title || entry.title;
            entry.artist = parsed.common.artist || entry.artist;
            entry.album = parsed.common.album || '';

            // Extract cover art to covers/ folder
            if (parsed.common.picture && parsed.common.picture.length > 0) {
                const pic = parsed.common.picture[0];
                const ext = pic.format.includes('png') ? 'png' : 'jpg';
                const coverName = path.parse(file).name + '.' + ext;
                fs.writeFileSync(path.join(coversDir, coverName), pic.data);
                entry.cover = `covers/${encodeURIComponent(coverName)}`;
            }
        } catch (e) {
            console.log(`⚠️ No tags in ${file}, using filename.`);
        }

        songs.push(entry);
        console.log(`🎵 ${entry.artist} - ${entry.title}`);
    }

    songs.sort((a, b) => a.title.localeCompare(b.title));
    fs.writeFileSync(outputFile, JSON.stringify(songs, null, 2));
    console.log(`\n✅ songs.json generated with ${songs.length} songs.`);
}

generate();
