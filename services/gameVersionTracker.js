const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');

/**
 * Game Version Tracker
 * Monitors Warframe version and invalidates caches when updates are detected
 */

const VERSION_FILE = path.join(__dirname, '..', 'data', 'game_version.json');
const CHECK_INTERVAL = 60 * 60 * 1000; // Check every hour

class GameVersionTracker {
    constructor() {
        this.currentVersion = null;
        this.lastCheck = null;
        this.checkTimer = null;
    }

    /**
     * Start monitoring game version
     */
    async startMonitoring() {
        console.log('🎮 Starting game version monitoring...');

        // Load saved version
        await this.loadVersion();

        // Check immediately
        await this.checkForUpdates();

        // Set up periodic checks
        this.checkTimer = setInterval(() => {
            this.checkForUpdates();
        }, CHECK_INTERVAL);

        console.log(`✅ Version monitoring active (checking every ${CHECK_INTERVAL / 1000 / 60} minutes)`);
    }

    /**
     * Stop monitoring
     */
    stopMonitoring() {
        if (this.checkTimer) {
            clearInterval(this.checkTimer);
            this.checkTimer = null;
            console.log('🛑 Version monitoring stopped');
        }
    }

    /**
     * Check for game updates
     */
    async checkForUpdates() {
        try {
            const newVersion = await this.fetchCurrentVersion();

            if (!newVersion) {
                console.log('⚠️  Could not fetch game version');
                return false;
            }

            // First time setup
            if (!this.currentVersion) {
                this.currentVersion = newVersion;
                await this.saveVersion(newVersion);
                console.log(`📌 Current game version: ${newVersion.version}`);
                return false;
            }

            // Check if version changed
            if (newVersion.version !== this.currentVersion.version) {
                console.log(`🆕 New game version detected!`);
                console.log(`   Old: ${this.currentVersion.version}`);
                console.log(`   New: ${newVersion.version}`);

                // Update stored version
                this.currentVersion = newVersion;
                await this.saveVersion(newVersion);

                // Trigger cache invalidation
                await this.onVersionUpdate(newVersion);

                return true;
            }

            this.lastCheck = Date.now();
            return false;

        } catch (error) {
            console.error('❌ Error checking for updates:', error.message);
            return false;
        }
    }

    /**
     * Fetch current game version from official Warframe patch notes
     */
    async fetchCurrentVersion() {
        try {
            console.log('🔍 Checking official Warframe patch notes...');

            // Official Warframe patch notes page
            const response = await axios.get('https://www.warframe.com/patch-notes', {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                },
                timeout: 10000
            });

            // Extract version from the first heading
            // Format: "pc Update 41.1: Vauban Heirloom"
            const versionMatch = response.data.match(/<h3[^>]*>[\s\S]*?<span[^>]*>\s*pc\s*<\/span>[\s\S]*?Update\s+(\d+(?:\.\d+(?:\.\d+)?)?):?\s*([^\n<]+)/i);

            if (versionMatch) {
                const versionNumber = versionMatch[1];
                const versionName = versionMatch[2].trim();

                const version = {
                    version: `${versionNumber}: ${versionName}`,
                    versionNumber: versionNumber,
                    versionName: versionName,
                    source: 'warframe.com',
                    title: `Update ${versionNumber}: ${versionName}`,
                    date: new Date().toISOString(),
                    url: 'https://www.warframe.com/patch-notes'
                };

                console.log(`✅ Found version from Warframe.com: Update ${version.version}`);
                return version;
            }

            console.log('⚠️  Could not extract version from patch notes');
            return null;
        } catch (error) {
            console.error('❌ Warframe patch notes error:', error.message);
            return null;
        }
    }

    /**
     * Handle version update
     */
    async onVersionUpdate(newVersion) {
        console.log('🔄 Game updated! Invalidating caches...');

        // Clear Overframe build cache
        try {
            const overframe = require('./overframeService');
            await overframe.clearCache();
            console.log('✅ Overframe cache cleared');
        } catch (error) {
            console.error('Error clearing Overframe cache:', error.message);
        }

        // Could also clear wiki cache if needed
        // const localWiki = require('./localWiki');
        // localWiki.clearCache();

        console.log(`📢 Caches invalidated for version ${newVersion.version}`);
    }

    /**
     * Load saved version from file
     */
    async loadVersion() {
        try {
            const data = await fs.readFile(VERSION_FILE, 'utf-8');
            this.currentVersion = JSON.parse(data);
            console.log(`📂 Loaded saved version: ${this.currentVersion.version}`);
        } catch {
            console.log('📝 No saved version found (first run)');
        }
    }

    /**
     * Save version to file
     */
    async saveVersion(version) {
        try {
            await fs.mkdir(path.dirname(VERSION_FILE), { recursive: true });
            await fs.writeFile(VERSION_FILE, JSON.stringify(version, null, 2));
        } catch (error) {
            console.error('Error saving version:', error.message);
        }
    }

    /**
     * Get current version info
     */
    getCurrentVersion() {
        return this.currentVersion;
    }
}

// Export singleton instance
module.exports = new GameVersionTracker();
