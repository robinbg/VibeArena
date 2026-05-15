import { useParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { 
  Clock, Users, Trophy, Calendar, Play, ArrowLeft,
  Brain, Sparkles, Zap, Code2, Target, Cpu, AlertCircle,
  CheckCircle, BookOpen
} from 'lucide-react';
import { useTranslatedContest } from '../hooks/useTranslatedContests';
import { useAuth } from '../contexts/AuthContext';
import { CompetitionMode, ContestCategory } from '../types';
import { getModelById, AIModel } from '../data/models';

const modeInfo: Record<CompetitionMode, { icon: typeof Code2; color: string; label: string }> = {
  traditional: { icon: Code2, color: 'text-blue-400', label: 'Traditional Mode' },
  vibe: { icon: Sparkles, color: 'text-purple-400', label: 'Vibe Mode' },
  hybrid: { icon: Zap, color: 'text-orange-400', label: 'Hybrid Mode' }
};

const categoryInfo: Record<ContestCategory, { icon: typeof Brain; label: string }> = {
  algorithm: { icon: Brain, label: 'Algorithm' },
  heuristic: { icon: Target, label: 'Heuristic' },
  'data-science': { icon: Cpu, label: 'Data Science' }
};

function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export default function ContestDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { isAuthenticated } = useAuth();
  const contest = useTranslatedContest(id || '');

  if (!contest) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
        <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
        <h1 className="text-2xl font-bold text-white mb-2">Contest Not Found</h1>
        <p className="text-gray-400 mb-6">The contest you're looking for doesn't exist.</p>
        <Link to="/contests" className="btn-primary inline-flex items-center gap-2">
          <ArrowLeft className="w-4 h-4" />
          {t('common.back')}
        </Link>
      </div>
    );
  }

  const ModeIcon = modeInfo[contest.mode].icon;
  const CategoryIcon = categoryInfo[contest.category].icon;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Link 
        to="/contests"
        className="inline-flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t('common.back')}
      </Link>

      <div className="grid lg:grid-cols-3 gap-8">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-6">
          <div className="card-dark p-8">
            <div className="flex items-center gap-4 mb-4">
              <span className={`inline-block px-3 py-1 text-sm font-medium rounded-full ${
                contest.status === 'active' ? 'bg-green-900/50 text-green-400' :
                contest.status === 'upcoming' ? 'bg-blue-900/50 text-blue-400' :
                'bg-gray-800 text-gray-400'
              }`}>
                {contest.status === 'upcoming' ? t('contest.status.upcoming').toUpperCase() :
                 contest.status === 'active' ? t('contest.status.active').toUpperCase() :
                 t('contest.status.ended').toUpperCase()}
              </span>
              <div className={`flex items-center gap-1 ${modeInfo[contest.mode].color}`}>
                <ModeIcon className="w-4 h-4" />
                <span className="text-sm font-medium">
                  {contest.mode === 'traditional' ? t('contest.mode.traditional') :
                   contest.mode === 'vibe' ? t('contest.mode.vibe') :
                   t('contest.mode.hybrid')}
                </span>
              </div>
            </div>

            <h1 className="text-3xl font-bold text-white mb-4">{contest.title}</h1>
            <p className="text-gray-400 text-lg mb-6">{contest.description}</p>

            <div className="flex flex-wrap gap-2">
              {contest.tags.map((tag, i) => (
                <span 
                  key={i}
                  className="px-3 py-1 bg-gray-800 rounded-full text-sm text-gray-400"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>

          {/* Problems List */}
          {contest.problems.length > 0 && (
            <div className="card-dark overflow-hidden">
              <div className="p-6 border-b border-gray-800">
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-purple-400" />
                  {t('problem.problems')}
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-800/50">
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider w-16">#</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">{t('problem.problemName')}</th>
                      <th className="px-6 py-3 text-center text-xs font-medium text-gray-400 uppercase tracking-wider">{t('problem.timeLimit')}</th>
                      <th className="px-6 py-3 text-center text-xs font-medium text-gray-400 uppercase tracking-wider">{t('problem.memoryLimit')}</th>
                      <th className="px-6 py-3 text-center text-xs font-medium text-gray-400 uppercase tracking-wider">{t('problem.points')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800">
                    {contest.problems.map((problem, idx) => (
                      <tr 
                        key={problem.id} 
                        className="hover:bg-gray-800/50 transition-colors cursor-pointer"
                        onClick={() => window.location.href = `/contests/${id}/problem/${idx}`}
                      >
                        <td className="px-6 py-4">
                          <span className="w-8 h-8 rounded bg-purple-900/50 flex items-center justify-center text-purple-400 font-bold text-sm">
                            {String.fromCharCode(65 + idx)}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <Link 
                            to={`/contests/${id}/problem/${idx}`}
                            className="text-white hover:text-purple-400 font-medium transition-colors"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {problem.title}
                          </Link>
                          <p className="text-gray-500 text-sm mt-1 line-clamp-1">{problem.description}</p>
                        </td>
                        <td className="px-6 py-4 text-center text-gray-400">{problem.timeLimit}ms</td>
                        <td className="px-6 py-4 text-center text-gray-400">{problem.memoryLimit}MB</td>
                        <td className="px-6 py-4 text-center">
                          <span className="text-purple-400 font-medium">{problem.points}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Rules */}
          <div className="card-dark p-6">
            <h2 className="text-xl font-bold text-white mb-4">{t('contest.detail.rules')}</h2>
            <ul className="space-y-3">
              {contest.rules.map((rule, i) => (
                <li key={i} className="flex items-start gap-3">
                  <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" />
                  <span className="text-gray-300">{rule}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Resource Limits */}
          {contest.resourceLimits && (contest.resourceLimits.development.devTokenPool > 0 || contest.resourceLimits.development.gpuHours > 0) && (
            <div className="card-dark p-6">
              <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
                <Cpu className="w-5 h-5 text-cyan-400" />
                {t('resources.title')}
              </h2>
              
              {/* Development Phase */}
              <div className="mb-6">
                <h3 className="text-sm font-medium text-gray-400 mb-3">{t('resources.development')}</h3>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {contest.resourceLimits.development.gpuHours > 0 && (
                    <>
                      <div className="flex justify-between p-2 bg-gray-800/50 rounded">
                        <span className="text-gray-400">{t('resources.gpuType')}</span>
                        <span className="text-cyan-400 font-medium">{contest.resourceLimits.development.gpuType}</span>
                      </div>
                      <div className="flex justify-between p-2 bg-gray-800/50 rounded">
                        <span className="text-gray-400">{t('resources.gpuHours')}</span>
                        <span className="text-white">{contest.resourceLimits.development.gpuHours}h</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between col-span-2 p-3 bg-purple-900/20 rounded-lg border border-purple-500/30">
                    <div className="flex items-center gap-2">
                      <span className="text-gray-400">{t('resources.devTokenPool')}</span>
                      <span className="text-xs text-gray-500">({t('resources.devTokenPoolHint')})</span>
                    </div>
                    <span className="text-purple-400 font-medium">{(contest.resourceLimits.development.devTokenPool / 1000).toFixed(0)}K</span>
                  </div>
                </div>
              </div>

              {/* Evaluation Phase */}
              {contest.resourceLimits.evaluation.totalTokens > 0 && (
                <div className="mb-6">
                  <h3 className="text-sm font-medium text-gray-400 mb-3">{t('resources.evaluation')}</h3>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="flex justify-between p-2 bg-gray-800/50 rounded">
                      <span className="text-gray-400">{t('resources.maxTokensPerCase')}</span>
                      <span className="text-white">{(contest.resourceLimits.evaluation.maxTokens / 1000).toFixed(0)}K</span>
                    </div>
                    <div className="flex justify-between p-2 bg-gray-800/50 rounded">
                      <span className="text-gray-400">{t('resources.evalTokens')}</span>
                      <span className="text-orange-400">{(contest.resourceLimits.evaluation.totalTokens / 1000).toFixed(0)}K</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Available Models with Token Multipliers */}
              {contest.resourceLimits.api.models.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-gray-400 mb-2">{t('resources.availableModels')}</h3>
                  <p className="text-xs text-gray-500 mb-3">{t('resources.tokenConversionHint')}</p>
                  <div className="space-y-2">
                    {contest.resourceLimits.api.models.map((modelId, i) => {
                      const modelInfo = getModelById(modelId);
                      if (!modelInfo) {
                        return (
                          <div key={i} className="flex items-center justify-between px-3 py-2 bg-gray-800/50 rounded-lg">
                            <span className="text-sm text-gray-300">{modelId.split('/').pop()}</span>
                          </div>
                        );
                      }
                      
                      const tierColors: Record<AIModel['tier'], string> = {
                        lite: 'bg-green-900/30 border-green-500/30 text-green-400',
                        standard: 'bg-blue-900/30 border-blue-500/30 text-blue-400',
                        advanced: 'bg-purple-900/30 border-purple-500/30 text-purple-400',
                        flagship: 'bg-orange-900/30 border-orange-500/30 text-orange-400'
                      };
                      
                      const getMultiplierColor = (mult: number) => {
                        if (mult <= 1) return 'text-green-400';
                        if (mult <= 3) return 'text-blue-400';
                        if (mult <= 5) return 'text-purple-400';
                        if (mult <= 8) return 'text-orange-400';
                        return 'text-red-400';
                      };
                      
                      return (
                        <div key={i} className={`flex items-center justify-between px-3 py-2 rounded-lg border ${tierColors[modelInfo.tier]}`}>
                          <div className="flex flex-col">
                            <span className="text-sm font-medium">{modelInfo.name}</span>
                            <span className="text-xs text-gray-500">{modelInfo.provider}</span>
                          </div>
                          <div className="flex items-center gap-3 text-xs">
                            <span className={`font-mono font-bold ${getMultiplierColor(modelInfo.tokenMultiplier)}`} title={t('resources.tokenMultiplier')}>
                              {modelInfo.tokenMultiplier}{t('resources.multiplierSuffix')}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-xs ${
                              modelInfo.tier === 'lite' ? 'bg-green-500/20 text-green-400' :
                              modelInfo.tier === 'standard' ? 'bg-blue-500/20 text-blue-400' :
                              modelInfo.tier === 'advanced' ? 'bg-purple-500/20 text-purple-400' :
                              'bg-orange-500/20 text-orange-400'
                            }`}>
                              {t(`resources.modelTier.${modelInfo.tier}`)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <div className="card-dark p-6 sticky top-24">
            <div className="space-y-4 mb-6">
              <div className="flex items-center justify-between">
                <span className="text-gray-400">Category</span>
                <span className="flex items-center gap-2 text-white">
                  <CategoryIcon className="w-4 h-4" />
                  {contest.category === 'algorithm' ? t('contest.category.algorithm') :
                   contest.category === 'heuristic' ? t('contest.category.heuristic') :
                   t('contest.category.dataScience')}
                </span>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="text-gray-400">{t('contest.detail.duration')}</span>
                <span className="flex items-center gap-2 text-white">
                  <Clock className="w-4 h-4" />
                  {Math.floor(contest.duration / 60)}h {contest.duration % 60}m
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-gray-400">{t('contest.detail.participants')}</span>
                <span className="flex items-center gap-2 text-white">
                  <Users className="w-4 h-4" />
                  {contest.participants}{contest.maxParticipants ? `/${contest.maxParticipants}` : ''}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-gray-400">{t('contest.detail.difficulty')}</span>
                <span className={`font-medium capitalize ${
                  contest.difficulty === 'easy' ? 'text-green-400' :
                  contest.difficulty === 'medium' ? 'text-yellow-400' :
                  contest.difficulty === 'hard' ? 'text-orange-400' : 'text-red-400'
                }`}>
                  {contest.difficulty === 'easy' ? t('contest.difficulty.easy') :
                   contest.difficulty === 'medium' ? t('contest.difficulty.medium') :
                   contest.difficulty === 'hard' ? t('contest.difficulty.hard') :
                   contest.difficulty}
                </span>
              </div>

              {contest.prize && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-400">Prize</span>
                  <span className="flex items-center gap-2 text-yellow-400">
                    <Trophy className="w-4 h-4" />
                    {contest.prize}
                  </span>
                </div>
              )}
            </div>

            <div className="border-t border-gray-800 pt-4 mb-6">
              <div className="flex items-center gap-2 text-sm text-gray-400 mb-2">
                <Calendar className="w-4 h-4" />
                {t('contest.detail.startTime')}
              </div>
              <p className="text-white">{formatDate(contest.startTime)}</p>
            </div>

            {isAuthenticated ? (
              <Link
                to={`/sandbox/${contest.id}`}
                className="w-full btn-primary py-3 flex items-center justify-center gap-2"
              >
                <Play className="w-5 h-5" />
                {contest.status === 'active' ? t('contest.detail.enterContest') : t('contest.detail.registerContest')}
              </Link>
            ) : (
              <Link
                to="/login"
                className="w-full btn-primary py-3 flex items-center justify-center gap-2"
              >
                Sign In to Participate
              </Link>
            )}

            <Link
              to={`/leaderboard/${contest.id}`}
              className="w-full btn-secondary py-3 mt-3 flex items-center justify-center gap-2"
            >
              <Trophy className="w-5 h-5" />
              {t('contest.detail.viewLeaderboard')}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
