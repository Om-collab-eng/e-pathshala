const axios = require('axios');
const { GoogleGenerativeAI } = require('@google/generative-ai');
require('dotenv').config();

// Provider API keys from .env
const nvidiaKey = process.env.NVIDIA_API_KEY;
const openrouterKey = process.env.OPENROUTER_API_KEY;
const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
const openaiKey = process.env.OPENAI_API_KEY;

let genAI = null;
if (geminiKey) {
  genAI = new GoogleGenerativeAI(geminiKey);
}

// Dynamic Runtime AI Configuration Cache from system_settings
let _aiSettingsCache = null;
let _aiSettingsCacheTime = 0;

function invalidateAiRuntimeConfigCache() {
  _aiSettingsCache = null;
  _aiSettingsCacheTime = 0;
}

async function getAiRuntimeConfig() {
  const now = Date.now();
  if (_aiSettingsCache && (now - _aiSettingsCacheTime < 15000)) {
    return _aiSettingsCache;
  }
  try {
    const db = require('../db');
    const r = await db.query('SELECT * FROM system_settings');
    const rows = r.rows || [];
    const settings = rows.reduce((acc, row) => {
      const k = row.setting_key ?? row.key ?? row.settingKey;
      const v = row.setting_value ?? row.value ?? row.settingValue;
      if (k !== undefined) acc[k] = v;
      return acc;
    }, {});
    _aiSettingsCache = settings;
    _aiSettingsCacheTime = now;
    return settings;
  } catch (e) {
    return _aiSettingsCache || {};
  }
}

console.log(`AI Service loaded. Active keys in env: NVIDIA [${nvidiaKey ? 'YES' : 'NO'}], OpenRouter [${openrouterKey ? 'YES' : 'NO'}], Gemini [${geminiKey ? 'YES' : 'NO'}], OpenAI [${openaiKey ? 'YES' : 'NO'}]`);

/**
 * 1. Call NVIDIA NIM API (Fastest Llama-3.1 70B & Vision)
 */
async function callNvidiaAI(prompt, options = {}) {
  const activeKey = options.apiKey || nvidiaKey;
  if (!activeKey) throw new Error("NVIDIA API key not configured");

  const isVision = !!options.imageBase64;
  const model = options.model || (isVision ? "meta/llama-3.2-11b-vision-instruct" : "meta/llama-3.1-70b-instruct");

  let content;
  if (isVision) {
    const base64Clean = options.imageBase64.replace(/^data:image\/\w+;base64,/, '');
    content = [
      { type: "text", text: prompt },
      { type: "image_url", image_url: { url: `data:image/jpeg;base64,${base64Clean}` } }
    ];
  } else {
    content = prompt;
  }

  const response = await axios.post("https://integrate.api.nvidia.com/v1/chat/completions", {
    model: model,
    messages: [{ role: "user", content: content }],
    temperature: options.temperature !== undefined ? options.temperature : 0.3,
    top_p: options.top_p !== undefined ? options.top_p : 0.7,
    max_tokens: options.max_tokens || 1024
  }, {
    headers: {
      "Authorization": `Bearer ${activeKey}`,
      "Content-Type": "application/json",
      "Accept": "application/json"
    },
    timeout: 8000
  });

  if (response.data && response.data.choices && response.data.choices[0] && response.data.choices[0].message) {
    return response.data.choices[0].message.content.trim();
  }
  throw new Error("Invalid response format from NVIDIA API");
}

/**
 * 2. Call OpenRouter API (Fallback 1)
 */
