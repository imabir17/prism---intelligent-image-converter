import React, { useState, useRef, useEffect } from 'react';
import { ProcessedImage, CropRect } from '../types';
import { X, RotateCw, FlipHorizontal, FlipVertical, Check, Sparkles } from 'lucide-react';
import { getSmartCropCoordinates } from '../services/geminiService';
import { toast } from 'sonner';

interface ImageEditorProps {
  image: ProcessedImage;
  onSave: (id: string, settings: any) => void;
  onClose: () => void;
}

const ImageEditor: React.FC<ImageEditorProps> = ({ image, onSave, onClose }) => {
  const [rotate, setRotate] = useState(image.settings.rotate);
  const [flipH, setFlipH] = useState(image.settings.flipH);
  const [flipV, setFlipV] = useState(image.settings.flipV);
  const [quality, setQuality] = useState(image.settings.quality);
  const [crop, setCrop] = useState<CropRect | null>(image.settings.crop);
  const [isThinking, setIsThinking] = useState(false);

  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Selection state for manual crop
  const [isDragging, setIsDragging] = useState(false);
  const [selection, setSelection] = useState<CropRect | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number, y: number } | null>(null);

  // Initialize selection if crop exists
  useEffect(() => {
    if (crop) {
      setSelection(crop);
    }
  }, [crop]);

  const handleSmartCrop = async () => {
    if (!imgRef.current) return;
    setIsThinking(true);
    try {
      // Get base64 from previewUrl (which might be blob url, need to fetch)
      const response = await fetch(image.previewUrl);
      const blob = await response.blob();
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = async () => {
        const base64 = reader.result as string;
        const coords = await getSmartCropCoordinates(base64, image.width, image.height);
        setCrop(coords);
        setSelection(coords);
        setIsThinking(false);
      };
    } catch (error) {
      console.error(error);
      toast.error("Failed to detect subject. Please check your API Key or try again.");
      setIsThinking(false);
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!containerRef.current || !imgRef.current) return;
    const rect = imgRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (x >= 0 && x <= rect.width && y >= 0 && y <= rect.height) {
      setIsDragging(true);
      setDragStart({ x, y });
      setSelection({
        x: (x / rect.width) * image.width,
        y: (y / rect.height) * image.height,
        width: 0,
        height: 0
      });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !dragStart || !imgRef.current) return;
    const rect = imgRef.current.getBoundingClientRect();
    const currentX = Math.min(Math.max(0, e.clientX - rect.left), rect.width);
    const currentY = Math.min(Math.max(0, e.clientY - rect.top), rect.height);

    // Calculate normalized coordinates relative to actual image size
    const scaleX = image.width / rect.width;
    const scaleY = image.height / rect.height;

    const startXReal = (dragStart.x / rect.width) * image.width;
    const startYReal = (dragStart.y / rect.height) * image.height;
    const currXReal = (currentX / rect.width) * image.width;
    const currYReal = (currentY / rect.height) * image.height;

    const x = Math.min(startXReal, currXReal);
    const y = Math.min(startYReal, currYReal);
    const width = Math.abs(currXReal - startXReal);
    const height = Math.abs(currYReal - startYReal);

    setSelection({ x, y, width, height });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    if (selection && (selection.width < 10 || selection.height < 10)) {
      setSelection(null);
      setCrop(null);
    } else {
      setCrop(selection);
    }
  };

  const handleSave = () => {
    onSave(image.id, { rotate, flipH, flipV, quality, crop });
    onClose();
  };

  // Render overlay for crop
  const renderOverlay = () => {
    if (!selection || !imgRef.current) return null;
    const rect = imgRef.current.getBoundingClientRect();
    const scaleX = rect.width / image.width;
    const scaleY = rect.height / image.height;

    const style = {
      left: selection.x * scaleX,
      top: selection.y * scaleY,
      width: selection.width * scaleX,
      height: selection.height * scaleY
    };

    return (
      <div className="absolute border-2 border-brand-500 bg-brand-500/20 pointer-events-none" style={style}></div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4">
      <div className="bg-slate-900 w-full max-w-5xl h-[90vh] rounded-2xl border border-slate-800 flex flex-col shadow-2xl overflow-hidden">

        {/* Header */}
        <div className="flex justify-between items-center p-4 border-b border-slate-800">
          <h2 className="text-xl font-bold text-white">Edit Image</h2>
          <div className="flex gap-2">
            <button onClick={onClose} className="p-2 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition">
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 flex overflow-hidden">
          {/* Canvas Area */}
          <div
            className="flex-1 bg-[url('https://www.transparenttextures.com/patterns/dark-matter.png')] bg-slate-950 relative flex items-center justify-center overflow-hidden select-none"
            ref={containerRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            <div className="relative" style={{
              transform: `rotate(${rotate}deg) scaleX(${flipH ? -1 : 1}) scaleY(${flipV ? -1 : 1})`,
              transition: 'transform 0.3s ease'
            }}>
              <img
                ref={imgRef}
                src={image.previewUrl}
                alt="Editing"
                className="max-w-full max-h-[70vh] object-contain shadow-2xl"
                draggable={false}
              />
              {/* We only show overlay if not rotated/flipped for simplicity in this demo, or handle inverse transform */}
              {/* For this MVP, we disable crop visualization during rotate for UX simplicity */}
              {rotate === 0 && !flipH && !flipV && renderOverlay()}
            </div>

            {isThinking && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50 z-20">
                <div className="animate-pulse flex flex-col items-center text-brand-400">
                  <Sparkles className="animate-spin mb-2" size={32} />
                  <span className="font-semibold">AI Analyzing...</span>
                </div>
              </div>
            )}
          </div>

          {/* Controls Sidebar */}
          <div className="w-80 bg-slate-900 border-l border-slate-800 p-6 flex flex-col gap-6 overflow-y-auto">

            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Transform</h3>
              <div className="grid grid-cols-3 gap-2">
                <button onClick={() => setRotate(r => (r + 90) % 360)} className="p-3 bg-slate-800 hover:bg-slate-700 rounded-lg flex flex-col items-center gap-1 transition">
                  <RotateCw size={18} />
                  <span className="text-xs">Rotate</span>
                </button>
                <button onClick={() => setFlipH(v => !v)} className={`p-3 rounded-lg flex flex-col items-center gap-1 transition ${flipH ? 'bg-brand-600 text-white' : 'bg-slate-800 hover:bg-slate-700'}`}>
                  <FlipHorizontal size={18} />
                  <span className="text-xs">Flip H</span>
                </button>
                <button onClick={() => setFlipV(v => !v)} className={`p-3 rounded-lg flex flex-col items-center gap-1 transition ${flipV ? 'bg-brand-600 text-white' : 'bg-slate-800 hover:bg-slate-700'}`}>
                  <FlipVertical size={18} />
                  <span className="text-xs">Flip V</span>
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Cropping</h3>
              <button
                onClick={handleSmartCrop}
                disabled={isThinking}
                className="w-full py-3 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 rounded-lg flex items-center justify-center gap-2 font-medium text-white shadow-lg shadow-indigo-900/20 transition disabled:opacity-50"
              >
                <Sparkles size={16} />
                Auto Smart Crop (AI)
              </button>
              <p className="text-xs text-slate-500">
                Draw a box on the image to crop manually, or use AI to detect the subject.
              </p>
              {crop && (
                <button onClick={() => { setCrop(null); setSelection(null); }} className="w-full py-2 text-sm text-red-400 hover:bg-red-950/30 rounded transition">
                  Reset Crop
                </button>
              )}
            </div>

            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Compression</h3>
              <div>
                <div className="flex justify-between text-xs mb-2">
                  <span>Quality</span>
                  <span>{Math.round(quality * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  value={quality}
                  onChange={(e) => setQuality(parseFloat(e.target.value))}
                  className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-brand-500"
                />
              </div>
            </div>

            <div className="mt-auto pt-6 border-t border-slate-800">
              <button onClick={handleSave} className="w-full py-3 bg-brand-600 hover:bg-brand-500 text-white rounded-lg font-bold flex items-center justify-center gap-2 transition">
                <Check size={20} />
                Apply Changes
              </button>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
};

export default ImageEditor;