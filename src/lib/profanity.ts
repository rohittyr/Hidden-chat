export const BAD_WORDS = [
  'bitch', 'fuck', 'asshole', 'motherfucker', 'bastard', 'slut', 'whore',
  'chutiya', 'madarchod', 'behenchod', 'bhosad', 'bhosadike', 'gandu', 'randi', 
  'haramkhor', 'kutta', 'suar', 'mc', 'bc', 'bsdk', 'saala', 'saali', 'kamina',
  'chinar', 'raand'
];

export const containsBadWords = (text: string) => {
  if (!text) return false;
  const lowerText = text.toLowerCase();
  
  // Custom simple word boundary check to catch words within punctuation
  for (const word of BAD_WORDS) {
    const regex = new RegExp(`(^|[^a-zA-Z0-9])${word}([^a-zA-Z0-9]|$)`, 'i');
    // Also do a simple includes for exactly the word
    if (regex.test(lowerText) || lowerText.split(/\s+/).includes(word)) {
      return true;
    }
  }
  return false;
};
