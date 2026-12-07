/**
 * services/bookMetadataService.js
 * Comprehensive book metadata fetcher with Google Books API + OpenLibrary fallback,
 * duplicate detection, and acquisition record matching.
 */
const axios = require('axios');
const https = require('https');
const { query } = require('../db');

const httpsAgent = new https.Agent({ rejectUnauthorized: false });

async function fetchJson(url, timeoutMs = 5000) {
  try {
    const res = await axios.get(url, {
      headers: { 'User-Agent': 'Librika-LMS/2.0' },
      httpsAgent,
      timeout: timeoutMs
    });
    return res.data;
  } catch (err) {
    return null;
  }
}

async function fetchJsonDetailed(url, timeoutMs = 5000) {
  const t0 = Date.now();
  try {
    const res = await axios.get(url, {
      headers: { 'User-Agent': 'Librika-LMS/2.0' },
      httpsAgent,
      timeout: timeoutMs
    });
    return {
      success: true,
      status: res.status,
      statusText: res.statusText,
      durationMs: Date.now() - t0,
      data: res.data
    };
  } catch (err) {
    return {
      success: false,
      status: (err.response && err.response.status) || 0,
      statusText: (err.response && err.response.statusText) || err.message,
      durationMs: Date.now() - t0,
      error: err.message,
      data: null
    };
  }
}

function cleanIsbn(str) {
  const raw = String(str || '').trim();
  // Support printed ISBN formats like "ISBN-99123456", "ISBN: 978-...", "ISBN-13 978..."
  const stripped = raw.replace(/^isbn[-\s:]*(?:10|13)?[-\s:]*/i, '');
  const digits = stripped.replace(/[^0-9X]/gi, '').trim();
  return digits;
}

/**
 * Extract printed ISBN text (including non-barcode formats like ISBN-99xxxxxx)
 */
function extractPrintedIsbn(str) {
  const raw = String(str || '').trim();
  const match = raw.match(/\bISBN[-\s:]*(?:10|13)?[-\s:]*([0-9][0-9\-X\s]{5,20})/i);
  if (match && match[1]) {
    const cleaned = match[1].replace(/[^0-9X]/gi, '').toUpperCase();
    if (cleaned.length >= 6) return cleaned;
  }
  const pure = cleanIsbn(raw);
  if (/^99\d{4,}$/.test(pure) || pure.length === 10 || pure.length === 13) {
    return pure;
  }
  return '';
}

/**
 * Lookup metadata from Google Books and OpenLibrary
 */
const _metaCache = new Map();

