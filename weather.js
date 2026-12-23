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
    const get = async url => {
      try { const r = await fetch(url); return r.ok ? await r.json() : []; }
      catch (e) { return []; }
    };
    const [kpData, windData, magData] = await Promise.all([
      get(C.KP_FORECAST), get(C.SOLAR_WIND), get(C.SOLAR_MAG)
    ]);
    // Valeur valide (NOAA utilise null ou -9999 quand la mesure manque)
    const num = v => v !== null && v !== undefined && v !== '' && Number(v) > -9999 ? Number(v) : null;
    // Ligne la plus récente qui contient la mesure, satellite actif en priorité
    const latest = (rows, key) => {
      const ok = rows.filter(r => num(r[key]) !== null)
        .sort((a, b) => String(b.time_tag).localeCompare(String(a.time_tag)));
      return num((ok.find(r => r.active) || ok[0])?.[key]);
    };
    const kpRows = kpData.map(r => Array.isArray(r) ? { time_tag: r[0], Kp: r[1] } : { ...r, Kp: r.Kp ?? r.kp })
      .filter(r => r.time_tag !== 'time_tag');
    return {
      kp: latest(kpRows, 'Kp'),
      bz: latest(magData, 'bz_gsm'),
      speed: latest(windData, 'proton_speed'),
      density: latest(windData, 'proton_density')
    };
  }

  // Profil vertical Météo-France (AROME puis ARPEGE) pour la mer de nuages
  const LEVELS = [1000, 975, 950, 925, 900, 850, 800, 750, 700];
  async function fetchProfile(lat, lon) {
    try {
      const vars = ['wind_speed_10m', 'relative_humidity_2m'];
      LEVELS.forEach(p => vars.push(`cloud_cover_${p}hPa`, `geopotential_height_${p}hPa`));
      const params = new URLSearchParams({
        latitude: lat, longitude: lon, models: 'meteofrance_seamless',
        timezone: 'auto', forecast_days: C.FORECAST_DAYS, hourly: vars.join(',')
      });
      const r = await fetch(C.OPEN_METEO + '?' + params);
      if (!r.ok) return null;
      const d = await r.json();
      return { levels: LEVELS, hourly: d.hourly, elevation: d.elevation };
    } catch (e) { return null; }
  }

  async function geocode(q) {
    const u = C.GEOCODING + '?name=' + encodeURIComponent(q) + '&count=7&language=fr&format=json';
    const r = await fetch(u);
    if (!r.ok) throw Error('Recherche indisponible');
    return (await r.json()).results || [];
  }

  async function reverseGeocode(lat, lon) {
    try {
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

  async function fetchLightPollution(lat, lon) {
    if (!C.LIGHT_POLLUTION_KEY || C.LIGHT_POLLUTION_KEY === 'VOTRE_CLE_ICI') return null;
    try {
      const url = `${C.LIGHT_POLLUTION}?ql=${C.LIGHT_POLLUTION_LAYER}&qt=point_t&qd=${lon},${lat}&key=${C.LIGHT_POLLUTION_KEY}`;
      const r = await fetch(url);
      if (!r.ok) return null;
      const text = await r.text();
      const parts = text.trim().split(';').map(Number).filter(Number.isFinite);
      if (!parts.length) return null;
      const radiance = parts[parts.length - 1];
      let bortle = 9;
      if (radiance < 0.1) bortle = '1-2';
      else if (radiance < 0.3) bortle = '3';
      else if (radiance < 1) bortle = '4';
      else if (radiance < 3) bortle = '5';
      else if (radiance < 10) bortle = '6';
      else if (radiance < 30) bortle = '7';
      else if (radiance < 100) bortle = '8';
      return { radiance, bortle };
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

  return { fetchModel, fetchAllModels, fetchProfile, fetchAurora, fetchSpaceWeather, geocode, reverseGeocode, fetchLightPollution, med, spread, fmt };
})();
