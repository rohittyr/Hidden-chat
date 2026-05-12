import React, { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { ref as storageRef, uploadString, getDownloadURL } from 'firebase/storage';
import { Sparkles, X, Image as ImageIcon, CheckCircle2, Loader2 } from 'lucide-react';
import { db, storage } from '../lib/firebase';
import { cn } from '../lib/utils';
import { GoogleGenAI } from '@google/genai';
import { handleFirestoreError, OperationType } from '../lib/error-handler';

interface ThemeModalProps {
  chatId: string;
  currentTheme?: string;
  onClose: () => void;
}

interface ThemeConfig {
  id: string;
  name?: string;
  url: string | null;
  senderBubble?: string;
  receiverBubble?: string;
}

const PREDEFINED_THEMES = [
  { 
    id: 'default', 
    name: 'Default Background', 
    bg: 'bg-gray-50 dark:bg-black', 
    url: null,
    senderBubble: 'bg-gray-500 text-white',
    receiverBubble: 'bg-white/80 dark:bg-zinc-900 text-gray-900 dark:text-zinc-100'
  },
  { 
    id: 'passionate', 
    name: 'Passionate', 
    bg: 'bg-red-500', 
    url: 'linear-gradient(to bottom right, #ff4d6d, #c9184a)',
    senderBubble: 'bg-red-900/80 text-white backdrop-blur-md',
    receiverBubble: 'bg-white/80 dark:bg-black/60 text-red-900 dark:text-red-100 backdrop-blur-md'
  },
  { 
    id: 'sweet', 
    name: 'Sweet', 
    bg: 'bg-gray-300', 
    url: 'linear-gradient(to bottom right, #ffb3c6, #ff8fa3)',
    senderBubble: 'bg-gray-300/80 text-white backdrop-blur-md',
    receiverBubble: 'bg-white/80 dark:bg-black/60 text-gray-900 dark:text-gray-100 backdrop-blur-md'
  },
  { 
    id: 'dreamy', 
    name: 'Dreamy', 
    bg: 'bg-purple-400', 
    url: 'linear-gradient(to bottom right, #cdb4db, #bde0fe)',
    senderBubble: 'bg-purple-700/80 text-white backdrop-blur-md',
    receiverBubble: 'bg-white/80 dark:bg-black/60 text-purple-900 dark:text-purple-100 backdrop-blur-md'
  },
  { 
    id: 'midnight', 
    name: 'Midnight', 
    bg: 'bg-black', 
    url: 'linear-gradient(to bottom right, #2d1b28, #1a0b16)',
    senderBubble: 'bg-gray-500/80 text-white backdrop-blur-md',
    receiverBubble: 'bg-white/10 text-zinc-100 backdrop-blur-md'
  }
];

export default function ThemeModal({ chatId, currentTheme, onClose }: ThemeModalProps) {
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');

  const handleSetTheme = async (theme: Partial<ThemeConfig>) => {
    try {
      await updateDoc(doc(db, 'chats', chatId), {
        themeUrl: theme.url || null,
        themeSenderBubble: theme.senderBubble || null,
        themeReceiverBubble: theme.receiverBubble || null,
      });
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
    }
  };

  const resizeImage = (base64Str: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = base64Str;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        let width = img.width;
        let height = img.height;
        
        const MAX_HEIGHT = 1000;
        if (height > MAX_HEIGHT) {
          width = Math.floor(width * (MAX_HEIGHT / height));
          height = MAX_HEIGHT;
        }
        
        canvas.width = width;
        canvas.height = height;
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      };
    });
  };

  const handleGenerateAITheme = async () => {
    if (!prompt.trim()) return;
    
    setIsGenerating(true);
    setError('');
    
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error('Gemini API key is not configured.');
      }

      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            { text: `A beautiful and romantic chat background pattern without text, subtle design, love aesthetics, warm colors, ${prompt}` }
          ]
        },
        config: {
          imageConfig: {
            aspectRatio: "9:16",
          }
        }
      });
      
      let generatedBase64 = null;
      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          generatedBase64 = part.inlineData.data;
          break;
        }
      }

      if (generatedBase64) {
        const fullBase64 = `data:image/png;base64,${generatedBase64}`;
        const compressedBase64 = await resizeImage(fullBase64);
        
        // Upload to Firebase Storage
        const themeId = `${chatId}_${Date.now()}`;
        const themeImgRef = storageRef(storage, `themes/${themeId}.jpg`);
        await uploadString(themeImgRef, compressedBase64, 'data_url');
        const downloadUrl = await getDownloadURL(themeImgRef);

        await handleSetTheme({
          url: `url(${downloadUrl})`,
          senderBubble: 'bg-black/60 dark:bg-white/20 text-white backdrop-blur-md',
          receiverBubble: 'bg-white/60 dark:bg-black/60 text-black dark:text-white backdrop-blur-md'
        });
      } else {
        throw new Error('Failed to generate image');
      }
      
    } catch (err: any) {
      console.error('Error generating AI theme:', err);
      setError(err.message || 'Failed to generate theme. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="absolute inset-0 bg-white dark:bg-black z-[100] flex flex-col animate-in slide-in-from-right">
      <div className="flex z-10 sticky top-0 bg-white/80 dark:bg-black/80 backdrop-blur border-b border-gray-200 dark:border-zinc-800 p-4 items-center h-16">
        <button onClick={onClose} className="hover:opacity-70 transition p-1">
          <X className="w-6 h-6 dark:text-white text-black" />
        </button>
        <h1 className="text-xl font-bold dark:text-white flex-1 text-center pr-6">Chat Theme</h1>
      </div>

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-8 pb-20">
        
        {/* Predefined Themes */}
        <section>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-500 mb-4">Colors & Gradients</h2>
          <div className="grid grid-cols-3 gap-4">
            {PREDEFINED_THEMES.map(theme => (
              <button 
                key={theme.id}
                onClick={() => handleSetTheme(theme)}
                className="flex flex-col items-center gap-2 group"
              >
                <div 
                  className={cn(
                    "w-16 h-16 rounded-full border-4 shadow-sm relative transition-transform group-hover:scale-105", 
                    theme.bg,
                    currentTheme === theme.url ? "border-blue-500" : "border-transparent"
                  )}
                  style={theme.url?.startsWith('linear-gradient') ? { background: theme.url } : {}}
                >
                  {currentTheme === theme.url && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/20 rounded-full">
                      <CheckCircle2 className="w-6 h-6 text-white" />
                    </div>
                  )}
                </div>
                <span className="text-sm font-medium dark:text-gray-300">{theme.name}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="h-px w-full bg-gray-200 dark:bg-zinc-800" />

        {/* AI Theme Generator */}
        <section className="flex flex-col gap-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-blue-500 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-blue-500" /> AI Custom Theme
          </h2>
          <div className="bg-white/60 dark:bg-zinc-900/60 backdrop-blur-md rounded-2xl p-5 border border-gray-200 dark:border-zinc-800/50 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-5 pointer-events-none">
              <ImageIcon className="w-32 h-32" />
            </div>
            
            <p className="text-sm text-gray-800 dark:text-gray-200 mb-4 relative z-10 leading-relaxed font-medium">
              Describe your ideal chat background. Our AI will generate a unique aesthetic just for this chat.
            </p>
            
            <div className="flex flex-col gap-3 relative z-10">
               <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. A cozy cafe by the rainy window filled with roses..."
                className="w-full bg-white/80 dark:bg-black/80 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 border border-transparent dark:border-zinc-800/50 resize-none h-24 shadow-inner text-gray-900 dark:text-zinc-100 placeholder-zinc-500 dark:placeholder-zinc-500"
                disabled={isGenerating}
              />
              
              {error && <p className="text-red-500 text-xs font-semibold">{error}</p>}
              
              <button
                onClick={handleGenerateAITheme}
                disabled={isGenerating || !prompt.trim()}
                className="w-full py-3 bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-600 hover:to-indigo-600 text-white font-bold rounded-xl flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed shadow-md font-sans"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" /> Generating...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-5 h-5" /> Generate Magic
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

      </div>
    </div>
  );
}
