// Initialisation et orchestration
(() => {
  'use strict';
  const C = window.PM_CONFIG;
  const W = window.PM_WEATHER;
  const U = window.PM_UI;
  const $ = id => document.getElementById(id);
  const { med, spread, fmt } = W;

  let place = null, results = [], selected = 0, map = null, marker = null;
  let searchTimer = null, requestNo = 0, lastAurora = null, lastLP = null;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dateNow = () => new Date().toLocaleDateString('en-CA');
  const dailyVals = (key, i) => results.map(r => r.data.daily?.[key]?.[i]).filter(Number.isFinite);
  const hourlyVals = (key, i) => results.map(r => r.data.hourly?.[key]?.[i]).filter(Number.isFinite);

  // Enveloppe un rendu pour qu'une erreur n'empêche pas les suivants
  function safe(label, fn) {
    try { fn(); } catch (e) { console.error('[PhotoMétéo] Échec rendu « ' + label + ' » :', e); }
  }

  // ===== Lune =====
  function moonInfo(date) {
    const jd = date.getTime() / 86400000 + 2440587.5;
    const age = ((jd - 2451550.1) / 29.530588853) % 1;
    const phase = (age + 1) % 1;
    const angle = phase * 360;
    let name = 'Nouvelle lune';
    if (angle >= 22.5 && angle < 67.5) name = 'Premier croissant';
    else if (angle >= 67.5 && angle < 112.5) name = 'Premier quartier';
    else if (angle >= 112.5 && angle < 157.5) name = 'Gibbeuse croissante';
    else if (angle >= 157.5 && angle < 202.5) name = 'Pleine lune';
    else if (angle >= 202.5 && angle < 247.5) name = 'Gibbeuse décroissante';
    else if (angle >= 247.5 && angle < 292.5) name = 'Dernier quartier';
    else if (angle >= 292.5 && angle < 337.5) name = 'Dernier croissant';
    const illum = Math.round((1 - Math.cos(phase * 2 * Math.PI)) / 2 * 100);
    return { name, illum };
  }

  // ===== Recherche =====
  function showSuggestions(items) {
    const box = $('suggestions');
    if (!box) return;
    if (!items.length) { box.classList.add('hidden'); return; }
    box.innerHTML = items.map((p, i) => `<button data-i="${i}">${esc(p.name)}<small>${esc([p.admin1, p.country].filter(Boolean).join(' · '))}</small></button>`).join('');
    box.classList.remove('hidden');
    [...box.querySelectorAll('button')].forEach(b => b.onclick = () => {
      const p = items[+b.dataset.i];
      choosePlace({ name: [p.name, p.admin1, p.country].filter(Boolean).join(', '), lat: p.latitude, lon: p.longitude });
      $('place').value = ''; box.classList.add('hidden');
    });
  }
  $('place').addEventListener('input', () => {
    clearTimeout(searchTimer);
    const q = $('place').value.trim();
    if (q.length < 2) { showSuggestions([]); return; }
    searchTimer = setTimeout(() => W.geocode(q).then(showSuggestions).catch(() => showSuggestions([])), 300);
  });
  document.addEventListener('click', e => { if (!e.target.closest('.searchbox')) $('suggestions')?.classList.add('hidden'); });

  // ===== Chargement =====
  async function load() {
    if (!place) return;
    const id = ++requestNo;
    U.renderStatus('Téléchargement des prévisions pour ' + place.name + '…', true);
    $('refresh').disabled = true;

    let aurora = null, sw = null, lp = null, res = [], profile = null;

    const [rAurora, rSw, rLp, rRes, rProfile] = await Promise.allSettled([
      W.fetchAurora(place.lat, place.lon),
      W.fetchSpaceWeather(),
      W.fetchLightPollution(place.lat, place.lon),
      W.fetchAllModels(place.lat, place.lon),
      W.fetchProfile(place.lat, place.lon)
    ]);

    if (rAurora.status === 'fulfilled') aurora = rAurora.value;
    if (rSw.status === 'fulfilled') sw = rSw.value;
    if (rLp.status === 'fulfilled') lp = rLp.value;
    if (rRes.status === 'fulfilled') res = rRes.value || [];
    if (rProfile.status === 'fulfilled') profile = rProfile.value;

    if (id !== requestNo) return;

    results = res;
    results.profile = profile;
    lastLP = lp;
    $('refresh').disabled = false;

    if (!results.length) {
      U.renderStatus('Aucun modèle n\'a répondu pour ce lieu.');
      safe('aurore', () => U.renderAurora(aurora));
      return;
    }

    selected = 0;
    lastAurora = aurora;
    render(aurora, sw, lp);
    U.renderStatus(`${results.length}/6 modèles · ${place.name}`);
  }

  async function choosePlace(p) { place = p; selected = 0; await load(); }

  // ===== Carte =====
  function initMap() {
    if (!window.L || !place) return;
    if (!map) {
      map = L.map('map', { scrollWheelZoom: false }).setView([place.lat, place.lon], 10);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map);
      marker = L.marker([place.lat, place.lon], { draggable: true }).addTo(map);
      marker.on('dragend', async () => {
        const ll = marker.getLatLng();
        const name = await W.reverseGeocode(ll.lat, ll.lng);
        await choosePlace({ name: name || 'Point sur la carte', lat: ll.lat, lon: ll.lng });
      });
      map.on('click', async e => {
        marker.setLatLng(e.latlng);
        const name = await W.reverseGeocode(e.latlng.lat, e.latlng.lng);
        await choosePlace({ name: name || 'Point sur la carte', lat: e.latlng.lat, lon: e.latlng.lng });
      });
    } else {
      map.setView([place.lat, place.lon], 10);
      marker.setLatLng([place.lat, place.lon]);
    }
    setTimeout(() => map.invalidateSize(), 100);
    $('coords').textContent = `${place.name} · ${place.lat.toFixed(4)}, ${place.lon.toFixed(4)}`;
  }

  // ===== Onglets détail horaire =====
  function initHourTabs() {
    const tabs = document.querySelectorAll('#hourTabs .tab');
    const all = $('tabAll'), rain = $('tabRain');
    if (!tabs.length) return;
    tabs.forEach(t => {
      if (t._pmBound) return;
      t._pmBound = true;
      t.addEventListener('click', () => {
        tabs.forEach(x => x.classList.toggle('active', x === t));
        const isRain = t.dataset.tab === 'rain';
        if (all) all.classList.toggle('hidden', isRain);
        if (rain) rain.classList.toggle('hidden', !isRain);
      });
    });
  }

  // ===== Rendu pluie heure par heure =====
  function renderRain(day) {
    const times = results[0].data.hourly.time;
    const idxs = times.map((t, i) => t.startsWith(day) ? i : -1).filter(i => i >= 0);
    if (!idxs.length) return;
    let cumul = 0;
    const rows = [];
    for (const i of idxs) {
      const p = med(hourlyVals('precipitation', i));
      const prob = med(hourlyVals('precipitation_probability', i));
      cumul += p || 0;
      rows.push({ time: times[i], p: p, prob: prob, cumul: cumul });
    }
    const totalDay = cumul;
    const now = new Date();
    const nowIdx = idxs.findIndex(i => new Date(times[i]) >= now);
    const next6 = nowIdx >= 0 ? rows.slice(nowIdx, nowIdx + 6).reduce((s, r) => s + (r.p || 0), 0) : 0;
    if ($('rainSummary')) $('rainSummary').innerHTML = totalDay < 0.1
      ? `<b>Pas de pluie prévue</b> pour cette journée selon les modèles.`
      : `Cumul prévu : <b>${totalDay.toFixed(1)} mm</b> · dont <b>${next6.toFixed(1)} mm</b> dans les 6 prochaines heures.`;
    if ($('rainHours')) $('rainHours').innerHTML = rows.map(r => {
      const h = new Date(r.time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const pTxt = r.p === null ? '—' : r.p < 0.05 ? '< 0,1' : r.p.toFixed(1);
      const probTxt = r.prob === null ? '—' : Math.round(r.prob) + '%';
      return `<tr><td>${h}</td><td>${pTxt}</td><td>${probTxt}</td><td>${r.cumul.toFixed(1)} mm</td></tr>`;
    }).join('');
  }

  // ===== Nuit / Lune / Voie lactée =====
  function renderNight(day, lp) {
    const el = $('nightPanel');
    if (!el || !results.length) return;
    const d = results[0].data.daily;
    const times = results[0].data.hourly.time;
    const i = d.time.indexOf(day);
    const tz = results[0].data.timezone || 'Europe/Paris';

    if ($('bortleBadge')) {
      if (lp && Number.isFinite(lp.radiance)) {
        $('bortleBadge').textContent = `Bortle : ${lp.bortle} (${lp.radiance.toFixed(2)} nW/cm²·sr)`;
      } else {
        $('bortleBadge').textContent = 'Bortle : indisponible';
      }
    }

    const moon = moonInfo(new Date(day + 'T23:00'));
    const sunset = d.sunset?.[i] ? new Date(d
