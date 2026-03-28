/**
 * google-auth.js
 * Adds Google Sign-In/Sign-Up buttons and logic.
 * Works with Firebase v8 + Firestore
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
  function fv(){ try { return (firebase.firestore && firebase.firestore.FieldValue) || window.FieldValue; } catch(_) { return null; } }
  function auth(){ try { return firebase.auth(); } catch(_) { return null; } }
  function db(){ try { return firebase.firestore(); } catch(_) { return null; } }

  async function waitForFirebase(maxMs=4000){
    return new Promise((resolve,reject)=>{
      const start = Date.now();
      (function tick(){
        if (firebase.apps.length && auth() && db()) return resolve(true);
        if (Date.now()-start > maxMs) return reject(new Error("Firebase not ready"));
        setTimeout(tick, 100);
      })();
    });
  }

  async function handleGoogleSignIn(){
    showLoader();
    try {
      await waitForFirebase();
      const _auth = auth();
      const _db = db();
      const _fv = fv();
      const provider = new firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });

      const cred = await _auth.signInWithPopup(provider);
      const user = cred.user;
      const userRef = _db.collection("users").doc(user.uid);
      const snap = await userRef.get({ source: "server" });
      const isFirst = !snap.exists;

      let wallet = snap.exists && snap.data().wallet ? snap.data().wallet : { balance:0, deposited:4, winnings:0, bonus:0 };
      const displayName = user.displayName || "User";

      if (isFirst) {
        const code = new URLSearchParams(location.search).get("ref");
        if (code) {
          const refRef = _db.collection("referrals").doc(code.toUpperCase());
          await _db.runTransaction(async (t)=>{
            let w = { ...wallet };
            const refSnap = await t.get(refRef);
            if (refSnap.exists) {
              const data = refSnap.data();
              if (!data.used && data.ownerUid !== user.uid) {
                w.balance += 4;
                w.deposited += 4;
                t.delete(refRef);
              }
            }
            t.set(userRef,{
              displayName, email:user.email, wallet:w, gameUID:"",
              banned:false, banReason:"", role:"user",
              createdAt:_fv?_fv.serverTimestamp():new Date()
            },{merge:true});
          });
        } else {
          await userRef.set({
            displayName, email:user.email, wallet,
            gameUID:"", banned:false, banReason:"", role:"user",
            createdAt:_fv?_fv.serverTimestamp():new Date()
          },{merge:true});
        }
      }
      showToast("Signed in with Google!");
    } catch(err){
      console.error("Google Sign-In error", err);
      showToast(err.message || "Google Sign-In failed", true);
    } finally { hideLoader(); }
  }

  function addButtons(){
    const loginForm=document.getElementById("login-form");
    const registerForm=document.getElementById("register-form");
    if(loginForm && !document.getElementById("google-login")){
      const btn=document.createElement("button");
      btn.type="button"; btn.id="google-login";
      btn.className="btn btn-ghost"; btn.style.marginTop="10px";
      btn.innerText="Sign in with Google";
      btn.onclick=handleGoogleSignIn;
      loginForm.appendChild(btn);
    }
    if(registerForm && !document.getElementById("google-register")){
      const btn=document.createElement("button");
      btn.type="button"; btn.id="google-register";
      btn.className="btn btn-ghost"; btn.style.marginTop="10px";
      btn.innerText="Register with Google";
      btn.onclick=handleGoogleSignIn;
      registerForm.appendChild(btn);
    }
  }

  document.addEventListener("DOMContentLoaded", addButtons);
})();

