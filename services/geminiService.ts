import { GoogleGenAI, Type } from "@google/genai";
import { CropRect } from '../types';

const getAIClient = () => {
  // Ensure API key is present
  if (!process.env.API_KEY) {
    throw new Error("API Key not found in environment variables.");
  }
  return new GoogleGenAI({ apiKey: process.env.API_KEY });
};

/**
 * Uses Gemini 2.5 Flash to detect the main subject and return a bounding box.
 */
export const getSmartCropCoordinates = async (
  imageBase64: string,
  originalWidth: number,
  originalHeight: number
): Promise<CropRect> => {
  try {
    const ai = getAIClient();
    
    // Clean base64 string if it contains metadata header
    const cleanBase64 = imageBase64.replace(/^data:image\/(png|jpeg|webp);base64,/, "");

    const response = await ai.models.generateContent({
      model: 'gemini-1.5-flash',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'image/jpeg', // Assuming conversion to jpeg for analysis or accepting source mime
              data: cleanBase64
            }
          },
          {
            text: "Analyze this image and identify the bounding box of the most prominent subject or face. Return the coordinates as percentages (0-100) of the total image dimensions."
          }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            ymin: { type: Type.NUMBER, description: "Top edge percentage 0-100" },
            xmin: { type: Type.NUMBER, description: "Left edge percentage 0-100" },
            ymax: { type: Type.NUMBER, description: "Bottom edge percentage 0-100" },
            xmax: { type: Type.NUMBER, description: "Right edge percentage 0-100" },
          },
          required: ["ymin", "xmin", "ymax", "xmax"]
        }
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response from AI");

    const data = JSON.parse(text);
    
    // Convert percentages to pixels
    const x = (data.xmin / 100) * originalWidth;
    const y = (data.ymin / 100) * originalHeight;
    const width = ((data.xmax - data.xmin) / 100) * originalWidth;
    const height = ((data.ymax - data.ymin) / 100) * originalHeight;

    return {
      x: Math.max(0, Math.floor(x)),
      y: Math.max(0, Math.floor(y)),
      width: Math.floor(width),
      height: Math.floor(height),
    };

  } catch (error) {
    console.error("Smart Crop Error:", error);
    throw error;
  }
};