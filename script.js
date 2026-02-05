/* script.js â Signup/Login -> create Firestore user doc (doc id = username) and redirect to /home/index.html
   Behavior:
   - Loads Firebase UMD (compat) dynamically
   - On Sign up:
       - If user provided email => create Firebase Auth user with that email and password
       - If user did NOT provide email => uses <username>@example.com as auto-email and creates Firebase Auth user with provided password
       - After creating (or signing in) the script writes a Firestore doc at collection 'users' with doc id = username (fields as requested)
       - Field "Password" is set to null in Firestore (we do not store raw password)
   - On Log in:
       - If loginId contains '@' -> login by email via Firebase Auth
       - Else -> treat loginId as username and attempt sign-in using username@example.com and the password (the auto-email used at signup)
         If that fails but user doc exists, fallback to local session and redirect
   - After successful signup/login -> redirect to /home/index.html
   NOTE: Using username@example.com ensures unique synthetic emails; using same example@gmail.com would prevent creating multiple accounts.
*/

/* Utilities */
function computeAge(birthDate) {
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) age--;
  return age;
}
function computeAgeCategory(birthDate) {
  const age = computeAge(birthDate);
  if (age >= 7 && age <= 10) return "7-10";
  if (age >= 11 && age <= 13) return "11-13";
  if (age >= 14 && age <= 17) return "14-17";
  return "18+";
}

/* Load Firebase UMD compat scripts (app, auth, firestore) */
async function loadFirebaseCompat(firebaseConfig) {
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => res();
      s.onerror = () => rej(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  await loadScript('https://www.gstatic.com/firebasejs/9.22.2/firebase-app-compat.js');
  await loadScript('https://www.gstatic.com/firebasejs/9.22.2/firebase-auth-compat.js');
  await loadScript('https://www.gstatic.com/firebasejs/9.22.2/firebase-firestore-compat.js');

  if (!window.firebase || !firebase.initializeApp) throw new Error('Firebase not available after loading libs');

  const app = firebase.initializeApp(firebaseConfig);
  const auth = firebase.auth();
  const db = firebase.firestore();

  return { app, auth, db, firebase };
}

/* UI: attach modal handlers (works without firebase loaded too) */
document.addEventListener('DOMContentLoaded', () => {
  // footer year
  try {
    const y = new Date().getFullYear();
    const yEl = document.getElementById('year');
    const y404 = document.getElementById('year404');
    if (yEl) yEl.textContent = y;
    if (y404) y404.textContent = y;
  } catch(e){}

  // modal rendering and behaviour (same as earlier)
  const modal = document.getElementById('modal');
  const authContent = document.getElementById('authContent');
  const modalTitle = document.getElementById('modalTitle');
  const loginBtn = document.getElementById('loginBtn');
  const signupBtn = document.getElementById('signupBtn');
  const ctaCreate = document.getElementById('ctaCreate');
  const closeModal = document.getElementById('closeModal');
  const switchLogin = document.getElementById('switchLogin');
  const switchSignup = document.getElementById('switchSignup');

  function setModalVisible(visible) {
    if (!modal) return;
    modal.setAttribute('aria-hidden', visible ? 'false' : 'true');
  }

  function renderLogin() {
    if (!authContent || !modalTitle) return;
    modalTitle.textContent = 'Log in to RainbowBlox';
    authContent.innerHTML = `
      <form id="loginForm" class="form" autocomplete="on">
        <label>
          Email or Username
          <input name="loginId" type="text" placeholder="you@example.com or username" required>
        </label>
        <label>
          Password
          <input name="password" type="password" placeholder="â˘â˘â˘â˘â˘â˘" required>
        </label>
        <div class="form-actions">
          <button class="btn btn-primary" type="submit">Log in</button>
          <button class="btn btn-outline" id="cancelAuth" type="button">Cancel</button>
        </div>
      </form>
    `;
    if (switchLogin && switchSignup) {
      switchLogin.classList.add('btn-primary'); switchLogin.classList.remove('btn-outline');
      switchSignup.classList.remove('btn-primary'); switchSignup.classList.add('btn-outline');
    }
  }

  function renderSignup() {
    if (!authContent || !modalTitle) return;
    modalTitle.textContent = 'Create your RainbowBlox account';
    authContent.innerHTML = `
      <form id="signupForm" class="form" autocomplete="on">
        <label>
          Username
          <input name="username" type="text" placeholder="CoolPlayer123" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]+">
        </label>

        <small class="muted">3â20 characters Âˇ letters, numbers and underscore only</small>

        <label>
          Email <span class="muted">(optional)</span>
          <input name="email" type="email" placeholder="you@example.com">
        </label>

        <label>
          Date of birth
          <input name="dob" type="date" required>
        </label>

        <small class="muted">Minimum age: <strong>7 years</strong></small>

        <label>
          Password
          <input name="password" type="password" placeholder="Create a password" required minlength="6">
        </label>

        <label>
          Confirm password
          <input name="confirmPassword" type="password" placeholder="Confirm password" required minlength="6">
        </label>

        <div class="form-actions">
          <button class="btn btn-primary" type="submit">Sign up</button>
          <button class="btn btn-outline" id="cancelAuth" type="button">Cancel</button>
        </div>
      </form>
    `;

    const dobInput = authContent.querySelector('input[name="dob"]');
    if (dobInput) {
      const today = new Date();
      today.setFullYear(today.getFullYear() - 7);
      dobInput.max = today.toISOString().split('T')[0];
    }

    if (switchLogin && switchSignup) {
      switchSignup.classList.add('btn-primary'); switchSignup.classList.remove('btn-outline');
      switchLogin.classList.remove('btn-primary'); switchLogin.classList.add('btn-outline');
    }
  }

  function openModal(mode = 'login') {
    if (mode === 'signup') renderSignup(); else renderLogin();
    setModalVisible(true);
  }
  function closeModalFn() { setModalVisible(false); }

  // initial render
  renderLogin();

  // bindings
  if (loginBtn) loginBtn.addEventListener('click', () => openModal('login'));
  if (signupBtn) signupBtn.addEventListener('click', () => openModal('signup'));
  if (ctaCreate) ctaCreate.addEventListener('click', () => openModal('signup'));
  if (closeModal) closeModal.addEventListener('click', closeModalFn);
  if (switchLogin) switchLogin.addEventListener('click', () => openModal('login'));
  if (switchSignup) switchSignup.addEventListener('click', () => openModal('signup'));

  // delegate form submit
  authContent.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const fm = new FormData(form);

    // We'll use window.APP_RB shim once firebase loaded; if not loaded yet, show friendly message
    if (window.APP_RB && typeof window.APP_RB.signup === 'function' && typeof window.APP_RB.login === 'function') {
      try {
        if (form.id === 'signupForm') {
          await window.APP_RB.signup({
            username: fm.get('username'),
            email: fm.get('email') || '',
            password: fm.get('password'),
            dobStr: fm.get('dob')
          });
        } else if (form.id === 'loginForm') {
          await window.APP_RB.login({
            loginId: fm.get('loginId'),
            password: fm.get('password')
          });
        }
      } catch (err) {
        alert('Error: ' + (err && err.message ? err.message : String(err)));
      }
      return;
    }

    // If firebase not ready, show a fallback message
    alert('Backend not ready yet â please try again in a moment.');
  });
});

