import React from 'react';
import { NavLink } from 'react-router-dom';
import { MessageCircleHeart, Search, User, Heart } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { cn } from '../lib/utils';

export default function BottomNav() {
  const { userProfile } = useAuthStore();

  return (
    <div className="absolute bottom-0 w-full h-[60px] bg-white/80 dark:bg-black/80 backdrop-blur-lg border-t border-gray-200 dark:border-zinc-800/50 flex items-center justify-around px-2 z-50">
      <NavLink to="/" className={({ isActive }) => cn("p-3 transition-transform active:scale-95", isActive ? "text-blue-600 dark:text-blue-400" : "text-gray-400 dark:text-gray-800")}>
        {({ isActive }) => <MessageCircleHeart className={cn("w-7 h-7", isActive && "fill-current")} />}
      </NavLink>
      <NavLink to="/search" className={({ isActive }) => cn("p-3 transition-transform active:scale-95", isActive ? "text-blue-600 dark:text-blue-400" : "text-gray-400 dark:text-gray-800")}>
        {({ isActive }) => <Search className={cn("w-7 h-7", isActive && "stroke-[3px]")} />}
      </NavLink>
      <NavLink to="/profile" className={({ isActive }) => cn("p-3 transition-transform active:scale-95", isActive ? "text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400" : "text-gray-400 dark:text-gray-800 border-transparent")}>
        {({ isActive }) => (
          userProfile?.photoURL ? (
            <img 
              src={userProfile.photoURL} 
              alt="Profile" 
              className={cn("w-7 h-7 rounded-full object-cover border-2", isActive ? "border-blue-600 dark:border-blue-400" : "border-transparent")} 
            />
          ) : (
            <User className={cn("w-7 h-7", isActive && "fill-current")} />
          )
        )}
      </NavLink>
    </div>
  );
}
