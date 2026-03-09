const cheerio = require('cheerio');

/**
 * Crafting Data Parser
 * Extracts crafting requirements and resource information from wiki HTML
 */

class CraftingParser {
    /**
     * Parse crafting requirements from wiki HTML
     * @param {string} html - Wiki page HTML
     * @returns {Object} Crafting data
     */
    parseCraftingData(html) {
        if (!html) return null;

        const $ = cheerio.load(html);
        const craftingData = {
            components: [],
            resources: [],
            buildTime: null,
            componentBlueprints: []
        };

        // Find the foundry table
        const foundryTable = $('.foundrytable');
        if (foundryTable.length === 0) return null;

        let isMainBlueprint = true;
        let currentComponent = null;

        // Process each row in the foundry table
        foundryTable.find('tr').each((i, row) => {
            const $row = $(row);

            // Skip header rows
            if ($row.find('th').length > 0) return;

            // Check for component blueprint headers
            const headerCell = $row.find('td[colspan="6"]');
            if (headerCell.length > 0) {
                const headerText = headerCell.text().trim();

                // Check if this is a component blueprint section
                if (headerText.includes('Neuroptics') || headerText.includes('Chassis') || headerText.includes('Systems')) {
                    isMainBlueprint = false;
                    currentComponent = {
                        name: headerText,
                        resources: [],
                        buildTime: null
                    };
                    craftingData.componentBlueprints.push(currentComponent);
                }
                return;
            }

            // Extract resources from cells with icons
            const cells = $row.find('td[rowspan="2"]');
            cells.each((j, cell) => {
                const $cell = $(cell);
                const tooltip = $cell.find('.tooltip');

                if (tooltip.length > 0) {
                    const resourceName = tooltip.attr('data-param-name') || tooltip.find('a').attr('title') || '';
                    const text = $cell.text().trim();
                    // Match numbers at start OR end of text (some wikis have "2 Resource", others have "Resource2")
                    const match = text.match(/^(\d+[\d,]*)/) || text.match(/(\d+[\d,]*)$/);
                    const quantity = match ? parseInt(match[1].replace(/,/g, '')) : null;

                    if (resourceName && quantity && resourceName !== 'Platinum' && resourceName !== 'Credits') {
                        const resource = { name: resourceName, quantity };

                        if (isMainBlueprint) {
                            // Categorize for main blueprint
                            if (resourceName.includes('Neuroptics') || resourceName.includes('Chassis') || resourceName.includes('Systems')) {
                                craftingData.components.push(resource);
                            } else {
                                craftingData.resources.push(resource);
                            }
                        } else if (currentComponent) {
                            // Add to current component
                            currentComponent.resources.push(resource);
                        }
                    }
                }
            });

            // Also check for cells without rowspan (some wikis use different formats)
            if (cells.length === 0 && !isMainBlueprint && currentComponent) {
                const allCells = $row.find('td');
                allCells.each((j, cell) => {
                    const $cell = $(cell);
                    const tooltip = $cell.find('.tooltip');

                    if (tooltip.length > 0) {
                        const resourceName = tooltip.attr('data-param-name') || tooltip.find('a').attr('title') || '';
                        const text = $cell.text().trim();
                        const match = text.match(/^(\d+[\d,]*)/);
                        const quantity = match ? parseInt(match[1].replace(/,/g, '')) : null;

                        if (resourceName && quantity && resourceName !== 'Platinum' && resourceName !== 'Credits') {
                            currentComponent.resources.push({ name: resourceName, quantity });
                        }
                    }
                });
            }

            // Extract build time
            const timeCell = $row.find('td').filter((i, el) => $(el).text().includes('Time:'));
            if (timeCell.length > 0) {
                const text = timeCell.text();
                const timeMatch = text.match(/Time:\s*(\d+)\s*(Day|Hour|Minute)/i);
                if (timeMatch) {
                    const buildTime = `${timeMatch[1]} ${timeMatch[2]}(s)`;
                    if (isMainBlueprint) {
                        craftingData.buildTime = buildTime;
                    } else if (currentComponent) {
                        currentComponent.buildTime = buildTime;
                    }
                }
            }
        });

        // Filter out empty component blueprints
        craftingData.componentBlueprints = craftingData.componentBlueprints.filter(c => c.resources.length > 0);

        return (craftingData.resources.length > 0 || craftingData.components.length > 0 || craftingData.componentBlueprints.length > 0) ? craftingData : null;
    }

