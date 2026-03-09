const axios = require('axios');
const config = require('../config/default');
const warframeWiki = require('./warframeWiki');
const localWiki = require('./localWiki');
const vectorSearch = require('./vectorSearch');
const overframe = require('./overframeService');
const cache = require('./cacheManager');
const craftingParser = require('./craftingParser');

class AIService {
    constructor() {
        this.service = config.ai.service;
        this.conversationHistory = new Map(); // Store conversation context
    }

    /**
     * Generate a response using Ollama
     * @param {string} prompt - The prompt to send to Ollama
     * @returns {Promise<string>} Generated response
     */
    async generateWithOllama(prompt) {
        try {
            const response = await axios.post(`${config.ai.ollama.url}/api/generate`, {
                model: config.ai.ollama.model,
                prompt: prompt,
                stream: false,
                options: {
                    temperature: 0.3,
                    top_p: 0.9,
                    num_predict: 768,
                    num_ctx: 4096
                }
            });

            return response.data.response;
        } catch (error) {
            console.error('Ollama API error:', error.message);
            throw new Error('Failed to generate response with Ollama. Make sure Ollama is running.');
        }
    }

    /**
     * Generate a streaming response using Ollama, calling onToken for each token
     * @param {string} prompt - The prompt to send
     * @param {function} onToken - Called with each text token as it arrives
     * @returns {Promise<string>} Full assembled response
     */
    async generateWithOllamaStream(prompt, onToken) {
        try {
            const response = await axios.post(`${config.ai.ollama.url}/api/generate`, {
                model: config.ai.ollama.model,
                prompt: prompt,
                stream: true,
                options: {
                    temperature: 0.3,
                    top_p: 0.9,
                    num_predict: 768,
                    num_ctx: 4096
                }
            }, {
                responseType: 'stream'
            });

            return new Promise((resolve, reject) => {
                let fullResponse = '';
                let buffer = '';

                response.data.on('data', (chunk) => {
                    buffer += chunk.toString();
                    // Ollama streams newline-delimited JSON
                    const lines = buffer.split('\n');
                    buffer = lines.pop(); // Keep incomplete last line

                    for (const line of lines) {
                        if (!line.trim()) continue;
                        try {
                            const parsed = JSON.parse(line);
                            if (parsed.response) {
                                fullResponse += parsed.response;
                                onToken(parsed.response);
                            }
                            if (parsed.done) {
                                resolve(fullResponse);
                            }
                        } catch (e) {
                            // Skip malformed JSON lines
                        }
                    }
                });

                response.data.on('end', () => resolve(fullResponse));
                response.data.on('error', reject);
            });
        } catch (error) {
            console.error('Ollama streaming API error:', error.message);
            throw new Error('Failed to stream response from Ollama. Make sure Ollama is running.');
        }
    }

    /**
     * Generate a response using Google Gemini (for future migration)
     * @param {string} prompt - The prompt to send to Gemini
     * @returns {Promise<string>} Generated response
     */
    async generateWithGemini(prompt) {
        // Placeholder for future Gemini integration
        throw new Error('Gemini integration not yet implemented');
    }

