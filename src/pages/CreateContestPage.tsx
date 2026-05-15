import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { 
  ArrowLeft, ArrowRight, Code2, Sparkles, Zap,
  Brain, Target, Cpu, Plus, X, Save, AlertCircle, Gauge,
  Upload, FileText, Database, FileCode, Trash2, CheckCircle
} from 'lucide-react';
import { CompetitionMode, ContestCategory, Difficulty } from '../types';
import { modelPresets, availableModels } from '../data/models';

const getSteps = (t: (key: string) => string) => [
  t('createContest.steps.basic'),
  t('createContest.steps.resources'),
  t('createContest.steps.data'),
  t('createContest.steps.problem'),
  t('createContest.steps.review')
];

// Data file type definition
interface DataFile {
  id: string;
  name: string;
  size: number;
  type: string;
  uploadedAt: Date;
}

const getModeOptions = (t: (key: string) => string) => [
  { id: 'traditional', label: t('contest.mode.traditional'), icon: Code2, description: 'Classic competitive programming without AI assistance', color: 'border-blue-500 bg-blue-900/20' },
  { id: 'vibe', label: t('contest.mode.vibe'), icon: Sparkles, description: 'AI-assisted coding with VibeArena Code', color: 'border-purple-500 bg-purple-900/20' },
  { id: 'hybrid', label: t('contest.mode.hybrid'), icon: Zap, description: 'Start traditional, unlock AI assistance later', color: 'border-orange-500 bg-orange-900/20' }
];

const getCategoryOptions = (t: (key: string) => string) => [
  { id: 'algorithm', label: t('contest.category.algorithm'), icon: Brain, description: 'Classic algorithmic challenges' },
  { id: 'heuristic', label: t('contest.category.heuristic'), icon: Target, description: 'Optimization problems' },
  { id: 'data-science', label: t('contest.category.dataScience'), icon: Cpu, description: 'ML and analytics challenges' }
];

const getDifficultyOptions = (t: (key: string) => string): { id: Difficulty; label: string; color: string }[] => [
  { id: 'easy', label: t('contest.difficulty.easy'), color: 'text-green-400 border-green-500' },
  { id: 'medium', label: t('contest.difficulty.medium'), color: 'text-yellow-400 border-yellow-500' },
  { id: 'hard', label: t('contest.difficulty.hard'), color: 'text-orange-400 border-orange-500' },
  { id: 'extreme', label: 'Extreme', color: 'text-red-400 border-red-500' }
];

