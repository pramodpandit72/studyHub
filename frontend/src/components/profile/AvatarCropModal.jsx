import { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Upload,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  Trash2,
  Check,
  Move,
  ImagePlus,
} from 'lucide-react';
import { ButtonLoader } from '../common/Loader';

const MAX_SOURCE_BYTES = 5 * 1024 * 1024; // 5 MB source upload cap
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp']);
const ALLOWED_EXT_REGEX = /\.(jpe?g|png|webp)$/i;
const PREVIEW_SIZE = 240; // px square crop window
const OUTPUT_SIZE = 320; // px final saved square image
const MAX_DATA_URL_LENGTH = 150000; // comfortably inside backend 180k & JSON 200kb limits

const isSupportedImageFile = (file) => {
  if (!file) return false;
  if (file.type && ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) return true;
  if (!file.type && file.name && ALLOWED_EXT_REGEX.test(file.name)) return true;
  return false;
};

const exportCroppedDataUrl = (img, { zoom, panX, panY, rotation }) => {
  const canvas = document.createElement('canvas');
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const drawSubject = (targetCtx, size, withOpaqueBackdrop) => {
    targetCtx.clearRect(0, 0, size, size);
    if (withOpaqueBackdrop) {
      targetCtx.fillStyle = '#ffffff';
      targetCtx.fillRect(0, 0, size, size);
    }

    const scaleToFit = Math.max(PREVIEW_SIZE / img.naturalWidth, PREVIEW_SIZE / img.naturalHeight);
    const ratio = size / PREVIEW_SIZE;

    targetCtx.save();
    targetCtx.translate(size / 2 + panX * ratio, size / 2 + panY * ratio);
    targetCtx.rotate((rotation * Math.PI) / 180);
    const drawScale = scaleToFit * zoom * ratio;
    targetCtx.drawImage(
      img,
      (-img.naturalWidth * drawScale) / 2,
      (-img.naturalHeight * drawScale) / 2,
      img.naturalWidth * drawScale,
      img.naturalHeight * drawScale
    );
    targetCtx.restore();
  };

  // Prefer WebP (preserves transparency & tiny payload), fall back to JPEG with white backdrop.
  const attempts = [
    { mime: 'image/webp', backdrop: false, qualities: [0.84, 0.72, 0.58, 0.45] },
    { mime: 'image/jpeg', backdrop: true, qualities: [0.82, 0.7, 0.56, 0.42] },
  ];

  for (const { mime, backdrop, qualities } of attempts) {
    drawSubject(ctx, OUTPUT_SIZE, backdrop);
    for (const q of qualities) {
      const url = canvas.toDataURL(mime, q);
      if (url.startsWith(`data:${mime};base64,`) && url.length <= MAX_DATA_URL_LENGTH) {
        return { dataUrl: url, mime, approxBytes: Math.round((url.length * 3) / 4) };
      }
    }
  }

  // Guaranteed-small 224px JPEG fallback for very busy photos
  const small = document.createElement('canvas');
  small.width = 224;
  small.height = 224;
  const sCtx = small.getContext('2d');
  if (!sCtx) throw new Error('Canvas unavailable');
  drawSubject(sCtx, 224, true);
  const url = small.toDataURL('image/jpeg', 0.6);
  if (!url.startsWith('data:image/jpeg;base64,')) {
    throw new Error('Could not encode image');
  }
  return { dataUrl: url, mime: 'image/jpeg', approxBytes: Math.round((url.length * 3) / 4) };
};

