const fs = require('fs');
const path = require('path');

const songsDir = path.join(__dirname, 'songs');
const outputFile = path.join(__dirname, 'songs.json');
const validExtensions = ['.mp3', '.wav', '.m4a', '.ogg'];

console.log('Scanning songs directory...');

fs.readdir(songsDir, (err, files) => {
    if (err) {
        console.error('❌ Error reading songs directory:', err.message);
        console.log('Make sure you have a folder named "songs" in the same directory as this script.');
        process.exit(1);
    }

    const audioFiles = files.filter(file => {
        const ext = path.extname(file).toLowerCase();
        return validExtensions.includes(ext);
    });

    if (audioFiles.length === 0) {
        console.log('⚠️ No audio files found in the "songs" folder.');
        return;
    }

    fs.writeFileSync(outputFile, JSON.stringify(audioFiles, null, 2));
    console.log(`✅ Successfully generated ${outputFile} with ${audioFiles.length} songs.`);
    console.log('You can now commit songs.json to your repository and disable Directory Listing on your server!');
});