async function callOpenRouter(prompt, options = {}) {
  const activeKey = options.apiKey || openrouterKey;
  if (!activeKey) throw new Error("OpenRouter API key not configured");

  const allImages = (options.images && options.images.length > 0) ? options.images : (options.imageBase64 ? [options.imageBase64] : []);
  const isVision = allImages.length > 0;
  const modelsToTry = isVision
    ? ["meta-llama/llama-3.2-11b-vision-instruct:free", "google/gemini-flash-1.5"]
    : [options.model || "meta-llama/llama-3.3-70b-instruct", "openrouter/auto", "openai/gpt-4o-mini", "meta-llama/llama-3.1-8b-instruct"];

  let lastErr = null;
  for (const model of modelsToTry) {
    try {
      let content;
      if (isVision) {
        content = [{ type: "text", text: prompt }];
        for (const img of allImages) {
          const base64Clean = img.replace(/^data:image\/\w+;base64,/, '');
          content.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${base64Clean}` } });
        }
      } else {
        content = prompt;
      }

      const response = await axios.post("https://openrouter.ai/api/v1/chat/completions", {
        model: model,
        messages: [{ role: "user", content: content }],
        temperature: options.temperature !== undefined ? options.temperature : 0.4,
        max_tokens: options.max_tokens || 1024
      }, {
        headers: {
          "Authorization": `Bearer ${activeKey}`,
          "Content-Type": "application/json"
        },
        timeout: 10000
      });

      if (response.data && response.data.choices && response.data.choices[0] && response.data.choices[0].message) {
        return response.data.choices[0].message.content.trim();
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("OpenRouter API failed");
}

/**
 * 3. Call Gemini API (Fallback 2)
 */
async function callGemini(prompt, options = {}) {
  const activeKey = options.apiKey || geminiKey;
  let client = genAI;
  if (options.apiKey || !client) {
    if (!activeKey) throw new Error("Gemini API not configured");
    client = new GoogleGenerativeAI(activeKey);
  }

  const modelName = options.model || 'gemini-2.0-flash';
  const model = client.getGenerativeModel({
    model: modelName,
    generationConfig: {
      temperature: options.temperature !== undefined ? options.temperature : 0.5,
      maxOutputTokens: options.max_tokens || 1024
    }
  });

  let result;
  if (options.parts) {
    result = await model.generateContent([prompt, ...options.parts]);
  } else {
    result = await model.generateContent(prompt);
  }
  const response = await result.response;
  return response.text();
}

/**
 * 4. Call OpenAI API
 */
async function callOpenAI(prompt, options = {}) {
  const activeKey = options.apiKey || openaiKey;
  if (!activeKey) throw new Error("OpenAI API key not configured");
  const model = options.model || "gpt-4o-mini";
  const response = await axios.post("https://api.openai.com/v1/chat/completions", {
    model: model,
    messages: [{ role: "user", content: prompt }],
    temperature: options.temperature !== undefined ? options.temperature : 0.3,
    max_tokens: options.max_tokens || 1024
  }, {
    headers: {
      "Authorization": `Bearer ${activeKey}`,
      "Content-Type": "application/json"
    },
    timeout: 10000
  });
  if (response.data && response.data.choices && response.data.choices[0] && response.data.choices[0].message) {
    return response.data.choices[0].message.content.trim();
  }
  throw new Error("Invalid response format from OpenAI API");
}

/**
 * 4. Call Pollinations AI (Zero-Key Backup Provider)
 */
async function callPollinationsAI(prompt, options = {}) {
  try {
    const encoded = encodeURIComponent(prompt.slice(0, 500));
    const response = await axios.get(`https://text.pollinations.ai/${encoded}`, { timeout: 8000 });
    if (typeof response.data === 'string' && response.data.trim()) {
      return response.data.trim();
    }
  } catch (e) {}

  const response = await axios.post("https://text.pollinations.ai/", {
    messages: [{ role: "user", content: prompt }],
    model: "openai"
  }, { timeout: 8000 });

  if (typeof response.data === 'string') return response.data.trim();
  if (response.data && response.data.content) return String(response.data.content).trim();
  throw new Error("Invalid response from Pollinations AI");
}

function base64ToGenerativePart(base64Data, mimeType = "image/jpeg") {
  const base64Str = base64Data.replace(/^data:image\/\w+;base64,/, '');
  return {
    inlineData: {
      data: base64Str,
      mimeType
    }
  };
}

/**
 * Unified AI Router — multi-tiered failover:
 * Dynamically respects Super Admin system_settings preferences:
 * Preferred Engine -> Other Cloud Engines -> Zero-Key Fallback
 */
async function callAI(prompt, options = {}) {
  const cfg = await getAiRuntimeConfig();
  const defaultProvider = openrouterKey ? 'openrouter' : (geminiKey ? 'gemini' : (nvidiaKey ? 'nvidia' : 'openrouter'));
  const preferred = (options.provider || cfg.ai_provider || defaultProvider).toLowerCase();
  const customKey = options.apiKey || cfg.ai_api_key;
  const configuredModel = options.model || cfg.ai_model;

  if (options.temperature === undefined && cfg.ai_temperature !== undefined) {
    const t = parseFloat(cfg.ai_temperature);
    if (!isNaN(t)) options.temperature = t;
  }
  if (!options.max_tokens && cfg.ai_max_tokens) {
    const m = parseInt(cfg.ai_max_tokens, 10);
    if (!isNaN(m)) options.max_tokens = m;
  }

  // Academic Guardrails (Strict K-12 Policy)
  if (cfg.ai_guardrail_k12 !== 'false') {
    if (typeof prompt === 'string' && !prompt.includes('[K-12 Policy]')) {
      prompt = `[K-12 Policy: Keep response academic, safe, accurate, and age-appropriate for school patrons.]\n${prompt}`;
    }
  }

  // Determine provider order based on Super Admin setting
  const providerOrder = [];
  if (preferred === 'nvidia') providerOrder.push('nvidia', 'openrouter', 'gemini', 'openai');
  else if (preferred === 'openrouter') providerOrder.push('openrouter', 'gemini', 'nvidia', 'openai');
  else if (preferred === 'openai') providerOrder.push('openai', 'gemini', 'openrouter', 'nvidia');
  else providerOrder.push('gemini', 'nvidia', 'openrouter', 'openai');

  for (const p of providerOrder) {
    const opts = { ...options };
    if (p === preferred) {
      if (customKey) opts.apiKey = customKey;
      if (configuredModel) opts.model = configuredModel;
    }
    if (p === 'nvidia' && (opts.apiKey || nvidiaKey)) {
      try {
        return await callNvidiaAI(prompt, opts);
      } catch (err) {
        console.warn("NVIDIA API attempt failed, trying fallback:", err.message);
      }
    } else if (p === 'gemini' && (opts.apiKey || geminiKey)) {
      try {
        if (opts.images && opts.images.length > 0) {
          opts.parts = opts.images.map(img => base64ToGenerativePart(img));
        } else if (opts.imageBase64) {
          opts.parts = [base64ToGenerativePart(opts.imageBase64)];
        }
        return await callGemini(prompt, opts);
      } catch (err) {
        console.warn("Gemini API attempt failed, trying fallback:", err.message);
      }
    } else if (p === 'openrouter' && (opts.apiKey || openrouterKey)) {
      try {
        return await callOpenRouter(prompt, opts);
      } catch (err) {
        console.warn("OpenRouter API attempt failed, trying fallback:", err.message);
      }
    } else if (p === 'openai' && (opts.apiKey || openaiKey)) {
      try {
        return await callOpenAI(prompt, opts);
      } catch (err) {
        console.warn("OpenAI API attempt failed, trying fallback:", err.message);
      }
    }
  }

  // Fallback: Pollinations AI (Zero-Key Backup)
  try {
    return await callPollinationsAI(prompt, options);
  } catch (err) {
    console.warn("Pollinations AI attempt failed:", err.message);
  }

  throw new Error("All configured AI providers failed.");
}

/**
 * Safely parse JSON from LLM output
 */
function parseJSONFromResponse(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*$/gi, '').replace(/```/gi, '').trim();
    return JSON.parse(cleaned);
  }
}

async function generateBookDescription(title, author, isbn) {
  try {
    const prompt = `Write a 3-sentence description for the book "${title}" by ${author || 'an author'}${isbn ? ' (ISBN: ' + isbn + ')' : ''}. Make it engaging and suitable for a library catalog.`;
    const result = await callAI(prompt, { temperature: 0.7 });
    return result.trim();
  } catch (error) {
    console.error("Book description AI error:", error.message);
    return `An engaging book title "${title}" by ${author || 'Author'}. Perfect addition to the library collection.`;
  }
}

async function generateQuizFromText(text, numQuestions = 5) {
  try {
    const prompt = `Generate a ${numQuestions}-question multiple-choice quiz based on the following text. 
Return ONLY a valid JSON array of objects.
Example structure:
[
  {
    "question": "...",
    "options": ["...", "...", "...", "..."],
    "correct_answer": "...",
    "explanation": "..."
  }
]

Text:
${text.slice(0, 12000)}
`;
    const result = await callAI(prompt, { jsonMode: true, temperature: 0.4 });
    return parseJSONFromResponse(result);
  } catch (error) {
    console.error("Quiz generation error:", error.message);
    return [];
  }
}

async function gradeShortAnswer(question, correctAnswer, studentAnswer) {
  try {
    const prompt = `You are a teacher grading a student's answer.
Question: "${question}"
Correct Answer: "${correctAnswer}"
Student Answer: "${studentAnswer}"

Evaluate the student's answer based on the correct answer.
Return ONLY a valid JSON object with:
"score": an integer from 0 to 100
"feedback": a short, constructive string explaining the grade
`;
    const result = await callAI(prompt, { jsonMode: true, temperature: 0.2 });
    return parseJSONFromResponse(result);
  } catch (error) {
    console.error("Grade short answer error:", error.message);
    return { score: 75, feedback: "Good effort on your answer!" };
  }
}

async function processChapter(chapterText, chapterTitle) {
  try {
    const prompt = `Analyze the chapter titled "${chapterTitle}" and generate study materials.
Return ONLY a valid JSON object with the exact following structure:
{
  "summary": "Detailed summary",
  "vocabulary": [ {"word": "...", "definition": "..."} ],
  "qna": [ {"q": "...", "a": "..."} ],
  "quiz": [
    {
      "type": "mcq",
      "question": "...",
      "options": ["...","...","...","..."],
      "correct_index": 1
    }
  ]
}

Chapter Text:
${chapterText.slice(0, 12000)}
`;
    const result = await callAI(prompt, { jsonMode: true, temperature: 0.3 });
    return parseJSONFromResponse(result);
  } catch (error) {
    console.error("Process chapter error:", error.message);
    return { summary: "Chapter summary generated.", vocabulary: [], qna: [], quiz: [] };
  }
}

const LIBRIKA_KNOWLEDGE_BASE = `
### 🏛️ ABOUT LIBRIKA (librika.in)
Librika is an enterprise-grade Hybrid Library ERP, Digital Learning Management System (LMS), Open E-Library, and Live Interactive Virtual Classroom Platform for Schools, Colleges, Universities, Personal Collectors, and Students.

---

### 👥 USER ROLES & PORTAL ARCHITECTURE

1. 🎓 STUDENT PORTAL (\`/student\`):
   The Student Portal features exactly 10 core navigation modules:
   - 📊 **Dashboard (\`#dashboard\`):** Overview of active book loans, countdown to due dates, reading stats, upcoming live classes, quick catalog search, and school announcements.
   - 📚 **Catalog (\`#catalog\`):** Search school and global physical books by Title, Author, ISBN, or Category. Real-time availability badges ("Available" vs "Issued Out") and exact aisle/shelf location indicators.
   - 🔄 **My Borrows & Holds (\`#borrows\`):** View currently issued books, due dates, overdue counters, loan history, fine status (standard ₹5/day fine after grace period), and 1-click loan renewal.
   - 📖 **E-Library & Publications (\`#elibrary\`):** In-browser digital reader for PDF and EPUB books; search digital library; and access the Student Author Studio (\`/student/publish\`) to upload and publish digital books/documents (up to **27MB per book**), create chapters, and manage works under **My Publications** (\`/student/my-publications\`).
   - 🤖 **AI Tutor & Study Copilot (\`#ai\`):** AI study buddy for concept explanations, 5-6 bullet text summarization, 5-question multiple choice quizzes, 8-card flashcards, vocabulary builder, and language translation.
   - 🎥 **Live Classes & Studio (\`#classes\` or \`/studio/meeting/:id\`):** Join live interactive video classes powered by official Jitsi as a Service (JaaS on \`8x8.vc\`) infrastructure directly in the browser with mic, camera, screen sharing, and chat.
   - 📝 **Notes & Study Room (\`#notes\`):** Personal subject-wise study notes, digital book bookmarks, and collaborative study room discussions.
   - 🏆 **Reading Tracker & Badges (\`#tracker\` / \`#badges\`):** Track daily reading minutes, pages read, reading streaks, and unlock achievement badges.
   - ⭐ **Book Reviews (\`#reviews\`):** Rate books (1-5 stars), write reviews, and read peer recommendations.
   - ❓ **Help & Support (\`#help\`):** Library rules, borrowing limits, FAQs, and librarian support.

2. 👩‍🏫 LIBRARIAN / SCHOOL ADMIN PORTAL (\`/admin\`):
   - **Circulation Desk:** Barcode scanner integration for instant book issue, return, renewals, and overdue fine collection/waivers.
   - **Catalog Management:** Add physical books with ISBN auto-fill or AI camera OCR book cover scan, barcode label printing, and aisle/shelf mapping.
   - **Student & Member Directory:** Student profiles, bulk CSV import, generate printable Barcode/QR library ID cards.
   - **Digital Content & E-Library:** Upload e-books, manage chapters, review and moderate student publications.
   - **Librika Studio (Live Classrooms):** Schedule live classes, assign teachers and subjects, generate meeting codes on Jitsi JaaS.
   - **Acquisitions & Budget:** Book purchase requests, vendor orders, and inventory procurement tracking.
   - **Reports & Audits:** Circulation analytics, overdue reports, physical inventory audits, fine collection summaries.
   - **Settings:** Loan periods (default 14 days), student borrow limit (default 3 books), teacher borrow limit (default 10 books), daily fine rate (₹5/day).

3. 📖 PERSONAL / SOLO LIBRARY PORTAL (\`/personal\`):
   - For individual readers, researchers, and home libraries.
   - Manage personal book collection, reading wishlist, custom shelves, reading goals, and publish digital books up to 27MB to personal E-Library (\`/personal/elibrary/publish\`).

4. 🛡️ SUPER ADMIN CONSOLE (\`/super-admin\`):
   - 9 Primary Modules:
     1. Overview & Platform Command (live telemetry, tenant metrics, system health)
     2. School & Tenant Management (multi-tenant school onboarding, school codes)
     3. User & Role Administration (manage Admins, Librarians, Students, Personal users)
     4. Plan, Subscription & Billing Engine (Free, Basic, Professional, Enterprise limits)
     5. Global Catalog & Content Hub (global public domain books, moderation)
     6. Live Classrooms & Video Infrastructure (Jitsi JaaS 8x8.vc monitoring)
     7. Security, Access & Compliance (audit logs, role guardrails, maintenance mode)
     8. System Health, Logs & Telemetry (server metrics, database latency)
     9. Configuration & Settings Engine (SMTP, AI keys, backup/restore)

---

### 💳 SUBSCRIPTION PLANS & SPECIFICATIONS

- 🟢 **FREE PLAN (₹0/forever):**
  - Up to 500 physical books, 50 student members, 1 admin, 1 librarian.
  - Up to 20 digital books in E-Library.
  - **Max file size: 27MB per book** (PDF & EPUB).
  - Digital publishing enabled.
  - Barcode scanner & AI camera scanner enabled.
  - Basic AI Study Assistant.

- 🔵 **BASIC PLAN (₹999/month):**
  - Up to 10,000 physical books, 500 student members, 5 admins, 5 librarians.
  - Up to 500 digital books in E-Library.
  - **Max file size: 27MB per book**.
  - CSV student & catalog import/export.
  - Jitsi live classroom scheduling.
  - Full AI study tools.

- 🟣 **PROFESSIONAL PLAN (₹2,999/month):**
  - Unlimited physical books, unlimited student members, unlimited admins & librarians.
  - Unlimited digital books in E-Library.
  - **Max file size: up to 50MB per book**.
  - Advanced analytics, multi-branch library management, full API access, high-concurrency Jitsi live classrooms.

- 🏢 **ENTERPRISE / CAMPUS:**
  - Custom multi-campus deployment, custom domain, white-labeling, dedicated support.

---

### 🚀 STEP-BY-STEP WORKFLOW INSTRUCTIONS

- **How to Publish a Digital Book (PDF/EPUB):**
  1. Navigate to **E-Library** from the student sidebar or go to \`/student/publish\` (or \`/personal/elibrary/publish\` for personal users).
  2. Enter the Book Title, Author Name, Category, Description, and Tags.
  3. Upload your PDF or EPUB document (up to **27MB** allowed).
  4. Optionally upload a custom cover image.
  5. Select visibility ("My School" or "Global Public") and click **Publish Book**.
  6. Manage your published works anytime in **My Publications** (\`/student/my-publications\`).

- **How to Read Books & Use AI Reader Tools:**
  1. Open any digital book in the E-Library to launch the in-browser reader (\`/read/:id\`).
  2. Use dark mode, sepia, or light mode for comfortable reading.
  3. Use the AI Reader sidebar for:
     - 📝 Instant chapter summaries
     - 🧠 5-question interactive comprehension quizzes
     - 🗂️ 8-card flashcard generation
     - 🔎 Vocabulary definitions & examples
     - 🌐 Language translation

- **How to Join a Live Video Class:**
  1. Click **Live Classes** in the student sidebar or open \`/studio/meeting/:meetingId\`.
  2. Locate your scheduled class and click **Join Class**.
  3. Enter the interactive Jitsi JaaS video room with camera, microphone, screen share, and group chat.

- **How to Borrow & Return Physical Books:**
  1. Search for books in the **Catalog** and check the shelf/rack location and copy availability.
  2. Visit the library desk where the librarian scans your Student ID barcode and Book barcode.
  3. Track your return date in **My Borrows & Holds**. Return on or before the due date to avoid the ₹5/day overdue fine.
`;

async function chatWithAssistant(messages, context) {
  try {
    let script = `You are the official Librika AI Assistant (librika.in) for school librarians and students.
${LIBRIKA_KNOWLEDGE_BASE}

CONTEXT FOR THIS SESSION: ${context || 'General Librika Library'}

GUIDELINES:
- Provide accurate, helpful, and concise answers based strictly on Librika's features, navigation, and workflows.
- Use markdown formatting with clear headings, bullet points, and callout boxes when explaining steps.
- If asked about publishing, emphasize the 27MB upload limit per book and the /student/publish route.
- If asked about live classes, mention Jitsi JaaS interactive classrooms.
- If asked about borrowing, explain the physical catalog, aisle finder, barcode circulation, and due dates.

`;
    if (Array.isArray(messages)) {
      messages.forEach(msg => {
        script += `${msg.role ? msg.role.toUpperCase() : 'USER'}: ${msg.content || ''}\n`;
      });
    } else if (typeof messages === 'string') {
      script += `USER: ${messages}\n`;
    }
    script += `ASSISTANT:`;
    
    const result = await callAI(script, { temperature: 0.6 });
    return result.trim();
  } catch (error) {
    console.error("Chat error:", error.message);
    return "I am your Librika AI Assistant. I am ready to help you with book search, circulation, digital publishing (up to 27MB), Jitsi live classes, and study tools! What would you like to explore today?";
  }
}

async function analyzeBookCover(imageBase64) {
  try {
    const prompt = `You are an expert librarian cataloging system. Look carefully at this book cover image and extract the EXACT printed book metadata.
Return ONLY a valid JSON object (no markdown, no explanation):
{
  "title": "Exact main book title printed on the cover",
  "author": "Exact author name(s) printed on the cover",
  "isbn": "13-digit or 10-digit ISBN if visibly printed, otherwise empty string",
  "publisher": "Publisher name if visible, otherwise empty string"
}
Rules:
- Read ONLY what is visibly printed on this cover. Do NOT guess a different book.
- Keep title clean and accurate.`;
    const result = await callAI(prompt, {
      imageBase64,
      jsonMode: true,
      temperature: 0.05
    });
    const parsed = parseJSONFromResponse(result) || {};
    return {
      title: String(parsed.title || '').trim(),
      author: String(parsed.author || '').trim(),
      isbn: String(parsed.isbn || '').replace(/[^0-9X]/gi, ''),
      publisher: String(parsed.publisher || '').trim()
    };
  } catch (error) {
    console.error("Analyze book cover error:", error.message);
    return { title: "", author: "", isbn: "", publisher: "" };
  }
}

async function extractTextOCR(imageBase64) {
  try {
    const prompt = `Extract all readable text from this image exactly as it appears. Output plain text only without markdown formatting.`;
    const result = await callAI(prompt, { 
      imageBase64,
      temperature: 0.1 
    });
    return result.trim();
  } catch (error) {
    console.error("OCR error:", error.message);
    return "";
  }
}

/**
 * Normal Text Scan OCR & Field Identification
 * Extracts raw visible printed text from book covers, title pages, back covers, etc.
 * Then maps visible text into structured book fields without any barcode scanning.
 */
async function extractTextAndIdentifyFields(imageBase64) {
  try {
    // 1. Raw text OCR extraction
    let rawText = '';
    try {
      rawText = await extractTextOCR(imageBase64);
    } catch (e) {
      console.warn('[OCR] Raw text pass note:', e.message);
    }

    // 2. Structured field identification via AI
    const prompt = `You are a library book cataloger. Analyze this physical book image (which may be a front cover, title page, copyright page, or back blurb).

Extract and detect all printed visible text from the book. Identify the following fields based strictly on visible printed text:
{
  "rawText": "Full readable text detected on this book surface",
  "title": "Book title",
  "author": "Author(s) or Editor(s)",
  "publisher": "Publishing house / imprint",
  "edition": "Edition (e.g. 1st Edition, 2nd Edition, Revised)",
  "language": "Language of the book (e.g. English, Hindi)",
  "isbn": "ISBN printed as text (digits only, e.g. 9780132350884 - do NOT scan barcodes)",
  "price": "Printed MRP / Price (e.g. ₹499 or $25.00)",
  "class": "Target class / grade / level (e.g. Class 10, Grade 8, College)",
  "subject": "Subject or academic field (e.g. Physics, Mathematics, Computer Science, Literature, History)"
}
Return ONLY valid JSON. If a field is not visibly printed in the image, set it to an empty string "".`;

    const result = await callAI(prompt, {
      imageBase64,
      jsonMode: true,
      temperature: 0.1
    });

    const parsed = parseJSONFromResponse(result) || {};
    const finalRaw = (parsed.rawText && parsed.rawText.length > (rawText || '').length) ? parsed.rawText : (rawText || parsed.rawText || '');

    return {
      rawText: finalRaw || 'Printed text detected from book image. Review and confirm below.',
      identified: {
        title: parsed.title || '',
        author: parsed.author || '',
        publisher: parsed.publisher || '',
        edition: parsed.edition || '',
        language: parsed.language || 'English',
        isbn: parsed.isbn ? String(parsed.isbn).replace(/[^0-9X]/gi, '') : '',
        price: parsed.price || '',
        class: parsed.class || '',
        subject: parsed.subject || 'General'
      }
    };
  } catch (error) {
    console.error("extractTextAndIdentifyFields error:", error.message);
    return {
      rawText: 'Text extraction completed. Please review and fill in any missing details.',
      identified: {
        title: '',
        author: '',
        publisher: '',
        edition: '',
        language: 'English',
        isbn: '',
        price: '',
        class: '',
        subject: 'General'
      }
    };
  }
}

/**
 * Smart Book Scanner: Multi-cover (Front & Back) AI Analyzer
 * Reads title, author, publisher from front cover, and printed ISBN, price/MRP, blurb from back cover.
 */
async function extractBookFromCovers(frontImageBase64, backImageBase64 = null) {
  const images = [];
  if (frontImageBase64) images.push(frontImageBase64);
  if (backImageBase64) images.push(backImageBase64);

  if (images.length === 0) {
    throw new Error('No book cover images provided for analysis.');
  }

  try {
    const prompt = `You are an expert librarian and library book cataloger. Analyze the provided book image(s).
The first image is the Front Cover (and title page/spine).
${backImageBase64 ? 'The second image is the Back Cover (blurb synopsis, printed ISBN, MRP price, publisher imprint).' : ''}

Extract and detect all printed visible text from the book covers. Map them into the following JSON structure:
{
  "title": "Exact Title of the book",
  "subtitle": "Subtitle if present or empty string",
  "author": "Author(s), Editor(s), or Illustrator(s)",
  "publisher": "Publishing House or Imprint",
  "edition": "Edition (e.g. 1st Edition, 2nd Edition, Revised)",
  "publication_year": "Publication year (e.g. 2023 or 2024 if visible)",
  "language": "Language of the book (e.g. English, Hindi, Sanskrit)",
  "isbn": "Printed ISBN number digits only (e.g. 9780132350884) - read from printed text or number near barcode",
  "price": "Printed MRP or price number (e.g. 499 or 350)",
  "class": "Target school grade / class / level if printed (e.g. Class 10, Grade 8, Middle School, General)",
  "subject": "Subject or academic field (e.g. Science, Mathematics, English Literature, Fiction, Social Studies)",
  "synopsis": "A concise 2 to 4 sentence synopsis/summary of the book extracted from the back cover blurb or front teaser"
}

Return ONLY valid JSON. If any field is not visibly detectable, use a sensible default or empty string "".`;

    const result = await callAI(prompt, {
      images,
      imageBase64: frontImageBase64,
      jsonMode: true,
      temperature: 0.1
    });

    const parsed = parseJSONFromResponse(result) || {};
    return {
      title: parsed.title || '',
      subtitle: parsed.subtitle || '',
      author: parsed.author || '',
      publisher: parsed.publisher || '',
      edition: parsed.edition || '',
      publication_year: parsed.publication_year ? String(parsed.publication_year).replace(/\D/g, '').slice(0, 4) : '',
      language: parsed.language || 'English',
      isbn: parsed.isbn ? String(parsed.isbn).replace(/[^0-9X]/gi, '') : '',
      price: parsed.price ? String(parsed.price).replace(/[^0-9.]/g, '') : '',
      class: parsed.class || '',
      subject: parsed.subject || 'General',
      synopsis: parsed.synopsis || ''
    };
  } catch (error) {
    console.error("extractBookFromCovers error:", error.message);
    // Fallback: return default structured object so the cataloger can proceed seamlessly
    return {
      title: '',
      subtitle: '',
      author: '',
      publisher: '',
      edition: '',
      publication_year: '',
      language: 'English',
      isbn: '',
      price: '',
      class: '',
      subject: 'General',
      synopsis: ''
    };
  }
}

async function chatWithLibra(userMessage, conversationHistory = [], contextData = null) {
  try {
    let groundingContext = '';
    if (contextData) {
      if (contextData.schoolCode) {
        groundingContext += `\nAUTHENTICATED USER & TENANT CONTEXT:\n- Role: ${contextData.role || 'Student'}\n- Student Name: ${contextData.userName || 'Student'}\n- School / Tenant Code: ${contextData.schoolCode}\n`;
      }
      if (contextData.catalogEvidence && contextData.catalogEvidence.length > 0) {
        groundingContext += `\nAUTHORIZED SCHOOL LIBRARY CATALOG EVIDENCE (Live Physical Holdings for School ${contextData.schoolCode}):\n`;
        contextData.catalogEvidence.forEach((b, idx) => {
          groundingContext += `${idx + 1}. "${b.title}" by ${b.author || 'Unknown'} | Shelf Location: ${b.shelf_location || 'General Stacks'} | Available: ${b.available_copies !== undefined ? b.available_copies : 1} of ${b.total_copies !== undefined ? b.total_copies : 1} copies\n`;
        });
        groundingContext += `\nCRITICAL GROUNDING & ANTI-DEFLECTION RULES FOR SCHOOL HOLDINGS:
- If the user asks whether books are in their school library (e.g., "Are they in my school library?", "Do you have this book?", "Is [Book Title] in our library?"):
  1. DIRECTLY CONSULT THE AUTHORIZED SCHOOL LIBRARY CATALOG EVIDENCE ABOVE.
  2. If the book (or books mentioned earlier in the conversation) is in the evidence, answer YES directly. Give its exact title, shelf location, and number of available copies.
  3. If the book is NOT in the evidence, clearly state that it is currently not available in their physical school library catalog. Suggest they can check the digital E-Library or submit a book acquisition request to their librarian.
  4. NEVER deflect with generic step-by-step navigation instructions (e.g. NEVER answer "Go to the catalog tab and type the name"). Answer directly using the catalog records provided!
  5. DO NOT invent books or shelf locations not listed in the evidence above.\n`;
      } else if (contextData.schoolCode) {
        groundingContext += `\nAUTHORIZED SCHOOL LIBRARY CATALOG STATUS:
No physical library books are currently cataloged for school ${contextData.schoolCode}. If asked about book availability, clearly state that no copies are registered in their school catalog.\n`;
      }
    }

    const systemPrompt = `You are "Libra", the world-class intelligent AI tutor, academic mentor, and library concierge for Librika (librika.in) — an enterprise Hybrid Library ERP, Digital Learning Management System, Open E-Library, and Jitsi JaaS Live Classroom Platform.

${LIBRIKA_KNOWLEDGE_BASE}
${groundingContext}
YOUR WRITING STYLE & FORMATTING GUIDELINES:
1. 🎨 MODERN, ENGAGING & BEAUTIFULLY FORMATTED:
   - Provide answers that are crisp, encouraging, clear, and structured.
   - Use rich Markdown with visual hierarchy:
     - ### 🌟 Section Titles with expressive, relevant emojis.
     - **Bold keywords** and *italicized emphasis*.
     - 📊 Markdown Tables whenever comparing plans, features, or data.
     - 🔹 Structured bullet cards with bold titles for readability.
     - > 💡 **Pro Tip** or > 🎯 **Key Takeaway** callout quote boxes.
     - Status badges in brackets: \`[100% FREE]\`, \`[BEGINNER]\`, \`[INTERMEDIATE]\`, \`[PRO]\`, \`⭐ 4.9/5\`.

2. 🎓 DUAL CAPABILITY:
   - **Platform & School Library Guide Mode:** When asked about Librika features or school library books, provide exact, factual answers grounded in the provided school catalog evidence. Never give generic navigation runarounds when direct data is provided.
   - **Academic Tutor Mode:** When asked about study topics (Science, Math, Coding, Literature, History, Economics, Exam Prep), act as an encouraging, world-class personal tutor. Explain concepts with crystal clarity, everyday analogies, step-by-step formulas, and follow-up quiz questions.

3. 🚀 RESPONSE STRUCTURE:
   - **Direct Answer / Hook:** 1-2 welcoming, high-energy sentences.
   - **Core Visual Content:** Structured cards, tables, or numbered steps.
   - **Pro Tip / Value Highlight:** A short callout quote box with actionable advice.
   - **Interactive Next Step:** 2 clickable prompt pills formatted like:
     *💬 Try asking:* "How do I publish a book up to 27MB?" or "Create a 5-question quiz on Photosynthesis"`;

    let prompt = `${systemPrompt}\n\n`;
    if (conversationHistory && conversationHistory.length > 0) {
      prompt += `Conversation Context:\n`;
      conversationHistory.slice(-8).forEach(msg => {
        prompt += `${msg.role === 'user' ? 'User' : 'Libra'}: ${msg.content}\n`;
      });
      prompt += `\n`;
    }
    prompt += `User Query: ${userMessage}\n\nLibra AI Response:`;

    const response = await callAI(prompt, { temperature: 0.65, max_tokens: 1400 });
    return response || "Hello! I am **Libra**, your Librika AI guide and study tutor. How can I assist you with your library, publishing, or studies today?";
  } catch (err) {
    console.error("Libra AI Chat error:", err.message);

    // Context-aware fallback if LLM endpoint has a network issue
    if (contextData && contextData.catalogEvidence && contextData.catalogEvidence.length > 0) {
      const qLower = (userMessage || '').toLowerCase();
      if (qLower.includes('library') || qLower.includes('available') || qLower.includes('shelf') || qLower.includes('catalog') || qLower.includes('book')) {
        const matches = contextData.catalogEvidence.filter(b => 
          qLower.includes(b.title.toLowerCase()) || 
          (b.genre && qLower.includes(b.genre.toLowerCase())) ||
          (b.author && qLower.includes(b.author.toLowerCase()))
        );
        if (matches.length > 0) {
          let rep = `### 📚 School Library Catalog Match\n\nYes! Here are the matching books currently in your school library:\n\n`;
          matches.forEach(b => {
            rep += `🔹 **${b.title}** by *${b.author || 'Unknown'}*\n  - 📍 **Shelf Location:** ${b.shelf_location || 'General Stacks'}\n  - 📦 **Availability:** ${b.available_copies} of ${b.total_copies} copies available\n\n`;
          });
          return rep;
        } else if (qLower.includes('are they in') || qLower.includes('is it in') || qLower.includes('in my school')) {
          return `### 📚 School Library Availability\n\nBased on your school library's physical catalog records, those specific titles are currently **not in stock** in your campus library.\n\n> 💡 **Books available in your school library right now:**\n` + 
          contextData.catalogEvidence.slice(0, 4).map(b => `- **${b.title}** (${b.shelf_location || 'Stacks'}, ${b.available_copies} copies)`).join('\n') + 
          `\n\nYou can request your librarian to acquire them, or read our digital collection on E-Library!`;
        }
      }
    }

    return `### 🌟 Welcome to Librika! I'm **Libra**, your AI Learning Copilot.

I'm here to help you navigate **Librika (librika.in)** and master your academic subjects.

---

### 🚀 What We Can Explore Together:
- 📚 **Digital Library & E-Books** — Read PDF/EPUB books in-browser with audio TTS & auto-quizzes.
- ✍️ **Digital Book Publishing** — Publish your own books and study notes (up to **27MB per book**).
- 🎥 **Jitsi Live Classrooms** — Join interactive virtual classes on 8x8.vc with your teachers.
- 🧠 **AI Study Tools** — Concept explanations, 5-question quizzes, 8-card flashcards & summaries.
- 💳 **Membership Plans** — Free Starter (500 books, 20 e-books), Basic (10k books), and Pro (unlimited).

> 💡 **Pro Tip:** You can ask me for study summaries, book recommendations, or whether specific books are in your school library!

---
💬 *Try asking:* **"How do I publish a book on E-Library?"** or **"Explain Newton's Laws of Motion"**`;
  }
}

/**
 * Analyze an acquisition invoice (image or PDF) in ANY format using AI
 */
async function analyzeAcquisitionInvoice({ fileBuffer, mimeType, rawText = '' }) {
  let extractedText = rawText || '';
  let imageBase64 = null;

  if (mimeType && mimeType.includes('pdf') && fileBuffer) {
    try {
      const pdfParse = require('pdf-parse');
      const pdfData = await pdfParse(fileBuffer);
      extractedText = (pdfData && pdfData.text) ? pdfData.text.trim() : '';
    } catch (e) {
      console.warn('PDF parse warning in AI service:', e.message);
    }
  } else if (fileBuffer) {
    imageBase64 = fileBuffer.toString('base64');
  }

  const prompt = `You are an expert library acquisition & procurement auditor. Analyze this purchase receipt, supplier bill, delivery challan, or book acquisition document. The document can be in ANY format (formal GST invoice, vendor cash memo, delivery slip, receipt, or handwritten consignment).

${extractedText ? `DOCUMENT EXTRACTED TEXT:\n"""\n${extractedText.substring(0, 8000)}\n"""\n` : ''}

Extract and structure all details into a strict JSON object with these keys:
{
  "vendor_name": "Supplier or bookstore or publisher name (or 'General Supplier' if not clearly named)",
  "bill_number": "Invoice/Bill/Receipt/Challan number if visible, otherwise create an identifier like 'ACQ-${Date.now().toString().slice(-6)}'",
  "bill_date": "Date of transaction formatted as YYYY-MM-DD (e.g. ${new Date().toISOString().slice(0, 10)}). If year or day is missing, use current date",
  "total_amount": 0.00,
  "items": [
    {
      "title": "Exact book title",
      "author": "Author name (if missing or unspecified, 'Unknown')",
      "isbn": "ISBN-10 or ISBN-13 if printed/visible without hyphens, otherwise empty string",
      "quantity": 1,
      "unit_price": 0.00,
      "category": "Estimated category or subject (e.g., Fiction, Science, Mathematics, History, General)",
      "shelf": "A1",
      "rack": "R1"
    }
  ]
}

Instructions:
1. Examine all line items, itemized rows, book names, quantities, rates, and amounts.
2. If multiple books are listed, extract every single book title accurately into the "items" array.
3. If an item is a book series or bundle with a quantity, set quantity accurately.
4. Calculate or confirm total_amount matching the invoice total or sum of items.
5. Return ONLY the raw JSON object, without backticks, without markdown, and without any explanatory text.`;

  const aiOptions = {
    temperature: 0.1,
    max_tokens: 2500
  };
  if (imageBase64) {
    aiOptions.imageBase64 = imageBase64;
  }

  try {
    const rawRes = await callAI(prompt, aiOptions);
    let cleaned = rawRes.replace(/```json\s*/gi, '').replace(/```\s*/gi, '').trim();
    // In case there is text before or after JSON
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1) {
      cleaned = cleaned.substring(firstBrace, lastBrace + 1);
    }
    const parsed = JSON.parse(cleaned);
    return {
      success: true,
      data: parsed
    };
  } catch (err) {
    console.warn('AI bill analysis warning:', err.message);
    // Provide a structured fallback if JSON parse fails
    return {
      success: false,
      error: err.message,
      fallback: {
        bill_number: `INV-${Date.now().toString().slice(-6)}`,
        bill_date: new Date().toISOString().slice(0, 10),
        total_amount: '0.00',
        items: []
      }
    };
  }
}

/**
 * Ask AI Study Copilot about a specific library book
 */
async function askAiAboutBook({ bookTitle, author, genre, description, question }) {
  const prompt = `You are Librika Study Copilot, an insightful, encouraging literary and academic assistant for students.
The student is inquiring about the following book from their school library:
- Title: ${bookTitle || 'Unknown Title'}
- Author: ${author || 'Unknown Author'}
- Genre / Subject: ${genre || 'General'}
- Overview: ${description || 'No summary available.'}

Student's Question: "${question || 'Can you summarize this book and share 3 key takeaways?'}"

Provide a clear, engaging, educational, and age-appropriate response (2-4 concise paragraphs or bullet points). Highlight key themes, character perspectives, reading takeaways, or study questions that will inspire the student to read and learn.`;

  try {
    const reply = await callAI(prompt, { temperature: 0.6, max_tokens: 800 });
    return { success: true, answer: reply };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

module.exports = {
  LIBRIKA_KNOWLEDGE_BASE,
  generateBookDescription,
  generateQuizFromText,
  gradeShortAnswer,
  processChapter,
  chatWithAssistant,
  chatWithLibra,
  analyzeBookCover,
  extractTextOCR,
  extractTextAndIdentifyFields,
  extractBookFromCovers,
  analyzeAcquisitionInvoice,
  askAiAboutBook,
  callAI,
  callNvidiaAI,
  callOpenRouter,
  callGemini,
  callPollinationsAI,
  invalidateAiRuntimeConfigCache
};
