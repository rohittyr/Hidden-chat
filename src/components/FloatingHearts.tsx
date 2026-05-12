import React, { useEffect, useState } from 'react';
import { Heart } from 'lucide-react';
import { cn } from '../lib/utils';

interface FloatingHeartsProps {
  count?: number;
  className?: string;
}

export default function FloatingHearts({ count = 10, className }: FloatingHeartsProps) {
  const [hearts, setHearts] = useState<{ id: number; left: number; animationDuration: number; size: number; delay: number }[]>([]);

  useEffect(() => {
    const newHearts = Array.from({ length: count }).map((_, i) => ({
      id: i,
      left: Math.random() * 100, // percentage left
      animationDuration: 3 + Math.random() * 4, // 3-7s
      size: 16 + Math.random() * 24, // 16-40px
      delay: Math.random() * 5, // 0-5s delay
    }));
    setHearts(newHearts);
  }, [count]);

  return (
    <div className={cn("fixed inset-0 pointer-events-none overflow-hidden z-0", className)}>
      {hearts.map((h) => (
        <Heart
          key={h.id}
          className="floating-heart text-red-500 dark:text-blue-600 drop-shadow-sm absolute fill-current"
          style={{
            left: `${h.left}%`,
            width: h.size,
            height: h.size,
            animationDuration: `${h.animationDuration}s`,
            animationDelay: `${h.delay}s`,
          }}
        />
      ))}
    </div>
  );
}