/* Main Firebase setup and RB implementation */
(async function main() {
  const firebaseConfig = {
    apiKey: "AIzaSyDnZfP7eGI4vA4fPbJ8PWoOeSmfgRpMBBU",
    authDomain: "rainbowblox-7547b.firebaseapp.com",
    projectId: "rainbowblox-7547b",
    storageBucket: "rainbowblox-7547b.firebasestorage.app",
    messagingSenderId: "202824714199",
    appId: "1:202824714199:web:7766d8fb9ff419e97bed92",
    measurementId: "G-GNGY62BF89"
  };

  try {
    const { app, auth, db, firebase } = await loadFirebaseCompat(firebaseConfig);

    // expose a small namespace
    window.APP_RB = window.APP_RB || {};
    window.APP_RB._fb = { app, auth, db, firebase };

    /* Helper: write user doc to users/{username} */
    async function writeUserDoc(username, fieldsObj) {
      // doc id must be username as requested
      const docRef = db.collection('users').doc(username);
      await docRef.set(fieldsObj, { merge: false });
    }

    /* Signup implementation */
    window.APP_RB.signup = async function({ username, email, password, dobStr }) {
      if (!username) throw new Error('Username required');
      if (!password) throw new Error('Password required');
      if (!dobStr) throw new Error('Date of birth required');

      username = String(username).trim();
      // validate username pattern
      if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) throw new Error('Username must be 3â20 chars (letters, numbers, underscore)');

      const birthDate = new Date(dobStr);
      if (isNaN(birthDate.getTime())) throw new Error('Invalid birthday');

      const age = computeAge(birthDate);
      if (age < 7) throw new Error('Minimum age is 7');

      const ageCategory = computeAgeCategory(birthDate);

      // if no email provided, create synthetic unique email based on username
      // using username@example.com ensures uniqueness and avoids collisions with same shared email
      let finalEmail = (email && String(email).trim()) ? String(email).trim() : `${username}@example.com`;

      // Try to create Firebase Auth user with this email & password so we have an authenticated session
      // This helps when Firestore rules require request.auth != null to write.
      // If account with that email already exists, attempt to sign in.
      let firebaseUser = null;
      try {
        const cred = await auth.createUserWithEmailAndPassword(finalEmail, password);
        firebaseUser = cred.user;
      } catch (err) {
        // If email already in use, try sign in (user may have registered earlier)
        if (err && err.code === 'auth/email-already-in-use') {
          try {
            const signInCred = await auth.signInWithEmailAndPassword(finalEmail, password);
            firebaseUser = signInCred.user;
          } catch (siErr) {
            // If sign in failed, we continue and still attempt to write doc (may fail if not authenticated)
            throw new Error('Email already in use with a different password or sign-in failed: ' + (siErr && siErr.message ? siErr.message : String(siErr)));
          }
        } else {
          // other errors: rethrow
          throw err;
        }
      }

      // Now write Firestore doc at users/{username} with requested fields
      const fields = {
        "Age Category": ageCategory,
        "Birthday": firebase.firestore.Timestamp.fromDate(birthDate),
        "Display_Name": username,
        "E-mail": finalEmail,
        "Location": "",
        "Password": null,
        "Phone Number": 0,
        "ReinBux": "0",
        "Username": username
      };

      // Attempt write
      try {
        await writeUserDoc(username, fields);
      } catch (writeErr) {
        // If write failed due to permission, try: if we have firebaseUser, ensure we're signed in and retry
        if (firebaseUser) {
          try {
            // ensure auth state persisted
            await auth.signInWithEmailAndPassword(finalEmail, password);
            await writeUserDoc(username, fields);
          } catch (retryErr) {
            throw new Error('Failed to write user document even after auth: ' + (retryErr && retryErr.message ? retryErr.message : String(retryErr)));
          }
        } else {
          throw new Error('Failed to write user document: ' + (writeErr && writeErr.message ? writeErr.message : String(writeErr)));
        }
      }

      // All good â redirect to /home/index.html
      location.href = '/home/index.html';
    };

    /* Login implementation */
    window.APP_RB.login = async function({ loginId, password }) {
      if (!loginId) throw new Error('Login ID required');
      if (!password) throw new Error('Password required');

      loginId = String(loginId).trim();

      // if looks like email -> sign in by email
      if (loginId.includes('@')) {
        try {
          await auth.signInWithEmailAndPassword(loginId, password);
          location.href = '/home/index.html';
          return;
        } catch (e) {
          throw new Error('Email sign-in failed: ' + (e && e.message ? e.message : String(e)));
        }
      }

      // else treat as username -> use synthetic email username@example.com
      const syntheticEmail = `${loginId}@example.com`;
      try {
        await auth.signInWithEmailAndPassword(syntheticEmail, password);
        location.href = '/home/index.html';
        return;
      } catch (e) {
        // if sign-in fails, fallback: try to see if users/{username} exists; if yes, allow local session (fallback)
        try {
          const docRef = db.collection('users').doc(loginId);
          const snap = await docRef.get();
          if (snap.exists) {
            // create a local session (legacy fallback) and redirect
            localStorage.setItem('rb_user', JSON.stringify({ authType: 'legacy', id: loginId, displayName: snap.data().Display_Name ?? loginId }));
            location.href = '/home/index.html';
            return;
          } else {
            throw new Error('Account not found');
          }
        } catch (fsErr) {
          throw new Error('Login failed: ' + (e && e.message ? e.message : String(e)));
        }
      }
    };

    // optional: auth state listener â if firebase user present, ensure user doc exists (not required but helpful)
    auth.onAuthStateChanged(async (user) => {
      if (user) {
        try {
          const uid = user.uid;
          // do not overwrite if not needed; this ensures email-based signups that used uid can have doc if missing
          // but we keep primary doc id as username, so we do not migrate here
        } catch(e){}
      }
    });

    // done
  } catch (err) {
    // fatal: if firebase failed to load, UI still present but backend unavailable
    console.error('Firebase init error:', err);
    alert('Backend initialization failed: ' + (err && err.message ? err.message : String(err)));
  }
})();
