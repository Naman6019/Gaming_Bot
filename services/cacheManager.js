const NodeCache = require('node-cache');
const config = require('../config/default');

class CacheManager {
    constructor() {
        this.cache = new NodeCache({
            stdTTL: config.cache.ttl,
            checkperiod: config.cache.checkPeriod,
            useClones: false
        });

        this.cache.on('expired', (key, value) => {
            console.log(`Cache expired: ${key}`);
        });
    }

    /**
     * Get value from cache
     * @param {string} key - Cache key
     * @returns {any} Cached value or undefined
     */
    get(key) {
        return this.cache.get(key);
    }

    /**
     * Set value in cache
     * @param {string} key - Cache key
     * @param {any} value - Value to cache
     * @param {number} ttl - Optional TTL override (in seconds)
     */
    set(key, value, ttl) {
        return this.cache.set(key, value, ttl);
    }

    /**
     * Delete value from cache
     * @param {string} key - Cache key
     */
    del(key) {
        return this.cache.del(key);
    }

    /**
     * Clear all cache
     */
    flush() {
        return this.cache.flushAll();
    }

    /**
     * Get cache statistics
     */
    getStats() {
        return this.cache.getStats();
    }
}

// Export singleton instance
module.exports = new CacheManager();
