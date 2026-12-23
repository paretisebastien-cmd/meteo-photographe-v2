// Astronomie et rendu DOM
window.PM_UI = (() => {
  const $ = id => document.getElementById(id);

  function sunElevation(date, lat) {
    const rad = Math.PI / 180;
    const jd = date.getTime() / 86400000 + 2440587.5;
    const n = jd - 2451545.0;
    const L = (280.460 + 0.9856474 * n) % 360;
    const g = ((357.528 + 0.9856003 * n) % 360) * rad;
    const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad;
    const eps = (23.439 - 0.0000004 * n) * rad;
    const decl = Math.asin(Math.sin(eps) * Math.sin(lambda));
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
    const gmst = ((18.697374558 + 24.06570982441908 * n) % 24) * 15 * rad;
    const ha = gmst - ra;
    const latR = lat * rad;
    return Math.asin(
      Math.sin(latR) * Math.sin(decl) +
      Math.cos(latR) * Math.cos(decl) * Math.cos(ha)
    ) / rad;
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
    const tz = results[0].data.timezone || 'Europe/Paris';
    const s = new Date(d.sunrise[i]), e = new Date(d.sunset[i]);
    const dawn = new Date(s.getTime() - 90 * 60000);
    const dusk = new Date(e.getTime() + 90 * 60000);
    const blueStart = findSunCross(-6, dawn, s, place.lat, true);
    const goldStart = findSunCross(-4, dawn, s, place.lat, true);
    const goldEnd   = findSunCross(6,  dawn, s, place.lat, true);
    const eveGoldStart = findSunCross(6,  e, dusk, place.lat, false);
    const eveGoldEnd   = findSunCross(-4, e, dusk, place.lat, false);
    const eveBlueEnd   = findSunCross(-6, e, dusk, place.lat, false);
    const fmtT = t => t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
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

  function updateShadow(place) {
    const sel = $('shadowHeight'), res = $('shadowResult');
    if (!sel || !res || !place) return;
    const h = parseFloat(sel.value);
    const el = sunElevation(new Date(), place.lat);
    if (el <= 0) { res.textContent = 'Soleil sous l\'horizon'; return; }
    res.textContent = `≈ ${(h / Math.tan(el * Math.PI / 180)).toFixed(1)} m`;
  }

  // Mer de nuages : tient compte de l'altitude du lieu
  function evalSeaOfClouds(results, idx, placeAlt) {
    if (idx === null || idx < 0) return null;
    const low = medOf(results.map(r => r.data.hourly?.cloud_cover_low?.[idx]));
    const mid = medOf(results.map(r => r.data.hourly?.cloud_cover_mid?.[idx]));
    const high = medOf(results.map(r => r.data.hourly?.cloud_cover_high?.[idx]));
    const cloud = medOf(results.map(r => r.data.hourly?.cloud_cover?.[idx]));
    const wind = medOf(results.map(r => r.data.hourly?.wind_speed_10m?.[idx]));
    const hum = medOf(results.map(r => r.data.hourly?.relative_humidity_2m?.[idx]));
    const fz = medOf(results.map(r => r.data.hourly?.freezing_level_height?.[idx]));
    if (low === null || wind === null) return null;
    const alt = Number.isFinite(placeAlt) ? placeAlt : 0;

    // Cas 1 : nuages bas présents + vent faible + altitude proche ou inférieure au plafond
    if (low > 25 && wind < 20) {
      if (fz !== null) {
        // Plafond estimé ~ niveau 0°C - marge, ou couche basse autour de fz
        const ceiling = fz;
        if (alt < ceiling) {
          return {
            text: `Mer de nuages possible : vous êtes à ${Math.round(alt)} m, plafond estimé vers ${Math.round(ceiling)} m (montez au-dessus de ${Math.round(ceiling + 200)} m)`,
            fz, alt
          };
        } else {
          return {
            text: `Mer de nuages possible : vous êtes à ${Math.round(alt)} m, au-dessus du plafond estimé vers ${Math.round(ceiling)} m`,
            fz, alt
          };
        }
      } else {
        return { text: `Mer de nuages possible (nuages bas ${Math.round(low)}%, humidité ${hum !== null ? Math.round(hum) : '—'}%, altitude lieu ${Math.round(alt)} m)`, fz: null, alt };
      }
    }

    // Cas 2 : couverture nuageuse basse modérée + beaucoup de nuages + altitude élevée
    if (low > 10 && cloud !== null && cloud > 50 && mid !== null && mid + (high || 0) < 50 && wind < 20) {
      return { text: `Mer de nuages possible (nuages bas ${Math.round(low)}%, couverture totale ${Math.round(cloud)}%, altitude lieu ${Math.round(alt)} m)`, fz, alt };
    }

    // Cas 3 : diagnostic à sec (utile pour comprendre pourquoi ça ne déclenche pas)
    return { diagnostic: `Nuages bas ${low !== null ? Math.round(low) : '—'}% · moyens ${mid !== null ? Math.round(mid) : '—'}% · hauts ${high !== null ? Math.round(high) : '—'}% · humidité ${hum !== null ? Math.round(hum) : '—'}% · vent ${wind !== null ? Math.round(wind) : '—'} km/h · altitude lieu ${Math.round(alt)} m` };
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
    const tz = results[0].data.timezone || 'Europe/Paris';
    const placeAlt = results[0].data.elevation ?? place.elevation ?? 0;

    const sunrise = d?.sunrise?.[i];
    const sunset = d?.sunset?.[i];
    const sunriseIdx = sunrise ? nearestHourIndex(times, new Date(sunrise)) : -1;
    const sunsetIdx = sunset ? nearestHourIndex(times, new Date(sunset)) : -1;
    const nowIdx = nearestHourIndex(times, new Date());

    const sunriseSky = sunriseIdx >= 0 ? evalColorfulSky(results, sunriseIdx) : null;
    const sunsetSky = sunsetIdx >= 0 ? evalColorfulSky(results, sunsetIdx) : null;
    const seaNow = evalSeaOfClouds(results, nowIdx, placeAlt);
    const seaDawn = sunriseIdx >= 0 ? evalSeaOfClouds(results, Math.max(0, sunriseIdx - 1), placeAlt) : null;

    const hum = medOf(results.map(r => r.data.hourly?.relative_humidity_2m?.[nowIdx]));
    const wind = medOf(results.map(r => r.data.hourly?.wind_speed_10m?.[nowIdx]));
    const cloud = medOf(results.map(r => r.data.hourly?.cloud_cover?.[nowIdx]));
    const rain = medOf(results.map(r => r.data.hourly?.precipitation?.[nowIdx]));
    const temp = medOf(results.map(r => r.data.hourly?.temperature_2m?.[nowIdx]));

    const fmtT = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
    const a = [];
    if (sunriseSky && sunrise) a.push(`Lever (${fmtT(sunrise)}) : ${sunriseSky.text}.`);
    if (sunsetSky && sunset) a.push(`Coucher (${fmtT(sunset)}) : ${sunsetSky.text}.`);
    if (seaNow && seaNow.text) a.push(seaNow.text + '.');
    else if (seaDawn && seaDawn.text) a.push('Au lever du soleil : ' + seaDawn.text + '.');
    if (hum !== null && hum > 88 && wind !== null && wind < 9) a.push('Humidité élevée et vent faible : brume locale possible.');
    if (temp !== null && temp <= 0 && hum !== null && hum > 90 && wind !== null && wind < 8) a.push('Brouillard givrant possible.');
    if (cloud !== null && cloud < 25 && rain !== null && rain < 0.3) a.push('Ciel assez dégagé.');
    if (wind !== null && wind > 25) a.push('Vent soutenu : attention au trépied.');
    if (rain !== null && rain >= 1) a.push('Pluie possible : protégez le matériel.');
    if (!a.length) a.push('Conditions mixtes : vérifiez localement.');
    if (seaNow && seaNow.diagnostic) a.push(`[Diag] ${seaNow.diagnostic}.`);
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

  return { sunElevation, findSunCross, nearestHourIndex, renderLight, updateShadow, renderAdvice, renderAurora, renderSpaceWeather, renderStatus, evalColorfulSky, evalSeaOfClouds, medOf };
})();
