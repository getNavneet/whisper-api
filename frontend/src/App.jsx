// client/src/App.jsx
import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import './App.css';

// The socket should be initialized within the component's lifecycle, not in the module scope.
// This ensures a new connection for each component instance and proper cleanup.

const App = () => {
    const [isRecording, setIsRecording] = useState(false);
    const [status, setStatus] = useState('Press "Start Recording" and begin speaking.');
    const [transcription, setTranscription] = useState('');

    // Use refs for stable references to the socket and media recorder across re-renders.
    const socketRef = useRef(null);
    const mediaRecorderRef = useRef(null);

    useEffect(() => {
        // Initialize the socket connection when the component mounts.
        // We explicitly point to the backend server's URL.
        // The { transports: ['websocket'] } option is recommended for reliability.
        socketRef.current = io('http://localhost:3000', { transports: ['websocket'] });

        // Listen for transcription results from the server
        socketRef.current.on('transcription', (text) => {
            setTranscription(text);
            setStatus('Press "Start Recording" to begin a new session.');
            // The button state is already handled by isRecording, no need to set it here.
        });

        // Listen for status updates from the server
        socketRef.current.on('transcription-status', (message) => {
            setStatus(message);
        });

        // Listen for errors from the server
        socketRef.current.on('transcription-error', (error) => {
            setStatus(`Error: ${error}`);
            setIsRecording(false); // Ensure recording state is reset on error
        });

        // Cleanup on component unmount: disconnect the socket
        return () => {
            if (socketRef.current) {
                socketRef.current.disconnect();
            }
        };
    }, []); // The empty dependency array ensures this effect runs only once on mount.

    const handleToggleRecording = async () => {
        if (isRecording) {
            // --- STOP RECORDING ---
            if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
                mediaRecorderRef.current.stop(); // This will trigger the 'onstop' event handler
            }
            setIsRecording(false);
            setStatus('Recording stopped. Sending to server...');
        } else {
            // --- START RECORDING ---
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                mediaRecorderRef.current = new MediaRecorder(stream, { mimeType: 'audio/webm' });

                // 1. Tell the server to start a new stream for this client
                socketRef.current.emit('start-stream');

                // 2. Set up the event handler for when audio data is available
                mediaRecorderRef.current.ondataavailable = (event) => {
                    if (event.data.size > 0 && socketRef.current) {
                        socketRef.current.emit('audio-chunk', event.data);
                    }
                };

                // 3. Set up the event handler for when the recording is stopped
                mediaRecorderRef.current.onstop = () => {
                    if (socketRef.current) {
                        socketRef.current.emit('end-stream');
                    }
                    // The status is already set when the button is clicked.
                    // We wait for the server to send back the transcription status.
                };

                mediaRecorderRef.current.start(1000); // Capture audio in 1-second chunks
                setIsRecording(true);
                setTranscription(''); // Clear any previous transcription
                setStatus('Recording... Speak now!');
            } catch (error) {
                console.error('Error accessing microphone:', error);
                setStatus('Error: Could not access microphone.');
            }
        }
    };

    return (
        <div className="container">
            <h1>Whisper Live Transcription 🎙️</h1>
            <div className="controls">
                <button onClick={handleToggleRecording} disabled={status.includes('Waiting') || status.includes('Sending')}>
                    {isRecording ? 'Stop Recording' : 'Start Recording'}
                </button>
            </div>
            <div id="status">{status}</div>
            <div id="transcription">
                <p>{transcription || "Transcription will appear here..."}</p>
            </div>
        </div>
    );
};

export default App;
