export type FileFormat = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/bmp' | 'image/svg+xml' | 'application/pdf' | 'image/avif';

export enum ResizeMode {
  ORIGINAL = 'ORIGINAL',
  PIXELS = 'PIXELS',
  PERCENTAGE = 'PERCENTAGE',
  ASPECT_RATIO = 'ASPECT_RATIO',
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageSettings {
  rotate: number; // degrees
  flipH: boolean;
  flipV: boolean;
  crop: CropRect | null; // If null, full image
  quality: number; // 0-1
}

export interface ProcessedImage {
  id: string;
  originalFile: File;
  previewUrl: string;
  name: string;
  width: number;
  height: number;
  size: number;
  status: 'pending' | 'processing' | 'done' | 'error';
  settings: ImageSettings;
  error?: string;
}

export interface GlobalSettings {
  targetFormat: FileFormat;
  resizeMode: ResizeMode;
  resizeWidth: number;
  resizeHeight: number;
  resizePercentage: number;
  maintainAspectRatio: boolean;
  renamePrefix: string;
  renameSuffix: string;
  startNumber: number;
  maxFileSize: number; // in KB, 0 means no limit
}