    /**
     * Extract the main search term from a natural language query
     * @param {string} query - User's natural language question
     * @returns {string} Extracted search term
     */
    extractSearchQuery(query) {
        // If the query mentions "build for X", extract X first
        const buildMatch = query.match(/build\s+for\s+(.+?)(\?|$)/i);
        if (buildMatch) {
            let searchTerm = buildMatch[1].trim();
            searchTerm = searchTerm.replace(/^(the|a|an)\s+/i, '');
            return searchTerm;
        }

        // Remove common question words and patterns at the start
        let searchTerm = query
            .toLowerCase()
            .replace(/^(what is|what's|who is|who's|tell me about|explain|describe|how do i get|how to get|where is|where do i find|give me|how to|where to|how do i|where can i)\s+/i, '')
            .replace(/\?+$/g, '')  // Remove trailing question marks
            .replace(/^(the|a|an)\s+/i, '') // Remove leading articles
            .trim();

        // Strip everything after a conjunction or question clause
        // e.g. "excalibur and how do i get it" → "excalibur"
        searchTerm = searchTerm
            .replace(/\s+(and|or|but|so|because|if|how|where|when|why|what|who|which|that|from|with)\b.*/i, '')
            .trim();

        // Remove common filler phrases that dilute search relevance
        const fillerWords = [
            'and the materials',
            'and materials',
            'and the resources',
            'and resources',
            'to craft',
            'to build',
            'to farm',
            'to get',
            'to obtain',
            'for crafting',
            'for building',
            'each part',
            'each component',
            'all parts',
            'all components',
            'the blueprints',
            'blueprints',
            'components',
            'parts',
            'materials',
            'resources'
        ];

        for (const filler of fillerWords) {
            searchTerm = searchTerm.replace(new RegExp('\\s+' + filler.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '.*$', 'i'), '');
        }

        // Remove action verbs at the start
        searchTerm = searchTerm.replace(/^(craft|build|farm|get|obtain|find)\s+/i, '');

        // Filter stop words, then take first 1-3 meaningful words (the entity name)
        const STOP_WORDS = new Set(['a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
            'of', 'with', 'by', 'from', 'up', 'out', 'is', 'it', 'its', 'do', 'i', 'you', 'we',
            'how', 'what', 'why', 'when', 'where', 'which', 'who', 'does', 'did', 'can', 'get',
            'have', 'has', 'been', 'be', 'this', 'that', 'these', 'those', 'my', 'your']);

        const meaningfulWords = searchTerm
            .split(/\s+/)
            .filter(w => w.length > 0 && !STOP_WORDS.has(w));

        if (meaningfulWords.length > 0) {
            // Take at most first 3 meaningful words
            searchTerm = meaningfulWords.slice(0, 3).join(' ');
        }

        return searchTerm.trim() || query; // Fallback to original if extraction fails
    }

    /**
     * Returns true if a wiki page title is a noise / meta page to skip
     */
    isNoiseTitle(title) {
        return /^(User:|Talk:|Template:|File:|Category:|Help:|Module:|MediaWiki:)/i.test(title) ||
            /[Ss]andbox/i.test(title) ||
            /\/[A-Za-z]/.test(title); // Subpages like User:X/Sandbox/Y
    }

