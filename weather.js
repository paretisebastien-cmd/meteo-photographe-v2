// Appels API et calculs météo
window.PM_WEATHER = (() => {
  const C = window.PM_CONFIG;

  async function fetchModel(model, lat, lon) {
    const params = new URLSearchParams({
      latitude: lat, longitude: lon, models: model.id,
      timezone: 'auto', forecast_days: C.FORECAST_DAYS,
      hourly: C.HOURLY_VARS, daily: C.DAILY_VARS
    });
    const r = await fetch(C.OPEN_METEO + '?' + params);
    if (!r.ok) throw Error('HTTP ' + r.status);
    const d = await r.json();
    if (!d.daily?.time?.length || !d.hourly?.time?.length) throw Error('Données incomplètes');
    return { model, data: d };
  }

  async function fetchAllModels(lat, lon) {
    const settled = await Promise.allSettled(C.MODELS.map(m => fetchModel(m, lat, lon)));
    return settled.filter(x => x.status === 'fulfilled').map(x => x.value);
  }

  async function fetchAurora(lat, lon) {
    try {
      const r = await fetch(C.OVATION);
      if (!r.ok) throw Error('HTTP ' + r.status);
      const d = await r.json();
      let best = 0, bestDist = Infinity;
      for (const [plon, plat, prob] of d.coordinates) {
        const dist = Math.hypot(plat - lat, plon - lon);
        if (dist < bestDist) { bestDist = dist; best = prob; }
      }
      return best;
    } catch (e) { return null; }
  }

  async function fetchSpaceWeather() {
    try {
      const [kpRes, windRes] = await Promise.all([
        fetch(C.KP_FORECAST), fetch(C.SOLAR_WIND)
      ]);
      const kpData = await kpRes.json();
      const windData = await windRes.json();
      const kpRows = kpData.slice(1);
      const lastKp = kpRows.filter(r => r[1] !== null && r[1] !== undefined).slice(-1)[0];
      const lastWind = windData.slice(-1)[0];
      return {
        kp: lastKp ? parseFloat(lastKp[1]) : null,
        bz: lastWind ? parseFloat(lastWind[3]) : null,
        speed: lastWind ? parseFloat(lastWind[1]) : null,
        density: lastWind ? parseFloat(lastWind[2]) : null
      };
    } catch (e) { return null; }
  }

  async function geocode(q) {
    const u = C.GEOCODING + '?name=' + encodeURIComponent(q) + '&count=7&language=fr&format=json';
    const r = await fetch(u);
    if (!r.ok) throw Error('Recherche indisponible');
    return (await r.json()).results || [];
  }

  // Géocodage inverse fiable via Open-Meteo (déjà autorisé par le navigateur)
  async function reverseGeocode(lat, lon) {
    try {
      // Open-Meteo n'expose pas d'endpoint /reverse officiel public simple,
      // on passe par Nominatim (OpenStreetMap) avec une requête légère.
      const u = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10&addressdetails=1&accept-language=fr`;
      const r = await fetch(u, { headers: { 'Accept': 'application/json' } });
      if (!r.ok) return null;
      const d = await r.json();
      const a = d.address || {};
      return a.village || a.town || a.city || a.municipality || a.hamlet || a.county || null;
    } catch (e) {
      return null;
    }
  }

  const med = a => {
    const b = a.filter(Number.isFinite).sort((x, y) => x - y);
    if (!b.length) return null;
    const m = Math.floor(b.length / 2);
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  };
  const spread = a => {
    const b = a.filter(Number.isFinite);
    return b.length > 1 ? Math.max(...b) - Math.min(...b) : null;
  };
  const fmt = (v, n = 0) => Number.isFinite(v) ? v.toFixed(n) : '—';

  return { fetchModel, fetchAllModels, fetchAurora, fetchSpaceWeather, geocode, reverseGeocode, med, spread, fmt };
})();
