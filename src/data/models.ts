// AI Model definitions with token consumption multipliers
// All models consume tokens from the unified dev pool at different rates

export interface AIModel {
  id: string;
  name: string;
  provider: string;
  type: 'chat' | 'vision' | 'code' | 'reasoning' | 'embedding';
  tokenMultiplier: number;  // Multiplier for token consumption (1x = base rate)
  contextLength: number;
  capabilities: string[];
  tier: 'lite' | 'standard' | 'advanced' | 'flagship';
  description: string;
  descriptionZh: string;
}

// Get token multiplier for a model
export function getTokenMultiplier(model: AIModel): number {
  return model.tokenMultiplier;
}

// All available models from SiliconFlow (Chinese open-source models)
// Token multiplier represents relative consumption rate (1x = base, 2x = double consumption, etc.)
export const availableModels: AIModel[] = [
  // === LITE TIER MODELS (1x multiplier) ===
  {
    id: 'Qwen/Qwen3-8B',
    name: 'Qwen3-8B',
    provider: 'Qwen',
    type: 'chat',
    tokenMultiplier: 1,
    contextLength: 32768,
    capabilities: ['chat', 'reasoning'],
    tier: 'lite',
    description: 'Qwen3 8B parameter model, good for general chat',
    descriptionZh: 'Qwen3 80亿参数模型，适合通用对话'
  },
  {
    id: 'Qwen/Qwen2.5-7B-Instruct',
    name: 'Qwen2.5-7B-Instruct',
    provider: 'Qwen',
    type: 'chat',
    tokenMultiplier: 1,
    contextLength: 32768,
    capabilities: ['chat', 'instruction-following'],
    tier: 'lite',
    description: 'Qwen2.5 7B instruction-tuned model',
    descriptionZh: 'Qwen2.5 70亿参数指令微调模型'
  },
  {
    id: 'Qwen/Qwen2.5-Coder-7B-Instruct',
    name: 'Qwen2.5-Coder-7B',
    provider: 'Qwen',
    type: 'code',
    tokenMultiplier: 1,
    contextLength: 32768,
    capabilities: ['code-generation', 'code-completion'],
    tier: 'lite',
    description: 'Qwen2.5 Coder 7B, specialized for coding tasks',
    descriptionZh: 'Qwen2.5 Coder 70亿参数，专为编程任务优化'
  },
  {
    id: 'deepseek-ai/DeepSeek-R1-Distill-Qwen-7B',
    name: 'DeepSeek-R1-Distill-7B',
    provider: 'DeepSeek',
    type: 'reasoning',
    tokenMultiplier: 1,
    contextLength: 32768,
    capabilities: ['reasoning', 'math'],
    tier: 'lite',
    description: 'DeepSeek R1 distilled to 7B, good reasoning ability',
    descriptionZh: 'DeepSeek R1 蒸馏到70亿参数，推理能力强'
  },
  {
    id: 'THUDM/glm-4-9b-chat',
    name: 'GLM-4-9B-Chat',
    provider: 'Zhipu',
    type: 'chat',
    tokenMultiplier: 1,
    contextLength: 131072,
    capabilities: ['chat', 'long-context'],
    tier: 'lite',
    description: 'GLM-4 9B model with 128K context',
    descriptionZh: 'GLM-4 90亿参数模型，支持128K上下文'
  },
  {
    id: 'THUDM/GLM-Z1-9B-0414',
    name: 'GLM-Z1-9B',
    provider: 'Zhipu',
    type: 'reasoning',
    tokenMultiplier: 1,
    contextLength: 32768,
    capabilities: ['reasoning', 'math'],
    tier: 'lite',
    description: 'GLM-Z1 9B reasoning model',
    descriptionZh: 'GLM-Z1 90亿参数推理模型'
  },
  {
    id: 'THUDM/GLM-4.1V-9B-Thinking',
    name: 'GLM-4.1V-9B-Thinking',
    provider: 'Zhipu',
    type: 'vision',
    tokenMultiplier: 1,
    contextLength: 32768,
    capabilities: ['vision', 'reasoning'],
    tier: 'lite',
    description: 'GLM-4.1V 9B multimodal thinking model',
    descriptionZh: 'GLM-4.1V 90亿参数多模态思维模型'
  },

  // === STANDARD TIER MODELS (2x multiplier) ===
  {
    id: 'Qwen/Qwen2.5-32B-Instruct',
    name: 'Qwen2.5-32B-Instruct',
    provider: 'Qwen',
    type: 'chat',
    tokenMultiplier: 2,
    contextLength: 32768,
    capabilities: ['chat', 'instruction-following', 'reasoning'],
    tier: 'standard',
    description: 'Qwen2.5 32B with balanced performance',
    descriptionZh: 'Qwen2.5 320亿参数，性能均衡'
  },
  {
    id: 'Qwen/Qwen2.5-Coder-32B-Instruct',
    name: 'Qwen2.5-Coder-32B',
    provider: 'Qwen',
    type: 'code',
    tokenMultiplier: 2,
    contextLength: 32768,
    capabilities: ['code-generation', 'code-review', 'debugging'],
    tier: 'standard',
    description: 'Qwen2.5 Coder 32B, excellent for complex coding',
    descriptionZh: 'Qwen2.5 Coder 320亿参数，复杂编程任务表现优异'
  },
  {
    id: 'deepseek-ai/DeepSeek-R1-Distill-Qwen-32B',
    name: 'DeepSeek-R1-Distill-32B',
    provider: 'DeepSeek',
    type: 'reasoning',
    tokenMultiplier: 2,
    contextLength: 32768,
    capabilities: ['reasoning', 'math', 'code'],
    tier: 'standard',
    description: 'DeepSeek R1 distilled to 32B, strong reasoning',
    descriptionZh: 'DeepSeek R1 蒸馏到320亿参数，推理能力强'
  },
  {
    id: 'THUDM/GLM-4-32B-0414',
    name: 'GLM-4-32B',
    provider: 'Zhipu',
    type: 'chat',
    tokenMultiplier: 2,
    contextLength: 131072,
    capabilities: ['chat', 'long-context', 'reasoning'],
    tier: 'standard',
    description: 'GLM-4 32B with 128K context',
    descriptionZh: 'GLM-4 320亿参数，支持128K上下文'
  },
  {
    id: 'Qwen/Qwen2.5-VL-32B-Instruct',
    name: 'Qwen2.5-VL-32B',
    provider: 'Qwen',
    type: 'vision',
    tokenMultiplier: 2,
    contextLength: 32768,
    capabilities: ['vision', 'image-understanding', 'ocr'],
    tier: 'standard',
    description: 'Qwen2.5 Vision-Language 32B',
    descriptionZh: 'Qwen2.5 视觉语言 320亿参数'
  },
  {
    id: 'Qwen/QwQ-32B',
    name: 'QwQ-32B',
    provider: 'Qwen',
    type: 'reasoning',
    tokenMultiplier: 3,
    contextLength: 32768,
    capabilities: ['reasoning', 'math', 'logic'],
    tier: 'standard',
    description: 'QwQ 32B specialized reasoning model',
    descriptionZh: 'QwQ 320亿参数专业推理模型'
  },
  {
    id: 'Qwen/Qwen3-32B',
    name: 'Qwen3-32B',
    provider: 'Qwen',
    type: 'chat',
    tokenMultiplier: 3,
    contextLength: 32768,
    capabilities: ['chat', 'reasoning', 'instruction-following'],
    tier: 'standard',
    description: 'Qwen3 32B latest generation model',
    descriptionZh: 'Qwen3 320亿参数最新一代模型'
  },
  {
    id: 'THUDM/GLM-Z1-32B-0414',
    name: 'GLM-Z1-32B',
    provider: 'Zhipu',
    type: 'reasoning',
    tokenMultiplier: 3,
    contextLength: 32768,
    capabilities: ['reasoning', 'math', 'code'],
    tier: 'standard',
    description: 'GLM-Z1 32B reasoning model',
    descriptionZh: 'GLM-Z1 320亿参数推理模型'
  },

  // === ADVANCED TIER MODELS (4-5x multiplier) ===
  {
    id: 'Qwen/Qwen2.5-72B-Instruct',
    name: 'Qwen2.5-72B-Instruct',
    provider: 'Qwen',
    type: 'chat',
    tokenMultiplier: 4,
    contextLength: 32768,
    capabilities: ['chat', 'reasoning', 'instruction-following'],
    tier: 'advanced',
    description: 'Qwen2.5 72B flagship instruction model',
    descriptionZh: 'Qwen2.5 720亿参数旗舰指令模型'
  },
  {
    id: 'Qwen/Qwen2.5-VL-72B-Instruct',
    name: 'Qwen2.5-VL-72B',
    provider: 'Qwen',
    type: 'vision',
    tokenMultiplier: 4,
    contextLength: 32768,
    capabilities: ['vision', 'image-understanding', 'ocr', 'reasoning'],
    tier: 'advanced',
    description: 'Qwen2.5 Vision-Language 72B flagship',
    descriptionZh: 'Qwen2.5 视觉语言 720亿参数旗舰版'
  },
  {
    id: 'Qwen/Qwen3-VL-32B-Instruct',
    name: 'Qwen3-VL-32B',
    provider: 'Qwen',
    type: 'vision',
    tokenMultiplier: 3,
    contextLength: 32768,
    capabilities: ['vision', 'image-understanding', 'multimodal'],
    tier: 'advanced',
    description: 'Qwen3 Vision-Language 32B',
    descriptionZh: 'Qwen3 视觉语言 320亿参数'
  },
  {
    id: 'deepseek-ai/DeepSeek-V3',
    name: 'DeepSeek-V3',
    provider: 'DeepSeek',
    type: 'chat',
    tokenMultiplier: 5,
    contextLength: 65536,
    capabilities: ['chat', 'code', 'reasoning', 'vibe-coding'],
    tier: 'advanced',
    description: 'DeepSeek V3 flagship model, excellent for coding',
    descriptionZh: 'DeepSeek V3 旗舰模型，编程能力优异'
  },
  {
    id: 'deepseek-ai/DeepSeek-V3.2',
    name: 'DeepSeek-V3.2',
    provider: 'DeepSeek',
    type: 'chat',
    tokenMultiplier: 3,
    contextLength: 65536,
    capabilities: ['chat', 'code', 'reasoning', 'vibe-coding', 'long-context'],
    tier: 'advanced',
    description: 'DeepSeek V3.2 latest version, improved efficiency',
    descriptionZh: 'DeepSeek V3.2 最新版本，效率提升'
  },
  {
    id: 'MiniMaxAI/MiniMax-M2',
    name: 'MiniMax-M2',
    provider: 'MiniMax',
    type: 'chat',
    tokenMultiplier: 5,
    contextLength: 1000000,
    capabilities: ['chat', 'agent', 'code', 'vibe-coding'],
    tier: 'advanced',
    description: 'MiniMax M2, excellent Agent and coding capabilities',
    descriptionZh: 'MiniMax M2，出色的Agent和编程能力'
  },
  {
    id: 'moonshotai/Kimi-Dev-72B',
    name: 'Kimi-Dev-72B',
    provider: 'Moonshot',
    type: 'code',
    tokenMultiplier: 5,
    contextLength: 131072,
    capabilities: ['code', 'agent', 'vibe-coding', 'long-context'],
    tier: 'advanced',
    description: 'Kimi Dev 72B, specialized for development',
    descriptionZh: 'Kimi Dev 720亿参数，专为开发优化'
  },

  // === FLAGSHIP TIER MODELS (8-12x multiplier) ===
  {
    id: 'deepseek-ai/DeepSeek-R1',
    name: 'DeepSeek-R1',
    provider: 'DeepSeek',
    type: 'reasoning',
    tokenMultiplier: 10,
    contextLength: 65536,
    capabilities: ['reasoning', 'math', 'code', 'logic'],
    tier: 'flagship',
    description: 'DeepSeek R1, state-of-the-art reasoning model',
    descriptionZh: 'DeepSeek R1，最先进的推理模型'
  },
  {
    id: 'moonshotai/Kimi-K2-Thinking',
    name: 'Kimi-K2-Thinking',
    provider: 'Moonshot',
    type: 'reasoning',
    tokenMultiplier: 10,
    contextLength: 131072,
    capabilities: ['reasoning', 'math', 'long-context'],
    tier: 'flagship',
    description: 'Kimi K2 Thinking, excellent reasoning with long context',
    descriptionZh: 'Kimi K2 Thinking，出色的推理能力和长上下文'
  },
  {
    id: 'zai-org/GLM-4.7',
    name: 'GLM-4.7',
    provider: 'Zhipu',
    type: 'chat',
    tokenMultiplier: 10,
    contextLength: 131072,
    capabilities: ['chat', 'code', 'reasoning', 'vibe-coding', 'long-context'],
    tier: 'flagship',
    description: 'GLM-4.7 flagship model, all-round capabilities',
    descriptionZh: 'GLM-4.7 旗舰模型，全能型'
  },
  {
    id: 'zai-org/GLM-4.6',
    name: 'GLM-4.6',
    provider: 'Zhipu',
    type: 'chat',
    tokenMultiplier: 8,
    contextLength: 131072,
    capabilities: ['chat', 'code', 'vibe-coding'],
    tier: 'flagship',
    description: 'GLM-4.6, strong general and coding abilities',
    descriptionZh: 'GLM-4.6，强大的通用和编程能力'
  },
  {
    id: 'deepseek-ai/DeepSeek-V3.1-Terminus',
    name: 'DeepSeek-V3.1-Terminus',
    provider: 'DeepSeek',
    type: 'chat',
    tokenMultiplier: 8,
    contextLength: 65536,
    capabilities: ['chat', 'code', 'reasoning', 'vibe-coding', 'long-context'],
    tier: 'flagship',
    description: 'DeepSeek V3.1 Terminus, flagship performance',
    descriptionZh: 'DeepSeek V3.1 Terminus，旗舰性能'
  },
  {
    id: 'MiniMaxAI/MiniMax-M1-80k',
    name: 'MiniMax-M1-80k',
    provider: 'MiniMax',
    type: 'reasoning',
    tokenMultiplier: 10,
    contextLength: 1000000,
    capabilities: ['reasoning', 'long-context', 'agent'],
    tier: 'flagship',
    description: 'MiniMax M1 with 1M context, reasoning focused',
    descriptionZh: 'MiniMax M1 支持100万上下文，专注推理'
  },
  {
    id: 'Qwen/Qwen3-Coder-480B-A35B-Instruct',
    name: 'Qwen3-Coder-480B',
    provider: 'Qwen',
    type: 'code',
    tokenMultiplier: 12,
    contextLength: 32768,
    capabilities: ['code', 'vibe-coding', 'agent'],
    tier: 'flagship',
    description: 'Qwen3 Coder 480B MoE, ultimate coding model',
    descriptionZh: 'Qwen3 Coder 4800亿参数MoE，终极编程模型'
  },
  {
    id: 'moonshotai/Kimi-K2.5',
    name: 'Kimi-K2.5',
    provider: 'Moonshot',
    type: 'code',
    tokenMultiplier: 12,
    contextLength: 131072,
    capabilities: ['code', 'vibe-coding', 'agent', 'reasoning'],
    tier: 'flagship',
    description: 'Kimi K2.5, latest flagship with vibe coding',
    descriptionZh: 'Kimi K2.5，最新旗舰版支持Vibe编程'
  }
];

