import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { 
  BarChart3, Users, Trophy, Code2, Plus, Settings,
  Activity, CheckCircle, Clock, Eye, Trash2, Edit
} from 'lucide-react';
import { useTranslatedContests } from '../hooks/useTranslatedContests';

const getStats = (t: (key: string) => string) => [
  { label: t('admin.dashboard.totalUsers'), value: '10,234', change: '+12%', icon: Users, color: 'text-blue-400' },
  { label: t('admin.dashboard.activeContests'), value: '5', change: '+2', icon: Trophy, color: 'text-green-400' },
  { label: t('admin.dashboard.totalSubmissions'), value: '1,456', change: '+23%', icon: Code2, color: 'text-purple-400' },
  { label: 'Server Load', value: '42%', change: '-5%', icon: Activity, color: 'text-yellow-400' }
];

const recentActivity = [
  { type: 'submission', user: 'algorithmist', action: 'submitted solution to Algorithm Weekly', time: '2m ago' },
  { type: 'registration', user: 'newcoder123', action: 'registered for Vibe Hackathon', time: '5m ago' },
  { type: 'contest', user: 'admin', action: 'created new contest: Hybrid Championship', time: '1h ago' },
  { type: 'submission', user: 'codewizard', action: 'achieved perfect score in Data Science Cup', time: '2h ago' },
  { type: 'registration', user: 'debugqueen', action: 'joined VibeArena', time: '3h ago' }
];