export const AvatarCropModal = ({
  isOpen,
  currentAvatar,
  userName,
  onClose,
  onSave,
  onRemove,
  saving = false,
}) => {
  const fileInputRef = useRef(null);
  const imgRef = useRef(null);
  const blobUrlRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const [sourceUrl, setSourceUrl] = useState(null);
  const [imgMeta, setImgMeta] = useState(null); // { w, h }
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [localError, setLocalError] = useState('');

  const revokeActiveBlob = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => revokeActiveBlob, [revokeActiveBlob]);

  // Reset modal state when closed
  useEffect(() => {
    if (!isOpen) {
      revokeActiveBlob();
      setSourceUrl(null);
      setImgMeta(null);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setRotation(0);
      setLocalError('');
      setIsDraggingFile(false);
    }
  }, [isOpen, revokeActiveBlob]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, saving]);

  const clampPan = useCallback(
    (nextX, nextY, nextZoom = zoom, nextRot = rotation, meta = imgMeta) => {
      if (!meta) return { x: 0, y: 0 };
      const isSwapped = Math.abs(nextRot % 180) === 90;
      const baseScale = Math.max(PREVIEW_SIZE / meta.w, PREVIEW_SIZE / meta.h);
      const dispW = (isSwapped ? meta.h : meta.w) * baseScale * nextZoom;
      const dispH = (isSwapped ? meta.w : meta.h) * baseScale * nextZoom;
      const maxX = Math.max(0, (dispW - PREVIEW_SIZE) / 2);
      const maxY = Math.max(0, (dispH - PREVIEW_SIZE) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    [zoom, rotation, imgMeta]
  );

  const loadSelectedFile = useCallback((file) => {
    setLocalError('');
    if (!file) return;
    if (!isSupportedImageFile(file)) {
      setLocalError('Please choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      setLocalError('Image must be 5 MB or smaller.');
      return;
    }

    revokeActiveBlob();
    const blobUrl = URL.createObjectURL(file);
    blobUrlRef.current = blobUrl;
    setSourceUrl(blobUrl);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
    setImgMeta(null);
  }, [revokeActiveBlob]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) loadSelectedFile(file);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadSelectedFile(file);
  };

  const handleImageLoad = (e) => {
    const el = e.currentTarget;
    if (!el.naturalWidth || !el.naturalHeight) {
      setLocalError('Could not decode this image file. Please try another photo.');
      return;
    }
    setImgMeta({ w: el.naturalWidth, h: el.naturalHeight });
    setPan({ x: 0, y: 0 });
  };

  const handleImageError = () => {
    setLocalError('Failed to preview this image. Please choose a valid JPG, PNG, or WebP photo.');
    revokeActiveBlob();
    setSourceUrl(null);
    setImgMeta(null);
  };

  const handlePointerDown = (e) => {
    if (!imgMeta || saving) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    setIsPanning(true);
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan(clampPan(dragRef.current.origX + dx, dragRef.current.origY + dy));
  };

  const handlePointerUp = (e) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsPanning(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleZoomChange = (val) => {
    const nextZoom = Math.max(1, Math.min(3, val));
    setZoom(nextZoom);
    setPan((prev) => clampPan(prev.x, prev.y, nextZoom, rotation, imgMeta));
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    setPan((prev) => clampPan(prev.x, prev.y, zoom, nextRot, imgMeta));
  };

  const handleResetFraming = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
  };

  const handleSaveClick = async () => {
    if (!imgRef.current || !imgMeta || saving) return;
    setLocalError('');
    try {
      const { dataUrl } = exportCroppedDataUrl(imgRef.current, {
        zoom,
        panX: pan.x,
        panY: pan.y,
        rotation,
      });
      await onSave(dataUrl);
    } catch (err) {
      setLocalError(
        err?.response?.data?.message ||
          err?.message ||
          'Could not save this photo. Please try again.'
      );
    }
  };

  const handleRemoveClick = async () => {
    if (saving) return;
    setLocalError('');
    try {
      await onRemove();
    } catch (err) {
      setLocalError(
        err?.response?.data?.message ||
          err?.message ||
          'Could not remove profile photo. Please try again.'
      );
    }
  };

  if (!isOpen) return null;

  const baseScale = imgMeta
    ? Math.max(PREVIEW_SIZE / imgMeta.w, PREVIEW_SIZE / imgMeta.h)
    : 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-modal-title"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1c1c1c] border border-border-color shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border-color">
          <div>
            <h2 id="avatar-modal-title" className="text-base font-bold text-text-primary">
              Profile Photo
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Upload, drag to reposition, rotate, and zoom for a crisp avatar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close photo dialog"
            className="p-1.5 rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {localError && (
            <div className="error-box text-xs" role="alert">
              <span>{localError}</span>
            </div>
          )}

          {!sourceUrl ? (
            /* Upload Drop Zone + Current Preview */
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-xl border-2 border-dashed p-7 text-center cursor-pointer transition-colors ${
                isDraggingFile
                  ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-border-color hover:border-emerald-500 bg-surface-50 dark:bg-surface-800/40'
              }`}
            >
              {currentAvatar ? (
                <img
                  src={currentAvatar}
                  alt={userName || 'Current avatar'}
                  className="w-24 h-24 rounded-full object-cover mx-auto mb-3 border-4 border-white dark:border-surface-800 shadow-md"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto mb-3">
                  <ImagePlus size={28} />
                </div>
              )}

              <p className="text-sm font-semibold text-text-primary">
                {currentAvatar ? 'Click or drop to replace photo' : 'Click to upload or drag & drop'}
              </p>
              <p className="text-xs text-text-secondary mt-1">
                JPG, PNG, or WebP • Max 5 MB • Auto-optimized for fast loading
              </p>
            </div>
          ) : (
            /* Interactive Circular Crop Area */
            <div className="space-y-4">
              <div className="flex justify-center">
                <div
                  className={`relative rounded-full overflow-hidden border-4 border-emerald-600/80 shadow-lg bg-surface-100 dark:bg-surface-900 touch-none select-none ${
                    isPanning ? 'cursor-grabbing' : 'cursor-grab'
                  }`}
                  style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                >
                  <img
                    ref={imgRef}
                    src={sourceUrl}
                    alt="Crop preview"
                    onLoad={handleImageLoad}
                    onError={handleImageError}
                    draggable={false}
                    style={{
                      position: 'absolute',
                      left: '50%',
                      top: '50%',
                      maxWidth: 'none',
                      maxHeight: 'none',
                      width: imgMeta ? imgMeta.w * baseScale : 'auto',
                      height: imgMeta ? imgMeta.h * baseScale : 'auto',
                      transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) rotate(${rotation}deg) scale(${zoom})`,
                      transformOrigin: 'center center',
                    }}
                  />
                  <div className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-white/30" />
                </div>
              </div>

              <p className="text-[11px] text-text-secondary flex items-center justify-center gap-1.5">
                <Move size={12} className="text-emerald-700 dark:text-emerald-400" />
                <span>Drag image to reposition</span>
              </p>

              {/* Zoom + Rotate + Reset Controls */}
              <div className="flex items-center gap-2.5 px-1">
                <button
                  type="button"
                  onClick={() => handleZoomChange(zoom - 0.15)}
                  disabled={saving}
                  className="p-1.5 rounded-lg border border-border-color text-text-secondary hover:text-text-primary hover:bg-surface-100 dark:hover:bg-surface-800 cursor-pointer disabled:opacity-50"
                  aria-label="Zoom out"
                >
                  <ZoomOut size={15} />
                </button>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.01}
                  value={zoom}
                  disabled={saving}
                  onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                  className="flex-1 accent-emerald-700 cursor-pointer"
                  aria-label="Zoom level"
                />
                <button
                  type="button"
                  onClick={() => handleZoomChange(zoom + 0.15)}
                  disabled={saving}
                  className="p-1.5 rounded-lg border border-border-color text-text-secondary hover:text-text-primary hover:bg-surface-100 dark:hover:bg-surface-800 cursor-pointer disabled:opacity-50"
                  aria-label="Zoom in"
                >
                  <ZoomIn size={15} />
                </button>
                <button
                  type="button"
                  onClick={handleRotate}
                  disabled={saving}
                  className="p-1.5 rounded-lg border border-border-color text-text-secondary hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-surface-100 dark:hover:bg-surface-800 cursor-pointer disabled:opacity-50"
                  title="Rotate 90°"
                  aria-label="Rotate 90 degrees"
                >
                  <RotateCw size={15} />
                </button>
                <button
                  type="button"
                  onClick={handleResetFraming}
                  disabled={saving}
                  className="p-1.5 rounded-lg border border-border-color text-text-secondary hover:text-text-primary hover:bg-surface-100 dark:hover:bg-surface-800 cursor-pointer disabled:opacity-50"
                  title="Reset framing"
                  aria-label="Reset framing"
                >
                  <RotateCcw size={15} />
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-text-secondary px-1">
                <span>
                  Zoom: {Math.round(zoom * 100)}% • Rotation: {rotation}°
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={saving}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer disabled:opacity-50"
                >
                  <Upload size={12} />
                  <span>Change image</span>
                </button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-surface-50 dark:bg-surface-800/40 border-t border-border-color flex items-center justify-between gap-2">
          <div>
            {currentAvatar && (
              <button
                type="button"
                onClick={handleRemoveClick}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 size={14} />
                <span>Remove</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="btn btn-secondary btn-sm"
            >
              Cancel
            </button>
            {sourceUrl ? (
              <button
                type="button"
                onClick={handleSaveClick}
                disabled={saving || !imgMeta}
                className="btn btn-primary btn-sm flex items-center gap-1.5"
              >
                {saving ? (
                  <ButtonLoader />
                ) : (
                  <>
                    <Check size={14} />
                    <span>Save Photo</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={saving}
                className="btn btn-primary btn-sm flex items-center gap-1.5"
              >
                <Upload size={14} />
                <span>Choose Photo</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
