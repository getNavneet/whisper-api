// server.js
require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const OpenAI = require('openai');
const fs = require('fs');
const path = require('path');
const cors=require('cors')
const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Initialize OpenAI
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});
app.use(cors({}))

io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    let audioStream;
    let streamId;

    socket.on('start-stream', () => {
        streamId = `audio_${socket.id}_${Date.now()}.webm`;
        const filePath = path.join(__dirname, streamId);
        audioStream = fs.createWriteStream(filePath);
        console.log(`[${socket.id}] Starting stream, saving to ${streamId}`);
    });

    socket.on('audio-chunk', (chunk) => {
        if (audioStream) {
            audioStream.write(chunk);
        }
    });

    socket.on('end-stream', async () => {

        if (!audioStream) {
             socket.emit('transcription-error', 'Audio stream was not started.');
             return;
        }

        console.log(`[${socket.id}] Ending stream for ${streamId}`);
        audioStream.end(async () => {
            const filePath = path.join(__dirname, streamId);
            console.log(`[${socket.id}] Audio file saved: ${filePath}`);

            try {
                console.log(`[${socket.id}] Transcribing...`);
                socket.emit('transcription-status', 'Transcribing audio...');

                const transcription = await openai.audio.transcriptions.create({
                    file: fs.createReadStream(filePath),
                    model: 'whisper-1',
                });

                console.log(`[${socket.id}] Transcription successful:`, transcription.text);
                socket.emit('transcription', transcription.text);

            } catch (error) {
                console.error('Error during transcription:', error);
                socket.emit('transcription-error', 'Failed to transcribe audio.');
            } finally {
                // Clean up the saved audio file
                fs.unlink(filePath, (err) => {
                    if (err) console.error(`Failed to delete audio file: ${filePath}`, err);
                    else console.log(`[${socket.id}] Cleaned up file: ${filePath}`);
                });
                audioStream = null;
                streamId = null;
            }
        });
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
        if (audioStream) {
            audioStream.end();
            audioStream = null;
            console.log(`[${socket.id}] Stream closed due to disconnect.`);
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server is listening on port ${PORT}`);
});