async function fetchBookMetadata(searchQuery) {
  const q = String(searchQuery || '').trim();
  if (!q) return null;

  const cacheKey = q.toLowerCase();
  if (_metaCache.has(cacheKey)) {
    return _metaCache.get(cacheKey);
  }

  const printedIsbn = extractPrintedIsbn(q);
  const isbn = printedIsbn || cleanIsbn(q);
  const isLikelyIsbn = (isbn.length === 10 || isbn.length === 13 || /^99\d{4,}$/.test(isbn));

  let result = null;

  // 1. Google Books API Lookup (Primary)
  try {
    const apiKeyParam = process.env.GOOGLE_BOOKS_API_KEY ? `&key=${encodeURIComponent(process.env.GOOGLE_BOOKS_API_KEY)}` : '';
    const googleQuery = isLikelyIsbn ? `isbn:${isbn}` : encodeURIComponent(q);
    let googleUrl = `https://www.googleapis.com/books/v1/volumes?q=${googleQuery}&maxResults=1${apiKeyParam}`;
    let googleData = await fetchJson(googleUrl);

    if ((!googleData || !googleData.items || googleData.items.length === 0) && isLikelyIsbn) {
      googleUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(isbn)}&maxResults=1${apiKeyParam}`;
      googleData = await fetchJson(googleUrl);
    }

    if (googleData && googleData.items && googleData.items.length > 0) {
      const vol = googleData.items[0].volumeInfo || {};
      const img = vol.imageLinks || {};
      const coverUrl = (img.thumbnail || img.smallThumbnail || '').replace(/^http:\/\//i, 'https://');
      
      const identifiers = vol.industryIdentifiers || [];
      const foundIsbnObj = identifiers.find(i => i.type.includes('13')) || identifiers[0];
      const bookIsbn = foundIsbnObj ? foundIsbnObj.identifier : (isLikelyIsbn ? isbn : '');

      result = {
        title: vol.title || '',
        author: (vol.authors && vol.authors.length) ? vol.authors.join(', ') : '',
        publisher: vol.publisher || '',
        published_year: vol.publishedDate ? vol.publishedDate.substring(0, 4) : '',
        description: vol.description ? vol.description.substring(0, 400) + '...' : '',
        category: (vol.categories && vol.categories.length) ? vol.categories[0] : 'General',
        isbn: bookIsbn || isbn,
        cover_url: coverUrl,
        page_count: vol.pageCount || 0,
        source: 'Google Books'
      };
    }
  } catch (err) {
    console.warn('[METADATA] Google Books error:', err.message);
  }

  // 2. OpenLibrary Fallback if Google Books returned nothing
  if (!result && isLikelyIsbn) {
    try {
      const olUrl = `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&jscmd=data&format=json`;
      const olData = await fetchJson(olUrl);
      const key = `ISBN:${isbn}`;
      if (olData && olData[key]) {
        const b = olData[key];
        const cover = b.cover ? (b.cover.large || b.cover.medium || b.cover.small || '') : '';
        const authors = (b.authors || []).map(a => a.name).join(', ');
        result = {
          title: b.title || '',
          author: authors || '',
          publisher: (b.publishers && b.publishers.length) ? b.publishers[0].name : '',
          published_year: b.publish_date ? b.publish_date.slice(-4) : '',
          description: typeof b.notes === 'string' ? b.notes : '',
          category: (b.subjects && b.subjects.length) ? b.subjects[0].name : 'General',
          isbn: isbn,
          cover_url: cover,
          page_count: b.number_of_pages || 0,
          source: 'OpenLibrary'
        };
      }
    } catch (err) {
      console.warn('[METADATA] OpenLibrary error:', err.message);
    }
  }

  // 2.5. Bookswagon Direct ISBN Lookup (fast, works cleanly from production server IPs for Indian & international ISBNs)
  if (!result && isLikelyIsbn) {
    try {
      const bwHtml = await new Promise((resolve) => {
        const req = https.get(`https://www.bookswagon.com/search-books/${encodeURIComponent(isbn)}`, {
          timeout: 5500,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9'
          }
        }, (res) => {
          if (res.statusCode !== 200) { res.resume(); return resolve(''); }
          let data = '';
          res.on('data', (c) => { data += c; });
          res.on('end', () => resolve(data));
        });
        req.on('error', () => resolve(''));
        req.on('timeout', () => { req.destroy(); resolve(''); });
      });

      const idx = bwHtml.indexOf('initialBooks');
      if (idx !== -1) {
        // Extract JSON array following initialBooks": or initialBooks\":
        const slice = bwHtml.slice(idx);
        const arrMatch = slice.match(/initialBooks\\?":\s*(\[\{[\s\S]*?\}\])/);
        if (arrMatch) {
          let jsonText = arrMatch[1];
          if (jsonText.includes('\\"')) {
            jsonText = jsonText.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
          }
          const items = JSON.parse(jsonText);
          const item = Array.isArray(items) && items.find(b => b && b.product_Title);
          if (item) {
            const matchedIsbn = cleanIsbn(item.iSBN13 || isbn) || isbn;
            let publisher = '';
            let description = '';
            let coverUrl = item.image_Location && /^https?:\/\//i.test(item.image_Location) ? item.image_Location : '';
            let pubYear = '';
            let pageCount = 0;

            // Optional detail page enrichment for publisher, description, cover
            if (item.product_TitleURl && matchedIsbn) {
              try {
                const detailHtml = await new Promise((resolve) => {
                  const req = https.get(`https://www.bookswagon.com/book/${item.product_TitleURl}/${matchedIsbn}`, {
                    timeout: 4500,
                    headers: {
                      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
                    }
                  }, (res) => {
                    if (res.statusCode !== 200) { res.resume(); return resolve(''); }
                    let d = '';
                    res.on('data', (c) => { d += c; });
                    res.on('end', () => resolve(d));
                  });
                  req.on('error', () => resolve(''));
                  req.on('timeout', () => { req.destroy(); resolve(''); });
                });
                if (detailHtml) {
                  const unesc = detailHtml.replace(/\\"/g, '"');
                  const pubM = unesc.match(/"publisher(?:Name)?":\s*"([^"]+)"/i) || unesc.match(/Publisher\s*:\s*<\/[^>]+>\s*<[^>]+>\s*([^<]+)/i);
                  if (pubM && pubM[1]) publisher = pubM[1].trim();
                  const descM = unesc.match(/"aboutBook":\s*"([^"]{15,800})"/i) || unesc.match(/<meta\s+name="description"\s+content="([^"]+)"/i);
                  if (descM && descM[1]) description = descM[1].trim();
                  const imgM = unesc.match(/https:\/\/(?:www\.|d2g9wbak88g7ch\.cloudfront\.net\/)[^"'\s>]+?\.(?:jpg|jpeg|png|webp)/i);
                  if (!coverUrl && imgM) coverUrl = imgM[0];
                  const yrM = unesc.match(/"publishingDate":\s*"([^"]+)"/i);
                  if (yrM && yrM[1]) {
                    const y = yrM[1].match(/\b(19|20)\d{2}\b/);
                    if (y) pubYear = y[0];
                  }
                  const pgM = unesc.match(/"numberOfPages":\s*"?(\d{1,5})"?/i);
                  if (pgM && pgM[1]) pageCount = parseInt(pgM[1], 10) || 0;
                }
              } catch (_) {}
            }

            result = {
              title: String(item.product_Title).trim(),
              author: String(item.authorName1 || '').trim(),
              publisher,
              published_year: pubYear,
              description,
              category: 'General',
              isbn: matchedIsbn,
              cover_url: coverUrl,
              page_count: pageCount,
              source: 'Bookswagon'
            };
          }
        }
      }
    } catch (bwErr) {
      console.warn('[METADATA] Bookswagon fallback error:', bwErr.message);
    }
  }

  // 3. Playwright Book Discovery Engine (`book_finder.py`) Fallback for unindexed/regional ISBNs
  if (!result && isLikelyIsbn) {
    try {
      const { execFile } = require('child_process');
      const fs = require('fs');
      const path = require('path');
      const os = require('os');
      const rootDir = path.join(__dirname, '..');
      const venvPy = path.join(rootDir, '.venv', 'bin', 'python');
      const pyBin = fs.existsSync(venvPy) ? venvPy : 'python3';
      const scriptPath = path.join(rootDir, 'book_finder.py');
      const outPath = path.join(os.tmpdir(), `bf_${isbn}_${Date.now()}.json`);

      if (fs.existsSync(scriptPath)) {
        await new Promise((resolve) => {
          execFile(pyBin, [scriptPath, isbn, '--out', outPath], { cwd: rootDir, timeout: 16000 }, () => resolve());
        });
        if (fs.existsSync(outPath)) {
          const parsed = JSON.parse(fs.readFileSync(outPath, 'utf8'));
          try { fs.unlinkSync(outPath); } catch (_) {}
          const ed = parsed && Array.isArray(parsed.editions) && parsed.editions[0];
          if (ed && ed.title && !/one moment|just a moment|human verification|not found/i.test(ed.title)) {
            result = {
              title: ed.title || '',
              author: ed.author || '',
              publisher: ed.publisher || '',
              published_year: ed.publication_date ? String(ed.publication_date).slice(0, 4) : '',
              description: ed.description || '',
              category: 'General',
              isbn: ed.isbn_13 || ed.isbn_10 || isbn,
              cover_url: ed.cover_image_url || '',
              page_count: ed.pages || 0,
              source: 'Playwright Web Discovery'
            };
          }
        }
      }
    } catch (bfErr) {
      console.warn('[METADATA] book_finder.py fallback error:', bfErr.message);
    }
  }

  // 4. Web Search + AI Extraction Fallback if still not found
  if (!result && isLikelyIsbn) {
    try {
      const { fastWebSearch } = require('./bookCrawlerService');
      const webSnippet = await fastWebSearch(`${isbn} book`, 4000);
      if (webSnippet && webSnippet.length > 80 && process.env.OPENROUTER_API_KEY) {
        const aiService = require('./aiService');
        const prompt = `From the following web search text for ISBN ${isbn}, extract ONLY valid JSON {"title":"...","author":"...","publisher":"...","category":"...","description":"..."} if a real matching book is clearly named, otherwise return {"title":""}.\n\nTEXT:\n${webSnippet.slice(0, 2500)}`;
        const raw = await aiService.callAI(prompt, { temperature: 0.1 }).catch(() => '');
        const m = String(raw || '').match(/\{[\s\S]*\}/);
        if (m) {
          const parsed = JSON.parse(m[0]);
          if (parsed && parsed.title && parsed.title.trim()) {
            result = {
              title: parsed.title.trim(),
              author: (parsed.author || '').trim(),
              publisher: (parsed.publisher || '').trim(),
              published_year: '',
              description: (parsed.description || '').trim(),
              category: (parsed.category || 'General').trim(),
              isbn: isbn,
              cover_url: '',
              page_count: 0,
              source: 'Web Search + AI'
            };
          }
        }
      }
    } catch (webErr) {
      console.warn('[METADATA] Web search fallback error:', webErr.message);
    }
  }

  // 5. AI Enrichment for missing genre, class, subject, language, synopsis (clearly marked as AI-inferred)
  if (result && result.title) {
    result = await enrichMissingFieldsWithAI(result);
    _metaCache.set(cacheKey, result);
  }
  return result;
}

