import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { collection, doc, onSnapshot, query, orderBy, setDoc, updateDoc, getDoc, serverTimestamp, deleteDoc } from 'firebase/firestore';
import { ref as storageRef, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { format, formatDistanceToNow } from 'date-fns';
import { 
  ArrowLeft, Video, Info, Phone, 
  Camera, Image as ImageIcon, Mic, Smile, PlusCircle, Heart,
  Reply, X, Trash2, Bell, BellOff, Sparkles, Loader2, Search, Pin, PinOff
} from 'lucide-react';
import { db, storage } from '../lib/firebase';
import { useAuthStore } from '../store/useAuthStore';
import { handleFirestoreError, OperationType } from '../lib/error-handler';
import { cn, checkIsOnline } from '../lib/utils';
import { playSendSound, playReceiveSound, playAlarmSound } from '../lib/sounds';
import { containsBadWords } from '../lib/profanity';
import { renderNameWithBadge } from './ModeratorBadge';
import VideoCall from './VideoCall';
import ThemeModal from './ThemeModal';
import { AIAvatar } from './AIAvatar';

import { sendChatMessageToAI } from '../lib/ai-agent';

export default function ChatRoomScreen() {
  const { chatId } = useParams();
  const navigate = useNavigate();
  const { user, userProfile } = useAuthStore();
  const isAiChat = chatId?.startsWith('system-ai-agent_');
  const [messages, setMessages] = useState<any[]>([]);
  const [otherUser, setOtherUser] = useState<any>(null);
  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ id: string, x: number } | null>(null);
  const [swipeX, setSwipeX] = useState<{ [key: string]: number }>({});
  
  const [reactionMenuMsgId, setReactionMenuMsgId] = useState<string | null>(null);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const emojis = ['❤️', '😂', '😮', '😢', '👍', '👎'];

  const [isTyping, setIsTyping] = useState(false);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [themeUrl, setThemeUrl] = useState<string | null>(null);
  const [themeSenderBubble, setThemeSenderBubble] = useState<string | null>(null);
  const [themeReceiverBubble, setThemeReceiverBubble] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [callData, setCallData] = useState<any>(null);
  const [isIncomingCallAccepted, setIsIncomingCallAccepted] = useState(false);
  const [isBlockedByMe, setIsBlockedByMe] = useState(false);
  const [isBlockedByOther, setIsBlockedByOther] = useState(false);

  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showProfanityAlert, setShowProfanityAlert] = useState(false);
  const [showUnsuspendMessage, setShowUnsuspendMessage] = useState(false);
  const isFirstLoadRef = useRef(true);
  
  // Real-time updates (online status, countdowns)
  const [, setTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  const isSuspended = Boolean(userProfile?.suspendedUntil && userProfile.suspendedUntil > Date.now());
  const prevIsSuspendedRef = useRef(isSuspended);

  useEffect(() => {
    if (prevIsSuspendedRef.current && !isSuspended && userProfile?.violationCount) {
      if (!userProfile.isBanned) {
        setShowUnsuspendMessage(true);
        setTimeout(() => setShowUnsuspendMessage(false), 8000);
      }
    }
    prevIsSuspendedRef.current = isSuspended;
  }, [isSuspended, userProfile?.violationCount, userProfile?.isBanned]);

  useEffect(() => {
    if (!callData) {
      setIsIncomingCallAccepted(false);
    }
  }, [callData]);

  // Audio Recording States
  const [recordingTime, setRecordingTime] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  
  // File Upload State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const handleCall = async (type: 'video' | 'audio') => {
    if (!chatId || !user) return;
    if (isBlockedByMe || isBlockedByOther) {
      showToast("Cannot call this user right now.");
      return;
    }
    
    // Check permissions first before signaling
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: type === 'video', 
        audio: true 
      });
      // Stop tracks immediately as we are just checking permissions
      stream.getTracks().forEach(t => t.stop());
    } catch (err: any) {
      console.error("Media permission error:", err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        showToast(`Please allow ${type === 'video' ? 'camera and ' : ''}microphone access to make calls.`);
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        showToast(`No ${type === 'video' ? 'camera or ' : ''}microphone found.`);
      } else {
        showToast('Failed to access media devices.');
      }
      return;
    }

    try {
      await updateDoc(doc(db, 'chats', chatId), {
        callData: {
          callId: `${user.uid}_${Date.now()}`,
          type,
          callerId: user.uid,
          status: 'calling', // 'calling', 'answered', 'ended'
          callerCandidates: [],
          calleeCandidates: []
        }
      });
    } catch (err) {
      console.error("Failed to start call:", err);
      showToast('Network error: Could not start the call. Please try again.');
    }
  };

  const addCallLog = async (status: 'missed' | 'completed', duration: number, type: string, callId: string, specificCallerId?: string) => {
    if (!user || !chatId || !callId) return;
    try {
      // Use the callId as messageId to prevent duplicate logs if both users trigger this
      const msgRef = doc(db, 'chats', chatId, 'messages', callId);
      
      const realCallerId = specificCallerId || user.uid;

      await setDoc(msgRef, {
        senderId: realCallerId,
        timestamp: Date.now(),
        type: 'call_log',
        seen: false,
        callDetails: {
          type,
          status,
          duration
        }
      });

      await updateDoc(doc(db, 'chats', chatId), {
        lastMessage: `📞 Call ${status}`,
        lastMessageTime: Date.now(),
        lastMessageSenderId: user.uid
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chats/${chatId}/messages`);
    }
  };

  const handleMuteToggle = async () => {
    if (!chatId || !user) return;
    try {
      await updateDoc(doc(db, 'chats', chatId), {
        [`mutedBy.${user.uid}`]: !isMuted
      });
      setIsMuted(!isMuted);
      showToast(isMuted ? 'Notifications unmuted' : 'Notifications muted');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
    }
  };

  const handleBlockToggle = async () => {
    if (!chatId || !user) return;
    try {
      await updateDoc(doc(db, 'chats', chatId), {
        [`blockedBy.${user.uid}`]: !isBlockedByMe
      });
      setIsBlockedByMe(!isBlockedByMe);
      showToast(isBlockedByMe ? 'User unblocked' : 'User blocked');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        setAudioBlob(audioBlob);
        const audioUrl = URL.createObjectURL(audioBlob);
        setPreviewAudioUrl(audioUrl);
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.error('Error starting audio recording:', err);
      showToast('Microphone access denied or unavailable');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
      setIsRecording(false);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    }
  };

  const cancelRecording = () => {
    stopRecording();
    setAudioBlob(null);
    if (previewAudioUrl) {
      URL.revokeObjectURL(previewAudioUrl);
      setPreviewAudioUrl(null);
    }
    setRecordingTime(0);
  };

  const formatRecordingTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const renderHighlightedText = (text: string, query: string) => {
    if (!text) return text;
    if (!query) return text;
    const parts = text.split(new RegExp(`(${query})`, 'gi'));
    return parts.map((part, index) => 
      part.toLowerCase() === query.toLowerCase() ? 
        <mark key={index} className="bg-yellow-300 dark:bg-yellow-600 rounded px-0.5 text-black dark:text-white">{part}</mark> : part
    );
  };

  const blobToBase64 = (blob: Blob): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !chatId || !user) return;

    // Optional: add a size limit check here if needed (~100MB maybe?)
    if (file.size > 50 * 1024 * 1024) {
      showToast('File too large. Max 50MB allowed.');
      return;
    }

    setIsUploadingFile(true);
    setUploadProgress(0);
    try {
      const ext = file.name.split('.').pop();
      const filename = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}.${ext}`;
      const fileRef = storageRef(storage, `chats/${chatId}/${filename}`);
      
      const uploadTask = uploadBytesResumable(fileRef, file);
      uploadTask.on('state_changed', 
        (snapshot) => {
          const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
          setUploadProgress(progress);
        }, 
        (error) => {
          console.error(error);
          showToast('Failed to upload file');
          setIsUploadingFile(false);
        }, 
        async () => {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          
          const isVideo = file.type.startsWith('video/');
          const isImage = file.type.startsWith('image/');
          
          if (!isVideo && !isImage) {
            showToast('Unsupported file type');
            setIsUploadingFile(false);
            return;
          }

          const messageId = Date.now().toString() + '_' + Math.random().toString(36).substr(2, 9);
          const msgRef = doc(db, 'chats', chatId, 'messages', messageId);
          
          // Construct message to save
          const messageData: any = {
            senderId: user.uid,
            timestamp: Date.now(),
            text: inputText.trim(), // Use input text if available
            seen: false,
          };
          
          if (isVideo) {
            messageData.type = 'video';
            messageData.videoUrl = downloadURL;
          } else {
            messageData.type = 'image';
            messageData.imageUrl = downloadURL;
          }

          if (replyingTo) {
            messageData.replyTo = {
               id: replyingTo.id,
               text: replyingTo.text,
               senderId: replyingTo.senderId
            };
          }

          await setDoc(msgRef, messageData);
          await updateDoc(doc(db, 'chats', chatId), {
            lastMessage: inputText.trim() ? `📷 ${inputText.trim()}` : (isVideo ? '🎥 Video' : '📷 Photo'),
            lastMessageTime: Date.now(),
            lastMessageSenderId: user.uid
          });

          setInputText('');
          setReplyingTo(null);
          setIsUploadingFile(false);
          // scroll down slightly later
          setTimeout(() => {
            if (scrollRef.current) {
              scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
            }
          }, 400);
        }
      );
    } catch (err) {
      console.error(err);
      showToast('Error uploading file');
      setIsUploadingFile(false);
    }
  };

  useEffect(() => {
    if (!user || !chatId) return;

    if (isAiChat && !otherUser) {
      setOtherUser({
        uid: 'ai-agent',
        username: 'hidden_ai',
        displayName: 'Hidden AI',
        isOnline: true,
        isModerator: true,
        badgeColor: '#a855f7'
      });
    }

    const chatRef = doc(db, 'chats', chatId);
    const messagesRef = collection(db, 'chats', chatId, 'messages');
    
    let unsubscribeUser: any;
    
    // Subscribe to chat metadata (for typing indicators and mute status)
    const unsubscribeChat = onSnapshot(chatRef, async (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const otherId = isAiChat ? 'ai-agent' : data.participants?.find((id: string) => id !== user.uid);
        
        if (data.mutedBy && data.mutedBy[user.uid]) {
          setIsMuted(true);
        } else {
          setIsMuted(false);
        }

        if (data.themeUrl) {
          setThemeUrl(data.themeUrl);
          setThemeSenderBubble(data.themeSenderBubble || null);
          setThemeReceiverBubble(data.themeReceiverBubble || null);
        } else {
          setThemeUrl(null);
          setThemeSenderBubble(null);
          setThemeReceiverBubble(null);
        }
        
        if (otherId && !otherUser && !isAiChat) {
           unsubscribeUser = onSnapshot(doc(db, 'users', otherId), (userSnap) => {
             if (userSnap.exists()) {
               setOtherUser(userSnap.data());
             }
           });
        }
        
        if (otherId && data.typing && data.typing[otherId]) {
          setIsTyping(true);
        } else {
          setIsTyping(false);
        }

        if (data.callData) {
          setCallData(data.callData);
        } else {
          setCallData(null);
        }

        if (data.blockedBy && data.blockedBy[user.uid]) {
          setIsBlockedByMe(true);
        } else {
          setIsBlockedByMe(false);
        }

        if (otherId && data.blockedBy && data.blockedBy[otherId]) {
          setIsBlockedByOther(true);
        } else {
          setIsBlockedByOther(false);
        }
      }
    });

    const q = query(messagesRef, orderBy('timestamp', 'asc'));
    const unsubscribeMessages = onSnapshot(q, (snapshot) => {
      const msgs = snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) }));
      setMessages(msgs);
      
      const newAdditions = snapshot.docChanges().filter(change => change.type === 'added');
      if (!isFirstLoadRef.current) {
        newAdditions.forEach(change => {
           const msg = change.doc.data();
           let isProfane = false;
           if (msg.text && containsBadWords(msg.text)) {
              isProfane = true;
              playAlarmSound();
              setShowProfanityAlert(true);
              setTimeout(() => {
                  setShowProfanityAlert(false);
              }, 3000);
           }
           
           if (!isProfane) {
             if (msg.senderId !== user.uid) {
               playReceiveSound();
             } else {
               playSendSound();
             }
           }
        });
      }
      isFirstLoadRef.current = false;
      
      // Mark as seen
      msgs.forEach(msg => {
        if (msg.senderId !== user.uid && !msg.seen) {
          updateDoc(doc(db, 'chats', chatId, 'messages', msg.id), { seen: true });
        }
      });

      // Scroll down
      setTimeout(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      }, 100);
    }, (error) => {
       handleFirestoreError(error, OperationType.GET, `chats/${chatId}/messages`);
    });

    return () => {
      unsubscribeChat();
      unsubscribeMessages();
      if (unsubscribeUser) unsubscribeUser();
    };
  }, [chatId, user, otherUser]);

  useEffect(() => {
    if (isTyping && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [isTyping]);

  const isTypingLocallyRef = useRef(false);

  const handleInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
    if (!user || !chatId) return;

    // Set typing to true
    if (!isTypingLocallyRef.current) {
      isTypingLocallyRef.current = true;
      try {
         await setDoc(doc(db, 'chats', chatId), {
           ...(isAiChat ? { participants: [user.uid, 'ai-agent'] } : {}),
           [`typing.${user.uid}`]: true
         }, { merge: true });
      } catch(err) {}
    }

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(async () => {
      isTypingLocallyRef.current = false;
      try {
        await setDoc(doc(db, 'chats', chatId), {
          [`typing.${user.uid}`]: false
        }, { merge: true });
      } catch(err) {}
    }, 1500);
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user || !chatId) return;
    if (!inputText.trim() && !audioBlob) return;

    const messageText = inputText.trim();
    
    // Profanity Check
    if (messageText && userProfile) {
      if (containsBadWords(messageText)) {
        let currentViolations = userProfile.violationCount || 0;
        currentViolations += 1;
        
        let suspendDurationMs = 0;
        let isBanned = false;
        if (currentViolations === 1) suspendDurationMs = 5 * 60 * 1000;
        else if (currentViolations === 2) suspendDurationMs = 30 * 60 * 1000;
        else if (currentViolations === 3) suspendDurationMs = 60 * 60 * 1000;
        else isBanned = true;
  
        const updateData: any = { violationCount: currentViolations };
        if (isBanned) {
          updateData.isBanned = true;
        } else {
          updateData.suspendedUntil = Date.now() + suspendDurationMs;
        }
  
        // Local update to trigger UI instantly
        useAuthStore.getState().setUserProfile({ ...userProfile, ...updateData } as any);
        
        playAlarmSound();
        setShowProfanityAlert(true);
        setTimeout(() => setShowProfanityAlert(false), 3000);
        setInputText('');
  
        try {
          await setDoc(doc(db, 'users', user.uid), updateData, { merge: true });
        } catch (e) {}
        return;
      }
    }

    // Check if currently suspended or banned to prevent bypass
    if (userProfile?.isBanned) return;
    if (userProfile?.suspendedUntil && userProfile.suspendedUntil > Date.now()) return;

    setInputText('');

    let audioData = null;
    if (audioBlob) {
      audioData = await blobToBase64(audioBlob);
      cancelRecording();
    }

    try {
      const messageId = Date.now().toString() + '_' + Math.random().toString(36).substr(2, 9);
      const msgRef = doc(db, 'chats', chatId, 'messages', messageId);
      
      const timestamp = Date.now();
      
      const messagePayload: any = {
        senderId: user.uid,
        timestamp,
        seen: false,
        reaction: ''
      };

      if (messageText) messagePayload.text = messageText;
      if (audioData) messagePayload.audioUrl = audioData;
      
      if (replyingTo) {
        messagePayload.replyTo = {
          id: replyingTo.id,
          text: replyingTo.text || (replyingTo.audioUrl ? 'Voice Message' : ''),
          senderName: replyingTo.senderId === user.uid ? 'You' : (otherUser?.displayName || otherUser?.username || 'User')
        };
      }

      await setDoc(msgRef, messagePayload);

      setReplyingTo(null);

      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      isTypingLocallyRef.current = false;
      // Update chat last message
      await setDoc(doc(db, 'chats', chatId), {
        ...(isAiChat ? { participants: [user.uid, 'ai-agent'] } : {}),
        lastMessage: messageText || (audioData ? '🎤 Voice message' : ''),
        lastMessageTime: timestamp,
        lastMessageSenderId: user.uid,
        [`typing.${user.uid}`]: false
      }, { merge: true });

      // AI Response Logic
      if (isAiChat && messageText) {
        setIsTyping(true); // spoof AI typing
        try {
          const aiResponse = await sendChatMessageToAI(messageText, user.uid, messages, userProfile?.moderatorStatus);
          
          const aiTimestamp = Date.now();
          const aiMessageId = aiTimestamp.toString() + '_' + Math.random().toString(36).substr(2, 9);
          const aiMsgRef = doc(db, 'chats', chatId, 'messages', aiMessageId);
          
          await setDoc(aiMsgRef, {
            senderId: 'ai-agent',
            timestamp: aiTimestamp,
            seen: true,
            text: aiResponse.text || '',
            ...(aiResponse.imageUrl ? { type: 'image', imageUrl: aiResponse.imageUrl } : {})
          });

          await updateDoc(doc(db, 'chats', chatId), {
            lastMessage: aiResponse.imageUrl ? (aiResponse.text ? `🖼️ ${aiResponse.text}` : '🖼️ Image') : aiResponse.text,
            lastMessageTime: aiTimestamp,
            lastMessageSenderId: 'ai-agent',
            [`typing.ai-agent`]: false
          });
          
        } catch (err) {
          console.error(err);
        } finally {
          setIsTyping(false);
        }
      }
      
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `chats/${chatId}/messages`);
    }
  };

  const handleLikeMessage = async (msgId: string, currentReaction?: string) => {
    if (!chatId) return;
    try {
      await updateDoc(doc(db, 'chats', chatId, 'messages', msgId), {
        reaction: currentReaction ? null : '❤️'
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}/messages/${msgId}`);
    }
  };

  const handleAddReaction = async (msgId: string, emoji: string) => {
    if (!chatId) return;
    try {
      await updateDoc(doc(db, 'chats', chatId, 'messages', msgId), {
        reaction: emoji
      });
      setReactionMenuMsgId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}/messages/${msgId}`);
    }
  };

  const handleTogglePinMessage = async (msgId: string, currentPinStatus: boolean) => {
    if (!chatId) return;
    try {
      await updateDoc(doc(db, 'chats', chatId, 'messages', msgId), {
        isPinned: !currentPinStatus
      });
      setReactionMenuMsgId(null);
    } catch (error) {
       handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}/messages/${msgId}`);
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!chatId) return;
    try {
      await deleteDoc(doc(db, 'chats', chatId, 'messages', msgId));
      setReactionMenuMsgId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `chats/${chatId}/messages/${msgId}`);
    }
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
    }
  };

  const handleTouchStart = (e: React.TouchEvent | React.MouseEvent, id: string) => {
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    touchStartRef.current = { id, x: clientX };
    
    longPressTimerRef.current = setTimeout(() => {
        setReactionMenuMsgId(id);
    }, 500); // 500ms long press
  };

  const handleTouchMove = (e: React.TouchEvent | React.MouseEvent, id: string) => {
    if (!touchStartRef.current || touchStartRef.current.id !== id) return;
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const diff = clientX - touchStartRef.current.x;
    
    if (Math.abs(diff) > 10) {
        clearLongPress();
    }
    
    if (diff > 0 && diff < 80) { // Only swipe right
      setSwipeX(prev => ({ ...prev, [id]: diff }));
    }
  };

  const handleTouchEnd = (id: string, msg: any) => {
    clearLongPress();
    if (!touchStartRef.current) return;
    const diff = swipeX[id] || 0;
    if (diff > 40) {
      setReplyingTo(msg);
    }
    setSwipeX(prev => ({ ...prev, [id]: 0 }));
    touchStartRef.current = null;
  };

  const pinnedMessages = messages.filter(m => m.isPinned);

  const scrollToMessage = (msgId: string) => {
    if (!scrollRef.current) return;
    const element = scrollRef.current.querySelector(`[data-msgid="${msgId}"]`);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Add a slight highlight effect
      element.classList.add('bg-blue-50', 'dark:bg-blue-900/20');
      setTimeout(() => element.classList.remove('bg-blue-50', 'dark:bg-blue-900/20'), 1500);
    }
  };

  return (
    <div 
      className={cn("flex flex-col h-full w-full font-sans absolute inset-0 z-50 transition-colors duration-500", !themeUrl && "bg-gray-50 dark:bg-black")}
      style={themeUrl ? { backgroundImage: themeUrl, backgroundSize: 'cover', backgroundPosition: 'center' } : {}}
    >
      {showProfanityAlert && (
        <div className="absolute inset-0 z-[100] bg-red-600/90 flex flex-col items-center justify-center animate-pulse pointer-events-none transition-all duration-300 backdrop-blur-sm">
          <div className="bg-black text-red-500 font-bold text-3xl px-8 py-6 rounded-2xl border-4 border-red-500 shadow-[0_0_50px_rgba(255,0,0,0.8)] uppercase tracking-widest text-center">
            <span className="text-5xl block mb-2">⚠️</span>
            Warning<br />
            <span className="text-xl text-white mt-2 block normal-case font-medium">Abusive Message Detected</span>
          </div>
        </div>
      )}
      {showUnsuspendMessage && (
        <div className="absolute top-20 left-4 right-4 z-[90] animate-in slide-in-from-top-4 fade-in duration-500 max-w-sm mx-auto">
          <div className="bg-gradient-to-r from-blue-500 to-indigo-600 rounded-2xl shadow-xl p-4 border border-blue-400 font-sans shadow-blue-500/30">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                <span className="text-xl">✨</span>
              </div>
              <div className="flex-1">
                <h4 className="text-white font-bold text-[15px]">Welcome Back!</h4>
                <p className="text-blue-100 text-[13px] leading-snug font-medium mt-1">
                  Kripaya aage se gaali-galoch na karein. Agli baar abusive message bhejane par aapko <strong className="text-white">{userProfile?.violationCount === 1 ? '30 minutes' : userProfile?.violationCount === 2 ? '1 hour' : 'permanently'}</strong> ke liye suspend kar diya jayega.
                </p>
              </div>
              <button onClick={() => setShowUnsuspendMessage(false)} className="p-1 hover:bg-white/20 rounded-full transition-colors shrink-0">
                <X className="w-4 h-4 text-white" />
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Header */}
      {isSearching ? (
        <div className="flex items-center w-full px-3 h-14 border-b border-gray-200 dark:border-zinc-800/50 shrink-0 bg-white/60 dark:bg-black/60 backdrop-blur-md relative z-10 gap-3">
          <ArrowLeft 
            className="w-6 h-6 text-gray-600 dark:text-gray-400 cursor-pointer" 
            onClick={() => { setIsSearching(false); setSearchQuery(''); }} 
          />
          <input 
            type="text" 
            autoFocus
            placeholder="Search in chat..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="flex-1 bg-transparent border-none focus:outline-none text-black dark:text-white placeholder-gray-500"
          />
          {searchQuery && (
            <X className="w-5 h-5 text-gray-500 cursor-pointer" onClick={() => setSearchQuery('')} />
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between px-3 h-14 border-b border-gray-200 dark:border-zinc-800/50 shrink-0 bg-white/60 dark:bg-black/60 backdrop-blur-md relative z-10">
          <div className="flex items-center gap-4 cursor-pointer" onClick={() => navigate('/')}>
            <ArrowLeft className="w-7 h-7 text-blue-600 dark:text-blue-400" />
            <div className="flex items-center gap-2">
              <div className="relative">
                {isAiChat ? (
                  <AIAvatar className="w-8 h-8" />
                ) : (
                  <img 
                    src={otherUser?.photoURL || `https://ui-avatars.com/api/?name=${otherUser?.displayName || 'User'}&background=random`} 
                    alt="Avatar"
                    className="w-8 h-8 rounded-full border border-gray-100 dark:border-zinc-800"
                  />
                )}
                {checkIsOnline(otherUser?.isOnline, otherUser?.lastSeen) && (
                  <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 border border-white dark:border-black rounded-full" />
                )}
              </div>
              <div className="flex flex-col">
                <span className="font-semibold text-[15px] leading-tight text-black dark:text-white flex items-center gap-1">
                  {renderNameWithBadge(otherUser?.displayName, otherUser?.username, 'Loading...', otherUser?.isModerator, otherUser?.badgeColor)}
                  {isMuted && <BellOff className="w-3.5 h-3.5 text-gray-400" />}
                </span>
                <span className="text-[12px] text-gray-500 leading-tight">
                  {isTyping ? <span className="text-blue-500 dark:text-blue-400 font-medium italic">User is typing...</span> : (checkIsOnline(otherUser?.isOnline, otherUser?.lastSeen) ? 'Active now' : (otherUser?.lastSeen ? `last seen ${formatDistanceToNow(otherUser.lastSeen)} ago` : 'Offline'))}
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-5 text-black dark:text-white pr-2">
            {!isAiChat && (
              <>
                <Phone 
                  className="w-[22px] h-[22px] hover:opacity-70 cursor-pointer" 
                  onClick={() => handleCall('audio')}
                />
                <Video 
                  className="w-6 h-6 hover:opacity-70 cursor-pointer" 
                  onClick={() => handleCall('video')}
                />
              </>
            )}
            <Search 
              className="w-5 h-5 hover:opacity-70 cursor-pointer" 
              onClick={() => setIsSearching(true)}
            />
            <Info 
              className="w-6 h-6 hover:opacity-70 cursor-pointer" 
              onClick={() => setShowProfile(true)}
            />
          </div>
        </div>
      )}

      {pinnedMessages.length > 0 && (
        <div 
           className="bg-white/80 dark:bg-black/80 px-4 py-2 border-b border-gray-200 dark:border-zinc-800/50 shrink-0 flex flex-col gap-0.5 relative z-10 cursor-pointer shadow-sm backdrop-blur-md transition-colors"
           onClick={() => scrollToMessage(pinnedMessages[pinnedMessages.length - 1].id)}
        >
           <div className="text-[11px] text-[#3797F0] font-bold flex items-center gap-1 uppercase tracking-wider">
             <Pin className="w-3 h-3 fill-current" /> Pinned Message
           </div>
           <div className="text-[13px] text-gray-800 dark:text-gray-200 truncate pr-16 font-medium">
             {pinnedMessages[pinnedMessages.length - 1].text || (pinnedMessages[pinnedMessages.length - 1].type === 'image' ? 'Image message' : 'File message')}
           </div>
           {pinnedMessages.length > 1 && (
             <div className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-bold text-gray-500 bg-gray-100 dark:bg-zinc-800 px-2 py-1 rounded-full uppercase tracking-wider">
               {pinnedMessages.length} Pins
             </div>
           )}
        </div>
      )}

      {/* Chat Area */}
      <div 
        ref={scrollRef}
        className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 hide-scrollbar flex flex-col gap-2 relative bg-white dark:bg-black"
        style={{ scrollBehavior: 'smooth' }}
      >
        <div className="flex flex-col items-center justify-center my-6 gap-2">
           {isAiChat ? (
             <AIAvatar className="w-24 h-24" />
           ) : (
             <img 
                src={otherUser?.photoURL || `https://ui-avatars.com/api/?name=${otherUser?.displayName || 'User'}&background=random`} 
                alt="Avatar"
                className="w-24 h-24 rounded-full border-2 border-gray-100 dark:border-zinc-800"
              />
           )}
            <span className="font-bold text-xl text-black dark:text-white flex justify-center items-center">
              {renderNameWithBadge(otherUser?.displayName, otherUser?.username, 'User', otherUser?.isModerator, otherUser?.badgeColor)}
            </span>
            <span className="text-gray-500 font-medium text-sm">Instagram</span>
            <span className="text-gray-400 text-xs mt-1">You're friends on Instagram</span>
            <span className="text-gray-400 text-xs mt-1">@{otherUser?.username}</span>
            <button 
              onClick={() => setShowProfile(true)}
              className="bg-gray-100 dark:bg-zinc-800 text-black dark:text-white px-4 py-1.5 rounded-lg mt-3 font-semibold text-sm hover:bg-gray-200 dark:hover:bg-zinc-700 transition"
            >
              View Profile
            </button>
        </div>

        {(isSearching && searchQuery.trim() ? messages.filter(msg => msg.text?.toLowerCase().includes(searchQuery.toLowerCase())) : messages).map((msg, index, filteredArray) => {
          const isMine = msg.senderId === user?.uid;
          const showAvatar = !isMine && (index === filteredArray.length - 1 || filteredArray[index + 1]?.senderId === user?.uid);
          const swipeT = swipeX[msg.id] || 0;
          
          return (
            <div key={msg.id} className="relative w-full">
              {/* Background Reply Icon revealed on swipe */}
              <div 
                className={cn(
                  "absolute left-2 top-1/2 -translate-y-1/2 transition-all duration-200 flex items-center justify-center w-8 h-8 rounded-full bg-black/5 dark:bg-white/10",
                  swipeT > 40 ? "opacity-100 scale-100" : "opacity-0 scale-75"
                )}
              >
                <Reply className="w-4 h-4 text-[#3797F0]" />
              </div>

              <div 
                className={cn("flex items-end w-full gap-2 relative transition-transform duration-200", isMine ? "justify-end" : "justify-start")}
                style={{ transform: `translateX(${swipeT}px)` }}
                onTouchStart={(e) => handleTouchStart(e, msg.id)}
                onTouchMove={(e) => handleTouchMove(e, msg.id)}
                onTouchEnd={() => handleTouchEnd(msg.id, msg)}
                onMouseDown={(e) => handleTouchStart(e, msg.id)}
                onMouseMove={(e) => handleTouchMove(e, msg.id)}
                onMouseUp={() => handleTouchEnd(msg.id, msg)}
                onMouseLeave={() => clearLongPress()}
              >
                {!isMine && (
                  <div className="w-7 h-7 mb-1 shrink-0">
                    {showAvatar && (
                      isAiChat ? (
                        <AIAvatar className="w-7 h-7" isTyping={isTyping} />
                      ) : (
                        <img 
                          src={otherUser?.photoURL || `https://ui-avatars.com/api/?name=${otherUser?.displayName || 'User'}&background=random`} 
                          className="w-7 h-7 rounded-full border border-gray-100 dark:border-zinc-800" 
                          alt="avatar" 
                        />
                      )
                    )}
                  </div>
                )}
              
              <div className={cn("flex flex-col relative max-w-[70%]", isMine ? "items-end" : "items-start")}>
                {reactionMenuMsgId === msg.id && (
                  <div className={cn(
                    "absolute -top-12 z-50 bg-white dark:bg-zinc-800 shadow-md border border-gray-100 dark:border-zinc-700 rounded-full px-2 py-1.5 flex gap-2 items-center animate-in slide-in-from-bottom-2 fade-in",
                    isMine ? "right-0" : "left-0"
                  )}>
                    {emojis.map(emoji => (
                      <button 
                        key={emoji}
                        onClick={() => handleAddReaction(msg.id, emoji)}
                        className="text-xl hover:scale-125 transition-transform"
                      >
                        {emoji}
                      </button>
                    ))}
                    <div className="w-px h-5 bg-gray-200 dark:bg-zinc-600 mx-1" />
                    <button
                      onClick={() => handleTogglePinMessage(msg.id, msg.isPinned)}
                      className={cn("p-1.5 rounded-full transition-colors", msg.isPinned ? "hover:bg-blue-50 text-blue-500" : "hover:bg-gray-100 text-gray-500")}
                    >
                      {msg.isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                    </button>
                    {isMine && (
                      <button 
                         onClick={() => handleDeleteMessage(msg.id)}
                         className="p-1.5 rounded-full hover:bg-red-50 dark:hover:bg-red-900/20 text-red-500 transition-colors"
                         aria-label="Delete message"
                      >
                         <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <button 
                       onClick={(e) => { e.stopPropagation(); setReactionMenuMsgId(null); }}
                       className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-700 ml-1 text-gray-500"
                    >
                      ×
                    </button>
                  </div>
                )}
                
                <div 
                  data-msgid={msg.id}
                  className={cn(
                  "px-[14px] py-[10px] rounded-[22px] min-h-[40px] flex flex-col shadow-sm relative",
                  isMine 
                    ? cn(themeSenderBubble || "bg-[#3797F0] text-white", "rounded-br-[6px]")
                    : cn(themeReceiverBubble || "bg-[#EFEFEF] dark:bg-[#262626] text-black dark:text-white", "rounded-bl-[6px]")
                )}
                 onDoubleClick={() => handleLikeMessage(msg.id, msg.reaction)}>
                  
                  {msg.isPinned && (
                    <div className="flex items-center gap-1 mb-1 text-[11px] opacity-70 font-semibold uppercase tracking-wider">
                      <Pin className="w-3 h-3" /> Pinned
                    </div>
                  )}
                  {msg.replyTo && (
                    <div className="flex flex-col bg-black/10 dark:bg-black/20 rounded-lg p-2 mb-1.5 text-[13px] border-l-2 border-white/50">
                       <span className="font-semibold">{msg.replyTo.senderName}</span>
                       <span className="opacity-80 truncate max-w-[200px]">{msg.replyTo.text}</span>
                    </div>
                  )}

                  {msg.type === 'call_log' && msg.callDetails ? (
                    <div className="flex items-center gap-3 w-full pr-4">
                      <div className={cn("p-2 rounded-full", msg.callDetails.status === 'missed' ? "bg-red-500/20 text-red-500" : "bg-gray-500/10 text-blue-600 dark:bg-gray-500/20 dark:text-blue-400")}>
                        {msg.callDetails.type === 'video' ? <Video className="w-5 h-5 fill-current opacity-80" /> : <Phone className="w-5 h-5 fill-current opacity-80" />}
                      </div>
                      <div className="flex flex-col">
                        <span className="font-semibold font-sans text-[16px]">
                          {msg.callDetails.status === 'missed' 
                            ? (isMine ? 'Canceled call' : 'Missed call') 
                            : `${msg.callDetails.type === 'video' ? 'Video' : 'Audio'} call`}
                        </span>
                        {msg.callDetails.status === 'completed' && (
                          <span className="text-[13px] italic opacity-80 mt-0.5 font-sans">{formatRecordingTime(msg.callDetails.duration || 0)}</span>
                        )}
                      </div>
                    </div>
                  ) : msg.type === 'image' && msg.imageUrl ? (
                    <div className="flex flex-col gap-2">
                       <img src={msg.imageUrl} alt="Uploaded file" className="rounded-xl max-w-full max-h-[300px] object-cover" />
                       {msg.text && <span className="text-[15px] leading-snug">{isSearching ? renderHighlightedText(msg.text, searchQuery) : msg.text}</span>}
                    </div>
                  ) : msg.type === 'video' && msg.videoUrl ? (
                    <div className="flex flex-col gap-2">
                       <video src={msg.videoUrl} controls className="rounded-xl max-w-full max-h-[300px]" />
                       {msg.text && <span className="text-[15px] leading-snug">{isSearching ? renderHighlightedText(msg.text, searchQuery) : msg.text}</span>}
                    </div>
                  ) : msg.audioUrl ? (
                    <div className="pt-1 w-[220px]">
                       <audio src={msg.audioUrl} controls className={cn("h-10 w-full", isMine && "invert sepia hue-rotate-[200deg] contrast-150")} />
                       {msg.text && <span className="block mt-2 text-[15px] leading-snug">{isSearching ? renderHighlightedText(msg.text, searchQuery) : msg.text}</span>}
                    </div>
                  ) : (
                    <span className="text-[15px] leading-snug">{isSearching ? renderHighlightedText(msg.text, searchQuery) : msg.text}</span>
                  )}
                  
                  {/* Reaction Indicator */}
                  {msg.reaction && (
                     <div className={cn(
                        "absolute -bottom-3 text-[14px] bg-white dark:bg-zinc-800 shadow-sm border border-gray-100 dark:border-zinc-700 rounded-full px-1.5 py-0.5",
                        isMine ? "left-2" : "right-2"
                     )}>
                       {msg.reaction}
                     </div>
                  )}
                </div>

                {/* Status / Timestamp / Reply */}
                <div className="flex items-center gap-2 mt-1 mr-1">
                  <span className="text-[10px] text-gray-400">
                    {msg.timestamp ? format(msg.timestamp, 'p') : ''}
                  </span>
                  <button 
                    onClick={() => setReplyingTo(msg)}
                    className="text-[11px] text-gray-500 font-medium hover:text-[#3797F0] transition-colors"
                  >
                    Reply
                  </button>
                  {isMine && index === messages.length - 1 && (
                    <span className="text-[11px] text-gray-500">
                      • {msg.seen ? 'Seen' : 'Delivered'}
                    </span>
                  )}
                </div>
              </div>
            </div>
            </div>
          )
        })}
        {isTyping && (
          <div className="flex items-end w-full gap-2 justify-start mt-1">
            <div className="w-7 h-7 mb-1 shrink-0">
               {isAiChat ? (
                 <AIAvatar className="w-7 h-7" isTyping={true} />
               ) : (
                 <img 
                   src={otherUser?.photoURL || `https://ui-avatars.com/api/?name=${otherUser?.displayName || 'User'}&background=random`} 
                   className="w-7 h-7 rounded-full" 
                   alt="avatar" 
                 />
               )}
            </div>
            <div className="bg-white/80 dark:bg-zinc-900/80 text-gray-900 dark:text-zinc-100 border border-gray-200 dark:border-zinc-800/50 px-[14px] py-[10px] rounded-[22px] rounded-bl-[6px] min-h-[40px] flex items-center shadow-sm">
               <div className="flex gap-1.5 items-center justify-center h-full pt-1">
                 <div className="w-1.5 h-1.5 bg-blue-400 dark:bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                 <div className="w-1.5 h-1.5 bg-blue-400 dark:bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                 <div className="w-1.5 h-1.5 bg-blue-400 dark:bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
               </div>
            </div>
          </div>
        )}
      </div>

      {/* Input Area */}
      <div className="flex flex-col shrink-0">
        {isBlockedByMe || isBlockedByOther ? (
          <div className="p-4 bg-white/80 dark:bg-black/80 backdrop-blur-md w-full border-t border-gray-100 dark:border-zinc-800/50 flex flex-col items-center justify-center py-6">
            <span className="text-gray-500 font-medium">
               {isBlockedByMe ? "You blocked this user." : "You cannot reply to this conversation."}
            </span>
            {isBlockedByMe && (
              <button onClick={handleBlockToggle} className="mt-2 text-blue-500 font-semibold hover:text-blue-600 transition">
                Unblock
              </button>
            )}
          </div>
        ) : (
          <>
            {replyingTo && (
              <div className="flex items-center justify-between px-4 py-2.5 bg-[#f5f5f5] dark:bg-zinc-900 border-t border-gray-200 dark:border-zinc-800">
                <div className="flex flex-col text-[13px] border-l-[3px] border-[#3797F0] pl-3 overflow-hidden">
                   <span className="font-semibold text-[#3797F0] mb-0.5">Replying to {replyingTo.senderId === user?.uid ? 'yourself' : (otherUser?.displayName || otherUser?.username)}</span>
                   <span className="text-gray-500 dark:text-gray-400 truncate w-full pr-4">{replyingTo.text}</span>
                </div>
                <button onClick={() => setReplyingTo(null)} className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-full shrink-0">
                  <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
                </button>
              </div>
            )}
            <div className="p-3 bg-white/80 dark:bg-black/80 backdrop-blur-md w-full border-t border-gray-100 dark:border-zinc-800/50">
              {userProfile?.isBanned ? (
                 <div className="flex flex-col items-center justify-center p-3 text-red-500 font-semibold text-sm bg-red-50 dark:bg-red-900/20 rounded-2xl">
                   <span>Your account is permanently locked</span>
                   <span className="text-xs opacity-80 mt-1">Due to repeated violations of our community guidelines.</span>
                 </div>
              ) : userProfile?.suspendedUntil && userProfile.suspendedUntil > Date.now() ? (
                 <div className="flex flex-col items-center justify-center p-3 text-yellow-600 dark:text-yellow-500 font-semibold text-sm bg-yellow-50 dark:bg-yellow-900/20 rounded-2xl">
                   <span>You are temporarily suspended</span>
                   <span className="text-xs opacity-80 mt-1">Wait {Math.floor((userProfile.suspendedUntil - Date.now()) / 60000)}m {Math.floor(((userProfile.suspendedUntil - Date.now()) % 60000) / 1000)}s to send messages again.</span>
                 </div>
              ) : previewAudioUrl ? (
                <div className="flex items-center gap-3 bg-[#f1f1f1] dark:bg-[#262626] rounded-full px-2 py-1 relative min-h-[48px]">
                  <button 
                    type="button"
                    onClick={cancelRecording}
                    className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-full transition"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                  <audio src={previewAudioUrl} controls className="h-10 flex-1 min-w-[200px]" />
                  <button 
                    onClick={() => handleSend()}
                    className="text-[#3797F0] font-semibold text-[15px] px-3.5 py-2 hover:opacity-80 transition-opacity whitespace-nowrap disabled:opacity-50"
                  >
                     Send
                  </button>
                </div>
              ) : isRecording ? (
                <div className="flex items-center gap-3 bg-[#f1f1f1] dark:bg-[#262626] rounded-full px-2 py-1 relative min-h-[48px]">
                  <button 
                    type="button"
                    onClick={cancelRecording}
                    className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-full transition"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                  <div className="flex-1 flex items-center justify-center gap-2">
                    <div className="w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" />
                    <span className="text-red-500 font-mono text-[15px]">{formatRecordingTime(recordingTime)}</span>
                  </div>
                  <button 
                    type="button"
                    onClick={stopRecording}
                    className="p-2 bg-[#3797F0] text-white rounded-full transition hover:bg-blue-600"
                  >
                    <span className="text-sm px-2 font-semibold">Done</span>
                  </button>
                </div>
              ) : (
                <form 
                  onSubmit={handleSend} 
                  className="flex items-center gap-3 bg-gray-50/80 dark:bg-zinc-900/80 text-gray-900 dark:text-zinc-100 rounded-full px-2 py-1 relative min-h-[48px] border border-gray-200 dark:border-zinc-800/50 shadow-sm"
                >
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    accept="image/*,video/*"
                    className="hidden"
                  />
                  
                  <div 
                    className={cn("p-2 cursor-pointer bg-gray-500 rounded-full flex shrink-0 transition shadow-sm", isUploadingFile ? "opacity-50 pointer-events-none" : "hover:bg-blue-600")}
                    onClick={() => fileInputRef.current?.click()}
                  >
                     {isUploadingFile ? <Loader2 className="w-5 h-5 text-white animate-spin" /> : <Camera className="w-5 h-5 text-white" />}
                  </div>

                  <input
                    type="text"
                    className="flex-1 bg-transparent border-none outline-none text-[15px] font-medium placeholder-gray-400 dark:placeholder-zinc-500 min-w-0"
                    placeholder={isUploadingFile ? `Uploading... ${Math.round(uploadProgress)}%` : "Whisper something..."}
                    value={inputText}
                    onChange={handleInputChange}
                    disabled={isUploadingFile}
                  />

                  {!inputText && !isUploadingFile ? (
                     <div className="flex items-center text-blue-500 dark:text-blue-400 gap-1 pr-1 shrink-0 relative">
                       <button 
                          type="button" 
                          onClick={startRecording}
                          className="p-1.5 hover:text-gray-700 dark:hover:text-gray-200 transition"
                       >
                          <Mic className="w-6 h-6" />
                       </button>
                       <button 
                          type="button" 
                          onClick={() => fileInputRef.current?.click()}
                          className="p-1.5 hover:text-gray-700 dark:hover:text-gray-200"
                       >
                          <ImageIcon className="w-6 h-6" />
                       </button>
                       <button 
                          type="button" 
                          onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                          className="p-1.5 hover:text-gray-700 dark:hover:text-gray-200"
                       >
                          <Smile className="w-6 h-6" />
                       </button>
                       
                       {/* Emoji Picker Overlay */}
                       {showEmojiPicker && (
                         <div className="absolute bottom-12 right-0 bg-white/90 dark:bg-black/90 backdrop-blur-md border border-gray-200 dark:border-zinc-800/50 rounded-2xl p-3 shadow-lg flex flex-wrap gap-2 w-64 z-50">
                           {['🥰','😍','❤️','💕','💘','🥺','😘','💋','🫶','🥹','💌','💖','✨','💍','🌹'].map(emoji => (
                             <button
                               key={emoji}
                               type="button"
                               onClick={() => {
                                  setInputText(prev => prev + emoji);
                                  setShowEmojiPicker(false);
                               }}
                               className="text-2xl hover:scale-125 transition-transform"
                             >
                               {emoji}
                             </button>
                           ))}
                         </div>
                       )}
                     </div>
                  ) : (
                    <button 
                      type="submit" 
                      className="font-bold font-sans text-xl text-blue-600 px-3 transition-colors hover:text-gray-800 disabled:opacity-50"
                    >
                      Send
                    </button>
                  )}
                </form>
              )}
            </div>
          </>
        )}
      </div>

      {/* Toast */}
      {toastMessage && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 bg-black/80 text-white px-4 py-2 rounded-full text-sm z-50 animate-in fade-in slide-in-from-top-4">
          {toastMessage}
        </div>
      )}

      {/* WebRTC Video Call */}
      {callData && user && callData.callerId === user.uid && (
        <VideoCall 
          chatId={chatId!} 
          userId={user.uid} 
          otherUser={otherUser} 
          callData={callData} 
          onEndCall={(status, duration) => {
            addCallLog(status, duration, callData.type, callData.callId);
          }} 
        />
      )}

      {callData && user && callData.callerId !== user.uid && !isIncomingCallAccepted && (
        <div className="absolute inset-0 bg-black/95 z-[100] flex flex-col items-center justify-between py-12 text-white animate-in fade-in zoom-in-95">
          <div className="flex flex-col items-center mt-12">
            <h2 className="text-3xl mb-2 flex justify-center items-center">{renderNameWithBadge(otherUser?.displayName, otherUser?.username, 'User', otherUser?.isModerator, otherUser?.badgeColor)}</h2>
            <p className="text-green-400 font-medium animate-pulse">Incoming {callData.type === 'video' ? 'Video' : 'Audio'} Call...</p>
          </div>
          
          <div className="w-32 h-32 rounded-full overflow-hidden mb-12 border-4 border-green-500 shadow-[0_0_15px_rgba(34,197,94,0.5)]">
             {isAiChat ? (
               <AIAvatar className="w-full h-full" />
             ) : (
               <img 
                 src={otherUser?.photoURL || `https://ui-avatars.com/api/?name=${otherUser?.displayName || 'User'}&background=random`}
                 className="w-full h-full object-cover"
                 alt="Avatar"
               />
             )}
          </div>

          <div className="flex gap-12 mb-12">
            <button 
              onClick={async () => {
                const callType = callData.type;
                const caller = callData.callerId;
                const callId = callData.callId;
                try {
                  await updateDoc(doc(db, 'chats', chatId!), { callData: null });
                } catch(e) {}
                // Missed call if user declines
                addCallLog('missed', 0, callType, callId, caller);
              }}
              className="flex flex-col items-center gap-2 group"
            >
              <div className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center group-hover:bg-red-600 transition">
                <Phone className="w-8 h-8 rotate-[135deg]" />
              </div>
              <span className="text-sm font-medium">Decline</span>
            </button>
            <button 
              onClick={async () => {
                try {
                  const stream = await navigator.mediaDevices.getUserMedia({ 
                    video: callData.type === 'video', 
                    audio: true 
                  });
                  stream.getTracks().forEach(t => t.stop());
                  setIsIncomingCallAccepted(true);
                } catch (err: any) {
                  console.error("Media permission error:", err);
                  if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
                    showToast(`Please allow ${callData.type === 'video' ? 'camera and ' : ''}microphone access to answer.`);
                  } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
                    showToast(`No ${callData.type === 'video' ? 'camera or ' : ''}microphone found.`);
                  } else {
                    showToast('Failed to access media devices.');
                  }
                }
              }}
              className="flex flex-col items-center gap-2 group"
            >
              <div className="w-16 h-16 rounded-full bg-green-500 flex items-center justify-center group-hover:bg-green-600 transition animate-bounce">
                {callData.type === 'video' ? <Video className="w-8 h-8" /> : <Phone className="w-8 h-8" />}
              </div>
              <span className="text-sm font-medium">Accept</span>
            </button>
          </div>
        </div>
      )}

      {callData && user && callData.callerId !== user.uid && isIncomingCallAccepted && (
        <VideoCall 
          chatId={chatId!} 
          userId={user.uid} 
          otherUser={otherUser} 
          callData={callData} 
          onEndCall={(status, duration) => {
            setIsIncomingCallAccepted(false);
            addCallLog(status, duration, callData.type, callData.callId, callData.callerId);
          }} 
        />
      )}

      {/* Profile Overlay */}
      {showProfile && (
        <div 
          className="absolute inset-0 bg-black/60 z-50 flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setShowProfile(false)}
        >
          <div 
            className="bg-white dark:bg-zinc-900 rounded-2xl w-full max-w-sm p-6 flex flex-col items-center"
            onClick={e => e.stopPropagation()}
          >
            <div className="w-24 h-24 rounded-full overflow-hidden mb-4">
               {isAiChat ? (
                 <AIAvatar className="w-full h-full" />
               ) : (
                 <img 
                  src={otherUser?.photoURL || `https://ui-avatars.com/api/?name=${otherUser?.displayName || 'User'}&background=random`}
                  className="w-full h-full object-cover"
                  alt="Avatar"
                 />
               )}
            </div>
            <h2 className="text-xl font-bold dark:text-white mb-1 flex justify-center items-center">{renderNameWithBadge(otherUser?.displayName, otherUser?.username, 'User', otherUser?.isModerator, otherUser?.badgeColor)}</h2>
            <p className="text-gray-500 mb-6">@{otherUser?.username}</p>

            {messages.filter(m => m.type === 'call_log').length > 0 && (
              <div className="w-full mb-6 max-h-48 overflow-y-auto no-scrollbar">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">Call History</h3>
                <div className="flex flex-col gap-3">
                  {messages.filter(m => m.type === 'call_log').slice().reverse().map(msg => {
                    const isIncoming = msg.senderId !== user?.uid;
                    const callDetails = msg.callDetails;
                    if (!callDetails) return null;
                    return (
                      <div key={msg.id} className="flex items-center justify-between w-full">
                        <div className="flex items-center gap-3">
                          <div className={cn("p-2 rounded-full", callDetails.status === 'missed' ? "bg-red-50 dark:bg-red-900/20 text-red-500" : "bg-gray-100 dark:bg-zinc-800 text-black dark:text-white")}>
                            {callDetails.type === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[14px] font-medium dark:text-white">
                              {callDetails.status === 'missed' ? (isIncoming ? 'Missed call' : 'Canceled call') : 'Completed'}
                            </span>
                            <span className="text-xs text-gray-400">
                              {format(msg.timestamp || Date.now(), 'MMM d, p')}
                            </span>
                          </div>
                        </div>
                        {callDetails.status === 'completed' && (
                          <span className="text-xs font-mono text-gray-500 dark:text-gray-400">
                            {formatRecordingTime(callDetails.duration || 0)}
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
            
            <button
              onClick={() => {
                setShowProfile(false);
                setShowThemeModal(true);
              }}
              className="w-full py-3 mb-3 bg-gradient-to-r from-blue-500 to-purple-500 text-white font-semibold rounded-xl hover:opacity-90 transition flex items-center justify-center gap-2 shadow-sm"
            >
              <Sparkles className="w-5 h-5" /> Change Theme
            </button>

            <button
              onClick={handleMuteToggle}
              className="w-full py-3 mb-3 bg-gray-100 dark:bg-zinc-800 text-black dark:text-white font-semibold rounded-xl hover:bg-gray-200 dark:hover:bg-zinc-700 transition flex items-center justify-center gap-2"
            >
              {isMuted ? (
                <>
                  <Bell className="w-5 h-5" /> Unmute Notifications
                </>
              ) : (
                <>
                  <BellOff className="w-5 h-5" /> Mute Notifications
                </>
              )}
            </button>

            <button
              onClick={handleBlockToggle}
              className="w-full py-3 mb-3 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 font-semibold rounded-xl hover:bg-red-200 dark:hover:bg-red-900/50 transition flex items-center justify-center gap-2"
            >
              {isBlockedByMe ? 'Unblock User' : 'Block User'}
            </button>

            <button 
              onClick={() => setShowProfile(false)}
              className="w-full py-3 bg-gray-100 dark:bg-zinc-800 text-black dark:text-white font-semibold rounded-xl hover:bg-gray-200 dark:hover:bg-zinc-700 transition"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Theme Modal */}
      {showThemeModal && chatId && (
        <ThemeModal
          chatId={chatId}
          currentTheme={themeUrl || undefined}
          onClose={() => setShowThemeModal(false)}
        />
      )}

    </div>
  );
}
