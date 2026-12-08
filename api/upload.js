// ==================== /api/upload — স্ক্রিনশট আপলোড (ImgBB) ====================
// নিরাপত্তা: লগইন বাধ্যতামূলক (Firebase টোকেন নিজেই যাচাই হয়, কোড বা কী হার্ডকোড নেই),
// rate limit, ফাইলের সাইজ ও ধরন যাচাই (শুধু JPEG/PNG/WebP), ImgBB কী ইউআরএলে নয় বডিতে যায়।
//
// Vercel env-এ লাগবে: IMGBB_API_KEY

import { HttpError, requireUser, rateLimit, readJson, sendError } from './_lib.js';

const MAX_BYTES = 2 * 1024 * 1024; // ২MB

// ফাইলের শুরুর বাইট দেখে আসল ধরন চেনা (ফাইলের নামে বা দাবিতে ভরসা নেই)
function detectImageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const uid = await requireUser(req);
    rateLimit('upload:' + uid, 10, 60 * 1000); // প্রতি ইউজার প্রতি মিনিটে ১০টি

    const { image } = readJson(req);
    if (!image || typeof image !== 'string') {
      throw new HttpError(400, 'Image is required');
    }

    // base64 স্ট্রিংয়ের দৈর্ঘ্য দিয়ে আগেই বড় ফাইল ফিরিয়ে দেওয়া (পুরো ডিকোড করার আগে)
    if (image.length > Math.ceil(MAX_BYTES * 4 / 3) + 8) {
      throw new HttpError(413, 'Image is too large. Maximum size is 2MB.');
    }
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image)) {
      throw new HttpError(400, 'Invalid image data');
    }

    const buf = Buffer.from(image, 'base64');
    if (buf.length > MAX_BYTES) {
      throw new HttpError(413, 'Image is too large. Maximum size is 2MB.');
    }
    if (!detectImageType(buf)) {
      throw new HttpError(400, 'Only JPEG, PNG or WebP images are allowed');
    }

    const apiKey = process.env.IMGBB_API_KEY;
    if (!apiKey) {
      console.error('IMGBB_API_KEY is not set');
      throw new HttpError(500, 'Image upload is not configured on the server');
    }

    const form = new URLSearchParams();
    form.append('key', apiKey);   // কী বডিতে যায়, URL-এ নয় (লগে ফাঁস হয় না)
    form.append('image', image);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    let r;
    try {
      r = await fetch('https://api.imgbb.com/1/upload', {
        method: 'POST',
        body: form,
        signal: controller.signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      });
    } catch (e) {
      if (e && e.name === 'AbortError') throw new HttpError(504, 'Upload timed out');
      throw new HttpError(502, 'Failed to upload image');
    } finally {
      clearTimeout(timer);
    }

    let data = null;
    try { data = await r.json(); } catch { /* JSON নয় */ }

    if (!r.ok || !data || !data.success) {
      console.error('ImgBB error:', r.status, data && data.error && data.error.message);
      throw new HttpError(502, 'Image upload failed');
    }

    // ImgBB-র পুরো রেসপন্স নয়, শুধু যা লাগে তা ফেরত দিই
    return res.status(200).json({
      success: true,
      data: {
        url: data.data.url,
        delete_url: data.data.delete_url || null
      }
    });
  } catch (err) {
    return sendError(res, err, 'Failed to upload image');
  }
}
