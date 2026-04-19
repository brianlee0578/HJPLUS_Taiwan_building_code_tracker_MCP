import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { LawData, Article } from "./types.js";

const LEGISLATION_URL_EN = "https://www.elegislation.gov.hk/hk/cap123";
const LEGISLATION_URL_ZH =
  "https://www.elegislation.gov.hk/hk/cap123!en-zh-Hant-HK?xpid=ID_1438402640967_001";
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

interface RawProvision {
  PROV_TYPE: string;
  PROV_TITLE: string;
  BILINGUAL_TITLE: string;
  _f: string;
  _g: string;
}

function parseProvisions(jsContent: string): RawProvision[] {
  const match = jsContent.match(/var provisions=\[(.+)\];/s);
  if (!match) {
    throw new Error("Could not find provisions array in vlisscript");
  }

  const arrayContent = match[1];
  const safeEval = new Function(`return [${arrayContent}]`);
  const rawProvisions = safeEval();

  return rawProvisions.map((p: Record<string, unknown>) => ({
    PROV_TYPE: String(p.PROV_TYPE || ""),
    PROV_TITLE: String(p.PROV_TITLE || ""),
    BILINGUAL_TITLE: p.BILINGUAL_TITLE ? String(p.BILINGUAL_TITLE) : "",
    _f: p._f ? String(p._f) : "",
    _g: p._g ? String(p._g) : "",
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
    "Fetching Buildings Ordinance (Cap. 123) EN + ZH from legislation.gov.hk...",
  );

  // Fetch EN version
  const enPageHtml = bbBrowserFetch(LEGISLATION_URL_EN);
  const enHash = extractVlisHash(enPageHtml);
  if (!enHash) {
    throw new Error("Could not extract vlisscript hash from EN page");
  }
  console.error(`EN vlisscript hash: ${enHash}`);
  const enVlisUrl = `https://www.elegislation.gov.hk/vlisscript?skipHSC=true&hash=${enHash}&_os=1`;
  const enContent = bbBrowserFetch(enVlisUrl);
  const enProvisions = parseProvisions(enContent);

  // Fetch ZH version
  const zhPageHtml = bbBrowserFetch(LEGISLATION_URL_ZH);
  const zhHash = extractVlisHash(zhPageHtml);
  if (!zhHash) {
    throw new Error("Could not extract vlisscript hash from ZH page");
  }
  console.error(`ZH vlisscript hash: ${zhHash}`);
  const zhVlisUrl = `https://www.elegislation.gov.hk/vlisscript?skipHSC=true&hash=${zhHash}&_os=1`;
  const zhContent = bbBrowserFetch(zhVlisUrl);
  const zhProvisions = parseProvisions(zhContent);

  console.error(
    `Found ${enProvisions.length} EN provisions, ${zhProvisions.length} ZH provisions`,
  );

  // Build ZH lookup by _f (section number)
  const zhBySection: Record<string, { title: string; chapter: string }> = {};
  let zhCurrentChapter = "";

  for (const prov of zhProvisions) {
    if (prov.PROV_TYPE === "P") {
      zhCurrentChapter = prov.BILINGUAL_TITLE || prov.PROV_TITLE;
      continue;
    }
    if (prov.PROV_TYPE === "S" && prov._f) {
      zhBySection[prov._f] = {
        title: prov.BILINGUAL_TITLE || "",
        chapter: zhCurrentChapter,
      };
    }
  }

  // Build articles with both EN and ZH
  const articles: Article[] = [];
  let enCurrentChapter = "";

  for (const prov of enProvisions) {
    if (prov.PROV_TYPE === "P") {
      enCurrentChapter = prov.PROV_TITLE;
      continue;
    }

    if (prov.PROV_TYPE === "S" && prov._f) {
      const zh = zhBySection[prov._f] || {};
      articles.push({
        chapter: enCurrentChapter,
        chapterZh: zh.chapter || prov._g, // _g has Chinese ref like 第1條 if no chapter found
        articleNum: prov._f,
        content: prov.PROV_TITLE,
        contentZh: zh.title || prov._g,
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

  console.error(
    `Cached ${articles.length} bilingual articles to ${CACHE_FILE}`,
  );

  return lawData;
}
