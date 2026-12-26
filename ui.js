```javascript
    } else if (ground < (baseLow ?? first.z)) {
      verdict = 'Vous êtes probablement sous la couche nuageuse'; color = '#6a9caa';
    } else {
      verdict = 'Vous êtes probablement au-dessus de la couche nuageuse'; color = '#397b50';
    }

    el.innerHTML = `<div style="font-size:17px;font-weight:700;color:${color}">${verdict}</div>
      <p>Altitude du lieu : <b>${Math.round(ground)} m</b></p>
      <p>Base estimée : <b>${baseText}</b> · Sommet estimé : <b>${topText}</b></p>
      <p>Couverture aux niveaux concernés : ${Math.round(first.cc)} à ${Math.round(last.cc)} %.
      ${Number.isFinite(rh) ? `Humidité au sol : ${Math.round(rh)} %.` : ''}
      ${Number.isFinite(wind) ? `Vent : ${Math.round(wind)} km/h.` : ''}</p>
      <small>Estimation issue des niveaux de pression du modèle, espacés en altitude : ce ne sont pas des mesures directes de la base et du sommet. Le brouillard très local et les inversions de vallée peuvent être mal représentés.</small>`;
  }

  function evalColorfulSky(results, idx) {
    const cloud = medOf(results.map(r => r.data.hourly?.cloud_cover?.[idx]));
    const low = medOf(results.map(r => r.data.hourly?.cloud_cover_low?.[idx]));
    const mid = medOf(results.map(r => r.data.hourly?.cloud_cover_mid?.[idx]));
    const high = medOf(results.map(r => r.data.hourly?.cloud_cover_high?.[idx]));
    const rh = medOf(results.map(r => r.data.hourly?.relative_humidity_2m?.[idx]));
    const wind = medOf(results.map(r => r.data.hourly?.wind_speed_10m?.[idx]));
    if (cloud === null) return null;
    if (cloud < 25 && high > 20) return { text: 'voile élevé possible, couleurs intéressantes' };
    if (cloud >= 25 && cloud < 70 && high > 25) return { text: 'potentiel de couleurs au lever/coucher' };
    if (cloud > 85) return { text: 'ciel très couvert, couleurs peu probables' };
    if (low > 70 && rh > 90) return { text: 'nuages bas/brume possibles' };
    if (wind > 30) return { text: 'vent fort, conditions difficiles' };
    return { text: 'potentiel limité ou incertain' };
  }

  function renderNow(results, place, i) {
    const el = $('now');
    if (!el || !results.length) return;
    const r = results[0], h = r.data.hourly;
    const now = new Date();
    const idx = nearestHourIndex(h.time, now);
    const get = key => medOf(results.map(x => x.data.hourly?.[key]?.[idx]));
    const temp = get('temperature_2m'), feels = get('apparent_temperature');
    const wind = get('wind_speed_10m'), gust = get('wind_gusts_10m');
    const cloud = get('cloud_cover'), rain = get('precipitation');
    const hum = get('relative_humidity_2m');
    const vis = get('visibility');
    const alt = r.data.elevation ?? place.elevation;
    el.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:12px;font-size:13px">
      <span>🌡️ <b>${temp === null ? '—' : temp.toFixed(1)+'°C'}</b> (ressenti ${feels === null ? '—' : feels.toFixed(1)+'°C'})</span>
      <span>💨 Vent <b>${wind === null ? '—' : wind.toFixed(0)+' km/h'}</b> · rafales ${gust === null ? '—' : gust.toFixed(0)+' km/h'}</span>
      <span>☁️ Nuages <b>${cloud === null ? '—' : Math.round(cloud)+'%'}</b></span>
      <span>🌧️ Pluie <b>${rain === null ? '—' : rain.toFixed(1)+' mm/h'}</b></span>
      <span>💧 Humidité <b>${hum === null ? '—' : Math.round(hum)+'%'}</b></span>
      <span>👁️ Visibilité <b>${vis === null ? '—' : (vis/1000).toFixed(1)+' km'}</b></span>
      <span>⛰️ Altitude <b>${Number.isFinite(alt) ? Math.round(alt)+' m' : '—'}</b></span>
    </div>`;
  }

  function renderAdvice(results, place, i) {
    const el = $('advice');
    if (!el || !results.length) return;
    const d = results[0].data.daily;
    const t = medOf(results.map(r => r.data.daily?.temperature_2m_max?.[i]));
    const rain = medOf(results.map(r => r.data.daily?.precipitation_sum?.[i]));
    const cloud = medOf(results.map(r => r.data.daily?.cloud_cover_mean?.[i]));
    const wind = medOf(results.map(r => r.data.daily?.wind_speed_10m_max?.[i]));
    const rh = medOf(results.map(r => r.data.hourly?.relative_humidity_2m?.[nearestHourIndex(results[0].data.hourly.time, new Date(d.sunrise?.[i] || Date.now()))]));
    const tips = [];
    if (rain > 1) tips.push('🌧️ Risque de pluie : prévoir une protection pour le matériel.');
    if (wind > 25) tips.push('💨 Vent soutenu : attention à la stabilité du trépied.');
    if (cloud < 25) tips.push('☀️ Ciel dégagé : lumière dure en journée, privilégier les heures dorées.');
    if (cloud >= 30 && cloud <= 75) tips.push('🌤️ Nuages variables : potentiel de lumière intéressante au lever ou coucher.');
    if (rh > 90 && wind < 10) tips.push('🌫️ Humidité élevée et vent faible : brume possible, surtout en fond de vallée.');
    if (t < 0) tips.push('❄️ Gel possible : protéger les batteries et vérifier les accès.');
    if (!tips.length) tips.push('📷 Conditions sans signal météo particulier : surveiller l’évolution heure par heure.');
    el.innerHTML = tips.map(x => `<div style="padding:5px 0">${x}</div>`).join('');
  }

  function renderAurora(value) {
    const el = $('aurora');
    if (!el) return;
    el.textContent = value === null || value === undefined
      ? 'Indice auroral indisponible'
      : `Indice auroral estimé : ${value}% · visibilité réelle dépend de l’activité géomagnétique et de la latitude`;
  }

  function renderSpaceWeather(data) {
    const el = $('spaceWeather');
    if (!el || !data) return;
    el.innerHTML = `<div>Vent solaire : <b>${data.speed ?? '—'} km/s</b> · Bz : <b>${data.bz ?? '—'} nT</b> · Kp : <b>${data.kp ?? '—'}</b></div>`;
  }

  function renderStatus(text, busy = false) {
    const el = $('status');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('busy', busy);
  }

  function moonTimes(day, lat, lon) {
    // Approximation simple des heures de lever/coucher lunaire.
    // Les heures sont indicatives, pas un calcul astronomique de haute précision.
    const date = new Date(day + 'T12:00:00');
    const phase = ((date.getTime() / 86400000 + 2440587.5 - 2451550.1) / 29.530588853) % 1;
    const shift = ((phase + 1) % 1) * 24;
    const rise = new Date(date); rise.setHours((Math.round(shift) + 6) % 24, 0, 0, 0);
    const set = new Date(rise.getTime() + 12 * 3600000);
    return { rise, set };
  }

  return {
    sunElevation,
    findSunCross,
    nearestHourIndex,
    renderLight,
    updateShadow,
    evalSeaOfClouds,
    renderCloudLayer,
    evalColorfulSky,
    renderNow,
    renderAdvice,
    renderAurora,
    renderSpaceWeather,
    renderStatus,
    moonTimes
  };
})();
