# HK Building Code Tracker MCP — Code Trace & Architecture Documentation

**Generated**: 2026-04-19
**Repo**: `/Users/leebrian/Documents/GitHub/HJPLUS_Taiwan_building_code_tracker_MCP`
**Source files**: `src/index.ts`, `src/scraper.ts`, `src/search.ts`, `src/interpretation_scraper.ts`, `src/types.ts`, `src/test.ts`

---

## Table of Contents

1. [System Overview](#1-system-overview)
2. [Problem Frame Classification](#2-problem-frame-classification)
3. [Architecture Layers](#3-architecture-layers)
4. [Full Call Graph](#4-full-call-graph)
5. [Data Flow](#5-data-flow)
6. [State Machine](#6-state-machine)
7. [Validation & Error Branches](#7-validation--error-branches)
8. [Module-by-Module Analysis](#8-module-by-module-analysis)
9. [Pseudocode — Complete Program](#9-pseudocode--complete-program)
10. [Testing Strategy](#10-testing-strategy)
11. [Cache Architecture](#11-cache-architecture)

---

## 1. System Overview

**Purpose**: MCP server that provides AI assistants tools to search Hong Kong Building Ordinance (Cap. 123) articles and Buildings Department Practice Notes / Circular Letters.

**Technology Stack**:
| Layer | Technology |
|-------|-----------|
| Runtime | Node.js + TypeScript (`tsx`) |
| MCP Framework | `@modelcontextprotocol/sdk ^1.27.1` |
| Transport | `StdioServerTransport` (stdio stdin/stdout) |
| HTTP Fetch | `bb-browser` CLI (scraper.ts), `axios` (implicit via bb-browser) |
| Web Scraping | `playwright ^1.58.2` (interpretation_scraper.ts) |
| Validation | `zod ^4.3.6` |
| HTML Parsing | `cheerio ^1.2.0` |

**Three MCP Tools**:
| Tool | Purpose |
|------|---------|
| `search_hk_building_code` | Full-text search Buildings Ordinance articles |
| `search_hk_practice_notes` | Search BD Practice Notes (PNAP/PNRC/PNBI/ADM) |
| `refresh_hk_data` | Force refresh law cache from legislation.gov.hk |

**Two MCP Prompts**:
| Prompt | Purpose |
|--------|---------|
| `analyze-building-case` | Step-by-step legality analysis workflow |
| `track-practice-notes` | Deep-dive PN research workflow |

---

## 2. Problem Frame Classification

Per the **analyze-frame** framework, the system is decomposed into three frames:

### 2.1 `search_hk_building_code` — IDF (Information Display Frame)

- **Operator**: AI Assistant / LLM
- **Machine**: HKBuildingCodeServer + searchLaw()
- **Controlled Domain**: Buildings Ordinance (Cap. 123) cache
- **Intent**: "When the Operator queries the Machine shall return matching Building Ordinance articles"
- **CQRS role**: Query Side (pure read, no domain state mutation)

### 2.2 `search_hk_practice_notes` — IDF (Information Display Frame)

- **Operator**: AI Assistant / LLM
- **Machine**: InterpretationScraper (Playwright)
- **Controlled Domain**: BD website (www.bd.gov.hk)
- **Intent**: "When the Operator queries the Machine shall return matching Practice Note metadata from BD website"
- **CQRS role**: Query Side (scrapes live web data)

### 2.3 `refresh_hk_data` — CBF (Commanded Behavior Frame)

- **Operator**: AI Assistant / LLM
- **Machine**: HKBuildingCodeServer + fetchLawData(force=true)
- **Controlled Domain**: data/hk_law_cache.json
- **Intent**: "When the Operator commands refresh the Machine shall re-fetch and overwrite the local cache"
- **CQRS role**: Command Side (state-changing)

---

## 3. Architecture Layers

```
┌─────────────────────────────────────────────────────┐
│  MCP Transport Layer (StdioServerTransport)           │
│  stdin/stdout JSON-RPC protocol                      │
└──────────────────────┬────────────────────────────────┘
                       │ JSON-RPC requests/responses
┌──────────────────────▼────────────────────────────────┐
│  MCP Server (HKBuildingCodeServer)                     │
│  - Tool registration & dispatch                        │
│  - Prompt registration & dispatch                      │
│  - Zod validation                                      │
│  - Error normalization                                  │
│  - SIGINT lifecycle management                          │
└──────────┬──────────────────────┬─────────────────────┘
           │                      │
┌──────────▼──────────┐ ┌────────▼────────────────────┐
│  Application Layer   │ │  Application Layer           │
│  fetchLawData()     │ │  InterpretationScraper       │
│  (scraper.ts)       │ │  (interpretation_scraper.ts) │
│                      │ │                              │
│  - bb-browser fetch  │ │  - Playwright browser        │
│  - Hash extraction   │ │  - DOM query/evaluate        │
│  - JS provision parse│ │  - Link metadata parsing      │
│  - JSON file cache   │ │  - JSON file cache           │
└──────────┬───────────┘ └──────────────┬───────────────┘
           │                              │
┌──────────▼──────────────────────────────▼──────────────┐
│  Domain Layer (types.ts)                                │
│  - Article, LawData, SearchResult, PracticeNote types  │
└─────────────────────────────────────────────────────────┘
           │
┌──────────▼──────────────────────────────────────────────┐
│  Search Layer (search.ts)                              │
│  - searchLaw() pure function                           │
│  - Keyword scoring algorithm                            │
└─────────────────────────────────────────────────────────┘
```

---

## 4. Full Call Graph

```
HKBuildingCodeServer.run()
│
├── constructor()
│   ├── new InterpretationScraper()
│   ├── new Server({ name, version }, { capabilities })
│   ├── setupToolHandlers()
│   │   ├── setRequestHandler(ListToolsRequestSchema, ...)
│   │   └── setRequestHandler(CallToolRequestSchema, ...)
│   ├── setupPromptHandlers()
│   │   ├── setRequestHandler(ListPromptsRequestSchema, ...)
│   │   └── setRequestHandler(GetPromptRequestSchema, ...)
│   ├── server.onerror = (error) => console.error(...)
│   └── process.on('SIGINT', async () => { close(); exit(0); })
│
├── server.connect(transport)
│   └── "HK Building Code Tracker MCP server running on stdio"
│
└── [Request dispatch — 4 handler types]

═══════════════════════════════════════════════════════════
HANDLER: ListToolsRequestSchema
═══════════════════════════════════════════════════════════
ListToolsRequestSchema handler (lines 121-170, index.ts)
└── returns: tool manifest
    ├── search_hk_building_code (query: string, limit?: number)
    ├── search_hk_practice_notes (query: string, limit?: number)
    └── refresh_hk_data ({})

═══════════════════════════════════════════════════════════
HANDLER: CallToolRequestSchema
═══════════════════════════════════════════════════════════
CallToolRequestSchema handler (lines 172-249, index.ts)

  CASE search_hk_building_code:
    ① Zod.parse({ query: string, limit?: number })
    ② if (!this.lawData) → fetchLawData()            [scraper.ts]
    ③ searchLaw(articles, query, limit)               [search.ts]
    ④ format results as "[Chapter / Section N]\n\nContent\n\n---"
    ⑤ return { content: [{ type: 'text', text }] }

  CASE search_hk_practice_notes:
    ① Zod.parse({ query: string, limit?: number })
    ② InterpretationScraper.search(query, limit)       [interpretation_scraper.ts]
    ③ format results as "[Title: X]\nRef: X\nDate: X\n..."
    ④ return { content: [{ type: 'text', text }] }

  CASE refresh_hk_data:
    ① this.lawData = fetchLawData(true)              [scraper.ts, force=true]
    ② return { content: [{ type: 'text', text: "refreshed successfully" }] }

  DEFAULT:
    → throw McpError(MethodNotFound, "Unknown tool: ...")

═══════════════════════════════════════════════════════════
HANDLER: ListPromptsRequestSchema
═══════════════════════════════════════════════════════════
ListPromptsRequestSchema handler (lines 50-75, index.ts)
└── returns: prompt manifest
    ├── analyze-building-case (caseName: string)
    └── track-practice-notes (topic: string)

═══════════════════════════════════════════════════════════
HANDLER: GetPromptRequestSchema
═══════════════════════════════════════════════════════════
GetPromptRequestSchema handler (lines 77-117, index.ts)

  CASE analyze-building-case:
    → returns { messages: [{ role: 'user', content: { type: 'text', text: PROMPT_TEMPLATE } }] }
    PROMPT_TEMPLATE: search → compare → cite

  CASE track-practice-notes:
    → returns { messages: [{ role: 'user', content: { type: 'text', text: PROMPT_TEMPLATE } }] }
    PROMPT_TEMPLATE: search PN → sort by date → analyze → cite URLs

  DEFAULT:
    → throw McpError(MethodNotFound, "Unknown prompt: ...")

═══════════════════════════════════════════════════════════
FETCH PIPELINE (scraper.ts)
═══════════════════════════════════════════════════════════
fetchLawData(forceRefresh = false): LawData
│
├── [Cache check — forceRefresh=false path]
│   └── if (!forceRefresh):
│       ├── try: fs.existsSync(CACHE_FILE)? → read → JSON.parse → return LawData
│       └── catch: proceed to fetch
│
├── [Fresh fetch — forceRefresh=true OR cache miss]
│   ├── bbBrowserFetch(LEGISLATION_URL)              [bb-browser CLI, execSync]
│   │   └── returns: mainPageHtml string
│   ├── extractVlisHash(mainPageHtml)                [scraper.ts:26-29]
│   │   └── regex: /src="\/vlisscript\?[^"]*hash=([^"&]+)/
│   │   └── returns: hash string | null
│   │       └── if null → throw "Could not extract vlisscript hash"
│   ├── bbBrowserFetch(vlisscriptUrl)               [builds URL with hash]
│   │   └── returns: vlisscriptContent (JavaScript array literal)
│   ├── parseProvisions(vlisscriptContent)          [scraper.ts:38-57]
│   │   ├── regex match: /var provisions=\[(.+)\];/s
│   │   │   └── if no match → throw "Could not find provisions array"
│   │   ├── SafeEval: new Function(`return [${arrayContent}]`)
│   │   └── returns: Provision[]
│   └── [Transform Provision[] → Article[]]
│       ├── currentPart = "Main" (init)
│       └── for prov in provisions:
│           ├── if prov.PROV_TYPE === "P" → currentPart = `Part ${prov._f || prov.f}`; continue
│           ├── if prov.PROV_TYPE === "S" && prov._f → push Article { chapter, articleNum: prov._f, content: prov.PROV_TITLE }
│           └── else → skip
│
└── [Cache write]
    ├── fs.mkdirSync(data/, recursive: true)
    └── fs.writeFileSync(CACHE_FILE, JSON.stringify(LawData))

═══════════════════════════════════════════════════════════
SEARCH PIPELINE (search.ts)
═══════════════════════════════════════════════════════════
searchLaw(articles, query, limit = 10): SearchResult[]
│
├── keywords = query.trim().split(/\s+/).filter(k => k.length > 0)
│   └── if keywords.length === 0 → return []
│
└── articles.map(article => {
    score = 0
    matchesAllKeywords = true

    for kw in keywords:
        kwScore = 0
        lowerKw = kw.toLowerCase()

        [Scoring per keyword]
        ├── if article.articleNum.includes(kw) → kwScore += 20
        ├── if article.chapter.includes(kw) → kwScore += 10
        ├── countOccurrences(content, kw) → kwScore += count
        └── if kwScore === 0 → matchesAllKeywords = false

        score += kwScore

    [Bonus]
    └── if matchesAllKeywords && keywords.length > 1 → score *= 1.5

    return { ...article, score }
})

    .filter(r => r.score > 0)           // remove zero-score
    .sort((a, b) => b.score - a.score) // descending
    .slice(0, limit)                    // cap

═══════════════════════════════════════════════════════════
INTERPRETATION SCRAPER (interpretation_scraper.ts)
═══════════════════════════════════════════════════════════
InterpretationScraper.search(query, limit = 5): Promise<PracticeNote[]>
│
├── getPage()                                              [interpretation_scraper.ts:53-68]
│   ├── if (!this.browser) → init() → chromium.launch({ headless, args })
│   ├── browser.newContext({ userAgent, viewport, locale })
│   ├── context.addInitScript({ navigator.webdriver: false })
│   └── context.newPage() → returns Page
│
├── [Cache check]
│   ├── cached = loadPnapCache()                          [interpretation_scraper.ts:14-24]
│   │   └── try: JSON.parse(readFile(CACHE_FILE)) | null
│   └── if cached && (now - cached.timestamp < 24h):
│       └── allLinks = cached.links  [→ skip live fetch]
│
├── [Live fetch — cache miss]
│   ├── page.goto(BD_PNAP_LIST_URL, { waitUntil: 'networkidle', timeout: 60000 })
│   ├── page.evaluate → DOM queryAll('a[href*="/pnap/"]')
│   │   └── extract: { text, href, title } per link
│   ├── savePnapCache(allLinks)                           [mkdirSync + writeFileSync]
│   └── if allLinks.length === 0:
│       └── page.evaluate JS fallback → search body text for PNAP/ADM/PNRC lines
│
├── [Filter by query]
│   └── if (query && query !== "*"):
│       └── allLinks.filter(l => l.text.includes(query) || l.title.includes(query))
│
├── [Build PracticeNote objects]
│   └── for link in filteredLinks.slice(0, limit):
│       ├── regex parse: /(ADM|PNAP|PNRC_EXEC|PNBI)[-\s]*(\d+)/i → refNo
│       ├── date extraction: /\d{1,2}\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}/i
│       └── push { title, refNo, date, summary, url }
│
└── page.close() [finally]
    └── return results

InterpretationScraper.getDetail(url): Promise<string>
├── getPage()
├── if url.endsWith(".pdf") → return PDF notice string
├── else: page.goto(url, { waitUntil: 'networkidle', timeout: 30000 })
│   └── page.evaluate → querySelector(.content|.article-content|#main-content|article|main|.container)
└── page.close()
    └── return content.substring(0, 3000)
```

---

## 5. Data Flow

### 5.1 Law Search Data Flow

```
User/AI
  │
  ▼
search_hk_building_code tool call
  │
  ▼
index.ts: Zod validate (query, limit)
  │
  ├── this.lawData === null? ──YES──→ fetchLawData() [scraper.ts]
  │                                        │
  │                                  bb-browser CLI
  │                                        │          LEGISLATION_URL
  │                                  extractVlisHash    │
  │                                        │             ↓
  │                                  bb-browser CLI     │
  │                                        │      vlisscriptContent
  │                                  parseProvisions    │
  │                                        │             ↓
  │                                  Provision[]        │
  │                                        │             ↓
  │                                  Article[] ─────────────────┐
  │                                        │                    │
  │                                  JSON file write            │
  │                                  data/hk_law_cache.json    │
  │                                        │                    │
  └────────────────────────────────────────┼────────────────────┘
                                           │
                                           ▼
                               LawData { lawName, lastUpdated, articles[] }
                                           │
                                           ▼
                               searchLaw(articles, query, limit)
                                           │
                                    ┌──────┴──────┐
                                    │  Scoring:   │
                                    │  articleNum  │
                                    │    +20/match │
                                    │  chapter     │
                                    │    +10/match │
                                    │  content     │
                                    │    +1/occur  │
                                    │  multi-kw    │
                                    │    ×1.5      │
                                    └──────┬──────┘
                                           │
                                           ▼
                               SearchResult[] (sorted, limited)
                                           │
                                           ▼
                               format "[${chapter} / Section ${articleNum}]\n\n${content}\n\n---"
                                           │
                                           ▼
                               MCP response { content: [{ type: 'text', text }] }
```

### 5.2 Practice Notes Search Data Flow

```
User/AI
  │
  ▼
search_hk_practice_notes tool call
  │
  ▼
index.ts: Zod validate (query, limit)
  │
  ▼
InterpretationScraper.search(query, limit)
  │
  ├── loadPnapCache() ──cache hit (age < 24h)──→ use cached links
  │         │
  │    cache miss
  │         │
  │         ▼
  │  Playwright: page.goto(BD_PNAP_LIST_URL)
  │         │
  │         ▼
  │  page.evaluate: extract <a href*="/pnap/"> DOM nodes
  │         │
  │         ▼
  │  savePnapCache(links) → data/pnap_cache.json
  │         │
  └─────────┘
  │
  ▼
filter allLinks by query (text OR title includes query)
  │
  ▼
parse each link → PracticeNote { title, refNo (padded), date, summary, url }
  │
  ▼
format results
  │
  ▼
MCP response { content: [{ type: 'text', text }] }
```

### 5.3 Data Type Contract

```typescript
// types.ts
interface Article {
  chapter: string;      // e.g., "Part I", "Part 2", "Schedule 1"
  articleNum: string;  // e.g., "2", "2A", "23"
  content: string;     // e.g., "PROV_TITLE" value from JS
}

interface LawData {
  lawName: string;      // "Buildings Ordinance (Cap. 123)"
  lastUpdated: string;  // ISO-8601 timestamp
  articles: Article[];
}

interface SearchResult extends Article {
  score: number;        // computed by searchLaw()
}

interface PracticeNote {
  title: string;
  refNo: string;        // e.g., "PNAP-001", "ADM-023"
  date: string;         // e.g., "12 Jan 2024"
  summary: string;      // first 300 chars of title
  url: string;          // full BD website URL
}
```

---

## 6. State Machine

### 6.1 Server Lifecycle

```
[BOOTSTRAP]
    │
    ▼
new HKBuildingCodeServer()
├─ lawData = null
├─ interpretationScraper = new InterpretationScraper()
├─ server = new Server(...)
├─ setupToolHandlers()   ← handlers registered, server NOT yet running
├─ setupPromptHandlers()   ← handlers registered, server NOT yet running
└─ process.on('SIGINT', shutdown_handler)
    │
    ▼
server.run()
│
    ▼
StdioServerTransport.connect()
    │
    ▼
[RUNNING] ──── MCP requests arrive via stdio ────► [REQUEST_DISPATCH]
    │                                                      │
    │                                             ┌────────┼────────┐
    │                                             ▼        ▼        ▼
    │                                      search_*  search_*  refresh_
    │                                      (lawData  (Practice  (force
    │                                       stays     Notes     refetch)
    │                                       same)      search)
    │                                             │        │        │
    │                                             └────────┼────────┘
    │                                                      ▼
    │                                              [RESPONSE_SENT]
    │
    │ (SIGINT)
    ▼
[SHUTDOWN]
  ├─ interpretationScraper.close()  ← browser.close()
  ├─ server.close()
  └─ process.exit(0)
```

### 6.2 lawData Cache State

```
null
  │
  ├── (search_hk_building_code called) ──► LawData [CACHED]
  │                                              │
  │                                              ├── (search_hk_building_code called) ──► same LawData
  │                                              │
  │                                              └── (refresh_hk_data called) ──► NEW LawData [REPLACED]
  │                                                                      │
  └──────────────────────────────────────────────────────────────────────┘
```

### 6.3 Browser Lifecycle (InterpretationScraper)

```
null  (initial)
  │
  ├── (getPage() called, browser === null)
  │     │
  │     ▼
  │   chromium.launch({ headless: true, args: [...] })
  │     │
  │     ▼
  │   this.browser = Browser instance
  │     │
  │     ▼
  │   [BROWSER_RUNNING]
  │     │
  │     ├── (getPage() called again) ──► new Context + new Page
  │     │
  │     └── (search() completes, finally block) ──► page.close()
  │                                                   │
  │         (more search() calls may be pending) ◄───┘
  │                                                   │
  │                                                   │
  └── (close() called on SIGINT) ──► browser.close() ──► null
```

---

## 7. Validation & Error Branches

### 7.1 Complete Branch Table

| # | File | Location | Condition | Action |
|---|------|----------|-----------|--------|
| 1 | index.ts | CallTool L175 | `request.params.name === 'search_hk_building_code'` | Route to law handler |
| 2 | index.ts | CallTool L201 | `request.params.name === 'search_hk_practice_notes'` | Route to PN handler |
| 3 | index.ts | CallTool L229 | `request.params.name === 'refresh_hk_data'` | Route to refresh |
| 4 | index.ts | CallTool L234 | `else` (unknown tool) | `throw McpError(MethodNotFound)` |
| 5 | index.ts | Zod L178 | `query: z.string().min(1).max(100)` | Fail → `isError: true` |
| 6 | index.ts | Zod L178 | `limit: z.number().min(1).max(50)` | Fail → `isError: true` |
| 7 | index.ts | Zod L204 | `query: z.string().min(1)` | Fail → `isError: true` |
| 8 | index.ts | Zod L205 | `limit: z.number().min(1).max(20)` | Fail → `isError: true` |
| 9 | index.ts | CallTool L188 | `results.length === 0` | Return "No results found" |
| 10 | index.ts | CallTool L211 | `results.length === 0` | Return "No practice notes found" |
| 11 | index.ts | error handler L238 | `error instanceof z.ZodError` | Format Zod issues → `isError: true` |
| 12 | index.ts | error handler L244 | `else` | `error.message` → `isError: true` |
| 13 | index.ts | GetPrompt L116 | Unknown prompt name | `throw McpError(MethodNotFound)` |
| 14 | scraper.ts | fetchLawData L60 | `!forceRefresh` | Check cache |
| 15 | scraper.ts | fetchLawData L62 | `fs.existsSync(CACHE_FILE)` | Read and return cached |
| 16 | scraper.ts | fetchLawData L78 | `!hash` (regex null) | `throw "Could not extract vlisscript hash"` |
| 17 | scraper.ts | parseProvisions L40 | `/var provisions=/` no match | `throw "Could not find provisions array"` |
| 18 | scraper.ts | fetchLawData L94 | `prov.PROV_TYPE === "P"` | Update `currentPart`, `continue` |
| 19 | scraper.ts | fetchLawData L99 | `prov.PROV_TYPE === "S" && prov._f` | Push Article |
| 20 | scraper.ts | fetchLawData L99 | `else` (PROV_TYPE=S but no `._f`) | Skip |
| 21 | scraper.ts | bbBrowserFetch L17 | `execSync` throws | `throw new Error(...)` |
| 22 | search.ts | searchLaw L7 | `keywords.length === 0` | `return []` |
| 23 | search.ts | searchLaw L38 | `kwScore === 0` | `matchesAllKeywords = false` |
| 24 | search.ts | searchLaw L46 | `matchesAllKeywords && keywords.length > 1` | `score *= 1.5` |
| 25 | search.ts | searchLaw L54 | `r.score > 0` | Filter keep |
| 26 | interpretation_scraper.ts | getPage L54 | `!this.browser` | `await init()` |
| 27 | interpretation_scraper.ts | search L79 | `cached && now - cached.timestamp < 24h` | Use cached links |
| 28 | interpretation_scraper.ts | search L84 | `allLinks.length === 0` | JS fallback search |
| 29 | interpretation_scraper.ts | search L114 | `query && query !== "*"` | Filter by query |
| 30 | interpretation_scraper.ts | search L125 | `pnapMatch` truthy | Format refNo with padding |
| 31 | interpretation_scraper.ts | search L133 | `dateMatch` truthy | Use matched date |
| 32 | interpretation_scraper.ts | getDetail L190 | `url.endsWith(".pdf")` | Return PDF notice |
| 33 | interpretation_scraper.ts | getDetail L210 | `catch` error | Return error message |
| 34 | interpretation_scraper.ts | search L178 | `catch` error | `return []` |

### 7.2 Error Response Format

```typescript
// Zod validation failure
{
  content: [{ type: 'text', text: "Parameter error: Query cannot be empty, Limit must be at least 1" }],
  isError: true
}

// General error
{
  content: [{ type: 'text', text: "Error: Some descriptive message" }],
  isError: true
}

// Empty results (NOT an error — returns 200 OK)
{
  content: [{ type: 'text', text: "No results found for \"query\" in Buildings Ordinance (Cap. 123)." }]
}
```

---

## 8. Module-by-Module Analysis

### 8.1 `index.ts` — HKBuildingCodeServer

**Design**: Facade pattern over MCP SDK. Single class owns server lifecycle, tool/prompt registration, and request dispatch.

**Key design decisions**:
- `lawData` is lazily initialized — no fetch on startup, only on first search
- `InterpretationScraper` created eagerly in constructor (browser not launched until first use)
- SIGINT handler ensures browser is closed on shutdown
- Zod schemas defined inline per tool (not shared)

**If-Else logic**:
```typescript
// Tool dispatch (3 branches + default)
if (name === 'search_hk_building_code') { ... }
else if (name === 'search_hk_practice_notes') { ... }
else if (name === 'refresh_hk_data') { ... }
else { throw McpError(MethodNotFound, ...) }

// lawData lazy load
if (!this.lawData) { this.lawData = await fetchLawData(); }

// Error type dispatch
if (error instanceof z.ZodError) { ... return isError:true }
else { ... return isError:true }

// Empty results (per tool)
if (results.length === 0) { return "No results found"; }
// else: format and return
```

### 8.2 `scraper.ts` — Law Fetching

**Design**: ETL pipeline. Raw HTML/JS from legislation.gov.hk → parsed provisions → structured articles → JSON cache.

**Key design decisions**:
- Uses `bb-browser` CLI (not `axios` or `fetch`) — choice preserved as-is
- `new Function()` (safeEval) used to parse JS array literal — avoids manual string parsing for dates/objects
- Cache is read-write symmetric: full LawData JSON, not raw HTML
- No cache TTL — `refresh_hk_data` tool provides explicit invalidation

**BB-Browser Fetch Pattern**:
```typescript
function bbBrowserFetch(url: string): string {
  const tmpFile = `/tmp/bb_fetch_${Date.now()}.txt`;
  try {
    execSync(`bb-browser fetch "${url}" > "${tmpFile}" 2>&1`, { timeout: 120000 });
    return fs.readFileSync(tmpFile, "utf-8");
  } finally {
    try { fs.unlinkSync(tmpFile); } catch {}
  }
}
```

**Fragile points**:
- Hash extraction regex: `/src="\/vlisscript\?[^"]*hash=([^"&]+)/` — fragile if DOM structure changes
- Provision regex: `/var provisions=\[(.+)\];/s` — extracts the entire JS array as a string

### 8.3 `search.ts` — Keyword Search

**Design**: Pure transformation function. No side effects. Score-based relevance ranking.

**Scoring weights**:
| Match | Score |
|-------|-------|
| Article number | +20 |
| Chapter | +10 |
| Content occurrence | +1 per match |
| All keywords matched + multi-keyword | ×1.5 |

**Key design decisions**:
- Case-sensitive `includes()` matching for articleNum/chapter
- Content matching via `indexOf` (case-sensitive)
- No stemming, no synonyms, no fuzzy matching

### 8.4 `interpretation_scraper.ts` — BD Practice Notes

**Design**: Stateful web scraper with browser automation. Separate cache layer from law scraper.

**Key design decisions**:
- Playwright stealth mode (`--disable-blink-features=AutomationControlled`, `navigator.webdriver = false`)
- New Context + Page per search — no context reuse
- Page NOT closed on error (protected by `finally`)

**Known issues**:
1. **Context leak**: `getPage()` creates a new Context each call but never closes it
2. **Cache stampede**: No file locking — concurrent calls could corrupt `data/pnap_cache.json`
3. **JS fallback dead-end**: Lines 152-173 only log results, don't update `allLinks` or results
4. **Date regex fragile**: Only handles English month names in specific format

### 8.5 `test.ts` — Smoke Test

Basic integration test (not unit tested). Tests:
1. `fetchLawData(true)` — live fetch, network dependent
2. `searchLaw(articles, '活載重', 3)` — Chinese keyword search
3. `searchLaw(articles, '地震力 基礎', 3)` — multi-keyword search

---

## 9. Pseudocode — Complete Program

### 9.1 Server Bootstrap

```python
CLASS HKBuildingCodeServer:
  CONSTRUCTOR():
    this.lawData = null
    this.interpretationScraper = NEW InterpretationScraper()
    this.server = NEW Server(
      name: 'hk-building-code-tracker',
      version: '1.0.0',
      capabilities: { tools: {}, prompts: {} }
    )

    this.server.setRequestHandler(ListToolsRequestSchema, HANDLER_LIST_TOOLS)
    this.server.setRequestHandler(CallToolRequestSchema, HANDLER_CALL_TOOL)
    this.server.setRequestHandler(ListPromptsRequestSchema, HANDLER_LIST_PROMPTS)
    this.server.setRequestHandler(GetPromptRequestSchema, HANDLER_GET_PROMPT)

    this.server.onerror = (error) => console.error('[MCP Error]', error)

    PROCESS.on('SIGINT', ASYNC () => {
      AWAIT this.interpretationScraper.close()
      AWAIT this.server.close()
      PROCESS.exit(0)
    })

  ASYNC METHOD run():
    transport = NEW StdioServerTransport()
    AWAIT this.server.connect(transport)
    console.error('HK Building Code Tracker MCP server running on stdio')
```

### 9.2 Tool Dispatcher

```python
HANDLER_CALL_TOOL(request):
  TRY:
    name = request.params.name
    args = request.params.arguments

    IF name == 'search_hk_building_code':
      validated = ZODC.parse({
        query: STRING.min(1).max(100),
        limit: NUMBER.min(1).max(50).optional()
      }, args)

      IF this.lawData == null:
        this.lawData = AWAIT fetchLawData()

      results = searchLaw(this.lawData.articles, validated.query, validated.limit OR 10)

      IF results.length == 0:
        RETURN { content: [{ type: 'text', text: 'No results found...' }] }

      formatted = JOIN(results.map(r =>
        "[${r.chapter} / Section ${r.articleNum}]\n\n${r.content}\n\n---"
      ), '\n')

      RETURN { content: [{ type: 'text', text: 'Found N result(s)...\n' + formatted }] }

    ELSE IF name == 'search_hk_practice_notes':
      validated = ZODC.parse({
        query: STRING.min(1),
        limit: NUMBER.min(1).max(20).optional()
      }, args)

      results = AWAIT this.interpretationScraper.search(
        validated.query, validated.limit OR 5
      )

      IF results.length == 0:
        RETURN { content: [{ type: 'text', text: 'No practice notes found...' }] }

      formatted = JOIN(results.map(r =>
        "[Title: ${r.title}]\nRef: ${r.refNo}\nDate: ${r.date}\nSummary: ${r.summary}...\nURL: ${r.url}\n\n---"
      ), '\n')

      RETURN { content: [{ type: 'text', text: 'Found N result(s)...\n' + formatted }] }

    ELSE IF name == 'refresh_hk_data':
      this.lawData = AWAIT fetchLawData(true)
      RETURN { content: [{ type: 'text', text: 'Buildings Ordinance data refreshed successfully.' }] }

    ELSE:
      THROW McpError(MethodNotFound, 'Unknown tool: ${name}')

  CATCH error:
    IF error instanceof ZodError:
      RETURN {
        content: [{ type: 'text', text: 'Parameter error: ' + error.issues.map(i => i.message).join(', ') }],
        isError: true
      }
    RETURN {
      content: [{ type: 'text', text: 'Error: ' + error.message }],
      isError: true
    }
```

### 9.3 Law Fetching Pipeline

```python
FUNCTION fetchLawData(forceRefresh = false) -> LawData:
  CACHE_FILE = 'data/hk_law_cache.json'

  IF NOT forceRefresh:
    TRY:
      IF FILE.exists(CACHE_FILE):
        content = FILE.read(CACHE_FILE)
        RETURN JSON.parse(content)
    CATCH:
      PASS

  console.error('Fetching Buildings Ordinance (Cap. 123)...')

  mainPageHtml = bbBrowserFetch('https://www.elegislation.gov.hk/hk/cap123')

  hash = extractVlisHash(mainPageHtml)
  IF hash == null:
    THROW 'Could not extract vlisscript hash from page'

  vlisscriptUrl = 'https://www.elegislation.gov.hk/vlisscript?skipHSC=true&hash=${hash}&_os=1'
  vlisscriptContent = bbBrowserFetch(vlisscriptUrl)

  provisions = parseProvisions(vlisscriptContent)

  articles = []
  currentPart = 'Main'

  FOR prov IN provisions:
    IF prov.PROV_TYPE == 'P':
      currentPart = 'Part ${prov._f OR prov.f}'
      CONTINUE
    IF prov.PROV_TYPE == 'S' AND prov._f:
      articles.APPEND({
        chapter: currentPart,
        articleNum: prov._f,
        content: prov.PROV_TITLE
      })

  lawData = {
    lawName: 'Buildings Ordinance (Cap. 123)',
    lastUpdated: NOW().toISOString(),
    articles: articles
  }

  FILE.mkdir('data', recursive: true)
  FILE.write(CACHE_FILE, JSON.stringify(lawData, null, 2))

  RETURN lawData


FUNCTION extractVlisHash(html: string) -> string OR null:
  match = html.match(/src="\/vlisscript\?[^"]*hash=([^"&]+)/)
  RETURN match ? match[1] : null


FUNCTION parseProvisions(jsContent: string) -> Provision[]:
  match = jsContent.match(/var provisions=\[(.+)\];/s)
  IF NOT match:
    THROW 'Could not find provisions array in vlisscript'
  arrayContent = match[1]
  rawProvisions = NEW Function('return [${arrayContent}]')()
  RETURN rawProvisions.map(p => ({
    PROV_TYPE: STRING(p.PROV_TYPE OR ''),
    f: STRING(p.f OR ''),
    PROV_TITLE: STRING(p.PROV_TITLE OR ''),
    _f: p._f ? STRING(p._f) : undefined
  }))
```

### 9.4 Search Algorithm

```python
FUNCTION searchLaw(articles: Article[], query: string, limit: number = 10) -> SearchResult[]:
  keywords = query.trim().split(/\s+/).filter(k => k.length > 0)

  IF keywords.length == 0:
    RETURN []

  scored = articles.map(article => {
    score = 0
    matchesAllKeywords = true

    FOR kw IN keywords:
      kwScore = 0

      IF article.articleNum.includes(kw):
        kwScore += 20
      IF article.articleNum.toLowerCase().includes(kw.toLowerCase()):
        kwScore += 20

      IF article.chapter.includes(kw):
        kwScore += 10

      content = article.content
      pos = content.indexOf(kw)
      count = 0
      WHILE pos != -1:
        count += 1
        pos = content.indexOf(kw, pos + 1)
      kwScore += count

      IF kwScore == 0:
        matchesAllKeywords = false

      score += kwScore

    IF matchesAllKeywords AND keywords.length > 1:
      score = score * 1.5

    RETURN { ...article, score }
  })

  RETURN scored
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
```

### 9.5 Practice Notes Scraper

```python
CLASS InterpretationScraper:
  PRIVATE browser = null
  PRIVATE baseUrl = 'https://www.bd.gov.hk'
  PNAP_CACHE_FILE = 'data/pnap_cache.json'
  PNAP_CACHE_TTL_MS = 24 * 60 * 60 * 1000

  ASYNC METHOD init():
    this.browser = AWAIT chromium.launch(
      headless: true,
      args: ['--disable-blink-features=AutomationControlled',
             '--disable-logging', '--log-level=3']
    )

  ASYNC METHOD close():
    IF this.browser:
      AWAIT this.browser.close()
      this.browser = null

  ASYNC PRIVATE METHOD getPage() -> Page:
    IF NOT this.browser:
      AWAIT this.init()
    context = AWAIT this.browser.newContext({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)...',
      viewport: { width: 1920, height: 1080 },
      locale: 'en-US'
    })
    AWAIT context.addInitScript(
      () => Object.defineProperty(navigator, 'webdriver', { get: () => false })
    )
    RETURN AWAIT context.newPage()

  ASYNC METHOD search(query: string, limit: number = 5) -> PracticeNote[]:
    page = AWAIT this.getPage()
    results = []

    cached = loadPnapCache()
    now = Date.now()

    IF cached AND (now - cached.timestamp < PNAP_CACHE_TTL_MS):
      allLinks = cached.links
    ELSE:
      TRY:
        listUrl = this.baseUrl + '/en/resources/codes-and-references/practice-notes-and-circular-letters/index_pnap.html'
        AWAIT page.goto(listUrl, waitUntil: 'networkidle', timeout: 60000)

        allLinks = page.evaluate(() => {
          links = []
          document.querySelectorAll('a[href*="/pnap/"]').forEach(a => {
            href = a.href
            text = a.textContent.trim()
            row = a.closest('tr, li, .item, div')
            title = row.querySelector('td:nth-child(2), .title')?.textContent?.trim()
                    OR row.textContent.replace(text, '').trim().substring(0, 100) OR ''
            links.APPEND({ text, href, title })
          })
          RETURN links
        })

        savePnapCache(allLinks)

        IF allLinks.length == 0:
          # JS fallback (dead-end — results only logged, not used)
          jsResults = page.evaluate((searchQuery) => { ... }, query)

      CATCH error:
        console.error('Scraping Error: ${error}')
        AWAIT page.close()
        RETURN []
      FINALLY:
        AWAIT page.close()

    IF query AND query != '*':
      filteredLinks = allLinks.filter(l =>
        l.text.toLowerCase().includes(query.toLowerCase()) OR
        l.title.toLowerCase().includes(query.toLowerCase())
      )
    ELSE:
      filteredLinks = allLinks

    FOR link IN filteredLinks.slice(0, limit):
      pnapMatch = link.text.match(/(ADM|PNAP|PNRC_EXEC|PNBI)[-\s]*(\d+)/i)
      IF pnapMatch:
        refNo = '${pnapMatch[1].toUpperCase()}-${pnapMatch[2].padStart(3, "0")}'
      ELSE:
        refNo = link.text

      dateMatch = link.title.match(
        /\d{1,2}\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}/i
      ) OR link.title.match(/\d{4}-\d{2}-\d{2}/)

      results.APPEND({
        title: link.title OR link.text,
        refNo: refNo,
        date: dateMatch ? dateMatch[0] : '',
        summary: link.title.substring(0, 300),
        url: link.href
      })

    RETURN results

  ASYNC METHOD getDetail(url: string) -> string:
    page = AWAIT this.getPage()
    TRY:
      IF url.endsWith('.pdf'):
        RETURN 'This practice note is available as a PDF document:\n${url}\n\nPDF content cannot be extracted directly.'
      AWAIT page.goto(url, waitUntil: 'networkidle', timeout: 30000)
      content = page.evaluate(() => {
        el = document.querySelector('.content, .article-content, #main-content, article, main, .container')
        RETURN (el?.textContent?.trim() OR document.body.textContent?.trim() OR 'No content found')
      })
      RETURN content.replace(/\s+/g, ' ').substring(0, 3000)
    CATCH error:
      RETURN 'Failed to read: ${error.message}'
    FINALLY:
      AWAIT page.close()
```

---

## 10. Testing Strategy

### 10.1 How to Test Each Service/Call Path

#### Test 1: `search_hk_building_code` — Happy Path

```bash
cd /Users/leebrian/Documents/GitHub/HJPLUS_Taiwan_building_code_tracker_MCP
npm start &

# Send MCP request via stdio
echo '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_hk_building_code","arguments":{"query":"structural steel","limit":3}}}' | npm start
```

**Expected**: JSON-RPC response with 3 formatted Building Ordinance sections matching "structural steel"

**Validation points**:
- Response is valid JSON-RPC 2.0
- `result.content[0].type === 'text'`
- Text contains "Found N result(s)"
- Each result has chapter/articleNum/content

#### Test 2: `search_hk_building_code` — Empty Query

```bash
echo '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"search_hk_building_code","arguments":{"query":""}}}' | npm start
```

**Expected**: `isError: true` with "Parameter error: Query cannot be empty"

#### Test 3: `search_hk_building_code` — No Results

```bash
echo '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_hk_building_code","arguments":{"query":"xyznonexistent999"}}}' | npm start
```

**Expected**: `result.content[0].text` contains "No results found" (NOT `isError: true`)

#### Test 4: `search_hk_practice_notes`

```bash
echo '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"search_hk_practice_notes","arguments":{"query":"fire safety","limit":2}}}' | npm start
```

**Expected**: JSON-RPC response with 2 Practice Notes. On second run: "Using cached PNAP links" in stderr.

#### Test 5: `refresh_hk_data`

```bash
echo '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"refresh_hk_data","arguments":{}}}' | npm start
```

**Expected**: `result.content[0].text === 'Buildings Ordinance data refreshed successfully.'`

#### Test 6: `ListTools` Schema Check

```bash
echo '{"jsonrpc":"2.0","id":6,"method":"tools/list","params":{}}' | npm start
```

**Expected**: Returns all 3 tool schemas with correct names, descriptions, inputSchema

#### Test 7: Unknown Tool

```bash
echo '{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"nonexistent_tool","arguments":{}}}' | npm start
```

**Expected**: `isError: true`, error message contains "Unknown tool"

### 10.2 Test Coverage Matrix

| Call Path | Happy Path | Empty Query | Not Found | Invalid Param | Error Handling |
|-----------|-----------|------------|-----------|---------------|----------------|
| `search_hk_building_code` | ✓ | ✓ Zod min(1) | ✓ returns empty msg | ✓ Zod max(50) | ✓ try/catch |
| `search_hk_practice_notes` | ✓ | ✓ Zod min(1) | ✓ returns empty msg | ✓ Zod max(20) | ✓ try/catch |
| `refresh_hk_data` | ✓ | N/A (no args) | N/A | N/A | ✓ try/catch |
| `ListTools` | ✓ | N/A | N/A | N/A | N/A |
| `ListPrompts` | ✓ | N/A | N/A | N/A | N/A |
| `GetPrompt` | ✓ (both) | N/A | ✓ MethodNotFound | N/A | ✓ |

### 10.3 Call Tracing Flow (How to Trace)

```
Request arrives (stdio)
  → StdioServerTransport.receive()
    → Server.handleRequest()
      → setRequestHandler matches schema type
        → Route to specific handler
          → Zod parse arguments
            → Business logic (fetchLawData, searchLaw, InterpretationScraper.search)
              → Format response
        → transport.send()
  → Response written to stdout
```

---

## 11. Cache Architecture

### 11.1 Cache Files

| File | TTL | Contents | Invalidation |
|------|-----|----------|--------------|
| `data/hk_law_cache.json` | None (manual) | Full LawData JSON | `refresh_hk_data` tool |
| `data/pnap_cache.json` | 24 hours | Array of PNAP link objects | TTL expiry |

### 11.2 Cache Data Shapes

```typescript
// data/hk_law_cache.json shape
{
  "lawName": "Buildings Ordinance (Cap. 123)",
  "lastUpdated": "2026-04-19T07:30:00.000Z",
  "articles": [
    { "chapter": "Part 1", "articleNum": "1", "content": "Short title" },
    { "chapter": "Part 2", "articleNum": "2", "content": "Interpretation" }
  ]
}

// data/pnap_cache.json shape
{
  "timestamp": 1745049600000,
  "links": [
    { "text": "ADM-1", "href": "https://www.bd.gov.hk/.../pnap/ADM-1.pdf", "title": "ADM-1 Administrative Matters" },
    { "text": "PNAP 200", "href": "https://www.bd.gov.hk/.../pnap/PNAP200.pdf", "title": "PNAP 200 Minimum Headroom" }
  ]
}
```

---

## Appendix: File Index

| File | Lines | Purpose |
|------|-------|---------|
| `src/index.ts` | 261 | MCP server, tool/prompt handlers, lifecycle |
| `src/scraper.ts` | 121 | Buildings Ordinance fetch + cache |
| `src/search.ts` | 59 | Keyword search with scoring |
| `src/interpretation_scraper.ts` | 217 | BD Practice Notes scraper |
| `src/types.ts` | 24 | Domain type interfaces |
| `src/test.ts` | 39 | Smoke test script |
| `package.json` | 32 | Dependencies, scripts |
