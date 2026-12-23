// Astronomie et rendu DOM
window.PM_UI = (() => {
  const $ = id => document.getElementById(id);

  function sunElevation(date, lat) {
    const rad = Math.PI / 180;
    const start = new Date(date.getFullYear(), 0, 0);
    const dayOfYear = Math.floor((date - start) / 86400000);
    const decl = -23.44 * Math.cos(rad * (360 / 365) * (dayOfYear + 10));
    const hour = date.getHours() + date.getMinutes() / 60;
    const ha = rad * (hour - 12) * 15;
    return Math.asin(Math.sin(lat * rad) * Math.sin(decl * rad) + Math.cos(lat * rad) * Math.cos(decl * rad) * Math.cos(ha)) / rad;
  }
  function findSunCross(target, from, to, lat, rising) {
    let a = from.getTime(), b = to.getTime();
    for (let k = 0; k < 40; k++) {
      const m = (a + b) / 2;
      const el = sunElevation(new Date(m), lat);
      if ((rising && el < target) || (!rising && el > target)) a = m; else b = m;
    }
    return new Date((a + b) / 2);
  }

  function renderLight(place, results, i) {
    const el = $('light');
    if (!el || !place || !results.length) return;
    const d = results[0].data.daily;
    if (!d?.sunrise?.[i]) return;
    const s = new Date(d.sunrise[i]), e = new Date(d.sunset[i]);
    const dawn = new Date(s.getTime() - 90 * 60000);
    const dusk = new Date(e.getTime() + 90 * 60000);
    const goldStart = findSunCross(-4, dawn, s, place.lat, true);
    const goldEnd = findSunCross(6, dawn, s, place.lat, true);
    const blueStart = findSunCross(-6, dawn, s, place.lat, true);
    const eveGoldStart = findSunCross(6, e, dusk, place.lat, false);
    const eveGoldEnd = findSunCross(-4, e, dusk, place.lat, false);
    const eveBlueEnd = findSunCross(-6, e, dusk, place.lat, false);
    const fmtT = t => t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    el.innerHTML = `
      <div style="font-size:13px;line-height:1.7">
        <div>Lever : <b>${fmtT(s)}</b> · Coucher : <b>${fmtT(e)}</b> · Durée : <b>${((e - s) / 3600000).toFixed(1)} h</b></div>
        <div style="color:#a8792d">☀ Heure dorée matin : <b>${fmtT(goldStart)} – ${fmtT(goldEnd)}</b></div>
        <div style="color:#6a9caa">☁ Heure bleue matin : <b>${fmtT(blueStart)} – ${fmtT(goldStart)}</b></div>
        <div style="color:#a8792d">☀ Heure dorée soir : <b>${fmtT(eveGoldStart)} – ${fmtT(eveGoldEnd)}</b></div>
        <div style="color:#6a9caa">☁ Heure bleue soir : <b>${fmtT(eveGoldEnd)} – ${fmtT(eveBlueEnd)}</b></div>
      </div>`;
  }

  function updateShadow(place) {
    const sel = $('shadowHeight'), res = $('shadowResult');
    if (!sel || !res || !place) return;
    const h = parseFloat(sel.value);
    const el = sunElevation(new Date(), place.lat);
    if (el <= 0) { res.textContent = 'Soleil sous l\'horizon'; return; }
    res.textContent = `≈ ${(h / Math.tan(el * Math.PI / 180)).toFixed(1)} m`;
  }

  // Analyse du ciel coloré à une heure donnée (index horaire)
  function evalColorfulSky(results, idx) {
    const midArr = results.map(r => r.data.hourly?.cloud_cover_mid?.[idx]).filter(Number.isFinite);
    const highArr = results.map(r => r.data.hourly?.cloud_cover_high?.[idx]).filter(Number.isFinite);
    const lowArr = results.map(r => r.data.hourly?.cloud_cover_low?.[idx]).filter(Number.isFinite);
    const rainArr = results.map(r => r.data.hourly?.precipitation?.[idx]).filter(Number.isFinite);
    const windArr = results.map(r => r.data.hourly?.wind_speed_10m?.[idx]).filter(Number.isFinite);
    const cloudArr = results.map(r => r.data.hourly?.cloud_cover?.[idx]).filter(Number.isFinite);
    const med = a => {
      if (!a.length) return null;
      const b = [...a].sort((x, y) => x - y);
      const m = Math.floor(b.length / 2);
      return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
    };
    const mid = med(midArr), high = med(highArr), low = med(lowArr);
    const rain = med(rainArr), wind = med(windArr), cloud = med(cloudArr);
    const midHigh = (mid || 0) + (high || 0);
    if (rain === null || wind === null) return null;
    // Ciel de feu : nuages épais au-dessus + horizon dégagé
    if (cloud !== null && cloud > 70 && low !== null && low < 30 && wind < 15) {
      return { type: 'feu', text: 'Ciel de feu possible' };
    }
    // Lever/coucher coloré : nuages moyens/hauts + peu de nuages bas + pas de pluie
    if (midHigh > 10 && (low === null || low < 80) && rain < 0.5 && wind < 20) {
      return { type: 'colore', text: 'Lever/coucher coloré possible' };
    }
    return null;
  }

  function renderAdvice(results, place, i) {
    const el = $('advice');
    if (!el || !results.length || !place) return;
    const d = results[0].data.daily;
    const times = results[0].data.hourly.time;

    // Récupérer les heures de lever et coucher du jour i
    const sunrise = d?.sunrise?.[i];
    const sunset = d?.sunset?.[i];
    let sunriseIdx = -1, sunsetIdx = -1;
    if (sunrise) {
      const srDate = new Date(sunrise);
      sunriseIdx = times.findIndex(t => Math.abs(new Date(t) - srDate) < 3600000);
    }
    if (sunset) {
      const ssDate = new Date(sunset);
      sunsetIdx = times.findIndex(t => Math.abs(new Date(t) - ssDate) < 3600000);
    }

    // Heure actuelle (index)
    const now = new Date();
    let nowIdx = times.findIndex(t => new Date(t) >= now);
    if (nowIdx < 0) nowIdx = times.length - 1;

    // Analyse aux heures clés
    const sunriseSky = sunriseIdx >= 0 ? evalColorfulSky(results, sunriseIdx) : null;
    const sunsetSky = sunsetIdx >= 0 ? evalColorfulSky(results, sunsetIdx) : null;

    // Analyse maintenant (pour les autres signaux)
    const medArr = (key, idx) => {
      const arr = results.map(r => r.data.hourly?.[key]?.[idx]).filter(Number.isFinite);
      if (!arr.length) return null;
      const b = [...arr].sort((x, y) => x - y);
      const m = Math.floor(b.length / 2);
      return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
    };
    const hum = medArr('relative_humidity_2m', nowIdx);
    const wind = medArr('wind_speed_10m', nowIdx);
    const cloud = medArr('cloud_cover', nowIdx);
    const cloudLow = medArr('cloud_cover_low', nowIdx);
    const rain = medArr('precipitation', nowIdx);
    const temp = medArr('temperature_2m', nowIdx);
    const fz = medArr('freezing_level_height', nowIdx);

    const a = [];
    // Ciel coloré au lever/coucher
    if (sunriseSky) a.push(`Lever du soleil : ${sunriseSky.text}.`);
    if (sunsetSky) a.push(`Coucher du soleil : ${sunsetSky.text}.`);

    if (hum > 88 && wind < 9) a.push('Humidité élevée et vent faible : brume locale possible.');
    if (cloudLow > 50 && wind < 15 && fz !== null) a.push(`Mer de nuages possible : sommet de couche vers ${Math.round(fz)} m. Montez au-dessus de ${Math.round(fz + 200)} m.`);
    if (temp !== null && temp <= 0 && hum > 90 && wind < 8) a.push('Brouillard givrant possible : température ≤ 0°C, humidité très élevée, vent faible.');
    if (cloud < 25 && rain < 0.3) a.push('Ciel assez dégagé : surveillez les nuages bas à l\'horizon avant de partir.');
    if (wind > 25) a.push('Vent soutenu : attention à la stabilité du trépied.');
    if (rain >= 1) a.push('Pluie possible : protégez le matériel.');
    if (!a.length) a.push('Conditions mixtes : vérifiez les observations locales avant le déplacement.');
    el.textContent = a.join(' ');
  }

  function renderAurora(prob) {
    const el = $('auroraValue'), lab = $('auroraLabel'), bar = $('auroraBar');
    if (!el) return;
    if (prob === null) { el.textContent = 'N/A'; el.className = 'aurora-value low'; lab.textContent = 'Source indisponible'; bar.style.width = '0%'; return; }
    el.textContent = prob + '%';
    el.className = 'aurora-value ' + (prob >= 30 ? 'high' : prob >= 10 ? 'mid' : 'low');
    lab.textContent = prob >= 30 ? 'Conditions favorables' : prob >= 10 ? 'À surveiller' : 'Faible probabilité';
    bar.style.width = Math.min(100, prob * 2) + '%';
  }

  function renderSpaceWeather(sw) {
    const el = $('spaceWeather');
    if (!el || !sw) return;
    const kp = sw.kp;
    const kpColor = kp >= 7 ? '#6ee7b7' : kp >= 5 ? '#fbbf24' : '#94a3b8';
    el.innerHTML = `
      <div class="swrow">
        <span>Kp : <b style="color:${kpColor}">${kp ?? '—'}</b></span>
        <span>Bz : <b>${sw.bz ?? '—'} nT</b></span>
        <span>Vent solaire : <b>${sw.speed ?? '—'} km/s</b></span>
        <span>Densité : <b>${sw.density ?? '—'} p/cm³</b></span>
      </div>
      <p>Kp ≥ 7 : aurore possible en France. Bz négatif : conditions favorables.</p>`;
  }

  function renderStatus(msg, loading = false) {
    const s = $('status');
    if (!s) return;
    s.innerHTML = (loading ? '<span class="loader"></span>' : '<span class="dot"></span>') + msg;
  }

  return { sunElevation, findSunCross, renderLight, updateShadow, renderAdvice, renderAurora, renderSpaceWeather, renderStatus, evalColorfulSky };
})();
