import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMock } from '../contexts/MockContext';
import { 
  Shield, User, ChevronDown, ChevronUp, 
  LogOut, Eye, ExternalLink 
} from 'lucide-react';
import { Link } from 'react-router-dom';

export default function MockModeSwitcher() {
  const { t } = useTranslation();
  const { isMockMode, mockRole, mockUser, switchToAdmin, switchToUser, exitMockMode } = useMock();
  const [isExpanded, setIsExpanded] = useState(false);

  if (!isMockMode) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50">
      {/* Collapsed button */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className={`flex items-center gap-2 px-4 py-2 rounded-full shadow-lg transition-all ${
          mockRole === 'admin' 
            ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white' 
            : 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white'
        }`}
      >
        <Eye className="w-4 h-4" />
        <span className="text-sm font-medium">
          {t('mock.demoMode')} - {mockRole === 'admin' ? t('mock.admin') : t('mock.contestant')}
        </span>
        {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
      </button>

      {/* Expanded panel */}
      {isExpanded && (
        <div className="absolute bottom-12 right-0 w-72 bg-gray-900 rounded-xl shadow-2xl border border-gray-700 overflow-hidden">
          {/* Header */}
          <div className="p-4 bg-gradient-to-r from-purple-900/50 to-blue-900/50 border-b border-gray-700">
            <h3 className="text-white font-semibold flex items-center gap-2">
              <Eye className="w-5 h-5 text-purple-400" />
              {t('mock.title')}
            </h3>
            <p className="text-xs text-gray-400 mt-1">{t('mock.description')}</p>
          </div>

          {/* Current user info */}
          {mockUser && (
            <div className="p-3 border-b border-gray-800">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                  mockRole === 'admin' ? 'bg-purple-600' : 'bg-cyan-600'
                }`}>
                  {mockRole === 'admin' ? <Shield className="w-5 h-5" /> : <User className="w-5 h-5" />}
                </div>
                <div>
                  <p className="text-white font-medium text-sm">{mockUser.displayName}</p>
                  <p className="text-xs text-gray-500">{mockUser.email}</p>
                </div>
              </div>
            </div>
          )}

          {/* Role switcher */}
          <div className="p-3 space-y-2">
            <p className="text-xs text-gray-500 uppercase tracking-wide mb-2">{t('mock.switchRole')}</p>
            
            <button
              onClick={switchToAdmin}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-all ${
                mockRole === 'admin'
                  ? 'bg-purple-600/20 border border-purple-500 text-purple-300'
                  : 'bg-gray-800 hover:bg-gray-700 text-gray-300'
              }`}
            >
              <Shield className="w-4 h-4" />
              <div className="flex-1 text-left">
                <p className="text-sm font-medium">{t('mock.adminRole')}</p>
                <p className="text-xs text-gray-500">{t('mock.adminDesc')}</p>
              </div>
              {mockRole === 'admin' && <span className="text-xs text-purple-400">✓</span>}
            </button>

            <button
              onClick={switchToUser}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-all ${
                mockRole === 'user'
                  ? 'bg-cyan-600/20 border border-cyan-500 text-cyan-300'
                  : 'bg-gray-800 hover:bg-gray-700 text-gray-300'
              }`}
            >
              <User className="w-4 h-4" />
              <div className="flex-1 text-left">
                <p className="text-sm font-medium">{t('mock.contestantRole')}</p>
                <p className="text-xs text-gray-500">{t('mock.contestantDesc')}</p>
              </div>
              {mockRole === 'user' && <span className="text-xs text-cyan-400">✓</span>}
            </button>
          </div>

          {/* Quick links */}
          <div className="p-3 border-t border-gray-800 space-y-2">
            <p className="text-xs text-gray-500 uppercase tracking-wide mb-2">{t('mock.quickLinks')}</p>
            
            {mockRole === 'admin' && (
              <Link
                to="/mock/admin"
                className="flex items-center gap-2 text-sm text-gray-300 hover:text-white transition-colors"
              >
                <ExternalLink className="w-3 h-3" />
                {t('mock.goToAdmin')}
              </Link>
            )}
            
            <Link
              to="/mock/contests"
              className="flex items-center gap-2 text-sm text-gray-300 hover:text-white transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              {t('mock.goToContests')}
            </Link>
          </div>

          {/* Exit button */}
          <div className="p-3 border-t border-gray-800">
            <button
              onClick={exitMockMode}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-red-900/30 hover:bg-red-900/50 text-red-400 rounded-lg transition-all"
            >
              <LogOut className="w-4 h-4" />
              <span className="text-sm">{t('mock.exitDemo')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
