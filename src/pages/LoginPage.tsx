import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { LogIn, Mail, Lock, AlertCircle, Code2, CheckCircle, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';

export default function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { login, resendVerification, loading, error, needsEmailVerification, isSupabaseMode, authMode } = useAuth();

  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);

  const from = (location.state as { from?: { pathname: string } })?.from?.pathname || '/';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResendSuccess(false);
    const success = await login(formData.email, formData.password);
    if (success) {
      navigate(from, { replace: true });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData(prev => ({
      ...prev,
      [e.target.name]: e.target.value
    }));
  };

  const handleResendVerification = async () => {
    setResendLoading(true);
    const success = await resendVerification(formData.email);
    setResendLoading(false);
    if (success) {
      setResendSuccess(true);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center py-12 px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl gradient-primary mb-4 glow-purple">
            <Code2 className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white mb-2">{t('auth.login.title')}</h1>
          <p className="text-gray-400">{t('auth.login.subtitle')}</p>
        </div>

        <div className="card-dark p-8">
          {/* Email verification required message */}
          {needsEmailVerification && (
            <div className="mb-6 p-4 bg-yellow-900/30 border border-yellow-700 rounded-lg">
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-yellow-400 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-yellow-300 font-medium mb-1">
                    {t('auth.emailVerificationRequired')}
                  </p>
                  <p className="text-yellow-200/70 text-sm mb-3">
                    {t('auth.emailVerificationSent')}
                  </p>
                  {resendSuccess ? (
                    <div className="flex items-center gap-2 text-green-400 text-sm">
                      <CheckCircle className="w-4 h-4" />
                      {t('auth.resendSuccess')}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={resendLoading || !formData.email}
                      className="flex items-center gap-2 text-sm text-yellow-300 hover:text-yellow-200 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-4 h-4 ${resendLoading ? 'animate-spin' : ''}`} />
                      {t('auth.resendVerification')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {error && !needsEmailVerification && (
              <div className="flex items-center gap-2 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400">
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                <p className="text-sm">{error}</p>
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-300 mb-2">
                {t('auth.login.email')}
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                <input
                  type={authMode === 'backend' ? 'text' : 'email'}
                  id="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                  autoComplete="username"
                  className="input-dark pl-10"
                  placeholder={
                    authMode === 'backend' ? 'username or you@example.com' : 'you@example.com'
                  }
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-300 mb-2">
                {t('auth.login.password')}
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                <input
                  type="password"
                  id="password"
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  required
                  className="input-dark pl-10"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="w-4 h-4 rounded border-gray-600 bg-gray-800 text-purple-600 focus:ring-purple-500"
                />
                <span className="text-sm text-gray-400">{t('auth.login.rememberMe')}</span>
              </label>
              <a href="#" className="text-sm text-purple-400 hover:text-purple-300">
                {t('auth.login.forgotPassword')}
              </a>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full btn-primary py-3 flex items-center justify-center gap-2"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <LogIn className="w-5 h-5" />
                  {t('common.login')}
                </>
              )}
            </button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-gray-400">
              {t('auth.login.noAccount')}{' '}
              <Link to="/register" className="text-purple-400 hover:text-purple-300 font-medium">
                {t('auth.login.signUp')}
              </Link>
            </p>
          </div>

          {/* Demo accounts: shown in mock + backend modes (the FastAPI seed
              script provisions the same admin@ / user@ logins). */}
          {!isSupabaseMode && (
            <div className="mt-6 p-4 bg-gray-800/50 rounded-lg">
              <p className="text-sm text-gray-400 text-center mb-3">
                <strong className="text-gray-300">{t('auth.login.demoAccounts')}</strong>
                {authMode === 'backend' && (
                  <span className="ml-2 inline-block text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-900/40 border border-emerald-700/60 text-emerald-300 align-middle">
                    backend
                  </span>
                )}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const success = await login('admin@vibearena.com', 'admin');
                    if (success) navigate(from, { replace: true });
                  }}
                  className="flex-1 py-2 px-3 bg-purple-900/50 hover:bg-purple-800/50 border border-purple-700 rounded-lg text-sm text-purple-300 transition-colors"
                >
                  {t('auth.login.adminAccount')}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const success = await login('user@vibearena.com', 'user');
                    if (success) navigate(from, { replace: true });
                  }}
                  className="flex-1 py-2 px-3 bg-gray-700/50 hover:bg-gray-600/50 border border-gray-600 rounded-lg text-sm text-gray-300 transition-colors"
                >
                  {t('auth.login.userAccount')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
