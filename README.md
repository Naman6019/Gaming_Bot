# 🎮 Gaming Wiki AI Assistant

An AI-powered chatbot that provides easy access to game information and tutorials for **Warframe** and **Clair Obscur: Expedition 33** by leveraging existing game wikis.

## ✨ Features

- 🤖 **AI-Powered Responses** - Uses Ollama (local LLM) for natural language understanding
- 📚 **Wiki Integration** - Fetches real-time data from Warframe wiki (MediaWiki API) and Clair Obscur wiki
- 💬 **Conversational Interface** - Natural chat experience with conversation context
- 🎨 **Modern UI** - Glassmorphism design with smooth animations
- 🔄 **Game Switching** - Easily switch between Warframe and Clair Obscur
- 💾 **Conversation History** - Saves recent conversations locally
- ⚡ **Fast Responses** - Intelligent caching reduces API calls

## 🚀 Getting Started

### Prerequisites

1. **Node.js** (v16 or higher)
2. **Ollama** - Download from [ollama.ai](https://ollama.ai)

### Installation

1. **Clone or navigate to the project directory:**
   ```bash
   cd "C:\Users\naman\Desktop\Gaming Bot"
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Install and setup Ollama:**
   ```bash
   # Download Ollama from https://ollama.ai
   
   # Pull the recommended model
   ollama pull llama3.2
   
   # Verify Ollama is running
   ollama list
   ```

4. **Configure environment variables:**
   - Copy `.env.example` to `.env` (already done)
   - Adjust settings if needed (default values work out of the box)

### Running the Application

1. **Make sure Ollama is running:**
   ```bash
   # Ollama should start automatically, or run:
   ollama serve
   ```

2. **Start the server:**
   ```bash
   npm start
   ```

3. **Open your browser:**
   ```
   http://localhost:3000
   ```

## 🎯 Usage

1. **Select a game** - Click on Warframe or Clair Obscur button
2. **Ask questions** - Type your question in the chat input
3. **Get answers** - The AI will fetch wiki data and provide helpful responses

### Example Questions

**Warframe:**
- "What is Excalibur?"
- "How do I get Rhino warframe?"
- "Best weapons for beginners"
- "Explain the modding system"

**Clair Obscur:**
- "Tell me about the combat system"
- "Who are the main characters?"
- "How does the Gommage work?"
- "Character build guide"

## 🏗️ Architecture

```
Gaming Bot/
├── config/
│   └── default.js          # Configuration settings
├── services/
│   ├── aiService.js        # Ollama integration & prompt engineering
│   ├── warframeWiki.js     # Warframe wiki API client
│   ├── clairObscurWiki.js  # Clair Obscur wiki scraper
│   └── cacheManager.js     # Caching layer
├── routes/
│   ├── chat.js             # Chat API endpoints
│   └── games.js            # Games info endpoints
├── public/
│   ├── index.html          # Frontend HTML
│   ├── styles.css          # Premium CSS design
│   └── app.js              # Frontend JavaScript
├── server.js               # Express server
├── package.json            # Dependencies
└── .env                    # Environment variables
```

## 🔧 Configuration

Edit `.env` to customize:

```env
# AI Service (ollama or gemini)
AI_SERVICE=ollama
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2

# Server
PORT=3000

# Cache (in seconds)
CACHE_TTL=3600
```

## 🔄 Migrating to Google Gemini

To switch from Ollama to Google Gemini:

1. Get a Gemini API key from [Google AI Studio](https://makersuite.google.com/app/apikey)
2. Update `.env`:
   ```env
   AI_SERVICE=gemini
   GEMINI_API_KEY=your_api_key_here
   ```
3. Install Gemini SDK:
   ```bash
   npm install @google/generative-ai
   ```
4. Restart the server

## 🛠️ API Endpoints

### Chat
- `POST /api/chat` - Send a message
  ```json
  {
    "game": "warframe",
    "message": "What is Excalibur?",
    "conversationId": "optional"
  }
  ```

### Games
- `GET /api/games` - List supported games
- `GET /api/games/:gameId/info` - Get game information

### Health
- `GET /api/health` - Server health check

## 🎨 Design Features

- **Glassmorphism** - Modern frosted glass effect
- **Dark Mode** - Vibrant dark color palette
- **Smooth Animations** - Micro-interactions for better UX
- **Responsive** - Works on desktop and mobile
- **Accessibility** - Semantic HTML and proper contrast

## 📝 License

MIT

## 🤝 Contributing

Contributions are welcome! Feel free to submit issues or pull requests.

## 🙏 Acknowledgments

- [Warframe Wiki](https://warframe.fandom.com) - Game data source
- [Clair Obscur Wiki](https://clairobscur.wiki.fextralife.com) - Game data source
- [Ollama](https://ollama.ai) - Local LLM runtime
- [Inter Font](https://rsms.me/inter/) - Typography
