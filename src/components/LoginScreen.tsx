import React, { useState } from 'react';
import { 
  signInWithPopup, GoogleAuthProvider, 
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, updateProfile 
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { useNavigate } from 'react-router-dom';
import { Instagram, Loader2, Mail, Lock, User as UserIcon } from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/error-handler';
import { useAuthStore } from '../store/useAuthStore';

type AuthMode = 'main' | 'login' | 'signup' | 'reset';

export default function LoginScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [authMode, setAuthMode] = useState<AuthMode>('main');
  
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');

  const navigate = useNavigate();

  const handleGoogleLogin = async () => {
    try {
      setLoading(true);
      setError('');
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({
        prompt: 'select_account'
      });
      const result = await signInWithPopup(auth, provider);
      await createOrUpdateUserDoc(result.user);
      navigate('/', { replace: true });
    } catch (err: any) {
      setError(err.message);
      handleFirestoreError(err, OperationType.CREATE, 'users');
    } finally {
      setLoading(false);
    }
  };

  const createOrUpdateUserDoc = async (user: any, customUsername?: string) => {
    const userRef = doc(db, 'users', user.uid);
    const userDoc = await getDoc(userRef);

    if (!userDoc.exists()) {
      const generatedUsername = customUsername || user.email?.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '') || `user${user.uid.slice(0, 4)}`;
      await setDoc(userRef, {
        uid: user.uid,
        username: generatedUsername,
        displayName: user.displayName || customUsername || 'New User',
        photoURL: user.photoURL?.replace('=s96-c', '=s400-c') || `https://ui-avatars.com/api/?name=${customUsername || 'U'}&background=random`,
        bio: 'Hey there! I am using Hidden Love Chat.',
        isOnline: true,
        lastSeen: Date.now(),
        createdAt: Date.now(),
        moderatorStatus: 'none',
        isModerator: false
      });
    }
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || !username) {
      setError('Please fill in all fields');
      return;
    }
    try {
      setLoading(true);
      setError('');
      const result = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(result.user, { displayName: username });
      await createOrUpdateUserDoc(result.user, username);
      navigate('/', { replace: true });
    } catch (err: any) {
      console.error(err);
      if (err.code === 'auth/operation-not-allowed') {
        setError('Email/Password login is not enabled. PLEASE GO TO FIREBASE CONSOLE -> Authentication -> Sign-in method -> Add new provider -> Email/Password -> Enable it.');
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please enter both email and password');
      return;
    }
    try {
      setLoading(true);
      setError('');
      await signInWithEmailAndPassword(auth, email, password);
      // Wait a moment for auth state to update, the app component handles redirect if auth is valid
      navigate('/', { replace: true });
    } catch (err: any) {
      console.error(err);
      if (err.code === 'auth/operation-not-allowed') {
        setError('Email/Password login is not enabled. PLEASE GO TO FIREBASE CONSOLE -> Authentication -> Sign-in method -> Add new provider -> Email/Password -> Enable it.');
      } else if (err.code === 'auth/invalid-credential') {
        setError('Invalid email or password. Please check your credentials and try again.');
      } else {
        setError(err.message || 'Failed to login');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      setError('Please enter your email to reset password');
      return;
    }
    try {
      setLoading(true);
      setError('');
      setMessage('');
      await sendPasswordResetEmail(auth, email);
      setMessage('Password reset email sent! Check your inbox.');
    } catch (err: any) {
      console.error(err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full w-full bg-white dark:bg-black p-6" style={{ overflowY: 'auto' }}>
      <div className="w-full max-w-sm flex flex-col items-center gap-6 my-auto pt-8 pb-12">
        <Instagram className="w-16 h-16 text-black dark:text-white" />
        
        <div className="text-center">
          <h1 className="text-4xl mb-2 text-black dark:text-white font-bold text-center">Hidden Love Chat</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Sign in to experience real-time messaging</p>
        </div>

        {error && (
          <div className="w-full p-3 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 text-sm rounded-lg text-center">
            {error}
          </div>
        )}
        
        {message && (
          <div className="w-full p-3 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-sm rounded-lg text-center">
            {message}
          </div>
        )}

        {authMode === 'main' && (
          <div className="w-full flex justify-center mt-2 flex-col gap-4">
             <button
                onClick={handleGoogleLogin}
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 bg-blue-500 hover:bg-blue-600 text-white font-medium py-3 px-4 rounded-xl transition-colors disabled:opacity-50"
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
                Continue with Google
              </button>
              
              <div className="relative flex py-2 items-center">
                  <div className="flex-grow border-t border-gray-300 dark:border-zinc-800"></div>
                  <span className="flex-shrink-0 mx-4 text-gray-400 text-sm font-medium">OR</span>
                  <div className="flex-grow border-t border-gray-300 dark:border-zinc-800"></div>
              </div>

              <button
                onClick={() => { setError(''); setMessage(''); setAuthMode('login'); }}
                className="w-full flex items-center justify-center gap-2 bg-gray-100 dark:bg-zinc-900 hover:bg-gray-200 dark:hover:bg-zinc-800 text-black dark:text-white font-medium py-3 px-4 rounded-xl transition-colors"
              >
                <Mail className="w-5 h-5" />
                Sign in with Email
              </button>
              <button
                onClick={() => { setError(''); setMessage(''); setAuthMode('signup'); }}
                className="w-full flex items-center justify-center gap-2 bg-transparent text-blue-500 hover:text-blue-600 font-medium py-2 px-4 rounded-xl transition-colors"
              >
                Create a new account
              </button>
          </div>
        )}

        {authMode === 'login' && (
          <form className="w-full flex flex-col gap-4 mt-2" onSubmit={handleEmailLogin}>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Mail className="h-5 w-5 text-gray-400" />
              </div>
              <input
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-10 w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-black dark:text-white rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Lock className="h-5 w-5 text-gray-400" />
              </div>
              <input
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-10 w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-black dark:text-white rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => { setError(''); setMessage(''); setAuthMode('reset'); }}
                className="text-sm font-medium text-blue-500 hover:text-blue-600"
              >
                Forgot Password?
              </button>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-blue-500 hover:bg-blue-600 text-white font-medium py-3 px-4 rounded-xl transition-colors disabled:opacity-50 mt-2"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
              Log In
            </button>
            <button
               type="button"
               disabled={loading}
               onClick={() => { setError(''); setMessage(''); setAuthMode('main'); }}
               className="w-full text-center text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 mt-2"
            >
               Back
            </button>
          </form>
        )}

        {authMode === 'signup' && (
          <form className="w-full flex flex-col gap-4 mt-2" onSubmit={handleEmailSignUp}>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <UserIcon className="h-5 w-5 text-gray-400" />
              </div>
              <input
                type="text"
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="pl-10 w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-black dark:text-white rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Mail className="h-5 w-5 text-gray-400" />
              </div>
              <input
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-10 w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-black dark:text-white rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Lock className="h-5 w-5 text-gray-400" />
              </div>
              <input
                type="password"
                placeholder="Password (min 6 chars)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-10 w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-black dark:text-white rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
                minLength={6}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-blue-500 hover:bg-blue-600 text-white font-medium py-3 px-4 rounded-xl transition-colors disabled:opacity-50 mt-2"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
              Create Account
            </button>
            <button
               type="button"
               disabled={loading}
               onClick={() => { setError(''); setMessage(''); setAuthMode('main'); }}
               className="w-full text-center text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 mt-2"
            >
               Back
            </button>
          </form>
        )}

        {authMode === 'reset' && (
          <form className="w-full flex flex-col gap-4 mt-2" onSubmit={handleResetPassword}>
            <p className="text-sm text-center text-gray-600 dark:text-gray-400 mb-2">
              Enter your email address to receive a password reset link.
            </p>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Mail className="h-5 w-5 text-gray-400" />
              </div>
              <input
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-10 w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-black dark:text-white rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-blue-500 hover:bg-blue-600 text-white font-medium py-3 px-4 rounded-xl transition-colors disabled:opacity-50 mt-2"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
              Send Reset Link
            </button>
            <button
               type="button"
               disabled={loading}
               onClick={() => { setError(''); setMessage(''); setAuthMode('login'); }}
               className="w-full text-center text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 mt-2"
            >
               Back to Login
            </button>
          </form>
        )}

      </div>
    </div>
  );
}
