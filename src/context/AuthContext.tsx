import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AppUser } from '../lib/types';
import { supabase } from '../lib/supabase';
import { fetchProfile, logAccess, signIn as doSignIn, signOut as doSignOut } from '../services/authService';

interface AuthContextValue {
  user: AppUser | null;
  loading: boolean;
  isAdmin: boolean;
  signIn: (emailOrUsername: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session?.user) {
        const profile = await fetchProfile(data.session.user.id);
        setUser(profile && profile.active ? profile : null);
        if (!profile || !profile.active) await supabase.auth.signOut();
        else void logAccess('session_resumed'); // app reaberto com sessão salva
      }
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      (async () => {
        if (event === 'SIGNED_OUT' || !session?.user) {
          setUser(null);
        } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          const profile = await fetchProfile(session.user.id);
          setUser(profile);
        }
      })();
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const value: AuthContextValue = {
    user,
    loading,
    isAdmin: user?.role === 'admin',
    async signIn(emailOrUsername, password) {
      const profile = await doSignIn(emailOrUsername, password);
      setUser(profile);
    },
    async signOut() {
      await doSignOut();
      setUser(null);
    },
    async refreshUser() {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) {
        setUser(await fetchProfile(data.session.user.id));
      }
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
