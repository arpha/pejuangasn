import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { UserProfile } from '@/types';

export function generateSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

interface AuthState {
  profile: UserProfile | null;
  sessionToken: string | null;
  loading: boolean;
  setProfile: (profile: UserProfile | null) => void;
  setSessionToken: (sessionToken: string | null) => void;
  setLoading: (loading: boolean) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      profile: null,
      sessionToken: null,
      loading: true,
      setProfile: (profile) => set({ profile, loading: false }),
      setSessionToken: (sessionToken) => set({ sessionToken }),
      setLoading: (loading) => set({ loading }),
      logout: () => set({ profile: null, sessionToken: null, loading: false }),
    }),
    {
      name: 'kawanasn-auth-session',
      partialize: (state) => ({
        profile: state.profile,
        sessionToken: state.sessionToken,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setLoading(false);
      },
    }
  )
);
