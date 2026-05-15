import { Contest } from '../types';

export const sampleContests: Contest[] = [
  {
    id: 'tsp-challenge',
    title: 'TSP Optimization Challenge',
    description: 'Tackle the classic Traveling Salesman Problem! Given a set of cities and distances, find the shortest possible route that visits each city exactly once and returns to the starting city. Use AI-assisted heuristic approaches to compete for the best solution.',
    category: 'heuristic',
    mode: 'vibe',
    status: 'active',
    difficulty: 'hard',
    startTime: new Date(Date.now() - 86400000),
    endTime: new Date(Date.now() + 86400000 * 6),
    duration: 10080,  // 7 days in minutes
    participants: 128,
    maxParticipants: 500,
    prize: '$1,000 Grand Prize + GPU Credits',
    tags: ['tsp', 'optimization', 'heuristics', 'simulated-annealing', 'ai-assisted'],
    problems: [
      {
        id: 'p1',
        title: 'Traveling Salesman Problem',
        description: 'Given N cities with their 2D coordinates, find the shortest Hamiltonian cycle — a route that visits every city exactly once and returns to the starting city. Your goal is to minimize the total Euclidean distance of the tour.',
        inputFormat: 'First line: integer N (number of cities, 1-indexed)\nFollowing N lines: city_id x_coord y_coord (floating-point coordinates)',
        outputFormat: 'A single line with N space-separated city IDs representing the order of visit. The tour implicitly returns to the first city.',
        constraints: [
          '10 ≤ N ≤ 10,000',
          'Coordinates: 0 ≤ x, y ≤ 1,000,000',
          'All city IDs must appear exactly once',
          'Time limit: 60 seconds per test case',
          'Memory limit: 1024 MB'
        ],
        examples: [
          {
            input: '5\n1 0.0 0.0\n2 1.0 0.0\n3 1.0 1.0\n4 0.0 1.0\n5 0.5 0.5',
            output: '1 2 3 4 5',
            explanation: 'Tour: 1→2→3→4→5→1, total distance ≈ 4.414. The optimal tour for this small example visits cities along the convex hull.'
          }
        ],
        testCases: [
          { id: 't1', input: '5\n1 0.0 0.0\n2 1.0 0.0\n3 1.0 1.0\n4 0.0 1.0\n5 0.5 0.5', expectedOutput: '1 2 3 4 5', isHidden: false, points: 10 },
          { id: 't2', input: '100 cities (hidden)', expectedOutput: 'optimal tour', isHidden: true, points: 30 },
          { id: 't3', input: '1000 cities (hidden)', expectedOutput: 'optimal tour', isHidden: true, points: 30 },
          { id: 't4', input: '5000 cities (hidden)', expectedOutput: 'optimal tour', isHidden: true, points: 30 }
        ],
        timeLimit: 60000,
        memoryLimit: 1024,
        points: 1000000,
        hints: [
          'Start with a greedy nearest-neighbor tour as your baseline',
          'Use 2-opt local search to improve the tour iteratively',
          'Consider simulated annealing or Lin-Kernighan heuristic for near-optimal results',
          'For large instances, try divide-and-conquer approaches',
          'Visualize your tour to spot obvious crossing edges'
        ]
      }
    ],
    rules: [
      'AI assistance is encouraged — use VibeArena Code to help design and optimize your algorithm',
      'Multiple submissions allowed, best score counts',
      'Relative scoring: your distance vs. best known distance',
      'All solutions must complete within the time limit',
      'Token usage is tracked and factored into final ranking tiebreakers'
    ],
    scoring: { type: 'optimization', maxScore: 1000000 },
    resourceLimits: {
      development: {
        gpuHours: 2.0,
        gpuType: 'A10',
        devTokenPool: 1000000
      },
      evaluation: {
        maxTokens: 0,
        totalTokens: 0,
        timeoutSeconds: 60,
        memoryMB: 1024
      },
      api: {
        provider: 'siliconflow',
        modelPreset: 'coding',
        models: [
          'Qwen/Qwen2.5-Coder-7B-Instruct',
          'Qwen/Qwen2.5-Coder-32B-Instruct',
          'deepseek-ai/DeepSeek-V3',
          'deepseek-ai/DeepSeek-R1',
          'moonshotai/Kimi-Dev-72B'
        ],
        rateLimit: 60
      }
    },
    createdBy: 'admin-1'
  },
  {
    id: 'blackbox-optimization',
    title: 'Black-Box Optimization Challenge',
    description: 'Optimize an unknown objective function without access to its formula or gradients! You can only query the function and observe outputs. Design smart sampling and optimization strategies to find the global minimum with limited evaluations.',
    category: 'heuristic',
    mode: 'vibe',
    status: 'active',
    difficulty: 'extreme',
    startTime: new Date(Date.now() - 86400000 * 2),
    endTime: new Date(Date.now() + 86400000 * 5),
    duration: 10080,  // 7 days in minutes
    participants: 97,
    maxParticipants: 300,
    prize: '$800 + Cloud Computing Credits',
    tags: ['black-box', 'bayesian-optimization', 'evolutionary', 'zero-order', 'ai-assisted'],
    problems: [
      {
        id: 'p1',
        title: 'Black-Box Function Minimization',
        description: 'You are given a black-box function f: R^d → R. You cannot see the function\'s formula, derivatives, or internal structure. Your only interaction is to submit query points x ∈ R^d and receive the function value f(x). Your goal is to find the point x* that minimizes f(x) using as few queries as possible.',
        inputFormat: 'First line: two integers d (dimension) and B (budget — maximum number of queries allowed)\nSecond line: d pairs of floats lo_i hi_i defining the search bounds for each dimension [lo_i, hi_i]\nThe black-box function is accessed via the provided evaluate API.',
        outputFormat: 'Your best found point: d space-separated floating-point values representing x*\nThe system will evaluate f(x*) and rank solutions by the achieved minimum value.',
        constraints: [
          '2 ≤ d ≤ 20 (dimensionality)',
          '50 ≤ B ≤ 10,000 (query budget)',
          'Search bounds: -100 ≤ lo_i < hi_i ≤ 100',
          'Function may be multimodal, noisy, or have plateaus',
          'Each query costs 1 unit from your budget',
          'Time limit: 120 seconds per test case',
          'Memory limit: 2048 MB'
        ],
        examples: [
          {
            input: '2 100\n-5.0 5.0 -5.0 5.0',
            output: '0.0 0.0',
            explanation: 'For a 2D function with bounds [-5, 5]², if the minimum is at the origin, the optimal output is (0, 0). With 100 queries, you need an efficient search strategy.'
          }
        ],
        testCases: [
          { id: 't1', input: '2D easy function', expectedOutput: 'near-optimal point', isHidden: false, points: 10 },
          { id: 't2', input: '5D multimodal function (hidden)', expectedOutput: 'near-optimal point', isHidden: true, points: 25 },
          { id: 't3', input: '10D noisy function (hidden)', expectedOutput: 'near-optimal point', isHidden: true, points: 30 },
          { id: 't4', input: '20D high-dimensional function (hidden)', expectedOutput: 'near-optimal point', isHidden: true, points: 35 }
        ],
        timeLimit: 120000,
        memoryLimit: 2048,
        points: 1000000,
        hints: [
          'Bayesian Optimization (e.g., Gaussian Processes + Expected Improvement) is very effective for low-dimensional problems',
          'For higher dimensions, consider CMA-ES (Covariance Matrix Adaptation Evolution Strategy)',
          'Start with Latin Hypercube Sampling for initial exploration',
          'Balance exploration (searching new regions) vs exploitation (refining known good regions)',
          'Consider using surrogate models to reduce the number of expensive function evaluations'
        ]
      }
    ],
    rules: [
      'AI assistance is encouraged — let AI help you implement sophisticated optimization strategies',
      'Multiple submissions allowed, best score counts',
      'Scoring: relative ranking based on the best function value found',
      'Query budget is strictly enforced — exceeding it results in disqualification',
      'Token usage is tracked; efficient use of AI resources improves your tiebreaker rank'
    ],
    scoring: { type: 'optimization', maxScore: 1000000 },
    resourceLimits: {
      development: {
        gpuHours: 2.0,
        gpuType: 'A10',
        devTokenPool: 1500000
      },
      evaluation: {
        maxTokens: 0,
        totalTokens: 0,
        timeoutSeconds: 120,
        memoryMB: 2048
      },
      api: {
        provider: 'siliconflow',
        modelPreset: 'advanced',
        models: [
          'Qwen/Qwen2.5-Coder-7B-Instruct',
          'Qwen/Qwen2.5-Coder-32B-Instruct',
          'deepseek-ai/DeepSeek-V3',
          'deepseek-ai/DeepSeek-R1',
          'moonshotai/Kimi-Dev-72B',
          'zai-org/GLM-4.7'
        ],
        rateLimit: 60
      }
    },
    createdBy: 'admin-1'
  }
];

export function getContestById(id: string): Contest | undefined {
  return sampleContests.find(c => c.id === id);
}

export function getContestsByCategory(category: string): Contest[] {
  if (category === 'all') return sampleContests;
  return sampleContests.filter(c => c.category === category);
}

export function getContestsByStatus(status: string): Contest[] {
  if (status === 'all') return sampleContests;
  return sampleContests.filter(c => c.status === status);
}

export function getContestsByMode(mode: string): Contest[] {
  if (mode === 'all') return sampleContests;
  return sampleContests.filter(c => c.mode === mode);
}
