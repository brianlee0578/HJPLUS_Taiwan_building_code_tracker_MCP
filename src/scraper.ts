import axios from 'axios';
import * as cheerio from 'cheerio';
import fs from 'fs/promises';
import path from 'path';
import { LawData, Article } from './types.js';

// Buildings Ordinance (Cap. 123) on legislation.gov.hk
const LEGISLATION_URL = 'https://www.elegislation.gov.hk/cap123';
const CACHE_FILE = path.join(process.cwd(), 'data', 'hk_law_cache.json');

export async function fetchLawData(forceRefresh = false): Promise<LawData> {
  if (!forceRefresh) {
    try {
      const cacheExists = await fs.access(CACHE_FILE).then(() => true).catch(() => false);
      if (cacheExists) {
        const cacheContent = await fs.readFile(CACHE_FILE, 'utf-8');
        return JSON.parse(cacheContent);
      }
    } catch {
      // proceed to fetch
    }
  }

  const { data } = await axios.get(LEGISLATION_URL, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml',
    },
    responseType: 'text',
    timeout: 30000,
  });

  const $ = cheerio.load(data);
  const articles: Article[] = [];

  // HK law structure: each section is in a row with col-browse-content
  let currentPart = '';

  // Try multiple selectors for HK legislation site
  const container = $('.col-browse-content, .browse-content, #content');

  if (container.length === 0) {
    // Fallback: parse all <p> and <div> for section numbers
    $('p, div').each((_, el) => {
      const text = $(el).text().trim().replace(/\s+/g, ' ');
      // Match section patterns: "2.", "2A.", "Section 2", "2." at start of text
      const sectionMatch = text.match(/^(?:Section\s+)?(\d+[A-Z]?)\.\s+(.{20,})/);
      if (sectionMatch) {
        articles.push({
          chapter: currentPart || 'Main',
          articleNum: sectionMatch[1],
          content: sectionMatch[2].trim(),
        });
      }
      // Match Part headings: "Part I", "Part 1", etc.
      if (/^Part\s+[IXV\d]+/i.test(text) && text.length < 80) {
        currentPart = text;
      }
    });
  } else {
    container.find('.row, li, p').each((_, el) => {
      const $el = $(el);
      const text = $el.text().trim().replace(/\s+/g, ' ');

      // Part/Schedule heading
      if (/^(Part|Schedule|Appendix)\s+[IXV\d]+/i.test(text) && text.length < 100) {
        currentPart = text;
        return;
      }

      // Section match: "2." or "Section 2" followed by content
      const sectionMatch = text.match(/^(?:Section\s+)?(\d+[A-Z]?)\.\s*(.{20,})/);
      if (sectionMatch) {
        articles.push({
          chapter: currentPart || 'Main',
          articleNum: sectionMatch[1],
          content: sectionMatch[2].trim(),
        });
      }
    });
  }

  // Extract law name from page title
  const lawName = $('title').text().split('-')[0].split('|')[0].trim() || 'Buildings Ordinance (Cap. 123)';

  const lawData: LawData = {
    lawName,
    lastUpdated: new Date().toISOString(),
    articles,
  };

  // Ensure data directory exists
  await fs.mkdir(path.dirname(CACHE_FILE), { recursive: true });
  await fs.writeFile(CACHE_FILE, JSON.stringify(lawData, null, 2), 'utf-8');

  return lawData;
}