/**
 * Use AI to infer missing genre, class, subject, language, and synopsis when APIs omit them.
 * Never invents uncertain facts: leaves unknown fields empty and marks inferred fields in metadata_inferred.
 */
async function enrichMissingFieldsWithAI(meta) {
  if (!meta || !meta.title) return meta;
  const inferred = { ...(meta.metadata_inferred || {}) };
  const needsGenre = !meta.genre && (!meta.category || meta.category === 'General');
  const needsClass = !meta.class;
  const needsSubject = !meta.subject;
  const needsLanguage = !meta.language;
  const needsSynopsis = !meta.description && !meta.synopsis;

  if (!needsGenre && !needsClass && !needsSubject && !needsLanguage && !needsSynopsis) {
    return { ...meta, metadata_inferred: inferred };
  }

  try {
    const aiService = require('./aiService');
    const prompt = `You are a school library cataloguer. Given this book metadata, infer ONLY the missing fields that can be determined reliably from the title, author, publisher, and description.
If a field cannot be determined reliably (for example, exact school class/grade level for a general novel), return "" for that field — do NOT guess.
Return ONLY valid JSON:
{"genre":"","class":"","subject":"","language":"","synopsis":""}

BOOK:
Title: ${meta.title}
Author: ${meta.author || 'Unknown'}
Publisher: ${meta.publisher || 'Unknown'}
ISBN: ${meta.isbn || 'N/A'}
Existing Category: ${meta.category || ''}
Existing Description: ${(meta.description || '').slice(0, 400)}`;

    const raw = await aiService.callAI(prompt, { temperature: 0.1 }).catch(() => '');
    const m = String(raw || '').match(/\{[\s\S]*\}/);
    if (m) {
      const parsed = JSON.parse(m[0]);
      if (needsGenre && parsed.genre && String(parsed.genre).trim()) {
        meta.genre = String(parsed.genre).trim();
        meta.category = meta.genre;
        inferred.genre = true;
      }
      if (needsClass && parsed.class && String(parsed.class).trim() && !/^(unknown|n\/a|none)$/i.test(parsed.class)) {
        meta.class = String(parsed.class).trim();
        inferred.class = true;
      }
      if (needsSubject && parsed.subject && String(parsed.subject).trim() && !/^(unknown|n\/a|none)$/i.test(parsed.subject)) {
        meta.subject = String(parsed.subject).trim();
        inferred.subject = true;
      }
      if (needsLanguage && parsed.language && String(parsed.language).trim() && !/^(unknown|n\/a|none)$/i.test(parsed.language)) {
        meta.language = String(parsed.language).trim();
        inferred.language = true;
      }
      if (needsSynopsis && parsed.synopsis && String(parsed.synopsis).trim().length > 20) {
        meta.description = String(parsed.synopsis).trim();
        meta.synopsis = meta.description;
        inferred.synopsis = true;
      }
    }
  } catch (aiErr) {
    console.warn('[METADATA] AI field enrichment note:', aiErr.message);
  }

  return { ...meta, metadata_inferred: inferred };
}

