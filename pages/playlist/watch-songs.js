const fs = require('fs');
const path = require('path');

const songsDir = path.join(__dirname, 'songs');
const outputFile = path.join(__dirname, 'songs.json');
const validExtensions = ['.mp3', '.wav', '.m4a', '.ogg'];

if (!fs.existsSync(songsDir)) {
    fs.mkdirSync(songsDir);
    console.log('📁 Created missing "songs" folder.');
}

function updateSongsJson() {
    try {
        const files = fs.readdirSync(songsDir);
        const audioFiles = files.filter(file => {
            const ext = path.extname(file).toLowerCase();
            return validExtensions.includes(ext);
        });

        audioFiles.sort();

        fs.writeFileSync(outputFile, JSON.stringify(audioFiles, null, 2));
        console.log(`✅ [${new Date().toLocaleTimeString()}] Updated songs.json -> ${audioFiles.length} songs found.`);
    } catch (err) {
        console.error('❌ Error reading folder:', err.message);
    }
}

console.log('👀 Watching the "songs" folder for changes...');
console.log('💡 Just drag and drop new songs into the folder, and I will update the JSON automatically!');
console.log('🛑 Press Ctrl+C to stop watching.\n');
updateSongsJson();

let debounceTimer;
fs.watch(songsDir, (eventType, filename) => {
    if (filename) {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(updateSongsJson, 500);
    }
});
