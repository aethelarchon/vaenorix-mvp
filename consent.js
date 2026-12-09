// ==================== COOKIE / ANALYTICS CONSENT ====================
// Google Analytics ডিফল্টে বন্ধ। ইউজার "Accept" দিলেই শুধু লোড হয়।
// পছন্দ browser-এ (localStorage) সংরক্ষিত থাকে; ফুটারের "Cookie settings" লিংকে আবার বদলানো যায়।
(function () {
    'use strict';

    var KEY = 'vx_consent';
    var GA_ID = 'G-ZCNV92D19B';
    var gaLoaded = false;

    function getChoice() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
    function setChoice(v) { try { localStorage.setItem(KEY, v); } catch (e) { /* প্রাইভেট মোড */ } }

    function loadAnalytics() {
        if (gaLoaded) return;
        gaLoaded = true;
        window['ga-disable-' + GA_ID] = false;
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { window.dataLayer.push(arguments); };
        window.gtag('js', new Date());
        window.gtag('config', GA_ID, { anonymize_ip: true });
        var s = document.createElement('script');
        s.async = true;
        s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
        document.head.appendChild(s);
    }

    function disableAnalytics() {
        window['ga-disable-' + GA_ID] = true;
        // আগে Accept করা থাকলে তার তৈরি কুকিগুলো মুছে ফেলি
        document.cookie.split(';').forEach(function (c) {
            var name = c.split('=')[0].trim();
            if (name === '_ga' || name.indexOf('_ga_') === 0 || name === '_gid' || name.indexOf('_gat') === 0) {
                var past = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
                document.cookie = past;
                document.cookie = past + '; domain=' + location.hostname;
                document.cookie = past + '; domain=.' + location.hostname;
            }
        });
    }

    function injectStyle() {
        if (document.getElementById('vxConsentStyle')) return;
        var st = document.createElement('style');
        st.id = 'vxConsentStyle';
        st.textContent =
            '#vxConsent{position:fixed;left:12px;right:12px;bottom:12px;z-index:99999;max-width:560px;margin:0 auto;' +
            'background:#1a1a2e;color:#e5e7eb;border:1px solid #3b3b5c;border-radius:14px;padding:16px;' +
            'box-shadow:0 10px 40px rgba(0,0,0,.5);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}' +
            '#vxConsent p{margin:0 0 12px}#vxConsent a{color:#a78bfa}' +
            '#vxConsent .vx-row{display:flex;gap:8px}' +
            '#vxConsent button{flex:1;padding:11px 14px;border-radius:10px;border:1px solid #4b4b70;background:transparent;color:#fff;font-weight:600;font-size:14px;cursor:pointer}' +
            '#vxConsent button.vx-accept{background:#8b5cf6;border-color:#8b5cf6}';
        document.head.appendChild(st);
    }

    function closeBanner() {
        var el = document.getElementById('vxConsent');
        if (el) el.remove();
    }

    function showBanner() {
        closeBanner();
        injectStyle();

        var box = document.createElement('div');
        box.id = 'vxConsent';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-label', 'Cookie consent');

        var p = document.createElement('p');
        p.appendChild(document.createTextNode('We use optional analytics cookies (Google Analytics) to understand how Vaenorix is used. The app works fully without them. '));
        var a = document.createElement('a');
        a.href = '/privacy.html';
        a.textContent = 'Privacy Policy';
        p.appendChild(a);
        p.appendChild(document.createTextNode('.'));

        var row = document.createElement('div');
        row.className = 'vx-row';

        var decline = document.createElement('button');
        decline.type = 'button';
        decline.textContent = 'Decline';
        decline.onclick = function () { setChoice('denied'); disableAnalytics(); closeBanner(); };

        var accept = document.createElement('button');
        accept.type = 'button';
        accept.className = 'vx-accept';
        accept.textContent = 'Accept';
        accept.onclick = function () { setChoice('granted'); loadAnalytics(); closeBanner(); };

        row.appendChild(decline);
        row.appendChild(accept);
        box.appendChild(p);
        box.appendChild(row);
        document.body.appendChild(box);
    }

    // ফুটারের "Cookie settings" লিংক
    document.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('#cookieSettingsLink') : null;
        if (t) { e.preventDefault(); showBanner(); }
    });

    function init() {
        var c = getChoice();
        if (c === 'granted') loadAnalytics();
        else if (c === 'denied') disableAnalytics();
        else showBanner();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    window.vxOpenConsent = showBanner;
})();
