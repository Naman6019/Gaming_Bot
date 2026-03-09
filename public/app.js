// State management
let currentGame = 'warframe';
let conversationId = `conv_${Date.now()}`;
let isLoading = false;

// DOM elements
const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const statusBar = document.getElementById('statusBar');
const gameButtons = document.querySelectorAll('.game-btn');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    loadConversationHistory();
});

// Event listeners
function setupEventListeners() {
    chatForm.addEventListener('submit', handleSubmit);

    gameButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            gameButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentGame = btn.dataset.game;
            conversationId = `conv_${Date.now()}`;
            addBotMessage(`Switched to ${btn.querySelector('.game-name').textContent}! How can I help you?`);
        });
    });

    messageInput.addEventListener('input', () => {
        messageInput.style.height = 'auto';
        messageInput.style.height = messageInput.scrollHeight + 'px';
    });
}

// ─── Main submit handler (SSE streaming) ────────────────────────────────────

async function handleSubmit(e) {
    e.preventDefault();
    const message = messageInput.value.trim();
    if (!message || isLoading) return;

    addUserMessage(message);
    messageInput.value = '';
    messageInput.style.height = 'auto';

    isLoading = true;
    updateStatus('loading', 'Thinking…');
    sendBtn.disabled = true;

    // Create bot message bubble with thinking panel
    const { messageDiv, thinkingList, thinkingSection, responseText, sourcesDiv } = createBotMessageShell();
    chatMessages.appendChild(messageDiv);
    scrollToBottom();

    try {
        const response = await fetch('/api/chat/stream', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ game: currentGame, message, conversationId })
        });

        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to connect to streaming endpoint');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let sseBuf = '';
        let rawText = ''; // Accumulate raw markdown for history

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            sseBuf += decoder.decode(value, { stream: true });
            const lines = sseBuf.split('\n');
            sseBuf = lines.pop(); // Keep partial last line

            for (const line of lines) {
                if (!line.startsWith('data:')) continue;
                let evt;
                try { evt = JSON.parse(line.slice(5).trim()); } catch { continue; }

                switch (evt.type) {
                    case 'thinking':
                        appendThinkingStep(thinkingList, evt.stepType, evt.text);
                        scrollToBottom();
                        break;

                    case 'token':
                        rawText += evt.token;
                        // Render accumulated markdown on every token
                        responseText.innerHTML = formatMessage(rawText);
                        // Show streaming cursor
                        if (!responseText.querySelector('.stream-cursor')) {
                            const cursor = document.createElement('span');
                            cursor.className = 'stream-cursor';
                            responseText.appendChild(cursor);
                        }
                        scrollToBottom();
                        break;

                    case 'done':
                        // Remove cursor, render final formatted text
                        responseText.innerHTML = formatMessage(rawText);

                        // Render sources
                        if (evt.sources && evt.sources.length > 0) {
                            sourcesDiv.innerHTML = evt.sources.map(s =>
                                `<a href="${s.url}" target="_blank" rel="noopener noreferrer" class="source-link">📖 ${escapeHtml(s.title)}</a>`
                            ).join('');
                            sourcesDiv.style.display = 'flex';
                        }

                        // Collapse thinking panel
                        collapseThinkingSection(thinkingSection, thinkingList);

                        conversationId = evt.conversationId || conversationId;
                        saveConversationHistory();
                        updateStatus('ready', 'Ready');
                        break;

                    case 'error':
                        responseText.innerHTML = `<p class="error-text">⚠️ ${escapeHtml(evt.message)}</p>`;
                        collapseThinkingSection(thinkingSection, thinkingList);
                        updateStatus('error', 'Error occurred');
                        break;
                }
            }
        }
    } catch (error) {
        console.error('Stream error:', error);
        const responseText2 = messageDiv.querySelector('.response-text');
        if (responseText2) {
            responseText2.innerHTML = `<p class="error-text">⚠️ ${escapeHtml(error.message)}. Make sure Ollama is running.</p>`;
        }
        collapseThinkingSection(thinkingSection, thinkingList);
        updateStatus('error', 'Error occurred');
    } finally {
        isLoading = false;
        sendBtn.disabled = false;
        messageInput.focus();
    }
}

// ─── Message bubble builders ─────────────────────────────────────────────────

function addUserMessage(text) {
    const div = document.createElement('div');
    div.className = 'message user-message';
    div.innerHTML = `
      <div class="message-avatar">👤</div>
      <div class="message-content">
        <div class="message-text"><p>${escapeHtml(text)}</p></div>
      </div>`;
    chatMessages.appendChild(div);
    scrollToBottom();
}

/**
 * Creates an empty bot message shell with:
 *  - thinking section (expanded, live)
 *  - response text area (fills as tokens arrive)
 *  - sources div (shown on done)
 */
