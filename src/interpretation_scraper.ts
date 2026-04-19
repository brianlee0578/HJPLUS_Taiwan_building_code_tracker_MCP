import { chromium, Browser, Page } from "playwright";
import { PracticeNote } from "./types.js";

export class InterpretationScraper {
  private browser: Browser | null = null;

  // BD Practice Notes and Circular Letters
  private baseUrl = "https://www.bd.gov.hk";

  async init() {
    this.browser = await chromium.launch({
      headless: true,
      args: [
        "--disable-blink-features=AutomationControlled",
        "--disable-logging",
        "--log-level=3",
      ],
    });
  }

  async close() {
    if (this.browser) await this.browser.close();
  }

  private async getPage(): Promise<Page> {
    if (!this.browser) await this.init();

    const context = await this.browser!.newContext({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
      locale: "en-US",
      timezoneId: "Asia/Hong_Kong",
    });

    // Bypass webdriver detection
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => false });
    });

    return await context.newPage();
  }

  async search(query: string, limit: number = 5): Promise<PracticeNote[]> {
    const page = await this.getPage();
    try {
      console.error("Connecting to BD Practice Notes...");

      // Navigate to practice notes listing
      const listUrl = `${this.baseUrl}/en/resources/codes-and-references/practice-notes-and-circular-letters/index.html`;
      await page.goto(listUrl, {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await page.waitForTimeout(3000);

      // Try to find search/filter functionality
      const searchInput = page
        .locator(
          'input[type="search"], input[placeholder*="Search"], input[type="text"]',
        )
        .first();
      const results: PracticeNote[] = [];

      if ((await searchInput.count()) > 0) {
        // Use search if available
        await searchInput.click();
        await page.keyboard.type(query, { delay: 100 });
        await page.keyboard.press("Enter");
        await page.waitForTimeout(3000);
      }

      // Parse results from page
      const items = await page.evaluate(() => {
        const items: any[] = [];
        // Look for PNAP/PNRC links
        const links = Array.from(document.querySelectorAll("a")).filter(
          (a) =>
            a.href.includes("PNAP") ||
            a.href.includes("PNRC") ||
            a.href.includes("JPN") ||
            a.href.includes("PNBI"),
        );

        links.forEach((link) => {
          const row = link.closest("tr, li, .item, .record");
          items.push({
            title: link.textContent?.trim() || "Untitled",
            url: link.href,
            text: (row?.textContent || link.textContent || "")
              .replace(/\s+/g, " ")
              .trim(),
          });
        });
        return items;
      });

      // Parse and filter results
      for (const item of items) {
        if (results.length >= limit) break;

        // Extract reference number
        const refMatch =
          item.title.match(/(PNAP|PNRC|JPN|PNBI|Circular)\s*[\d]+/i) ||
          item.text.match(/(PNAP|PNRC|JPN|PNBI|Circular)\s*[\d]+/i);

        // Extract date
        const dateMatch =
          item.text.match(
            /\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}/i,
          ) || item.text.match(/\d{4}-\d{2}-\d{2}/);

        results.push({
          title: item.title.substring(0, 200),
          refNo: refMatch ? refMatch[0] : "See link",
          date: dateMatch ? dateMatch[0] : "",
          summary: item.text.substring(0, 300),
          url: item.url.startsWith("http")
            ? item.url
            : `${this.baseUrl}${item.url}`,
        });
      }

      // If no results from listing page, try site search
      if (results.length === 0) {
        await page.goto(`${this.baseUrl}/en/index.html`, {
          waitUntil: "domcontentloaded",
          timeout: 30000,
        });
        const siteSearch = page
          .locator('input[type="search"], input[name="q"], input#search')
          .first();

        if ((await siteSearch.count()) > 0) {
          await siteSearch.fill(query);
          await page.keyboard.press("Enter");
          await page.waitForTimeout(5000);

          const searchResults = await page.evaluate(() => {
            const items: any[] = [];
            document
              .querySelectorAll('a[href*="PNAP"], a[href*="PNRC"]')
              .forEach((a: Element) => {
                const anchor = a as HTMLAnchorElement;
                items.push({
                  title: anchor.textContent?.trim() || "",
                  url: anchor.href,
                  text:
                    anchor.closest("td, li, .result")?.textContent ||
                    anchor.textContent ||
                    "",
                });
              });
            return items;
          });

          for (const item of searchResults) {
            if (results.length >= limit) break;
            const refMatch = item.text.match(
              /(PNAP|PNRCBQUMJNI|PNBI|Circular)\s*[\d]+/i,
            );
            results.push({
              title:
                item.title.substring(0, 200) || item.text.substring(0, 100),
              refNo: refMatch ? refMatch[0] : "See link",
              date: "",
              summary: item.text.substring(0, 300),
              url: item.url,
            });
          }
        }
      }

      console.error(`Found ${results.length} practice notes.`);
      return results;
    } catch (error) {
      console.error("Scraping Error:", error);
      await page.screenshot({ path: "bd_error.png" });
      return [];
    } finally {
      await page.close();
    }
  }

  async getDetail(url: string): Promise<string> {
    const page = await this.getPage();
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForTimeout(2000);

      const content = await page.evaluate(() => {
        const target = document.querySelector(
          ".content, .article-content, #main-content, article, main",
        );
        return (
          target?.textContent?.trim() ||
          document.body.textContent?.trim() ||
          "Unable to read content"
        );
      });

      return content.replace(/\s+/g, " ").substring(0, 2000);
    } catch (error) {
      return `Failed to read detail: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      await page.close();
    }
  }
}
