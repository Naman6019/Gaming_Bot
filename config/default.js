require('dotenv').config();

module.exports = {
  server: {
    port: process.env.PORT || 3000,
    env: process.env.NODE_ENV || 'development'
  },
  ai: {
    service: process.env.AI_SERVICE || 'ollama',
    ollama: {
      url: process.env.OLLAMA_URL || 'http://localhost:11434',
      model: process.env.OLLAMA_MODEL || 'llama3.2'
    },
    gemini: {
      apiKey: process.env.GEMINI_API_KEY || ''
    }
  },
  cache: {
    ttl: parseInt(process.env.CACHE_TTL) || 3600,
    checkPeriod: 600
  },
  wikis: {
    warframe: {
      apiUrl: process.env.WARFRAME_WIKI_API || 'https://wiki.warframe.com/api.php'
    }
  }
};
