export interface Article {
  chapter: string; // e.g., "Part I", "Section 2"
  chapterZh?: string; // Chinese chapter name
  articleNum: string; // e.g., "2", "2A", "Schedule 1"
  content: string;
  contentZh?: string; // Chinese title
}

export interface LawData {
  lawName: string; // e.g., "Buildings Ordinance (Cap. 123)"
  lastUpdated: string;
  articles: Article[];
}

export interface SearchResult extends Article {
  score: number;
}

export interface PracticeNote {
  title: string;
  refNo: string; // e.g., "PNAP 123"
  date: string;
  summary: string;
  url: string;
}
