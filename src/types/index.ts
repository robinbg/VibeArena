// User types
export interface User {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatar?: string;
  role: 'user' | 'admin';
  rating: number;
  contestsParticipated: number;
  wins: number;
  createdAt: Date;
}

// Contest types
export type CompetitionMode = 'traditional' | 'vibe' | 'hybrid';
export type ContestCategory = 'algorithm' | 'heuristic' | 'data-science';
export type ContestStatus = 'upcoming' | 'active' | 'ended';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'extreme';

/**
 * Bilingual override map keyed by locale ("en" / "zh"). Carried from the
 * backend so the UI can switch language without refetching.
 */
export type LocaleOverrides = Record<
  string,
  { title?: string; description?: string }
>;

export interface Contest {
  id: string;
  title: string;
  description: string;
  category: ContestCategory;
  mode: CompetitionMode;
  status: ContestStatus;
  difficulty: Difficulty;
  startTime: Date;
  endTime: Date;
  duration: number;
  participants: number;
  maxParticipants?: number;
  prize?: string;
  tags: string[];
  problems: Problem[];
  rules: string[];
  scoring: ScoringConfig;
  resourceLimits?: ResourceLimits;
  createdBy: string;
  /** Optional bilingual overrides; resolved at render time by the i18n hook. */
  i18n?: LocaleOverrides;
}

export interface Problem {
  id: string;
  title: string;
  description: string;
  problemType?: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string[];
  examples: Example[];
  testCases: TestCase[];
  timeLimit: number;
  memoryLimit: number;
  points: number;
  hints?: string[];
  /** Optional bilingual overrides; resolved at render time by the i18n hook. */
  i18n?: LocaleOverrides;
}

export interface Example {
  input: string;
  output: string;
  explanation?: string;
}

export interface TestCase {
  id: string;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
  points: number;
}

export interface ScoringConfig {
  type: 'binary' | 'partial' | 'optimization';
  maxScore: number;
  penaltyPerWrongSubmission?: number;
  timePenalty?: boolean;
}

// Resource limits for development and evaluation
export interface ResourceLimits {
  // Development phase limits (Vibe/Hybrid mode)
  development: {
    gpuHours: number;           // GPU hours available (e.g., 2.0 = 2 hours)
    gpuType: string;            // GPU type (e.g., "A10", "A100", "None")
    devTokenPool: number;       // Unified token pool for both AI coding and testing (shared limit)
  };
  // Evaluation phase limits (final submission judging)
  evaluation: {
    maxTokens: number;          // Max tokens per test case evaluation
    totalTokens: number;        // Total tokens for all test cases
    timeoutSeconds: number;     // Timeout per test case
    memoryMB: number;           // Memory limit in MB
  };
  // API configuration
  api: {
    provider: string;           // API provider (e.g., "siliconflow")
    modelPreset?: string;       // Preset name (e.g., "coding", "reasoning")
    models: string[];           // Available model IDs from models.ts
    rateLimit: number;          // Requests per minute
  };
}

// Usage tracking
export interface ResourceUsage {
  contestId: string;
  usedGpuHours: number;
  usedDevTokens: number;        // Total tokens used from dev pool (AI coding + testing combined)
  usedEvalTokens: number;
  lastUpdated: Date;
}

export interface FileNode {
  id: string;
  name: string;
  type: 'file' | 'folder';
  content?: string;
  language?: string;
  children?: FileNode[];
  isOpen?: boolean;
  isReadOnly?: boolean;
}

export type SubmissionStatus = 
  | 'pending' 
  | 'running' 
  | 'accepted' 
  | 'wrong_answer' 
  | 'time_limit' 
  | 'memory_limit' 
  | 'runtime_error' 
  | 'compile_error';

export interface Submission {
  id: string;
  contestId: string;
  problemId: string;
  userId: string;
  username: string;
  language: string;
  code: string;
  status: SubmissionStatus;
  score: number;
  executionTime?: number;
  memoryUsed?: number;
  testCasesPassed: number;
  totalTestCases: number;
  submittedAt: Date;
  errorMessage?: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatar?: string;
  score: number;
  problemsSolved: number;
  totalTime: number;
  submissions: number;
  lastSubmission: Date;
}

export interface LanguageConfig {
  id: string;
  name: string;
  extension: string;
  monacoLanguage: string;
  icon: string;
  template: string;
  runCommand: string;
  compileCommand?: string;
}

export interface AIMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  /** Streamed reasoning_content from thinking models, rendered as a
   * collapsible "Show thinking" section. Empty/undefined when the model
   * does not produce a chain-of-thought channel. */
  reasoning?: string;
  timestamp: Date;
}

export interface AIAssistant {
  enabled: boolean;
  messages: AIMessage[];
  isTyping: boolean;
}

export interface TerminalCommand {
  input: string;
  output: string;
  timestamp: Date;
  exitCode?: number;
}

export interface TerminalState {
  history: TerminalCommand[];
  currentDirectory: string;
  isRunning: boolean;
}

export interface SandboxTemplate {
  category: ContestCategory;
  language: string;
  files: FileNode[];
  defaultOpenFile: string;
  terminalCommands: string[];
}

export interface Notification {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  read: boolean;
  createdAt: Date;
}

export interface LoginFormData {
  email: string;
  password: string;
}

export interface RegisterFormData {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface CreateContestFormData {
  title: string;
  description: string;
  category: ContestCategory;
  mode: CompetitionMode;
  difficulty: Difficulty;
  startTime: string;
  duration: number;
  maxParticipants?: number;
  prize?: string;
  tags: string[];
  rules: string[];
}