/**
 * Resolve a scanned Librika barcode or standard retail barcode.
 * - Librika barcodes retrieve the associated book & ISBN.
 * - Standard barcodes resolve book/ISBN when possible and never expose raw standard barcode in UI.
 */
async function resolveBarcodeLookup(rawCode, schoolCode = 'GLOBAL') {
  const code = String(rawCode || '').trim();
  if (!code) return null;

  // 1. Check Librika copy/book barcode
  try {
    const copyRes = await query(
      `SELECT bc.book_id, b.id, b.title, b.author, b.isbn, b.publisher, b.genre, b.subject, b.class, b.language, b.description, b.cover_url
       FROM book_copies bc
       JOIN books b ON bc.book_id = b.id
       WHERE (bc.barcode = $1 OR bc.librika_barcode = $1 OR bc.book_code = $1)
         AND COALESCE(b.is_deleted, 0) = 0
         AND COALESCE(b.is_banned, 0) = 0
         AND (LOWER(b.school_code) = LOWER($2) OR b.school_code = 'GLOBAL')
       LIMIT 1`,
      [code, schoolCode]
    );
    if (copyRes.rows && copyRes.rows[0]) {
      return { type: 'librika_barcode', book: copyRes.rows[0], isbn: copyRes.rows[0].isbn || '' };
    }
  } catch (_) {}

  // 2. Check internal standard_barcode mapping (never expose raw standard_barcode back to UI)
  try {
    const stdRes = await query(
      `SELECT id, title, author, isbn, publisher, genre, subject, class, language, description, cover_url
       FROM books
       WHERE standard_barcode = $1
         AND COALESCE(is_deleted, 0) = 0
         AND COALESCE(is_banned, 0) = 0
         AND (LOWER(school_code) = LOWER($2) OR school_code = 'GLOBAL')
       LIMIT 1`,
      [code, schoolCode]
    );
    if (stdRes.rows && stdRes.rows[0]) {
      return { type: 'standard_barcode', book: stdRes.rows[0], isbn: stdRes.rows[0].isbn || '', hideRawBarcode: true };
    }
  } catch (_) {}

  return null;
}

