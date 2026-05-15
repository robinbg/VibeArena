/**
 * Auth service.
 *
 * Talks to the VibeArena FastAPI backend by default. If the backend isn't
 * reachable (or `VITE_API_BASE_URL` isn't set) and Supabase is configured, the
 * old Supabase flows are used instead — that keeps the existing demo modes
 * (mock + Supabase + new backend) all working from a single codebase.
 */

import { api, ApiError, isApiAlive, isApiConfigured, setToken } from '../lib/apiClient';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { User } from '../types';
import { Profile } from '../types/supabase';

export interface AuthResult {
  success: boolean;
  user?: User;
  error?: string;
  needsEmailVerification?: boolean;
}

// ---------------------------------------------------------------------------
// Backend (FastAPI) types & adapter
// ---------------------------------------------------------------------------

interface BackendUser {
  id: number;
  username: string;
  email?: string | null;
  role: 'admin' | 'player';
  display_name?: string | null;
  avatar_url?: string | null;
  rating?: number;
  contests_participated?: number;
  wins?: number;
  created_at?: string | null;
}

interface BackendTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: BackendUser;
}

interface BackendUserProfile extends BackendUser {
  remaining_tokens?: number;
  active_contest_id?: number | null;
}

function backendUserToAppUser(u: BackendUser): User {
  return {
    id: String(u.id),
    email: u.email ?? '',
    username: u.username,
    displayName: u.display_name ?? u.username,
    avatar: u.avatar_url ?? undefined,
    // Map backend roles → frontend roles ('player' becomes 'user').
    role: u.role === 'admin' ? 'admin' : 'user',
    rating: u.rating ?? 1200,
    contestsParticipated: u.contests_participated ?? 0,
    wins: u.wins ?? 0,
    createdAt: u.created_at ? new Date(u.created_at) : new Date(),
  };
}

/** Cached health-probe result so we don't ping `/health` on every call. */
let _backendAvailable: boolean | null = null;
let _backendProbe: Promise<boolean> | null = null;

export async function isBackendAvailable(force = false): Promise<boolean> {
  if (!isApiConfigured()) return false;
  if (!force && _backendAvailable !== null) return _backendAvailable;
  if (_backendProbe) return _backendProbe;
  _backendProbe = isApiAlive().then((ok) => {
    _backendAvailable = ok;
    _backendProbe = null;
    return ok;
  });
  return _backendProbe;
}

/** Force a re-probe (e.g. after explicit logout). */
export function resetBackendAvailability() {
  _backendAvailable = null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  if (await isBackendAvailable()) {
    try {
      const r = await api<{ available: boolean }>(
        `/api/v1/auth/check-username?username=${encodeURIComponent(username)}`,
        { anonymous: true }
      );
      return Boolean(r?.available);
    } catch {
      return false;
    }
  }

  if (isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', username.toLowerCase())
      .maybeSingle();
    if (error) {
      console.error('Error checking username:', error);
      return false;
    }
    return !data;
  }

  return true;
}

export async function registerUser(
  username: string,
  email: string,
  password: string
): Promise<AuthResult> {
  // ---- Path 1: FastAPI backend ----
  if (await isBackendAvailable()) {
    try {
      const r = await api<BackendTokenResponse>('/api/v1/auth/register', {
        method: 'POST',
        anonymous: true,
        body: {
          username,
          email: email || undefined,
          password,
          display_name: username,
        },
      });
      setToken(r.access_token);
      return { success: true, user: backendUserToAppUser(r.user) };
    } catch (err) {
      if (err instanceof ApiError) {
        return { success: false, error: err.message };
      }
      return { success: false, error: 'Network error. Is the backend running?' };
    }
  }

  // ---- Path 2: Supabase (legacy) ----
  if (isSupabaseConfigured() && supabase) {
    return registerWithSupabase(username, email, password);
  }

  return {
    success: false,
    error: 'No backend configured. Set VITE_API_BASE_URL or VITE_SUPABASE_URL.',
  };
}

export async function loginUser(emailOrUsername: string, password: string): Promise<AuthResult> {
  // ---- Path 1: FastAPI backend ----
  if (await isBackendAvailable()) {
    try {
      const r = await api<BackendTokenResponse>('/api/v1/auth/login', {
        method: 'POST',
        anonymous: true,
        body: { identifier: emailOrUsername, password },
      });
      setToken(r.access_token);
      return { success: true, user: backendUserToAppUser(r.user) };
    } catch (err) {
      if (err instanceof ApiError) {
        return { success: false, error: err.message };
      }
      return { success: false, error: 'Network error. Is the backend running?' };
    }
  }

  // ---- Path 2: Supabase (legacy) ----
  if (isSupabaseConfigured() && supabase) {
    return loginWithSupabase(emailOrUsername, password);
  }

  return {
    success: false,
    error: 'No backend configured. Set VITE_API_BASE_URL or VITE_SUPABASE_URL.',
  };
}

