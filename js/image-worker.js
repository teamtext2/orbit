/**
 * Spac2 Orbit — Background Image Compression Worker
 * Compresses images off the main thread to <= 200 KB using OffscreenCanvas.
 */
self.onmessage = async (e) => {
  const { id, file, maxBytes = 200 * 1024, maxDim = 1600 } = e.data;
  try {
    if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
      self.postMessage({ id, fallback: true });
      return;
    }

    const bitmap = await createImageBitmap(file);
    let width = bitmap.width;
    let height = bitmap.height;

    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    let blob = null;
    for (let scalePass = 0; scalePass < 4; scalePass++) {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0, width, height);

      for (const quality of [0.85, 0.72, 0.6, 0.48, 0.36]) {
        blob = await canvas.convertToBlob({ type: 'image/webp', quality });
        if (blob.size <= maxBytes) break;
      }

      if (blob && blob.size <= maxBytes) break;
      width = Math.max(320, Math.round(width * 0.78));
      height = Math.max(320, Math.round(height * 0.78));
    }

    bitmap.close();
    self.postMessage({ id, blob });
  } catch (err) {
    self.postMessage({ id, error: err.message || 'Compression failed' });
  }
};
