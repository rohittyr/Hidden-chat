import React from 'react';
import { ShieldCheck, CheckCircle } from 'lucide-react';
import { UserProfile } from '../store/useAuthStore';

export const ModeratorBadge = () => (
  <span className="inline-flex items-center justify-center ml-1 align-text-bottom relative group" title="Moderator">
    <div className="absolute inset-0 bg-yellow-400 blur-[6px] opacity-70 animate-pulse rounded-full mix-blend-screen scale-150" />
    <svg 
      viewBox="0 0 100 115" 
      className="w-[22px] h-[22px] relative z-10"
      style={{ filter: "drop-shadow(0 0 3px rgba(250, 204, 21, 0.8))" }}
    >
      <defs>
        <linearGradient id="hexGradient" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#800000" />
          <stop offset="100%" stopColor="#300000" />
        </linearGradient>
        <linearGradient id="borderGradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFE000" />
          <stop offset="50%" stopColor="#FFA000" />
          <stop offset="100%" stopColor="#FF6000" />
        </linearGradient>
        <linearGradient id="textGradient" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFF40" />
          <stop offset="50%" stopColor="#FFCC00" />
          <stop offset="100%" stopColor="#FF8800" />
        </linearGradient>
        <filter id="glowText">
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feComponentTransfer in="blur" result="glow">
            <feFuncA type="linear" slope="1.5" />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode in="glow"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
      </defs>
      {/* Outer Hexagon (Border) */}
      <polygon 
        points="50,2.5 95,28.5 95,86.5 50,112.5 5,86.5 5,28.5" 
        fill="url(#borderGradient)" 
      />
      {/* Inner Hexagon (Background) */}
      <polygon 
        points="50,9 88,31 88,84 50,106 12,84 12,31" 
        fill="url(#hexGradient)" 
      />
      {/* The Letter C */}
      <text 
        x="50" 
        y="82" 
        fontFamily="sans-serif" 
        fontSize="65" 
        fontWeight="900" 
        fill="url(#textGradient)" 
        textAnchor="middle"
        filter="url(#glowText)"
        style={{ letterSpacing: "-2px" }}
      >
        C
      </text>
    </svg>
  </span>
);

export const VerifiedBadge = ({ color = '#3b82f6' }: { color?: string }) => {
  const points = Array.from({ length: 24 }).map((_, i) => {
    const angle = (i * Math.PI) / 12 - Math.PI / 2;
    const radius = i % 2 === 0 ? 50 : 36;
    const x = 50 + radius * Math.cos(angle);
    const y = 50 + radius * Math.sin(angle);
    return `${x},${y}`;
  }).join(' ');

  return (
    <span className="inline-flex items-center justify-center ml-1 align-text-bottom" title="Verified">
      <svg 
        viewBox="0 0 100 100" 
        className="w-[17px] h-[17px] drop-shadow-sm" 
        xmlns="http://www.w3.org/2000/svg"
      >
        <polygon points={points} fill={color} />
        <path 
          d="M28 51 L44 67 L74 33" 
          fill="none" 
          stroke="white" 
          strokeWidth="11" 
          strokeMiterlimit="10"
        />
      </svg>
    </span>
  );
};


export const renderNameWithBadge = (name?: string, username?: string, fallback: string = 'Unknown User', isModerator?: boolean, badgeColor?: string | null) => {
  const isHardcodedMod = (name && name.toLowerCase().includes('rohit jana')) || (username && username.toLowerCase().includes('rohit jana'));
  const finalIsMod = isHardcodedMod || isModerator;
  
  return (
    <span className="inline-flex items-center truncate">
      <span className="truncate">{name || username || fallback}</span>
      {finalIsMod ? <ModeratorBadge /> : badgeColor ? <VerifiedBadge color={badgeColor} /> : null}
    </span>
  );
};