    /**
     * Fetch relevant wiki data using RAG (Retrieval Augmented Generation)
     * @param {string} game - Game identifier ('warframe')
     * @param {string} query - User query
     * @returns {Promise<Object>} Wiki data with multiple relevant pages
     */
    async fetchWikiData(game, query) {
        try {
            if (game !== 'warframe') {
                throw new Error('Invalid game specified. Only Warframe is supported.');
            }

            // Extract the main search term from the query
            const searchTerm = this.extractSearchQuery(query);
            console.log(`🔍 Query: "${query}" → Search term: "${searchTerm}"`);

            // Check if we have local wiki data
            const hasLocalData = await localWiki.hasData();
            const hasVectorDB = await vectorSearch.hasVectorDB();

            if (hasVectorDB) {
                // Use vector search for semantic similarity
                console.log('🔍 Using vector search for:', searchTerm);
                const rawResults = await vectorSearch.search(searchTerm, 6); // Fetch more to allow filtering
                // Filter out noise pages (sandboxes, user pages, sub-pages)
                const results = rawResults.filter(r => !this.isNoiseTitle(r.title)).slice(0, 3);
                console.log('📊 Vector results (filtered):', results.map(r => r.title).join(', '));

                if (results.length > 0) {
                    // Get full page content for top results
                    const pages = await localWiki.getPages(results.map(r => r.title));

                    const isCraftingQuery = /\b(craft|build|farm|resource|material|component|blueprint|where.*get|how.*obtain)\b/i.test(query);

                    return await this.enrichWikiDataWithResourceLocations({
                        found: true,
                        method: 'vector_search',
                        pages: pages.map((page, i) => ({
                            title: page.title,
                            content: page.extract, // Map extract to content
                            html: page.html, // Ensure HTML is available
                            url: page.url,
                            score: results[i].score,
                            sections: page.sections,
                            categories: page.categories || [] // Include categories
                        })),
                        primary: {
                            ...pages[0],
                            content: pages[0].extract, // Ensure content field exists
                            html: pages[0].html, // Ensure HTML is available
                            categories: pages[0].categories || []
                        }
                    }, isCraftingQuery);
                }
            } else if (hasLocalData) {
                // Use local wiki search (fuzzy matching)
                console.log('🔍 Using local wiki search for:', searchTerm);
                const rawLocalResults = await localWiki.search(searchTerm, 8); // Fetch extra to filter

                const isCraftingQuery = /\b(craft|build|farm|resource|material|component|blueprint|where.*get|how.*obtain)\b/i.test(query);

                // Filter noise pages then take top 3
                const results = rawLocalResults.filter(r => !this.isNoiseTitle(r.title)).slice(0, 3);
                console.log('📊 Search results (filtered):', results.map(r => `${r.title} (score: ${r.score})`).join(', '));

                if (results.length > 0) {
                    let pages = await localWiki.getPages(results.map(r => r.title));

                    // Drop pages with no content (rare, but causes silent failures)
                    pages = pages.filter(p => p && (p.extract || p.content || '').length > 10);

                    if (pages.length === 0) {
                        console.warn('⚠️  All retrieved pages had empty content — falling through');
                    } else {
                        console.log('📄 Retrieved pages:', pages.map(p => p.title).join(', '));
                        console.log('📝 Primary page extract length:', pages[0]?.extract?.length || 0);

                        return await this.enrichWikiDataWithResourceLocations({
                            found: true,
                            method: 'local_search',
                            pages: pages.map((page, i) => ({
                                title: page.title,
                                content: page.extract,
                                html: page.html,
                                url: page.url,
                                score: results[i]?.score,
                                sections: page.sections,
                                categories: page.categories || []
                            })),
                            primary: {
                                ...pages[0],
                                content: pages[0].extract,
                                html: pages[0].html,
                                categories: pages[0].categories || []
                            }
                        }, isCraftingQuery);
                    }
                }
            } else {
                // Fallback to online API
                console.log('🌐 Using online wiki API for:', searchTerm);
                const searchResults = await warframeWiki.search(searchTerm);

                if (searchResults.titles && searchResults.titles.length > 0) {
                    const topResult = searchResults.titles[0];
                    const pageData = await warframeWiki.getPage(topResult);

                    return await this.enrichWikiDataWithResourceLocations({
                        found: true,
                        method: 'online_api',
                        pages: [{
                            title: pageData?.title || topResult,
                            content: pageData?.extract || 'No content available',
                            html: pageData?.html,
                            url: pageData?.url || searchResults.urls[0]
                        }],
                        primary: {
                            title: pageData?.title || topResult,
                            content: pageData?.extract || 'No content available',
                            html: pageData?.html,
                            url: pageData?.url || searchResults.urls[0]
                        },
                        additionalResults: searchResults.titles.slice(1, 3)
                    }, isCraftingQuery);
                }
            }

            return { found: false, message: 'No results found' };
        } catch (error) {
            console.error('Wiki data fetch error:', error.message);
            return { found: false, error: error.message };
        }
    }

