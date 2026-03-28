// profile.js (updated)
// Ensures display name shows & saves via Firebase, and uses same logout logic as dashboard (logout-btn)
// Defensive and compatible with both dashboard and profile pages

const $ = id => document.getElementById(id);

function fallbackToast(msg, isErr=false){
  const t = $('toast');
  if (!t){ console[msg && !isErr ? 'log' : 'warn']('[TOAST] ' + msg); return; }
  t.textContent = msg;
  t.className = isErr ? 'toast show error' : 'toast show';
  setTimeout(()=> { t.className = 'toast'; }, 2200);
}
const showToast = (msg, isErr=false) => {
  if (typeof window.showToast === 'function') return window.showToast(msg, isErr);
  return fallbackToast(msg, isErr);
};
const showLoader = () => $('loader')?.classList.add('active');
const hideLoader = () => $('loader')?.classList.remove('active');

document.addEventListener('DOMContentLoaded', () => {
  const els = {
    profileTrigger: $('profile-trigger'),
    profileModal: $('profileModal'),
    profileClose: $('profile-close'),
    avatarImg: $('profile-img'),
    avatarInput: $('avatar-input'),
    displayNameInput: $('profile-displayname'),
    saveBtn: $('save-profile'),
    userNameEl: $('user-name'), // header
    headerAvatar: $('user-avatar'),
    logoutHeaderBtn: $('logout-btn'), // dashboard header logout
    logoutCardLink: $('do-logout'),   // profile page logout link
    shareBtn: $('share-app') || $('share-link'),
    supportBtn: $('open-support'),
  };

  // Open profile page/modal on avatar click
  els.profileTrigger?.addEventListener('click', () => {
    if (els.profileModal) {
      els.profileModal.classList.add('open');
    } else {
      window.location.href = '/profile.html';
    }
  });

  els.profileClose?.addEventListener('click', () => els.profileModal?.classList.remove('open'));

  // Firebase auth handling
  const hasFirebase = typeof window !== 'undefined' && window.auth && window.db;
  let currentUser = null;
  let currentUserDoc = null;

  if (hasFirebase && typeof auth.onAuthStateChanged === 'function') {
    auth.onAuthStateChanged(async (u) => {
      if (!u) return;
      currentUser = u;
      try {
        const snap = await db.collection('users').doc(u.uid).get();
        if (snap.exists) currentUserDoc = snap.data();

        const name = (currentUserDoc && currentUserDoc.displayName) || u.displayName || 'User';
        if (els.userNameEl) els.userNameEl.textContent = name;
        if (els.displayNameInput) els.displayNameInput.value = name;

        const photoURL = (currentUserDoc && currentUserDoc.photoURL) || u.photoURL || 'images/app-logo.webp';
        if (els.avatarImg) els.avatarImg.src = photoURL;
        if (els.headerAvatar) els.headerAvatar.src = photoURL;
      } catch (err) {
        console.error('profile.js auth onchange error', err);
      }
    });
  } else {
    // Preview mode: populate display input if present
    if (els.displayNameInput && !els.displayNameInput.value) els.displayNameInput.value = 'User';
    if (els.userNameEl && !els.userNameEl.textContent) els.userNameEl.textContent = 'User';
  }

  // Avatar change (upload) - same as earlier, requires firebase.storage
  els.avatarInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!hasFirebase || !currentUser || typeof storage === 'undefined') {
      showToast('Storage not configured or user not loaded', true);
      e.target.value = '';
      return;
    }
    showLoader();
    try {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const fileRef = storage.ref().child(`avatars/${currentUser.uid}_${Date.now()}.${ext}`);
      await fileRef.put(file);
      const url = await fileRef.getDownloadURL();
      await db.collection('users').doc(currentUser.uid).update({ photoURL: url });
      await currentUser.updateProfile({ photoURL: url });
      if (els.avatarImg) els.avatarImg.src = url;
      if (els.headerAvatar) els.headerAvatar.src = url;
      showToast('Profile picture updated!');
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Upload failed', true);
    } finally {
      hideLoader();
      e.target.value = '';
    }
  });

  
  // Save display name (mirror dashboard/user.js pattern): try update -> fallback to set(merge)
  els.saveBtn?.addEventListener('click', async () => {
    const newName = (els.displayNameInput?.value || '').trim();
    if (!newName) return showToast('Display name cannot be empty', true);

    // use same loader/toast from user.js if available
    try { showLoader(); } catch(_) {}

    try {
      const uid = (currentUser && currentUser.uid) || (auth && auth.currentUser && auth.currentUser.uid);
      if (!uid) throw new Error('User not loaded');

      const userRef = db.collection('users').doc(uid);

      // First try update (like user.js does for other fields)
      try {
        await userRef.update({ displayName: newName });
      } catch (e) {
        console.warn('[PROFILE] update() failed, using set(merge):', e && e.message);
        await userRef.set({ displayName: newName }, { merge: true });
      }

      // Also keep Firebase Auth profile in sync (non-blocking if it fails)
      try { await auth.currentUser.updateProfile({ displayName: newName }); } catch (e) { console.warn('updateProfile warn:', e?.message); }

      // Re-read to confirm and refresh UI (same as dashboard style of using Firestore as source of truth)
      const snap = await userRef.get();
      const latest = snap.exists && snap.data().displayName ? snap.data().displayName : newName;
      if (els.userNameEl) els.userNameEl.textContent = latest;
      if (els.displayNameInput) els.displayNameInput.value = latest;
      showToast && showToast('Display name updated!');
    } catch (err) {
      console.error('[PROFILE] Display name save error:', err);
      showToast && showToast(err?.message || 'Could not save', true);
    } finally {
      try { hideLoader(); } catch(_) {}
    }
  });


  // Share button behavior
  els.shareBtn?.addEventListener('click', (e) => {
    e?.preventDefault?.();
    const data = { title: 'NINJA ESPORT', text: 'Join me on NINJA ESPORT — Compete, Win, and Earn!', url: 'https://turnabattle.fun' };
    if (navigator.share) navigator.share(data).catch(()=>{});
    else if (navigator.clipboard?.writeText) navigator.clipboard.writeText(data.url).then(()=> showToast('Link copied: ' + data.url));
    else window.location.href = data.url;
  });

  // Support
  els.supportBtn?.addEventListener('click', () => { window.location.href = '/chat.html'; });

  // Reuse dashboard logout logic: attach to both header logout-btn and profile do-logout
  const attachLogoutHandler = (el) => {
    if (!el) return;
    // if anchor, prevent default navigation
    if (el.tagName.toLowerCase() === 'a') el.setAttribute('href', '#');
    el.addEventListener('click', async (ev) => {
      ev?.preventDefault?.();
      ev?.stopPropagation?.();
      // Use same UX as user.js: show loader, then signOut, then redirect
      if (typeof auth === 'undefined' || typeof auth.signOut !== 'function') {
        // fallback
        window.location.href = '/index.html';
        return;
      }
      showLoader();
      try {
        await auth.signOut();
        showToast('Logged out');
        setTimeout(() => { window.location.href = '/index.html'; }, 250);
      } catch (err) {
        console.error('Logout failed', err);
        hideLoader();
        showToast(err && err.message ? err.message : 'Logout failed', true);
      }
    });
  };

  attachLogoutHandler(els.logoutHeaderBtn);
  attachLogoutHandler(els.logoutCardLink);

}); // DOMContentLoaded