export default function AdminConsolePage() {
  const { t } = useTranslation();
  const translatedContests = useTranslatedContests();
  const [activeTab, setActiveTab] = useState<'overview' | 'contests' | 'users'>('overview');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-white mb-2">{t('admin.dashboard.title')}</h1>
          <p className="text-gray-400">{t('admin.dashboard.subtitle')}</p>
        </div>
        <Link to="/admin/create-contest" className="btn-primary flex items-center gap-2">
          <Plus className="w-5 h-5" />
          {t('admin.contests.create')}
        </Link>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-4 gap-4 mb-8">
        {getStats(t).map((stat, i) => (
          <div key={i} className="card-dark p-6">
            <div className="flex items-center justify-between mb-4">
              <stat.icon className={`w-8 h-8 ${stat.color}`} />
              <span className={`text-sm font-medium ${
                stat.change.startsWith('+') ? 'text-green-400' : 'text-red-400'
              }`}>
                {stat.change}
              </span>
            </div>
            <p className="text-3xl font-bold text-white">{stat.value}</p>
            <p className="text-gray-500 text-sm">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-800 mb-6">
        <nav className="flex gap-8">
          {[
            { id: 'overview', label: 'Overview', icon: BarChart3 },
            { id: 'contests', label: t('admin.contests.title'), icon: Trophy },
            { id: 'users', label: 'Users', icon: Users }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`flex items-center gap-2 py-3 border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-purple-500 text-purple-400'
                  : 'border-transparent text-gray-500 hover:text-gray-300'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Recent Activity */}
          <div className="card-dark p-6">
            <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
              <Activity className="w-5 h-5 text-purple-400" />
              Recent Activity
            </h2>
            <div className="space-y-4">
              {recentActivity.map((activity, i) => (
                <div key={i} className="flex items-start gap-3 pb-4 border-b border-gray-800 last:border-0 last:pb-0">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                    activity.type === 'submission' ? 'bg-purple-900/50' :
                    activity.type === 'registration' ? 'bg-blue-900/50' :
                    'bg-green-900/50'
                  }`}>
                    {activity.type === 'submission' ? (
                      <Code2 className="w-4 h-4 text-purple-400" />
                    ) : activity.type === 'registration' ? (
                      <Users className="w-4 h-4 text-blue-400" />
                    ) : (
                      <Trophy className="w-4 h-4 text-green-400" />
                    )}
                  </div>
                  <div className="flex-1">
                    <p className="text-gray-300">
                      <span className="font-medium text-white">{activity.user}</span>{' '}
                      {activity.action}
                    </p>
                    <p className="text-sm text-gray-500">{activity.time}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="card-dark p-6">
            <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
              <Settings className="w-5 h-5 text-purple-400" />
              Quick Actions
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <Link 
                to="/admin/create-contest"
                className="p-4 bg-gray-800 rounded-lg hover:bg-gray-700 transition-colors text-center"
              >
                <Plus className="w-8 h-8 text-green-400 mx-auto mb-2" />
                <p className="text-white font-medium">New Contest</p>
              </Link>
              <button className="p-4 bg-gray-800 rounded-lg hover:bg-gray-700 transition-colors text-center">
                <Users className="w-8 h-8 text-blue-400 mx-auto mb-2" />
                <p className="text-white font-medium">Manage Users</p>
              </button>
              <button className="p-4 bg-gray-800 rounded-lg hover:bg-gray-700 transition-colors text-center">
                <BarChart3 className="w-8 h-8 text-purple-400 mx-auto mb-2" />
                <p className="text-white font-medium">View Analytics</p>
              </button>
              <button className="p-4 bg-gray-800 rounded-lg hover:bg-gray-700 transition-colors text-center">
                <Settings className="w-8 h-8 text-gray-400 mx-auto mb-2" />
                <p className="text-white font-medium">Settings</p>
              </button>
            </div>
          </div>

          {/* System Status */}
          <div className="card-dark p-6 lg:col-span-2">
            <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
              <Activity className="w-5 h-5 text-purple-400" />
              System Status
            </h2>
            <div className="grid grid-cols-4 gap-4">
              {[
                { name: 'API Server', status: 'operational', latency: '45ms' },
                { name: 'Judge Server', status: 'operational', latency: '120ms' },
                { name: 'Database', status: 'operational', latency: '12ms' },
                { name: 'CDN', status: 'operational', latency: '8ms' }
              ].map((service, i) => (
                <div key={i} className="bg-gray-800 rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <CheckCircle className="w-4 h-4 text-green-400" />
                    <span className="text-white font-medium">{service.name}</span>
                  </div>
                  <p className="text-sm text-gray-500">Latency: {service.latency}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'contests' && (
        <div className="card-dark overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-800/50">
                <th className="px-6 py-4 text-left text-xs font-medium text-gray-400 uppercase">Contest</th>
                <th className="px-6 py-4 text-left text-xs font-medium text-gray-400 uppercase">Status</th>
                <th className="px-6 py-4 text-left text-xs font-medium text-gray-400 uppercase">Mode</th>
                <th className="px-6 py-4 text-center text-xs font-medium text-gray-400 uppercase">Participants</th>
                <th className="px-6 py-4 text-right text-xs font-medium text-gray-400 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {translatedContests.map(contest => (
                <tr key={contest.id} className="hover:bg-gray-800/50">
                  <td className="px-6 py-4">
                    <div>
                      <p className="font-medium text-white">{contest.title}</p>
                      <p className="text-sm text-gray-500">
                        {contest.category === 'algorithm' ? t('contest.category.algorithm') :
                         contest.category === 'heuristic' ? t('contest.category.heuristic') :
                         contest.category === 'data-science' ? t('contest.category.dataScience') : contest.category}
                      </p>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium ${
                      contest.status === 'active' ? 'bg-green-900/50 text-green-400' :
                      contest.status === 'upcoming' ? 'bg-blue-900/50 text-blue-400' :
                      'bg-gray-800 text-gray-400'
                    }`}>
                      {contest.status === 'active' && <Activity className="w-3 h-3" />}
                      {contest.status === 'upcoming' && <Clock className="w-3 h-3" />}
                      {contest.status === 'active' ? t('contest.status.active') :
                       contest.status === 'upcoming' ? t('contest.status.upcoming') :
                       t('contest.status.ended')}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-gray-300 capitalize">
                    {contest.mode === 'traditional' ? t('contest.mode.traditional') :
                     contest.mode === 'vibe' ? t('contest.mode.vibe') :
                     contest.mode === 'hybrid' ? t('contest.mode.hybrid') : contest.mode}
                  </td>
                  <td className="px-6 py-4 text-center text-gray-300">{contest.participants}</td>
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-end gap-2">
                      <Link
                        to={`/contests/${contest.id}`}
                        className="p-2 text-gray-500 hover:text-white transition-colors"
                      >
                        <Eye className="w-4 h-4" />
                      </Link>
                      <button className="p-2 text-gray-500 hover:text-white transition-colors">
                        <Edit className="w-4 h-4" />
                      </button>
                      <button className="p-2 text-gray-500 hover:text-red-400 transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="card-dark p-8 text-center">
          <Users className="w-16 h-16 text-gray-700 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-300 mb-2">User Management</h3>
          <p className="text-gray-500">User management features coming soon.</p>
        </div>
      )}
    </div>
  );
}
