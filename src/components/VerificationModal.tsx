import React, { useState } from 'react';
import { doc, updateDoc, setDoc } from 'firebase/firestore';
import { X, CheckCircle, ShieldCheck, Loader2, Info } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuthStore } from '../store/useAuthStore';
import { handleFirestoreError, OperationType } from '../lib/error-handler';
import { cn } from '../lib/utils';
import { VerifiedBadge } from './ModeratorBadge';

const BADGE_COLORS = [
  { name: 'Blue', value: '#3b82f6' },
  { name: 'Red', value: '#ef4444' },
  { name: 'Green', value: '#22c55e' },
  { name: 'Yellow', value: '#eab308' },
  { name: 'Purple', value: '#a855f7' },
  { name: 'Pink', value: '#ec4899' },
  { name: 'Orange', value: '#f97316' },
  { name: 'Teal', value: '#14b8a6' },
  { name: 'Cyan', value: '#06b6d4' },
  { name: 'Rose', value: '#f43f5e' }
];

export default function VerificationModal({ onClose }: { onClose: () => void }) {
  const { user, userProfile, setUserProfile } = useAuthStore();
  const [tab, setTab] = useState<'standard' | 'moderator'>('standard');
  const [standardStep, setStandardStep] = useState<1 | 2>(1);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  
  // Standard Form States
  const [fullName, setFullName] = useState(userProfile?.displayName || '');
  const [mobile, setMobile] = useState('');
  const [selectedColor, setSelectedColor] = useState(BADGE_COLORS[0].value);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Moderator Form States
  const [aadhar, setAadhar] = useState('');
  const [photoInput, setPhotoInput] = useState('');

  const handleApply = async () => {
    if (!user) return;
    
    if (tab === 'standard') {
      if (!mobile.trim() || !acceptedTerms) {
        alert("Please enter mobile number and accept terms.");
        return;
      }
    }

    if (tab === 'moderator') {
      if (!fullName.trim() || !aadhar.trim() || !photoInput.trim() || !acceptedTerms) {
        alert("Please fill all required documents and accept terms.");
        return;
      }
    }

    setLoading(true);
    try {
      const updates: any = {};
      
      if (tab === 'standard') {
        updates.isVerified = true;
        updates.badgeColor = '#3b82f6';
      } else {
        updates.moderatorStatus = 'pending';
      }

      await updateDoc(doc(db, 'users', user.uid), updates);

      // Inject system message to AI chat
      if (tab === 'moderator') {
          const aiTimestamp = Date.now();
          const aiMessageId = aiTimestamp.toString() + '_' + Math.random().toString(36).substr(2, 9);
          const chatId = `system-ai-agent_${user.uid}`;
          
          await setDoc(doc(db, 'chats', chatId, 'messages', aiMessageId), {
            senderId: 'ai-agent',
            timestamp: aiTimestamp,
            seen: false,
            text: "Your application for the Moderator badge has been received and is currently pending review. Let me know if you want to check your status or need anything else! 🛡️"
          });

          await setDoc(doc(db, 'chats', chatId), {
            participants: [user.uid, 'ai-agent'],
            lastMessage: "Your application for the Moderator badge has been received...",
            lastMessageTime: aiTimestamp,
          }, { merge: true });
      }

      if (userProfile) {
        setUserProfile({ ...userProfile, ...updates });
      }
      setSuccess(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-zinc-900 w-full max-w-md rounded-3xl overflow-hidden shadow-xl flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-zinc-800">
          <h2 className="text-lg font-bold text-black dark:text-white flex items-center gap-2">
             {tab === 'standard' ? <CheckCircle className="w-5 h-5 text-blue-500" /> : <ShieldCheck className="w-5 h-5 text-yellow-500" />}
             Get Verified
          </h2>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-full transition">
            <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
          </button>
        </div>

        {success ? (
           <div className="p-8 flex flex-col items-center justify-center text-center">
             <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mb-4">
               {tab === 'standard' ? (
                  <CheckCircle className="w-8 h-8 text-green-500" />
               ) : (
                  <Loader2 className="w-8 h-8 text-yellow-500" />
               )}
             </div>
             <h3 className="text-xl font-bold dark:text-white mb-2">
               {tab === 'standard' ? "You're Verified!" : "Application Submitted!"}
             </h3>
             <p className="text-gray-500 mb-6">
               {tab === 'standard' ? "Your badge is now displayed on your profile. Enjoy your elevated status." : "Your moderator application is pending review. We will notify you once a decision has been made."}
             </p>
             <button onClick={onClose} className="w-full bg-black dark:bg-white text-white dark:text-black py-3 rounded-xl font-semibold">Done</button>
           </div>
        ) : (
          <div className="flex flex-col overflow-y-auto">
            {/* Tabs */}
            <div className="flex px-4 pt-4 gap-2">
              <button 
                onClick={() => setTab('standard')}
                className={cn("flex-1 py-2 text-sm font-semibold rounded-lg transition", tab === 'standard' ? "bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400" : "text-gray-500 hover:bg-gray-100 dark:hover:bg-zinc-800")}
              >
                 Standard
              </button>
              <button 
                onClick={() => setTab('moderator')}
                className={cn("flex-1 py-2 text-sm font-semibold rounded-lg transition", tab === 'moderator' ? "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-500" : "text-gray-500 hover:bg-gray-100 dark:hover:bg-zinc-800")}
              >
                 Moderator
              </button>
            </div>

            <div className="p-6 flex flex-col gap-5">
              {tab === 'standard' ? (
                standardStep === 1 ? (
                  <div className="flex flex-col items-center pt-2 pb-6 px-1">
                    <div className="w-full bg-[#f8f9fa] dark:bg-zinc-800/80 rounded-2xl py-8 px-4 flex flex-col items-center">
                      <h3 className="text-lg font-bold mb-10 text-gray-900 dark:text-white">Verified Accounts</h3>
                      
                      <div className="flex justify-between w-full max-w-sm gap-2">
                        <div className="flex flex-col items-center text-center gap-4 flex-1">
                          <div className="w-14 h-14 flex items-center justify-center">
                            <svg viewBox="0 0 24 24" className="w-14 h-14 fill-[#93c5fd] drop-shadow-sm">
                              <path d="M12 2l2.4 2.6 3.5-.6 1.4 3.3 3.3 1.4-.6 3.5 2.6 2.4-2.6 2.4.6 3.5-3.3 1.4-1.4 3.3-3.5-.6L12 22l-2.4-2.6-3.5.6-1.4-3.3-3.3-1.4.6-3.5-2.6-2.4 2.6-2.4-.6-3.5 3.3-1.4 1.4-3.3 3.5.6z" />
                              <path d="M9 12l2 2 4-4" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </div>
                          <span className="text-[11px] font-semibold text-gray-800 dark:text-gray-200 leading-[1.3] opacity-90">Officially<br/>Approved</span>
                        </div>

                        <div className="flex flex-col items-center text-center gap-4 flex-1">
                          <div className="w-14 h-14 flex items-center justify-center">
                            <svg viewBox="0 0 24 24" className="w-12 h-12 drop-shadow-sm">
                              <circle cx="10" cy="10" r="7" fill="none" stroke="#0f172a" strokeWidth="2" className="dark:stroke-gray-300" />
                              <line x1="15" y1="15" x2="21" y2="21" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" className="dark:stroke-gray-300" />
                              <path d="M6 10c1.5-2 6.5-2 8 0-1.5 2-6.5 2-8 0z" fill="#93c5fd" />
                              <circle cx="10" cy="10" r="1.5" fill="#1e40af" />
                            </svg>
                          </div>
                          <span className="text-[11px] font-semibold text-gray-800 dark:text-gray-200 leading-[1.3] opacity-90">Improved<br/>Visibility</span>
                        </div>

                        <div className="flex flex-col items-center text-center gap-4 flex-1">
                          <div className="w-14 h-14 flex items-center justify-center">
                            <svg viewBox="0 0 24 24" className="w-14 h-14 transform -rotate-[35deg] drop-shadow-sm">
                              <path d="M5 14l8-8h7v7l-8 8-7-7z" fill="#93c5fd" />
                              <circle cx="17" cy="7" r="1.5" fill="white" />
                              <text x="14" y="11.5" fill="white" fontSize="4.5" fontWeight="900" transform="rotate(45 14 11)">FREE</text>
                            </svg>
                          </div>
                          <span className="text-[11px] font-semibold text-gray-800 dark:text-gray-200 leading-[1.3] opacity-90">Free to<br/>Apply</span>
                        </div>

                        <div className="flex flex-col items-center text-center gap-4 flex-1">
                          <div className="w-14 h-14 flex items-center justify-center">
                            <svg viewBox="0 0 24 24" className="w-14 h-14 fill-[#93c5fd] drop-shadow-sm">
                              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                            </svg>
                          </div>
                          <span className="text-[11px] font-semibold text-gray-800 dark:text-gray-200 leading-[1.3] opacity-90">More<br/>Trustworthy</span>
                        </div>
                      </div>
                    </div>

                    <button 
                      onClick={() => setStandardStep(2)}
                      className="w-full mt-6 bg-[#3b82f6] hover:bg-blue-600 outline-none text-white font-semibold py-3.5 rounded-full shadow-md transition flex items-center justify-center text-[15px]"
                    >
                      Verify Now
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    <p className="text-sm text-gray-500 dark:text-gray-400">Complete verification to display the blue badge next to your name.</p>
                    
                    <div className="flex flex-col gap-1.5">
                      <label className="text-sm font-medium dark:text-gray-300">Mobile Number (Required)</label>
                      <input type="tel" value={mobile} onChange={e => setMobile(e.target.value)} className="w-full p-3 rounded-xl bg-gray-50 dark:bg-zinc-800/50 border border-gray-200 dark:border-zinc-700 outline-none focus:border-blue-500 dark:text-white transition" placeholder="+91 12345 67890" />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-sm font-medium dark:text-gray-300">Choose Badge Color</label>
                      <div className="flex flex-wrap gap-2">
                         {BADGE_COLORS.slice(0, 5).map(color => (
                          <button 
                            key={color.value}
                            onClick={() => setSelectedColor(color.value)}
                            className={cn("w-8 h-8 rounded-full flex items-center justify-center transition border-[3px]", selectedColor === color.value ? "border-gray-900 dark:border-white scale-110" : "border-transparent hover:scale-105")}
                            style={{ backgroundColor: color.value }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex items-start gap-3 mt-4 bg-gray-50 dark:bg-zinc-800/30 p-3 rounded-xl border border-gray-100 dark:border-zinc-800">
                      <input 
                        type="checkbox" 
                        id="std-tnc" 
                        checked={acceptedTerms}
                        onChange={e => setAcceptedTerms(e.target.checked)}
                        className="mt-1 w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500" 
                      />
                      <label htmlFor="std-tnc" className="text-xs text-gray-500 dark:text-gray-400">
                        I verify that the mobile number provided is accurate and belongs to me.
                      </label>
                    </div>

                    <button 
                      onClick={handleApply}
                      disabled={loading || !acceptedTerms}
                      className="w-full py-3.5 mt-2 rounded-xl text-white font-semibold flex items-center justify-center transition disabled:opacity-50 bg-blue-600 hover:bg-blue-700"
                    >
                      {loading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : "Complete Verification"}
                    </button>
                    <button onClick={() => setStandardStep(1)} className="text-sm font-medium text-gray-500 hover:text-gray-700 transition">Back to benefits</button>
                  </div>
                )
              ) : userProfile?.moderatorStatus === 'pending' ? (
                <div className="py-8 flex flex-col items-center justify-center text-center text-gray-500 dark:text-gray-400 gap-3">
                  <div className="w-16 h-16 rounded-full bg-yellow-50 dark:bg-yellow-900/20 flex items-center justify-center text-yellow-500 mb-2">
                    <Loader2 className="w-8 h-8 animate-spin" />
                  </div>
                  <h3 className="text-lg font-semibold text-black dark:text-white">Application Pending</h3>
                  <p className="text-sm px-4">Your application for the Moderator badge is currently under review. This may take some time.</p>
                </div>
              ) : (
                <>
                  <div className="p-3 bg-yellow-50 dark:bg-yellow-900/20 text-yellow-800 dark:text-yellow-200 rounded-xl flex gap-3 text-sm">
                    <Info className="w-5 h-5 shrink-0" />
                    <p>Moderator badges are exclusive and require identity verification. You will be held to community guidelines.</p>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium dark:text-gray-300">Full Name</label>
                    <input type="text" value={fullName} onChange={e => setFullName(e.target.value)} className="w-full p-3 rounded-xl bg-gray-50 dark:bg-zinc-800/50 border border-gray-200 dark:border-zinc-700 outline-none focus:border-yellow-500 dark:text-white transition" placeholder="Enter your full legal name" />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium dark:text-gray-300">Aadhar / National ID Number</label>
                    <input type="text" value={aadhar} onChange={e => setAadhar(e.target.value)} className="w-full p-3 rounded-xl bg-gray-50 dark:bg-zinc-800/50 border border-gray-200 dark:border-zinc-700 outline-none focus:border-yellow-500 dark:text-white transition" placeholder="1234 5678 9012" />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium dark:text-gray-300">Personal Photo (URL for now)</label>
                    <input type="url" value={photoInput} onChange={e => setPhotoInput(e.target.value)} className="w-full p-3 rounded-xl bg-gray-50 dark:bg-zinc-800/50 border border-gray-200 dark:border-zinc-700 outline-none focus:border-yellow-500 dark:text-white transition" placeholder="https://..." />
                  </div>
                </>
              )}

              {/* T&C */}
              {tab === 'moderator' && userProfile?.moderatorStatus !== 'pending' && (
                <>
                  <div className="flex items-start gap-3 mt-2 bg-gray-50 dark:bg-zinc-800/30 p-3 rounded-xl border border-gray-100 dark:border-zinc-800">
                    <input 
                      type="checkbox" 
                      id="tnc" 
                      checked={acceptedTerms}
                      onChange={e => setAcceptedTerms(e.target.checked)}
                      className="mt-1 w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500" 
                    />
                    <label htmlFor="tnc" className="text-xs text-gray-500 dark:text-gray-400">
                      I agree to the Terms & Conditions. By purchasing or applying for this badge, I acknowledge that my profile will be publicly verified. I verify that all details provided are accurate and my own.
                    </label>
                  </div>

                  <button 
                    onClick={handleApply}
                    disabled={loading || !acceptedTerms}
                    className={cn("w-full py-3.5 rounded-xl text-white font-semibold flex flex-col items-center justify-center transition disabled:opacity-50", tab === 'standard' ? "bg-blue-600 hover:bg-blue-700" : "bg-yellow-500 hover:bg-yellow-600 text-yellow-950")}
                  >
                    {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <span>Apply for Moderator</span>}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
