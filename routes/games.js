const express = require('express');
const router = express.Router();

const GAMES = [
    {
        id: 'warframe',
        name: 'Warframe',
        description: 'A free-to-play cooperative third-person shooter video game',
        wikiUrl: 'https://wiki.warframe.com'
    }
];

/**
 * GET /api/games
 * List all supported games
 */
router.get('/', (req, res) => {
    res.json({ games: GAMES });
});

/**
 * GET /api/games/:gameId/info
 * Get information about a specific game
 */
router.get('/:gameId/info', (req, res) => {
    const { gameId } = req.params;
    const game = GAMES.find(g => g.id === gameId.toLowerCase());

    if (!game) {
        return res.status(404).json({ error: 'Game not found' });
    }

    res.json(game);
});

module.exports = router;
