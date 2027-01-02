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
  let basePlan = null, baseSat = null, layerControl = null;
  let webcamsCache = null;

  // Radar
  let radarFrames = [];
  let radarLayers = [];
  let radarIndex = 0;
  let radarVisible = false;
  let radarTimer = null;
  let radarData = null;
  const RADAR_MAX_NATIVE_ZOOM = 7; // Zoom maximal des tuiles RainViewer
  const MAP_START_ZOOM = RADAR_MAX_NATIVE_ZOOM; // Zoom au chargement de la carte

  // ===== Pastille d'état : 6 modèles = vert, 3 à 5 = orange, moins de 3 = rouge =====
  let updatedAt = null;
  function renderModelStatus() {
    const total = C.MODELS.length, n = results.length;
    const [level, label] = n === total ? ['ok', 'Tout fonctionne']
      : n >= 3 ? ['warn', 'Données partielles']
      : ['error', 'Données très limitées'];
    const heure = updatedAt ? ` · mis à jour à ${updatedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : '';
    U.renderStatus(`${label} · ${n}/${total} modèles · ${place.name}${heure}`, false, level);
  }

  // ===== Pluie au quart d'heure =====
  // Chaque valeur est le cumul des 15 minutes qui précèdent son horaire
  function renderNowcast(m) {
    const slots = (m?.time || []).slice(1).map((end, k) => ({
      start: m.time[k].slice(11, 16), mm: m.precipitation[k + 1]
    })).filter(x => Number.isFinite(x.mm));
    if (!slots.length) return;
    const total = slots.reduce((s, x) => s + x.mm, 0);
    const first = slots.find(x => x.mm >= 0.1);
    $('nowcastText').textContent = first
      ? `Pluie ou neige prévue à partir de ${first.start} · cumul ${total.toFixed(1).replace('.', ',')} mm`
      : 'Pas de pluie prévue.';
    const max = Math.max(1, ...slots.map(x => x.mm));
    $('nowcastBars').innerHTML = slots.map(x =>
      `<div><span>${x.mm.toFixed(1).replace('.', ',')}</span><i style="height:${Math.max(3, x.mm / max * 50)}px"></i><small>${x.start}</small></div>`
    ).join('');
    $('nowcast').classList.remove('hidden');
  }

  // ===== Partage du lieu =====
  function placeFromUrl() {
    const q = new URLSearchParams(location.search);
    if (!q.get('lat') || !q.get('lon')) return null;
    const lat = Number(q.get('lat')), lon = Number(q.get('lon'));
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
    // Le nom vient du lien : on retire les caractères pouvant injecter du HTML
    const name = (q.get('nom') || '').replace(/'/g, '’').replace(/[<>&"`]/g, '').slice(0, 80);
    return { name: name || 'Lieu partagé', lat, lon };
  }

  async function sharePlace() {
    const btn = $('share');
    const flash = text => {
      btn.textContent = text;
      setTimeout(() => { btn.textContent = '🔗 Partager ce lieu'; }, 2500);
    };
    if (!place) { flash('Choisissez d’abord un lieu'); return; }
    const url = new URL(location.origin + location.pathname);
    url.searchParams.set('lat', place.lat.toFixed(5));
    url.searchParams.set('lon', place.lon.toFixed(5));
    url.searchParams.set('nom', place.name);
    if (navigator.share) {
      try {
        await navigator.share({ title: `Météo photo · ${place.name}`, url: url.href });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return; // partage annulé
      }
    }
    try {
      await navigator.clipboard.writeText(url.href);
      flash('✓ Lien copié');
    } catch (e) {
      window.prompt('Copiez ce lien :', url.href);
    }
  }

  const MODE_KEY = 'pm_mode';
  function applyMode(mode) {
    const simple = mode === 'simple';
    document.body.classList.toggle('mode-simple', simple);
    const bS = $('modeSimple'), bC = $('modeComplet');
    if (bS) bS.classList.toggle('active', simple);
    if (bC) bC.classList.toggle('active', !simple);
    localStorage.setItem(MODE_KEY, simple ? 'simple' : 'complet');
  }
  applyMode(localStorage.getItem(MODE_KEY) || 'complet');
  if ($('modeSimple')) $('modeSimple').onclick = () => applyMode('simple');
  if ($('modeComplet')) $('modeComplet').onclick = () => applyMode('complet');

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dateNow = () => new Date().toLocaleDateString('en-CA');
  const dailyVals = (key, i) => results.map(r => r.data.daily?.[key]?.[i]).filter(Number.isFinite);
  const hourlyVals = (key, i) => results.map(r => r.data.hourly?.[key]?.[i]).filter(Number.isFinite);

  function safe(label, fn) {
    try { fn(); } catch (e) { console.error('[PhotoMétéo] Échec rendu « ' + label + ' » :', e); }
  }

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

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  }

  async function loadWebcams() {
    if (webcamsCache) return webcamsCache;
    try {
      const r = await fetch('webcams.json');
      if (!r.ok) return [];
      webcamsCache = await r.json();
      return webcamsCache;
    } catch (e) {
      console.warn('[PhotoMétéo] webcams.json indisponible', e);
      return [];
    }
  }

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

  async function load() {
    if (!place) return;
    const id = ++requestNo;
    U.renderStatus('Téléchargement des prévisions pour ' + place.name + '…', true);
    $('refresh').disabled = true;

    $('nowcast').classList.add('hidden');
    W.fetchNowcast(place.lat, place.lon)
      .then(m => { if (id === requestNo) renderNowcast(m); })
      .catch(e => console.warn('[PhotoMétéo] pluie au quart d’heure indisponible', e));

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

    const cached = res.length ? null : window.PM_EXTRAS.restore(place);
    if (cached) { res = cached.res; profile = cached.profile; }

    results = res;
    results.profile = profile;
    lastLP = lp;
    $('refresh').disabled = false;

    if (!results.length) {
      U.renderStatus('Aucun modèle n\'a répondu pour ce lieu.', false, 'error');
      safe('aurore', () => U.renderAurora(aurora));
      return;
    }

    selected = 0;
    lastAurora = aurora;
    updatedAt = new Date(cached ? cached.date : Date.now());
    if (!cached) window.PM_EXTRAS.keep(place, results);
    window.PM_RELEVE.setContext(place, results);
    render(aurora, sw, lp);
    renderModelStatus();
    if (cached) U.renderStatus(`Hors connexion · prévisions du ${updatedAt.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · ${place.name}`, false, 'idle');
    window.PM_EXTRAS.affut(results, place);
    safe('modèles', () => window.PM_EXTRAS.chart(results, results[0].data.daily.time[selected]));
  }

  async function choosePlace(p) { place = p; selected = 0; await load(); }

  function initMap() {
    if (!window.L || !place) return;

    if (!map) {
      map = L.map('map', { scrollWheelZoom: false }).setView([place.lat, place.lon], MAP_START_ZOOM);

      basePlan = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap'
      }).addTo(map);

      baseSat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: '© Esri, Maxar, Earthstar Geographics'
      });

      layerControl = L.control.layers(
        { 'Plan': basePlan, 'Satellite': baseSat },
        null,
        { position: 'topright', collapsed: true }
      ).addTo(map);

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
      map.setView([place.lat, place.lon], MAP_START_ZOOM);
      marker.setLatLng([place.lat, place.lon]);
    }

    setTimeout(() => map.invalidateSize(), 100);
    $('coords').textContent = `${place.name} · ${place.lat.toFixed(4)}, ${place.lon.toFixed(4)}`;

    if (!radarData) initRadar();
  }

  // ===== Radar de pluie RainViewer =====
  async function initRadar() {
    const bar = $('radarBar');
    if (!bar) return;
    bar.classList.remove('hidden');
    const btn = $('radarToggle');
    const info = $('radarInfo');
    const slider = $('radarSlider');

    if (info) info.textContent = 'Chargement des images radar…';
    if (btn) { btn.disabled = true; btn.textContent = '🌧️ Activer le radar'; }

    try {
      const r = await fetch('https://api.rainviewer.com/public/weather-maps.json');
      if (!r.ok) throw Error('HTTP ' + r.status);
      const d = await r.json();
      radarData = d;
      const past = d?.radar?.past || [];
      const nowcast = d?.radar?.nowcast || [];
      const all = [...past, ...nowcast];
      if (!all.length) throw Error('Aucune image radar');

      radarFrames = all.map(f => ({
        time: f.time,
        path: f.path,
        host: d.host || 'https://tilecache.rainviewer.com'
      }));
      radarIndex = radarFrames.length - 1;

      // maxNativeZoom limite le zoom des tuiles radar à ce que RainViewer fournit
      radarLayers = radarFrames.map(f => L.tileLayer(
        `${f.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`,
        {
          opacity: 0.7,
          attribution: '© RainViewer',
          crossOrigin: true,
          maxNativeZoom: RADAR_MAX_NATIVE_ZOOM,
          maxZoom: 19
        }
      ));

      if (slider) {
        slider.min = 0;
        slider.max = radarFrames.length - 1;
        slider.value = radarIndex;
        slider.oninput = () => {
          radarIndex = parseInt(slider.value, 10);
          if (radarVisible) showRadarFrame(radarIndex);
        };
      }

      if (btn) {
        btn.disabled = false;
        btn.textContent = '🌧️ Activer le radar';
        btn.onclick = () => toggleRadar();
      }
      if (info) info.textContent = `${radarFrames.length} images radar prêtes · cliquez pour afficher`;
    } catch (e) {
      console.warn('[PhotoMétéo] RainViewer indisponible', e);
      if (info) info.textContent = 'Radar indisponible pour le moment.';
      if (btn) { btn.disabled = true; btn.textContent = '🌧️ Radar indisponible'; }
    }
  }

  function showRadarFrame(idx) {
    if (!map || !radarLayers.length) return;
    radarLayers.forEach(l => { if (map.hasLayer(l)) map.removeLayer(l); });
    const layer = radarLayers[idx];
    if (layer) layer.addTo(map);
    const f = radarFrames[idx];
    const info = $('radarInfo');
    if (info && f) {
      const t = new Date(f.time * 1000);
      info.textContent = `Image radar : ${t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
    }
    const slider = $('radarSlider');
    if (slider) slider.value = idx;
  }

  function toggleRadar() {
    const btn = $('radarToggle');
    if (!map || !radarLayers.length) return;
    radarVisible = !radarVisible;
    if (radarVisible) {
      if (btn) { btn.classList.add('active'); btn.textContent = '🌧️ Désactiver le radar'; }
      // Si la carte est trop zoomée, la ramener à un zoom supporté
      if (map.getZoom() > RADAR_MAX_NATIVE_ZOOM) {
        map.setZoom(RADAR_MAX_NATIVE_ZOOM);
      }
      showRadarFrame(radarIndex);
      if (radarTimer) clearInterval(radarTimer);
      radarTimer = setInterval(() => {
        radarIndex = (radarIndex + 1) % radarFrames.length;
        showRadarFrame(radarIndex);
      }, 500);
    } else {
      if (btn) { btn.classList.remove('active'); btn.textContent = '🌧️ Activer le radar'; }
      if (radarTimer) { clearInterval(radarTimer); radarTimer = null; }
      radarLayers.forEach(l => { if (map.hasLayer(l)) map.removeLayer(l); });
    }
  }

  async function renderWebcams(place) {
    const el = $('webcamLink');
    if (!el || !place) return;
    const list = await loadWebcams();
    const near = list
      .map(w => ({ ...w, dist: haversineKm(place.lat, place.lon, w.lat, w.lon) }))
      .filter(w => w.dist <= 60)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 5);

    const skaping = `<a href="https://www.skaping.com/" target="_blank" rel="noopener" style="margin-top:8px;display:inline-block;padding:8px 12px;border-radius:10px;background:#245747;color:#fff;text-decoration:none;font-size:13px;font-weight:650">Ouvrir la carte des webcams Skaping</a>`;

    if (!near.length) {
      el.innerHTML = `<div>Pas de webcam locale à moins de 60 km.</div>${skaping}
        <small>Lien externe : la carte s'ouvre sur la France ; utilisez le déplacement pour rejoindre ${esc(place.name)} (${place.lat.toFixed(2)}, ${place.lon.toFixed(2)}).</small>`;
      return;
    }

    const typeIcon = t => t === 'montagne' ? '⛰️' : t === 'lac' ? '🌊' : t === 'mer' ? '🌅' : '🛫';

    el.innerHTML = `
      <div class="camlist">
        ${near.map(w => `
          <div class="camitem">
            <div class="camitem-head">
              <b>${typeIcon(w.type)} ${esc(w.name)}</b>
              <span>${w.dist.toFixed(0)} km</span>
            </div>
            <a href="${w.url}" target="_blank" rel="noopener">Voir la webcam</a>
          </div>`).join('')}
      </div>
      ${skaping}
      <small>Webcams à moins de 60 km, triées par distance. Chaque lien ouvre la page officielle.</small>`;
  }

  function renderTrend16() {
    const el = $('trend16');
    if (!el || !results.length) return;
    const d = results[0].data.daily;
    const n = d.time.length;
    if (!n) { el.textContent = '—'; return; }

    const avg = arr => {
      const v = arr.filter(Number.isFinite);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    };

    const tMin = avg(Array.from({ length: n }, (_, i) => med(dailyVals('temperature_2m_min', i))));
    const tMax = avg(Array.from({ length: n }, (_, i) => med(dailyVals('temperature_2m_max', i))));
    const rainTotal = Array.from({ length: n }, (_, i) => med(dailyVals('precipitation_sum', i))).reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);
    const rainDays = Array.from({ length: n }, (_, i) => med(dailyVals('precipitation_sum', i))).filter(v => Number.isFinite(v) && v >= 0.1).length;
    const cloudAvg = avg(Array.from({ length: n }, (_, i) => med(dailyVals('cloud_cover_mean', i))));
    const windAvg = avg(Array.from({ length: n }, (_, i) => med(dailyVals('wind_speed_10m_max', i))));
    const gustMax = Math.max(0, ...Array.from({ length: n }, (_, i) => med(dailyVals('wind_speed_10m_max', i)) || 0));
    const spreadT = avg(Array.from({ length: n }, (_, i) => spread(dailyVals('temperature_2m_max', i))));

    const f = (v, dec = 1) => Number.isFinite(v) ? v.toFixed(dec).replace('.', ',') : '—';

    el.innerHTML = `
      <div class="trendgrid">
        <div class="trenditem"><b>${f(tMin)}° / ${f(tMax)}°</b><span>T min / T max moyens</span></div>
        <div class="trenditem"><b>${f(rainTotal)} mm</b><span>Pluie cumulée · ${rainDays} j</span></div>
        <div class="trenditem"><b>${f(cloudAvg, 0)} %</b><span>Nuages moyens</span></div>
        <div class="trenditem"><b>${f(windAvg, 0)} km/h</b><span>Vent moyen · max ${f(gustMax, 0)}</span></div>
        <div class="trenditem"><b>± ${f(spreadT)} °C</b><span>Écart moyen des modèles</span></div>
      </div>`;
  }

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
    const sunset = d.sunset?.[i] ? new Date(d.sunset[i]) : null;
    const sunriseNext = d.sunrise?.[i + 1] ? new Date(d.sunrise[i + 1]) : null;

    const nightIdx = [];
    for (let k = 0; k < times.length; k++) {
      const t = new Date(times[k]);
      if (sunset && t >= sunset && (!sunriseNext || t <= sunriseNext) && U.sunElevation(t, place.lat, place.lon) < -18) nightIdx.push(k);
    }

    const nightClouds = nightIdx.map(k => ({
      k, date: new Date(times[k]),
      cloud: med(hourlyVals('cloud_cover', k)),
      low: med(hourlyVals('cloud_cover_low', k))
    })).filter(x => Number.isFinite(x.cloud));

    const cloudAvg = nightClouds.length
      ? Math.round(nightClouds.reduce((a, b) => a + b.cloud, 0) / nightClouds.length)
      : null;

    let bestSlot = null;
    for (const x of nightClouds) {
      if (!bestSlot || x.cloud < bestSlot.cloud) bestSlot = x;
    }

    const fmtT = t => t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
    const bortleTxt = lp && Number.isFinite(lp.radiance)
      ? `<div>💡 Pollution lumineuse : <b>Bortle ${lp.bortle}</b> (${lp.radiance.toFixed(2)} nW/cm²·sr)</div>`
      : `<div>💡 Pollution lumineuse : <b>indisponible</b></div>`;

    const moonBad = moon.illum > 60;
    const cloudBad = cloudAvg !== null && cloudAvg > 60;
    const cloudGood = cloudAvg !== null && cloudAvg < 25;
    const moonGood = moon.illum < 25;
    let verdict = '';
    let color = '#397b50';
    if (cloudBad && moonBad) { verdict = 'Nuit défavorable : lune trop lumineuse et ciel trop nuageux.'; color = '#a8792d'; }
    else if (moonBad) { verdict = 'Lune trop lumineuse pour la Voie lactée' + (cloudAvg !== null ? ` (couverture nuageuse ${cloudAvg}%)` : '') + '.'; color = '#a8792d'; }
    else if (cloudBad) { verdict = `Trop nuageux cette nuit (moyenne ${cloudAvg}%) même si la lune est discrète.`; color = '#a8792d'; }
    else if (cloudGood && moonGood) { verdict = 'Très bonnes conditions pour la Voie lactée : lune discrète et ciel dégagé.'; color = '#397b50'; }
    else { verdict = 'Conditions moyennes pour la Voie lactée : surveillez les trouées.'; color = '#397b50'; }

    const bestTxt = bestSlot
      ? `<div>🔭 Meilleur créneau cette nuit : <b>${fmtT(bestSlot.date)}</b> (nuages ${Math.round(bestSlot.cloud)}%)</div>`
      : '';

    const hm = t => t ? fmtT(t) : '—';
    let dark = 'pas de nuit noire';
    if (sunset) {
      const midnight = new Date(sunset.getTime() + 252e5), morning = new Date(sunset.getTime() + 648e5);
      const lowest = U.findSunCross(-18, sunset, midnight, place.lat, false, place.lon);
      const dawn = U.findSunCross(-18, new Date(sunset.getTime() + 216e5), morning, place.lat, true, place.lon);
      if (nightIdx.length) dark = `${fmtT(lowest)} à ${fmtT(dawn)}`;
    }
    const mt = U.moonTimes(day, place.lat, place.lon);

    el.innerHTML = `
      <div style="font-size:13px;margin-bottom:6px">🌌 Nuit noire : <b>${dark}</b><br>🌙 Lune : lever <b>${hm(mt.rise)}</b> · coucher <b>${hm(mt.set)}</b></div>
      <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:13px">
        <div>🌙 <b>${moon.name}</b> · ${moon.illum}% illuminée</div>
        <div>☁ Nuages cette nuit : <b>${cloudAvg !== null ? cloudAvg + '%' : '—'}</b></div>
      </div>
      <div style="margin-top:6px;font-size:13px">${bortleTxt}</div>
      ${bestTxt ? `<div style="margin-top:4px;font-size:13px">${bestTxt}</div>` : ''}
      <div style="margin-top:8px;font-size:13px;color:${color};font-weight:600">${verdict}</div>
    `;

    safe('voie lactée', () => U.renderVoieLactee(day, place.lat, place.lon, results, lp));
  }

  function renderHero(i) {
    const base = results[0].data.daily;
    const times = results[0].data.hourly.time;
    const day = base.time[i];
    U.renderNow(results, place, i);
    if ($('dayTitle')) $('dayTitle').dataset.date = day;
    if ($('placeTitle')) $('placeTitle').textContent = place.name + ' · ' + new Date(day + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    const lo = med(dailyVals('temperature_2m_min', i));
    const hi = med(dailyVals('temperature_2m_max', i));
    const rain = med(dailyVals('precipitation_sum', i));
    const wind = med(dailyVals('wind_speed_10m_max', i));
    const cloud = med(dailyVals('cloud_cover_mean', i));
    if ($('temp')) $('temp').textContent = fmt(lo) + '° / ' + fmt(hi) + '°';
    if ($('description')) $('description').textContent = cloud === null ? 'Données indisponibles' : cloud < 25 ? 'Ciel potentiellement dégagé' : cloud < 65 ? 'Ciel variable' : 'Ciel très nuageux';
    if ($('rain')) $('rain').textContent = fmt(rain, 1) + ' mm';
    if ($('wind')) $('wind').textContent = fmt(wind) + ' km/h';
    if ($('cloud')) $('cloud').textContent = fmt(cloud) + ' %';

    let hidx = times.findIndex(t => t.startsWith(day + 'T06:'));
    if (hidx < 0) hidx = 0;
    const hum = med(hourlyVals('relative_humidity_2m', hidx));
    if ($('humidity')) $('humidity').textContent = fmt(hum) + ' %';

    const spreadT = spread(dailyVals('temperature_2m_max', i));
    const spreadR = spread(dailyVals('precipitation_sum', i));
    const enough = results.length >= 3;
    let score = null;
    if (enough && rain !== null && wind !== null && cloud !== null) {
      const rainPenalty = Math.min(40, rain * 2.5);
      const windPenalty = Math.min(25, wind * 0.6);
      const cloudPenalty = cloud * 0.2;
      score = Math.max(0, Math.min(100, Math.round(100 - rainPenalty - windPenalty - cloudPenalty)));
    }
    if ($('score')) $('score').textContent = score === null ? '—' : score + '/100';
    if ($('scoreLabel')) $('scoreLabel').textContent = score === null ? 'Lecture limitée' : 'Indice météo simplifié';
    if ($('scoreText')) $('scoreText').textContent = score === null
      ? 'Il faut au moins trois modèles et des données complètes pour calculer cet indicateur.'
      : 'Indice de confort météo général uniquement : la lumière, le relief et les nuages à l\'horizon doivent être vérifiés séparément.';

    const signals = [];
    if (day === dateNow() && lastAurora !== null && lastAurora >= 10) signals.push([`Aurore possible (${lastAurora}%)`, 'warn']);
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

    if ($('signals')) $('signals').innerHTML = signals.map(x => `<span class="chip ${x[1]}">${x[0]}</span>`).join('') || '<span class="chip">Signaux insuffisants</span>';

    if ($('modelCount')) $('modelCount').textContent = results.length + ' / 6 reçus';
    if ($('models')) $('models').innerHTML = C.MODELS.map(m => {
      const r = results.find(x => x.model.id === m.id);
      if (!r) return `<div class="model"><div class="modeltop"><b>${m.name}</b><span class="state bad">Indisponible</span></div><small>${m.origin}</small></div>`;
      const j = r.data.daily.time.indexOf(day);
      return `<div class="model"><div class="modeltop"><b>${m.name}</b><span class="state">Reçu</span></div><small>${m.origin} · ${fmt(r.data.daily.temperature_2m_min[j])} / ${fmt(r.data.daily.temperature_2m_max[j])} °C</small></div>`;
    }).join('');

    const conf = results.length >= 5 && spreadT !== null && spreadT < 3 ? 'Accord plutôt bon sur la température maximale.'
      : results.length >= 3 && spreadT !== null && spreadT < 6 ? 'Accord moyen : gardez une marge.'
      : 'Confiance limitée : peu de modèles ou scénarios divergents.';
    if ($('confidence')) $('confidence').innerHTML = `<b>${conf}</b><div class="bar"><i style="width:${Math.min(100, results.length / 6 * 100)}%"></i></div><div style="margin-top:5px">Écart T max : ${fmt(spreadT, 1)} °C · Écart pluie : ${fmt(spreadR, 1)} mm</div>`;
  }

  function render(aurora, sw, lp) {
    const base = results[0].data.daily;
    const times = results[0].data.hourly.time;
    let i = base.time.indexOf(dateNow()); if (i < 0) i = 0;
    const day = base.time[i];

    safe('hero', () => renderHero(i));
    safe('jours', () => renderDays());
    safe('tendance', () => renderTrend16());
    safe('heures', () => renderHours(day));
    safe('lumière', () => U.renderLight(place, results, i));
    safe('couche nuageuse', () => U.renderCloudLayer(results, place, day));
    safe('conseil', () => U.renderAdvice(results, place, i));
    safe('ombre', () => U.updateShadow(place));
    safe('ligne neige', () => U.renderLigneNeige(results));
    safe('verglas', () => U.renderVerglas(results));
    safe('vent affût', () => U.renderWindAffut(results));
    safe('ambiance', () => U.renderAmbiance(results, place, day));
    safe('graphique', () => drawChart(day));
    safe('carte', () => initMap());
    safe('webcams', () => renderWebcams(place));
    safe('favoris', () => renderFavs());
    safe('aurore', () => U.renderAurora(aurora));
    safe('météo spatiale', () => { if (sw) U.renderSpaceWeather(sw); });
    safe('nuit', () => renderNight(day, lp));
    safe('onglets', () => initHourTabs());
    safe('pluie', () => renderRain(day));
  }

  // Soleil, heures dorée et bleue, lune : affichés dans chaque carte de jour
  function dayLight(day, i) {
    const d = results[0].data.daily;
    if (!d.sunrise?.[i] || !d.sunset?.[i]) return '';
    const tz = results[0].data.timezone || 'Europe/Paris';
    const hm = t => t ? t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz }) : '—';
    const s = new Date(d.sunrise[i]), e = new Date(d.sunset[i]);
    const before = new Date(s - 108e5), after = new Date(+e + 108e5);
    const cross = (deg, a, b, up) => U.findSunCross(deg, a, b, place.lat, up, place.lon);
    const am4 = cross(-4, before, s, true), pm4 = cross(-4, e, after, false);
    const moon = U.moonTimes(day, place.lat, place.lon);
    return `<div class="daylight">
      <span>☀️ ${hm(s)} – ${hm(e)}</span>
      <span class="gold">Dorée ${hm(am4)}–${hm(s)}<br>et ${hm(cross(6, s, e, false))}–${hm(pm4)}</span>
      <span class="blue">Bleue ${hm(cross(-6, before, s, true))}–${hm(am4)}<br>et ${hm(pm4)}–${hm(cross(-6, e, after, false))}</span>
      <span>🌙 ${moonInfo(new Date(day + 'T23:00')).illum} % · ↑ ${hm(moon.rise)} ↓ ${hm(moon.set)}</span>
    </div>`;
  }

  function renderDays() {
    const base = results[0].data.daily;
    $('days').innerHTML = base.time.map((d, i) => {
      const a = med(dailyVals('temperature_2m_min', i)), b = med(dailyVals('temperature_2m_max', i));
      const p = med(dailyVals('precipitation_sum', i)), c = med(dailyVals('cloud_cover_mean', i));
      const icon = p > 2 ? '🌧️' : c < 25 ? '☀️' : c < 65 ? '🌤️' : '☁️';
      const extra = dayLight(d, i) + window.PM_EXTRAS.badges(results, place, d, i);
      return `<button class="day ${i === 0 ? 'active' : ''}" data-date="${d}"><div class="date">${new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</div><div class="icon">${icon}</div><strong>${fmt(a)}° / ${fmt(b)}°</strong><small>${fmt(p, 1)} mm · ${fmt(c)}%</small>${extra}</button>`;
    }).join('');
    [...$('days').querySelectorAll('button')].forEach(b => b.onclick = () => {
      [...$('days').querySelectorAll('button')].forEach(x => x.classList.toggle('active', x === b));
      showDay(b.dataset.date);
    });
  }

  function showDay(d) {
    const i = results[0].data.daily.time.indexOf(d);
    if (i < 0) return;
    safe('hero', () => renderHero(i));
    safe('heures', () => renderHours(d));
    safe('lumière', () => U.renderLight(place, results, i));
    safe('couche nuageuse', () => U.renderCloudLayer(results, place, d));
    safe('conseil', () => U.renderAdvice(results, place, i));
    safe('ligne neige', () => U.renderLigneNeige(results));
    safe('verglas', () => U.renderVerglas(results));
    safe('vent affût', () => U.renderWindAffut(results));
    safe('ambiance', () => U.renderAmbiance(results, place, d));
    safe('graphique', () => drawChart(d));
    safe('pluie', () => renderRain(d));
    safe('modèles', () => window.PM_EXTRAS.chart(results, d));
    safe('nuit', () => renderNight(d, lastLP));
  }

  function renderHours(day) {
    const times = results[0].data.hourly.time;
    const idxs = times.map((t, i) => t.startsWith(day) ? i : -1).filter(i => i >= 0);
    $('hours').innerHTML = idxs.map(i => `<tr><td>${new Date(times[i]).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</td><td>${fmt(med(hourlyVals('temperature_2m', i)))} °C</td><td>${fmt(med(hourlyVals('precipitation', i)), 1)} mm</td><td>${fmt(med(hourlyVals('cloud_cover', i)))} %</td><td>${fmt(med(hourlyVals('wind_speed_10m', i)))} km/h</td><td>${fmt(med(hourlyVals('relative_humidity_2m', i)))} %</td></tr>`).join('');
  }

  function drawChart(day) {
    const c = $('chart');
    if (!c) { console.warn('[PhotoMétéo] canvas #chart introuvable'); return; }
    const rect = c.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      console.warn('[PhotoMétéo] canvas #chart a une taille nulle', rect);
      return;
    }
    const ctx = c.getContext('2d');
    const w = Math.max(320, rect.width * devicePixelRatio);
    const h = Math.max(200, rect.height * devicePixelRatio);
    c.width = w; c.height = h;
    ctx.clearRect(0, 0, w, h);
    const times = results[0].data.hourly.time;
    const ids = times.map((t, i) => t.startsWith(day) ? i : -1).filter(i => i >= 0);
    if (!ids.length) {
      console.warn('[PhotoMétéo] aucune heure pour le jour', day);
      return;
    }
    const valsT = ids.map(i => med(hourlyVals('temperature_2m', i)));
    const valsC = ids.map(i => med(hourlyVals('cloud_cover', i)));
    if (!valsT.some(Number.isFinite)) {
      console.warn('[PhotoMétéo] aucune température exploitable pour le graphique');
      return;
    }
    const min = Math.min(...valsT.filter(Number.isFinite), 0) - 2;
    const max = Math.max(...valsT.filter(Number.isFinite), 20) + 2;
    ctx.strokeStyle = '#d5e2d0'; ctx.fillStyle = '#64776a';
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
    line(valsT, min, max, '#3d8055');
    line(valsC, 0, 100, '#6a9caa');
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

  $('gps').onclick = () => {
    if (!navigator.geolocation) { U.renderStatus('Géolocalisation indisponible.', false, 'warn'); return; }
    U.renderStatus('Recherche de votre position…', true);
    navigator.geolocation.getCurrentPosition(
      async p => {
        const name = await W.reverseGeocode(p.coords.latitude, p.coords.longitude);
        choosePlace({ name: name || 'Ma position', lat: p.coords.latitude, lon: p.coords.longitude });
      },
      () => U.renderStatus('GPS refusé ou indisponible.', false, 'warn'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 }
    );
  };
  $('refresh').onclick = load;
  $('share').onclick = sharePlace;
  $('shadowHeight').addEventListener('change', () => U.updateShadow(place));
  window.addEventListener('resize', () => { if (results.length) drawChart($('dayTitle')?.dataset.date); });

  window.PM_APP = { showSuggestions, map: () => map };
  const shared = placeFromUrl() || window.PM_EXTRAS.last();
  if (shared) {
    choosePlace(shared); // lien partagé ou dernier lieu avant le GPS
  } else if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      async p => {
        const name = await W.reverseGeocode(p.coords.latitude, p.coords.longitude);
        choosePlace({ name: name || 'Ma position', lat: p.coords.latitude, lon: p.coords.longitude });
      },
      () => U.renderStatus('GPS non autorisé : recherchez une destination ci-dessus.', false, 'warn'),
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 300000 }
    );
  } else U.renderStatus('Recherchez une destination pour commencer.');
})();