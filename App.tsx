import React, { useState, useCallback } from 'react';
import { FileFormat, GlobalSettings, ProcessedImage, ResizeMode } from './types';
import { processImage, createPreviewUrl, revokePreviewUrl } from './services/imageUtils';
import ImageEditor from './components/ImageEditor';
import { Upload, FileImage, Download, Settings, Image as ImageIcon, Trash2, Edit2, AlertCircle, CheckCircle2, Loader2, Gauge } from 'lucide-react';
import JSZip from 'jszip';
import saveAs from 'file-saver';
import { Toaster, toast } from 'sonner';

const App: React.FC = () => {
  const [images, setImages] = useState<ProcessedImage[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [globalSettings, setGlobalSettings] = useState<GlobalSettings>({
    targetFormat: 'image/jpeg',
    resizeMode: ResizeMode.ORIGINAL,
    resizeWidth: 1920,
    resizeHeight: 1080,
    resizePercentage: 50,
    maintainAspectRatio: true,
    renamePrefix: '',
    renameSuffix: '',
    startNumber: 1,
    maxFileSize: 0,
  });

  // --- Handlers ---

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newImages: ProcessedImage[] = [];
      for (let i = 0; i < e.target.files.length; i++) {
        const file = e.target.files[i];
        const previewUrl = createPreviewUrl(file);
        const img = new Image();
        img.src = previewUrl;
        await img.decode().catch(() => console.warn(`Could not decode image: ${file.name}`)); // Handle decode errors

        // If decode fails, img.width might be 0. We'll check in render or let it be.

        newImages.push({
          id: Math.random().toString(36).substr(2, 9),
          originalFile: file,
          previewUrl,
          name: file.name,
          width: img.width || 0,
          height: img.height || 0,
          size: file.size,
          status: 'pending',
          settings: {
            rotate: 0,
            flipH: false,
            flipV: false,
            crop: null,
            quality: 0.9,
          },
        });
      }
      setImages((prev) => [...prev, ...newImages]);
    }
  };

  const updateImageSettings = (id: string, newSettings: any) => {
    setImages((prev) =>
      prev.map((img) => (img.id === id ? { ...img, settings: { ...img.settings, ...newSettings } } : img))
    );
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const imgToRemove = prev.find(img => img.id === id);
      if (imgToRemove) {
        revokePreviewUrl(imgToRemove.previewUrl);
      }
      return prev.filter((img) => img.id !== id);
    });
  };

  const handleConvertAll = async () => {
    setIsProcessing(true);
    const updatedImages = [...images];

    try {
      if (updatedImages.length === 1) {
        // --- Single Image Mode ---
        const img = updatedImages[0];
        img.status = 'processing';
        setImages([...updatedImages]);

        try {
          const result = await processImage(img, globalSettings, 1);
          saveAs(result.blob, `${result.filename}.${result.extension}`);
          img.status = 'done';
        } catch (err) {
          console.error(err);
          img.status = 'error';
          img.error = "Processing failed";
        }
        setImages([...updatedImages]);
      } else {
        // --- Batch Mode (ZIP) ---
        const zip = new JSZip();
        let successCount = 0;

        // Process images sequentially
        for (let i = 0; i < updatedImages.length; i++) {
          const img = updatedImages[i];
          img.status = 'processing';
          setImages([...updatedImages]); // Update UI

          try {
            const result = await processImage(img, globalSettings, i + 1);
            zip.file(`${result.filename}.${result.extension}`, result.blob);
            img.status = 'done';
            successCount++;
          } catch (err) {
            console.error(err);
            img.status = 'error';
            img.error = "Processing failed";
          }
          setImages([...updatedImages]);
        }

        if (successCount > 0) {
          const zipBlob = await zip.generateAsync({ type: 'blob' });
          saveAs(zipBlob, 'converted_images.zip');
        }
      }

    } catch (error) {
      console.error("Batch Error", error);
      toast.error("An error occurred during processing.");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col md:flex-row text-slate-200 font-sans">
      <Toaster position="top-center" richColors />

      {/* Sidebar Settings */}
      <aside className="w-full md:w-80 bg-slate-900 border-b md:border-b-0 md:border-r border-slate-800 p-6 flex flex-col gap-6 overflow-y-auto h-auto md:h-screen sticky top-0 z-30">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 bg-gradient-to-br from-brand-500 to-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-brand-900/50">
            <ImageIcon className="text-white" size={24} />
          </div>
          <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">
            Prism
          </h1>
        </div>

        {/* Export Format */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-brand-500 uppercase tracking-widest flex items-center gap-2">
            <Settings size={14} /> Output Format
          </h3>
          <select
            value={globalSettings.targetFormat}
            onChange={(e) => setGlobalSettings({ ...globalSettings, targetFormat: e.target.value as FileFormat })}
            className="w-full bg-slate-800 border border-slate-700 text-slate-200 rounded-lg p-3 focus:ring-2 focus:ring-brand-500 outline-none transition"
          >
            <option value="image/jpeg">JPG (JPEG)</option>
            <option value="image/png">PNG</option>
            <option value="image/webp">WEBP</option>
            <option value="image/avif">AVIF</option>
            <option value="image/bmp">BMP</option>
            <option value="image/svg+xml">SVG (If source is SVG)</option>
            <option value="application/pdf">PDF (Document)</option>
          </select>
        </div>

        {/* Resizing */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-brand-500 uppercase tracking-widest">Resize Options</h3>
          <div className="flex bg-slate-800 p-1 rounded-lg mb-2">
            <button
              onClick={() => setGlobalSettings({ ...globalSettings, resizeMode: ResizeMode.ORIGINAL })}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition ${globalSettings.resizeMode === ResizeMode.ORIGINAL ? 'bg-brand-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}
            >Original</button>
            <button
              onClick={() => setGlobalSettings({ ...globalSettings, resizeMode: ResizeMode.PIXELS })}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition ${globalSettings.resizeMode === ResizeMode.PIXELS ? 'bg-brand-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}
            >Pixels</button>
            <button
              onClick={() => setGlobalSettings({ ...globalSettings, resizeMode: ResizeMode.PERCENTAGE })}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition ${globalSettings.resizeMode === ResizeMode.PERCENTAGE ? 'bg-brand-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}
            >Percent</button>
          </div>

          {globalSettings.resizeMode === ResizeMode.PIXELS && (
            <div className="grid grid-cols-2 gap-3 animate-in fade-in slide-in-from-top-2">
              <div>
                <label className="text-xs text-slate-500 mb-1 block">Width</label>
                <input type="number" className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm"
                  value={globalSettings.resizeWidth}
                  onChange={(e) => setGlobalSettings({ ...globalSettings, resizeWidth: parseInt(e.target.value) })}
                />
              </div>
              <div>
                <label className="text-xs text-slate-500 mb-1 block">Height</label>
                <input type="number" className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm"
                  value={globalSettings.resizeHeight}
                  onChange={(e) => setGlobalSettings({ ...globalSettings, resizeHeight: parseInt(e.target.value) })}
                />
              </div>
              <div className="col-span-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  id="aspect"
                  checked={globalSettings.maintainAspectRatio}
                  onChange={(e) => setGlobalSettings({ ...globalSettings, maintainAspectRatio: e.target.checked })}
                  className="rounded border-slate-700 bg-slate-800 text-brand-500 focus:ring-0"
                />
                <label htmlFor="aspect" className="text-sm text-slate-400">Maintain Aspect Ratio</label>
              </div>
            </div>
          )}

          {globalSettings.resizeMode === ResizeMode.PERCENTAGE && (
            <div className="animate-in fade-in slide-in-from-top-2">
              <div className="flex justify-between text-xs text-slate-500 mb-1">
                <span>Scale</span>
                <span>{globalSettings.resizePercentage}%</span>
              </div>
              <input
                type="range" min="1" max="200"
                value={globalSettings.resizePercentage}
                onChange={(e) => setGlobalSettings({ ...globalSettings, resizePercentage: parseInt(e.target.value) })}
                className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-brand-500"
              />
            </div>
          )}
        </div>

        {/* Max File Size */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-brand-500 uppercase tracking-widest flex items-center gap-2">
            <Gauge size={14} /> Size Limit
          </h3>
          <div className="flex items-center gap-2 bg-slate-800 border border-slate-700 rounded-lg p-2">
            <input
              type="number"
              min="0"
              placeholder="No Limit"
              value={globalSettings.maxFileSize === 0 ? '' : globalSettings.maxFileSize}
              onChange={(e) => setGlobalSettings({ ...globalSettings, maxFileSize: parseInt(e.target.value) || 0 })}
              className="bg-transparent w-full text-sm outline-none placeholder-slate-500"
            />
            <span className="text-xs font-bold text-slate-500 bg-slate-900 px-2 py-1 rounded">KB</span>
          </div>
          <p className="text-[10px] text-slate-500 leading-tight">
            Set a max file size in KB. Settings will be auto-adjusted to fit.
          </p>
        </div>

        {/* Renaming */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-brand-500 uppercase tracking-widest">Batch Rename</h3>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Prefix"
              className="bg-slate-800 border border-slate-700 rounded p-2 text-sm placeholder-slate-600 focus:border-brand-500 outline-none"
              value={globalSettings.renamePrefix}
              onChange={(e) => setGlobalSettings({ ...globalSettings, renamePrefix: e.target.value })}
            />
            <input
              type="text"
              placeholder="Suffix"
              className="bg-slate-800 border border-slate-700 rounded p-2 text-sm placeholder-slate-600 focus:border-brand-500 outline-none"
              value={globalSettings.renameSuffix}
              onChange={(e) => setGlobalSettings({ ...globalSettings, renameSuffix: e.target.value })}
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400 whitespace-nowrap">Start #</label>
            <input
              type="number"
              className="w-20 bg-slate-800 border border-slate-700 rounded p-2 text-sm focus:border-brand-500 outline-none"
              value={globalSettings.startNumber}
              onChange={(e) => setGlobalSettings({ ...globalSettings, startNumber: parseInt(e.target.value) })}
            />
          </div>
        </div>

        <div className="mt-auto">
          <button
            onClick={handleConvertAll}
            disabled={images.length === 0 || isProcessing}
            className="w-full py-4 bg-brand-600 hover:bg-brand-500 disabled:bg-slate-800 disabled:text-slate-600 text-white rounded-xl font-bold text-lg shadow-lg shadow-brand-900/20 transition flex items-center justify-center gap-2"
          >
            {isProcessing ? <Loader2 className="animate-spin" /> : <Download />}
            {isProcessing ? 'Converting...' : `Convert ${images.length > 0 ? images.length : ''} ${images.length === 1 ? 'Image' : 'Images'}`}
          </button>
        </div>
      </aside>

      {/* Main Area */}
      <main className="flex-1 p-6 md:p-12 overflow-y-auto">
        {/* Drop Zone */}
        <div className="mb-8">
          <label className="block w-full h-48 border-2 border-dashed border-slate-700 rounded-2xl hover:border-brand-500 hover:bg-slate-900/50 transition-all cursor-pointer group relative overflow-hidden">
            <input type="file" multiple accept="image/*,.heic,.tiff" onChange={handleFileUpload} className="hidden" />
            <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 group-hover:text-brand-400 transition-colors">
              <div className="w-16 h-16 bg-slate-800 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform duration-300">
                <Upload size={32} />
              </div>
              <p className="text-lg font-medium">Drop images here or click to upload</p>
              <p className="text-sm text-slate-600 mt-2">Supports JPG, PNG, WEBP, BMP, SVG</p>
            </div>
          </label>
        </div>

        {/* Image List */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
          {images.map((img) => (
            <div key={img.id} className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden group hover:border-brand-500/50 transition-all hover:shadow-xl hover:shadow-black/50 flex flex-col">
              <div className="relative h-48 bg-[url('https://www.transparenttextures.com/patterns/dark-matter.png')] bg-slate-950 flex items-center justify-center overflow-hidden">
                <img src={img.previewUrl} alt={img.name} className="w-full h-full object-contain" />

                {/* Overlay Actions */}
                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                  <button
                    onClick={() => setEditingId(img.id)}
                    className="p-2 bg-white text-slate-900 rounded-full hover:scale-110 transition" title="Edit">
                    <Edit2 size={20} />
                  </button>
                  <button
                    onClick={() => removeImage(img.id)}
                    className="p-2 bg-red-500 text-white rounded-full hover:scale-110 transition" title="Remove">
                    <Trash2 size={20} />
                  </button>
                </div>

                {/* Status Badge */}
                {img.status === 'done' && (
                  <div className="absolute top-2 right-2 bg-green-500 text-white p-1 rounded-full shadow-lg">
                    <CheckCircle2 size={16} />
                  </div>
                )}
                {img.status === 'processing' && (
                  <div className="absolute top-2 right-2 bg-blue-500 text-white p-1 rounded-full shadow-lg animate-spin">
                    <Loader2 size={16} />
                  </div>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col">
                <div className="flex justify-between items-start mb-2">
                  <h4 className="font-medium text-slate-200 truncate max-w-[80%]" title={img.name}>{img.name}</h4>
                  <span className="text-[10px] px-1.5 py-0.5 bg-slate-800 rounded text-slate-400 uppercase">{img.name.split('.').pop()}</span>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-500 mt-auto">
                  <div className="flex flex-col">
                    <span className="uppercase tracking-wider text-[10px] mb-0.5">Original</span>
                    <span>{img.width} x {img.height}</span>
                  </div>
                  <div className="h-6 w-px bg-slate-800"></div>
                  <div className="flex flex-col">
                    <span className="uppercase tracking-wider text-[10px] mb-0.5">Size</span>
                    <span>{(img.size / 1024 / 1024).toFixed(2)} MB</span>
                  </div>
                </div>
                {img.settings.crop && (
                  <div className="mt-3 pt-3 border-t border-slate-800 text-xs text-brand-400 flex items-center gap-1">
                    <AlertCircle size={12} />
                    <span>Custom Crop Applied</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {images.length === 0 && (
          <div className="text-center text-slate-700 mt-20">
            <FileImage size={64} className="mx-auto mb-4 opacity-20" />
            <p>No images added yet.</p>
          </div>
        )}

      </main>

      {/* Editor Modal */}
      {editingId && (
        <ImageEditor
          image={images.find(i => i.id === editingId)!}
          onClose={() => setEditingId(null)}
          onSave={updateImageSettings}
        />
      )}

    </div>
  );
};

export default App;