    /**
     * Helper to fetch supplementary resource locations if the main item page lacks them
     */
    async enrichWikiDataWithResourceLocations(wikiData, isCraftingQuery) {
        if (!isCraftingQuery || !wikiData.found || !wikiData.primary || !wikiData.primary.html) {
            return wikiData;
        }

        const primary = wikiData.primary;
        const craftingData = craftingParser.parseCraftingData(primary.html);

        if (craftingData) {
            console.log('🔍 Identifying secondary resource pages to fetch...');

            // Collect all unique resource names needed
            const resourceNames = new Set();
            if (craftingData.resources) craftingData.resources.forEach(r => resourceNames.add(r.name));
            if (craftingData.components) craftingData.components.forEach(c => resourceNames.add(c.name));
            if (craftingData.componentBlueprints) {
                craftingData.componentBlueprints.forEach(cb => {
                    if (cb.resources) cb.resources.forEach(r => resourceNames.add(r.name));
                });
            }

            const uniqueResources = Array.from(resourceNames).filter(name =>
                name && !['Credits', 'Platinum'].includes(name)
            );

            if (uniqueResources.length > 0) {
                console.log(`📡 Fetching dedicated pages for ${uniqueResources.length} resources...`);

                const additionalLocations = [];

                // Fetch resource pages concurrently
                const resourcePromises = uniqueResources.map(async (resourceName) => {
                    try {
                        let pages = [];
                        const hasLocalData = await localWiki.hasData();

                        // Just use local search for these to be fast, vector is likely slower and we know the exact name
                        if (hasLocalData) {
                            const rawLocalResults = await localWiki.search(resourceName, 3);
                            const results = rawLocalResults.filter(r => !this.isNoiseTitle(r.title)).slice(0, 1);
                            if (results.length > 0) {
                                pages = await localWiki.getPages(results.map(r => r.title));
                            }
                        }

                        if (pages.length > 0 && pages[0].html) {
                            // Extract drops from resource page
                            const drops = craftingParser.parseFarmingLocations(pages[0].html);
                            if (drops && drops.length > 0) {
                                // Sometimes the resource drop table just lists sources without the item name column being correct
                                // we override or format it neatly
                                drops.forEach(drop => {
                                    additionalLocations.push({
                                        item: drop.item === 'Various' || !drop.item ? resourceName : drop.item,
                                        source: drop.source,
                                        chance: drop.chance
                                    });
                                });
                            }
                        }
                    } catch (e) {
                        console.error(`Error fetching resource page for ${resourceName}:`, e.message);
                    }
                });

                await Promise.all(resourcePromises);

                if (additionalLocations.length > 0) {
                    wikiData.additionalResourceLocations = additionalLocations;
                }
            }
        }

        return wikiData;
    }

