import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { 
  Search, Filter, Clock, Users, Trophy, Tag,
  Brain, Sparkles, Zap, Code2, Target, Cpu
} from 'lucide-react';
import { useTranslatedContests, useContestsLoading } from '../hooks/useTranslatedContests';
import { Contest, CompetitionMode, ContestCategory, ContestStatus } from '../types';

const modeIcons: Record<CompetitionMode, typeof Code2> = {
  traditional: Code2,
  vibe: Sparkles,
  hybrid: Zap
};

const categoryIcons: Record<ContestCategory, typeof Brain> = {
  algorithm: Brain,
  heuristic: Target,
  'data-science': Cpu
};

const statusColors: Record<ContestStatus, string> = {
  upcoming: 'bg-blue-900/50 text-blue-400 border-blue-700',
  active: 'bg-green-900/50 text-green-400 border-green-700',
  ended: 'bg-gray-800/50 text-gray-400 border-gray-700'
};

const difficultyColors = {
  easy: 'text-green-400',
  medium: 'text-yellow-400',
  hard: 'text-orange-400',
  extreme: 'text-red-400'
};

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

function formatTimeRemaining(endTime: Date, t: (key: string) => string): string {
  const now = new Date();
  const diff = endTime.getTime() - now.getTime();
  
  if (diff <= 0) return t('contest.status.ended');
  
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  
  if (hours > 24) {
    const days = Math.floor(hours / 24);
    return `${days}d remaining`;
  }
  
  return `${hours}h ${mins}m remaining`;
}

