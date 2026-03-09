const express = require('express');
const cors = require('cors');
const path = require('path');
const config = require('./config/default');

const chatRoutes = require('./routes/chat');
const gamesRoutes = require('./routes/games');
const versionTracker = require('./services/gameVersionTracker');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Routes
app.use('/api/chat', chatRoutes);
app.use('/api/games', gamesRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        service: config.ai.service,
        timestamp: new Date().toISOString()
    });
});

// Serve index.html for root path
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Error:', err);
    res.status(err.status || 500).json({
        error: err.message || 'Internal server error',
        ...(config.server.env === 'development' && { stack: err.stack })
    });
});

// Start server
const PORT = config.server.port;
app.listen(PORT, () => {
    console.log(`🚀 Gaming Wiki Bot server running on http://localhost:${PORT}`);
    console.log(`📊 AI Service: ${config.ai.service}`);
    if (config.ai.service === 'ollama') {
        console.log(`🤖 Ollama URL: ${config.ai.ollama.url}`);
        console.log(`🧠 Model: ${config.ai.ollama.model}`);
    }
    console.log(`🎮 Supported games: Warframe, Clair Obscur: Expedition 33`);

    // Start game version monitoring
    versionTracker.startMonitoring().catch(err => {
        console.error('⚠️  Failed to start version monitoring:', err.message);
    });
});
