const axios = require('axios');
const config = require('../config/default');
const cache = require('./cacheManager');

class WarframeWiki {
    constructor() {
        this.apiUrl = config.wikis.warframe.apiUrl;
    }

    /**
     * Search for pages matching a query
     * @param {string} query - Search query
     * @returns {Promise<Array>} Array of search results
     */
    async search(query) {
        const cacheKey = `warframe:search:${query.toLowerCase()}`;
        const cached = cache.get(cacheKey);
        if (cached) {
            console.log(`Cache hit: ${cacheKey}`);
            return cached;
        }

        try {
            const response = await axios.get(this.apiUrl, {
                params: {
                    action: 'opensearch',
                    search: query,
                    limit: 5,
                    namespace: 0,
                    format: 'json'
                }
            });

            const results = {
                query: response.data[0],
                titles: response.data[1],
                descriptions: response.data[2],
                urls: response.data[3]
            };

            cache.set(cacheKey, results);
            return results;
        } catch (error) {
            console.error('Warframe wiki search error:', error.message);
            throw new Error('Failed to search Warframe wiki');
        }
    }

    /**
     * Get page content by title
     * @param {string} title - Page title
     * @returns {Promise<Object>} Page content and metadata
     */
    async getPage(title) {
        const cacheKey = `warframe:page:${title.toLowerCase()}`;
        const cached = cache.get(cacheKey);
        if (cached) {
            console.log(`Cache hit: ${cacheKey}`);
            return cached;
        }

        try {
            // Get page extract (summary)
            const response = await axios.get(this.apiUrl, {
                params: {
                    action: 'query',
                    prop: 'extracts|info',
                    exintro: true,
                    explaintext: true,
                    titles: title,
                    inprop: 'url',
                    format: 'json'
                }
            });

            const pages = response.data.query.pages;
            const pageId = Object.keys(pages)[0];

            if (pageId === '-1') {
                return null; // Page not found
            }

            const page = pages[pageId];
            const result = {
                title: page.title,
                extract: page.extract,
                url: page.fullurl,
                pageId: page.pageid
            };

            cache.set(cacheKey, result);
            return result;
        } catch (error) {
            console.error('Warframe wiki page fetch error:', error.message);
            throw new Error('Failed to fetch Warframe wiki page');
        }
    }

    /**
     * Get detailed page content with sections
     * @param {string} title - Page title
     * @returns {Promise<Object>} Full page content
     */
    async getFullPage(title) {
        const cacheKey = `warframe:fullpage:${title.toLowerCase()}`;
        const cached = cache.get(cacheKey);
        if (cached) {
            console.log(`Cache hit: ${cacheKey}`);
            return cached;
        }

        try {
            const response = await axios.get(this.apiUrl, {
                params: {
                    action: 'parse',
                    page: title,
                    prop: 'text|sections',
                    format: 'json'
                }
            });

            if (response.data.error) {
                return null;
            }

            const result = {
                title: response.data.parse.title,
                html: response.data.parse.text['*'],
                sections: response.data.parse.sections
            };

            cache.set(cacheKey, result);
            return result;
        } catch (error) {
            console.error('Warframe wiki full page fetch error:', error.message);
            throw new Error('Failed to fetch full Warframe wiki page');
        }
    }
}

module.exports = new WarframeWiki();