// Get models by tier
export function getModelsByTier(tier: AIModel['tier']): AIModel[] {
  return availableModels.filter(m => m.tier === tier);
}

// Get models by type
export function getModelsByType(type: AIModel['type']): AIModel[] {
  return availableModels.filter(m => m.type === type);
}

// Get models by capability
export function getModelsByCapability(capability: string): AIModel[] {
  return availableModels.filter(m => m.capabilities.includes(capability));
}

// Get model by ID
export function getModelById(id: string): AIModel | undefined {
  return availableModels.find(m => m.id === id);
}

// Convert real tokens used to pool token consumption based on model multiplier
// Example: Using 1000 tokens with a 5x model consumes 5000 from the pool
export function realTokensToPoolTokens(model: AIModel, tokensUsed: number): number {
  return Math.ceil(tokensUsed * model.tokenMultiplier);
}

// Calculate how many real tokens you can use given remaining pool tokens
export function poolTokensToRealTokens(model: AIModel, poolTokens: number): number {
  return Math.floor(poolTokens / model.tokenMultiplier);
}

// Suggested model presets for different competition types
export const modelPresets = {
  // Lite preset - only 1x multiplier models (most economical)
  lite: [
    'Qwen/Qwen3-8B',
    'Qwen/Qwen2.5-Coder-7B-Instruct',
    'deepseek-ai/DeepSeek-R1-Distill-Qwen-7B',
    'THUDM/glm-4-9b-chat'
  ],
  
  // Standard preset for general competitions (1x-3x models)
  standard: [
    'Qwen/Qwen2.5-Coder-7B-Instruct',
    'Qwen/Qwen2.5-32B-Instruct',
    'Qwen/Qwen2.5-Coder-32B-Instruct',
    'deepseek-ai/DeepSeek-R1-Distill-Qwen-32B',
    'Qwen/QwQ-32B'
  ],
  
  // Coding focused preset
  coding: [
    'Qwen/Qwen2.5-Coder-7B-Instruct',
    'Qwen/Qwen2.5-Coder-32B-Instruct',
    'deepseek-ai/DeepSeek-V3',
    'moonshotai/Kimi-Dev-72B',
    'Qwen/Qwen3-Coder-480B-A35B-Instruct'
  ],
  
  // Reasoning focused preset
  reasoning: [
    'deepseek-ai/DeepSeek-R1-Distill-Qwen-7B',
    'THUDM/GLM-Z1-9B-0414',
    'Qwen/QwQ-32B',
    'deepseek-ai/DeepSeek-R1',
    'moonshotai/Kimi-K2-Thinking'
  ],
  
  // Vision/Multimodal preset
  vision: [
    'THUDM/GLM-4.1V-9B-Thinking',
    'Qwen/Qwen2.5-VL-32B-Instruct',
    'Qwen/Qwen3-VL-32B-Instruct',
    'Qwen/Qwen2.5-VL-72B-Instruct'
  ],
  
  // Advanced all-access preset (includes flagship models)
  advanced: [
    'Qwen/Qwen2.5-Coder-32B-Instruct',
    'deepseek-ai/DeepSeek-V3.2',
    'deepseek-ai/DeepSeek-R1',
    'moonshotai/Kimi-K2-Thinking',
    'zai-org/GLM-4.7',
    'MiniMaxAI/MiniMax-M2',
    'moonshotai/Kimi-K2.5'
  ]
};

// Get preset models
export function getPresetModels(preset: keyof typeof modelPresets): AIModel[] {
  const modelIds = modelPresets[preset];
  return modelIds.map(id => getModelById(id)).filter(Boolean) as AIModel[];
}
