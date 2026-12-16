(() => {
  const params = new URLSearchParams(location.search);
  const mode = params.get('mode') === 'driver' ? 'driver' : 'customer';
  const orderId = (params.get('order') || 'DEMO-CG-001').trim();
  const $ = (id) => document.getElementById(id);
  const codeInput = $('accessCode');
  const statusBadge = $('statusBadge');
  const errorMessage = $('errorMessage');
  let watchId = null;
  let pollId = null;
  let lastSentAt = 0;
  let lastLocation = null;
  let origin = null;
  let heartbeatTimer = null;

  $('orderLabel').textContent = `Order ${orderId}`;
  $('pageTitle').textContent = mode === 'driver' ? 'Share your delivery location' : 'Live driver location';
  $('driverPanel').hidden = mode !== 'driver';
  $('customerPanel').hidden = mode !== 'customer';
  codeInput.value = localStorage.getItem('cg_tracking_code') || '';
  if (mode === 'customer') {
    const driverUrl = new URL(location.href);
    driverUrl.searchParams.set('mode', 'driver');
    $('driverLink').href = driverUrl.href;
    $('copyDriverLink').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(driverUrl.href);
        $('copyDriverLink').innerHTML = '<i class="fa-solid fa-check"></i> Copied';
      } catch {
        showError('Copy was blocked by this browser. Use the Driver phone link above.');
      }
    });
  } else {
    $('driverLink').hidden = true;
    $('copyDriverLink').hidden = true;
  }

  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = !message;
  }
  function setStatus(message, state = '') {
    statusBadge.textContent = message;
    statusBadge.className = `gps-status${state ? ' is-' + state : ''}`;
  }
  function getCode() {
    const code = codeInput.value.trim();
    if (!code) throw new Error('Enter the demo access code first.');
    localStorage.setItem('cg_tracking_code', code);
    return code;
  }
  async function api(url, options = {}) {
    const code = getCode();
    const response = await fetch(url, {
      cache: 'no-store', ...options,
      headers: { 'Content-Type': 'application/json', 'X-Tracking-Code': code, ...(options.headers || {}) },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || `Server error (${response.status}).`);
    return result;
  }
  async function sendLocation(position) {
    const c = position.coords;
    const now = Date.now();
    if (now - lastSentAt < 2500) return;
    lastSentAt = now;
    if (!origin || !Number.isFinite(origin.latitude) || !Number.isFinite(origin.longitude)) {
      origin = { latitude: c.latitude, longitude: c.longitude };
    }
    lastLocation = {
      latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy,
      speed: c.speed, heading: c.heading,
      originLatitude: origin.latitude, originLongitude: origin.longitude, isSharing: true,
    };
    try {
      await api(`/api/tracking/${encodeURIComponent(orderId)}`, { method: 'POST', body: JSON.stringify(lastLocation) });
      setStatus('Sharing live', 'live');
      $('startButton').disabled = true;
      $('stopButton').disabled = false;
      showError('');
    } catch (error) {
      setStatus('Not connected', 'offline');
      showError(error.message);
    }
  }
  function startSharing() {
    showError('');
    try { getCode(); } catch (error) { showError(error.message); return; }
    if (!navigator.geolocation) { showError('This browser does not support location sharing.'); return; }
    if (!window.isSecureContext) { showError('GPS needs HTTPS on the phone. Open this page using the secure tunnel URL, not the laptop’s local HTTP address.'); return; }
    if (watchId !== null) return;
    origin = null;
    lastLocation = null;
    lastSentAt = 0;
    setStatus('Requesting permission…');
    watchId = navigator.geolocation.watchPosition(sendLocation, (error) => {
      const messages = {
        1: 'Location permission was denied. Allow location for this site in the phone browser settings.',
        2: 'The phone could not determine its location. Check GPS/location is enabled.',
        3: 'The GPS request timed out. Try again outdoors or near a window.',
      };
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      watchId = null;
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
      $('startButton').disabled = false;
      $('stopButton').disabled = true;
      setStatus('Location unavailable', 'offline');
      showError(messages[error.code] || error.message || 'Could not read phone location.');
    }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
    if (heartbeatTimer) window.clearInterval(heartbeatTimer);
    heartbeatTimer = window.setInterval(() => {
      if (lastLocation) {
        api(`/api/tracking/${encodeURIComponent(orderId)}`, { method: 'POST', body: JSON.stringify(lastLocation) })
          .then(() => { setStatus('Sharing live', 'live'); showError(''); })
          .catch((error) => { setStatus('Not connected', 'offline'); showError(error.message); });
      }
    }, 10000);
    $('startButton').disabled = true;
    $('stopButton').disabled = false;
  }
  async function stopSharing() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    if (heartbeatTimer) window.clearInterval(heartbeatTimer);
    heartbeatTimer = null;
    $('startButton').disabled = false;
    $('stopButton').disabled = true;
    try {
      await api(`/api/tracking/${encodeURIComponent(orderId)}`, {
        method: 'POST', body: JSON.stringify({ ...(lastLocation || {}), isSharing: false }),
      });
      setStatus('Sharing stopped');
      showError('');
    } catch (error) {
      setStatus('Stop not confirmed', 'offline');
      
      showError(error.message);
    }
  }
  async function refreshCustomer() {
    try {
      const result = await api(`/api/tracking/${encodeURIComponent(orderId)}`);
      const row = result.location;
      if (!row) {
        setStatus('Waiting for driver');
        $('locationMessage').textContent = 'Waiting for the driver to start sharing.';
        return;
      }

      const lat = row.latitude == null ? NaN : Number(row.latitude);
      const lng = row.longitude == null ? NaN : Number(row.longitude);
      $('latitude').textContent = Number.isFinite(lat) ? lat.toFixed(6) : '—';
      $('longitude').textContent = Number.isFinite(lng) ? lng.toFixed(6) : '—';
      $('accuracy').textContent = row.accuracy == null ? '—' : `±${Math.round(Number(row.accuracy))} m`;
      const timestamp = new Date(row.updatedAt);
      $('updatedAt').textContent = Number.isNaN(timestamp.getTime()) ? '—' : timestamp.toLocaleTimeString();
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        $('mapsLink').href = `https://www.google.com/maps?q=${encodeURIComponent(lat + ',' + lng)}`;
        $('mapsLink').hidden = false;
      }
      const age = Date.now() - timestamp.getTime();
      if (!row.isSharing) {
        setStatus('Sharing stopped');
        $('locationMessage').textContent = 'The driver stopped sharing. The values above show the last known location.';
      } else if (age > 30000) {
        setStatus('Signal is stale', 'offline');
        $('locationMessage').textContent = 'No recent GPS update. The driver may have lost signal or closed the page.';
      } else {
        setStatus('Driver is live', 'live');
        $('locationMessage').textContent = row.speed == null ? 'Location is updating from the driver’s phone.' : `Approx. speed: ${(Number(row.speed) * 3.6).toFixed(1)} km/h.`;
      }
      showError('');
    } catch (error) {
      setStatus('Cannot reach server', 'offline');
      showError(error.message);
    }
  }

  if (mode === 'driver') {
    $('startButton').addEventListener('click', startSharing);
    $('stopButton').addEventListener('click', stopSharing);
    window.addEventListener('pagehide', () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
    });
    setStatus('Ready to share');
  } else {
    refreshCustomer();
    pollId = window.setInterval(refreshCustomer, 3000);
    window.addEventListener('pagehide', () => window.clearInterval(pollId));
  }
})();
