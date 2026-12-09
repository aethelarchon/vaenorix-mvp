# Vaenorix — লঞ্চ চেকলিস্ট (অবস্থা: ৯ ডিসেম্বর ২০২৬)

> নতুন চ্যাটে কাজ চালাতে চাইলে এই ফাইলটা আর প্রজেক্টের জিপ দিয়ে লিখুন: "এই চেকলিস্ট ধরে পরের ধাপ থেকে শুরু করো।"

## ✅ যা শেষ

- [x] XSS ঠিক করা (সব জায়গায় escape + `javascript:` লিংক বন্ধ)
- [x] eruda ও check.html সরানো
- [x] API: লগইন বাধ্যতামূলক, SSRF বন্ধ, rate limit, আপলোড যাচাই
- [x] ছবি আপলোডে লগইন টোকেন পাঠানো
- [x] Firestore Security Rules (প্রকাশিত)
- [x] শেয়ার আইডি crypto দিয়ে, `shared_by` সরানো
- [x] Google লগইন In production, API key referrer সীমা, 2FA
- [x] `vercel.json` সিকিউরিটি হেডার, 404, robots, sitemap
- [x] Privacy Policy, Terms, কুকি ব্যানার (Analytics সম্মতি ছাড়া বন্ধ)
- [x] Settings থেকে "Remove all shared links" ও "Delete my account"
- [x] মেমোরি মুছলে তার পাবলিক শেয়ারও মোছে

## 🔴 লঞ্চের আগে অবশ্যই (আপনার করা)

- [ ] **ধাপ ৫ ফাইল বসানোর পর টেস্ট** (নিচে "টেস্ট" অংশ দেখুন)
- [ ] **আইনজীবীকে** privacy.html ও terms.html একবার দেখিয়ে নিন (আমি আইনজীবী নই; বাংলাদেশের আইন ও ইউজারদের দেশ অনুযায়ী বদল লাগতে পারে)
- [ ] Google Cloud → Google Auth Platform → **Branding**: privacy ও terms লিংক বসান (`https://vaenorix-mvp.vercel.app/privacy.html` ও `/terms.html`)
- [ ] পুরনো টেস্ট শেয়ারগুলো Firebase Console → Firestore → `public_memories` থেকে হাতে মুছুন
- [ ] ৫-১০ জন বন্ধুকে দিয়ে ১ সপ্তাহ বিটা টেস্ট করান
- [ ] একটা আলাদা টেস্ট অ্যাকাউন্ট দিয়ে "Delete my account" একবার চালিয়ে দেখুন

## 🟠 লঞ্চের প্রথম সপ্তাহে

- [ ] **UptimeRobot** (ফ্রি) দিয়ে সাইট আপ আছে কিনা মনিটর করুন
- [ ] Vercel → Analytics চালু করুন
- [ ] Firebase → Firestore → Usage সপ্তাহে একবার দেখুন (Spark: দিনে ৫০ হাজার রিড)
- [ ] সাপোর্ট ইমেইলে কেউ লিখলে ৪৮ ঘণ্টার মধ্যে উত্তর দিন
- [ ] ফিডব্যাকের জন্য অ্যাপে একটা সহজ জায়গা রাখুন (ইমেইল লিংক যথেষ্ট)

## 🟡 পরে (ব্যবহারকারী বাড়লে)

- [ ] **ছবি স্টোরেজ**: ImgBB থেকে Firebase Storage/Cloudinary-তে যান (ImgBB-র ছবি পাবলিক লিংকে থাকে, আর অ্যাপ থেকে ছবি মোছা যায় না)
- [ ] **Rate limit**: Upstash Redis দিয়ে শক্ত করুন (এখনকার সীমা প্রতি সার্ভার ইনস্ট্যান্সে আলাদা)
- [ ] **Firebase App Check** (reCAPTCHA) কোডসহ চালু করুন
- [ ] **Service Worker**: `index.html`-এর "KILL SWITCH" ব্লকটা এখনো সব service worker মুছে দেয়, তাই অফলাইন PWA বন্ধ। চালু করতে চাইলে ওটা সরিয়ে `navigator.serviceWorker.register('/sw.js')` যোগ করতে হবে, আর ভালোভাবে টেস্ট করতে হবে
- [ ] মেমোরি লোডে পেজিনেশন (এখন সবগুলো একবারে পড়ে, খরচ বাড়ায়)
- [ ] `script.js` ছোট ফাইলে ভাগ করা
- [ ] এডিট করলে ট্যাগ আবার হিসাব করা
- [ ] টাকা আয় শুরু করলে: Vercel Pro প্ল্যান (Hobby-তে ব্যবসায়িক ব্যবহার নিষেধ), ট্রেড লাইসেন্স, ট্যাক্স, পেমেন্ট গেটওয়ে, রিফান্ড নীতি
- [ ] "Vaenorix" নামের ট্রেডমার্ক ও ডোমেইন আছে কিনা দেখুন

## 🌐 কাস্টম ডোমেইন কিনলে (৬টি জায়গায় বদলাতে হবে)

1. Vercel → Settings → Domains → ডোমেইন যোগ করুন
2. Firebase → Authentication → Settings → Authorized domains-এ নতুন ডোমেইন যোগ করুন
3. Google Cloud → Credentials → Browser key → Websites-এ `https://নতুন-ডোমেইন/*` যোগ করুন
4. `robots.txt` ও `sitemap.xml`-এর ঠিকানা বদলান
5. `index.html`-এর `og:url`, `og:image`, `twitter:image` বদলান, আর `og-image.png` ফাইলটা বানিয়ে রুটে রাখুন
6. `manifest.json`-এর আইকনগুলো নিজের আইকন দিয়ে বদলান (এখন icons8 ব্যবহার হচ্ছে, লাইসেন্স দেখে নিন)

## 🧪 ধাপ ৫ টেস্ট (ফাইল বসানোর পর)

1. সাইট খুলুন → নিচে কুকি ব্যানার আসবে → **Decline** চাপুন → রিফ্রেশে আর আসবে না
2. ফুটারে **Cookie settings** চাপলে ব্যানার আবার আসবে
3. ফুটারের **Privacy** ও **Terms** লিংক খুলছে কিনা
4. লগইন → প্রোফাইল ছবি → **Settings** → নিচে দুটো নতুন বাটন ও Privacy/Terms লিংক আছে কিনা
5. একটা মেমোরি **Share** করুন → লিংক incognito-তে খুলুন → কাজ করছে
6. Settings → **Remove all shared links** → ওই লিংক আবার খুললে "Memory not found"
7. একটা শেয়ার করা মেমোরি ডিলিট করুন → তার লিংকও বন্ধ
8. (আলাদা টেস্ট অ্যাকাউন্টে) **Delete my account** → `DELETE` লিখুন → Google-এ আবার নিশ্চিত করুন → অ্যাকাউন্ট চলে যায়
