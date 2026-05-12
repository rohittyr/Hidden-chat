import React, { useState, useEffect } from "react";
import {
  collection,
  query,
  where,
  getDocs,
  setDoc,
  doc,
  getDoc,
} from "firebase/firestore";
import { useNavigate } from "react-router-dom";
import { Search, Loader2 } from "lucide-react";
import { auth, db } from "../lib/firebase";
import { useAuthStore, UserProfile } from "../store/useAuthStore";
import { handleFirestoreError, OperationType } from "../lib/error-handler";
import { renderNameWithBadge } from './ModeratorBadge';

export default function SearchScreen() {
  const [searchQuery, setSearchQuery] = useState("");
  const [results, setResults] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const { user } = useAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    const searchUsers = async () => {
      setLoading(true);
      try {
        const usersRef = collection(db, "users");
        // For a demonstration app, fetch all and filter locally for robust case-insensitive substring search across displayName & username.
        const snapshot = await getDocs(query(usersRef));
        
        const users: UserProfile[] = [];
        const lowerQuery = searchQuery.toLowerCase().trim();

        snapshot.forEach((doc) => {
          if (doc.id !== user?.uid) {
            const data = doc.data() as UserProfile;
            if (lowerQuery.length === 0) {
              users.push(data);
            } else {
              const uName = (data.username || "").toLowerCase();
              const dName = (data.displayName || "").toLowerCase();
              if (uName.includes(lowerQuery) || dName.includes(lowerQuery)) {
                users.push(data);
              }
            }
          }
        });
        setResults(users);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, "users");
      } finally {
        setLoading(false);
      }
    };

    const debounce = setTimeout(searchUsers, 500);
    return () => clearTimeout(debounce);
  }, [searchQuery, user]);

  const startChat = async (targetUser: UserProfile) => {
    if (!user) return;
    try {
      // Create a deterministic 1-1 chat ID
      const participants = [user.uid, targetUser.uid].sort();
      const chatId = `${participants[0]}_${participants[1]}`;

      const chatRef = doc(db, "chats", chatId);
      const chatDoc = await getDoc(chatRef);

      if (!chatDoc.exists()) {
        await setDoc(chatRef, {
          participants,
          lastMessage: "",
          lastMessageTime: Date.now(),
          createdAt: Date.now(),
        });
      }

      navigate(`/chat/${chatId}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "chats");
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-gray-50 dark:bg-black overflow-hidden pt-4 px-4 pb-[80px]">
      <div className="relative mb-6">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <Search className="h-5 w-5 text-blue-400" />
        </div>
        <input
          type="text"
          className="block w-full pl-10 pr-3 py-3 border border-gray-200 dark:border-zinc-800/50 rounded-2xl bg-white/60 dark:bg-zinc-900/60 backdrop-blur-md text-gray-900 dark:text-zinc-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-400 transition-colors shadow-sm"
          placeholder="Search for someone special..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      <div className="flex-1 overflow-y-auto hide-scrollbar flex flex-col gap-4">
        {loading && (
          <div className="flex justify-center mt-4">
            <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
          </div>
        )}

        {!loading &&
          results.length > 0 &&
          results.map((resultUser) => (
            <div
              key={resultUser.uid}
              className="flex items-center gap-4 cursor-pointer p-3 rounded-2xl hover:bg-white dark:hover:bg-zinc-900 transition-colors shadow-sm border border-transparent hover:border-gray-200 dark:hover:border-zinc-800/50"
              onClick={() => startChat(resultUser)}
            >
              <img
                src={
                  resultUser.photoURL ||
                  `https://ui-avatars.com/api/?name=${resultUser.displayName}&background=random`
                }
                alt={resultUser.username}
                className="w-14 h-14 rounded-full object-cover border-2 border-gray-200 dark:border-zinc-800/50"
              />
              <div className="flex flex-col flex-1">
                <span className="font-bold font-sans text-[16px] leading-tight text-gray-900 dark:text-zinc-100">
                  {resultUser.username}
                </span>
                <div className="text-blue-500 dark:text-blue-400 text-[14px]">
                  {renderNameWithBadge(resultUser.displayName, resultUser.username, 'Unknown User', resultUser.isModerator, resultUser.badgeColor)}
                </div>
              </div>
            </div>
          ))}

        {!loading && searchQuery.length > 0 && results.length === 0 && (
          <div className="text-center mt-10 text-blue-500 italic">
            No users found matching "{searchQuery}"
          </div>
        )}
      </div>
    </div>
  );
}