/**
 * Check for duplicate books and matching acquisitions
 */
async function checkDuplicateAndAcquisitions(isbn, title, author, schoolCode) {
  const cleanI = cleanIsbn(isbn);
  const cleanT = String(title || '').trim().toLowerCase();
  const cleanA = String(author || '').trim().toLowerCase();
  const sCode = schoolCode || 'GLOBAL';

  let duplicateBook = null;
  let matchingAcquisition = null;

  try {
    // 1. Check existing ACTIVE books (exclude deleted/banned books so rescanning deleted defaults never prompts Add copy)
    const bookRes = await query(
      `SELECT id, title, author, isbn, barcode_id, total_copies, available_copies, shelf_location
       FROM books 
       WHERE COALESCE(is_deleted, 0) = 0
         AND COALESCE(is_banned, 0) = 0
         AND (
           ($1 != '' AND (isbn = $1 OR barcode_id = $1))
           OR ($2 != '' AND LOWER(title) = $2 AND ($3 = '' OR LOWER(author) = $3))
         ) AND (school_code = $4 OR school_code = 'GLOBAL')
       LIMIT 1`,
      [cleanI, cleanT, cleanA, sCode]
    );

    if (bookRes && bookRes.rows && bookRes.rows.length > 0) {
      duplicateBook = bookRes.rows[0];
    }
  } catch (err) {
    console.warn('[METADATA] Duplicate book check note:', err.message);
  }

  try {
    // 2. Check matching acquisition items
    const acqRes = await query(
      `SELECT ai.id as item_id, ai.acquisition_id, ai.title, ai.author, ai.isbn, 
              ai.quantity as total_quantity, COALESCE(ai.registered_copies, 0) as registered_copies,
              (ai.quantity - COALESCE(ai.registered_copies, 0)) as remaining_copies,
              a.bill_number, a.bill_date
       FROM acquisition_items ai
       JOIN acquisitions a ON ai.acquisition_id = a.id
       WHERE (
         ($1 != '' AND ai.isbn = $1)
         OR ($2 != '' AND LOWER(ai.title) = $2)
       ) AND (a.school_code = $3)
       ORDER BY ai.id DESC
       LIMIT 1`,
      [cleanI, cleanT, sCode]
    );

    if (acqRes && acqRes.rows && acqRes.rows.length > 0) {
      matchingAcquisition = acqRes.rows[0];
    }
  } catch (err) {
    console.warn('[METADATA] Acquisition item check note:', err.message);
  }

  return { duplicateBook, matchingAcquisition };
}

/**
 * Search online books returning multiple candidates from Google Books & OpenLibrary.
 * Supports query string OR structured params { query, title, author, publisher, isbn, subject }.
 */
