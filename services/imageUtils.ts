import { ProcessedImage, GlobalSettings, ResizeMode, CropRect } from '../types';
import { jsPDF } from 'jspdf';

export const createPreviewUrl = (file: File): string => {
  return URL.createObjectURL(file);
};

export const revokePreviewUrl = (url: string) => {
  URL.revokeObjectURL(url);
};

export const loadImage = (src: string): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
};

export const processImage = async (
  image: ProcessedImage,
  globalSettings: GlobalSettings,
  index: number
): Promise<{ blob: Blob; extension: string; filename: string }> => {
  const imgElement = await loadImage(image.previewUrl);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx) throw new Error("Canvas context not supported");

  // 1. Apply Individual Edits (Crop, Rotate, Flip) FIRST to determine "Source" dimensions
  // If cropped, source is the crop rect. If not, source is full image.
  let srcX = 0, srcY = 0, srcW = imgElement.width, srcH = imgElement.height;

  if (image.settings.crop) {
    srcX = image.settings.crop.x;
    srcY = image.settings.crop.y;
    srcW = image.settings.crop.width;
    srcH = image.settings.crop.height;
  }

  // Handle Rotation dimensions swap
  const isRotated90 = image.settings.rotate % 180 !== 0;

  // We need to know the "logical" dimensions after rotation/crop but BEFORE global resize
  let logicalW = srcW;
  let logicalH = srcH;
  if (isRotated90) {
    logicalW = srcH;
    logicalH = srcW;
  }

  // 2. Calculate Final Dimensions based on Global Settings
  let finalWidth = logicalW;
  let finalHeight = logicalH;

  if (globalSettings.resizeMode === ResizeMode.PIXELS) {
    if (globalSettings.maintainAspectRatio) {
      if (globalSettings.resizeWidth > 0) {
        finalWidth = globalSettings.resizeWidth;
        finalHeight = (logicalH / logicalW) * finalWidth;
      } else if (globalSettings.resizeHeight > 0) {
        finalHeight = globalSettings.resizeHeight;
        finalWidth = (logicalW / logicalH) * finalHeight;
      }
    } else {
      if (globalSettings.resizeWidth > 0) finalWidth = globalSettings.resizeWidth;
      if (globalSettings.resizeHeight > 0) finalHeight = globalSettings.resizeHeight;
    }
  } else if (globalSettings.resizeMode === ResizeMode.PERCENTAGE) {
    const factor = globalSettings.resizePercentage / 100;
    finalWidth = logicalW * factor;
    finalHeight = logicalH * factor;
  }

  canvas.width = finalWidth;
  canvas.height = finalHeight;

  // 3. Draw to Canvas
  ctx.save();

  // Fill background (white for JPEG/PDF transparency handling, optional)
  if (globalSettings.targetFormat === 'image/jpeg' || globalSettings.targetFormat === 'application/pdf') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // Transformations
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((image.settings.rotate * Math.PI) / 180);
  ctx.scale(image.settings.flipH ? -1 : 1, image.settings.flipV ? -1 : 1);

  if (isRotated90) {
    // If rotated, we are drawing inside a box that is HxW.
    ctx.drawImage(
      imgElement,
      srcX, srcY, srcW, srcH,
      -finalHeight / 2, -finalWidth / 2, finalHeight, finalWidth
    );
  } else {
    ctx.drawImage(
      imgElement,
      srcX, srcY, srcW, srcH,
      -finalWidth / 2, -finalHeight / 2, finalWidth, finalHeight
    );
  }

  ctx.restore();

  // 4. Generate Output Logic (including filename generation)
  let filename = image.name.substring(0, image.name.lastIndexOf('.'));
  // Rename logic
  if (globalSettings.renamePrefix || globalSettings.renameSuffix || globalSettings.startNumber !== 1) {
    filename = `${globalSettings.renamePrefix}${globalSettings.startNumber > 0 ? (globalSettings.startNumber + index - 1) : ''}${globalSettings.renameSuffix || (globalSettings.renamePrefix ? '' : filename)}`;
  }

  // --- Optimization Loop ---

  const generateBlob = async (quality: number, scale: number): Promise<Blob | null> => {
    let workCanvas = canvas;

    // If we need to scale down during optimization (beyond initial global resize)
    if (scale < 1) {
      const w = Math.floor(canvas.width * scale);
      const h = Math.floor(canvas.height * scale);
      if (w < 1 || h < 1) return null; // Too small

      workCanvas = document.createElement('canvas');
      workCanvas.width = w;
      workCanvas.height = h;
      const tCtx = workCanvas.getContext('2d');
      if (tCtx) {
        // White background again for safety if jpeg
        if (globalSettings.targetFormat === 'image/jpeg' || globalSettings.targetFormat === 'application/pdf') {
          tCtx.fillStyle = '#FFFFFF';
          tCtx.fillRect(0, 0, w, h);
        }
        tCtx.drawImage(canvas, 0, 0, w, h);
      }
    }

    if (globalSettings.targetFormat === 'application/pdf') {
      const pdf = new jsPDF({
        orientation: workCanvas.width > workCanvas.height ? 'l' : 'p',
        unit: 'px',
        format: [workCanvas.width, workCanvas.height]
      });
      const imgData = workCanvas.toDataURL('image/jpeg', quality);
      pdf.addImage(imgData, 'JPEG', 0, 0, workCanvas.width, workCanvas.height);
      return pdf.output('blob');
    } else {
      return new Promise((resolve) => {
        workCanvas.toBlob((blob) => resolve(blob), globalSettings.targetFormat, quality);
      });
    }
  };

  let currentQuality = image.settings.quality;
  let currentScale = 1;
  let finalBlob: Blob | null = null;

  // Calculate max bytes if limit set
  const maxBytes = globalSettings.maxFileSize > 0 ? globalSettings.maxFileSize * 1024 : 0;

  let attempts = 0;
  const maxAttempts = 15; // Prevent infinite loops

  while (attempts < maxAttempts) {
    finalBlob = await generateBlob(currentQuality, currentScale);

    if (!finalBlob) break; // Error

    // If no limit or fits limit, we are done
    if (maxBytes === 0 || finalBlob.size <= maxBytes) {
      break;
    }

    // Optimization Strategy
    attempts++;

    // Formats that support quality setting
    const supportsQuality = ['image/jpeg', 'image/webp', 'image/avif'].includes(globalSettings.targetFormat);

    if (supportsQuality && currentQuality > 0.15) {
      // Reduce quality first
      currentQuality -= 0.15;
    } else {
      // If quality already low or not supported (PNG), reduce dimensions
      currentScale *= 0.85; // 15% reduction in dimensions
    }
  }

  // Fallback if loop failed to produce blob (unlikely)
  if (!finalBlob) {
    finalBlob = await generateBlob(image.settings.quality, 1);
  }

  if (!finalBlob) throw new Error("Failed to generate image blob");

  let ext = 'jpg';
  if (globalSettings.targetFormat === 'application/pdf') ext = 'pdf';
  else if (globalSettings.targetFormat.includes('png')) ext = 'png';
  else if (globalSettings.targetFormat.includes('webp')) ext = 'webp';
  else if (globalSettings.targetFormat.includes('bmp')) ext = 'bmp';
  else if (globalSettings.targetFormat.includes('avif')) ext = 'avif';
  else if (globalSettings.targetFormat.includes('svg')) ext = 'svg';

  return { blob: finalBlob, extension: ext, filename };
};