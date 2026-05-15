import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { 
  Menu, X, LogOut, Trophy, 
  Code2, ChevronDown, Shield, Eye
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useMock } from '../contexts/MockContext';
import LanguageSwitcher from './LanguageSwitcher';

interface NavbarProps {
  isMockMode?: boolean;
}

export default function Navbar({ isMockMode = false }: NavbarProps) {
  const { t } = useTranslation();
  const { user: authUser, isAuthenticated: authIsAuthenticated, isAdmin: authIsAdmin, logout } = useAuth();
  const { mockUser, mockRole, exitMockMode } = useMock();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  // Use mock user/auth if in mock mode
  const user = isMockMode ? mockUser : authUser;
  const isAuthenticated = isMockMode ? !!mockUser : authIsAuthenticated;
  const isAdmin = isMockMode ? mockRole === 'admin' : authIsAdmin;
  
  // Path prefix for mock mode
  const pathPrefix = isMockMode ? '/mock' : '';

  const handleLogout = () => {
    if (isMockMode) {
      exitMockMode();
    } else {
      logout();
      navigate('/');
    }
    setUserMenuOpen(false);
  };

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-gray-950/80 backdrop-blur-lg border-b border-gray-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center gap-8">
            <Link to={pathPrefix || '/'} className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-xl gradient-primary flex items-center justify-center glow-purple">
                <Code2 className="w-6 h-6 text-white" />
              </div>
              <span className="text-xl font-bold gradient-text">VibeArena</span>
              {isMockMode && (
                <span className="ml-2 px-2 py-0.5 bg-purple-600/30 border border-purple-500/50 rounded text-xs text-purple-300 flex items-center gap-1">
                  <Eye className="w-3 h-3" />
                  Demo
                </span>
              )}
            </Link>
            
            <div className="hidden md:flex items-center gap-6">
              <Link to={`${pathPrefix}/contests`} className="text-gray-300 hover:text-white transition-colors">
                {t('nav.contests')}
              </Link>
              <Link to={`${pathPrefix}/leaderboard/global`} className="text-gray-300 hover:text-white transition-colors">
                {t('leaderboard.title')}
              </Link>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-4">
            <LanguageSwitcher />
            
            {isAuthenticated ? (
              <div className="relative">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-gray-800 transition-colors"
                >
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
                    <span className="text-white text-sm font-medium">
                      {user?.username.charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <span className="text-gray-200">{user?.username}</span>
                  <ChevronDown className="w-4 h-4 text-gray-400" />
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-48 bg-gray-900 border border-gray-800 rounded-xl shadow-xl py-2 animate-fade-in">
                    <div className="px-4 py-2 border-b border-gray-800">
                      <p className="text-sm text-gray-400">{t('auth.login.subtitle')}</p>
                      <p className="text-sm font-medium text-white truncate">{user?.email}</p>
                    </div>
                    
                    <Link
                      to={`${pathPrefix}/submissions`}
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 text-gray-300 hover:bg-gray-800 hover:text-white transition-colors"
                    >
                      <Trophy className="w-4 h-4" />
                      {t('submissions.title')}
                    </Link>
                    
                    {isAdmin && (
                      <Link
                        to={`${pathPrefix}/admin`}
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-2 px-4 py-2 text-purple-400 hover:bg-gray-800 hover:text-purple-300 transition-colors"
                      >
                        <Shield className="w-4 h-4" />
                        {t('nav.admin')}
                      </Link>
                    )}
                    
                    <button
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 px-4 py-2 text-red-400 hover:bg-gray-800 hover:text-red-300 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      {isMockMode ? t('mock.exitDemo') : t('common.logout')}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link to="/login" className="btn-secondary">
                  {t('common.login')}
                </Link>
                <Link to="/register" className="btn-primary">
                  {t('common.register')}
                </Link>
              </>
            )}
          </div>

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 rounded-lg hover:bg-gray-800 transition-colors"
          >
            {mobileMenuOpen ? (
              <X className="w-6 h-6 text-gray-300" />
            ) : (
              <Menu className="w-6 h-6 text-gray-300" />
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden bg-gray-900 border-t border-gray-800 animate-fade-in">
          <div className="px-4 py-4 space-y-2">
            <div className="px-4 py-2">
              <LanguageSwitcher />
            </div>
            
            <Link
              to={`${pathPrefix}/contests`}
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-2 text-gray-300 hover:bg-gray-800 rounded-lg"
            >
              {t('nav.contests')}
            </Link>
            <Link
              to={`${pathPrefix}/leaderboard/global`}
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-2 text-gray-300 hover:bg-gray-800 rounded-lg"
            >
              {t('leaderboard.title')}
            </Link>
            
            {isAuthenticated ? (
              <>
                <Link
                  to={`${pathPrefix}/submissions`}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-4 py-2 text-gray-300 hover:bg-gray-800 rounded-lg"
                >
                  {t('submissions.title')}
                </Link>
                {isAdmin && (
                  <Link
                    to={`${pathPrefix}/admin`}
                    onClick={() => setMobileMenuOpen(false)}
                    className="block px-4 py-2 text-purple-400 hover:bg-gray-800 rounded-lg"
                  >
                    {t('nav.admin')}
                  </Link>
                )}
                <button
                  onClick={() => { handleLogout(); setMobileMenuOpen(false); }}
                  className="w-full text-left px-4 py-2 text-red-400 hover:bg-gray-800 rounded-lg"
                >
                  {isMockMode ? t('mock.exitDemo') : t('common.logout')}
                </button>
              </>
            ) : !isMockMode ? (
              <div className="pt-2 space-y-2">
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block w-full text-center btn-secondary"
                >
                  {t('common.login')}
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block w-full text-center btn-primary"
                >
                  {t('common.register')}
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </nav>
  );
}
