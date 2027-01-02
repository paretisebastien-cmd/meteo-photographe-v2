// Hors connexion, graphique des modèles, confiance, sites, favoris, affût
window.PM_EXTRAS = (() => {
  const $ = id => document.getElementById(id);
  const U = window.PM_UI, W = window.PM_WEATHER, C = window.PM_CONFIG;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage plein ou bloqué */ } };

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  // 1. Dernier lieu et dernières prévisions
  const keep = (place, res) => {
    save('pm_last', place);
    save('pm_cache', { place, date: Date.now(), res: [...res], profile: res.profile });
  };
  const restore = place => {
    const c = load('pm_cache');
    if (!c || Math.abs(c.place.lat - place.lat) > 0.01 || Math.abs(c.place.lon - place.lon) > 0.01) return null;
    c.res.profile = c.profile;
    return c;
  };

  // 2. Température : un trait fin par modèle, médiane en trait épais
  const COLORS = ['#3b76b5', '#8a5cc2', '#c4453d', '#d98a1f', '#2a9d8f', '#b0508a'];
  function chart(results, day) {
    const ids = results[0].data.hourly.time.map((t, i) => t.startsWith(day) ? i : -1).filter(i => i >= 0);
    const series = results.map(r => ids.map(i => r.data.hourly.temperature_2m?.[i]));
    const all = series.flat().filter(Number.isFinite);
    if (!all.length) return;
    const min = Math.floor(Math.min(...all)) - 1, max = Math.ceil(Math.max(...all)) + 1;
    const x = n => 30 + n * 300 / Math.max(1, ids.length - 1), y = v => 150 - (v - min) / (max - min) * 140;
    const line = (a, color, w) => `<polyline fill="none" stroke="${color}" stroke-width="${w}" points="${a.map((v, n) => Number.isFinite(v) ? `${x(n)},${y(v)}` : '').join(' ')}"/>`;
    const median = ids.map(i => U.medOf(results.map(r => r.data.hourly.temperature_2m?.[i])));
    $('chartModels').innerHTML = `<svg viewBox="0 0 340 170" width="100%">
      ${[min, (min + max) / 2, max].map(v => `<line x1="30" x2="330" y1="${y(v)}" y2="${y(v)}" stroke="#d5e2d0"/><text x="0" y="${y(v) + 3}" font-size="9" fill="#64776a">${Math.round(v)}°</text>`).join('')}
      ${series.map((a, k) => line(a, COLORS[k], 1)).join('')}${line(median, '#1b3028', 3)}
      ${[0, 6, 12, 18].map(h => `<text x="${x(h)}" y="166" font-size="9" fill="#64776a">${h} h</text>`).join('')}</svg>
      <div class="modlegend">${results.map((r, k) => `<span style="color:${COLORS[k]}">● ${esc(r.model.name)}</span>`).join('')}<span>━ Consensus</span></div>`;
  }

  // 3. Confiance et occasions photo d'une carte jour
  function badges(results, place, day, i) {
    const vals = k => results.map(r => r.data.daily[k]?.[i]).filter(Number.isFinite);
    const t = vals('temperature_2m_max'), p = vals('precipitation_sum');
    let conf = '<span>Confiance : un seul modèle</span>';
    if (t.length > 1 && p.length > 1) {
      const wet = p.filter(v => v >= 1).length / p.length;
      const pct = Math.max(0, Math.round(Math.max(wet, 1 - wet) * 100 - Math.max(0, Math.max(...t) - Math.min(...t) - 2) * 8));
      conf = `<span class="conf ${pct >= 75 ? 'ok' : pct >= 55 ? 'warn' : 'low'}">Confiance ${pct} %</span>`;
    }
    const occ = Object.values(U.evalAmbiance(results, place, day).familles).flat().sort((a, b) => b.level - a.level).slice(0, 3);
    return `<div class="daylight">${occ.map(o => `<span>📷 ${esc(o.text)}</span>`).join('')}${conf}</div>`;
  }

  // 4. Sites naturels (OpenStreetMap), uniquement sur demande
  async function searchSites() {
    const q = $('place').value.trim();
    if (q.length < 3) { $('place').focus(); return; }
    const btn = $('siteSearch');
    btn.disabled = true;
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=7&accept-language=fr&q=' + encodeURIComponent(q));
      if (!r.ok) throw Error('HTTP ' + r.status);
      const list = (await r.json()).map(x => ({ name: x.name || x.display_name.split(',')[0], admin1: x.display_name.split(',').slice(1, 3).join(',').trim(), latitude: +x.lat, longitude: +x.lon }));
      window.PM_APP.showSuggestions(list);
      btn.textContent = list.length ? '🏞️ Chercher un site' : 'Aucun site trouvé';
    } catch (e) { btn.textContent = 'Recherche indisponible'; }
    btn.disabled = false;
  }

  // 5. Occasions photo des favoris sur 3 jours
  async function favorites() {
    const favs = load(C.FAV_KEY) || [], out = $('favAmbiance'), btn = $('favAmbianceBtn');
    if (!favs.length) { out.textContent = 'Enregistrez d’abord un favori.'; return; }
    btn.disabled = true; out.textContent = 'Chargement…';
    let html = '';
    for (const p of favs) {
      let lines = [];
      try {
        const res = await W.fetchAllModels(p.lat, p.lon);
        lines = res[0].data.daily.time.slice(0, 3).flatMap(day => {
          const list = Object.values(U.evalAmbiance(res, p, day).familles).flat().filter(o => o.level >= 2);
          const when = new Date(day + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
          return list.length ? [`${when} : ${list.map(o => o.text).join(', ')}`] : [];
        });
        if (!lines.length) lines = ['Rien de marquant sur 3 jours.'];
      } catch (e) { lines = ['Prévisions indisponibles.']; }
      html += `<p><b>${esc(p.name)}</b><br>${lines.map(esc).join('<br>')}</p>`;
      out.innerHTML = html;
    }
    btn.disabled = false;
  }

  // 6. Boussole et zone d'affût
  let wind = null, here = null, zone = null, showZone = false, heading = 0;
  const rad = d => d * Math.PI / 180;
  function affut(results, place) {
    here = place;
    const n = U.nearestHourIndex(results[0].data.hourly.time, new Date());
    const dirs = results.map(r => r.data.hourly.wind_direction_10m?.[n]).filter(Number.isFinite);
    const speed = U.medOf(results.map(r => r.data.hourly.wind_speed_10m?.[n]));
    if (!dirs.length || !Number.isFinite(speed)) { wind = null; $('rose').textContent = 'Direction du vent indisponible.'; return; }
    const s = dirs.reduce((a, d) => a + Math.sin(rad(d)), 0) / dirs.length;
    const c = dirs.reduce((a, d) => a + Math.cos(rad(d)), 0) / dirs.length;
    wind = { from: (Math.atan2(s, c) * 180 / Math.PI + 360) % 360, speed, unsure: speed < 5 || Math.hypot(s, c) < 0.75 };
    rose(); drawZone();
  }
  function rose() {
    if (!wind) return;
    const cone = (a, color) => `<path transform="rotate(${a} 100 100)" d="M100 100 L62 34 A76 76 0 0 1 138 34 Z" fill="${color}" opacity=".55"/>`;
    $('rose').innerHTML = `<svg viewBox="0 0 200 200" width="220"><g transform="rotate(${-heading} 100 100)">
      <circle cx="100" cy="100" r="90" fill="none" stroke="#b9cbb5"/>${cone(wind.from, '#c4453d')}${cone(wind.from + 180, '#3d8055')}
      ${['N', 'E', 'S', 'O'].map((l, k) => `<text x="100" y="20" text-anchor="middle" font-size="14" transform="rotate(${k * 90} 100 100)">${l}</text>`).join('')}</g>
      <circle cx="100" cy="100" r="7" fill="#1b3028"/></svg>
      <div>${wind.unsure ? '⚠️ Vent faible ou incertain : vérifiez sur place.' : `Vent ${Math.round(wind.speed)} km/h. Au centre, l’animal. <b>Évitez la zone rouge</b> (d’où vient le vent) : vos odeurs iraient vers lui. Placez-vous côté <b>vert</b>.`}</div>`;
  }
  // La rose est centrée sur l'animal : rouge = d'où vient le vent, vert = sous le vent
  function drawZone() {
    const map = window.PM_APP.map();
    if (!map) return;
    if (zone) { zone.remove(); zone = null; }
    if (!showZone || !wind || !here) return;
    const point = a => [here.lat + 150 * Math.cos(rad(a)) / 111320, here.lon + 150 * Math.sin(rad(a)) / (111320 * Math.cos(rad(here.lat)))];
    const sector = (a, color) => L.polygon([[here.lat, here.lon], ...[-30, -15, 0, 15, 30].map(d => point(a + d))], { color, weight: 1, fillOpacity: 0.35, interactive: false });
    zone = L.layerGroup([sector(wind.from, '#c4453d'), sector(wind.from + 180, '#3d8055')]).addTo(map);
  }
  const turn = e => {
    const h = e.webkitCompassHeading ?? (e.absolute && e.alpha !== null ? 360 - e.alpha : null);
    if (h !== null && Math.abs(h - heading) > 3) { heading = h; rose(); }
  };
  $('compassBtn').onclick = async () => {
    try {
      if (window.DeviceOrientationEvent?.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') return;
      addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', turn);
      $('compassBtn').textContent = '🧭 Boussole activée';
    } catch (e) { $('compassBtn').textContent = 'Boussole indisponible'; }
  };
  $('zoneBtn').onclick = () => {
    const map = window.PM_APP.map();
    if (!map || !wind) return;
    showZone = !showZone;
    map.setView([here.lat, here.lon], showZone ? 17 : 7);
    drawZone();
    $('zoneBtn').textContent = showZone ? 'Masquer la zone' : '🗺️ Voir sur la carte';
    if (showZone) $('map').scrollIntoView({ behavior: 'smooth' });
  };
  $('siteSearch').onclick = e => { e.stopPropagation(); searchSites(); };
  $('place').addEventListener('keydown', e => { if (e.key === 'Enter') searchSites(); });
  $('favAmbianceBtn').onclick = favorites;

  return { keep, restore, last: () => load('pm_last'), chart, badges, affut };
})();
