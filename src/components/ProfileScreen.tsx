import React, { useState, useEffect, useRef } from 'react';
import { doc, updateDoc, setDoc } from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import { Settings, LogOut, Check, ChevronLeft, Moon, Sun, Monitor, Camera, CheckCircle, Loader2, Eye } from 'lucide-react';
import { auth, db, storage } from '../lib/firebase';
import { ref as storageRef, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { useAuthStore } from '../store/useAuthStore';
import { handleFirestoreError, OperationType } from '../lib/error-handler';
import { cn } from '../lib/utils';
import { renderNameWithBadge } from './ModeratorBadge';
import VerificationModal from './VerificationModal';

export default function ProfileScreen() {
  const { user, userProfile, theme, setTheme } = useAuthStore();
  const navigate = useNavigate();

  const handleToggleTheme = () => {
    if (theme === 'light') setTheme('dark');
    else if (theme === 'dark') setTheme('system');
    else setTheme('light');
  };
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(userProfile?.displayName || '');
  const [editUsername, setEditUsername] = useState(userProfile?.username || '');
  const [editBio, setEditBio] = useState(userProfile?.bio || '');
  const [editPhotoURL, setEditPhotoURL] = useState(userProfile?.photoURL || '');
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (userProfile) {
      setEditName(userProfile.displayName || '');
      setEditUsername(userProfile.username || '');
      setEditBio(userProfile.bio || '');
      setEditPhotoURL(userProfile.photoURL || '');
    }
  }, [userProfile]);

  const handleLogout = async () => {
    try {
      if (user) {
        try {
          await updateDoc(doc(db, 'users', user.uid), {
            isOnline: false,
            lastSeen: Date.now()
          });
        } catch (e) {
          // ignore
        }
      }
      await signOut(auth);
      navigate('/login', { replace: true });
    } catch (error) {
      console.error('Logout error', error);
    }
  };

  const handleShareProfile = async () => {
    const profileUrl = `${window.location.origin}/u/${userProfile?.username || user?.uid}`;
    
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'My Profile',
          text: `Check out my profile on Hidden Love Chat!`,
          url: profileUrl,
        });
        return;
      } catch (err) {
        // ignore aborts
      }
    }
    
    try {
      await navigator.clipboard.writeText(profileUrl);
      alert("Profile link copied to clipboard!");
    } catch (err) {
      console.error("Failed to copy", err);
    }
  };

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await setDoc(doc(db, 'users', user.uid), {
        displayName: editName,
        username: editUsername,
        bio: editBio,
        photoURL: editPhotoURL,
      }, { merge: true });
      setIsEditing(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    // Validate size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      alert("Image is too large. Maximum size is 5MB.");
      return;
    }

    setUploadingImage(true);
    try {
      const fileExt = file.name.split('.').pop() || 'jpg';
      const fileName = `${user.uid}_profile_${Date.now()}.${fileExt}`;
      const imgRef = storageRef(storage, `profiles/${fileName}`);
      
      const uploadTask = uploadBytesResumable(imgRef, file);
      
      uploadTask.on('state_changed', 
        (snapshot) => {}, 
        (error) => {
          console.error("Upload error:", error);
          setUploadingImage(false);
          alert("Failed to upload image. Please try again.");
        }, 
        async () => {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          setEditPhotoURL(downloadURL);
          setUploadingImage(false);
          
          if (!isEditing) {
            try {
              await setDoc(doc(db, 'users', user.uid), {
                photoURL: downloadURL
              }, { merge: true });
            } catch (err) {
              handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
            }
          }
        }
      );
    } catch (error) {
      console.error("Upload preparation error:", error);
      setUploadingImage(false);
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-gray-50 dark:bg-black overflow-y-auto hide-scrollbar pb-[80px]">
      {/* Header */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-gray-200 dark:border-zinc-800/50 shrink-0 sticky top-0 bg-white/40 dark:bg-black/40 backdrop-blur-md z-10 text-gray-900 dark:text-zinc-100">
        <div className="flex items-center gap-4">
          <span className="font-extrabold text-xl font-sans bg-gradient-to-r from-blue-500 to-indigo-400 bg-clip-text text-transparent">{userProfile?.username || 'Profile'}</span>
        </div>
        <div className="flex items-center gap-4 text-blue-600 dark:text-blue-400">
          <button onClick={handleToggleTheme} className="p-1 hover:text-blue-400 transition-colors" title={`Theme: ${theme}`}>
            {theme === 'system' ? <Monitor className="w-6 h-6" /> : theme === 'dark' ? <Moon className="w-6 h-6" /> : <Sun className="w-6 h-6" />}
          </button>
          <button className="p-1 hover:text-blue-400 transition-colors">
             <Settings className="w-6 h-6" />
          </button>
        </div>
      </div>

      <div className="px-4 py-6">
        <div className="flex flex-col items-center gap-4">
          <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
             <img 
                src={editPhotoURL || `https://ui-avatars.com/api/?name=${editName}&background=random`} 
                alt="Profile"
                className={cn("w-28 h-28 rounded-full object-cover border-4 border-gray-200 dark:border-zinc-800/50 shadow-md transition group-hover:opacity-70", isEditing && "opacity-70", uploadingImage && "opacity-30")}
              />
              {uploadingImage && (
                <div className="absolute inset-0 flex items-center justify-center">
                   <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
                </div>
              )}
              {!uploadingImage && (
                 <div className={cn("absolute inset-0 flex items-center justify-center", !isEditing && "opacity-0 group-hover:opacity-100 transition-opacity")}>
                    <Camera className="w-8 h-8 text-white drop-shadow-md" />
                 </div>
              )}
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleImageUpload} 
                accept="image/*" 
                className="hidden" 
              />
          </div>
          
          <div className="flex flex-col items-center pt-1 text-gray-900 dark:text-zinc-100 pb-2 text-center w-full">
            {!isEditing ? (
              <>
                <div className="font-bold text-2xl font-sans text-gray-800 dark:text-gray-200">
                  {renderNameWithBadge(userProfile?.displayName, userProfile?.username, 'Unknown User', userProfile?.isModerator, userProfile?.badgeColor)}
                </div>
                {userProfile?.profileVisits !== undefined && (
                  <div className="flex items-center justify-center gap-1.5 mt-2 text-sm text-gray-500 font-medium">
                    <Eye className="w-4 h-4 text-gray-400" />
                    <span>{userProfile.profileVisits} profile visits</span>
                  </div>
                )}
                <span className="text-[15px] whitespace-pre-wrap mt-2 max-w-[80%] text-blue-600 dark:text-gray-400 italic">{userProfile?.bio}</span>
              </>
            ) : (
              <div className="flex flex-col gap-3 w-full max-w-[85%] mt-2">
                <input 
                  type="text" 
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full bg-white dark:bg-zinc-900 text-gray-900 dark:text-zinc-100 p-3 rounded-xl text-sm border border-gray-200 dark:border-zinc-800/50 outline-none focus:ring-2 focus:ring-blue-500 text-center"
                />
                <input 
                  type="text" 
                  value={editUsername}
                  onChange={e => setEditUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  placeholder="Username"
                  className="w-full bg-white dark:bg-zinc-900 text-gray-900 dark:text-zinc-100 p-3 rounded-xl text-sm border border-gray-200 dark:border-zinc-800/50 outline-none focus:ring-2 focus:ring-blue-500 text-center font-mono"
                />
                <textarea 
                  value={editBio}
                  onChange={e => setEditBio(e.target.value)}
                  placeholder="Bio"
                  className="w-full bg-gray-100 dark:bg-zinc-800 text-black dark:text-white p-3 rounded-xl text-sm border-none outline-none focus:ring-2 focus:ring-blue-500 min-h-[80px] text-center"
                />
              </div>
            )}
          </div>
        </div>

        {!isEditing && (
          <div className="flex items-center justify-center gap-8 w-full border-y border-gray-100 dark:border-zinc-800/50 py-3 mt-2 mb-4">
            <div className="flex flex-col items-center">
              <span className="font-bold text-gray-900 dark:text-white">{userProfile?.postsCount || 0}</span>
              <span className="text-xs text-gray-500">Posts</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="font-bold text-gray-900 dark:text-white">{userProfile?.followersCount || 0}</span>
              <span className="text-xs text-gray-500">Followers</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="font-bold text-gray-900 dark:text-white">{userProfile?.followingCount || 0}</span>
              <span className="text-xs text-gray-500">Following</span>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3">
          {!isEditing ? (
            <div className="flex gap-2">
               <button 
                onClick={() => setIsEditing(true)}
                className="flex-1 bg-gray-100 dark:bg-zinc-800 text-black dark:text-white py-1.5 rounded-lg font-semibold text-[14px] hover:bg-gray-200 dark:hover:bg-zinc-700 transition"
              >
                Edit profile
              </button>
              <button 
                onClick={handleShareProfile}
                className="flex-1 bg-gray-100 dark:bg-zinc-800 text-black dark:text-white py-1.5 rounded-lg font-semibold text-[14px] hover:bg-gray-200 dark:hover:bg-zinc-700 transition"
              >
                Share profile
              </button>
            </div>
          ) : (
             <div className="flex gap-2">
               <button 
                onClick={handleSave}
                disabled={saving}
                className="flex-1 bg-blue-500 text-white py-1.5 rounded-lg font-semibold text-[14px] hover:bg-blue-600 transition disabled:opacity-50 flex justify-center items-center gap-2"
              >
                {saving ? "Saving..." : <><Check className="w-4 h-4" /> Save</>}
              </button>
              <button 
                onClick={() => setIsEditing(false)}
                className="flex-1 bg-gray-100 dark:bg-zinc-800 text-black dark:text-white py-1.5 rounded-lg font-semibold text-[14px] hover:bg-gray-200 dark:hover:bg-zinc-700 transition"
              >
                Cancel
              </button>
             </div>
          )}
        </div>

        <div className="mt-8 border-t border-gray-100 dark:border-zinc-800 pt-6 px-4 flex flex-col gap-3">
          <button 
            onClick={() => setShowVerificationModal(true)}
            className="w-full flex items-center justify-between px-4 py-3 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-900/10 dark:to-indigo-900/10 border border-blue-100 dark:border-blue-900/30 rounded-xl transition hover:scale-[1.01]"
          >
            <div className="flex items-center gap-3">
              <CheckCircle className="w-5 h-5 text-blue-500" />
              <span className="font-semibold text-blue-600 dark:text-blue-400">Get Verified</span>
            </div>
            <span className="text-xs font-medium text-blue-400 dark:text-blue-500 bg-blue-100 dark:bg-blue-900/30 px-2 py-1 rounded-md">New!</span>
          </button>

          <button 
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 text-red-500 font-semibold py-3 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-xl transition"
          >
            <LogOut className="w-5 h-5" />
            Log Out
          </button>
        </div>

      </div>

      {showVerificationModal && (
        <VerificationModal onClose={() => setShowVerificationModal(false)} />
      )}
    </div>
  );
}
