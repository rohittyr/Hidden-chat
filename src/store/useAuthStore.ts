import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { User as FirebaseUser } from 'firebase/auth';

type ThemeState = 'light' | 'dark' | 'system';

interface AuthState {
  user: FirebaseUser | null;
  userProfile: UserProfile | null;
  loading: boolean;
  setUser: (user: FirebaseUser | null) => void;
  setUserProfile: (profile: UserProfile | null) => void;
  setLoading: (loading: boolean) => void;
  theme: ThemeState;
  setTheme: (theme: ThemeState) => void;
}

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  photoURL: string;
  bio: string;
  isOnline: boolean;
  lastSeen: number;
  badgeColor?: string;
  isModerator?: boolean;
  moderatorStatus?: string;
  profileVisits?: number;
  followersCount?: number;
  followingCount?: number;
  postsCount?: number;
  violationCount?: number;
  suspendedUntil?: number;
  isBanned?: boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      userProfile: null,
      loading: true,
      theme: 'system', // Default system mode
      setUser: (user) => set({ user }),
      setUserProfile: (profile) => set({ userProfile: profile }),
      setLoading: (loading) => set({ loading }),
      setTheme: (theme) => set({ theme }),
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({ theme: state.theme }), // only persist theme
    }
  )
);
