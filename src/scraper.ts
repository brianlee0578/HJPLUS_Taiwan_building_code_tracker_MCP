import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { LawData, Article } from "./types.js";

const LEGISLATION_URL = "https://www.elegislation.gov.hk/hk/cap123";
const CACHE_FILE = path.join(process.cwd(), "data", "hk_law_cache.json");

function bbBrowserFetch(url: string): string {
  const tmpFile = `/tmp/bb_fetch_${Date.now()}.txt`;
  try {
    execSync(`bb-browser fetch "${url}" > "${tmpFile}" 2>&1`, {
      encoding: "utf-8",
      timeout: 120000,
    });
    return fs.readFileSync(tmpFile, "utf-8");
  } catch (error) {
    throw new Error(`bb-browser fetch failed for ${url}: ${error}`);
  } finally {
    try {
      fs.unlinkSync(tmpFile);
    } catch {}
  }
}

function extractVlisHash(html: string): string | null {
  const match = html.match(/src="\/vlisscript\?[^"]*hash=([^"&]+)/);
  return match ? match[1] : null;
}

interface Provision {
  PROV_TYPE: string;
  f: string;
  PROV_TITLE: string;
  _f: string;
}

function parseProvisions(jsContent: string): Provision[] {
  const match = jsContent.match(/var provisions=\[(.+)\];/s);
  if (!match) {
    throw new Error("Could not find provisions array in vlisscript");
  }

  const arrayContent = match[1];

  // Use Function constructor to safely evaluate the JavaScript array
  // This handles dates and other complex values correctly
  const safeEval = new Function(`return [${arrayContent}]`);
  const rawProvisions = safeEval();

  return rawProvisions.map((p: Record<string, unknown>) => ({
    PROV_TYPE: String(p.PROV_TYPE || ""),
    f: String(p.f || ""),
    PROV_TITLE: String(p.PROV_TITLE || ""),
    _f: p._f ? String(p._f) : undefined,
  }));
}

export function fetchLawData(forceRefresh = false): LawData {
  if (!forceRefresh) {
    try {
      if (fs.existsSync(CACHE_FILE)) {
        const cacheContent = fs.readFileSync(CACHE_FILE, "utf-8");
        return JSON.parse(cacheContent);
      }
    } catch {
      // proceed to fetch
    }
  }

  console.error(
    "Fetching Buildings Ordinance (Cap. 123) from legislation.gov.hk...",
  );

  const mainPageHtml = bbBrowserFetch(LEGISLATION_URL);
  const hash = extractVlisHash(mainPageHtml);

  if (!hash) {
    throw new Error("Could not extract vlisscript hash from page");
  }

  console.error(`Found vlisscript hash: ${hash}`);

  const vlisscriptUrl = `https://www.elegislation.gov.hk/vlisscript?skipHSC=true&hash=${hash}&_os=1`;
  const vlisscriptContent = bbBrowserFetch(vlisscriptUrl);

  const provisions = parseProvisions(vlisscriptContent);
  console.error(`Found ${provisions.length} provisions`);

  const articles: Article[] = [];
  let currentPart = "Main";

  for (const prov of provisions) {
    if (prov.PROV_TYPE === "P") {
      currentPart = `Part ${prov._f || prov.f}`;
      continue;
    }

    if (prov.PROV_TYPE === "S" && prov._f) {
      articles.push({
        chapter: currentPart,
        articleNum: prov._f,
        content: prov.PROV_TITLE,
      });
    }
  }

  const lawData: LawData = {
    lawName: "Buildings Ordinance (Cap. 123)",
    lastUpdated: new Date().toISOString(),
    articles,
  };

  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(lawData, null, 2), "utf-8");

  console.error(`Cached ${articles.length} articles to ${CACHE_FILE}`);

  return lawData;
}
