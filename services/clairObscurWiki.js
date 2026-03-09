const axios = require('axios');
const cheerio = require('cheerio');
const config = require('../config/default');
const cache = require('./cacheManager');

class ClairObscurWiki {
    constructor() {
        this.baseUrl = config.wikis.clairObscur.baseUrl;
    }

    /**
     * Search for pages (simulated via scraping)
     * @param {string} query - Search query
     * @returns {Promise<Array>} Array of search results
     */
    async search(query) {
        const cacheKey = `clairobscur:search:${query.toLowerCase()}`;
        const cached = cache.get(cacheKey);
        if (cached) {
            console.log(`Cache hit: ${cacheKey}`);
            return cached;
        }

        try {
            // Fextralife wikis typically have a search page
            const searchUrl = `${this.baseUrl}/search?search=${encodeURIComponent(query)}`;
            const response = await axios.get(searchUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                }
            });

            const $ = cheerio.load(response.data);
            const results = [];

            // Extract search results (adjust selectors based on actual HTML structure)
            $('.search-results a, .wiki-link').slice(0, 5).each((i, elem) => {
                const title = $(elem).text().trim();
                const url = $(elem).attr('href');
                if (title && url) {
                    results.push({
                        title,
                        url: url.startsWith('http') ? url : `${this.baseUrl}${url}`
                    });
                }
            });

            cache.set(cacheKey, results);
            return results;
        } catch (error) {
            console.error('Clair Obscur wiki search error:', error.message);
            // Return empty results instead of throwing
            return [];
        }
    }

    /**
     * Get page content by URL or title
     * @param {string} pageIdentifier - Page URL or title
     * @returns {Promise<Object>} Page content
     */
    async getPage(pageIdentifier) {
        const cacheKey = `clairobscur:page:${pageIdentifier.toLowerCase()}`;
        const cached = cache.get(cacheKey);
        if (cached) {
            console.log(`Cache hit: ${cacheKey}`);
            return cached;
        }

        try {
            // Construct URL
            let url = pageIdentifier;
            if (!pageIdentifier.startsWith('http')) {
                url = `${this.baseUrl}/${encodeURIComponent(pageIdentifier.replace(/ /g, '+'))}`;
            }

            const response = await axios.get(url, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                }
            });

            const $ = cheerio.load(response.data);

            // Extract page title
            const title = $('h1.page-title, h1').first().text().trim() || pageIdentifier;

            // Extract main content (adjust selectors for Fextralife structure)
            const contentSelectors = [
                '.wiki-content',
                '#wiki-content-block',
                '.main-content',
                'article',
                '.content'
            ];

            let content = '';
            for (const selector of contentSelectors) {
                const element = $(selector);
                if (element.length > 0) {
                    // Remove script and style tags
                    element.find('script, style, .ad, .advertisement').remove();
                    content = element.text().trim();
                    if (content.length > 100) break;
                }
            }

            // If no content found, try to get all paragraphs
            if (!content || content.length < 100) {
                content = $('p').map((i, el) => $(el).text().trim()).get().join('\n\n');
            }

            const result = {
                title,
                content: content.substring(0, 2000), // Limit content length
                url
            };

            cache.set(cacheKey, result);
            return result;
        } catch (error) {
            console.error('Clair Obscur wiki page fetch error:', error.message);
            throw new Error('Failed to fetch Clair Obscur wiki page');
        }
    }

    /**
     * Get information about a specific topic
     * @param {string} topic - Topic name (e.g., "Characters", "Combat", "Quests")
     * @returns {Promise<Object>} Topic information
     */
    async getTopic(topic) {
        return this.getPage(topic);
    }
}

module.exports = new ClairObscurWiki();
