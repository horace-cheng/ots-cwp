import { GoogleGenAI, Modality } from "@google/genai";

let aiInstance: GoogleGenAI | null = null;

const getAi = () => {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not defined in the environment.");
    }
    aiInstance = new GoogleGenAI({ apiKey });
  }
  return aiInstance;
};

export type TranslationStyle = 'literary' | 'plain' | 'literal';

export const translateText = async (
  text: string, 
  sourceLang: string, 
  targetLang: string, 
  style: TranslationStyle = 'literary'
) => {
  const ai = getAi();
  const stylePrompts = {
    literary: "Keep the original's poetic essence and literary quality. Use elegant and descriptive phrasing.",
    plain: "Translate into clear, modern, and easily understandable language. Prioritize clarity over stylistic flourish.",
    literal: "Translate as accurately as possible word-for-word, staying close to the original sentence structure."
  };

  const prompt = `
    Action: Translate this literary text.
    Source Language: ${sourceLang}
    Target Language: ${targetLang}
    Style Recommendation: ${stylePrompts[style]}
    
    Requirements:
    - preserve the emotional tone
    - do not summarize
    - preserve paragraph structure
    
    Text to translate:
    ${text}
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    
    return response.text;
  } catch (error) {
    console.error("Translation failed:", error);
    throw error;
  }
};

export const suggestContinuation = async (text: string, lang: string) => {
  const ai = getAi();
  const prompt = `
    Action: Suggest a continuation for this literary draft in ${lang}.
    Context:
    ${text}
    
    Provide 3 different directions, each about 2-3 sentences.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    
    return response.text;
  } catch (error) {
    console.error("Continuation suggestion failed:", error);
    throw error;
  }
};

export const generateSpeech = async (text: string, voice: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr' = 'Kore') => {
  const ai = getAi();
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-tts-preview",
      contents: [{ parts: [{ text: `Read this literary text with a natural and expressive tone: ${text}` }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      const wavHeaderedData = addWavHeader(base64Audio, 24000);
      let chunk = '';
      for (let i = 0; i < wavHeaderedData.length; i++) {
        chunk += String.fromCharCode(wavHeaderedData[i]);
      }
      const base64Wav = btoa(chunk);
      return `data:audio/wav;base64,${base64Wav}`;
    }
    return null;
  } catch (error) {
    console.error("Speech generation failed:", error);
    throw error;
  }
};

const addWavHeader = (base64Pcm: string, sampleRate: number) => {
  const binaryString = atob(base64Pcm);
  const pcmData = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    pcmData[i] = binaryString.charCodeAt(i);
  }

  const numChannels = 1;
  const bitsPerSample = 16;
  const dataSize = pcmData.length;
  const header = new Uint8Array(44);
  const view = new DataView(header.buffer);

  // RIFF chunk descriptor
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');

  // fmt sub-chunk
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * (bitsPerSample / 8), true);
  view.setUint16(32, numChannels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);

  // data sub-chunk
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const wavData = new Uint8Array(44 + dataSize);
  wavData.set(header);
  wavData.set(pcmData, 44);

  return wavData;
};

export const generateCoverImage = async (content: string) => {
  const ai = getAi();
  try {
    // Step 1: Generate a visual prompt from the content
    const promptGenResponse = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `
        Analyze this literary content and create a highly descriptive, artistic image generation prompt for a book cover.
        The prompt should be in English, focused on atmosphere, style (e.g., oil painting, watercolor, minimalist digital art), and core imagery.
        Do not include text in the image.
        
        Content:
        ${content.substring(0, 2000)}
        
        ONLY output the prompt string.
      `,
    });

    const visualPrompt = promptGenResponse.text || "A beautiful literary book cover illustration, artistic style";

    // Step 2: Generate the image
    const imageResponse = await ai.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: {
        parts: [{ text: visualPrompt }]
      },
      config: {
        imageConfig: {
          aspectRatio: "16:9",
        }
      }
    });

    for (const part of imageResponse.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
    return null;
  } catch (error) {
    console.error("Image generation failed:", error);
    throw error;
  }
};

const writeString = (view: DataView, offset: number, string: string) => {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
};
