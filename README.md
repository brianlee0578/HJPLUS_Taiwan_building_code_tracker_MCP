# Hong Kong Building Code Tracker (香港建築物條例查詢 MCP)

![Version](https://img.shields.io/badge/version-v1.0.0-blue.svg)

MCP-based Hong Kong building regulations query tool, integrating Buildings Ordinance (Cap. 123) articles with Practice Notes and Circular Letters from the Buildings Department.

---

## Core Features

- **Dual-track search**: Buildings Ordinance (Cap. 123) statutory provisions + BD Practice Notes (PNAP/PNRC/JPN/PNBI) and Circular Letters.
- **Dynamic web automation (Playwright)**:
  - Headless browser bypasses WAF protection and Next.js dynamic rendering.
  - Smart header simulation for stable scraping.
- **Structured article parsing**: Automatically parses Parts, Sections, and Schedules.
- **Local caching**: JSON cache for fast repeated queries.
- **MCP integration**: AI (Claude) can directly query and cite HK building regulations.

## Technical Architecture

- **Runtime**: Node.js (v20+)
- **Protocol**: Model Context Protocol (MCP)
- **Browser Engine**: Playwright (Chromium) - for dynamic BD pages.
- **Data Sources**:
  1. **Buildings Ordinance**: [legislation.gov.hk/cap123](https://www.elegislation.gov.hk/cap123)
  2. **Practice Notes & Circular Letters**: [Buildings Department (bd.gov.hk)](https://www.bd.gov.hk/)
- **Modules**:
  1. **Scraper**: Parses Buildings Ordinance structure + JSON cache.
  2. **Interpretation Scraper**: Searches BD Practice Notes and Circular Letters.
  3. **Detail Crawler**: Extracts full PN/CL content for AI analysis.

## Deployment & Setup

### 1. Prerequisites
- [Node.js](https://nodejs.org/) (v20+)
- `npm` installed

### 2. Build
```bash
npm install
npx playwright install chromium
npm run build
```

### 3. Configure AI Client
Add to your MCP client config (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "hk-building-code": {
      "command": "node",
      "args": [
        "/path/to/HK_building_code_tracker/dist/index.js"
      ]
    }
  }
}
```

## Usage Examples

Ask AI:
- "Search for structural steel requirements in Buildings Ordinance Cap. 123."
- "Find PNAP practice notes about unauthorized building works."
- "What are the fire safety requirements for means of escape?"
- "Refresh the regulations data."

## Disclaimer

1. **For reference only**: Information provided is for personal query assistance, academic research, or technical demonstration. Always verify against official BD/legislation.gov.hk sources.
2. **Not legal advice**: This tool does not constitute legal, design, or construction advice.
3. **No liability**: Authors assume no responsibility for any losses arising from use.
4. **Lawful use**: scraping behavior is for government information access. Do not use for malicious爬取 or DDoS.

## Data Sources & Copyright

- **Sources**: legislation.gov.hk (Cap. 123), Buildings Department (bd.gov.hk)
- **Copyright**: HK legislation and government documents are not subject to copyright under Cap. 528 R8. This tool cites sources with URLs.
