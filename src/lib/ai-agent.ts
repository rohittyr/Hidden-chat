import { GoogleGenAI, Type, FunctionDeclaration } from "@google/genai";
import { doc, updateDoc } from "firebase/firestore";
import { ref, uploadString, getDownloadURL } from "firebase/storage";
import { db, storage } from "./firebase";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const updateModeratorStatusFunction: FunctionDeclaration = {
  name: "updateModeratorStatus",
  description: "Updates the user's moderator badge status. Use this to approve, remove, or delay the badge. DO NOT give the badge easily. If it's a new request, usually 'pending' it for 1-2 weeks.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description: "The action to take: 'approve', 'remove', or 'pending' (to make them wait 1-2 weeks).",
        enum: ["approve", "remove", "pending"]
      },
      reason: {
        type: Type.STRING,
        description: "A short reasoning for this action to tell the user."
      }
    },
    required: ["action", "reason"]
  }
};

const generateImageFunction: FunctionDeclaration = {
  name: "generateImage",
  description: "Generates an image based on a vivid text description. Use this when the user asks for an image, drawing, or picture.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      prompt: {
        type: Type.STRING,
        description: "A highly detailed visual description of the image to generate."
      }
    },
    required: ["prompt"]
  }
};

export async function sendChatMessageToAI(message: string, userId: string, chatHistory: any[], userProfileStatus: string | undefined): Promise<{ text?: string; imageUrl?: string }> {
  const historyText = chatHistory.map(m => `${m.senderId === userId ? 'User' : 'AI'}: ${m.text}`).join('\n');
  
  const prompt = `You are the friendly AI Assistant for the 'Hidden Love Chat' app.
User's Moderator Status: ${userProfileStatus || 'None'}
The user might ask you for the moderator badge. DO NOT give it easily. You have the power to approve, remove, or pend the badge using updateModeratorStatus. If they ask for the first time, tell them to wait 1-2 weeks and put them in 'pending'. If they are already pending, you can decide to approve or reject based on their behavior or persistence. You can also remove their badge if asked or if they misbehave.
You can also generate an image if the user asks for a picture or drawing.
Be helpful, concise, and sweet.

Recent history:
${historyText}

User's new message:
${message}
`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        tools: [{ functionDeclarations: [updateModeratorStatusFunction, generateImageFunction] }]
      }
    });

    if (response.functionCalls && response.functionCalls.length > 0) {
      const call = response.functionCalls[0];
      if (call.name === "updateModeratorStatus") {
        const action = call.args?.action as string;
        const reason = call.args?.reason || "I've updated your moderator status!";
        
        if (action === 'approve') {
          await updateDoc(doc(db, "users", userId), {
            isModerator: true,
            moderatorStatus: 'approved'
          });
          return { text: `Your moderator badge has been granted! 🎉 ${reason}` };
        } else if (action === 'remove') {
          await updateDoc(doc(db, "users", userId), {
            isModerator: false,
            moderatorStatus: 'none'
          });
          return { text: `Your moderator badge has been removed. ${reason}` };
        } else if (action === 'pending') {
          await updateDoc(doc(db, "users", userId), {
            isModerator: false,
            moderatorStatus: 'pending'
          });
          return { text: `Your moderator application is now pending! ⏳ ${reason}` };
        }
      } else if (call.name === "generateImage") {
        const imagePrompt = (call.args as any)?.prompt || "A beautiful scenic view";
        try {
          const imageResponse = await ai.models.generateContent({
            model: "gemini-2.5-flash-image",
            contents: { parts: [{ text: imagePrompt }] },
            config: {
              imageConfig: {
                aspectRatio: "1:1",
              }
            }
          });
          
          let base64String = "";
          for (const part of imageResponse.candidates?.[0]?.content?.parts || []) {
            if (part?.inlineData?.data) {
              base64String = part.inlineData.data;
              break;
            }
          }
          
          if (base64String) {
            const imageRef = ref(storage, `ai_images/${Date.now()}_${Math.random().toString(36).substr(2, 9)}.png`);
            await uploadString(imageRef, base64String, 'base64', { contentType: 'image/png' });
            const imageUrl = await getDownloadURL(imageRef);
            return { text: "Here is the image you requested! 🎨", imageUrl };
          } else {
            return { text: "I tried to generate the image, but something went wrong. Let's try again! 😅" };
          }
        } catch (e) {
          console.error("Image generation error:", e);
          return { text: "I couldn't generate the image safely right now. How about we try a different idea? 🤔" };
        }
      }
    }

    return { text: response.text?.trim() || "I am currently thinking..." };
  } catch (error) {
    console.error("AI Error:", error);
    return { text: "Oops! My AI circuits are a bit busy right now. Please try again or check your API key! 😅" };
  }
}