    /**
     * Build a context-aware prompt for the AI
     * @param {string} game - Game identifier
     * @param {string} userMessage - User's message
     * @param {Object} wikiData - Fetched wiki data
     * @param {string} conversationId - Conversation ID for context
     * @param {Array} buildData - Optional build data from Overframe
     * @returns {string} Complete prompt
     */
    buildPrompt(game, userMessage, wikiData, conversationId, buildData = null) {
        const gameName = 'Warframe';

        let systemPrompt = `You are a Warframe gaming assistant. Answer questions using ONLY the wiki information provided below.

CRITICAL - DO NOT HALLUCINATE:
- Use ONLY information from the wiki data below
- If something is not in the wiki data, say "I don't have that information"
- DO NOT invent abilities, mods, stats, or game mechanics
- Pay attention to the "Item Type" field - it tells you if something is a weapon or Warframe

ITEM TYPES:
- Weapons (Primary/Secondary/Melee) = Have damage stats, NO abilities
- Warframes = Have abilities, health, shields, armor
- DO NOT confuse these two types

CRAFTING & FARMING QUERIES:
- Detailed crafting requirements are provided in the context including:
  * Component-specific materials (Neuroptics, Chassis, Systems)
  * Bounty stages and rotations for blueprint drops
  * Resource quantities and build times
- Present this information in an organized, easy-to-read format
- Group by: Main Blueprint → Component Blueprints → Farming Locations
- DO NOT invent specific quantities or drop rates unless they are explicitly stated in the extract
- If the extract mentions where to get something, provide that information
- If the extract DOES NOT provide specific farming locations or quantities for materials, list the reason for their non-availability (such as "The resource farming locations are not specified in the wiki extract" or "This is a generic resource"). Do NOT simply leave them blank.
- Always include the wiki URL in your response for additional details


Response Format:
- Use **bold** for item names
- Use \`code\` for stats and numbers
- Use bullet points for lists
- Be concise and factual
- For crafting queries, organize by: Main Blueprint → Component Blueprints → Farming Locations

`;

        let contextPrompt = '';

        if (wikiData.found) {
            // Handle multiple pages from RAG
            if (wikiData.pages && wikiData.pages.length > 0) {
                contextPrompt = `Wiki Information (from ${wikiData.method || 'search'}):\n\n`;

                // Add primary page with full content
                const primary = wikiData.primary || wikiData.pages[0];

                // Determine item type from categories
                let itemType = 'Unknown';
                if (primary.categories) {
                    if (primary.categories.some(cat => /Primary Weapons/i.test(cat))) {
                        itemType = 'Primary Weapon';
                    } else if (primary.categories.some(cat => /Secondary Weapons/i.test(cat))) {
                        itemType = 'Secondary Weapon';
                    } else if (primary.categories.some(cat => /Melee Weapons/i.test(cat))) {
                        itemType = 'Melee Weapon';
                    } else if (primary.categories.some(cat => /Warframes/i.test(cat))) {
                        itemType = 'Warframe';
                    } else if (primary.categories.some(cat => /Companions/i.test(cat))) {
                        itemType = 'Companion';
                    }
                }

                contextPrompt += `**Main Article: ${primary.title}**\n`;
                contextPrompt += `**Item Type: ${itemType}**\n`;
                contextPrompt += `**IMPORTANT: This is a ${itemType}, NOT a ${itemType === 'Warframe' ? 'weapon' : 'Warframe'}.**\n\n`;

                // Cap content to avoid overflowing the model's context window
                const MAX_CONTENT_CHARS = 3500;
                const contentText = (primary.content || '').substring(0, MAX_CONTENT_CHARS);
                contextPrompt += `Content: ${contentText}${primary.content?.length > MAX_CONTENT_CHARS ? '\n[...content truncated, see wiki for full details]' : ''}\n`;


                // Debug: Log what's being passed to AI
                console.log('🤖 AI Context - Primary page:', primary.title);
                console.log('🤖 AI Context - Item type:', itemType);
                console.log('🤖 AI Context - Content length:', primary.content?.length || 0);
                console.log('🤖 AI Context - First 200 chars:', primary.content?.substring(0, 200) || 'No content');

                if (primary.categories && primary.categories.length > 0) {
                    contextPrompt += `Categories: ${primary.categories.slice(0, 5).join(', ')}\n`;
                }
                contextPrompt += `Source: ${primary.url}\n`;

                // Add crafting guidance for crafting-related queries
                const isCraftingQuery = /\b(craft|build|farm|resource|material|component|blueprint|where.*get|how.*obtain)\b/i.test(userMessage);

                // Parse and add detailed crafting data if available
                let farmingLocationsText = '';
                if (isCraftingQuery && primary.html) {
                    console.log('🔨 Parsing crafting data from HTML...');

                    const craftingData = craftingParser.parseCraftingData(primary.html);
                    const farmingLocations = craftingParser.parseFarmingLocations(primary.html);

                    if (craftingData) {
                        console.log('📋 Found crafting data:', {
                            components: craftingData.components.length,
                            resources: craftingData.resources.length,
                            componentBlueprints: craftingData.componentBlueprints.length
                        });
                        contextPrompt += craftingParser.formatCraftingData(craftingData);
                    }

                    if (farmingLocations.length > 0) {
                        console.log('📍 Found farming locations:', farmingLocations.length);
                        farmingLocationsText = craftingParser.formatFarmingLocations(farmingLocations);
                    }

                    if (craftingData && (craftingData.resources.length > 0 || craftingData.components.length > 0 || craftingData.componentBlueprints.length > 0)) {
                        // Check if additionalResources were fetched
                        if (wikiData.additionalResourceLocations && wikiData.additionalResourceLocations.length > 0) {
                            console.log('📍 Found supplementary farming locations from resource pages.');
                            farmingLocationsText += craftingParser.formatFarmingLocations(wikiData.additionalResourceLocations);
                        }
                    }

                    if (farmingLocationsText) {
                        contextPrompt += farmingLocationsText;
                    }
                }

                if (isCraftingQuery) {
                    contextPrompt += `\nNOTE: The crafting requirements and farming locations are provided above. Present this information in a clear, organized format. For additional details, direct users to the wiki link.\n`;
                }
                contextPrompt += `\n`;

                // Add additional pages with summaries
                if (wikiData.pages.length > 1) {
                    contextPrompt += `**Related Articles:**\n`;
                    wikiData.pages.slice(1).forEach((page, i) => {
                        contextPrompt += `${i + 1}. ${page.title}\n`;
                        contextPrompt += `   ${page.content.substring(0, 300)}...\n`;
                        contextPrompt += `   Source: ${page.url}\n\n`;
                    });
                }
            } else {
                // Fallback for old format
                contextPrompt = `Wiki Information:\n`;
                contextPrompt += `Title: ${wikiData.title}\n`;
                contextPrompt += `Content: ${wikiData.content}\n`;
                contextPrompt += `Source: ${wikiData.url}\n\n`;
            }

            if (wikiData.additionalResults && wikiData.additionalResults.length > 0) {
                contextPrompt += `Related topics: ${wikiData.additionalResults.join(', ')}\n\n`;
            }
        } else {
            contextPrompt = `Note: No specific wiki data was found for this query. Provide a helpful response based on general knowledge of ${gameName}, but mention that you don't have specific wiki information.\n\n`;
        }

        // Add build data if available
        if (buildData && buildData.length > 0) {
            contextPrompt += `\n**Popular Builds from Overframe:**\n\n`;
            buildData.forEach((build, i) => {
                contextPrompt += `Build ${i + 1}: ${build.title}\n`;
                contextPrompt += `- Author: ${build.author}\n`;
                if (build.upvotes > 0) {
                    contextPrompt += `- Upvotes: ${build.upvotes}\n`;
                }
                if (build.description) {
                    contextPrompt += `- Description: ${build.description}\n`;
                }
                contextPrompt += `- Link: ${build.buildUrl}\n\n`;
            });
            contextPrompt += `\nIMPORTANT: When mentioning builds, include the Overframe links so users can view full details.\n\n`;
        }

        // Add conversation history if available
        const history = this.conversationHistory.get(conversationId) || [];
        let historyPrompt = '';
        if (history.length > 0) {
            historyPrompt = 'Previous conversation:\n';
            history.slice(-3).forEach(msg => {
                historyPrompt += `${msg.role}: ${msg.content}\n`;
            });
            historyPrompt += '\n';
        }

        return `${systemPrompt}${contextPrompt}${historyPrompt}User: ${userMessage}\n\nAssistant:`;
    }

