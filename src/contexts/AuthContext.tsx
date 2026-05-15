import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import { User } from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import { isApiConfigured } from '../lib/apiClient';
import {
  loginUser,
  registerUser,
  logoutUser,
  getCurrentUser,
  onAuthStateChange,
  resendVerificationEmail,
  isBackendAvailable,
  resetBackendAvailability,
} from '../services/authService';

type AuthMode = 'mock' | 'supabase' | 'backend';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  /** Accepts an email *or* username when running against the FastAPI backend. */
  login: (identifier: string, password: string) => Promise<boolean>;
  register: (username: string, email: string, password: string) => Promise<boolean>;
  logout: () => void;
  resendVerification: (email: string) => Promise<boolean>;
  loading: boolean;
  error: string | null;
  needsEmailVerification: boolean;
  /** @deprecated kept for compatibility with existing pages. */
  isSupabaseMode: boolean;
  authMode: AuthMode;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Mock users used when neither the FastAPI backend nor Supabase are reachable.
const ADMIN_EMAIL = 'admin@vibearena.com';
const ADMIN_PASSWORD = 'admin';
const USER_EMAIL = 'user@vibearena.com';
const USER_PASSWORD = 'user';

const mockUsers: Map<string, { user: User; password: string }> = new Map([
  [
    ADMIN_EMAIL,
    {
      user: {
        id: 'admin-1',
        email: ADMIN_EMAIL,
        username: 'admin',
        displayName: 'Arena Admin',
        role: 'admin',
        rating: 9999,
        contestsParticipated: 0,
        wins: 0,
        createdAt: new Date('2024-01-01'),
      },
      password: ADMIN_PASSWORD,
    },
  ],
  [
    USER_EMAIL,
    {
      user: {
        id: 'user-1',
        email: USER_EMAIL,
        username: 'contestant',
        displayName: 'Demo Contestant',
        role: 'user',
        rating: 1500,
        contestsParticipated: 12,
        wins: 3,
        createdAt: new Date('2024-06-15'),
      },
      password: USER_PASSWORD,
    },
  ],
]);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsEmailVerification, setNeedsEmailVerification] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('mock');

  // Initial mode probe: prefer the FastAPI backend, then Supabase, else mock.
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      let mode: AuthMode = 'mock';
      if (isApiConfigured()) {
        const alive = await isBackendAvailable();
        if (alive) mode = 'backend';
      }
      if (mode === 'mock' && isSupabaseConfigured()) {
        mode = 'supabase';
      }
      if (cancelled) return;
      setAuthMode(mode);

      if (mode === 'backend' || mode === 'supabase') {
        const me = await getCurrentUser();
        if (!cancelled) setUser(me);
      } else {
        // Mock mode: hydrate from localStorage.
        try {
          const saved = localStorage.getItem('vibearena_user');
          if (saved) setUser(JSON.parse(saved));
        } catch {
          localStorage.removeItem('vibearena_user');
        }
      }
      if (!cancelled) setLoading(false);
    };
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Supabase only: live auth state subscription.
  useEffect(() => {
    if (authMode !== 'supabase') return;
    const unsubscribe = onAuthStateChange((newUser) => setUser(newUser));
    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [authMode]);

  const login = useCallback(
    async (identifier: string, password: string): Promise<boolean> => {
      setLoading(true);
      setError(null);
      setNeedsEmailVerification(false);

      if (authMode === 'backend' || authMode === 'supabase') {
        const result = await loginUser(identifier, password);
        if (result.success && result.user) {
          setUser(result.user);
          setLoading(false);
          return true;
        }
        if (result.needsEmailVerification) setNeedsEmailVerification(true);
        setError(result.error || 'Login failed');
        setLoading(false);
        return false;
      }

      // Mock fallback: pretend-async so the spinner shows briefly.
      await new Promise((r) => setTimeout(r, 300));
      const userData = mockUsers.get(identifier);
      if (userData && userData.password === password) {
        setUser(userData.user);
        localStorage.setItem('vibearena_user', JSON.stringify(userData.user));
        setLoading(false);
        return true;
      }
      setError('Invalid email or password');
      setLoading(false);
      return false;
    },
    [authMode]
  );

  const register = useCallback(
    async (username: string, email: string, password: string): Promise<boolean> => {
      setLoading(true);
      setError(null);
      setNeedsEmailVerification(false);

      if (authMode === 'backend' || authMode === 'supabase') {
        const result = await registerUser(username, email, password);
        if (result.needsEmailVerification) {
          setNeedsEmailVerification(true);
          setLoading(false);
          return true;
        }
        if (result.success && result.user) {
          setUser(result.user);
          setLoading(false);
          return true;
        }
        setError(result.error || 'Registration failed');
        setLoading(false);
        return false;
      }

      // Mock fallback
      await new Promise((r) => setTimeout(r, 300));
      if (mockUsers.has(email)) {
        setError('Email already registered');
        setLoading(false);
        return false;
      }
      const newUser: User = {
        id: `user-${Date.now()}`,
        email,
        username,
        displayName: username,
        role: 'user',
        rating: 1200,
        contestsParticipated: 0,
        wins: 0,
        createdAt: new Date(),
      };
      mockUsers.set(email, { user: newUser, password });
      setUser(newUser);
      localStorage.setItem('vibearena_user', JSON.stringify(newUser));
      setLoading(false);
      return true;
    },
    [authMode]
  );

  const logout = useCallback(async () => {
    if (authMode === 'backend' || authMode === 'supabase') {
      await logoutUser();
    } else {
      localStorage.removeItem('vibearena_user');
    }
    setUser(null);
    setNeedsEmailVerification(false);
    resetBackendAvailability();
  }, [authMode]);

  const resendVerification = useCallback(
    async (email: string): Promise<boolean> => {
      if (authMode !== 'supabase') return true; // backend mode has no email step
      const result = await resendVerificationEmail(email);
      if (!result.success) {
        setError(result.error || 'Failed to resend verification email');
        return false;
      }
      return true;
    },
    [authMode]
  );

  const value: AuthContextType = {
    user,
    isAuthenticated: !!user,
    isAdmin: user?.role === 'admin',
    login,
    register,
    logout,
    resendVerification,
    loading,
    error,
    needsEmailVerification,
    isSupabaseMode: authMode === 'supabase',
    authMode,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
