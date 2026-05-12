import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { doc, getDoc, setDoc, query, collection, where, getDocs, updateDoc, increment, writeBatch, deleteDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuthStore, UserProfile } from '../store/useAuthStore';
import { ChevronLeft, MessageCircle, AlertCircle, Eye, UserPlus, UserMinus } from 'lucide-react';
import { renderNameWithBadge } from './ModeratorBadge';
import { handleFirestoreError, OperationType } from '../lib/error-handler';

export default function PublicProfileScreen() {
  const { id } = useParams<{ id: string }>();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const { user } = useAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    const fetchProfile = async () => {
      if (!id) return;
      setLoading(true);
      setError(null);
      
      try {
        let foundProfile: UserProfile | null = null;
        // Try id as UID
        const docRef = doc(db, 'users', id);
        const docSnap = await getDoc(docRef);
        
        if (docSnap.exists()) {
          foundProfile = docSnap.data() as UserProfile;
        } else {
          // Fallback check: username query
          const q = query(collection(db, 'users'), where('username', '==', id));
          const querySnapshot = await getDocs(q);
          if (!querySnapshot.empty) {
            foundProfile = querySnapshot.docs[0].data() as UserProfile;
          } else {
            setError("User not found or does not exist.");
          }
        }

        if (foundProfile) {
          setProfile(foundProfile);
          // Increment visits if the current user is not the profile owner
          if (user && user.uid !== foundProfile.uid) {
            try {
              await updateDoc(doc(db, 'users', foundProfile.uid), {
                profileVisits: increment(1)
              });
              
              // Check follow status
              const followRef = doc(db, 'follows', `${user.uid}_${foundProfile.uid}`);
              const followSnap = await getDoc(followRef);
              setIsFollowing(followSnap.exists());
            } catch (err) {
              console.error("Failed to update profile visits or follow status", err);
            }
          }
        }

      } catch (err) {
        handleFirestoreError(err, OperationType.GET, 'users');
        setError("Failed to load profile.");
      } finally {
        setLoading(false);
      }
    };
    
    fetchProfile();
  }, [id]);

  const toggleFollow = async () => {
    if (!user || !profile) {
       if (!user) navigate('/login');
       return;
    }
    
    if (user.uid === profile.uid || followLoading) return;

    setFollowLoading(true);
    try {
      const followId = `${user.uid}_${profile.uid}`;
      const followRef = doc(db, 'follows', followId);
      const targetUserRef = doc(db, 'users', profile.uid);
      const currentUserRef = doc(db, 'users', user.uid);
      
      const batch = writeBatch(db);

      if (isFollowing) {
        // Unfollow
        batch.delete(followRef);
        batch.update(targetUserRef, { followersCount: increment(-1) });
        batch.update(currentUserRef, { followingCount: increment(-1) });
        setIsFollowing(false);
        setProfile(prev => prev ? { ...prev, followersCount: Math.max(0, (prev.followersCount || 0) - 1) } : null);
      } else {
        // Follow
        batch.set(followRef, {
          followerId: user.uid,
          followedId: profile.uid,
          createdAt: Date.now()
        });
        batch.update(targetUserRef, { followersCount: increment(1) });
        batch.update(currentUserRef, { followingCount: increment(1) });
        setIsFollowing(true);
        setProfile(prev => prev ? { ...prev, followersCount: (prev.followersCount || 0) + 1 } : null);
      }
      
      await batch.commit();
    } catch (err) {
      console.error("Error toggling follow", err);
      // Revert optimism if failed
      setIsFollowing(!isFollowing); 
    } finally {
      setFollowLoading(false);
    }
  };

  const startChat = async () => {
    if (!user || !profile) {
       if (!user) navigate('/login');
       return;
    }
    
    // Redirect to self profile
    if (user.uid === profile.uid) {
       navigate('/profile');
       return;
    }

    try {
      const participants = [user.uid, profile.uid].sort();
      const chatId = `${participants[0]}_${participants[1]}`;

      const chatRef = doc(db, 'chats', chatId);
      const chatDoc = await getDoc(chatRef);

      if (!chatDoc.exists()) {
        await setDoc(chatRef, {
          participants,
          lastMessage: '',
          lastMessageTime: Date.now(),
          createdAt: Date.now(),
        });
      }

      navigate(`/chat/${chatId}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'chats');
    }
  };

  if (loading) {
    return (
      <div className="flex w-full h-full items-center justify-center bg-gray-50 dark:bg-black">
        <div className="animate-spin w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full"></div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="flex flex-col w-full h-full items-center justify-center bg-gray-50 dark:bg-black p-4 gap-4 text-center text-gray-800 dark:text-zinc-200">
         <AlertCircle className="w-12 h-12 text-red-400" />
         <p className="font-semibold text-lg">{error || "User not found"}</p>
         <button onClick={() => navigate(-1)} className="px-6 py-2 bg-blue-500 text-white rounded-xl font-medium">Go Back</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full bg-gray-50 dark:bg-black overflow-y-auto">
       <div className="sticky top-0 z-10 flex items-center px-4 h-[60px] bg-white/80 dark:bg-black/80 backdrop-blur-md border-b border-gray-100 dark:border-zinc-800">
         <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800 text-gray-700 dark:text-zinc-300">
           <ChevronLeft className="w-6 h-6" />
         </button>
       </div>
       
       <div className="flex flex-col items-center pt-8 px-6 pb-6 w-full">
         <img 
            src={profile.photoURL || `https://ui-avatars.com/api/?name=${profile.displayName || profile.username}&background=random`} 
            alt="Profile"
            className="w-32 h-32 rounded-full object-cover border-[5px] border-white dark:border-zinc-900 shadow-xl"
         />
         
         <div className="mt-4 flex flex-col items-center gap-1">
           <div className="font-bold text-3xl font-sans tracking-tight text-gray-900 dark:text-white">
             {renderNameWithBadge(profile.displayName, profile.username, 'Unknown', profile.isModerator, profile.badgeColor)}
           </div>
           <span className="text-gray-500 dark:text-gray-400 font-medium">@{profile.username}</span>
         </div>
         
         {profile.profileVisits !== undefined && (
            <div className="flex items-center justify-center gap-1.5 mt-3 text-sm text-gray-500 font-medium bg-gray-100 dark:bg-zinc-800 px-3 py-1 rounded-full">
              <Eye className="w-4 h-4 text-gray-400" />
              <span>{profile.profileVisits} profile visits</span>
            </div>
         )}
         
         {profile.bio && (
           <p className="mt-4 text-center text-gray-700 dark:text-zinc-300 font-medium leading-relaxed max-w-sm">
             {profile.bio}
           </p>
         )}
         
         <div className="flex items-center justify-center gap-8 w-full border-y border-gray-100 dark:border-zinc-800/50 py-4 mt-6 mb-2">
            <div className="flex flex-col items-center">
              <span className="font-bold text-gray-900 dark:text-white text-lg">{profile.postsCount || 0}</span>
              <span className="text-xs text-gray-500 font-medium">Posts</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="font-bold text-gray-900 dark:text-white text-lg">{profile.followersCount || 0}</span>
              <span className="text-xs text-gray-500 font-medium">Followers</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="font-bold text-gray-900 dark:text-white text-lg">{profile.followingCount || 0}</span>
              <span className="text-xs text-gray-500 font-medium">Following</span>
            </div>
          </div>
         
         <div className="mt-6 w-full max-w-sm flex gap-3">
           {user && user.uid !== profile.uid && (
             <button 
               onClick={toggleFollow}
               disabled={followLoading}
               className={`flex-1 flex justify-center items-center gap-2 p-3 rounded-xl shadow-sm font-bold transition-transform hover:scale-[1.02] disabled:opacity-50 ${isFollowing ? 'bg-gray-200 text-gray-900 dark:bg-zinc-800 dark:text-white hover:bg-gray-300 dark:hover:bg-zinc-700' : 'bg-gradient-to-r from-blue-500 to-indigo-500 text-white hover:from-blue-600 hover:to-indigo-600'}`}
             >
               {isFollowing ? (
                 <>
                   <UserMinus className="w-4 h-4" />
                   Unfollow
                 </>
               ) : (
                 <>
                   <UserPlus className="w-4 h-4 fill-white/20" />
                   Follow
                 </>
               )}
             </button>
           )}
           <button 
             onClick={startChat}
             className="flex-1 flex justify-center items-center gap-2 bg-gray-100 text-gray-900 dark:bg-zinc-900 dark:text-white p-3 rounded-xl shadow-sm border border-gray-200 dark:border-zinc-800 hover:bg-gray-200 dark:hover:bg-zinc-800 font-bold transition-transform hover:scale-[1.02]"
           >
             <MessageCircle className="w-4 h-4" />
             Message
           </button>
         </div>
       </div>
    </div>
  );
}
