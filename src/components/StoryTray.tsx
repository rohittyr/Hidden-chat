import React, { useState, useEffect, useRef } from 'react';
import { collection, query, where, orderBy, onSnapshot, getDocs, doc, setDoc, serverTimestamp, getDoc } from 'firebase/firestore';
import { ref as storageRef, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { db, storage } from '../lib/firebase';
import { useAuthStore } from '../store/useAuthStore';
import { Loader2, Plus, X } from 'lucide-react';
import { cn } from '../lib/utils';
import { formatDistanceToNow } from 'date-fns';

interface Story {
  id: string;
  userId: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  createdAt: number;
}

interface UserGroup {
  userId: string;
  userProfile: any;
  stories: Story[];
}

export default function StoryTray() {
  const { user, userProfile } = useAuthStore();
  const [groupedStories, setGroupedStories] = useState<UserGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [viewingGroup, setViewingGroup] = useState<UserGroup | null>(null);
  const [activeStoryIndex, setActiveStoryIndex] = useState(0);

  useEffect(() => {
    if (!user) return;
    
    const storiesRef = collection(db, 'stories');
    const yesterday = Date.now() - 24 * 60 * 60 * 1000;
    
    const q = query(
      storiesRef,
      where('createdAt', '>=', yesterday),
      orderBy('createdAt', 'asc')
    );

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      try {
        const storiesData = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Story));
        
        // Group by user
        const grouped = storiesData.reduce((acc, story) => {
          if (!acc[story.userId]) acc[story.userId] = [];
          acc[story.userId].push(story);
          return acc;
        }, {} as Record<string, Story[]>);

        const groupPromises = Object.entries(grouped).map(async ([userId, stories]) => {
          // Fetch user profile
          const userDoc = await getDoc(doc(db, 'users', userId));
          const profile = userDoc.exists() ? userDoc.data() : null;
          return { userId, userProfile: profile, stories };
        });

        const resolvedGroups = await Promise.all(groupPromises);
        
        // Move current user to first if they have stories
        const currentUserGroupIndex = resolvedGroups.findIndex(g => g.userId === user.uid);
        let finalGroups = resolvedGroups;
        if (currentUserGroupIndex > -1) {
          const currentUserGroup = resolvedGroups.splice(currentUserGroupIndex, 1)[0];
          finalGroups = [currentUserGroup, ...resolvedGroups];
        }

        setGroupedStories(finalGroups);
      } catch (error) {
        console.error("Error fetching stories:", error);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [user]);

  const handleCreateStory = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    const isVideo = file.type.startsWith('video/');
    const mediaType = isVideo ? 'video' : 'image';

    if (isVideo && file.size > 50 * 1024 * 1024) {
      alert("Video is too large. Maximum size is 50MB.");
      if (e.target) e.target.value = '';
      return;
    } else if (!isVideo && file.size > 15 * 1024 * 1024) {
      alert("Image is too large. Maximum size is 15MB.");
      if (e.target) e.target.value = '';
      return;
    }

    setUploading(true);
    try {
      let uploadData: Blob | File = file;
      let fileExt = file.name.split('.').pop() || (isVideo ? 'mp4' : 'jpg');
      
      // Compress image to upload faster
      if (!isVideo) {
        uploadData = await new Promise<Blob>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
              const canvas = document.createElement('canvas');
              let width = img.width;
              let height = img.height;
              const maxDim = 1200; // compress for stories
              if (width > maxDim || height > maxDim) {
                if (width > height) {
                  height = Math.round((height * maxDim) / width);
                  width = maxDim;
                } else {
                  width = Math.round((width * maxDim) / height);
                  height = maxDim;
                }
              }
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d');
              ctx?.drawImage(img, 0, 0, width, height);
              canvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error('Canvas compress failed'));
              }, 'image/jpeg', 0.85);
            };
            img.onerror = () => reject(new Error('Failed to load image'));
            img.src = e.target?.result as string;
          };
          reader.readAsDataURL(file);
        });
        fileExt = 'jpg';
      }

      const fileName = `${user.uid}_story_${Date.now()}.${fileExt}`;
      const imgRef = storageRef(storage, `stories/${fileName}`);
      
      const uploadTask = uploadBytesResumable(imgRef, uploadData);
      
      uploadTask.on('state_changed', 
        () => {}, 
        (error) => {
          console.error("Upload error:", error);
          setUploading(false);
          if (e.target) e.target.value = '';
        }, 
        async () => {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          
          await setDoc(doc(collection(db, 'stories')), {
            userId: user.uid,
            mediaUrl: downloadURL,
            mediaType,
            createdAt: Date.now()
          });
          
          setUploading(false);
          if (e.target) e.target.value = '';
        }
      );
    } catch (error) {
      console.error(error);
      setUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleNextStory = () => {
    if (!viewingGroup) return;
    if (activeStoryIndex < viewingGroup.stories.length - 1) {
      setActiveStoryIndex(prev => prev + 1);
    } else {
      // Go to next user's stories, or close
      const groupIndex = groupedStories.findIndex(g => g.userId === viewingGroup.userId);
      if (groupIndex < groupedStories.length - 1) {
        setViewingGroup(groupedStories[groupIndex + 1]);
        setActiveStoryIndex(0);
      } else {
        setViewingGroup(null);
      }
    }
  };

  const handlePrevStory = () => {
    if (!viewingGroup) return;
    if (activeStoryIndex > 0) {
      setActiveStoryIndex(prev => prev - 1);
    } else {
      // Go to prev user's stories, or close
      const groupIndex = groupedStories.findIndex(g => g.userId === viewingGroup.userId);
      if (groupIndex > 0) {
        setViewingGroup(groupedStories[groupIndex - 1]);
        setActiveStoryIndex(groupedStories[groupIndex - 1].stories.length - 1);
      } else {
        setViewingGroup(null);
      }
    }
  };

  // Auto-advance stories
  useEffect(() => {
    if (!viewingGroup) return;
    const timer = setTimeout(() => {
      handleNextStory();
    }, 5000); // 5 seconds per story
    return () => clearTimeout(timer);
  }, [viewingGroup, activeStoryIndex]);

  const currentUserHasStory = groupedStories.some(g => g.userId === user?.uid);

  return (
    <>
      <div className="w-full overflow-x-auto hide-scrollbar py-3 px-2 border-b border-gray-100 dark:border-zinc-800/50 bg-white/50 dark:bg-black/50">
        <div className="flex items-center gap-3 px-2">
          
          {/* Add Story Button */}
          <div className="flex flex-col items-center gap-1 cursor-pointer shrink-0" onClick={() => !currentUserHasStory && fileInputRef.current?.click()}>
            <div className="relative">
              <div className={cn("w-16 h-16 rounded-full p-[2.5px]", currentUserHasStory ? "bg-gradient-to-tr from-yellow-400 to-fuchsia-600" : "bg-gray-200 dark:bg-zinc-800")}>
                <img 
                  src={userProfile?.photoURL || `https://ui-avatars.com/api/?name=${userProfile?.displayName || 'User'}&background=random`} 
                  alt="Your Story"
                  className="w-full h-full rounded-full object-cover border-2 border-white dark:border-black"
                  onClick={(e) => {
                    if (currentUserHasStory) {
                      e.stopPropagation();
                      const myGroup = groupedStories.find(g => g.userId === user?.uid);
                      if (myGroup) {
                        setViewingGroup(myGroup);
                        setActiveStoryIndex(0);
                      }
                    } else {
                      fileInputRef.current?.click();
                    }
                  }}
                />
              </div>
              {!currentUserHasStory && (
                <div className="absolute bottom-0 right-0 w-5 h-5 bg-blue-500 rounded-full border-2 border-white dark:border-black flex items-center justify-center">
                  {uploading ? <Loader2 className="w-3 h-3 text-white animate-spin" /> : <Plus className="w-3 h-3 text-white" strokeWidth={3} />}
                </div>
              )}
              {uploading && currentUserHasStory && (
                 <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center">
                   <Loader2 className="w-6 h-6 text-white animate-spin" />
                 </div>
              )}
            </div>
            <span className="text-xs text-gray-500 dark:text-gray-400 font-medium truncate w-16 text-center">
              Your Story
            </span>
            <input type="file" ref={fileInputRef} onChange={handleCreateStory} accept="image/*,video/mp4,video/quicktime,video/webm" className="hidden" />
          </div>

          {/* User Stories */}
          {groupedStories.filter(g => g.userId !== user?.uid).map(group => (
            <div key={group.userId} className="flex flex-col items-center gap-1 cursor-pointer shrink-0" onClick={() => {
              setViewingGroup(group);
              setActiveStoryIndex(0);
            }}>
              <div className="w-16 h-16 rounded-full p-[2.5px] bg-gradient-to-tr from-yellow-400 to-fuchsia-600">
                <img 
                  src={group.userProfile?.photoURL || `https://ui-avatars.com/api/?name=${group.userProfile?.displayName || 'User'}&background=random`} 
                  alt={group.userProfile?.username || 'User'}
                  className="w-full h-full rounded-full object-cover border-2 border-white dark:border-black"
                />
              </div>
              <span className="text-xs text-black dark:text-white font-medium truncate w-16 text-center">
                {group.userProfile?.username || group.userProfile?.displayName || 'User'}
              </span>
            </div>
          ))}
          
          {loading && groupedStories.length === 0 && (
             <div className="flex items-center justify-center w-16 h-16">
               <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
             </div>
          )}

        </div>
      </div>

      {/* Story Viewer Modal */}
      {viewingGroup && viewingGroup.stories[activeStoryIndex] && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col sm:p-4">
           {/* Progress Bars */}
           <div className="absolute top-0 left-0 right-0 z-20 flex gap-1 px-2 pt-4 sm:pt-6">
              {viewingGroup.stories.map((story, idx) => (
                <div key={story.id} className="h-1 flex-1 bg-white/30 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-white transition-all duration-[5000ms] ease-linear"
                    style={{ 
                      width: idx < activeStoryIndex ? '100%' : (idx === activeStoryIndex ? '100%' : '0%'),
                      transitionDuration: idx === activeStoryIndex ? '5000ms' : '0ms'
                    }}
                  />
                </div>
              ))}
           </div>

           {/* Header */}
           <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-4 pt-8 pb-4 bg-gradient-to-b from-black/60 to-transparent">
             <div className="flex items-center gap-2">
                <img 
                  src={viewingGroup.userProfile?.photoURL || `https://ui-avatars.com/api/?name=${viewingGroup.userProfile?.displayName || 'User'}&background=random`} 
                  className="w-8 h-8 rounded-full border border-white/50"
                  alt="User"
                />
                <span className="text-white font-semibold text-sm">{viewingGroup.userProfile?.username || viewingGroup.userProfile?.displayName || 'User'}</span>
                <span className="text-white/60 text-xs ml-1">
                  {formatDistanceToNow(viewingGroup.stories[activeStoryIndex]?._createdAt || viewingGroup.stories[activeStoryIndex]?.createdAt || Date.now(), { addSuffix: true })}
                </span>
             </div>
             <button onClick={() => setViewingGroup(null)} className="p-2 text-white">
                <X className="w-6 h-6" />
             </button>
           </div>

           {/* Tap areas */}
           <div className="absolute inset-0 z-10 flex">
              <div className="w-1/3 h-full" onClick={handlePrevStory} />
              <div className="w-2/3 h-full" onClick={handleNextStory} />
           </div>

           {/* Content */}
           <div className="w-full h-full flex items-center justify-center bg-zinc-900 pb-[env(safe-area-inset-bottom)] sm:rounded-2xl overflow-hidden shadow-2xl relative">
              {viewingGroup.stories[activeStoryIndex].mediaType === 'video' ? (
                <video 
                  src={viewingGroup.stories[activeStoryIndex].mediaUrl} 
                  autoPlay 
                  playsInline 
                  loop 
                  className="w-full h-full object-cover"
                />
              ) : (
                <img 
                  src={viewingGroup.stories[activeStoryIndex].mediaUrl} 
                  alt="Story"
                  className="w-full h-full object-cover"
                />
              )}
           </div>
        </div>
      )}
    </>
  );
}