    /**
     * Streaming chat method — calls callbacks as data arrives
     * @param {string} game - Game identifier
     * @param {string} message - User message
     * @param {string} conversationId - Conversation ID
     * @param {Object} callbacks - { onThinking(step), onToken(token), onDone(sources, conversationId), onError(err) }
     */
    async chatStream(game, message, conversationId = 'default', callbacks = {}) {
        const { onThinking = () => { }, onToken = () => { }, onDone = () => { }, onError = () => { } } = callbacks;

        try {
            // Phase 1 — Retrieve wiki data
            onThinking({ type: 'search', text: `Searching wiki for "${this.extractSearchQuery(message)}"` });
            const wikiData = await this.fetchWikiData(game, message);

            if (wikiData.found) {
                const primaryTitle = wikiData.primary?.title || wikiData.pages?.[0]?.title || 'unknown';
                onThinking({ type: 'wiki', text: `Found wiki page: ${primaryTitle}` });
                if (wikiData.method) {
                    onThinking({ type: 'method', text: `Search method: ${wikiData.method.replace(/_/g, ' ')}` });
                }
            } else {
                onThinking({ type: 'wiki', text: 'No wiki page found — using general knowledge' });
            }

            // Phase 2 — Optional build data
            const isBuildRequest = /\b(build|mods?|setup|loadout|how to mod|best mods|recommended mods)\b/i.test(message);
            let buildData = null;

            if (isBuildRequest && wikiData.found) {
                const itemName = wikiData.primary?.title || wikiData.pages?.[0]?.title;
                if (itemName) {
                    onThinking({ type: 'builds', text: `Fetching Overframe builds for "${itemName}"` });
                    const isWeapon = /\b(weapon|gun|rifle|pistol|shotgun|bow|melee|sword|hammer|primary|secondary)\b/i.test(message) ||
                        wikiData.primary?.categories?.some(cat => /weapon|primary|secondary|melee/i.test(cat));
                    try {
                        buildData = isWeapon
                            ? await overframe.searchWeaponBuilds(itemName, 2)
                            : await overframe.searchWarframeBuilds(itemName, 2);
                        onThinking({ type: 'builds', text: `Found ${buildData?.length || 0} Overframe build(s)` });
                    } catch (err) {
                        onThinking({ type: 'builds', text: 'Could not fetch Overframe builds' });
                        console.error('Build fetch error:', err.message);
                    }
                }
            }

            // Phase 3 — Build prompt
            onThinking({ type: 'prompt', text: 'Building AI prompt with context…' });
            const prompt = this.buildPrompt(game, message, wikiData, conversationId, buildData);

            // Phase 4 — Stream generation
            onThinking({ type: 'generate', text: 'Generating answer…' });
            const fullResponse = await this.generateWithOllamaStream(prompt, onToken);

            // Update conversation history
            const history = this.conversationHistory.get(conversationId) || [];
            history.push({ role: 'User', content: message });
            history.push({ role: 'Assistant', content: fullResponse });
            if (history.length > 10) history.splice(0, history.length - 10);
            this.conversationHistory.set(conversationId, history);

            // Collect sources
            const sources = [];
            if (wikiData.found && wikiData.pages) {
                wikiData.pages.slice(0, 2).forEach(page => sources.push({ title: page.title, url: page.url }));
            } else if (wikiData.found) {
                sources.push({ title: wikiData.title, url: wikiData.url });
            }
            if (buildData && buildData.length > 0) {
                buildData.forEach(build => sources.push({ title: `${build.name} Build (Overframe)`, url: build.buildUrl }));
            }

            onDone(sources, conversationId);
        } catch (error) {
            console.error('Chat stream error:', error.message);
            onError(error);
        }
    }

