// Initialisation et orchestration
(() => {
  'use strict';
  const C = window.PM_CONFIG;
  const W = window.PM_WEATHER;
  const U = window.PM_UI;
  const $ = id => document.getElementById(id);
  const { med, spread, fmt } = W;

  let place = null, results = [], selected = 0, map = null, marker = null;
  let searchTimer = null, requestNo = 0, lastAurora = null;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dateNow = () => new Date().toLocaleDateString('en-CA');
  const dailyVals = (key, i) => results.map(r => r.data.daily?.[key]?.[i]).filter(Number.isFinite);
  const hourlyVals = (key, i) => results.map(r => r.data.hourly?.[key]?.[i]).filter(Number.isFinite);

  // ===== Lune (phase simplifiée) =====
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
  document.addEventListener('click', e => { if (!e.target.closest('.searchbox')) $('suggestions').classList.add('hidden'); });

  // ===== Chargement =====
  async function load() {
    if (!place) return;
    const id = ++requestNo;
    U.renderStatus('Téléchargement des prévisions pour ' + place.name + '…', true);
    $('refresh').disabled = true;
    const [aurora, sw, lp, res] = await Promise.all([
      W.fetchAurora(place.lat, place.lon),
      W.fetchSpaceWeather(),
      W.fetchLightPollution(place.lat, place.lon),
      W.fetchAllModels(place.lat, place.lon)
    ]);
    if (id !== requestNo) return;
    results = res;
    $('refresh').disabled = false;
    if (!results.length) { U.renderStatus('Aucun modèle n\'a répondu pour ce lieu.'); U.renderAurora(aurora); return; }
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
        all.classList.toggle('hidden', isRain);
        rain.classList.toggle('hidden', !isRain);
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
    $('rainSummary').innerHTML = totalDay < 0.1
      ? `<b>Pas de pluie prévue</b> pour cette journée selon les modèles.`
      : `Cumul prévu : <b>${totalDay.toFixed(1)} mm</b> · dont <b>${next6.toFixed(1)} mm</b> dans les 6 prochaines heures.`;
    $('rainHours').innerHTML = rows.map(r => {
      const h = new Date(r.time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const pTxt = r.p === null ? '—' : r.p < 0.05 ? '< 0,1' : r.p.toFixed(1);
      const probTxt = r.prob === null ? '—' : Math.round(r.prob) + '%';
      return `<tr><td>${h}</td><td>${pTxt}</td><td>${probTxt}</td><td>${r.cumul.toFixed(1)} mm</td></tr>`;
    }).join('');
  }

  // ===== Panneau Nuit / Lune / Voie lactée =====
  function renderNight(day, lp) {
    const times = results[0].data.hourly.time;
    const d = results[0].data.daily;
    const i = d.time.indexOf(day);
    const tz = results[0].data.timezone || 'Europe/Paris';

    if ($('bortleBadge')) {
      $('bortleBadge').textContent = lp
        ? `Bortle : ${lp.bortle} (${lp.radiance.toFixed(2)} nW/cm²·sr)`
        : 'Bortle : indisponible';
    }

    const moon = moonInfo(new Date(day + 'T23:00'));
    const sunset = d.sunset?.[i] ? new Date(d.sunset[i]) : null;
    const sunriseNext = d.sunrise?.[i + 1] ? new Date(d.sunrise[i + 1]) : null;

    const nightHours = times.map((t, idx) => {
      const date = new Date(t);
      const h = date.getHours();
      return { idx, date, h };
    }).filter(x => sunset && x.date >= sunset && (!sunriseNext || x.date <= sunriseNext));

    const nightClouds = nightHours.map(x => med(hourlyVals('cloud_cover', x.idx))).filter(Number.isFinite);
    const cloudAvg = nightClouds.length ? Math.round(nightClouds.reduce((a, b) => a + b, 0) / nightClouds.length) : null;

    const mlScore = () => {
      if (cloudAvg === null) return { txt: 'Données nuageuses indisponibles', cls: 'warn' };
      if (moon.illum > 60) return { txt: 'Lune trop lumineuse pour la Voie lactée', cls: 'warn' };
      if (cloudAvg > 60) return { txt: 'Trop nuageux cette nuit', cls: 'warn' };
      if (cloudAvg < 25 && moon.illum < 25) return { txt: 'Très bonnes conditions pour la Voie lactée', cls: 'good' };
      return { txt: 'Conditions moyennes pour la Voie lactée', cls: 'good' };
    };
    const ml = mlScore();

    $('nightPanel').innerHTML = `
      <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:13px">
        <div>🌙 <b>${moon.name}</b> · ${moon.illum}% illuminée</div>
        <div>☁ Nuages cette nuit : <b>${cloudAvg !== null ? cloudAvg + '%' : '—'}</b></div>
      </div>
      <div style="margin-top:8px;font-size:13px;color:${ml.cls === 'good' ? '#397b50' : '#a8792d'}">${ml.txt}</div>
    `;
  }

  // ===== Rendu principal =====
  function render(aurora, sw, lp) {
    const base = results[0].data.daily;
    const times = results[0].data.hourly.time;
    let i = base.time.indexOf(dateNow()); if (i < 0) i = 0;
    const day = base.time[i];
    $('dayTitle').dataset.date = day;
    $('placeTitle').textContent = place.name + ' · ' + new Date(day + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    const lo = med(dailyVals('temperature_2m_min', i));
    const hi = med(dailyVals('temperature_2m_max', i));
    const rain = med(dailyVals('precipitation_sum', i));
    const wind = med(dailyVals('wind_speed_10m_max', i));
    const cloud = med(dailyVals('cloud_cover_mean', i));
    $('temp').textContent = fmt(lo) + '° / ' + fmt(hi) + '°';
    $('description').textContent = cloud === null ? 'Données indisponibles' : cloud < 25 ? 'Ciel potentiellement dégagé' : cloud < 65 ? 'Ciel variable' : 'Ciel très nuageux';
    $('rain').textContent = fmt(rain, 1) + ' mm';
    $('wind').textContent = fmt(wind) + ' km/h';
    $('cloud').textContent = fmt(cloud) + ' %';

    let hidx = times.findIndex(t => t.startsWith(day + 'T06:'));
    if (hidx < 0) hidx = 0;
    const hum = med(hourlyVals('relative_humidity_2m', hidx));
    $('humidity').textContent = fmt(hum) + ' %';

    const spreadT = spread(dailyVals('temperature_2m_max', i));
    const spreadR = spread(dailyVals('precipitation_sum', i));
    const enough = results.length >= 3;
    let score = null;
    if (enough && rain !== null && wind !== null && cloud !== null) {
      score = Math.max(0, Math.min(100, Math.round(100 - rain * 3.5 - wind * 0.8 - cloud * 0.22)));
    }
    $('score').textContent = score === null ? '—' : score + '/100';
    $('scoreLabel').textContent = score === null ? 'Lecture limitée' : 'Indice météo simplifié';
    $('scoreText').textContent = score === null
      ? 'Il faut au moins trois modèles et des données complètes pour calculer cet indicateur.'
      : 'Indice de confort météo général uniquement : la lumière, le relief et les nuages à l\'horizon doivent être vérifiés séparément.';

    const signals = [];
    if (aurora !== null && aurora >= 10) signals.push([`Aurore possible (${aurora}%)`, 'warn']);
    if (cloud !== null && cloud < 30 && rain !== null && rain < 0.3) signals.push(['Ciel possiblement clair', 'good']);
    if (wind !== null && wind < 12) signals.push(['Vent faible', 'good']);
    if (hum !== null && hum > 88 && wind !== null && wind < 9) signals.push(['Humidité + vent faible', 'warn']);
    if (rain !== null && rain >= 1) signals.push(['Pluie à prévoir', 'warn']);
    if (spreadT !== null && spreadT > 5) signals.push(['Modèles en désaccord', 'warn']);

    const sunrise = base.sunrise?.[i];
    const sunset = base.sunset?.[i];
    const fmtT = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    if (sunrise) {
      const srIdx = U.nearestHourIndex(times, new Date(sunrise));
      const sky = U.evalColorfulSky(results, srIdx);
      if (sky) signals.push([`Lever ${fmtT(sunrise)} : ${sky.text}`, 'good']);
    }
    if (sunset) {
      const ssIdx = U.nearestHourIndex(times, new Date(sunset));
      const sky = U.evalColorfulSky(results, ssIdx);
      if (sky) signals.push([`Coucher ${fmtT(sunset)} : ${sky.text}`, 'good']);
    }

    $('signals').innerHTML = signals.map(x => `<span class="chip ${x[1]}">${x[0]}</span>`).join('') || '<span class="chip">Signaux insuffisants</span>';

    $('modelCount').textContent = results.length + ' / 6 reçus';
    $('models').innerHTML = C.MODELS.map(m => {
      const r = results.find(x => x.model.id === m.id);
      if (!r) return `<div class="model"><div class="modelt
