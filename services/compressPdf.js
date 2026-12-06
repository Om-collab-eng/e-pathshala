const fs = require('fs/promises');
const path = require('path');
const { PDFDocument } = require('pdf-lib');

/**
 * Compress an uploaded E-Book / Study PDF on the backend.
 * Uses Ghostscript (`compress-pdf`, 150 DPI 'ebook' preset) when available,
 * and falls back to pure-JS `pdf-lib` object-stream optimization.
 */
async function compressEbookPdf(inputPath, outputPath = inputPath) {
  if (!inputPath) return inputPath;
  const ext = path.extname(inputPath).toLowerCase();
  if (ext !== '.pdf') return inputPath;

  let origSize = 0;
  try {
    const st = await fs.stat(inputPath);
    origSize = st.size;
  } catch (_) {
    return inputPath;
  }

  // 1. Try Ghostscript via compress-pdf ('ebook' = 150 DPI)
  try {
    const { compress } = require('compress-pdf');
    const gsBuf = await compress(inputPath, { resolution: 'ebook' });
    if (gsBuf && gsBuf.length > 0 && gsBuf.length < origSize) {
      await fs.writeFile(outputPath, gsBuf);
      console.log(`[PDF-COMPRESS][GS] ${path.basename(inputPath)}: ${(origSize / 1024).toFixed(1)}KB -> ${(gsBuf.length / 1024).toFixed(1)}KB`);
      return outputPath;
    }
  } catch (gsErr) {
    // Ghostscript not installed or failed; fall back to pdf-lib
    console.warn('[PDF-COMPRESS] Ghostscript unavailable, falling back to pdf-lib:', gsErr.message);
  }

  // 2. Fallback: pure-JS pdf-lib stream compression
  try {
    const rawBuf = await fs.readFile(inputPath);
    const pdfDoc = await PDFDocument.load(rawBuf, { ignoreEncryption: true });
    const outBytes = await pdfDoc.save({ useObjectStreams: true, addDefaultPage: false });
    if (outBytes && outBytes.length > 0 && outBytes.length < origSize) {
      await fs.writeFile(outputPath, Buffer.from(outBytes));
      console.log(`[PDF-COMPRESS][pdf-lib] ${path.basename(inputPath)}: ${(origSize / 1024).toFixed(1)}KB -> ${(outBytes.length / 1024).toFixed(1)}KB`);
    }
  } catch (libErr) {
    console.warn('[PDF-COMPRESS] pdf-lib skipped:', libErr.message);
  }

  return outputPath;
}

module.exports = { compressEbookPdf };
