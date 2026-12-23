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

  function renderAdvice(results, ix, hum, wind, cloud, cloudLow, rain) {
    const el = $('advice');
    if (!el || !results.length) return;
    const fzArr = results.map(r => r.data.hourly?.freezing_level_height?.[ix]).filter(Number.isFinite);
    const fz = fzArr.length ? fzArr.sort((a, b) => a - b)[Math.floor(fzArr.length / 2)] : null;
    const tempArr = results.map(r => r.data.hourly?.temperature_2m?.[ix]).filter(Number.isFinite);
    const temp = tempArr.length ? tempArr[0] : null;
    const cloudMidArr = results.map(r => r.data.hourly?.cloud_cover_mid?.[ix]).filter(Number.isFinite);
    const cloudHighArr = results.map(r => r.data.hourly?.cloud_cover_high?.[ix]).filter(Number.isFinite);
    const cloudMid = cloudMidArr.length ? cloudMidArr[0] : null;
    const cloudHigh = cloudHighArr.length ? cloudHighArr[0] : null;
    const midHigh = (cloudMid || 0) + (cloudHigh || 0);

    const a = [];
    if (hum > 88 && wind < 9) a.push('Humidité élevée et vent faible : brume locale possible, surtout près de l\'eau ou dans les fonds.');
    if (cloudLow > 50 && wind < 15 && fz !== null) a.push(`Mer de nuages possible : sommet de couche vers ${Math.round(fz)} m. Montez au-dessus de ${Math.round(fz + 200)} m.`);
    if (cloud > 70 && cloudLow < 30 && wind < 15) {
      a.push('Ciel de feu possible : nuages épais au-dessus, horizon dégagé côté soleil.');
    } else if (midHigh > 15 && (cloudLow === null || cloudLow < 60) && rain < 0.5 && wind < 20) {
      a.push('Lever/coucher coloré possible : nuages moyens ou élevés accrochant la lumière, peu de nuages bas et pas de pluie.');
    }
    if (temp !== null && temp <= 0 && hum > 90 && wind < 8) a.push('Brouillard givrant possible : température ≤ 0°C, humidité très élevée, vent faible.');
    if (cloud < 25 && rain < 0.3) a.push('Ciel assez dégagé : surveillez les nuages bas à l\'horizon avant de partir.');
    if (wind > 25) a.push('Vent soutenu : attention à la stabilité du trépied et aux longues focales.');
    if (rain >= 1) a.push('Pluie possible : protégez le matériel et prévoyez un abri.');
    if (!a.length) a.push('Conditions mixtes : vérifiez les observations et webcams locales avant le déplacement.');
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

  return { sunElevation, findSunCross, renderLight, updateShadow, renderAdvice, renderAurora, renderSpaceWeather, renderStatus };
})();