    /**
     * Main chat method (non-streaming fallback)
     * @param {string} game - Game identifier
     * @param {string} message - User message
     * @param {string} conversationId - Conversation ID
     * @returns {Promise<Object>} Response with answer and sources
     */
    async chat(game, message, conversationId = 'default') {
        try {
            // Fetch wiki data
            const wikiData = await this.fetchWikiData(game, message);

            // Check if this is a build request
            const isBuildRequest = /\b(build|mods?|setup|loadout|how to mod|best mods|recommended mods)\b/i.test(message);
            let buildData = null;

            if (isBuildRequest && wikiData.found) {
                // Extract item name from wiki data
                const itemName = wikiData.primary?.title || wikiData.pages?.[0]?.title;

                if (itemName) {
                    console.log(`🔨 Build request detected for: ${itemName}`);

                    // Determine if it's a weapon based on context or categories
                    const isWeapon = /\b(weapon|gun|rifle|pistol|shotgun|bow|melee|sword|hammer|primary|secondary)\b/i.test(message) ||
                        wikiData.primary?.categories?.some(cat => /weapon|primary|secondary|melee/i.test(cat));

                    try {
                        if (isWeapon) {
                            buildData = await overframe.searchWeaponBuilds(itemName, 2);
                        } else {
                            buildData = await overframe.searchWarframeBuilds(itemName, 2);
                        }
                    } catch (error) {
                        console.error('Error fetching builds:', error.message);
                    }
                }
            }

            // Build prompt with wiki and build data
            const prompt = this.buildPrompt(game, message, wikiData, conversationId, buildData);

            // Generate response
            let response;
            if (this.service === 'ollama') {
                response = await this.generateWithOllama(prompt);
            } else if (this.service === 'gemini') {
                response = await this.generateWithGemini(prompt);
            } else {
                throw new Error('Invalid AI service configured');
            }

            // Update conversation history
            const history = this.conversationHistory.get(conversationId) || [];
            history.push({ role: 'User', content: message });
            history.push({ role: 'Assistant', content: response });

            // Keep only last 10 messages (5 exchanges)
            if (history.length > 10) {
                history.splice(0, history.length - 10);
            }
            this.conversationHistory.set(conversationId, history);

            // Prepare sources
            const sources = [];

            // Add wiki sources
            if (wikiData.found && wikiData.pages) {
                wikiData.pages.slice(0, 2).forEach(page => {
                    sources.push({
                        title: page.title,
                        url: page.url
                    });
                });
            } else if (wikiData.found) {
                sources.push({
                    title: wikiData.title,
                    url: wikiData.url
                });
            }

            // Add build sources
            if (buildData && buildData.length > 0) {
                buildData.forEach(build => {
                    sources.push({
                        title: `${build.name} Build (Overframe)`,
                        url: build.buildUrl
                    });
                });
            }

            const result = {
                response,
                sources,
                conversationId
            };

            return result;
        } catch (error) {
            console.error('Chat generation error:', error.message);
            throw error;
        }
    }

    /**
     * Clear conversation history for a specific conversation
     * @param {string} conversationId - Conversation ID
     */
    clearConversation(conversationId) {
        this.conversationHistory.delete(conversationId);
    }
}

module.exports = new AIService();
