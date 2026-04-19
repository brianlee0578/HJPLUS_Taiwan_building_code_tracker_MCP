import { chromium, Browser, Page } from 'playwright';
import { PracticeNote } from './types.js';

export class InterpretationScraper {
  private browser: Browser | null = null;
  private baseUrl = 'https://www.bd.gov.hk';

  async init() {
    this.browser = await chromium.launch({
      headless: true,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-logging',
        '--log-level=3',
      ],
    });
  }

  async close() {
    if (this.browser) await this.browser.close();
  }

  private async getPage(): Promise<Page> {
    if (!this.browser) await this.init();

    const context = await this.browser!.newContext({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      viewport: { width: 1920, height: 1080 },
      locale: 'en-US',
    });

    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
    });

    return await context.newPage();
  }

  async search(query: string, limit: number = 5): Promise<PracticeNote[]> {
    const page = await this.getPage();
    const results: PracticeNote[] = [];

    try {
      console.error('Connecting to BD Practice Notes...');

      // Navigate to PNAP listing - all categories use same JavaScript-driven listing
      const listUrl = `${this.baseUrl}/en/resources/codes-and-references/practice-notes-and-circular-letters/index_pnap.html`;
      await page.goto(listUrl, { waitUntil: 'networkidle', timeout: 60000 });

      // Extract all PNAP links using JavaScript evaluation
      const allLinks = await page.evaluate(() => {
        const links: Array<{ text: string; href: string; title: string }> = [];
        document.querySelectorAll('a[href*="/pnap/"]').forEach(a => {
          const href = (a as HTMLAnchorElement).href;
          const text = a.textContent?.trim() || '';
          // Get parent row context
          const row = a.closest('tr, li, .item, div');
          const title = row?.querySelector('td:nth-child(2), .title')?.textContent?.trim() ||
                       row?.textContent?.replace(text, '').trim().substring(0, 100) || '';
          links.push({ text, href, title });
        });
        return links;
      });

      console.error(`Found ${allLinks.length} total PNAP links on page`);

      // Filter by query if provided
      const queryLower = query.toLowerCase();
      const filteredLinks = query && query !== '*'
        ? allLinks.filter(l => l.text.toLowerCase().includes(queryLower) ||
                             l.title.toLowerCase().includes(queryLower))
        : allLinks;

      // Extract metadata and build results
      for (const link of filteredLinks.slice(0, limit)) {
        // Parse PNAP number from text (e.g., "ADM-1" -> "ADM-001")
        const pnapMatch = link.text.match(/(ADM|PNAP|PNRC==============================]|PNBI)[-\s]*(\d+)/i);
        const refNo = pnapMatch ? `${pnapMatch[1].toUpperCase()}-${pnapMatch[2].padStart(3, '0')}` : link.text;

        // Try to get date from the row
        const dateMatch = link.title.match(/\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}/i) ||
                         link.title.match(/\d{4}-\d{2}-\d{2}/);

        results.push({
          title: link.title || link.text,
          refNo: refNo,
          date: dateMatch ? dateMatch[0] : '',
          summary: link.title.substring(0, 300),
          url: link.href,
        });
      }

      // If no PNAP links found, try site-wide search via JavaScript
      if (allLinks.length === 0) {
        console.error('No links found via DOM, trying JavaScript search...');

        // Try searching through the page's JavaScript data
        const jsSearch = await page.evaluate((searchQuery: string) => {
          // Look for any JavaScript objects containing PNAP data
          const results: string[] = [];
          const searchLower = searchQuery.toLowerCase();

          // Check page text content
          const bodyText = document.body.textContent || '';
          const lines = bodyText.split('\n').filter(line =>
            line.toLowerCase().includes(searchLower) &&
            (line.includes('PNAP') || line.includes('ADM') || line.includes('PNRC'))
          );
          results.push(...lines.slice(0, 10));

          return results;
        }, query);

        console.error(`JavaScript search found ${jsSearch.length} matches`);
      }

      console.error(`Returning ${results.length} practice notes`);
      return results;

    } catch (error) {
      console.error('Scraping Error:', error);
      return [];
    } finally {
      await page.close();
    }
  }

  async getDetail(url: string): Promise<string> {
    const page = await this.getPage();
    try {
      // Handle PDF URLs - BD stores practice notes as PDFs
      if (url.endsWith('.pdf')) {
        // For PDFs, we can't extract text easily without a PDF parser
        // Return a message indicating the PDF URL
        return `This practice note is available as a PDF document:\n${url}\n\nPDF content cannot be extracted directly. Please download the PDF to view its contents.`;
      }

      await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });

      const content = await page.evaluate(() => {
        const main = document.querySelector('.content, .article-content, #main-content, article, main, .container');
        return main?.textContent?.trim() || document.body.textContent?.trim() || 'No content found';
      });

      return content.replace(/\s+/g, ' ').substring(0, 3000);
    } catch (error) {
      return `Failed to read: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      await page.close();
    }
  }
}
