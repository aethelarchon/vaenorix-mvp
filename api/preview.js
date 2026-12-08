// ==================== /api/preview — লিংকের প্রিভিউ (title, description, image) ====================
// নিরাপত্তা: ১) লগইন বাধ্যতামূলক  ২) rate limit  ৩) SSRF-নিরাপদ fetch (_lib.js)  ৪) আউটপুটের দৈর্ঘ্য সীমিত
// মনে রাখবেন: এখান থেকে ফেরত যাওয়া টেক্সট অবিশ্বস্ত। ফ্রন্টএন্ডে বসানোর আগে escapeHtml লাগে (script.js-এ লাগানো আছে)।

import {
  HttpError, requireUser, rateLimit, readJson, sendError,
  safeFetchText, parseMeta, decodeEntities
} from './_lib.js';

const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const uid = await requireUser(req);
    rateLimit('preview:' + uid, 30, 60 * 1000); // প্রতি ইউজার প্রতি মিনিটে ৩০টি

    const { url } = readJson(req);
    if (!url || typeof url !== 'string' || url.length > 2048) {
      throw new HttpError(400, 'URL is required');
    }

    const page = await safeFetchText(url, {
      timeoutMs: 5000,
      maxBytes: 500 * 1024,
      userAgent: 'Vaenorix-Preview-Bot/1.0'
    });

    // HTML না হলে (ছবি, PDF ইত্যাদি) শুধু হোস্টের নাম দেখাই
    if (!page.contentType.includes('html')) {
      return res.status(200).json({ title: new URL(page.finalUrl).hostname, description: '', image: null, url });
    }

    const meta = parseMeta(page.text);
    const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(page.text);

    const title = clip(meta['og:title'] || (titleTag ? decodeEntities(titleTag[1]) : '') || new URL(page.finalUrl).hostname, 200);
    const description = clip(meta['og:description'] || meta['description'] || '', 300);

    // ছবির লিংক: আপেক্ষিক হলে পূর্ণ করা, আর শুধু http/https রাখা
    let image = null;
    if (meta['og:image']) {
      try {
        const img = new URL(meta['og:image'], page.finalUrl);
        if ((img.protocol === 'http:' || img.protocol === 'https:') && img.href.length <= 2048) image = img.href;
      } catch { /* খারাপ লিংক উপেক্ষা */ }
    }

    return res.status(200).json({ title, description, image, url });
  } catch (err) {
    return sendError(res, err, 'Failed to fetch preview');
  }
}
