import React, { useEffect, useState } from 'react';

export const AIAvatar = ({ className = 'w-7 h-7', isTyping = false }: { className?: string, isTyping?: boolean }) => {
  const [isBlinking, setIsBlinking] = useState(false);
  const [isShifted, setIsShifted] = useState(false);

  useEffect(() => {
    let blinkTimeout: number;
    let shiftTimeout: number;

    const scheduleBlink = () => {
      setIsBlinking(true);
      setTimeout(() => setIsBlinking(false), 150); // Fast blink
      blinkTimeout = window.setTimeout(scheduleBlink, Math.random() * 4000 + 2000);
    };

    const scheduleShift = () => {
      // Sometimes look to the side
      if (Math.random() > 0.4 && !isTyping) {
        setIsShifted(true);
        setTimeout(() => setIsShifted(false), Math.random() * 2000 + 1000);
      }
      shiftTimeout = window.setTimeout(scheduleShift, Math.random() * 4000 + 3000);
    };

    blinkTimeout = window.setTimeout(scheduleBlink, 1500);
    shiftTimeout = window.setTimeout(scheduleShift, 2500);

    return () => {
      clearTimeout(blinkTimeout);
      clearTimeout(shiftTimeout);
    };
  }, [isTyping]);

  return (
    <div className={`relative flex items-center justify-center shrink-0 rounded-full border border-purple-200 dark:border-purple-900 bg-gradient-to-tr from-purple-500 to-indigo-500 text-white shadow-md overflow-hidden ${className}`}>
      <svg 
        viewBox="0 0 100 100" 
        className="w-[70%] h-[70%]"
        fill="currentColor"
      >
         <g className={`transition-transform duration-300 ${isShifted ? 'translate-x-[4px] translate-y-[2px]' : ''} ${isTyping ? 'translate-y-[-2px] scale-105' : ''}`}>
           {/* Eyes */}
           {isBlinking ? (
             <>
               <path d="M 28 45 Q 35 42 42 45" stroke="currentColor" strokeWidth="4" fill="none" strokeLinecap="round" />
               <path d="M 58 45 Q 65 42 72 45" stroke="currentColor" strokeWidth="4" fill="none" strokeLinecap="round" />
             </>
             ) : (
             <>
               <circle cx={isTyping ? "35" : "35"} cy="45" r="7" />
               <circle cx={isTyping ? "65" : "65"} cy="45" r="7" />
               {/* Eye sparks */}
               <circle cx={"38"} cy={isTyping ? "41" : "42"} r="2.5" fill="white" />
               <circle cx={"68"} cy={isTyping ? "41" : "42"} r="2.5" fill="white" />
             </>
           )}
           {/* Mouth */}
           {isTyping ? (
              <path d="M 40 62 Q 50 72 60 62 Q 50 62 40 62 Z" fill="currentColor" className="animate-pulse" />
           ) : (
              <path d="M 42 63 Q 50 68 58 63" stroke="currentColor" strokeWidth="4" fill="none" strokeLinecap="round" />
           )}
         </g>
      </svg>
    </div>
  );
};