function createBotMessageShell() {
    const messageDiv = document.createElement('div');
    messageDiv.className = 'message bot-message';

    const thinkingSection = document.createElement('div');
    thinkingSection.className = 'thinking-section thinking-open';

    const thinkingHeader = document.createElement('div');
    thinkingHeader.className = 'thinking-header';
    thinkingHeader.innerHTML = `<span class="thinking-icon">🧠</span><span class="thinking-label">Thinking…</span><span class="thinking-chevron">▾</span>`;
    // Toggle on click (will be collapsed automatically when done)
    thinkingHeader.addEventListener('click', () => {
        thinkingSection.classList.toggle('thinking-open');
    });

    const thinkingList = document.createElement('ul');
    thinkingList.className = 'thinking-steps';

    thinkingSection.appendChild(thinkingHeader);
    thinkingSection.appendChild(thinkingList);

    const responseText = document.createElement('div');
    responseText.className = 'response-text';

    const sourcesDiv = document.createElement('div');
    sourcesDiv.className = 'message-sources';
    sourcesDiv.style.display = 'none';

    messageDiv.innerHTML = `<div class="message-avatar">🤖</div>`;
    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';
    const textDiv = document.createElement('div');
    textDiv.className = 'message-text';
    textDiv.appendChild(thinkingSection);
    textDiv.appendChild(responseText);
    textDiv.appendChild(sourcesDiv);
    contentDiv.appendChild(textDiv);
    messageDiv.appendChild(contentDiv);

    return { messageDiv, thinkingList, thinkingSection, responseText, sourcesDiv };
}

function appendThinkingStep(thinkingList, stepType, text) {
    const icons = {
        search: '🔍', wiki: '📄', method: '⚙️',
        builds: '🔨', prompt: '📝', generate: '⚡'
    };
    const li = document.createElement('li');
    li.className = 'thinking-step';
    li.innerHTML = `<span class="step-icon">${icons[stepType] || '•'}</span> ${escapeHtml(text)}`;
    thinkingList.appendChild(li);
}

function collapseThinkingSection(thinkingSection, thinkingList) {
    const label = thinkingSection.querySelector('.thinking-label');
    if (label) label.textContent = 'See thinking process';
    thinkingSection.classList.remove('thinking-open');
}

/** Plain addBotMessage for non-streaming messages (welcome, switch game) */
function addBotMessage(text, sources = []) {
    const div = document.createElement('div');
    div.className = 'message bot-message';
    let sourcesHtml = '';
    if (sources && sources.length > 0) {
        sourcesHtml = '<div class="message-sources">' +
            sources.map(s => `<a href="${s.url}" target="_blank" rel="noopener noreferrer" class="source-link">📖 ${escapeHtml(s.title)}</a>`).join('') +
            '</div>';
    }
    div.innerHTML = `
      <div class="message-avatar">🤖</div>
      <div class="message-content">
        <div class="message-text">${formatMessage(text)}${sourcesHtml}</div>
      </div>`;
    chatMessages.appendChild(div);
    scrollToBottom();
}

// ─── Formatting ──────────────────────────────────────────────────────────────

function formatMessage(text) {
    let formatted = escapeHtml(text);
    formatted = formatted.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    formatted = formatted.replace(/__(.+?)__/g, '<strong>$1</strong>');
    formatted = formatted.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>');
    formatted = formatted.replace(/(?<!_)_(?!_)(.+?)(?<!_)_(?!_)/g, '<em>$1</em>');
    formatted = formatted.replace(/`(.+?)`/g, '<code>$1</code>');
    formatted = formatted.replace(/^[\-\*]\s+(.+)$/gm, '<li>$1</li>');
    formatted = formatted.replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>');
    const paragraphs = formatted.split('\n\n').filter(p => p.trim());
    return paragraphs.map(p => {
        if (p.includes('<ul>') || p.includes('<p>')) return p;
        return `<p>${p.replace(/\n/g, '<br>')}</p>`;
    }).join('');
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function updateStatus(type, text) {
    statusBar.className = `status-bar ${type}`;
    statusBar.querySelector('.status-text').textContent = text;
}

// ─── Conversation persistence ─────────────────────────────────────────────────

function saveConversationHistory() {
    try {
        const messages = Array.from(chatMessages.children).map(msg => ({
            html: msg.outerHTML,
            timestamp: Date.now()
        }));
        localStorage.setItem(`chat_${currentGame}`, JSON.stringify(messages.slice(-20)));
    } catch (e) {
        console.error('Failed to save conversation:', e);
    }
}

function loadConversationHistory() {
    try {
        const saved = localStorage.getItem(`chat_${currentGame}`);
        if (saved) {
            const messages = JSON.parse(saved);
            const oneHourAgo = Date.now() - 3600000;
            const recent = messages.filter(m => m.timestamp > oneHourAgo);
            if (recent.length > 0) {
                chatMessages.innerHTML = '';
                recent.forEach(m => chatMessages.insertAdjacentHTML('beforeend', m.html));
                scrollToBottom();
            }
        }
    } catch (e) {
        console.error('Failed to load conversation:', e);
    }
}

function clearConversation() {
    chatMessages.innerHTML = '';
    addBotMessage('Conversation cleared. How can I help you?');
    localStorage.removeItem(`chat_${currentGame}`);
    conversationId = `conv_${Date.now()}`;
}