    /**
     * Format crafting data for AI prompt
     * @param {Object} craftingData - Parsed crafting data
     * @returns {string} Formatted text
     */
    formatCraftingData(craftingData) {
        if (!craftingData) return '';

        let output = '\n**CRAFTING REQUIREMENTS:**\n\n';

        // Main blueprint
        if (craftingData.components.length > 0 || craftingData.resources.length > 0) {
            output += '**Main Blueprint:**\n';

            if (craftingData.components.length > 0) {
                output += '- Components:\n';
                craftingData.components.forEach(comp => {
                    output += `  - ${comp.name} x${comp.quantity}\n`;
                });
            }

            if (craftingData.resources.length > 0) {
                output += '- Resources:\n';
                craftingData.resources.forEach(res => {
                    output += `  - ${res.name} x${res.quantity}\n`;
                });
            }

            if (craftingData.buildTime) {
                output += `- Build Time: ${craftingData.buildTime}\n`;
            }
        }

        // Component blueprints
        if (craftingData.componentBlueprints && craftingData.componentBlueprints.length > 0) {
            output += '\n**Component Blueprints:**\n\n';
            craftingData.componentBlueprints.forEach(comp => {
                output += `**${comp.name}:**\n`;
                comp.resources.forEach(res => {
                    output += `- ${res.name}: ${res.quantity.toLocaleString()}\n`;
                });
                if (comp.buildTime) {
                    output += `- Build Time: ${comp.buildTime}\n`;
                }
                output += '\n';
            });
        }

        return output;
    }

    /**
     * Extract resource farming locations from acquisition tables
     * @param {string} html - Wiki page HTML
     * @returns {Array} Farming locations
     */
    parseFarmingLocations(html) {
        if (!html) return [];

        const $ = cheerio.load(html);
        const locations = [];

        // Find acquisition tables
        $('.acquisition-table tbody tr').each((i, row) => {
            if (i === 0) return; // Skip header

            const $row = $(row);
            const cells = $row.find('td');

            if (cells.length >= 2) {
                const item = $(cells[0]).text().trim();
                const source = $(cells[1]).text().trim();
                const chance = cells.length >= 3 ? $(cells[2]).text().trim() : '';

                if (source && !source.includes('Market Price') && !source.includes('Blueprint Price')) {
                    locations.push({
                        item,
                        source,
                        chance
                    });
                }
            }
        });

        // Fallback: If no tables are found, look for text under "Acquisition" or "Drop" headers 
        // which is common for generic resources like Pathos Clamps, Rune Marrow, etc.
        if (locations.length === 0) {
            let isAcquisition = false;

            $('h2, h3, p, ul').each((i, el) => {
                const tagName = el.name;
                const text = $(el).text().trim();

                if (tagName === 'h2' || tagName === 'h3') {
                    const lowerText = text.toLowerCase();
                    if (lowerText.includes('acquisition') || lowerText.includes('drop') || lowerText.includes('gather')) {
                        isAcquisition = true;
                    } else if (text.length > 0 && !lowerText.includes('edit')) {
                        // We hit a new section
                        isAcquisition = false;
                    }
                } else if (isAcquisition && text.length > 0 && !text.toLowerCase().includes('edit')) {
                    // It's a paragraph or list item under acquisition
                    // Split sentences or list items roughly
                    const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z])/);
                    sentences.forEach(sentence => {
                        if (sentence && sentence.length > 5) {
                            locations.push({
                                item: 'Various', // Generic term since it's the article's main topic
                                source: sentence,
                                chance: ''
                            });
                        }
                    });
                }
            });
        }

        return locations;
    }

    /**
     * Format farming locations for AI prompt
     * @param {Array} locations - Farming locations
     * @returns {string} Formatted text
     */
    formatFarmingLocations(locations) {
        if (!locations || locations.length === 0) return '';

        let output = '\n**FARMING LOCATIONS:**\n\n';

        // Group by item type
        const grouped = {};
        locations.forEach(loc => {
            if (!grouped[loc.item]) {
                grouped[loc.item] = [];
            }
            grouped[loc.item].push(loc);
        });

        Object.keys(grouped).forEach(item => {
            output += `**${item}:**\n`;

            // Group by bounty level to reduce repetition
            const bySource = {};
            grouped[item].forEach(loc => {
                // Extract bounty level (e.g., "Fortuna Bounty Lvl 20-40")
                const sourceMatch = loc.source.match(/^(.*?Bounty.*?Lvl \d+-\d+)/);
                const baseSource = sourceMatch ? sourceMatch[1] : loc.source;

                if (!bySource[baseSource]) {
                    bySource[baseSource] = [];
                }
                bySource[baseSource].push(loc);
            });

            Object.keys(bySource).forEach(baseSource => {
                const locs = bySource[baseSource];
                if (locs.length > 1) {
                    // Group multiple rotations together
                    output += `- ${baseSource}:\n`;
                    locs.forEach(loc => {
                        const rotation = loc.source.replace(baseSource, '').trim();
                        if (rotation) {
                            output += `  - ${rotation}`;
                        }
                        if (loc.chance) {
                            output += ` (${loc.chance})`;
                        }
                        output += '\n';
                    });
                } else {
                    // Single location
                    output += `- ${locs[0].source}`;
                    if (locs[0].chance) {
                        output += ` (${locs[0].chance})`;
                    }
                    output += '\n';
                }
            });
            output += '\n';
        });

        return output;
    }
}

module.exports = new CraftingParser();
