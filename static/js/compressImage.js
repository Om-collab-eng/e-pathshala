/**
 * Automatic Browser-Side Image Compression for Librika
 * Compresses Student PFPs (~50 KB, 300px, WebP) and Book Covers / School Logos (~100 KB, 600px, WebP).
 */
(function (global) {
  function toWebpFile(blobOrFile, originalName) {
    const baseName = String(originalName || 'upload').replace(/\.[^/.]+$/, '');
    const webpName = `${baseName}.webp`;
    try {
      return new File([blobOrFile], webpName, { type: 'image/webp', lastModified: Date.now() });
    } catch (_) {
      return blobOrFile;
    }
  }

  async function compressLibraryImage(file, type = 'cover') {
    if (!file || !file.type || !file.type.startsWith('image/')) return file;
    // Skip tiny files (< 25 KB) already in webp
    if (file.type === 'image/webp' && file.size <= 25 * 1024) return file;

    const compressor = global.imageCompression;
    if (typeof compressor !== 'function') {
      console.warn('[compressLibraryImage] browser-image-compression not loaded, using original');
      return file;
    }

    const isPfp = String(type).toLowerCase() === 'pfp';
    const options = isPfp
      ? {
          maxSizeMB: 0.05,
          maxWidthOrHeight: 300,
          useWebWorker: true,
          fileType: 'image/webp',
          initialQuality: 0.82
        }
      : {
          maxSizeMB: 0.1,
          maxWidthOrHeight: 600,
          useWebWorker: true,
          fileType: 'image/webp',
          initialQuality: 0.84
        };

    try {
      const compressed = await compressor(file, options);
      return toWebpFile(compressed, file.name);
    } catch (err) {
      console.error('Image compression failed, using original:', err);
      return file;
    }
  }

  global.compressLibraryImage = compressLibraryImage;

  // Auto-compress image file inputs on change (book covers, school logos, etc.)
  if (typeof document !== 'undefined') {
    document.addEventListener('change', async function (evt) {
      const input = evt.target;
      if (!input || input.tagName !== 'INPUT' || input.type !== 'file') return;
      if (!input.files || !input.files[0]) return;
      const file = input.files[0];
      if (!file.type || !file.type.startsWith('image/')) return;
      // Skip if already processed or handled explicitly by uploadStudentPhoto/uploadUserProfilePicture
      if (input.dataset.compressedDone === '1' || input.id === 'studentPhotoUpload') return;
      if (input.getAttribute('onchange') && input.getAttribute('onchange').includes('uploadUserProfilePicture')) return;

      const isPfp = /photo|pfp|avatar|picture/i.test((input.name || '') + ' ' + (input.id || ''));
      const compressed = await compressLibraryImage(file, isPfp ? 'pfp' : 'cover');
      if (compressed && compressed !== file && typeof DataTransfer !== 'undefined') {
        try {
          const dt = new DataTransfer();
          dt.items.add(compressed);
          input.files = dt.files;
          input.dataset.compressedDone = '1';
        } catch (_) {}
      }
    }, true);
  }
})(window);
