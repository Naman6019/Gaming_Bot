const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs').promises;
const path = require('path');

/**
 * Overframe Service
 * Fetches and caches Warframe and weapon builds from Overframe.gg
 */

const BASE_URL = 'https://overframe.gg';
const CACHE_DIR = path.join(__dirname, '..', 'data', 'builds');
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours
const REQUEST_DELAY = 1000; // 1 second between requests

class OverframeService {
    constructor() {
        this.cache = new Map();
        this.lastRequest = 0;
        this.initCache();
    }

    /**
     * Initialize cache directory
     */
    async initCache() {
        try {
            await fs.mkdir(CACHE_DIR, { recursive: true });
            await fs.mkdir(path.join(CACHE_DIR, 'warframes'), { recursive: true });
            await fs.mkdir(path.join(CACHE_DIR, 'weapons'), { recursive: true });
        } catch (error) {
            console.error('Error creating cache directories:', error.message);
        }
    }

    /**
     * Rate limiting - wait between requests
     */
    async rateLimit() {
        const now = Date.now();
        const timeSinceLastRequest = now - this.lastRequest;

        if (timeSinceLastRequest < REQUEST_DELAY) {
            await new Promise(resolve => setTimeout(resolve, REQUEST_DELAY - timeSinceLastRequest));
        }

        this.lastRequest = Date.now();
    }

    /**
     * Search for Warframe builds
     */
    async searchWarframeBuilds(frameName, limit = 3) {
        const cacheKey = `warframe_${frameName.toLowerCase().replace(/\s+/g, '_')}`;

        // Check cache first
        const cached = await this.getCached(cacheKey);
        if (cached) {
            console.log(`📦 Using cached builds for ${frameName}`);
            return cached;
        }

        try {
            await this.rateLimit();

            // Format frame name for URL (e.g., "Rhino Prime" -> "rhino-prime")
            const urlName = frameName.toLowerCase().replace(/\s+/g, '-');
            const searchUrl = `${BASE_URL}/build/${urlName}/`;

            console.log(`🔍 Fetching builds for ${frameName} from Overframe...`);
            const response = await axios.get(searchUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                },
                timeout: 10000
            });

            const $ = cheerio.load(response.data);
            const builds = [];

            // Parse build cards (adjust selectors based on actual HTML structure)
            $('.build-card, .build-item').slice(0, limit).each((i, elem) => {
                const $elem = $(elem);

                builds.push({
                    name: frameName,
                    title: $elem.find('.build-title, h3').text().trim() || 'Popular Build',
                    author: $elem.find('.build-author, .author').text().trim() || 'Community',
                    upvotes: parseInt($elem.find('.upvotes, .votes').text().replace(/\D/g, '')) || 0,
                    buildUrl: BASE_URL + $elem.find('a').attr('href'),
                    description: $elem.find('.build-description, .description').text().trim() || ''
                });
            });

            // If no builds found, return empty array
            if (builds.length === 0) {
                console.log('⚠️  No builds found for ${frameName} on Overframe');
                // Cache empty result to avoid repeated requests
                await this.setCached(cacheKey, []);
                return [];
            }

            // Cache the results
            await this.setCached(cacheKey, builds);

            console.log(`✅ Found ${builds.length} builds for ${frameName}`);
            return builds;

        } catch (error) {
            console.error(`❌ Error fetching builds for ${frameName}:`, error.message);

            // Return empty array on error (don't provide fake links)
            return [];
        }
    }

    /**
     * Search for weapon builds
     */
    async searchWeaponBuilds(weaponName, limit = 3) {
        const cacheKey = `weapon_${weaponName.toLowerCase().replace(/\s+/g, '_')}`;

        // Check cache first
        const cached = await this.getCached(cacheKey);
        if (cached) {
            console.log(`📦 Using cached builds for ${weaponName}`);
            return cached;
        }

        try {
            await this.rateLimit();

            const urlName = weaponName.toLowerCase().replace(/\s+/g, '-');
            const searchUrl = `${BASE_URL}/build/${urlName}/`;

            console.log(`🔍 Fetching builds for ${weaponName} from Overframe...`);
            const response = await axios.get(searchUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                },
                timeout: 10000
            });

            const $ = cheerio.load(response.data);
            const builds = [];

            $('.build-card, .build-item').slice(0, limit).each((i, elem) => {
                const $elem = $(elem);

                builds.push({
                    name: weaponName,
                    title: $elem.find('.build-title, h3').text().trim() || 'Popular Build',
                    author: $elem.find('.build-author, .author').text().trim() || 'Community',
                    upvotes: parseInt($elem.find('.upvotes, .votes').text().replace(/\D/g, '')) || 0,
                    buildUrl: BASE_URL + $elem.find('a').attr('href'),
                    description: $elem.find('.build-description, .description').text().trim() || ''
                });
            });

            // If no builds found, return empty array
            if (builds.length === 0) {
                console.log(`⚠️  No builds found for ${weaponName} on Overframe`);
                // Cache empty result to avoid repeated requests
                await this.setCached(cacheKey, []);
                return [];
            }

            await this.setCached(cacheKey, builds);

            console.log(`✅ Found ${builds.length} builds for ${weaponName}`);
            return builds;

        } catch (error) {
            console.error(`❌ Error fetching builds for ${weaponName}:`, error.message);

            // Return empty array on error (don't provide fake links)
            return [];
        }
    }

    /**
     * Get cached builds
     */
    async getCached(key) {
        try {
            const cachePath = path.join(CACHE_DIR, `${key}.json`);
            const stats = await fs.stat(cachePath);

            // Check if cache is still valid
            const age = Date.now() - stats.mtimeMs;
            if (age > CACHE_TTL) {
                console.log(`⏰ Cache expired for ${key}`);
                return null;
            }

            const data = await fs.readFile(cachePath, 'utf-8');
            return JSON.parse(data);
        } catch {
            return null;
        }
    }

    /**
     * Set cached builds
     */
    async setCached(key, data) {
        try {
            const cachePath = path.join(CACHE_DIR, `${key}.json`);
            await fs.writeFile(cachePath, JSON.stringify(data, null, 2));
        } catch (error) {
            console.error(`Error caching ${key}:`, error.message);
        }
    }

    /**
     * Clear all cached builds
     */
    async clearCache() {
        try {
            const files = await fs.readdir(CACHE_DIR);
            for (const file of files) {
                if (file.endsWith('.json')) {
                    await fs.unlink(path.join(CACHE_DIR, file));
                }
            }
            console.log('🗑️  Build cache cleared');
        } catch (error) {
            console.error('Error clearing cache:', error.message);
        }
    }
}

// Export singleton instance
module.exports = new OverframeService();
