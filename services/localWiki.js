const fs = require('fs').promises;
const path = require('path');

/**
 * Local Wiki Data Manager
 * Provides fast access to locally stored wiki data
 */

const DATA_DIR = path.join(__dirname, '..', 'data', 'wiki');
const PAGES_DIR = path.join(DATA_DIR, 'pages');
const INDEX_PATH = path.join(DATA_DIR, 'index.json');

class LocalWiki {
    constructor() {
        this.index = null;
        this.cache = new Map(); // In-memory cache for frequently accessed pages
    }

    /**
     * Load the index file
     */
    async loadIndex() {
        if (this.index) return this.index;

        try {
            const data = await fs.readFile(INDEX_PATH, 'utf-8');
            this.index = JSON.parse(data);
            console.log(`📇 Loaded wiki index with ${this.index.totalPages} pages`);
            return this.index;
        } catch (error) {
            console.error('❌ Error loading wiki index:', error.message);
            console.log('💡 Run "node scripts/scrapeWiki.js" to download wiki data');
            return null;
        }
    }

    /**
     * Check if wiki data exists
     */
    async hasData() {
        try {
            await fs.access(INDEX_PATH);
            return true;
        } catch {
            return false;
        }
    }

    /**
     * Get page by exact title
     */
    async getPage(title) {
        // Check cache first
        if (this.cache.has(title)) {
            return this.cache.get(title);
        }

        const filename = title.replace(/[^a-z0-9]/gi, '_').toLowerCase() + '.json';
        const filepath = path.join(PAGES_DIR, filename);

        try {
            const data = await fs.readFile(filepath, 'utf-8');
            const page = JSON.parse(data);

            // Cache the page
            this.cache.set(title, page);

            return page;
        } catch (error) {
            return null;
        }
    }

    /**
     * Search pages by title (fuzzy matching)
     */
    async search(query, limit = 10) {
        await this.loadIndex();
        if (!this.index) return [];

        const queryLower = query.toLowerCase();
        const results = [];

        for (const page of this.index.pages) {
            const titleLower = page.title.toLowerCase();

            // Exact match
            if (titleLower === queryLower) {
                results.push({ ...page, score: 100 });
                continue;
            }

            // Starts with query
            if (titleLower.startsWith(queryLower)) {
                results.push({ ...page, score: 80 });
                continue;
            }

            // Contains query
            if (titleLower.includes(queryLower)) {
                results.push({ ...page, score: 50 });
                continue;
            }

            // Word match
            const words = queryLower.split(/\s+/);
            const titleWords = titleLower.split(/\s+/);
            const matchedWords = words.filter(w => titleWords.some(tw => tw.includes(w)));

            if (matchedWords.length > 0) {
                const score = (matchedWords.length / words.length) * 30;
                results.push({ ...page, score });
            }
        }

        // Sort by score and return top results
        return results
            .sort((a, b) => b.score - a.score)
            .slice(0, limit);
    }

    /**
     * Get pages by category
     */
    async getByCategory(category, limit = 50) {
        await this.loadIndex();
        if (!this.index) return [];

        const titles = this.index.categories[category] || [];
        return titles.slice(0, limit);
    }

    /**
     * Get full page content for multiple titles
     */
    async getPages(titles) {
        const pages = [];

        for (const title of titles) {
            const page = await this.getPage(title);
            if (page) {
                pages.push(page);
            }
        }

        return pages;
    }

    /**
     * Get statistics about local wiki data
     */
    async getStats() {
        await this.loadIndex();
        if (!this.index) {
            return {
                hasData: false,
                message: 'No wiki data found. Run scraper first.'
            };
        }

        return {
            hasData: true,
            totalPages: this.index.totalPages,
            categories: Object.keys(this.index.categories).length,
            lastUpdated: this.index.lastUpdated,
            cacheSize: this.cache.size
        };
    }

    /**
     * Clear in-memory cache
     */
    clearCache() {
        this.cache.clear();
        console.log('🗑️  Cache cleared');
    }
}

// Export singleton instance
module.exports = new LocalWiki();