async function searchOnlineBooks(searchParams, limit = 8) {
  let q = '';
  let structured = false;

  if (typeof searchParams === 'object' && searchParams !== null) {
    structured = true;
    const parts = [];
    if (searchParams.isbn) parts.push(`isbn:${cleanIsbn(searchParams.isbn)}`);
    if (searchParams.title) parts.push(`intitle:${searchParams.title.trim()}`);
    if (searchParams.author) parts.push(`inauthor:${searchParams.author.trim()}`);
    if (searchParams.publisher) parts.push(`inpublisher:${searchParams.publisher.trim()}`);
    if (searchParams.subject) parts.push(`subject:${searchParams.subject.trim()}`);
    if (searchParams.query) parts.push(searchParams.query.trim());

    q = parts.length > 0 ? parts.join(' ') : (searchParams.query || '');
  } else {
    q = String(searchParams || '').trim();
  }

  if (!q) return [];

  const results = [];
  try {
    const googleUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=${limit}`;
    const googleData = await fetchJson(googleUrl);

    if (googleData && googleData.items && googleData.items.length > 0) {
      for (const item of googleData.items) {
        const vol = item.volumeInfo || {};
        const img = vol.imageLinks || {};
        const coverUrl = (img.thumbnail || img.smallThumbnail || '').replace(/^http:\/\//i, 'https://');
        
        // Extract plain text ISBN
        const identifiers = vol.industryIdentifiers || [];
        const isbnObj = identifiers.find(i => i.type.includes('13')) || identifiers[0];
        const plainIsbn = isbnObj ? isbnObj.identifier : '';

        // Extract edition if present
        let editionStr = vol.contentVersion || '';
        if (vol.subtitle && vol.subtitle.toLowerCase().includes('edition')) {
          editionStr = vol.subtitle;
        }

        results.push({
          title: vol.title || 'Untitled',
          author: (vol.authors && vol.authors.length) ? vol.authors.join(', ') : 'Unknown',
          publisher: vol.publisher || '',
          published_year: vol.publishedDate ? vol.publishedDate.substring(0, 4) : '',
          edition: editionStr,
          isbn: plainIsbn,
          language: vol.language ? (vol.language === 'en' ? 'English' : (vol.language === 'hi' ? 'Hindi' : vol.language.toUpperCase())) : 'English',
          subject: (vol.categories && vol.categories.length) ? vol.categories[0] : 'General',
          description: vol.description ? (vol.description.length > 300 ? vol.description.substring(0, 300) + '...' : vol.description) : '',
          cover_url: coverUrl,
          page_count: vol.pageCount || 0,
          source: 'Google Books'
        });
      }
    }
  } catch (err) {
    console.warn('[METADATA] searchOnlineBooks Google error:', err.message);
  }

  // If few results and query had terms, fallback to OpenLibrary
  if (results.length < 3) {
    try {
      const olQuery = (typeof searchParams === 'object' && searchParams !== null)
        ? (searchParams.title || searchParams.author || searchParams.isbn || q)
        : q;
      const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(olQuery)}&limit=${limit}`;
      const olData = await fetchJson(olUrl);
      if (olData && olData.docs && olData.docs.length > 0) {
        for (const doc of olData.docs.slice(0, limit - results.length)) {
          const coverUrl = doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : '';
          const plainIsbn = (doc.isbn && doc.isbn.length) ? doc.isbn[0] : '';
          results.push({
            title: doc.title || 'Untitled',
            author: (doc.author_name && doc.author_name.length) ? doc.author_name.join(', ') : 'Unknown',
            publisher: (doc.publisher && doc.publisher.length) ? doc.publisher[0] : '',
            published_year: doc.first_publish_year ? String(doc.first_publish_year) : '',
            edition: doc.edition_count ? `${doc.edition_count} Editions` : '',
            isbn: plainIsbn,
            language: (doc.language && doc.language.length && doc.language[0] === 'eng') ? 'English' : 'English',
            subject: (doc.subject && doc.subject.length) ? doc.subject[0] : 'General',
            description: '',
            cover_url: coverUrl,
            source: 'OpenLibrary'
          });
        }
      }
    } catch (olErr) {
      console.warn('[METADATA] searchOnlineBooks OpenLibrary error:', olErr.message);
    }
  }

  return results;
}

module.exports = {
  cleanIsbn,
  extractPrintedIsbn,
  fetchBookMetadata,
  fetchJsonDetailed,
  searchOnlineBooks,
  checkDuplicateAndAcquisitions,
  enrichMissingFieldsWithAI,
  resolveBarcodeLookup
};
