/* ==========================================================================
   CampusGo — index.html (Sign in / Sign up) page logic
   ========================================================================== */

(() => {
  const tabSignin = document.getElementById('tabSignin');
  const tabSignup = document.getElementById('tabSignup');
  const signinPanel = document.getElementById('signinPanel');
  const signupPanel = document.getElementById('signupPanel');
  const glider = document.getElementById('tabGlider');

  function activateTab(which) {
    const isSignin = which === 'signin';
    tabSignin.classList.toggle('is-active', isSignin);
    tabSignup.classList.toggle('is-active', !isSignin);
    tabSignin.setAttribute('aria-selected', String(isSignin));
    tabSignup.setAttribute('aria-selected', String(!isSignin));
    signinPanel.classList.toggle('is-active', isSignin);
    signupPanel.classList.toggle('is-active', !isSignin);
    glider.style.transform = isSignin ? 'translateX(0)' : 'translateX(100%)';
  }

  tabSignin.addEventListener('click', () => activateTab('signin'));
  tabSignup.addEventListener('click', () => activateTab('signup'));

  /* Password visibility toggles */
  document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.togglePw);
      const showing = target.type === 'text';
      target.type = showing ? 'password' : 'text';
      btn.innerHTML = `<i class="fa-solid ${showing ? 'fa-eye' : 'fa-eye-slash'}"></i>`;
    });
  });

  /* If a session already exists, skip straight to the right onboarding step */
  if (CampusGo.getSession()?.token) {
    const onboarding = CampusGo.getOnboarding();
    if (!onboarding.idVerified) window.location.href = 'verify-id.html';
    else if (!onboarding.lane) window.location.href = 'setup-location.html';
    else window.location.href = 'home.html';
  }

  function setLoading(btn, isLoading, label) {
    btn.disabled = isLoading;
    btn.innerHTML = isLoading
      ? `<span class="spinner"></span> Please wait…`
      : label;
  }

  /* ---------------- SIGN IN ---------------- */
  signinPanel.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('siEmail');
    const password = document.getElementById('siPassword');
    let valid = true;

    if (!CampusGo.validators.email(email.value)) {
      CampusGo.setFieldError(email, 'Enter a valid email address');
      valid = false;
    } else CampusGo.setFieldError(email, '');

    if (!CampusGo.validators.minLen(password.value, 6)) {
      CampusGo.setFieldError(password, 'Password must be at least 6 characters');
      valid = false;
    } else CampusGo.setFieldError(password, '');

    if (!valid) return;

    const btn = document.getElementById('signinBtn');
    setLoading(btn, true);
    try {
      const result = await CampusGo.apiRequest('/api/auth/login', { method:'POST', body:JSON.stringify({ email:email.value.trim(),password:password.value }) });
      CampusGo.setSession({ ...result.user, token:result.token, expiresAt:result.expiresAt, signedInAt:Date.now() });
      const profile = await CampusGo.apiRequest('/api/profile').catch(() => null);
      if (profile?.verification?.status === 'verified') {
        CampusGo.patchOnboarding({ idVerified:true,collegeId:profile.verification.collegeId,gender:profile.verification.gender });
      }
      if (profile?.addresses?.length) {
        const address = profile.addresses.find((item)=>item.isDefault) || profile.addresses[0];
        CampusGo.patchOnboarding(address.lane === 'hostel'
          ? { lane:'hostel',hostel:{ name:address.name,floor:address.floor,room:address.room,notes:address.notes || '' } }
          : { lane:'dayscholar',dayscholar:{ block:address.name,floor:address.floor,room:address.room,freePeriod:address.freePeriod || '' } });
      }
      CampusGo.toast('Signed in successfully', 'success');
      const onboarding = CampusGo.getOnboarding();
      setTimeout(() => { window.location.href = !onboarding.idVerified ? 'verify-id.html' : !onboarding.lane ? 'setup-location.html' : 'home.html'; }, 250);
    } catch (error) {
      CampusGo.setFieldError(password,error.message || 'Could not sign in. Try again.');
      setLoading(btn,false,'<span class="btn-label">Sign In</span>');
    }
  });

  /* ---------------- SIGN UP ---------------- */
  signupPanel.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('suName');
    const role = document.getElementById('suRole');
    const email = document.getElementById('suEmail');
    const password = document.getElementById('suPassword');
    let valid = true;

    if (!CampusGo.validators.notEmpty(name.value)) {
      CampusGo.setFieldError(name, 'Enter your full name');
      valid = false;
    } else CampusGo.setFieldError(name, '');

    if (!CampusGo.validators.email(email.value)) {
      CampusGo.setFieldError(email, 'Enter a valid email address');
      valid = false;
    } else CampusGo.setFieldError(email, '');

    if (!CampusGo.validators.minLen(password.value, 8)) {
      CampusGo.setFieldError(password, 'Use at least 8 characters');
      valid = false;
    } else CampusGo.setFieldError(password, '');

    if (!valid) return;

    const btn = document.getElementById('signupBtn');
    setLoading(btn, true);

    try {
      const result = await CampusGo.apiRequest('/api/auth/register', { method:'POST', body:JSON.stringify({ name:name.value.trim(),email:email.value.trim(),role:role.value,password:password.value }) });
      CampusGo.setSession({ ...result.user, token:result.token, expiresAt:result.expiresAt, signedInAt:Date.now() });
      CampusGo.toast('Account created — let\u2019s verify your college ID', 'success');
      // Delivery-partner and teacher signups skip the food-ordering onboarding
      setTimeout(() => { window.location.href = role.value === 'delivery' ? 'partner-apply.html' : 'verify-id.html'; }, 250);
    } catch (error) {
      CampusGo.setFieldError(password,error.message || 'Could not create the account. Try again.');
      setLoading(btn,false,'<span class="btn-label">Create Account</span>');
    }
  });
})();
