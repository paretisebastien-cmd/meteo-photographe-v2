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
    const [aurora, sw, res] = await Promise.all([
      W.fetchAurora(place.lat, place.lon),
      W.fetchSpaceWeather(),
      W.fetchAllModels(place.lat, place.lon)
    ]);
    if (id !== requestNo) return;
    results = res;
    $('refresh').disabled = false;
    if (!results.length) { U.renderStatus('Aucun modèle n\'a répondu pour ce lieu.'); U.renderAurora(aurora); return; }
    selected = 0;
    lastAurora = aurora;
    render(aurora, sw);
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
      marker.on('dragend', async () => { const ll = marker.getLatLng(); await choosePlace({ name: 'Point sur la carte', lat: ll.lat, lon: ll.lng }); });
      map.on('click', async e => { marker.setLatLng(e.latlng); await choosePlace({ name: 'Point sur la carte', lat: e.latlng.lat, lon: e.latlng.lng }); });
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
    const bars = [];
    for (const i of idxs) {
      const p = med(hourlyVals('precipitation', i));
      const prob = med(hourlyVals('precipitation_probability', i));
      cumul += p || 0;
      bars.push(p || 0);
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

    drawRainChart(idxs, bars, times);
  }

  function drawRainChart(idxs, bars, times) {
    const c = $('rainChart');
    if (!c) return;
    const ctx = c.getContext('2d');
    const rect = c.getBoundingClientRect();
    const w = Math.max(320, rect.width * devicePixelRatio);
    const h = Math.max(160, rect.height * devicePixelRatio);
    c.width = w; c.height = h;
    ctx.clearRect(0, 0, w, h);

    const max = Math.max(...bars, 1);
    const padL = 32 * devicePixelRatio, padB = 22 * devicePixelRatio, padT = 10 * devicePixelRatio;
    const cw = w - padL - 8 * devicePixelRatio;
    const ch = h - padT - padB;
    const barW = cw / bars.length * 0.7;
    const gap = cw / bars.length;

    ctx.strokeStyle = '#e0e9dc';
    ctx.fillStyle = '#687c6b';
    ctx.font = `${10 * devicePixelRatio}px system-ui`;
    for (let k = 0; k <= 3; k++) {
      const y = padT + ch * k / 3;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - 8 * devicePixelRatio, y); ctx.stroke();
      const val = max * (1 - k / 3);
      ctx.fillText(val.toFixed(1), 4 * devicePixelRatio, y + 3 * devicePixelRatio);
    }

    bars.forEach((v, n) => {
      const x = padL + n * gap + (gap - barW) / 2;
      const bh = (v / max) * ch;
      const y = padT + ch - bh;
      ctx.fillStyle = v > 0.5 ? '#397b50' : v > 0.05 ? '#6eaa6c' : '#dce8d7';
      ctx.fillRect(x, y, barW, bh);
    });

    ctx.fillStyle = '#687c6b';
    bars.forEach((_, n) => {
      if (n % 3 !== 0) return;
      const x = padL + n * gap + gap / 2;
      const t = new Date(times[idxs[n]]).toLocaleTimeString('fr-FR', { hour: '2-digit' });
      ctx.fillText(t, x - 12 * devicePixelRatio, h - 6 * devicePixelRatio);
    });
  }

  // ===== Rendu principal =====
  function render(aurora, sw) {
    const base = results[0].data.daily;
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

    let hidx = results[0].data.hourly.time.findIndex(t => t.startsWith(day + 'T06:'));
    if (hidx < 0) hidx = 0;
    const hum = med(hourlyVals('relative_humidity_2m', hidx));
    const cloudLow = med(hourlyVals('cloud_cover_low', hidx));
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
    $('signals').innerHTML = signals.map(x => `<span class="chip ${x[1]}">${x[0]}</span>`).join('') || '<span class="chip">Signaux insuffisants</span>';

    $('modelCount').textContent = results.length + ' / 6 reçus';
    $('models').innerHTML = C.MODELS.map(m => {
      const r = results.find(x => x.model.id === m.id);
      if (!r) return `<div class="model"><div class="modeltop"><b>${m.name}</b><span class="state bad">Indisponible</span></div><small>${m.origin}</small></div>`;
      const j = r.data.daily.time.indexOf(day);
      return `<div class="model"><div class="modeltop"><b>${m.name}</b><span class="state">Reçu</span></div><small>${m.origin} · ${fmt(r.data.daily.temperature_2m_min[j])} / ${fmt(r.data.daily.temperature_2m_max[j])} °C</small></div>`;
    }).join('');

    const conf = results.length >= 5 && spreadT !== null && spreadT < 3 ? 'Accord plutôt bon sur la température maximale.'
      : results.length >= 3 && spreadT !== null && spreadT < 6 ? 'Accord moyen : gardez une marge.'
      : 'Confiance limitée : peu de modèles ou scénarios divergents.';
    $('confidence').innerHTML = `<b>${conf}</b><div class="bar"><i style="width:${Math.min(100, results.length / 6 * 100)}%"></i></div><div style="margin-top:5px">Écart T max : ${fmt(spreadT, 1)} °C · Écart pluie : ${fmt(spreadR, 1)} mm</div>`;

    renderDays();
    renderHours(day);
    U.renderLight(place, results, i);
    U.renderAdvice(results, hidx, hum, wind, cloud, cloudLow, rain);
    U.updateShadow(place);
    drawChart(day);
    initMap();
    renderFavs();
    U.renderAurora(aurora);
    if (sw) U.renderSpaceWeather(sw);
    initHourTabs();
    renderRain(day);
  }

  function renderDays() {
    const base = results[0].data.daily;
    $('days').innerHTML = base.time.map((d, i) => {
      const a = med(dailyVals('temperature_2m_min', i)), b = med(dailyVals('temperature_2m_max', i));
      const p = med(dailyVals('precipitation_sum', i)), c = med(dailyVals('cloud_cover_mean', i));
      const icon = p > 2 ? '🌧️' : c < 25 ? '☀️' : c < 65 ? '🌤️' : '☁️';
      return `<button class="day ${i === 0 ? 'active' : ''}" data-date="${d}"><div class="date">${new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</div><div class="icon">${icon}</div><strong>${fmt(a)}° / ${fmt(b)}°</strong><small>${fmt(p, 1)} mm · ${fmt(c)}%</small></button>`;
    }).join('');
    [...$('days').querySelectorAll('button')].forEach(b => b.onclick = () => {
      [...$('days').querySelectorAll('button')].forEach(x => x.classList.toggle('active', x === b));
      showDay(b.dataset.date);
    });
  }

  function showDay(d) {
    const i = results[0].data.daily.time.indexOf(d);
    if (i < 0) return;
    $('dayTitle').dataset.date = d;
    $('placeTitle').textContent = place.name + ' · ' + new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    const lo = med(dailyVals('temperature_2m_min', i)), hi = med(dailyVals('temperature_2m_max', i));
    const rain = med(dailyVals('precipitation_sum', i)), wind = med(dailyVals('wind_speed_10m_max', i)), cloud = med(dailyVals('cloud_cover_mean', i));
    $('temp').textContent = fmt(lo) + '° / ' + fmt(hi) + '°';
    $('rain').textContent = fmt(rain, 1) + ' mm';
    $('wind').textContent = fmt(wind) + ' km/h';
    $('cloud').textContent = fmt(cloud) + ' %';
    let ix = results[0].data.hourly.time.findIndex(t => t.startsWith(d + 'T06:'));
    if (ix < 0) ix = 0;
    const hum = med(hourlyVals('relative_humidity_2m', ix));
    const cloudLow = med(hourlyVals('cloud_cover_low', ix));
    renderHours(d);
    U.renderLight(place, results, i);
    U.renderAdvice(results, ix, hum, wind, cloud, cloudLow, rain);
    drawChart(d);
    renderRain(d);
  }

  function renderHours(day) {
    const times = results[0].data.hourly.time;
    const idxs = times.map((t, i) => t.startsWith(day) ? i : -1).filter(i => i >= 0);
    $('hours').innerHTML = idxs.map(i => `<tr><td>${new Date(times[i]).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</td><td>${fmt(med(hourlyVals('temperature_2m', i)))} °C</td><td>${fmt(med(hourlyVals('precipitation', i)), 1)} mm</td><td>${fmt(med(hourlyVals('cloud_cover', i)))} %</td><td>${fmt(med(hourlyVals('wind_speed_10m', i)))} km/h</td><td>${fmt(med(hourlyVals('relative_humidity_2m', i)))} %</td></tr>`).join('');
  }

  function drawChart(day) {
    const c = $('chart'), ctx = c.getContext('2d');
    const rect = c.getBoundingClientRect();
    const w = Math.max(320, rect.width * devicePixelRatio);
    const h = Math.max(200, rect.height * devicePixelRatio);
    c.width = w; c.height = h;
    ctx.clearRect(0, 0, w, h);
    const times = results[0].data.hourly.time;
    const ids = times.map((t, i) => t.startsWith(day) ? i : -1).filter(i => i >= 0);
    if (!ids.length) return;
    const valsT = ids.map(i => med(hourlyVals('temperature_2m', i)));
    const valsC = ids.map(i => med(hourlyVals('cloud_cover', i)));
    const min = Math.min(...valsT.filter(Number.isFinite), 0) - 2;
    const max = Math.max(...valsT.filter(Number.isFinite), 20) + 2;
    ctx.strokeStyle = '#31475a'; ctx.fillStyle = '#9fb4c4';
    ctx.font = `${11 * devicePixelRatio}px system-ui`;
    for (let k = 0; k < 5; k++) {
      const y = 20 * devicePixelRatio + k * (h - 45 * devicePixelRatio) / 4;
      ctx.beginPath(); ctx.moveTo(32 * devicePixelRatio, y); ctx.lineTo(w - 8 * devicePixelRatio, y); ctx.stroke();
    }
    function line(arr, lo, hi, color) {
      ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = 2.5 * devicePixelRatio;
      arr.forEach((v, n) => {
        const x = 35 * devicePixelRatio + n * (w - 48 * devicePixelRatio) / Math.max(1, arr.length - 1);
        const y = h - 20 * devicePixelRatio - (v - lo) / (hi - lo) * (h - 45 * devicePixelRatio);
        n ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      });
      ctx.stroke();
    }
    line(valsT, min, max, '#9ee3c0');
    line(valsC, 0, 100, '#8dcfff');
    ctx.fillText('Matin', 35 * devicePixelRatio, h - 3 * devicePixelRatio);
    ctx.fillText('Soir', w - 45 * devicePixelRatio, h - 3 * devicePixelRatio);
  }

  function renderFavs() {
    const fav = JSON.parse(localStorage.getItem(C.FAV_KEY) || '[]');
    $('favorites').innerHTML = '<button class="fav" id="saveFav">☆ Enregistrer ce lieu</button>' + fav.map((p, i) => `<button class="fav" data-fav="${i}">${esc(p.name)} ×</button>`).join('');
    $('saveFav').onclick = () => {
      if (!place) return;
      const a = JSON.parse(localStorage.getItem(C.FAV_KEY) || '[]');
      if (!a.some(x => x.lat === place.lat && x.lon === place.lon)) {
        a.unshift(place); localStorage.setItem(C.FAV_KEY, JSON.stringify(a.slice(0, 8))); renderFavs();
      }
    };
    [...$('favorites').querySelectorAll('[data-fav]')].forEach(b => b.onclick = () => {
      const a = JSON.parse(localStorage.getItem(C.FAV_KEY) || '[]');
      choosePlace(a[+b.dataset.fav]);
    });
  }

  // ===== Événements =====
  $('gps').onclick = () => {
    if (!navigator.geolocation) { U.renderStatus('Géolocalisation indisponible.'); return; }
    U.renderStatus('Recherche de votre position…', true);
    navigator.geolocation.getCurrentPosition(
      p => choosePlace({ name: 'Ma position', lat: p.coords.latitude, lon: p.coords.longitude }),
      () => U.renderStatus('GPS refusé ou indisponible.'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 }
    );
  };
  $('refresh').onclick = load;
  $('shadowHeight').addEventListener('change', () => U.updateShadow(place));
  window.addEventListener('resize', () => { if (results.length) drawChart($('dayTitle').dataset.date); });

  // ===== Démarrage =====
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      p => choosePlace({ name: 'Ma position', lat: p.coords.latitude, lon: p.coords.longitude }),
      () => U.renderStatus('GPS non autorisé : recherchez une destination ci-dessus.'),
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 300000 }
    );
  } else U.renderStatus('Recherchez une destination pour commencer.');
})();
