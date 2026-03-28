
/**
 * referral-override-fix.js
 * Fix: "Firebase not ready" by resolving firebase auth/firestore directly,
 * and waiting for initialization before use.
 */
(function(){
  function showToast(msg, isErr) {
    try { if (typeof window.showToast === "function") return window.showToast(msg, !!isErr); } catch(_) {}
    try {
      const t = document.getElementById("toast");
      if (t) { t.textContent = msg || ""; t.className = isErr ? "toast show error" : "toast show"; setTimeout(()=>{ t.className="toast"; }, 2500); }
      else { console[isErr ? "warn" : "log"](msg); }
    } catch(_) {}
  }
  function showLoader(){ try{ document.getElementById("loader")?.classList.add("active"); }catch(_){} }
  function hideLoader(){ try{ document.getElementById("loader")?.classList.remove("active"); }catch(_){} }
  function fv(){ try { return (firebase && firebase.firestore && firebase.firestore.FieldValue) || window.FieldValue; } catch(_) { return null; } }
  function auth(){ try { return (window.auth && typeof window.auth.currentUser !== "undefined") ? window.auth : (firebase && firebase.auth && firebase.auth()); } catch(_) { return null; } }
  function db(){ try { return (window.db && typeof window.db.collection === "function") ? window.db : (firebase && firebase.firestore && firebase.firestore()); } catch(_) { return null; } }
  function appReady(){ try { return !!(window.firebase && firebase.apps && firebase.apps.length); } catch(_) { return false; } }

  // wait until firebase.initializeApp has run
  function waitForFirebase(maxMs=4000){
    return new Promise((resolve,reject)=>{
      const start = Date.now();
      (function tick(){
        if (appReady() && auth() && db() && fv()) return resolve(true);
        if (Date.now()-start > maxMs) return reject(new Error("Firebase not ready"));
        setTimeout(tick, 80);
      })();
    });
  }

  function setupProfileShareOverride() {
    const shareBtn = document.getElementById("share-app");
    if (!shareBtn) return;
    const clone = shareBtn.cloneNode(true); shareBtn.parentNode.replaceChild(clone, shareBtn);
    const btn = document.getElementById("share-app");

    btn.addEventListener("click", async function(e){
      e.preventDefault(); e.stopImmediatePropagation();
      showLoader();
      try {
        await waitForFirebase();

        const _auth = auth();
        const _db   = db();
        const _fv   = fv();
        const u = _auth.currentUser;
        if (!u) { hideLoader(); showToast("Please login first", true); return; }

        const code = Math.random().toString(36).slice(2, 8).toUpperCase();
        await _db.collection("referrals").doc(code).set({
          ownerUid: u.uid,
          createdAt: _fv.serverTimestamp(),
          used: false
        });

        const baseUrl = "https://turnabattle.fun";
        const shareUrl = `${baseUrl}?ref=${code}`;
        const data = {
          title: "SOUL ESPORT ",
          text: "Use my code to get up to ₹50 bonus!",
          url: shareUrl
        };

        if (navigator.share) {
          await navigator.share(data).catch(()=>{});
        } else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(`${data.text}\n${shareUrl}`);
          showToast("Invite link copied!");
        } else {
          prompt("Copy your invite message:", `${data.text}\n${shareUrl}`);
        }
      } catch (err) {
        console.error("[REFERRAL] share err:", err);
        showToast(err?.message || "Could not create invite", true);
      } finally { hideLoader(); }
    }, true);
  }

  function setupRegisterOverride(){
    const form = document.getElementById("register-form");
    if (!form) return;
    form.addEventListener("submit", async function(e){
      e.preventDefault(); e.stopImmediatePropagation();
      showLoader();
      try {
        await waitForFirebase();

        const _auth = auth();
        const _db   = db();
        const _fv   = fv();

        const name  = (document.getElementById("reg-name")?.value || "").trim();
        const email = (document.getElementById("reg-email")?.value || "").trim();
        const pass  = (document.getElementById("reg-password")?.value || "").trim();
        const urlCode = new URLSearchParams(location.search).get("ref");
        const manualCode = (document.getElementById("reg-invite")?.value || "").trim();
        const inviteCode = (manualCode || urlCode || "").toUpperCase();

        const cred = await _auth.createUserWithEmailAndPassword(email, pass);
        const user = cred.user;
        const userRef = _db.collection("users").doc(user.uid);
        const refRef  = inviteCode ? _db.collection("referrals").doc(inviteCode) : null;

        await _db.runTransaction(async (t) => {
          let wallet = { balance: 0, deposited: 0, winnings: 0, bonus: 0 };
          if (refRef) {
            const refSnap = await t.get(refRef);
            if (refSnap.exists) {
              const refData = refSnap.data();
              const isSelf = refData.ownerUid === user.uid;
              if (!refData.used && !isSelf) {
                wallet.balance += 4;
                wallet.deposited += 4;
                t.delete(refRef);
              }
            }
          }
          t.set(userRef, {
            displayName: name,
            email: email,
            wallet,
            gameUID: "",
            banned: false,
            banReason: "",
            role: "user",
            createdAt: _fv.serverTimestamp()
          });
        });
      } catch (err) {
        console.error("[REFERRAL] register err:", err);
        showToast(err?.message || "Registration failed", true);
      } finally { hideLoader(); }
    }, true);
  }

  document.addEventListener("DOMContentLoaded", function(){
    try { setupProfileShareOverride(); } catch(e){ console.warn(e); }
    try { setupRegisterOverride(); } catch(e){ console.warn(e); }
  });
})();
