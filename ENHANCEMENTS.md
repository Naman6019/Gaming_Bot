# Enhancement Tasks - Phase 2 & 3

## Phase 1: Response Formatting ✅
- [x] Add markdown formatting support to frontend
- [x] Update CSS for styled content  
- [x] Update AI prompts to generate formatted responses
- [x] Test formatted responses

## Phase 2: Wiki Scraping & Local Storage
- [x] Create bulk wiki scraper script
- [/] Scrape all Warframe pages (running: 67/4170 complete)
- [x] Store in structured JSON format
- [x] Create searchable index
- [x] Create local wiki service
- [x] Update AI service to use local data

## Phase 3: RAG Implementation
- [x] Add vector database dependencies
- [x] Create vector search service
- [x] Create index builder script
- [ ] Generate embeddings for pages (run after scraping completes)
- [x] Implement semantic search
- [x] Update AI service for RAG with multi-page context
- [x] Handle structured data from multiple sources
- [ ] Test RAG responses

## Next Steps
1. Wait for wiki scraper to complete (~2-3 hours remaining)
2. Install dependencies: `npm install`
3. Build vector index: `node scripts/buildIndex.js`
4. Test improved responses

