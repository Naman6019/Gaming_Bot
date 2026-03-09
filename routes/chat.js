const express = require('express');
const router = express.Router();
const aiService = require('../services/aiService');

/**
 * POST /api/chat
 * Main chatbot endpoint (non-streaming fallback)
 */
router.post('/', async (req, res, next) => {
    try {
        const { game, message, conversationId } = req.body;

        // Validation
        if (!game || !message) {
            return res.status(400).json({
                error: 'Missing required fields: game and message'
            });
        }

        if (!['warframe', 'clairobscur'].includes(game.toLowerCase())) {
            return res.status(400).json({
                error: 'Invalid game. Must be "warframe" or "clairobscur"'
            });
        }

        if (typeof message !== 'string' || message.trim().length === 0) {
            return res.status(400).json({
                error: 'Message must be a non-empty string'
            });
        }

        // Generate response
        const result = await aiService.chat(
            game.toLowerCase(),
            message.trim(),
            conversationId || `conv_${Date.now()}`
        );

        res.json(result);
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/chat/stream
 * Streaming SSE endpoint — emits thinking steps + tokens in real time
 */
router.post('/stream', async (req, res) => {
    const { game, message, conversationId } = req.body;

    // Validation
    if (!game || !message || typeof message !== 'string' || message.trim().length === 0) {
        return res.status(400).json({ error: 'Missing or invalid fields: game and message required' });
    }

    if (!['warframe', 'clairobscur'].includes(game.toLowerCase())) {
        return res.status(400).json({ error: 'Invalid game. Must be "warframe" or "clairobscur"' });
    }

    // Set SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx buffering if present
    res.flushHeaders();

    const sendEvent = (type, data) => {
        res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
    };

    try {
        await aiService.chatStream(
            game.toLowerCase(),
            message.trim(),
            conversationId || `conv_${Date.now()}`,
            {
                onThinking: (step) => sendEvent('thinking', { text: step.text, stepType: step.type }),
                onToken: (token) => sendEvent('token', { token }),
                onDone: (sources, cId) => {
                    sendEvent('done', { sources, conversationId: cId });
                    res.end();
                },
                onError: (err) => {
                    sendEvent('error', { message: err.message || 'Unknown error' });
                    res.end();
                }
            }
        );
    } catch (err) {
        sendEvent('error', { message: err.message || 'Unknown error' });
        res.end();
    }
});

/**
 * DELETE /api/chat/:conversationId
 * Clear conversation history
 */
router.delete('/:conversationId', (req, res, next) => {
    try {
        const { conversationId } = req.params;
        aiService.clearConversation(conversationId);
        res.json({ message: 'Conversation cleared', conversationId });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
