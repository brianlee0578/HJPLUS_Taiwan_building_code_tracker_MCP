#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { fetchLawData } from './scraper.js';
import { searchLaw } from './search.js';
import { LawData, PracticeNote } from './types.js';
import { InterpretationScraper } from './interpretation_scraper.js';

class HKBuildingCodeServer {
  private server: Server;
  private lawData: LawData | null = null;
  private interpretationScraper: InterpretationScraper;

  constructor() {
    this.interpretationScraper = new InterpretationScraper();
    this.server = new Server(
      {
        name: 'hk-building-code-tracker',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
          prompts: {},
        },
      }
    );

    this.setupToolHandlers();
    this.setupPromptHandlers();

    this.server.onerror = (error) => console.error('[MCP Error]', error);
    process.on('SIGINT', async () => {
      await this.interpretationScraper.close();
      await this.server.close();
      process.exit(0);
    });
  }

  private setupPromptHandlers() {
    this.server.setRequestHandler(ListPromptsRequestSchema, async () => ({
      prompts: [
        {
          name: 'analyze-building-case',
          description: 'Comprehensive case legality analysis for HK building works',
          arguments: [
            {
              name: 'caseName',
              description: 'Case to analyze (e.g., balcony addition, rooftop structure, load calculation)',
              required: true,
            },
          ],
        },
        {
          name: 'track-practice-notes',
          description: 'Practice Notes and Circular Letters deep dive',
          arguments: [
            {
              name: 'topic',
              description: 'Topic to track (e.g., fire safety, unauthorized works, structural requirements)',
              required: true,
            },
          ],
        },
      ],
    }));

    this.server.setRequestHandler(GetPromptRequestSchema, async (request) => {
      if (request.params.name === 'analyze-building-case') {
        const caseName = request.params.arguments?.caseName || 'Unspecified case';
        return {
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `Please analyze the legality of "${caseName}" under Hong Kong Building Regulations.

Steps:
1. Use search_hk_building_code to find relevant Building Ordinance (Cap. 123) articles.
2. Use search_hk_practice_notes to find relevant Practice Notes (PNAP/PNRC/JPN) or Circular Letters.
3. Compare the regulations with the case to determine compliance standards, potential penalties, or approval pathways.
4. Always cite the section numbers, PN reference numbers, and official URLs for verification.`,
              },
            },
          ],
        };
      } else if (request.params.name === 'track-practice-notes') {
        const topic = request.params.arguments?.topic || 'Unspecified topic';
        return {
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `Please act as a professional building control consultant and deeply research Practice Notes and Circular Letters related to "${topic}".

Steps:
1. Use search_hk_practice_notes to find at least 5 relevant PNAP/PNRC/JPN or Circular Letters.
2. Sort by date (newest first).
3. Analyze: core issues in practical implementation, whether BD stance has changed recently, and cite all reference numbers with original URLs.`,
              },
            },
          ],
        };
      }
      throw new McpError(ErrorCode.MethodNotFound, `Unknown prompt: ${request.params.name}`);
    });
  }

  private setupToolHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'search_hk_building_code',
          description: "Search the Buildings Ordinance (Cap. 123) articles. [IMPORTANT] Use English keywords. Extract 1-3 core nouns (e.g., 'structural steel', 'fire exit', 'drainage'). Use these as the query. Do not use long sentences.",
          inputSchema: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'Search keyword in English (from Buildings Ordinance)',
              },
              limit: {
                type: 'number',
                description: 'Maximum number of results (default 10)',
                default: 10,
              },
            },
            required: ['query'],
          },
        },
        {
          name: 'search_hk_practice_notes',
          description: "Search official Practice Notes (PNAP/PNRC/JPN/PNBI) and Circular Letters from the Hong Kong Buildings Department. [IMPORTANT] Use this when user mentions 'practice note', 'PNAP', 'PNRC', 'circular letter', or 'BD requirements'. Use English keywords (e.g., 'fire safety', 'unauthorized works', 'minimum headroom'). Returns document reference numbers and official URLs.",
          inputSchema: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'Search keyword in English',
              },
              limit: {
                type: 'number',
                description: 'Maximum number of results (default 5)',
                default: 5,
              },
            },
            required: ['query'],
          },
        },
        {
          name: 'refresh_hk_data',
          description: 'Force re-fetch the latest Buildings Ordinance articles from legislation.gov.hk and update local cache.',
          inputSchema: {
            type: 'object',
            properties: {},
          },
        },
      ],
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      try {
        if (request.params.name === 'search_hk_building_code') {
          const { query, limit = 10 } = z
            .object({
              query: z.string().min(1, 'Query cannot be empty').max(100, 'Query too long'),
              limit: z.number().min(1).max(50).optional(),
            })
            .parse(request.params.arguments);

          if (!this.lawData) {
            this.lawData = await fetchLawData();
          }

          const results = searchLaw(this.lawData.articles, query, limit);

          if (results.length === 0) {
            return {
              content: [{ type: 'text', text: `No results found for "${query}" in Buildings Ordinance (Cap. 123).` }],
            };
          }

          const formattedResults = results
            .map((r) => `[${r.chapter} / Section ${r.articleNum}]\n\n${r.content}\n\n---`)
            .join('\n\n');

          return {
            content: [{ type: 'text', text: `Found ${results.length} result(s) from Buildings Ordinance (Cap. 123):\n\n${formattedResults}` }],
          };
        } else if (request.params.name === 'search_hk_practice_notes') {
          const { query, limit = 5 } = z
            .object({
              query: z.string().min(1, 'Query cannot be empty'),
              limit: z.number().min(1).max(20).optional(),
            })
            .parse(request.params.arguments);

          const results = await this.interpretationScraper.search(query, limit);

          if (results.length === 0) {
            return {
              content: [{ type: 'text', text: `No practice notes or circular letters found for "${query}".` }],
            };
          }

          const formattedResults = results
            .map((r: PracticeNote) =>
              `[Title: ${r.title}]\nRef: ${r.refNo}\nDate: ${r.date || 'See link'}\nSummary: ${r.summary}...\nURL: ${r.url}\n\n---`
            )
            .join('\n\n');

          return {
            content: [{
              type: 'text',
              text: `Found ${results.length} result(s) from HK Buildings Department Practice Notes & Circular Letters:\n\n${formattedResults}`,
            }],
          };
        } else if (request.params.name === 'refresh_hk_data') {
          this.lawData = await fetchLawData(true);
          return {
            content: [{ type: 'text', text: 'Buildings Ordinance data refreshed successfully.' }],
          };
        } else {
          throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${request.params.name}`);
        }
      } catch (error) {
        if (error instanceof z.ZodError) {
          return {
            content: [{ type: 'text', text: `Parameter error: ${error.issues.map((i) => i.message).join(', ')}` }],
            isError: true,
          };
        }
        return {
          content: [{ type: 'text', text: `Error: ${error instanceof Error ? error.message : String(error)}` }],
          isError: true,
        };
      }
    });
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('HK Building Code Tracker MCP server running on stdio');
  }
}

const server = new HKBuildingCodeServer();
server.run().catch(console.error);
