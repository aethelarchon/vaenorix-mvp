// ==================== ACCOUNT TOOLS: শেয়ার বাতিল + অ্যাকাউন্ট ডিলিট ====================
// script.js-এর পরে লোড হয়। Settings মডালের বাটনগুলো এই ফাংশন ডাকে।
//
//  vxRemovePublicCopies(ids)  → নির্দিষ্ট মেমোরির (বা null হলে সবার) পাবলিক শেয়ার মুছে ফেলে
//  vxUnshareAll()             → "Remove all shared links" বাটন
//  vxDeleteAccount()          → "Delete my account" বাটন (স্থায়ীভাবে সব মুছে ফেলে)
(function () {
    'use strict';

    function toast(msg, isError) {
        if (typeof showToast === 'function') showToast(msg, !!isError);
        else console.log(msg);
    }

    function currentUserOrThrow() {
        var u = (window.auth && window.auth.currentUser) || window.currentUser;
        if (!u) throw new Error('Please sign in first');
        return u;
    }

    async function listShares(user) {
        var snap = await window.getDocs(window.collection(window.db, 'users/' + user.uid + '/shares'));
        return snap.docs.map(function (d) {
            var data = d.data() || {};
            return { id: d.id, memoryId: data.memoryId };
        });
    }

    // পাবলিক কপি আগে, তারপর মালিকানা রেকর্ড (Firestore rules এই ক্রম চায়)
    async function removeShares(user, memoryIds) {
        var shares = await listShares(user);
        if (memoryIds) {
            var wanted = {};
            memoryIds.forEach(function (id) { wanted[String(id)] = true; });
            shares = shares.filter(function (s) { return wanted[String(s.memoryId)]; });
        }
        var removed = 0, failed = 0;
        for (var i = 0; i < shares.length; i++) {
            try {
                await window.deleteDoc(window.doc(window.db, 'public_memories', shares[i].id));
                await window.deleteDoc(window.doc(window.db, 'users/' + user.uid + '/shares', shares[i].id));
                removed++;
            } catch (e) {
                failed++;
                console.error('Share remove failed:', shares[i].id, e);
            }
        }
        return { removed: removed, failed: failed };
    }

    // মেমোরি ডিলিটের সময় কল হয়। কখনো error ছোঁড়ে না, যাতে মূল ডিলিট আটকে না যায়।
    window.vxRemovePublicCopies = async function (memoryIds) {
        try {
            var user = currentUserOrThrow();
            return await removeShares(user, memoryIds);
        } catch (e) {
            console.error('vxRemovePublicCopies:', e);
            return { removed: 0, failed: 0 };
        }
    };

    window.vxUnshareAll = async function () {
        if (!confirm('Remove all your shared links? Anyone who has a link will no longer be able to open it.')) return;
        try {
            var user = currentUserOrThrow();
            var r = await removeShares(user, null);
            if (r.failed > 0) toast('Removed ' + r.removed + ' link(s), ' + r.failed + ' failed. Try again.', true);
            else toast(r.removed > 0 ? 'Removed ' + r.removed + ' shared link(s)' : 'You have no shared links');
        } catch (e) {
            console.error(e);
            toast('Could not remove shared links', true);
        }
    };

    window.vxDeleteAccount = async function () {
        // prompt() সরাসরি ক্লিকের ভেতরেই চালাতে হবে, নইলে পরের লগইন-পপআপ ব্রাউজার আটকে দেয়
        var typed = prompt('This permanently deletes your account, all your memories and all your shared links. This cannot be undone.\n\nType DELETE to confirm:');
        if (typed === null) return;
        if (String(typed).trim() !== 'DELETE') {
            toast('Cancelled. You must type DELETE exactly.', true);
            return;
        }

        var user;
        try {
            user = currentUserOrThrow();
        } catch (e) {
            toast('Please sign in first', true);
            return;
        }

        try {
            // ধাপ ১: আবার লগইন যাচাই (Firebase এটা চায়, নইলে অ্যাকাউন্ট মোছা যায় না)।
            // এটা ব্যর্থ হলে এখনো কিছু মোছা হয়নি, তাই নিরাপদ।
            toast('Please confirm with Google...');
            await window.reauthenticateWithPopup(user, new window.GoogleAuthProvider());

            toast('Deleting your data...');

            // ধাপ ২: শেয়ার করা সব পাবলিক কপি
            var r = await removeShares(user, null);
            if (r.failed > 0) throw new Error('Could not remove all shared links');

            // ধাপ ৩: সব মেমোরি
            var snap = await window.getDocs(window.collection(window.db, 'users/' + user.uid + '/memories'));
            for (var i = 0; i < snap.docs.length; i++) {
                await window.deleteDoc(window.doc(window.db, 'users/' + user.uid + '/memories', snap.docs[i].id));
            }

            // ধাপ ৪: অ্যাকাউন্ট নিজে (সবার শেষে, কারণ এরপর আর ডেটা মোছার অনুমতি থাকে না)
            await window.deleteUser(user);

            try { localStorage.removeItem('vaenorix_memories_' + user.uid); } catch (e) { /* ignore */ }
            toast('Your account has been deleted');
            setTimeout(function () { location.reload(); }, 1200);
        } catch (e) {
            console.error('Delete account error:', e);
            var code = e && e.code ? e.code : '';
            if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
                toast('Cancelled. Nothing was deleted.', true);
            } else if (code === 'auth/popup-blocked') {
                toast('Popup blocked. Allow popups and try again.', true);
            } else {
                toast('Could not finish deleting. Please try again, or email us for help.', true);
            }
        }
    };

    // Settings মডালের নতুন বাটনের স্টাইল (style.css না ছুঁয়েই)
    var st = document.createElement('style');
    st.textContent =
        '.settings-danger{margin:16px 0 8px;padding-top:14px;border-top:1px solid rgba(255,255,255,.1);display:flex;flex-direction:column;gap:10px}' +
        '.settings-legal{font-size:13px;color:#9ca3af;text-align:center}.settings-legal a{color:#a78bfa}' +
        '.settings-danger-btn{width:100%;padding:12px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#e5e7eb;font-size:14px;font-weight:600;cursor:pointer}' +
        '.settings-danger-btn.danger{border-color:#dc2626;color:#f87171}';
    document.head.appendChild(st);
})();
