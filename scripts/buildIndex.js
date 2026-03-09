const localWiki = require('../services/localWiki');
const vectorSearch = require('../services/vectorSearch');
const fs = require('fs').promises;
const path = require('path');

/**
 * Index Builder
 * Creates vector embeddings for all scraped wiki pages
 */

async function buildIndex() {
    console.log('🚀 Starting vector index builder...\n');

    // Check if wiki data exists
    const hasData = await localWiki.hasData();
    if (!hasData) {
        console.error('❌ No wiki data found!');
        console.log('💡 Run "node scripts/scrapeWiki.js" first to download wiki data');
        process.exit(1);
    }

    // Load index
    const index = await localWiki.loadIndex();
    console.log(`📊 Found ${index.totalPages} pages to index\n`);

    // Load all pages
    console.log('📖 Loading page content...');
    const pages = [];

    for (const pageInfo of index.pages) {
        const page = await localWiki.getPage(pageInfo.title);
        if (page) {
            pages.push(page);
        }
    }

    console.log(`✅ Loaded ${pages.length} pages\n`);

    // Create vector index
    console.log('🔨 Creating vector embeddings...');
    console.log('⏳ This may take 10-20 minutes depending on your CPU...\n');

    const indexed = await vectorSearch.indexPages(pages);

    console.log('\n' + '='.repeat(50));
    console.log('✅ Vector index created successfully!');
    console.log('='.repeat(50));
    console.log(`📊 Indexed pages: ${indexed}`);
    console.log(`📁 Database location: data/vectordb`);
    console.log('='.repeat(50));
}

// Run if executed directly
if (require.main === module) {
    buildIndex().catch(console.error);
}

module.exports = buildIndex;