function ContestCard({ contest }: { contest: Contest }) {
  const { t } = useTranslation();
  const ModeIcon = modeIcons[contest.mode];
  const CategoryIcon = categoryIcons[contest.category];
  
  const statusTranslations: Record<ContestStatus, string> = {
    upcoming: t('contest.status.upcoming'),
    active: t('contest.status.active'),
    ended: t('contest.status.ended')
  };
  
  return (
    <Link 
      to={`/contests/${contest.id}`}
      className="card-dark p-6 hover:border-purple-500/50 transition-all duration-300 group block"
    >
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
            contest.mode === 'vibe' ? 'bg-purple-900/50' :
            contest.mode === 'hybrid' ? 'bg-orange-900/50' : 'bg-blue-900/50'
          }`}>
            <ModeIcon className={`w-5 h-5 ${
              contest.mode === 'vibe' ? 'text-purple-400' :
              contest.mode === 'hybrid' ? 'text-orange-400' : 'text-blue-400'
            }`} />
          </div>
          <div>
            <span className={`inline-block px-2 py-0.5 text-xs font-medium rounded border ${statusColors[contest.status]}`}>
              {statusTranslations[contest.status].toUpperCase()}
            </span>
          </div>
        </div>
        
        <CategoryIcon className="w-5 h-5 text-gray-500" />
      </div>

      <h3 className="text-lg font-semibold text-white mb-2 group-hover:text-purple-300 transition-colors">
        {contest.title}
      </h3>
      
      <p className="text-gray-400 text-sm mb-4 line-clamp-2">
        {contest.description}
      </p>

      <div className="flex flex-wrap gap-2 mb-4">
        {contest.tags.slice(0, 3).map((tag, i) => (
          <span 
            key={i}
            className="inline-flex items-center gap-1 px-2 py-1 bg-gray-800 rounded text-xs text-gray-400"
          >
            <Tag className="w-3 h-3" />
            {tag}
          </span>
        ))}
        {contest.tags.length > 3 && (
          <span className="px-2 py-1 text-xs text-gray-500">
            +{contest.tags.length - 3} more
          </span>
        )}
      </div>

      <div className="flex items-center justify-between text-sm text-gray-500 pt-4 border-t border-gray-800">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1">
            <Clock className="w-4 h-4" />
            {formatDuration(contest.duration)}
          </span>
          <span className="flex items-center gap-1">
            <Users className="w-4 h-4" />
            {contest.participants}
          </span>
        </div>
        <span className={`font-medium ${difficultyColors[contest.difficulty]}`}>
          {contest.difficulty === 'easy' ? t('contest.difficulty.easy') :
           contest.difficulty === 'medium' ? t('contest.difficulty.medium') :
           contest.difficulty === 'hard' ? t('contest.difficulty.hard') :
           contest.difficulty.charAt(0).toUpperCase() + contest.difficulty.slice(1)}
        </span>
      </div>

      {contest.status === 'active' && (
        <div className="mt-3 text-sm text-green-400">
          {formatTimeRemaining(contest.endTime, t)}
        </div>
      )}

      {contest.prize && (
        <div className="mt-3 flex items-center gap-1 text-sm text-yellow-400">
          <Trophy className="w-4 h-4" />
          {contest.prize}
        </div>
      )}
    </Link>
  );
}

function ContestCardSkeleton() {
  return (
    <div className="card-dark p-6 animate-pulse">
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-gray-800" />
          <div className="h-5 w-16 bg-gray-800 rounded" />
        </div>
        <div className="w-5 h-5 bg-gray-800 rounded" />
      </div>
      <div className="h-5 w-3/4 bg-gray-800 rounded mb-3" />
      <div className="h-3 w-full bg-gray-800 rounded mb-2" />
      <div className="h-3 w-5/6 bg-gray-800 rounded mb-4" />
      <div className="flex gap-2 mb-4">
        <div className="h-5 w-16 bg-gray-800 rounded" />
        <div className="h-5 w-20 bg-gray-800 rounded" />
        <div className="h-5 w-12 bg-gray-800 rounded" />
      </div>
      <div className="flex items-center justify-between pt-4 border-t border-gray-800">
        <div className="h-4 w-24 bg-gray-800 rounded" />
        <div className="h-4 w-12 bg-gray-800 rounded" />
      </div>
    </div>
  );
}

export default function ContestListPage() {
  const { t } = useTranslation();
  const translatedContests = useTranslatedContests();
  const isLoading = useContestsLoading();
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filteredContests = translatedContests.filter(contest => {
    const matchesSearch = contest.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          contest.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesMode = modeFilter === 'all' || contest.mode === modeFilter;
    const matchesCategory = categoryFilter === 'all' || contest.category === categoryFilter;
    const matchesStatus = statusFilter === 'all' || contest.status === statusFilter;
    
    return matchesSearch && matchesMode && matchesCategory && matchesStatus;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-white mb-2">{t('contest.list.title')}</h1>
        <p className="text-gray-400">{t('contest.list.subtitle')}</p>
      </div>

      {/* Filters */}
      <div className="card-dark p-4 mb-8">
        <div className="flex flex-col lg:flex-row gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('contest.list.searchPlaceholder')}
              className="input-dark pl-10"
            />
          </div>

          <div className="flex gap-4">
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
              <select
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
                className="input-dark pl-9 pr-8 appearance-none cursor-pointer"
              >
                <option value="all">{t('common.all')} {t('contest.list.filterByMode')}</option>
                <option value="traditional">{t('contest.mode.traditional')}</option>
                <option value="vibe">{t('contest.mode.vibe')}</option>
                <option value="hybrid">{t('contest.mode.hybrid')}</option>
              </select>
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="input-dark appearance-none cursor-pointer"
            >
              <option value="all">{t('common.all')} {t('contest.list.filterByCategory')}</option>
              <option value="algorithm">{t('contest.category.algorithm')}</option>
              <option value="heuristic">{t('contest.category.heuristic')}</option>
              <option value="data-science">{t('contest.category.dataScience')}</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-dark appearance-none cursor-pointer"
            >
              <option value="all">{t('common.all')} {t('contest.list.filterByStatus')}</option>
              <option value="upcoming">{t('contest.status.upcoming')}</option>
              <option value="active">{t('contest.status.active')}</option>
              <option value="ended">{t('contest.status.ended')}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Results */}
      {isLoading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <ContestCardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <>
          <div className="mb-4 text-gray-400">
            {filteredContests.length} contest{filteredContests.length !== 1 ? 's' : ''} found
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredContests.map(contest => (
              <ContestCard key={contest.id} contest={contest} />
            ))}
          </div>

          {filteredContests.length === 0 && (
            <div className="text-center py-16">
              <div className="w-16 h-16 rounded-full bg-gray-800 flex items-center justify-center mx-auto mb-4">
                <Search className="w-8 h-8 text-gray-600" />
              </div>
              <h3 className="text-lg font-medium text-gray-300 mb-2">{t('contest.list.noContests')}</h3>
              <p className="text-gray-500">Try adjusting your filters or search query</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
