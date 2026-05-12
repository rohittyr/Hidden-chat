import React, { useEffect, useState, useRef } from 'react';
import { collection, query, where, onSnapshot, orderBy, getDoc, doc } from 'firebase/firestore';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { ChevronDown, Edit, Camera, Phone, Info, Loader2, Heart, Sparkles } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuthStore } from '../store/useAuthStore';
import { handleFirestoreError, OperationType } from '../lib/error-handler';
import { renderNameWithBadge, VerifiedBadge } from './ModeratorBadge';
import StoryTray from './StoryTray';
import { checkIsOnline } from '../lib/utils';
import { playReceiveSound } from '../lib/sounds';

export default function HomeListScreen() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [chats, setChats] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const isFirstLoadRef = useRef(true);
  
  // Real-time online status update forces render every 30 seconds
  const [, setTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setTick(t => t + 1), 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!user) return;
    
    setLoading(true);
    const chatsRef = collection(db, 'chats');
    const q = query(
      chatsRef,
      where('participants', 'array-contains', user.uid),
      // orderBy requires composite index in firestore if filtering array. Instead, we sort frontend for simplicity or use orderBy with single arrays. 
      // the error might say composite index required if we don't have it.
    );

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      try {
        if (!isFirstLoadRef.current) {
          const hasNewIncoming = snapshot.docChanges().some(change => {
            if (change.type === 'modified') {
              const data = change.doc.data();
              return data.lastMessageSenderId && data.lastMessageSenderId !== user.uid;
            }
            if (change.type === 'added') {
              const data = change.doc.data();
              return data.lastMessageSenderId && data.lastMessageSenderId !== user.uid;
            }
            return false;
          });
          
          if (hasNewIncoming) {
             playReceiveSound();
          }
        }
        isFirstLoadRef.current = false;

        const chatsPromises = snapshot.docs.map(async (chatDoc) => {
          const chatData = chatDoc.data();
          const otherUserId = chatData.participants.find((id: string) => id !== user.uid);
          
          let otherUser = null;
          if (otherUserId) {
            const userRef = doc(db, 'users', otherUserId);
            const userSnap = await getDoc(userRef);
            if (userSnap.exists()) {
              otherUser = userSnap.data();
            }
          }
          
          return {
            id: chatDoc.id,
            ...chatData,
            otherUser,
          };
        });

        const resolvedChats = await Promise.all(chatsPromises);
        // Sort explicitly by lastMessageTime descending
        resolvedChats.sort((a: any, b: any) => (b.lastMessageTime || 0) - (a.lastMessageTime || 0));
        setChats(resolvedChats);
      } catch (error) {
         console.error(error);
      } finally {
        setLoading(false);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'chats');
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  return (
    <div className="flex flex-col h-full w-full bg-gray-50 dark:bg-black pb-[60px]">
      {/* Header */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-gray-200 dark:border-zinc-800/50 shrink-0 bg-white/40 dark:bg-black/40 backdrop-blur-md">
        <div className="flex items-center gap-2 cursor-pointer">
          <span className="font-extrabold text-2xl tracking-tight bg-gradient-to-r from-blue-500 via-blue-400 to-purple-500 bg-clip-text text-transparent italic drop-shadow-sm font-sans">
            Hidden Love Chat
          </span>
        </div>
        <div className="flex items-center gap-6 text-blue-600 dark:text-blue-400">
          <button className="hover:text-blue-400 transition-colors">
            <Heart className="w-6 h-6 fill-current" />
          </button>
          <button className="hover:text-blue-400 transition-colors" onClick={() => navigate('/search')}>
            <Edit className="w-6 h-6" />
          </button>
        </div>
      </div>

      {/* Stories Tray */}
      <StoryTray />

      {/* Messages */}
      <div className="flex items-center justify-between px-4 py-3 shrink-0">
        <span className="font-semibold text-[16px] text-gray-900 dark:text-zinc-100 font-sans">Messages</span>
        <div className="flex gap-4 items-center">
          <button 
            onClick={() => navigate(`/chat/system-ai-agent_${user?.uid}`)}
            className="flex items-center gap-1 font-semibold text-purple-600 dark:text-purple-400 text-[14px] cursor-pointer hover:opacity-80 transition"
          >
            <Sparkles className="w-4 h-4" />
            AI Assistant
          </button>
          <span className="font-semibold text-blue-500 text-[14px] cursor-pointer" onClick={() => navigate('/search')}>New Match</span>
        </div>
      </div>

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden hide-scrollbar pb-4 block">
        {/* AI Agent Chat Item */}
        <div 
          className="flex items-center justify-between px-4 py-[10px] cursor-pointer hover:bg-gray-50 dark:hover:bg-zinc-900 transition-colors border-b border-gray-50 dark:border-zinc-900/50"
          onClick={() => navigate(`/chat/system-ai-agent_${user?.uid}`)}
        >
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="relative shrink-0 flex items-center justify-center w-14 h-14 rounded-full border border-gray-100 dark:border-zinc-800 bg-gradient-to-tr from-purple-500 to-indigo-500 text-white shadow-md">
              <Sparkles className="w-6 h-6" />
              <div className="absolute bottom-0 right-0 w-4 h-4 bg-green-500 border-2 border-white dark:border-black rounded-full"></div>
            </div>
            <div className="flex flex-col overflow-hidden">
              <div className="font-bold text-[15px] leading-tight text-black dark:text-white truncate flex items-center gap-1">
                Hidden AI <VerifiedBadge color="#a855f7" />
              </div>
              <div className="flex items-center gap-1 text-[13px] text-purple-600 dark:text-purple-400 truncate w-[200px]">
                <span className="truncate">Always here to help you ✨</span>
              </div>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center mt-10">
            <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
          </div>
        ) : chats.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-40 text-gray-400 gap-2">
            <span>No messages yet.</span>
            <button onClick={() => navigate('/search')} className="text-blue-500 font-medium">Start a conversation</button>
          </div>
        ) : (
          chats.map((chat) => (
            <div 
              key={chat.id} 
              className="flex items-center justify-between px-4 py-[10px] cursor-pointer hover:bg-gray-50 dark:hover:bg-zinc-900 transition-colors"
              onClick={() => navigate(`/chat/${chat.id}`)}
            >
              <div className="flex items-center gap-3 overflow-hidden">
                <div className="relative shrink-0">
                  <img 
                    src={chat.otherUser?.photoURL || `https://ui-avatars.com/api/?name=${chat.otherUser?.displayName}&background=random`} 
                    alt={chat.otherUser?.username}
                    className="w-14 h-14 rounded-full object-cover border border-gray-100 dark:border-zinc-800"
                  />
                  {checkIsOnline(chat.otherUser?.isOnline, chat.otherUser?.lastSeen) && (
                    <div className="absolute bottom-0 right-0 w-4 h-4 bg-green-500 border-2 border-white dark:border-black rounded-full"></div>
                  )}
                </div>
                <div className="flex flex-col overflow-hidden">
                  <div className="font-normal text-[15px] leading-tight text-black dark:text-white truncate">
                    {renderNameWithBadge(chat.otherUser?.displayName, chat.otherUser?.username, 'Unknown User', chat.otherUser?.isModerator, chat.otherUser?.badgeColor)}
                  </div>
                  <div className="flex items-center gap-1 text-[13px] text-gray-500 truncate w-[200px]">
                    <span className="truncate">{chat.lastMessage || 'Tap to chat'}</span>
                    <span>·</span>
                    <span className="shrink-0">{chat.lastMessageTime ? formatDistanceToNow(chat.lastMessageTime, { addSuffix: false }) : 'Now'}</span>
                  </div>
                </div>
              </div>
              <div className="shrink-0 cursor-pointer text-gray-400 hover:text-black dark:hover:text-white px-2">
                <Camera className="w-6 h-6 stroke-[1.5]" />
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
