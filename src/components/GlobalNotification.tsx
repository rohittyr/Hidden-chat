import React, { useEffect } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { useLocation, useNavigate } from 'react-router-dom';
import { db } from '../lib/firebase';
import { useAuthStore } from '../store/useAuthStore';
import toast, { Toaster } from 'react-hot-toast';

export default function GlobalNotification() {
  const { user } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  // Keep track of the last time we notified for each chat to avoid duplicate toasts
  const notifiedMessagesRef = React.useRef<{ [chatId: string]: number }>({});

  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'chats'),
      where('participants', 'array-contains', user.uid)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'modified' || change.type === 'added') {
          const data = change.doc.data();
          const chatId = change.doc.id;
          const currentChatRoute = `/chat/${chatId}`;

          const lastTime = data.lastMessageTime || 0;
          const lastNotified = notifiedMessagesRef.current[chatId] || 0;

          // If the message is from someone else, we are not in that chat room right now,
          // and we haven't notified for this specific message timestamp yet.
          if (
            data.lastMessageSenderId &&
            data.lastMessageSenderId !== user.uid &&
            location.pathname !== currentChatRoute &&
            lastTime > lastNotified
          ) {
            notifiedMessagesRef.current[chatId] = lastTime;

            // Check if we should ignore notifications for this chat because it's muted
            if (data.muted && data.muted[user.uid]) {
               return; // Ignore if muted
            }
            
            // Still only notify if it's somewhat recent (within last 10 seconds), 
            // so we don't spam on initial load if added events fire
            if (Date.now() - lastTime < 10000) {
                // Determine sender name
                let senderName = 'New Message';
                if (data.lastMessageSenderId === 'ai-agent') {
                  senderName = 'AI Assistant';
                }
                // (In a fuller implementation, we could fetch custom sender name). 
                
                toast(
                    (t) => (
                      <div 
                        className="flex flex-col cursor-pointer"
                        onClick={() => {
                           toast.dismiss(t.id);
                           navigate(currentChatRoute);
                        }}
                      >
                         <span className="font-semibold text-[15px]">{senderName} sent a message</span>
                         <span className="text-[13px] text-gray-500 line-clamp-1">{data.lastMessage}</span>
                      </div>
                    ),
                    {
                        duration: 4000,
                        position: 'top-center',
                        style: {
                            borderRadius: '16px',
                            background: document.documentElement.classList.contains('dark') ? '#18181b' : '#fff',
                            color: document.documentElement.classList.contains('dark') ? '#fff' : '#000',
                            border: '1px solid rgba(100, 100, 100, 0.2)',
                            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)',
                        }
                    }
                );

                // Try to play sound
                try {
                  const audio = new Audio('/notification.mp3'); // Try a generic sound or just rely on OS beep
                  audio.play().catch(() => {}); // ignore catch if browser prevents autoplay
                } catch(e) {}

                // Send a system notification if the document is hidden/in-background
                if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
                  const notification = new Notification(`${senderName}`, {
                    body: data.lastMessage,
                  });
                  notification.onclick = () => {
                    window.focus();
                    navigate(currentChatRoute);
                    notification.close();
                  };
                }
            }
          }
        }
      });
    });

    return () => unsubscribe();
  }, [user, location.pathname, navigate]);

  return <Toaster />;
}