export async function logoutUser(): Promise<void> {
  // Backend: stateless JWT — drop the token client-side. Optionally hit the
  // logout endpoint so server-side audit logs note the session end.
  if (await isBackendAvailable()) {
    try {
      await api('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    setToken(null);
    return;
  }
  if (isSupabaseConfigured() && supabase) {
    await supabase.auth.signOut();
  }
}

export async function getCurrentUser(): Promise<User | null> {
  if (await isBackendAvailable()) {
    try {
      const me = await api<BackendUserProfile>('/api/v1/user/profile');
      return backendUserToAppUser(me);
    } catch {
      // Token expired / invalid — apiClient already cleared it on 401.
      return null;
    }
  }

  if (isSupabaseConfigured() && supabase) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) return null;

    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', session.user.id)
      .single();
    if (!profile) return null;
    return supabaseProfileToUser(profile);
  }

  return null;
}

export function onAuthStateChange(
  callback: (user: User | null) => void
): (() => void) | null {
  // The FastAPI backend uses stateless JWTs, so there's no real-time auth
  // event stream — return null and let consumers stick with their existing
  // local state. If Supabase is the auth provider, expose its subscription.
  if (!(isSupabaseConfigured() && supabase)) return null;
  const supabaseClient = supabase;

  const {
    data: { subscription },
  } = supabaseClient.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_IN' && session?.user) {
      const { data: profile } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .single();
      if (profile) callback(supabaseProfileToUser(profile));
    } else if (event === 'SIGNED_OUT') {
      callback(null);
    }
  });

  return () => subscription.unsubscribe();
}

export async function resendVerificationEmail(email: string): Promise<AuthResult> {
  // The FastAPI backend has no email verification step — auto-success.
  if (await isBackendAvailable()) {
    return { success: true };
  }

  if (isSupabaseConfigured() && supabase) {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  }

  return { success: false, error: 'No auth backend configured' };
}

export async function requestPasswordReset(email: string): Promise<AuthResult> {
  if (isSupabaseConfigured() && supabase) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  }
  return { success: false, error: 'Password reset is only supported in Supabase mode' };
}

export async function updatePassword(newPassword: string): Promise<AuthResult> {
  if (isSupabaseConfigured() && supabase) {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { success: false, error: error.message };
    return { success: true };
  }
  return { success: false, error: 'Password update is only supported in Supabase mode' };
}

// ---------------------------------------------------------------------------
// Supabase legacy paths (kept verbatim from the previous version)
// ---------------------------------------------------------------------------

function supabaseProfileToUser(profile: Profile): User {
  return {
    id: profile.id,
    email: profile.email,
    username: profile.username,
    displayName: profile.display_name,
    avatar: profile.avatar_url || undefined,
    role: profile.role,
    rating: profile.rating,
    contestsParticipated: profile.contests_participated,
    wins: profile.wins,
    createdAt: new Date(profile.created_at),
  };
}

async function registerWithSupabase(
  username: string,
  email: string,
  password: string
): Promise<AuthResult> {
  if (!supabase) return { success: false, error: 'Supabase not configured' };

  const usernameAvailable = await checkUsernameAvailable(username);
  if (!usernameAvailable) return { success: false, error: 'Username is already taken' };

  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { username: username.toLowerCase(), display_name: username },
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  });
  if (authError) return { success: false, error: authError.message };
  if (!authData.user) return { success: false, error: 'Failed to create user' };
  if (authData.user.identities?.length === 0) {
    return { success: false, error: 'This email is already registered' };
  }
  if (!authData.session) {
    return { success: true, needsEmailVerification: true };
  }

  await supabase.from('profiles').insert({
    id: authData.user.id,
    email: email.toLowerCase(),
    username: username.toLowerCase(),
    display_name: username,
    role: 'user',
    rating: 1200,
    contests_participated: 0,
    wins: 0,
    email_verified: !!authData.user.email_confirmed_at,
  });

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', authData.user.id)
    .single();
  return profile
    ? { success: true, user: supabaseProfileToUser(profile) }
    : {
        success: true,
        user: {
          id: authData.user.id,
          email: authData.user.email || email,
          username: username.toLowerCase(),
          displayName: username,
          role: 'user',
          rating: 1200,
          contestsParticipated: 0,
          wins: 0,
          createdAt: new Date(),
        },
      };
}

async function loginWithSupabase(email: string, password: string): Promise<AuthResult> {
  if (!supabase) return { success: false, error: 'Supabase not configured' };

  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (authError) {
    if (authError.message.includes('Email not confirmed')) {
      return {
        success: false,
        error: 'Please verify your email before logging in',
        needsEmailVerification: true,
      };
    }
    return { success: false, error: authError.message };
  }
  if (!authData.user) return { success: false, error: 'Login failed' };

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', authData.user.id)
    .single();
  if (profileError || !profile) {
    const metadata = authData.user.user_metadata;
    return {
      success: true,
      user: {
        id: authData.user.id,
        email: authData.user.email || email,
        username: metadata?.username || email.split('@')[0],
        displayName: metadata?.display_name || metadata?.username || email.split('@')[0],
        role: 'user',
        rating: 1200,
        contestsParticipated: 0,
        wins: 0,
        createdAt: new Date(),
      },
    };
  }
  return { success: true, user: supabaseProfileToUser(profile) };
}
