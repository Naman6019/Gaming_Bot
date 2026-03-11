const { pipeline } = require('@xenova/transformers');
const fs = require('fs').promises;
const fss = require('fs');
const path = require('path');

/**
 * Vector Search Service
 * Flat-file JSON vector store with cosine similarity.
 * Replaces LanceDB which has compatibility issues on Windows.
 */

const DATA_DIR = path.join(__dirname, '..', 'data');
const VECTOR_INDEX_PATH = path.join(DATA_DIR, 'vectordb', 'index.json');

class VectorSearch {
    constructor() {
        this.embedder = null;
        this.index = null; // Array of { title, url, categories, vector }
    }

    // ── Embedding ─────────────────────────────────────────────────────────────

    async initEmbedder() {
        if (this.embedder) return;
        console.log('🔧 Loading embedding model...');
        this.embedder = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
        console.log('✅ Embedding model loaded');
    }

    async generateEmbedding(text) {
        await this.initEmbedder();
        const truncated = text.substring(0, 2000);
        const output = await this.embedder(truncated, { pooling: 'mean', normalize: true });
        return Array.from(output.data); // plain float array is fine for JSON
    }

    // ── Index building ────────────────────────────────────────────────────────

    /**
     * Index wiki pages — saves embeddings to a flat JSON file.
     * @param {Array} pages - Array of page objects with title, extract, url, categories
     * @param {number} batchSize - Pages to process before logging progress
     */
    async indexPages(pages, batchSize = 100) {
        await this.initEmbedder();

        // Ensure output dir exists
        await fs.mkdir(path.dirname(VECTOR_INDEX_PATH), { recursive: true });

        console.log(`🔨 Indexing ${pages.length} pages...`);

        const index = [];
        let indexed = 0;
        let errors = 0;

        for (const page of pages) {
            if (!page || !page.title || !page.extract) {
                continue; // skip pages with no content
            }

            try {
                const searchText = `${page.title}\n\n${page.extract}`;
                const vector = await this.generateEmbedding(searchText);

                index.push({
                    title: page.title,
                    url: page.url || '',
                    text: page.extract.substring(0, 1000),
                    categories: (page.categories || []).join(', '),
                    vector
                });

                indexed++;
                if (indexed % batchSize === 0) {
                    process.stdout.write(`\r📊 Indexed ${indexed}/${pages.length} pages`);

                    // Save incrementally every batchSize pages so progress is not lost on crash
                    await this._saveIndex(index);
                }
            } catch (err) {
                errors++;
                if (errors > 50) {
                    console.error('\n❌ Too many errors, stopping');
                    throw err;
                }
            }
        }

        // Final save
        await this._saveIndex(index);
        this.index = index;

        console.log(`\n\n✅ Successfully indexed ${indexed} pages (${errors} errors)`);
        return indexed;
    }

    async _saveIndex(index) {
        await fs.writeFile(VECTOR_INDEX_PATH, JSON.stringify(index), 'utf-8');
    }

    // ── Search ────────────────────────────────────────────────────────────────

    /**
     * Cosine similarity search over the flat index.
     */
    async search(query, limit = 5) {
        await this._loadIndex();
        if (!this.index || this.index.length === 0) {
            console.log('⚠️  Vector index not loaded');
            return [];
        }

        const queryVec = await this.generateEmbedding(query);

        const scored = this.index.map(entry => {
            let score = cosineSimilarity(queryVec, entry.vector);

            // Boost scores based on text matching to prioritize exact or close title matches
            const lowerTitle = entry.title.toLowerCase();
            const lowerQuery = query.toLowerCase();

            if (lowerTitle === lowerQuery) {
                score += 0.5; // Significant boost for exact match
            } else if (lowerTitle === lowerQuery + ' (warframe)') {
                score += 0.4; // Boost for disambiguated warframe names
            } else if (lowerTitle.startsWith(lowerQuery + ' ')) {
                score += 0.2; // Minor boost for prefix match
            } else if (lowerTitle.includes(lowerQuery)) {
                score += 0.1; // Slight boost for substring match
            }

            return {
                title: entry.title,
                url: entry.url,
                text: entry.text,
                categories: entry.categories,
                score
            };
        });

        scored.sort((a, b) => b.score - a.score);
        return scored.slice(0, limit);
    }

    async _loadIndex() {
        if (this.index) return; // already loaded
        try {
            const raw = await fs.readFile(VECTOR_INDEX_PATH, 'utf-8');
            this.index = JSON.parse(raw);
            console.log(`✅ Loaded vector index: ${this.index.length} entries`);
        } catch {
            this.index = null;
        }
    }

    // ── Status ────────────────────────────────────────────────────────────────

    async hasVectorDB() {
        try {
            await fs.access(VECTOR_INDEX_PATH);
            await this._loadIndex();
            return this.index !== null && this.index.length > 0;
        } catch {
            return false;
        }
    }

    // Kept for compatibility with scripts that call initDatabase
    async initDatabase() { }
}

// ── Utility ───────────────────────────────────────────────────────────────────

function cosineSimilarity(a, b) {
    let dot = 0, normA = 0, normB = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

module.exports = new VectorSearch();
