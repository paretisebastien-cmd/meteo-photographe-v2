// Astronomie et rendu DOM
window.PM_UI = (() => {
  const $ = id => document.getElementById(id);

  // Convertit une Date en heure locale du fuseau cible
  function localTimeInTZ(date, tz) {
    try {
      return new Date(date.toLocaleString('en-US', { timeZone: tz }));
    } catch (e) {
      return date;
    }
  }

  // Élévation solaire (utilise l'heure locale du fuseau cible)
  function sunElevation(date, lat, tz) {
    const local = tz ? localTimeInTZ(date, tz) : date;
    const rad = Math.PI / 180;
    const start = new Date(local.getFullYear(), 0, 0);
    const dayOfYear = Math.floor((local - start) / 86400000);
    const decl = -23.44 * Math.cos(rad * (360 / 365) * (dayOfYear + 10));
    const hour = local.getHours() + local.getMinutes() / 60;
    const ha = rad * (hour - 12) * 15;
    return Math.asin(
      Math.sin(lat * rad) * Math.sin(decl * rad) +
      Math.cos(lat * rad) * Math.cos(decl * rad) * Math.cos(ha)
    ) / rad;
  }

  function findSunCross(target, from, to, lat, tz, rising) {
    let a = from.getTime(), b = to.getTime();
    for (let k = 0; k < 40; k++) {
      const m = (a + b) / 2;
      const el = sunElevation(new Date(m), lat, tz);
      if ((rising && el < target) || (!rising && el > target)) a = m; else b = m;
    }
    return new Date((a + b) / 2);
  }

  function medOf(arr) {
    const b = arr.filter(Number.isFinite).sort((x, y) => x - y);
    if (!b.length) return null;
    const m = Math.floor(b.length / 2);
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }

  function nearestHourIndex(times, targetDate) {
    let best = 0, bestDiff = Infinity;
    const target = targetDate.getTime();
    for (let i = 0; i < times.length; i++) {
      const diff = Math.abs(new Date(times[i]).getTime() - target);
      if (diff < bestDiff) { bestDiff = diff; best = i; }
    }
    return best;
  }

  function renderLight(place, results, i) {
    const el = $('light');
    if (!el || !place || !results.length) return;
    const d = results[0].data.daily;
    if (!d?.sunrise?.[i]) return;
    const tz = results[0].data.timezone || 'UTC';
    const s = new Date(d.sunrise[i]), e = new Date(d.sunset[i]);
    const dawn = new Date(s.getTime() - 90 * 60000);
    const dusk = new Date(e.getTime() + 90 * 60000);
    const goldStart = findSunCross(-4, dawn, s, place.lat, tz, true);
    const goldEnd = findSunCross(6, dawn, s, place.lat, tz, true);
    const blueStart = findSunCross(-6, dawn, s, place.lat, tz, true);
    const eveGoldStart = findSunCross(6, e, dusk, place.lat, tz, false);
    const eveGoldEnd = findSunCross(-4, e, dusk, place.lat, tz, false);
    const eveBlueEnd = findSunCross(-6, e, dusk, place.lat, tz, false);
    const fmtT = t => t.toLocaleTimeString('fr-FR', {
      hour: '2-digit', minute: '2-digit', timeZone: tz
    });
    el.innerHTML = `
      <div style="font-size:13px;line-height:1.7">
        <div>Lever : <b>${fmtT(s)}</b> · Coucher : <b>${fmtT(e)}</b> · Durée : <b>${((e - s) / 3600000).toFixed(1)} h</b></div>
        <div style="color:#a8792d">☀ Heure dorée matin : <b>${fmtT(goldStart)} – ${fmtT(goldEnd)}</b></div>
        <div style="color:#6a9caa">☁ Heure bleue matin : <b>${fmtT(blueStart)} – ${fmtT(goldStart)}</b></div>
        <div style="color:#a8792d">☀ Heure dorée soir : <b>${fmtT(eveGoldStart)} – ${fmtT(eveGoldEnd)}</b></div>
        <div style="color:#6a9caa">☁ Heure bleue soir : <b>${fmtT(eveGoldEnd)} – ${fmtT(eveBlueEnd)}</b></div>
        <div style="font-size:11px;color:#6b7e6d;margin-top:4px">Fuseau : ${tz} · heures indicatives, à vérifier sur place.</div>
      </div>`;
  }

  function updateShadow(place, tz) {
    const sel = $('shadowHeight'), res = $('shadowResult');
    if (!sel || !res || !place) return;
    const h = parseFloat(sel.value);
    const el = sunElevation(new Date(), place.lat, tz);
    if (el <= 0) { res.textContent = 'Soleil sous l\'horizon'; return; }
    res.textContent = `≈ ${(h / Math.tan(el * Math.PI / 180)).toFixed(1)} m`;
  }

  function evalColorfulSky(results, idx) {
    if (idx === null || idx < 0) return null;
    const mid = medOf(results.map(r => r.data.hourly?.cloud_cover_mid?.[idx]));
    const high = medOf(results.map(r => r.data.hourly?.cloud_cover_high?.[idx]));
    const low = medOf(results.map(r => r.data.hourly?.cloud_cover_low?.[idx]));
    const rain = medOf(results.map(r => r.data.hourly?.precipitation?.[idx]));
    const wind = medOf(results.map(r => r.data.hourly?.wind_speed_10m?.[idx]));
    const cloud = medOf(results.map(r => r.data.hourly?.cloud_cover?.[idx]));
    const midHigh = (mid || 0) + (high || 0);
    if (rain === null || wind === null) return null;
    if (cloud !== null && cloud > 70 && low !== null && low < 30 && wind < 15) {
      return { type: 'feu', text: 'Ciel de feu possible' };
    }
    if (midHigh > 10 && (low === null || low < 80) && rain < 0.5 && wind < 20) {
      return { type: 'colore', text: 'Ciel coloré possible' };
    }
    return null;
  }

  function renderAdvice(results, place, i) {
    const el = $('advice');
    if (!el || !results.length || !place) return;
    const d = results[0].data.daily;
    const times = results[0].data.hourly.time;
    const tz = results[0].data.timezone || 'UTC';

    const sunrise = d?.sunrise?.[i];
    const sunset = d?.sunset?.[i];
    const sunriseIdx = sunrise ? nearestHourIndex(times, new Date(sunrise)) : -1;
    const sunsetIdx = sunset ? nearestHourIndex(times, new Date(sunset)) : -1;
    const now = new Date();
    const nowIdx = nearestHourIndex(times, now);

    const sunriseSky = sunriseIdx >= 0 ? evalColorfulSky(results, sunriseIdx) : null;
    const sunsetSky = sunsetIdx >= 0 ? evalColorfulSky(results, sunsetIdx) : null;

    const hum = medOf(results.map(r => r.data.hourly?.relative_humidity_2m?.[nowIdx]));
    const wind = medOf(results.map(r => r.data.hourly?.wind_speed_10m?.[nowIdx]));
    const cloud = medOf(results.map(r => r.data.hourly?.cloud_cover?.[nowIdx]));
    const cloudLow = medOf(results.map(r => r.data.hourly?.cloud_cover_low?.[nowIdx]));
    const rain = medOf(results.map(r => r.data.hourly?.precipitation?.[nowIdx]));
    const temp = medOf(results.map(r => r.data.hourly?.temperature_2m?.[nowIdx]));
    const fz = medOf(results.map(r => r.data.hourly?.freezing_level_height?.[nowIdx]));

    const fmtT = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
    const a = [];
    if (sunriseSky && sunrise) a.push(`Lever (${fmtT(sunrise)}) : ${sunriseSky.text}.`);
    if (sunsetSky && sunset) a.push(`Coucher (${fmtT(sunset)}) : ${sunsetSky.text}.`);

    if (hum !== null && hum > 88 && wind !== null && wind < 9) a.push('Humidité élevée et vent faible : brume locale possible.');
    if (cloudLow !== null && cloudLow > 50 && wind !== null && wind < 15 && fz !== null) a.push(`Mer de nuages possible : sommet de couche vers ${Math.round(fz)} m. Montez au-dessus de ${Math.round(fz + 200)} m.`);
    if (temp !== null && temp <= 0 && hum !== null && hum > 90 && wind !== null && wind < 8) a.push('Brouillard givrant possible : température ≤ 0°C, humidité très élevée, vent faible.');
    if (cloud !== null && cloud < 25 && rain !== null && rain < 0.3) a.push('Ciel assez dégagé : surveillez les nuages bas à l\'horizon avant de partir.');
    if (wind !== null && wind > 25) a.push('Vent soutenu : attention à la stabilité du trépied.');
    if (rain !== null && rain >= 1) a.push('Pluie possible : protégez le matériel.');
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

  return { sunElevation, findSunCross, nearestHourIndex, renderLight, updateShadow, renderAdvice, renderAurora, renderSpaceWeather, renderStatus, evalColorfulSky, medOf, localTimeInTZ };
})();