export default function CreateContestPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(0);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    mode: 'traditional' as CompetitionMode,
    category: 'algorithm' as ContestCategory,
    difficulty: 'medium' as Difficulty,
    startDateTime: '',      // Combined date and time: YYYY-MM-DDTHH:mm
    endDateTime: '',        // Combined date and time: YYYY-MM-DDTHH:mm
    maxParticipants: 500,
    prize: '',
    tags: [] as string[],
    rules: ['Standard competitive programming rules apply'] as string[],
    problems: [] as { title: string; points: number }[],
    // Resource configuration
    resources: {
      gpuEnabled: false,
      gpuType: 'A10' as string,
      gpuHours: 2,
      devTokenPool: 500000,   // 500K tokens
      modelPreset: 'standard' as keyof typeof modelPresets,
      selectedModels: [] as string[],
      rateLimit: 60,
      // Evaluation limits
      evalMaxTokens: 10000,
      evalTotalTokens: 50000,
      evalTimeout: 60,
      evalMemory: 512
    },
    // Data configuration - varies by category
    data: {
      // Algorithm contest data
      sampleInputs: [] as DataFile[],
      sampleOutputs: [] as DataFile[],
      testInputs: [] as DataFile[],
      testOutputs: [] as DataFile[],
      checker: null as DataFile | null,          // Custom checker script
      // Heuristic contest data
      heuristicInputs: [] as DataFile[],
      evaluator: null as DataFile | null,        // Evaluation script
      visualizer: null as DataFile | null,       // Optional visualizer
      // Data science contest data
      trainingData: [] as DataFile[],
      validationData: [] as DataFile[],
      validationLabels: null as DataFile | null,
      scoringScript: null as DataFile | null,
      sampleSubmission: null as DataFile | null,
      // Common
      statement: null as DataFile | null,        // Problem statement PDF/MD
      starterCode: [] as DataFile[]              // Starter code templates
    }
  });
  const [tagInput, setTagInput] = useState('');
  const [ruleInput, setRuleInput] = useState('');

  const handleInputChange = (field: string, value: string | number | boolean) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleResourceChange = (field: string, value: string | number | boolean | string[]) => {
    setFormData(prev => ({
      ...prev,
      resources: { ...prev.resources, [field]: value }
    }));
  };

  // When model preset changes, auto-select its models
  const handlePresetChange = (preset: keyof typeof modelPresets) => {
    const presetModels = modelPresets[preset];
    setFormData(prev => ({
      ...prev,
      resources: {
        ...prev.resources,
        modelPreset: preset,
        selectedModels: presetModels
      }
    }));
  };

  // Toggle individual model selection
  const toggleModelSelection = (modelId: string) => {
    setFormData(prev => {
      const current = prev.resources.selectedModels;
      const newSelection = current.includes(modelId)
        ? current.filter(id => id !== modelId)
        : [...current, modelId];
      return {
        ...prev,
        resources: { ...prev.resources, selectedModels: newSelection }
      };
    });
  };

  // File upload handlers
  const handleFileUpload = (
    field: keyof typeof formData.data,
    files: FileList | null,
    multiple: boolean = true
  ) => {
    if (!files || files.length === 0) return;

    const newFiles: DataFile[] = Array.from(files).map(file => ({
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      uploadedAt: new Date()
    }));

    setFormData(prev => {
      const currentValue = prev.data[field];
      if (multiple && Array.isArray(currentValue)) {
        return {
          ...prev,
          data: { ...prev.data, [field]: [...currentValue, ...newFiles] }
        };
      } else {
        return {
          ...prev,
          data: { ...prev.data, [field]: newFiles[0] || null }
        };
      }
    });
  };

  const removeDataFile = (field: keyof typeof formData.data, fileId?: string) => {
    setFormData(prev => {
      const currentValue = prev.data[field];
      if (Array.isArray(currentValue) && fileId) {
        return {
          ...prev,
          data: { ...prev.data, [field]: currentValue.filter(f => f.id !== fileId) }
        };
      } else {
        return {
          ...prev,
          data: { ...prev.data, [field]: Array.isArray(currentValue) ? [] : null }
        };
      }
    });
  };

  // Format file size
  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const addTag = () => {
    if (tagInput.trim() && !formData.tags.includes(tagInput.trim())) {
      setFormData(prev => ({ ...prev, tags: [...prev.tags, tagInput.trim()] }));
      setTagInput('');
    }
  };

  const removeTag = (tag: string) => {
    setFormData(prev => ({ ...prev, tags: prev.tags.filter(t => t !== tag) }));
  };

  const addRule = () => {
    if (ruleInput.trim()) {
      setFormData(prev => ({ ...prev, rules: [...prev.rules, ruleInput.trim()] }));
      setRuleInput('');
    }
  };

  const removeRule = (index: number) => {
    setFormData(prev => ({ ...prev, rules: prev.rules.filter((_, i) => i !== index) }));
  };

  const addProblem = () => {
    setFormData(prev => ({
      ...prev,
      problems: [...prev.problems, { title: `Problem ${prev.problems.length + 1}`, points: 100 }]
    }));
  };

  const updateProblem = (index: number, field: string, value: string | number) => {
    setFormData(prev => ({
      ...prev,
      problems: prev.problems.map((p, i) => i === index ? { ...p, [field]: value } : p)
    }));
  };

  const removeProblem = (index: number) => {
    setFormData(prev => ({ ...prev, problems: prev.problems.filter((_, i) => i !== index) }));
  };

  const handleSubmit = () => {
    // In a real app, this would submit to an API
    console.log('Creating contest:', formData);
    alert('Contest created successfully!');
    navigate('/admin');
  };

  const canProceed = () => {
    switch (currentStep) {
      case 0: // Basic info
        return formData.title.trim() && formData.description.trim();
      case 1: // Resources
        return formData.startDateTime && formData.endDateTime;
      case 2: // Data upload
        return true; // Data is optional but recommended
      case 3: // Problems
        return true;
      case 4: // Review
        return true;
      default:
        return true;
    }
  };

  // Check if current mode needs AI resources
  const needsAIResources = formData.mode === 'vibe' || formData.mode === 'hybrid';

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Link 
        to="/admin"
        className="inline-flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Admin Console
      </Link>

      <div className="mb-8">
        <h1 className="text-3xl font-bold text-white mb-2">{t('createContest.title')}</h1>
        <p className="text-gray-400">Set up a new coding competition for the arena</p>
      </div>

      {/* Progress Steps */}
      <div className="flex items-center justify-between mb-8">
        {getSteps(t).map((step, i) => (
          <div key={step} className="flex items-center">
            <div className={`flex items-center gap-2 ${
              i <= currentStep ? 'text-purple-400' : 'text-gray-600'
            }`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                i < currentStep ? 'bg-purple-600 text-white' :
                i === currentStep ? 'bg-purple-900 border-2 border-purple-500 text-purple-400' :
                'bg-gray-800 text-gray-600'
              }`}>
                {i < currentStep ? '✓' : i + 1}
              </div>
              <span className="font-medium hidden sm:block">{step}</span>
            </div>
            {i < getSteps(t).length - 1 && (
              <div className={`w-16 sm:w-24 h-0.5 mx-2 ${
                i < currentStep ? 'bg-purple-600' : 'bg-gray-800'
              }`} />
            )}
          </div>
        ))}
      </div>

      <div className="card-dark p-8">
        {/* Step 1: Basic Info */}
        {currentStep === 0 && (
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                {t('createContest.basic.title')} *
              </label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => handleInputChange('title', e.target.value)}
                className="input-dark"
                placeholder={t('createContest.basic.titlePlaceholder')}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                {t('createContest.basic.description')} *
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => handleInputChange('description', e.target.value)}
                className="input-dark h-32 resize-none"
                placeholder={t('createContest.basic.descriptionPlaceholder')}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-3">
                {t('createContest.basic.mode')} *
              </label>
              <div className="grid grid-cols-3 gap-4">
                {getModeOptions(t).map(mode => (
                  <button
                    key={mode.id}
                    onClick={() => handleInputChange('mode', mode.id)}
                    className={`p-4 rounded-lg border-2 text-left transition-all ${
                      formData.mode === mode.id
                        ? mode.color
                        : 'border-gray-700 hover:border-gray-600'
                    }`}
                  >
                    <mode.icon className="w-6 h-6 mb-2" />
                    <p className="font-medium text-white">{mode.label}</p>
                    <p className="text-xs text-gray-500 mt-1">{mode.description}</p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-3">
                {t('createContest.basic.category')} *
              </label>
              <div className="grid grid-cols-3 gap-4">
                {getCategoryOptions(t).map(cat => (
                  <button
                    key={cat.id}
                    onClick={() => handleInputChange('category', cat.id)}
                    className={`p-4 rounded-lg border-2 text-left transition-all ${
                      formData.category === cat.id
                        ? 'border-purple-500 bg-purple-900/20'
                        : 'border-gray-700 hover:border-gray-600'
                    }`}
                  >
                    <cat.icon className="w-6 h-6 mb-2" />
                    <p className="font-medium text-white">{cat.label}</p>
                    <p className="text-xs text-gray-500 mt-1">{cat.description}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Settings & Resources */}
        {currentStep === 1 && (
          <div className="space-y-8">
            {/* Time Settings */}
            <div>
              <h3 className="text-lg font-medium text-white mb-4 flex items-center gap-2">
                <span className="text-purple-400">1.</span> {t('createContest.basic.startTime')} & {t('createContest.basic.endTime')}
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    {t('createContest.basic.startTime')} *
                  </label>
                  <input
                    type="datetime-local"
                    value={formData.startDateTime}
                    onChange={(e) => handleInputChange('startDateTime', e.target.value)}
                    className="input-dark"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    {t('createContest.basic.endTime')} *
                  </label>
                  <input
                    type="datetime-local"
                    value={formData.endDateTime}
                    onChange={(e) => handleInputChange('endDateTime', e.target.value)}
                    className="input-dark"
                  />
                </div>
              </div>
            </div>

            {/* Basic Settings */}
            <div>
              <h3 className="text-lg font-medium text-white mb-4 flex items-center gap-2">
                <span className="text-purple-400">2.</span> {t('createContest.basic.difficulty')}
              </h3>
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Max Participants
                  </label>
                  <input
                    type="number"
                    value={formData.maxParticipants}
                    onChange={(e) => handleInputChange('maxParticipants', parseInt(e.target.value))}
                    className="input-dark"
                    min={10}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Prize (optional)
                  </label>
                  <input
                    type="text"
                    value={formData.prize}
                    onChange={(e) => handleInputChange('prize', e.target.value)}
                    className="input-dark"
                    placeholder="e.g., $500 Grand Prize"
                  />
                </div>
              </div>
              <div className="flex gap-3">
                {getDifficultyOptions(t).map(diff => (
                  <button
                    key={diff.id}
                    onClick={() => handleInputChange('difficulty', diff.id)}
                    className={`px-4 py-2 rounded-lg border-2 font-medium transition-all ${
                      formData.difficulty === diff.id
                        ? `${diff.color} bg-gray-800`
                        : 'border-gray-700 text-gray-400 hover:border-gray-600'
                    }`}
                  >
                    {diff.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Resource Configuration - Only for Vibe/Hybrid modes */}
            {needsAIResources && (
              <div className="border-t border-gray-800 pt-6">
                <h3 className="text-lg font-medium text-white mb-4 flex items-center gap-2">
                  <Gauge className="w-5 h-5 text-cyan-400" />
                  <span className="text-purple-400">3.</span> {t('resources.title')}
                </h3>

                {/* GPU Configuration */}
                <div className="bg-gray-800/30 rounded-lg p-4 mb-4">
                  <div className="flex items-center justify-between mb-4">
                    <label className="text-sm font-medium text-gray-300">
                      {t('resources.gpuHours')}
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.resources.gpuEnabled}
                        onChange={(e) => handleResourceChange('gpuEnabled', e.target.checked)}
                        className="w-4 h-4 rounded border-gray-600 bg-gray-700 text-purple-500 focus:ring-purple-500"
                      />
                      <span className="text-sm text-gray-400">{t('createContest.resources.gpuEnabled')}</span>
                    </label>
                  </div>
                  
                  {formData.resources.gpuEnabled && (
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">{t('resources.gpuType')}</label>
                        <select
                          value={formData.resources.gpuType}
                          onChange={(e) => handleResourceChange('gpuType', e.target.value)}
                          className="input-dark text-sm"
                        >
                          <option value="A10">NVIDIA A10 (24GB)</option>
                          <option value="A100">NVIDIA A100 (40GB)</option>
                          <option value="H100">NVIDIA H100 (80GB)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">{t('resources.gpuHours')}</label>
                        <input
                          type="number"
                          value={formData.resources.gpuHours}
                          onChange={(e) => handleResourceChange('gpuHours', parseFloat(e.target.value))}
                          className="input-dark text-sm"
                          min={0.5}
                          max={100}
                          step={0.5}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Development Phase - Token Pool */}
                <div className="bg-gray-800/30 rounded-lg p-4 mb-4">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-2 h-2 bg-purple-500 rounded-full"></div>
                    <label className="text-sm font-medium text-gray-300">
                      {t('resources.developmentPhase')}
                    </label>
                  </div>
                  <p className="text-xs text-gray-500 mb-3">{t('resources.devTokenPoolHint')}</p>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">{t('resources.devTokenPool')} (K)</label>
                      <input
                        type="number"
                        value={formData.resources.devTokenPool / 1000}
                        onChange={(e) => handleResourceChange('devTokenPool', parseInt(e.target.value) * 1000)}
                        className="input-dark text-sm"
                        min={100}
                        step={100}
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">{t('resources.rateLimit')}</label>
                      <input
                        type="number"
                        value={formData.resources.rateLimit}
                        onChange={(e) => handleResourceChange('rateLimit', parseInt(e.target.value))}
                        className="input-dark text-sm"
                        min={10}
                        max={300}
                      />
                    </div>
                  </div>
                </div>

                {/* Evaluation Phase */}
                <div className="bg-gray-800/30 rounded-lg p-4 mb-4">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-2 h-2 bg-orange-500 rounded-full"></div>
                    <label className="text-sm font-medium text-gray-300">
                      {t('resources.evaluationPhase')}
                    </label>
                  </div>
                  <p className="text-xs text-gray-500 mb-3">{t('resources.evalPhaseHint')}</p>
                  <div className="grid grid-cols-2 gap-4 mb-3">
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">{t('resources.evalMaxTokens')} (K)</label>
                      <input
                        type="number"
                        value={formData.resources.evalMaxTokens / 1000}
                        onChange={(e) => handleResourceChange('evalMaxTokens', parseInt(e.target.value) * 1000)}
                        className="input-dark text-sm"
                        min={1}
                        step={1}
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">{t('resources.evalTotalTokens')} (K)</label>
                      <input
                        type="number"
                        value={formData.resources.evalTotalTokens / 1000}
                        onChange={(e) => handleResourceChange('evalTotalTokens', parseInt(e.target.value) * 1000)}
                        className="input-dark text-sm"
                        min={10}
                        step={10}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">{t('resources.evalTimeout')} (s)</label>
                      <input
                        type="number"
                        value={formData.resources.evalTimeout}
                        onChange={(e) => handleResourceChange('evalTimeout', parseInt(e.target.value))}
                        className="input-dark text-sm"
                        min={10}
                        max={600}
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">{t('resources.evalMemory')} (MB)</label>
                      <input
                        type="number"
                        value={formData.resources.evalMemory}
                        onChange={(e) => handleResourceChange('evalMemory', parseInt(e.target.value))}
                        className="input-dark text-sm"
                        min={128}
                        max={8192}
                        step={128}
                      />
                    </div>
                  </div>
                </div>

                {/* Model Selection */}
                <div className="bg-gray-800/30 rounded-lg p-4">
                  <label className="block text-sm font-medium text-gray-300 mb-3">
                    {t('resources.availableModels')}
                  </label>
                  
                  {/* Preset Selection */}
                  <div className="flex gap-2 mb-4 flex-wrap">
                    {(Object.keys(modelPresets) as Array<keyof typeof modelPresets>).map(preset => (
                      <button
                        key={preset}
                        onClick={() => handlePresetChange(preset)}
                        className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                          formData.resources.modelPreset === preset
                            ? 'bg-purple-600 text-white'
                            : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
                        }`}
                      >
                        {preset.charAt(0).toUpperCase() + preset.slice(1)}
                      </button>
                    ))}
                  </div>

                  {/* Selected Models Display */}
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {formData.resources.selectedModels.map(modelId => {
                      const model = availableModels.find(m => m.id === modelId);
                      if (!model) return null;
                      return (
                        <div key={modelId} className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded-lg">
                          <div className="flex items-center gap-3">
                            <span className="text-sm text-white">{model.name}</span>
                            <span className="text-xs text-gray-500">{model.provider}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`font-mono text-xs ${
                              model.tokenMultiplier <= 1 ? 'text-green-400' :
                              model.tokenMultiplier <= 3 ? 'text-blue-400' :
                              model.tokenMultiplier <= 5 ? 'text-purple-400' :
                              'text-orange-400'
                            }`}>
                              {model.tokenMultiplier}x
                            </span>
                            <button
                              onClick={() => toggleModelSelection(modelId)}
                              className="text-gray-500 hover:text-red-400"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs text-gray-500 mt-2">
                    {formData.resources.selectedModels.length} models selected
                  </p>
                </div>
              </div>
            )}

            {/* Tags */}
            <div className="border-t border-gray-800 pt-6">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Tags
              </label>
              <div className="flex gap-2 mb-2">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())}
                  className="input-dark flex-1"
                  placeholder="Add a tag..."
                />
                <button onClick={addTag} className="btn-secondary">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {formData.tags.map(tag => (
                  <span key={tag} className="inline-flex items-center gap-1 px-2 py-1 bg-gray-800 rounded text-sm">
                    {tag}
                    <button onClick={() => removeTag(tag)} className="text-gray-500 hover:text-white">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {/* Rules */}
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Rules
              </label>
              <div className="flex gap-2 mb-2">
                <input
                  type="text"
                  value={ruleInput}
                  onChange={(e) => setRuleInput(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), addRule())}
                  className="input-dark flex-1"
                  placeholder="Add a rule..."
                />
                <button onClick={addRule} className="btn-secondary">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <ul className="space-y-2">
                {formData.rules.map((rule, i) => (
                  <li key={i} className="flex items-center gap-2 text-gray-300 bg-gray-800/50 px-3 py-2 rounded">
                    <span className="flex-1">{rule}</span>
                    <button onClick={() => removeRule(i)} className="text-gray-500 hover:text-red-400">
                      <X className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Step 3: Data Upload */}
        {currentStep === 2 && (
          <div className="space-y-6">
            <div className="mb-4">
              <h3 className="text-lg font-medium text-white mb-2 flex items-center gap-2">
                <Database className="w-5 h-5 text-cyan-400" />
                {t('createContest.data.title')}
              </h3>
              <p className="text-sm text-gray-400">{t('createContest.data.description')}</p>
            </div>

            {/* Algorithm Contest Data */}
            {formData.category === 'algorithm' && (
              <div className="space-y-4">
                {/* Sample I/O */}
                <div className="bg-gray-800/30 rounded-lg p-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-blue-400" />
                    {t('createContest.data.sampleIO')}
                  </h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-gray-500 mb-2">{t('createContest.data.sampleInputs')}</label>
                      <div className="space-y-2">
                        {formData.data.sampleInputs.map(file => (
                          <div key={file.id} className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                            <div className="flex items-center gap-2">
                              <CheckCircle className="w-4 h-4 text-green-400" />
                              <span className="text-sm text-gray-300">{file.name}</span>
                              <span className="text-xs text-gray-500">{formatFileSize(file.size)}</span>
                            </div>
                            <button onClick={() => removeDataFile('sampleInputs', file.id)} className="text-gray-500 hover:text-red-400">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                        <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                          <Upload className="w-4 h-4 text-gray-500" />
                          <span className="text-sm text-gray-500">{t('createContest.data.uploadFiles')}</span>
                          <input
                            type="file"
                            multiple
                            className="hidden"
                            accept=".txt,.in"
                            onChange={(e) => handleFileUpload('sampleInputs', e.target.files)}
                          />
                        </label>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-2">{t('createContest.data.sampleOutputs')}</label>
                      <div className="space-y-2">
                        {formData.data.sampleOutputs.map(file => (
                          <div key={file.id} className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                            <div className="flex items-center gap-2">
                              <CheckCircle className="w-4 h-4 text-green-400" />
                              <span className="text-sm text-gray-300">{file.name}</span>
                              <span className="text-xs text-gray-500">{formatFileSize(file.size)}</span>
                            </div>
                            <button onClick={() => removeDataFile('sampleOutputs', file.id)} className="text-gray-500 hover:text-red-400">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                        <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                          <Upload className="w-4 h-4 text-gray-500" />
                          <span className="text-sm text-gray-500">{t('createContest.data.uploadFiles')}</span>
                          <input
                            type="file"
                            multiple
                            className="hidden"
                            accept=".txt,.out,.ans"
                            onChange={(e) => handleFileUpload('sampleOutputs', e.target.files)}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Test Data */}
                <div className="bg-gray-800/30 rounded-lg p-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
                    <Database className="w-4 h-4 text-orange-400" />
                    {t('createContest.data.testData')}
                    <span className="text-xs text-gray-500">({t('createContest.data.hidden')})</span>
                  </h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-gray-500 mb-2">{t('createContest.data.testInputs')}</label>
                      <div className="space-y-2">
                        {formData.data.testInputs.map(file => (
                          <div key={file.id} className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                            <div className="flex items-center gap-2">
                              <CheckCircle className="w-4 h-4 text-green-400" />
                              <span className="text-sm text-gray-300">{file.name}</span>
                              <span className="text-xs text-gray-500">{formatFileSize(file.size)}</span>
                            </div>
                            <button onClick={() => removeDataFile('testInputs', file.id)} className="text-gray-500 hover:text-red-400">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                        <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                          <Upload className="w-4 h-4 text-gray-500" />
                          <span className="text-sm text-gray-500">{t('createContest.data.uploadFiles')}</span>
                          <input
                            type="file"
                            multiple
                            className="hidden"
                            accept=".txt,.in"
                            onChange={(e) => handleFileUpload('testInputs', e.target.files)}
                          />
                        </label>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-2">{t('createContest.data.testOutputs')}</label>
                      <div className="space-y-2">
                        {formData.data.testOutputs.map(file => (
                          <div key={file.id} className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                            <div className="flex items-center gap-2">
                              <CheckCircle className="w-4 h-4 text-green-400" />
                              <span className="text-sm text-gray-300">{file.name}</span>
                              <span className="text-xs text-gray-500">{formatFileSize(file.size)}</span>
                            </div>
                            <button onClick={() => removeDataFile('testOutputs', file.id)} className="text-gray-500 hover:text-red-400">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                        <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                          <Upload className="w-4 h-4 text-gray-500" />
                          <span className="text-sm text-gray-500">{t('createContest.data.uploadFiles')}</span>
                          <input
                            type="file"
                            multiple
                            className="hidden"
                            accept=".txt,.out,.ans"
                            onChange={(e) => handleFileUpload('testOutputs', e.target.files)}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Checker */}
                <div className="bg-gray-800/30 rounded-lg p-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
                    <FileCode className="w-4 h-4 text-purple-400" />
                    {t('createContest.data.checker')}
                    <span className="text-xs text-gray-500">({t('createContest.data.optional')})</span>
                  </h4>
                  {formData.data.checker ? (
                    <div className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="w-4 h-4 text-green-400" />
                        <span className="text-sm text-gray-300">{formData.data.checker.name}</span>
                        <span className="text-xs text-gray-500">{formatFileSize(formData.data.checker.size)}</span>
                      </div>
                      <button onClick={() => removeDataFile('checker')} className="text-gray-500 hover:text-red-400">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                      <Upload className="w-4 h-4 text-gray-500" />
                      <span className="text-sm text-gray-500">{t('createContest.data.uploadChecker')}</span>
                      <input
                        type="file"
                        className="hidden"
                        accept=".cpp,.py,.java"
                        onChange={(e) => handleFileUpload('checker', e.target.files, false)}
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            {/* Heuristic Contest Data */}
            {formData.category === 'heuristic' && (
              <div className="space-y-4">
                {/* Test Inputs */}
                <div className="bg-gray-800/30 rounded-lg p-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
                    <Database className="w-4 h-4 text-cyan-400" />
                    {t('createContest.data.heuristicInputs')}
                  </h4>
                  <div className="space-y-2">
                    {formData.data.heuristicInputs.map(file => (
                      <div key={file.id} className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                        <div className="flex items-center gap-2">
                          <CheckCircle className="w-4 h-4 text-green-400" />
                          <span className="text-sm text-gray-300">{file.name}</span>
                          <span className="text-xs text-gray-500">{formatFileSize(file.size)}</span>
                        </div>
                        <button onClick={() => removeDataFile('heuristicInputs', file.id)} className="text-gray-500 hover:text-red-400">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                      <Upload className="w-4 h-4 text-gray-500" />
                      <span className="text-sm text-gray-500">{t('createContest.data.uploadFiles')}</span>
                      <input
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => handleFileUpload('heuristicInputs', e.target.files)}
                      />
                    </label>
                  </div>
                </div>

                {/* Evaluator */}
                <div className="bg-gray-800/30 rounded-lg p-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
                    <FileCode className="w-4 h-4 text-orange-400" />
                    {t('createContest.data.evaluator')}
                  </h4>
                  {formData.data.evaluator ? (
                    <div className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="w-4 h-4 text-green-400" />
                        <span className="text-sm text-gray-300">{formData.data.evaluator.name}</span>
                        <span className="text-xs text-gray-500">{formatFileSize(formData.data.evaluator.size)}</span>
                      </div>
                      <button onClick={() => removeDataFile('evaluator')} className="text-gray-500 hover:text-red-400">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                      <Upload className="w-4 h-4 text-gray-500" />
                      <span className="text-sm text-gray-500">{t('createContest.data.uploadEvaluator')}</span>
                      <input
                        type="file"
                        className="hidden"
                        accept=".cpp,.py,.java"
                        onChange={(e) => handleFileUpload('evaluator', e.target.files, false)}
                      />
                    </label>
                  )}
                  <p className="text-xs text-gray-500 mt-2">{t('createContest.data.evaluatorHint')}</p>
                </div>

                {/* Visualizer (optional) */}
                <div className="bg-gray-800/30 rounded-lg p-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
                    <FileCode className="w-4 h-4 text-purple-400" />
                    {t('createContest.data.visualizer')}
                    <span className="text-xs text-gray-500">({t('createContest.data.optional')})</span>
                  </h4>
                  {formData.data.visualizer ? (
                    <div className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="w-4 h-4 text-green-400" />
                        <span className="text-sm text-gray-300">{formData.data.visualizer.name}</span>
                        <span className="text-xs text-gray-500">{formatFileSize(formData.data.visualizer.size)}</span>
                      </div>
                      <button onClick={() => removeDataFile('visualizer')} className="text-gray-500 hover:text-red-400">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                      <Upload className="w-4 h-4 text-gray-500" />
                      <span className="text-sm text-gray-500">{t('createContest.data.uploadVisualizer')}</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => handleFileUpload('visualizer', e.target.files, false)}
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            {/* Data Science Contest Data */}
            {formData.category === 'data-science' && (
              <div className="space-y-4">
                {/* Training Data */}
                <div className="bg-gray-800/30 rounded-lg p-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
                    <Database className="w-4 h-4 text-blue-400" />
                    {t('createContest.data.trainingData')}
                  </h4>
                  <div className="space-y-2">
                    {formData.data.trainingData.map(file => (
                      <div key={file.id} className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                        <div className="flex items-center gap-2">
                          <CheckCircle className="w-4 h-4 text-green-400" />
                          <span className="text-sm text-gray-300">{file.name}</span>
                          <span className="text-xs text-gray-500">{formatFileSize(file.size)}</span>
                        </div>
                        <button onClick={() => removeDataFile('trainingData', file.id)} className="text-gray-500 hover:text-red-400">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                      <Upload className="w-4 h-4 text-gray-500" />
                      <span className="text-sm text-gray-500">{t('createContest.data.uploadFiles')}</span>
                      <input
                        type="file"
                        multiple
                        className="hidden"
                        accept=".csv,.parquet,.json"
                        onChange={(e) => handleFileUpload('trainingData', e.target.files)}
                      />
                    </label>
                  </div>
                </div>

                {/* Validation Data */}
                <div className="bg-gray-800/30 rounded-lg p-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
                    <Database className="w-4 h-4 text-cyan-400" />
                    {t('createContest.data.validationData')}
                    <span className="text-xs text-gray-500">({t('createContest.data.withLabels')})</span>
                  </h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-gray-500 mb-2">{t('createContest.data.validationFeatures')}</label>
                      <div className="space-y-2">
                        {formData.data.validationData.map(file => (
                          <div key={file.id} className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                            <div className="flex items-center gap-2">
                              <CheckCircle className="w-4 h-4 text-green-400" />
                              <span className="text-sm text-gray-300">{file.name}</span>
                            </div>
                            <button onClick={() => removeDataFile('validationData', file.id)} className="text-gray-500 hover:text-red-400">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                        <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                          <Upload className="w-4 h-4 text-gray-500" />
                          <span className="text-sm text-gray-500">{t('createContest.data.uploadFiles')}</span>
                          <input
                            type="file"
                            multiple
                            className="hidden"
                            accept=".csv,.parquet,.json"
                            onChange={(e) => handleFileUpload('validationData', e.target.files)}
                          />
                        </label>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-2">{t('createContest.data.validationLabels')}</label>
                      {formData.data.validationLabels ? (
                        <div className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                          <div className="flex items-center gap-2">
                            <CheckCircle className="w-4 h-4 text-green-400" />
                            <span className="text-sm text-gray-300">{formData.data.validationLabels.name}</span>
                          </div>
                          <button onClick={() => removeDataFile('validationLabels')} className="text-gray-500 hover:text-red-400">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                          <Upload className="w-4 h-4 text-gray-500" />
                          <span className="text-sm text-gray-500">{t('createContest.data.uploadLabels')}</span>
                          <input
                            type="file"
                            className="hidden"
                            accept=".csv"
                            onChange={(e) => handleFileUpload('validationLabels', e.target.files, false)}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </div>

                {/* Scoring Script */}
                <div className="bg-gray-800/30 rounded-lg p-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
                    <FileCode className="w-4 h-4 text-orange-400" />
                    {t('createContest.data.scoringScript')}
                  </h4>
                  {formData.data.scoringScript ? (
                    <div className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="w-4 h-4 text-green-400" />
                        <span className="text-sm text-gray-300">{formData.data.scoringScript.name}</span>
                        <span className="text-xs text-gray-500">{formatFileSize(formData.data.scoringScript.size)}</span>
                      </div>
                      <button onClick={() => removeDataFile('scoringScript')} className="text-gray-500 hover:text-red-400">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                      <Upload className="w-4 h-4 text-gray-500" />
                      <span className="text-sm text-gray-500">{t('createContest.data.uploadScoring')}</span>
                      <input
                        type="file"
                        className="hidden"
                        accept=".py"
                        onChange={(e) => handleFileUpload('scoringScript', e.target.files, false)}
                      />
                    </label>
                  )}
                  <p className="text-xs text-gray-500 mt-2">{t('createContest.data.scoringHint')}</p>
                </div>

                {/* Sample Submission */}
                <div className="bg-gray-800/30 rounded-lg p-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-purple-400" />
                    {t('createContest.data.sampleSubmission')}
                    <span className="text-xs text-gray-500">({t('createContest.data.optional')})</span>
                  </h4>
                  {formData.data.sampleSubmission ? (
                    <div className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="w-4 h-4 text-green-400" />
                        <span className="text-sm text-gray-300">{formData.data.sampleSubmission.name}</span>
                      </div>
                      <button onClick={() => removeDataFile('sampleSubmission')} className="text-gray-500 hover:text-red-400">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                      <Upload className="w-4 h-4 text-gray-500" />
                      <span className="text-sm text-gray-500">{t('createContest.data.uploadSample')}</span>
                      <input
                        type="file"
                        className="hidden"
                        accept=".csv"
                        onChange={(e) => handleFileUpload('sampleSubmission', e.target.files, false)}
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            {/* Common: Starter Code */}
            <div className="bg-gray-800/30 rounded-lg p-4 border-t border-gray-700 mt-6">
              <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
                <FileCode className="w-4 h-4 text-green-400" />
                {t('createContest.data.starterCode')}
                <span className="text-xs text-gray-500">({t('createContest.data.optional')})</span>
              </h4>
              <div className="space-y-2">
                {formData.data.starterCode.map(file => (
                  <div key={file.id} className="flex items-center justify-between px-3 py-2 bg-gray-700/50 rounded">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-400" />
                      <span className="text-sm text-gray-300">{file.name}</span>
                      <span className="text-xs text-gray-500">{formatFileSize(file.size)}</span>
                    </div>
                    <button onClick={() => removeDataFile('starterCode', file.id)} className="text-gray-500 hover:text-red-400">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-600 rounded cursor-pointer hover:border-gray-500">
                  <Upload className="w-4 h-4 text-gray-500" />
                  <span className="text-sm text-gray-500">{t('createContest.data.uploadStarter')}</span>
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    accept=".py,.cpp,.java,.js,.ts"
                    onChange={(e) => handleFileUpload('starterCode', e.target.files)}
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Step 4: Problems */}
        {currentStep === 3 && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-gray-400">
                Add problems to your contest. You can configure details later.
              </p>
              <button onClick={addProblem} className="btn-primary flex items-center gap-2">
                <Plus className="w-4 h-4" />
                Add Problem
              </button>
            </div>

            {formData.problems.length === 0 ? (
              <div className="text-center py-12 bg-gray-800/30 rounded-lg">
                <AlertCircle className="w-12 h-12 text-gray-600 mx-auto mb-3" />
                <p className="text-gray-500">No problems added yet.</p>
                <p className="text-gray-600 text-sm">Click "Add Problem" to get started.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {formData.problems.map((problem, i) => (
                  <div key={i} className="flex items-center gap-4 bg-gray-800/50 p-4 rounded-lg">
                    <span className="text-purple-400 font-bold">
                      {String.fromCharCode(65 + i)}
                    </span>
                    <input
                      type="text"
                      value={problem.title}
                      onChange={(e) => updateProblem(i, 'title', e.target.value)}
                      className="input-dark flex-1"
                      placeholder="Problem title"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={problem.points}
                        onChange={(e) => updateProblem(i, 'points', parseInt(e.target.value))}
                        className="input-dark w-24"
                        min={1}
                      />
                      <span className="text-gray-500">pts</span>
                    </div>
                    <button
                      onClick={() => removeProblem(i)}
                      className="text-gray-500 hover:text-red-400"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Step 5: Review */}
        {currentStep === 4 && (
          <div className="space-y-6">
            <div className="bg-gray-800/50 rounded-lg p-6">
              <h3 className="text-lg font-semibold text-white mb-4">{t('createContest.review.title')}</h3>
              <dl className="grid grid-cols-2 gap-4">
                <div>
                  <dt className="text-gray-500 text-sm">Title</dt>
                  <dd className="text-white">{formData.title}</dd>
                </div>
                <div>
                  <dt className="text-gray-500 text-sm">Mode</dt>
                  <dd className="text-white capitalize">
                    {formData.mode === 'traditional' ? t('contest.mode.traditional') :
                     formData.mode === 'vibe' ? t('contest.mode.vibe') :
                     formData.mode === 'hybrid' ? t('contest.mode.hybrid') : formData.mode}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500 text-sm">Category</dt>
                  <dd className="text-white capitalize">
                    {formData.category === 'algorithm' ? t('contest.category.algorithm') :
                     formData.category === 'heuristic' ? t('contest.category.heuristic') :
                     formData.category === 'data-science' ? t('contest.category.dataScience') : formData.category}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500 text-sm">Difficulty</dt>
                  <dd className="text-white capitalize">
                    {formData.difficulty === 'easy' ? t('contest.difficulty.easy') :
                     formData.difficulty === 'medium' ? t('contest.difficulty.medium') :
                     formData.difficulty === 'hard' ? t('contest.difficulty.hard') : formData.difficulty}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500 text-sm">{t('createContest.basic.startTime')}</dt>
                  <dd className="text-white">{formData.startDateTime ? new Date(formData.startDateTime).toLocaleString() : '-'}</dd>
                </div>
                <div>
                  <dt className="text-gray-500 text-sm">{t('createContest.basic.endTime')}</dt>
                  <dd className="text-white">{formData.endDateTime ? new Date(formData.endDateTime).toLocaleString() : '-'}</dd>
                </div>
                <div>
                  <dt className="text-gray-500 text-sm">Max Participants</dt>
                  <dd className="text-white">{formData.maxParticipants}</dd>
                </div>
                <div>
                  <dt className="text-gray-500 text-sm">Problems</dt>
                  <dd className="text-white">{formData.problems.length}</dd>
                </div>
              </dl>
            </div>

            {/* Resource Configuration Summary */}
            {needsAIResources && (
              <div className="bg-gray-800/50 rounded-lg p-6">
                <h4 className="text-sm font-medium text-gray-400 mb-4 flex items-center gap-2">
                  <Gauge className="w-4 h-4 text-cyan-400" />
                  {t('resources.title')}
                </h4>
                
                {/* Development Phase */}
                <div className="mb-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 bg-purple-500 rounded-full"></div>
                    <span className="text-xs font-medium text-purple-400">{t('resources.developmentPhase')}</span>
                  </div>
                  <dl className="grid grid-cols-3 gap-3 text-sm pl-4">
                    {formData.resources.gpuEnabled && (
                      <>
                        <div>
                          <dt className="text-gray-500 text-xs">{t('resources.gpuType')}</dt>
                          <dd className="text-cyan-400">{formData.resources.gpuType}</dd>
                        </div>
                        <div>
                          <dt className="text-gray-500 text-xs">{t('resources.gpuHours')}</dt>
                          <dd className="text-white">{formData.resources.gpuHours}h</dd>
                        </div>
                      </>
                    )}
                    <div>
                      <dt className="text-gray-500 text-xs">{t('resources.devTokenPool')}</dt>
                      <dd className="text-purple-400">{(formData.resources.devTokenPool / 1000).toFixed(0)}K</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('resources.rateLimit')}</dt>
                      <dd className="text-white">{formData.resources.rateLimit}/min</dd>
                    </div>
                  </dl>
                </div>

                {/* Evaluation Phase */}
                <div className="mb-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 bg-orange-500 rounded-full"></div>
                    <span className="text-xs font-medium text-orange-400">{t('resources.evaluationPhase')}</span>
                  </div>
                  <dl className="grid grid-cols-4 gap-3 text-sm pl-4">
                    <div>
                      <dt className="text-gray-500 text-xs">{t('resources.evalMaxTokens')}</dt>
                      <dd className="text-orange-400">{(formData.resources.evalMaxTokens / 1000).toFixed(0)}K</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('resources.evalTotalTokens')}</dt>
                      <dd className="text-orange-400">{(formData.resources.evalTotalTokens / 1000).toFixed(0)}K</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('resources.evalTimeout')}</dt>
                      <dd className="text-white">{formData.resources.evalTimeout}s</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('resources.evalMemory')}</dt>
                      <dd className="text-white">{formData.resources.evalMemory}MB</dd>
                    </div>
                  </dl>
                </div>

                {/* Models */}
                <div>
                  <dt className="text-gray-500 text-xs mb-2">{t('resources.availableModels')} ({formData.resources.selectedModels.length})</dt>
                  <dd className="flex flex-wrap gap-1">
                    {formData.resources.selectedModels.slice(0, 6).map(modelId => {
                      const model = availableModels.find(m => m.id === modelId);
                      return (
                        <span key={modelId} className="px-2 py-0.5 bg-gray-700 rounded text-xs text-gray-300">
                          {model?.name || modelId.split('/').pop()}
                        </span>
                      );
                    })}
                    {formData.resources.selectedModels.length > 6 && (
                      <span className="text-xs text-gray-500">+{formData.resources.selectedModels.length - 6} more</span>
                    )}
                  </dd>
                </div>
              </div>
            )}

            {/* Data Summary */}
            <div className="bg-gray-800/50 rounded-lg p-6">
              <h4 className="text-sm font-medium text-gray-400 mb-4 flex items-center gap-2">
                <Database className="w-4 h-4 text-cyan-400" />
                {t('createContest.data.title')}
              </h4>
              <div className="grid grid-cols-2 gap-4 text-sm">
                {formData.category === 'algorithm' && (
                  <>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('createContest.data.sampleIO')}</dt>
                      <dd className="text-white">
                        {formData.data.sampleInputs.length} input / {formData.data.sampleOutputs.length} output
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('createContest.data.testData')}</dt>
                      <dd className="text-white">
                        {formData.data.testInputs.length} input / {formData.data.testOutputs.length} output
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('createContest.data.checker')}</dt>
                      <dd className={formData.data.checker ? 'text-green-400' : 'text-gray-500'}>
                        {formData.data.checker ? formData.data.checker.name : t('createContest.data.defaultChecker')}
                      </dd>
                    </div>
                  </>
                )}
                {formData.category === 'heuristic' && (
                  <>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('createContest.data.heuristicInputs')}</dt>
                      <dd className="text-white">{formData.data.heuristicInputs.length} files</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('createContest.data.evaluator')}</dt>
                      <dd className={formData.data.evaluator ? 'text-green-400' : 'text-red-400'}>
                        {formData.data.evaluator ? formData.data.evaluator.name : t('createContest.data.required')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('createContest.data.visualizer')}</dt>
                      <dd className={formData.data.visualizer ? 'text-green-400' : 'text-gray-500'}>
                        {formData.data.visualizer ? formData.data.visualizer.name : t('createContest.data.notUploaded')}
                      </dd>
                    </div>
                  </>
                )}
                {formData.category === 'data-science' && (
                  <>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('createContest.data.trainingData')}</dt>
                      <dd className="text-white">{formData.data.trainingData.length} files</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('createContest.data.validationData')}</dt>
                      <dd className="text-white">
                        {formData.data.validationData.length} files
                        {formData.data.validationLabels && ' + labels'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 text-xs">{t('createContest.data.scoringScript')}</dt>
                      <dd className={formData.data.scoringScript ? 'text-green-400' : 'text-red-400'}>
                        {formData.data.scoringScript ? formData.data.scoringScript.name : t('createContest.data.required')}
                      </dd>
                    </div>
                  </>
                )}
                <div>
                  <dt className="text-gray-500 text-xs">{t('createContest.data.starterCode')}</dt>
                  <dd className={formData.data.starterCode.length > 0 ? 'text-white' : 'text-gray-500'}>
                    {formData.data.starterCode.length > 0 ? `${formData.data.starterCode.length} files` : t('createContest.data.notUploaded')}
                  </dd>
                </div>
              </div>
            </div>

            <div className="bg-gray-800/50 rounded-lg p-6">
              <h4 className="text-sm font-medium text-gray-400 mb-2">Description</h4>
              <p className="text-gray-300">{formData.description}</p>
            </div>

            {formData.tags.length > 0 && (
              <div className="bg-gray-800/50 rounded-lg p-6">
                <h4 className="text-sm font-medium text-gray-400 mb-2">Tags</h4>
                <div className="flex flex-wrap gap-2">
                  {formData.tags.map(tag => (
                    <span key={tag} className="px-2 py-1 bg-gray-700 rounded text-sm text-gray-300">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Navigation */}
        <div className="flex justify-between mt-8 pt-6 border-t border-gray-800">
          <button
            onClick={() => setCurrentStep(prev => prev - 1)}
            disabled={currentStep === 0}
            className="btn-secondary flex items-center gap-2 disabled:opacity-50"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('common.previous')}
          </button>

          {currentStep < getSteps(t).length - 1 ? (
            <button
              onClick={() => setCurrentStep(prev => prev + 1)}
              disabled={!canProceed()}
              className="btn-primary flex items-center gap-2 disabled:opacity-50"
            >
              {t('common.next')}
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              className="btn-primary flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              {t('createContest.review.createButton')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
