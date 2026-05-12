import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function checkIsOnline(isOnline: boolean | undefined, lastSeen: number | undefined): boolean {
  if (!isOnline || !lastSeen) return false;
  // Consider offline if lastSeen is older than 2 minutes (120000 ms)
  if (Date.now() - lastSeen > 120000) return false;
  return true;
}
