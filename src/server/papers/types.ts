export const DIRECTION_TAGS = [
  "LLM",
  "CV",
  "推荐系统",
  "安全",
  "数据库",
  "系统",
  "other"
] as const;

export type DirectionTag = (typeof DIRECTION_TAGS)[number];

export type ArxivPaperRecord = {
  source: "arxiv";
  sourcePaperId: string;
  title: string;
  abstract: string;
  authors: string[];
  publishedAt: Date | null;
  sourceUrl: string;
  pdfUrl: string;
  primaryCategory: string | null;
};

export type PaperSourceSeed = {
  sourceType: "metadata" | "abstract" | "pdf_text";
  sourceUrl: string;
  rawContent: string | null;
  normalizedContent: string | null;
  metadataJson: Record<string, unknown>;
  extractionStatus: "completed" | "failed" | "pending";
  extractorName: string | null;
  extractorVersion: string | null;
  errorMessage: string | null;
};

export type RecommendationItem = {
  id: string;
  title: string;
  authors: string[];
  publishedAt: string | null;
  directionTags: string[];
  source: "arxiv" | "openreview" | "manual";
  sourceUrl: string | null;
  hotScore: number;
  primaryCategory: string | null;
};

export type FavoriteQueueItem = RecommendationItem & {
  favoritedAt: string;
  briefGenerationStatus: "pending" | "processing" | "completed" | "degraded" | "failed";
};

export type SearchResultItem = RecommendationItem & {
  abstractSnippet: string | null;
  matchType: "title" | "abstract" | "author" | "identifier" | "category";
};

export type DailyTaskProgress = {
  viewedBriefs: number;
  viewedBriefGoal: number;
  favoritesAdded: number;
  favoritesGoal: number;
  quizzesCompleted: number;
  quizzesGoal: number;
};

export type DirectionProgressItem = {
  direction: string;
  readCount: number;
};

export type HomeDashboard = {
  dailyTasks: DailyTaskProgress;
  directionProgress: DirectionProgressItem[];
  totalReadCount: number;
};

export type PaperExperienceState = {
  isFavorited: boolean;
};

export type QuizOption = {
  id: string;
  text: string;
};

export type QuizQuestion = {
  id: string;
  prompt: string;
  options: QuizOption[];
  correctOptionId: string;
  explanation: string;
};

export type PaperQuiz = {
  questions: QuizQuestion[];
};

export type BriefEvidenceSnippet = {
  field: string;
  section: string;
  quote: string;
  sourceType: "pdf_text" | "abstract";
  pageHint?: number;
  confidence: "high" | "medium" | "low";
};

export type PaperBriefView = {
  id: string;
  mode: "full_brief" | "degraded_brief" | null;
  generationStatus: "pending" | "processing" | "completed" | "degraded" | "failed";
  language: string;
  title: string;
  titleTranslation: string | null;
  researchProblem: string | null;
  methodGap: string | null;
  coreInnovations: string[];
  methodSummary: string | null;
  datasetsTasks: {
    items: string[];
    status: "found" | "not_applicable" | "extraction_failed";
  };
  keyResults: string[];
  limitations: string[];
  worthReading: string | null;
  worthReadingConfidence: string | null;
  worthReadingReason: string | null;
  oneSentenceTakeaway: string | null;
  summary: string | null;
  summarySource: string | null;
  whyDegraded: string | null;
  knownLimits: string[];
  missingCapabilities: string[];
  canJudgeWorthReading: boolean | null;
  userMessage: string | null;
  evidenceSnippets: BriefEvidenceSnippet[];
  usedPdfText: boolean;
  usedAbstract: boolean;
  warningFlags: string[];
  modelName: string | null;
  modelProvider: string | null;
  promptVersion: string | null;
  errorType: string | null;
  errorMessage: string | null;
  completedAt: string | null;
  createdAt: string;
};

export type PaperDetail = RecommendationItem & {
  abstract: string | null;
  pdfUrl: string | null;
  sourcePaperId: string;
  briefMode: "full_brief" | "degraded_brief" | null;
  briefGenerationStatus: "pending" | "processing" | "completed" | "degraded" | "failed";
  latestBrief: PaperBriefView | null;
  sourceEntries: Array<{
    sourceType: "metadata" | "abstract" | "pdf_text";
    extractionStatus: string;
    extractorName: string | null;
    updatedAt: string | null;
  }>;
};

export type BriefPreparationCandidate = {
  id: string;
  title: string;
  abstract: string | null;
  pdfUrl: string | null;
  sourceUrl: string | null;
  source: "arxiv" | "openreview" | "manual";
};

export type BriefGenerationJob = {
  briefId: string;
  paperId: string;
  retryCount: number;
  sourceSnapshotHash: string | null;
  generationStatus: "pending" | "processing" | "completed" | "degraded" | "failed";
  paper: {
    id: string;
    title: string;
    abstract: string | null;
    authors: string[];
    publishedAt: string | null;
    source: "arxiv" | "openreview" | "manual";
    sourcePaperId: string;
    sourceUrl: string | null;
    pdfUrl: string | null;
    primaryCategory: string | null;
    directionTags: string[];
  };
  sources: Array<{
    sourceType: "metadata" | "abstract" | "pdf_text";
    sourceUrl: string;
    extractionStatus: string;
    normalizedContent: string | null;
    metadataJson: Record<string, unknown>;
    errorMessage: string | null;
  }>;
};
