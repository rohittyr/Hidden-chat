import React, { useEffect, useRef, useState } from 'react';
import { doc, updateDoc, onSnapshot, arrayUnion } from 'firebase/firestore';
import { Mic, MicOff, Phone, Video, VideoOff, MonitorUp } from 'lucide-react';
import { db } from '../lib/firebase';
import { cn } from '../lib/utils';
import { handleFirestoreError, OperationType } from '../lib/error-handler';

interface VideoCallProps {
  chatId: string;
  userId: string;
  otherUser: any;
  callData: any;
  onEndCall: (status: 'missed' | 'completed', duration: number) => void;
}

const configuration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

export default function VideoCall({ chatId, userId, otherUser, callData, onEndCall }: VideoCallProps) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isVideoMuted, setIsVideoMuted] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<string>('Connecting...');
  
  const startTimeRef = useRef<number>(Date.now());
  const connectedTimeRef = useRef<number | null>(null);

  const isCaller = callData?.callerId === userId;

  useEffect(() => {
    let unmounted = false;
    let unsubscribe: any = null;

    const startCall = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (unmounted) return;
        
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }

        const pc = new RTCPeerConnection(configuration);
        peerConnectionRef.current = pc;

        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });

        pc.ontrack = (event) => {
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = event.streams[0];
            if (!connectedTimeRef.current) {
              connectedTimeRef.current = Date.now();
            }
            setConnected(true);
            setStatus('Connected');
          }
        };

        pc.onicecandidate = async (event) => {
          if (event.candidate && chatId) {
            const candidateKey = isCaller ? 'callerCandidates' : 'calleeCandidates';
            try {
              await updateDoc(doc(db, 'chats', chatId), {
                [`callData.${candidateKey}`]: arrayUnion(event.candidate.toJSON())
              });
            } catch (err) {
              console.error(err);
            }
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
            handleEndCall();
          }
        };

        if (isCaller) {
          setStatus('Calling...');
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          
          await updateDoc(doc(db, 'chats', chatId), {
            'callData.offer': { type: offer.type, sdp: offer.sdp }
          });
        } else {
          setStatus('Connecting...');
          if (callData?.offer) {
            await pc.setRemoteDescription(new RTCSessionDescription(callData.offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            
            await updateDoc(doc(db, 'chats', chatId), {
              'callData.answer': { type: answer.type, sdp: answer.sdp },
              'callData.status': 'answered'
            });
          }
        }

        unsubscribe = onSnapshot(doc(db, 'chats', chatId), async (snap) => {
          const data = snap.data();
          if (!data || !data.callData) return;
          
          const currentCallData = data.callData;

          if (currentCallData.status === 'ended') {
            handleEndCall(false); // don't update firestore again
            return;
          }

          if (isCaller && currentCallData.answer && !pc.currentRemoteDescription) {
            const rtcDesc = new RTCSessionDescription(currentCallData.answer);
            await pc.setRemoteDescription(rtcDesc);
          }

          const candidates = isCaller ? currentCallData.calleeCandidates : currentCallData.callerCandidates;
          if (candidates && candidates.length > 0) {
            // Process new candidates
            for (const c of candidates) {
              try {
                // Since this runs repeatedly, addIceCandidate might throw if already added. 
                // A better approach is to keep track of processed candidates.
                // For simplicity we try/catch.
                await pc.addIceCandidate(new RTCIceCandidate(c));
              } catch (e) {
                // Ignore candidate errors
              }
            }
          }
        });

      } catch (err) {
        console.error('Error starting video call:', err);
        setStatus('Failed to access camera/mic');
      }
    };

    startCall();

    return () => {
      unmounted = true;
      if (unsubscribe) unsubscribe();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(t => t.stop());
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach(t => t.stop());
      }
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleEndCall = async (updateDb = true) => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(t => t.stop());
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach(t => t.stop());
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
    }
    
    let endStatus: 'missed' | 'completed' = 'missed';
    let duration = 0;
    if (connectedTimeRef.current) {
      endStatus = 'completed';
      duration = Math.floor((Date.now() - connectedTimeRef.current) / 1000);
    }

    if (updateDb && chatId) {
      try {
        await updateDoc(doc(db, 'chats', chatId), {
          callData: null
        });
      } catch (err) {
        console.error(err);
      }
    }
    onEndCall(endStatus, duration);
  };

  const toggleMic = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMicMuted(!audioTrack.enabled);
      }
    }
  };

  const toggleVideo = () => {
    // If we're screen sharing, we might want to stop it first or just toggle camera track state
    // Let's toggle the camera track state regardless.
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoMuted(!videoTrack.enabled);
      }
    }
  };

  const toggleScreenShare = async () => {
    if (!peerConnectionRef.current) return;

    if (isScreenSharing) {
      // Stop screen sharing
      const videoTrack = localStreamRef.current?.getVideoTracks()[0];
      if (videoTrack) {
        const sender = peerConnectionRef.current.getSenders().find(s => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(videoTrack);
        }
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach(t => t.stop());
        screenStreamRef.current = null;
      }
      setIsScreenSharing(false);
    } else {
      // Start screen sharing
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
          alert('Screen sharing is not supported in this browser or environment. If you are in the preview, try opening the app in a new tab.');
          return;
        }
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        screenStreamRef.current = screenStream;
        const screenTrack = screenStream.getVideoTracks()[0];
        
        screenTrack.onended = () => {
          // Revert to camera if user clicks native "stop sharing"
          const vTrack = localStreamRef.current?.getVideoTracks()[0];
          if (vTrack) {
            const sender = peerConnectionRef.current?.getSenders().find(s => s.track?.kind === 'video');
            if (sender) sender.replaceTrack(vTrack);
            if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
          }
          setIsScreenSharing(false);
          screenStreamRef.current = null;
        };

        const sender = peerConnectionRef.current.getSenders().find(s => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(screenTrack);
        }
        
        if (localVideoRef.current) {
          // Show screen share in the local thumbnail, but combine it with the camera's audio
          const localAudio = localStreamRef.current?.getAudioTracks()[0];
          const newStream = new MediaStream([screenTrack]);
          if (localAudio) newStream.addTrack(localAudio);
          localVideoRef.current.srcObject = newStream;
        }
        
        setIsScreenSharing(true);
      } catch (err) {
        console.error("Error sharing screen: ", err);
      }
    }
  };

  return (
    <div className="absolute inset-0 bg-black z-[100] flex flex-col">
      <div className="flex-1 relative bg-zinc-900 overflow-hidden">
        {/* Remote Video */}
        <video 
          ref={remoteVideoRef} 
          autoPlay 
          playsInline 
          className="w-full h-full object-cover"
        />
        
        {/* Local Video Thumbnail */}
        <div className="absolute top-6 right-6 w-32 h-44 bg-black rounded-xl overflow-hidden border-2 border-white/20 shadow-2xl z-10 transition-transform hover:scale-105 cursor-pointer">
          <video 
            ref={localVideoRef} 
            autoPlay 
            playsInline 
            muted 
            className={cn("w-full h-full object-cover", isVideoMuted && "opacity-0")}
          />
          {isVideoMuted && (
            <div className="absolute inset-0 flex items-center justify-center bg-zinc-800">
               <VideoOff className="w-8 h-8 text-gray-500" />
            </div>
          )}
        </div>

        {/* Overlay Info */}
        {!connected && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <div className="w-24 h-24 rounded-full overflow-hidden mb-6 border-2 border-white/20">
               <img 
                 src={otherUser?.photoURL || `https://ui-avatars.com/api/?name=${otherUser?.displayName || 'User'}&background=random`}
                 className="w-full h-full object-cover"
                 alt="Avatar"
               />
            </div>
            <h2 className="text-2xl font-semibold text-white mb-2">{otherUser?.displayName || otherUser?.username || 'User'}</h2>
            <p className="text-lg text-white/70">{status}</p>
          </div>
        )}
      </div>

      <div className="h-28 bg-zinc-950 flex items-center justify-center gap-6 px-6 pb-safe">
        <button 
          onClick={toggleMic}
          className={cn("w-14 h-14 rounded-full flex items-center justify-center transition", isMicMuted ? "bg-white/20 text-white hover:bg-white/30" : "bg-white/10 text-white hover:bg-white/20")}
        >
          {isMicMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>
        
        <button 
          onClick={toggleVideo}
          className={cn("w-14 h-14 rounded-full flex items-center justify-center transition", isVideoMuted && !isScreenSharing ? "bg-white/20 text-white hover:bg-white/30" : "bg-white/10 text-white hover:bg-white/20")}
        >
          {isVideoMuted && !isScreenSharing ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
        </button>

        <button 
          onClick={toggleScreenShare}
          className={cn("w-14 h-14 rounded-full flex items-center justify-center transition", isScreenSharing ? "bg-blue-500/80 text-white hover:bg-blue-600/80" : "bg-white/10 text-white hover:bg-white/20")}
        >
          <MonitorUp className="w-6 h-6" />
        </button>
        
        <button 
          onClick={() => handleEndCall(true)}
          className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center hover:bg-red-600 transition shadow-lg shadow-red-500/20 ml-2"
        >
          <Phone className="w-7 h-7 text-white rotate-[135deg]" />
        </button>
      </div>
    </div>
  );
}
