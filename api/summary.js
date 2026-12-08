// ==================== /api/summary — ওয়েবপেজের AI সামারি (HuggingFace) ====================
// নিরাপত্তা: লগইন বাধ্যতামূলক, কড়া rate limit (এটা টাকা/কোটা খরচ করে), SSRF-নিরাপদ fetch।
//
// জরুরি: HuggingFace-এর পুরনো এন্ডপয়েন্ট (api-inference.huggingface.co) আর সাপোর্টেড না।
// নতুন এন্ডপয়েন্ট ডিফল্টে router.huggingface.co ধরা হয়েছে। ঠিকানা বদলাতে হলে Vercel env-এ HF_SUMMARY_URL দিন।
// HUGGINGFACE_TOKEN-এ "Inference Providers" অনুমতিসহ fine-grained টোকেন লাগবে।

import {
  HttpError, requireUser, rateLimit, readJson, sendError,
  safeFetchText, decodeEntities
} from './_lib.js';

const HF_URL = process.env.HF_SUMMARY_URL ||
  'https://router.huggingface.co/hf-inference/models/facebook/bart-large-cnn';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const uid = await requireUser(req);
    rateLimit('summary:' + uid, 5, 60 * 1000); // প্রতি ইউজার প্রতি মিনিটে ৫টি

    const token = process.env.HUGGINGFACE_TOKEN;
    if (!token) throw new HttpError(500, 'AI summary is not configured on the server');

    const { url } = readJson(req);
    if (!url || typeof url !== 'string' || url.length > 2048) {
      throw new HttpError(400, 'URL is required');
    }

    const page = await safeFetchText(url, {
      timeoutMs: 8000,
      maxBytes: 1024 * 1024,
      userAgent: 'Vaenorix-Summary-Bot/1.0'
    });

    // script/style আগে বাদ, তারপর ট্যাগ বাদ, তারপর HTML entity ঠিক করা
    const text = decodeEntities(
      page.text
        .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]*>/g, ' ')
    ).replace(/\s+/g, ' ').trim().slice(0, 3000);

    if (text.length < 100) {
      throw new HttpError(400, 'Not enough text to summarize');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    let hfResponse;
    try {
      hfResponse = await fetch(HF_URL, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Authorization': 'Bearer ' + token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ inputs: text, parameters: { truncation: 'longest_first' } })
      });
    } catch (e) {
      if (e && e.name === 'AbortError') throw new HttpError(504, 'Request timed out');
      throw new HttpError(502, 'AI service is unreachable');
    } finally {
      clearTimeout(timer);
    }

    let data = null;
    try { data = await hfResponse.json(); } catch { /* JSON নয় */ }

    if (!hfResponse.ok) {
      const msg = data && typeof data.error === 'string' ? data.error : '';
      if (hfResponse.status === 503 || /loading/i.test(msg)) {
        throw new HttpError(503, 'AI model is loading, please try again in 20 seconds');
      }
      if (hfResponse.status === 401 || hfResponse.status === 403) {
        console.error('HuggingFace auth error — টোকেন বা অনুমতি যাচাই করুন');
      }
      throw new HttpError(502, 'AI service error');
    }

    const summary = Array.isArray(data) ? data[0]?.summary_text : data?.summary_text;
    res.status(200).json({ summary: summary || 'Could not generate summary' });
  } catch (err) {
    return sendError(res, err, 'Failed to generate summary');
  }
}
