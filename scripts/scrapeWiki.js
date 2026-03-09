const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');

/**
 * Warframe Wiki Scraper
 * Scrapes all pages from the Warframe wiki and stores them locally
 */

const WIKI_API = 'https://wiki.warframe.com/api.php';
const DATA_DIR = path.join(__dirname, '..', 'data', 'wiki');
const PAGES_DIR = path.join(DATA_DIR, 'pages');
const BATCH_SIZE = 50; // Process pages in batches
const DELAY_MS = 1000; // Delay between API calls to be respectful

// Categories to scrape (focus on most important content)
const CATEGORIES = [
    'Warframes',
    'Primary Weapons',
    'Secondary Weapons',
    'Melee Weapons',
    'Companions',
    'Missions',
    'Resources',
    'Mods',
    'Enemies',
    'Syndicates',
    'Quests'
];

class WikiScraper {
    constructor() {
        this.stats = {
            total: 0,
            scraped: 0,
            failed: 0,
            startTime: Date.now()
        };
    }

    /**
     * Delay execution
     */
    async delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Get all page titles from a category
     */
    async getCategoryPages(category) {
        console.log(`📂 Fetching pages from category: ${category}`);
        const pages = [];
        let continueToken = null;

        do {
            try {
                const params = {
                    action: 'query',
                    list: 'categorymembers',
                    cmtitle: `Category:${category}`,
                    cmlimit: 500,
                    format: 'json'
                };

                if (continueToken) {
                    params.cmcontinue = continueToken;
                }

                const response = await axios.get(WIKI_API, { params });
                const data = response.data;

                if (data.query && data.query.categorymembers) {
                    pages.push(...data.query.categorymembers.map(p => p.title));
                }

                continueToken = data.continue ? data.continue.cmcontinue : null;
                await this.delay(DELAY_MS);
            } catch (error) {
                console.error(`❌ Error fetching category ${category}:`, error.message);
                break;
            }
        } while (continueToken);

        console.log(`✅ Found ${pages.length} pages in ${category}`);
        return pages;
    }

    /**
     * Get page content with full text and metadata
     */
    async getPageContent(title) {
        try {
            // Get page content and info
            const response = await axios.get(WIKI_API, {
                params: {
                    action: 'query',
                    prop: 'extracts|info|categories|pageprops',
                    titles: title,
                    explaintext: true,
                    exsectionformat: 'wiki',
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

            // Get parsed HTML for tables and infoboxes
            const parseResponse = await axios.get(WIKI_API, {
                params: {
                    action: 'parse',
                    page: title,
                    prop: 'text|sections',
                    format: 'json'
                }
            });

            const sections = parseResponse.data.parse?.sections || [];
            const html = parseResponse.data.parse?.text?.['*'] || '';

            return {
                title: page.title,
                pageId: page.pageid,
                url: page.fullurl,
                extract: page.extract || '',
                categories: (page.categories || []).map(c => c.title.replace('Category:', '')),
                sections: sections.map(s => ({
                    title: s.line,
                    level: s.level,
                    index: s.index
                })),
                html: html,
                lastModified: new Date().toISOString()
            };
        } catch (error) {
            console.error(`❌ Error fetching page ${title}:`, error.message);
            return null;
        }
    }

    /**
     * Save page data to file
     */
    async savePage(pageData) {
        if (!pageData) return;

        const filename = pageData.title
            .replace(/[^a-z0-9]/gi, '_')
            .toLowerCase() + '.json';

        const filepath = path.join(PAGES_DIR, filename);

        try {
            await fs.writeFile(filepath, JSON.stringify(pageData, null, 2));
            return filepath;
        } catch (error) {
            console.error(`❌ Error saving page ${pageData.title}:`, error.message);
            return null;
        }
    }

    /**
     * Create index of all scraped pages
     */
    async createIndex(allPages) {
        const index = {
            totalPages: allPages.length,
            categories: {},
            pages: allPages.map(p => ({
                title: p.title,
                pageId: p.pageId,
                url: p.url,
                categories: p.categories,
                filename: p.title.replace(/[^a-z0-9]/gi, '_').toLowerCase() + '.json'
            })),
            lastUpdated: new Date().toISOString()
        };

        // Group by category
        allPages.forEach(page => {
            page.categories.forEach(cat => {
                if (!index.categories[cat]) {
                    index.categories[cat] = [];
                }
                index.categories[cat].push(page.title);
            });
        });

        const indexPath = path.join(DATA_DIR, 'index.json');
        await fs.writeFile(indexPath, JSON.stringify(index, null, 2));
        console.log(`📇 Created index with ${allPages.length} pages`);
    }

    /**
     * Main scraping function
     */
    async scrape() {
        console.log('🚀 Starting Warframe Wiki Scraper...\n');

        // Create directories
        await fs.mkdir(PAGES_DIR, { recursive: true });

        // Collect all page titles
        const allTitles = new Set();

        for (const category of CATEGORIES) {
            const pages = await this.getCategoryPages(category);
            pages.forEach(title => allTitles.add(title));
        }

        const uniqueTitles = Array.from(allTitles);
        this.stats.total = uniqueTitles.length;

        console.log(`\n📊 Total unique pages to scrape: ${this.stats.total}\n`);

        // Scrape pages in batches
        const allPages = [];

        for (let i = 0; i < uniqueTitles.length; i += BATCH_SIZE) {
            const batch = uniqueTitles.slice(i, i + BATCH_SIZE);
            console.log(`\n📦 Processing batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(uniqueTitles.length / BATCH_SIZE)}`);

            for (const title of batch) {
                const pageData = await this.getPageContent(title);

                if (pageData) {
                    await this.savePage(pageData);
                    allPages.push(pageData);
                    this.stats.scraped++;
                    console.log(`✅ [${this.stats.scraped}/${this.stats.total}] ${title}`);
                } else {
                    this.stats.failed++;
                    console.log(`❌ [${this.stats.scraped}/${this.stats.total}] Failed: ${title}`);
                }

                await this.delay(DELAY_MS);
            }
        }

        // Create index
        await this.createIndex(allPages);

        // Print stats
        const duration = ((Date.now() - this.stats.startTime) / 1000 / 60).toFixed(2);
        console.log('\n' + '='.repeat(50));
        console.log('📊 Scraping Complete!');
        console.log('='.repeat(50));
        console.log(`✅ Successfully scraped: ${this.stats.scraped}`);
        console.log(`❌ Failed: ${this.stats.failed}`);
        console.log(`⏱️  Duration: ${duration} minutes`);
        console.log(`📁 Data saved to: ${DATA_DIR}`);
        console.log('='.repeat(50));
    }
}

// Run scraper if executed directly
if (require.main === module) {
    const scraper = new WikiScraper();
    scraper.scrape().catch(console.error);
}

module.exports = WikiScraper;
