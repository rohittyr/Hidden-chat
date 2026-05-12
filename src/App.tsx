import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, updateDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { auth, db } from './lib/firebase';
import { useAuthStore } from './store/useAuthStore';
import { handleFirestoreError, OperationType } from './lib/error-handler';

import LoginScreen from './components/LoginScreen';
import HomeListScreen from './components/HomeListScreen';
import SearchScreen from './components/SearchScreen';
import ProfileScreen from './components/ProfileScreen';
import ChatRoomScreen from './components/ChatRoomScreen';
import BottomNav from './components/BottomNav';

import FloatingHearts from './components/FloatingHearts';

import GlobalNotification from './components/GlobalNotification';

import PublicProfileScreen from './components/PublicProfileScreen';

function ProtectedRoute() {
  const { user, loading } = useAuthStore();
  
  if (loading) {
    return <div className="w-full h-screen dark:bg-black bg-gray-50 flex items-center justify-center"><div className="animate-spin h-8 w-8 border-4 border-gray-300 border-t-blue-600 dark:border-t-blue-400 rounded-full"></div></div>;
  }
  
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  
  return (
    <>
      <GlobalNotification />
      <Outlet />
    </>
  );
}

function MainLayout() {
  return (
    <div className="w-full h-full flex flex-col relative h-[100dvh]">
      <FloatingHearts count={15} />
      <div className="flex-1 overflow-hidden relative z-10">
        <Outlet />
      </div>
      <BottomNav />
    </div>
  );
}

export default function App() {
  const { user, setUser, setUserProfile, setLoading, theme } = useAuthStore();

  useEffect(() => {
    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      if (isDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    };
    applyTheme();

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => {
      if (theme === 'system') applyTheme();
    };
    mediaQuery.addEventListener('change', listener);
    return () => mediaQuery.removeEventListener('change', listener);
  }, [theme]);

  useEffect(() => {
    let unsubscribeProfile: (() => void) | undefined;
    
    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      setUser(user);
      if (user) {
        // Real-time listener for user profile
        unsubscribeProfile = onSnapshot(doc(db, 'users', user.uid), (userDoc) => {
          if (userDoc.exists()) {
             setUserProfile(userDoc.data() as any);
          } else {
             // Keep auto-create logic for missing profile, but do it outside listener or handle here
             const profileData = {
               uid: user.uid,
               username: user.email?.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '') || `user${user.uid.slice(0, 4)}`,
               displayName: user.displayName || 'Hidden Love User',
               photoURL: user.photoURL?.replace('=s96-c', '=s400-c') || '',
               bio: 'Hey there! I am using Hidden Love Chat.',
               isOnline: true,
               lastSeen: Date.now(),
               createdAt: Date.now()
             };
             setDoc(doc(db, 'users', user.uid), profileData).catch(() => {});
          }
          setLoading(false);
        }, (error) => {
           handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
           setLoading(false);
        });

        try {
          // Update last seen
          await setDoc(doc(db, 'users', user.uid), {
            lastSeen: Date.now(),
            isOnline: true
          }, { merge: true });
        } catch (err) {}
      } else {
        if (unsubscribeProfile) {
          unsubscribeProfile();
          unsubscribeProfile = undefined;
        }
        setUserProfile(null);
        setLoading(false);
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfile) {
        unsubscribeProfile();
      }
    };
  }, [setUser, setUserProfile, setLoading]);

  useEffect(() => {
    if (!user) return;

    const updatePresence = async (isOnline: boolean) => {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          isOnline,
          lastSeen: Date.now()
        });
      } catch (err) {
        // ignore
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        updatePresence(false);
      } else {
        updatePresence(true);
      }
    };

    const handleBeforeUnload = () => {
      updatePresence(false);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);

    // Heartbeat every minute
    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        updatePresence(true);
      }
    }, 60000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      clearInterval(intervalId);
    };
  }, [user]);

  // Provide a simulator-like frame for desktop view
  return (
    <div className="w-full h-[100dvh] bg-gray-100 dark:bg-zinc-950 flex items-center justify-center font-sans">
      <div className="w-full max-w-md h-full relative overflow-hidden bg-white dark:bg-black text-black dark:text-[#F5F5F5] sm:h-[850px] sm:max-h-[90vh] sm:rounded-[40px] sm:border-[8px] sm:border-gray-300 dark:sm:border-[#262626] sm:shadow-2xl flex flex-col mx-auto">
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginScreen />} />
            
            <Route element={<ProtectedRoute />}>
              <Route element={<MainLayout />}>
                <Route path="/" element={<HomeListScreen />} />
                <Route path="/search" element={<SearchScreen />} />
                <Route path="/profile" element={<ProfileScreen />} />
              </Route>
              <Route path="/u/:id" element={<PublicProfileScreen />} />
              <Route path="/chat/:chatId" element={<ChatRoomScreen />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </div>
    </div>
  );
}

