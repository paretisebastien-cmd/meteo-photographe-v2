
// Astronomie et rendu DOM
window.PM_UI = (() => {
  const $ = id => document.getElementById(id);

  function sunElevation(date, lat, lon) {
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
    const ha = gmst + lon * rad - ra;
    const latR = lat * rad;

    return Math.asin(
      Math.sin(latR) * Math.sin(decl) +
      Math.cos(latR) * Math.cos(decl) * Math.cos(ha)
    ) / rad;
  }

  function findSunCross(target, from, to, lat, rising, lon) {
    let a = from.getTime(), b = to.getTime();

    for (let k = 0; k < 40; k++) {
      const m = (a + b) / 2;
      const el = sunElevation(new Date(m), lat, lon);

      if ((rising && el < target) || (!rising && el > target)) {
        a = m;
      } else {
        b = m;
      }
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

      if (diff < bestDiff) {
        bestDiff = diff;
        best = i;
      }
    }

    return best;
  }

  function renderLight(place, results, i) {
    const el = $('light');
    if (!el || !place || !results.length) return;

    const d = results[0].data.daily;
    if (!d?.sunrise?.[i]) return;

    const tz = results[0].data.timezone || 'Europe/Paris';
    const placeAlt = results[0].data.elevation ?? place.elevation ?? null;

    const s = new Date(d.sunrise[i]);
    const e = new Date(d.sunset[i]);

    const preDawn = new Date(s.getTime() - 180 * 60000);
    const postDusk = new Date(e.getTime() + 180 * 60000);

    const blueStartM = findSunCross(-6, preDawn, s, place.lat, true, place.lon);
    const goldStartM = findSunCross(-4, preDawn, s, place.lat, true, place.lon);
    const goldEndM = findSunCross(6, s, postDusk, place.lat, true, place.lon);

    const goldStartE = findSunCross(6, preDawn, e, place.lat, false, place.lon);
    const goldEndE = findSunCross(-4, e, postDusk, place.lat, false, place.lon);
    const blueEndE = findSunCross(-6, e, postDusk, place.lat, false, place.lon);

    const fmtT = t => t.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: tz
    });

    const altTxt = placeAlt !== null ? `${Math.round(placeAlt)} m` : '—';

    el.innerHTML = `
      <div style="font-size:13px;line-height:1.7">
        <div>Lever : <b>${fmtT(s)}</b> · Coucher : <b>${fmtT(e)}</b> · Durée : <b>${((e - s) / 3600000).toFixed(1)} h</b></div>
        <div style="color:#6a9caa">☁ Heure bleue matin : <b>${fmtT(blueStartM)} – ${fmtT(goldStartM)}</b></div>
        <div style="color:#a8792d">☀ Heure dorée matin : <b>${fmtT(goldStartM)} – ${fmtT(goldEndM)}</b></div>
        <div style="color:#a8792d">☀ Heure dorée soir : <b>${fmtT(goldStartE)} – ${fmtT(goldEndE)}</b></div>
        <div style="color:#6a9caa">☁ Heure bleue soir : <b>${fmtT(goldEndE)} – ${fmtT(blueEndE)}</b></div>
        <div style="font-size:12px;color:#294532;margin-top:6px">Altitude du lieu : <b>${altTxt}</b></div>
        <div style="font-size:11px;color:#6b7e6d;margin-top:2px">Fuseau : ${tz} · convention PhotoPills (-4°/+6° dorée, -4°/-6° bleue).</div>
      </div>`;
  }

  function updateShadow(place) {
    const sel = $('shadowHeight');
    const res = $('shadowResult');

    if (!sel || !res || !place) return;

    const h = parseFloat(sel.value);
    const el = sunElevation(new Date(), place.lat, place.lon);

    if (el <= 0) {
      res.textContent = 'Soleil sous l\'horizon';
      return;
    }

    res.textContent = `≈ ${(h / Math.tan(el * Math.PI / 180)).toFixed(1)} m`;
  }

  // Mer de nuages : profil vertical à l'heure donnée
  function evalSeaOfClouds(profile, time) {
    const unknown = {
      text: 'mer de nuages : profil vertical indisponible pour ce jour'
    };

    const h = profile?.hourly;
    const i = h && time
      ? h.time.findIndex(t => t.startsWith(time.slice(0, 13)))
      : -1;

    if (i < 0) return unknown;

    const ground = Number.isFinite(profile.elevation)
      ? profile.elevation
      : 0;

    const lv = (profile.levels || [])
      .map(p => ({
        z: h[`geopotential_height_${p}hPa`]?.[i],
        cc: h[`cloud_cover_${p}hPa`]?.[i]
      }))
      .filter(l =>
        Number.isFinite(l.z) &&
        Number.isFinite(l.cc) &&
        l.z > Math.max(0, ground - 400)
      )
      .sort((a, b) => a.z - b.z);

    if (lv.length < 3) return unknown;

    const round = z => Math.round(z / 50) * 50;
    const base = lv.findIndex(l => l.cc >= 50 && l.z < 2000);

    if (base < 0) {
      const hum = h.relative_humidity_2m?.[i];
      const wind = h.wind_speed_10m?.[i];

      return hum >= 95 && wind < 8
        ? { text: 'brouillard peu épais possible, hauteur non estimable' }
        : { text: 'pas de mer de nuages prévue' };
    }

    let k = base;

    while (k + 1 < lv.length && lv[k + 1].cc >= 50) {
      k++;
    }

    if (k + 1 >= lv.length) {
      return {
        text: 'couche nuageuse trop épaisse, pas de mer de nuages exploitable'
      };
    }

    const low = round(lv[k].z);
    const high = round(lv[k + 1].z);

    let text = `mer de nuages possible, sommet entre ${low} et ${high} m environ. `;

    text += ground >= high
      ? `Votre point (${Math.round(ground)} m) devrait être au-dessus`
      : `Visez un point de vue au-dessus de ${high + 100} m (le vôtre : ${Math.round(ground)} m)`;

    if (lv.slice(k + 1).some(l => l.cc >= 60)) {
      text += '. Des nuages plus hauts peuvent boucher le ciel';
    }

    if (h.wind_speed_10m?.[i] >= 20) {
      text += '. Vent assez fort : la couche peut se disloquer';
    }

    return { text };
  }

  // Couche nuageuse : estimation à partir des niveaux de pression Météo-France.
  // Les limites restent indicatives car les niveaux verticaux sont espacés.
  function renderCloudLayer(results, place, day) {
    const el = $('cloudLayer');
    const timeLabel = $('cloudLayerTime');

    if (!el) return;

    const profile = results?.profile;
    const h = profile?.hourly;

    const ground = Number.isFinite(profile?.elevation)
      ? profile.elevation
      : Number.isFinite(results?.[0]?.data?.elevation)
        ? results[0].data.elevation
        : Number.isFinite(place?.elevation)
          ? place.elevation
          : null;

    if (!h || !profile.levels?.length || ground === null) {
      el.textContent = 'Profil vertical ou altitude du terrain indisponible pour ce lieu. Impossible de comparer la couche à votre altitude.';

      if (timeLabel) {
        timeLabel.textContent = 'Données indisponibles';
      }

      return;
    }

    const sourceTimes = h.time || [];
    const today = new Date().toLocaleDateString('en-CA');

    const target = day === today
      ? new Date()
      : (() => {
          const sunrise = results[0]?.data?.daily?.sunrise;
          const di = results[0]?.data?.daily?.time?.indexOf(day) ?? -1;

          return di >= 0 && sunrise?.[di]
            ? new Date(sunrise[di])
            : new Date(day + 'T06:00:00');
        })();

    let i = nearestHourIndex(sourceTimes, target);

    if (!Number.isFinite(i) || !sourceTimes[i]) {
      el.textContent = 'Pas de profil vertical disponible à cette échéance.';
      return;
    }

    const tz = results[0]?.data?.timezone || 'Europe/Paris';

    if (timeLabel) {
      timeLabel.textContent = new Date(sourceTimes[i]).toLocaleString('fr-FR', {
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: tz
      });
    }

    const levels = profile.levels
      .map(p => ({
        z: h[`geopotential_height_${p}hPa`]?.[i],
        cc: h[`cloud_cover_${p}hPa`]?.[i]
      }))
      .filter(x =>
        Number.isFinite(x.z) &&
        Number.isFinite(x.cc)
      )
      .sort((a, b) => a.z - b.z);

    const near = levels.filter(x => x.z >= ground - 350);

    if (near.length < 3) {
      el.innerHTML = `
        <b>Altitude du lieu : ${Math.round(ground)} m</b>
        <p>Pas assez de niveaux verticaux exploitables près du sol pour estimer la base et le sommet des nuages.</p>`;
      return;
    }

    // Recherche de la première couche nuageuse détectée.
    let start = near.findIndex(x => x.cc >= 50);

    const rh = h.relative_humidity_2m?.[i];
    const wind = h.wind_speed_10m?.[i];

    const modelIdx = nearestHourIndex(
      results[0].data.hourly.time,
      new Date(sourceTimes[i])
    );

    const vis = medOf(
      results.map(r => r.data.hourly?.visibility?.[modelIdx])
    );

    const dew = medOf(
      results.map(r => r.data.hourly?.dew_point_2m?.[modelIdx])
    );

    const temp = medOf(
      results.map(r => r.data.hourly?.temperature_2m?.[modelIdx])
    );

    const fogLikely =
      Number.isFinite(vis) &&
      vis <= 1000 &&
      Number.isFinite(rh) &&
      rh >= 95;

    const mistPossible =
      Number.isFinite(rh) &&
      rh >= 95 &&
      Number.isFinite(temp) &&
      Number.isFinite(dew) &&
      temp - dew <= 1.5 &&
      Number.isFinite(wind) &&
      wind < 10;

    if (start < 0) {
      const status = fogLikely
        ? 'Brouillard probable au niveau du sol'
        : mistPossible
          ? 'Brume / brouillard local possible près du sol'
          : 'Aucune couche nuageuse basse nette détectée';

      el.innerHTML = `
        <div style="font-size:17px;font-weight:700">${status}</div>
        <p>
          Altitude du lieu : <b>${Math.round(ground)} m</b>
          · Humidité : <b>${Number.isFinite(rh) ? Math.round(rh) + '%' : '—'}</b>
          · Visibilité : <b>${Number.isFinite(vis) ? (vis / 1000).toFixed(1).replace('.', ',') + ' km' : 'non disponible'}</b>
        </p>
        <small>La base et le sommet ne sont pas estimables avec les niveaux disponibles à cette heure.</small>`;

      return;
    }

    let end = start;

    while (end + 1 < near.length && near[end + 1].cc >= 50) {
      end++;
    }

    const first = near[start];
    const last = near[end];

    const lowerClear = start > 0
      ? near[start - 1]
      : null;

    const upperClear = end + 1 < near.length
      ? near[end + 1]
      : null;

    // La limite est encadrée entre deux niveaux ;
    // on n'affiche pas une fausse précision.
    const baseLow = lowerClear
      ? Math.round((lowerClear.z + first.z) / 2 / 50) * 50
      : null;

    const topHigh = upperClear
      ? Math.round((last.z + upperClear.z) / 2 / 50) * 50
      : null;

    const baseText = baseLow === null
      ? `≤ ${Math.round(first.z)} m (base non résolue)`
      : `≈ ${baseLow} m`;

    const topText = topHigh === null
      ? `≥ ${Math.round(last.z)} m (sommet non résolu)`
      : `≈ ${topHigh} m`;

    // ===== Correction du positionnement dans la couche =====
    let verdict, color;

    // Si l'altitude du lieu se trouve entre le premier et le
    // dernier niveau nuageux détecté, on indique qu'elle est
    // dans la tranche nuageuse, même si la base est non résolue.
    if (
      ground >= first.z &&
      ground <= last.z
    ) {
      verdict = 'Votre altitude se situe dans la tranche où le modèle détecte des nuages';
      color = '#a8792d';

    } else if (
      baseLow !== null &&
      ground < baseLow
    ) {
      verdict = `Vous êtes sous la couche (environ ${Math.round(baseLow - ground)} m sous sa base)`;
      color = '#6a9caa';

    } else if (
      topHigh !== null &&
      ground > topHigh
    ) {
      verdict = `Vous êtes au-dessus de la couche (environ ${Math.round(ground - topHigh)} m au-dessus)`;
      color = '#397b50';

    } else {
      verdict = 'Position par rapport à la couche indéterminée : limite verticale insuffisamment résolue';
      color = '#a8792d';
    }

    if (fogLikely) {
      verdict = 'Brouillard probable à votre altitude (visibilité modélisée ≤ 1 km)';
    } else if (
      mistPossible &&
      ground <= (baseLow ?? first.z)
    ) {
      verdict += ' · brume locale possible au sol';
    }

    el.innerHTML = `
      <div style="font-size:17px;font-weight:700;color:${color}">
        ${verdict}
      </div>

      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0">
        <div class="metric">
          <b>${baseText}</b>
          <span>Base estimée</span>
        </div>

        <div class="metric">
          <b>${topText}</b>
          <span>Sommet estimé</span>
        </div>

        <div class="metric">
          <b>${Math.round(ground)} m</b>
          <span>Votre altitude</span>
        </div>
      </div>

      <p>
        Nuages aux niveaux analysés : ${Math.round(first.cc)} à ${Math.round(last.cc)} %
        · Humidité au sol : ${Number.isFinite(rh) ? Math.round(rh) + '%' : '—'}
        · Visibilité : ${Number.isFinite(vis) ? (vis / 1000).toFixed(1).replace('.', ',') + ' km' : '—'}.
      </p>

      <small>
        Estimation issue des niveaux de pression du modèle Météo-France, espacés en altitude.
        La base réelle du brouillard peut être plus basse ou plus irrégulière ;
        ce n'est pas une mesure d'observation.
      </small>`;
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

    if (
      cloud !== null &&
      cloud > 70 &&
      low !== null &&
      low < 30 &&
      wind < 15
    ) {
      return { type: 'feu', text: 'Ciel de feu possible' };
    }

    if (
      midHigh > 10 &&
      (low === null || low < 80) &&
      rain < 0.5 &&
      wind < 20
    ) {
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

    const sunriseIdx = sunrise
      ? nearestHourIndex(times, new Date(sunrise))
      : -1;

    const sunsetIdx = sunset
      ? nearestHourIndex(times, new Date(sunset))
      : -1;

    const isToday = d.time[i] === new Date().toLocaleDateString('en-CA');
    const nowIdx = isToday
      ? nearestHourIndex(times, new Date())
      : sunriseIdx;

    const sunriseSky = sunriseIdx >= 0
      ? evalColorfulSky(results, sunriseIdx)
      : null;

    const sunsetSky = sunsetIdx >= 0
      ? evalColorfulSky(results, sunsetIdx)
      : null;

    const sea = evalSeaOfClouds(results.profile, sunrise);

    const hum = medOf(results.map(r => r.data.hourly?.relative_humidity_2m?.[nowIdx]));
    const wind = medOf(results.map(r => r.data.hourly?.wind_speed_10m?.[nowIdx]));
    const cloud = medOf(results.map(r => r.data.hourly?.cloud_cover?.[nowIdx]));
    const rain = medOf(results.map(r => r.data.hourly?.precipitation?.[nowIdx]));
    const temp = medOf(results.map(r => r.data.hourly?.temperature_2m?.[nowIdx]));

    const fmtT = t => new Date(t).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: tz
    });

    const a = [];

    if (sunriseSky && sunrise) {
      a.push(`Lever (${fmtT(sunrise)}) : ${sunriseSky.text}.`);
    }

    if (sunsetSky && sunset) {
      a.push(`Coucher (${fmtT(sunset)}) : ${sunsetSky.text}.`);
    }

    a.push(`Au lever du soleil : ${sea.text}.`);

    if (hum !== null && hum > 88 && wind !== null && wind < 9) {
      a.push('Humidité élevée et vent faible : brume locale possible.');
    }

    if (temp !== null && temp <= 0 && hum !== null && hum > 90 && wind !== null && wind < 8) {
      a.push('Brouillard givrant possible.');
    }

    if (cloud !== null && cloud < 25 && rain !== null && rain < 0.3) {
      a.push('Ciel assez dégagé.');
    }

    if (wind !== null && wind > 25) {
      a.push('Vent soutenu : attention au trépied.');
    }

    if (rain !== null && rain >= 1) {
      a.push('Pluie possible : protégez le matériel.');
    }

    if (!a.length) {
      a.push('Conditions mixtes : vérifiez localement.');
    }

    el.textContent = a.join(' ');
  }

  function renderAurora(prob) {
    const el = $('auroraValue');
    const lab = $('auroraLabel');
    const bar = $('auroraBar');

    if (!el) return;

    if (prob === null) {
      el.textContent = 'N/A';
      el.className = 'aurora-value low';
      lab.textContent = 'Source indisponible';
      bar.style.width = '0%';
      return;
    }

    el.textContent = prob + '%';
    el.className = 'aurora-value ' + (
      prob >= 30 ? 'high' : prob >= 10 ? 'mid' : 'low'
    );

    lab.textContent = prob >= 30
      ? 'Conditions favorables'
      : prob >= 10
        ? 'À surveiller'
        : 'Faible probabilité';

    bar.style.width = Math.min(100, prob * 2) + '%';
  }

  function renderSpaceWeather(sw) {
    const el = $('spaceWeather');

    if (!el || !sw) return;

    const kp = sw.kp;
    const kpColor = kp >= 7
      ? '#6ee7b7'
      : kp >= 5
        ? '#fbbf24'
        : '#94a3b8';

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

    s.innerHTML = (loading
      ? '<span class="loader"></span>'
      : '<span class="dot"></span>') + msg;
  }

  return {
    sunElevation,
    findSunCross,
    nearestHourIndex,
    renderLight,
    updateShadow,
    renderCloudLayer,
    renderAdvice,
    renderAurora,
    renderSpaceWeather,
    renderStatus,
    evalColorfulSky,
    evalSeaOfClouds,
    medOf
  };
})();

// Carte « maintenant » (heure actuelle, ou midi pour un autre jour)
window.PM_UI.renderNow = (results, place, i) => {
  const $ = id => document.getElementById(id);
  const U = window.PM_UI;

  const d = results[0].data.daily;
  const times = results[0].data.hourly.time;
  const day = d.time[i];

  const today = day === new Date().toLocaleDateString('en-CA');

  const at = (k, n) =>
    U.medOf(results.map(r => r.data.hourly?.[k]?.[n]));

  const f = (v, dec = 0) =>
    Number.isFinite(v) ? v.toFixed(dec).replace('.', ',') : '—';

  let n = today
    ? U.nearestHourIndex(times, new Date())
    : times.indexOf(day + 'T12:00');

  if (n < 0) n = 0;

  const hm = t => t.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit'
  });

  const icon = k =>
    at('snowfall', k) > 0 ? '🌨️'
      : at('precipitation', k) >= 0.1 ? '🌧️'
        : at('cloud_cover', k) > 65 ? '☁️'
          : at('cloud_cover', k) > 25 ? '⛅'
            : '☀️';

  let end = n;

  while (end < times.length && at('precipitation', end) >= 0.1) {
    end++;
  }

  const sky = end > n
    ? (times[end] ? `Pluie ou neige jusque vers ${times[end].slice(11, 13)} h` : 'Précipitations durables')
    : 'Temps sec à cette heure';

  const temps = results
    .map(r => r.data.hourly.temperature_2m?.[n])
    .filter(Number.isFinite);

  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

  const dir = results[0].data.hourly.wind_direction_10m?.[n]
    ?? at('wind_direction_10m', n);

  const vis = at('visibility', n);

  const facts = [
    ['Pluie', f(at('precipitation', n), 1) + ' mm'],
    ['Risque de pluie', f(at('precipitation_probability', n)) + ' %'],
    ['Vent', (Number.isFinite(dir) ? dirs[Math.round(dir / 45) % 8] + ' ' : '') + f(at('wind_speed_10m', n)) + ' km/h'],
    ['Rafales', f(at('wind_gusts_10m', n)) + ' km/h'],
    ['Ressenti', f(at('apparent_temperature', n)) + ' °C'],
    ['Visibilité', Number.isFinite(vis) ? f(vis / 1000) + ' km' : '—'],
    ['Humidité', f(at('relative_humidity_2m', n)) + ' %'],
    ['Point de rosée', f(at('dew_point_2m', n), 1) + ' °C'],
    ['Neige', f(at('snowfall', n), 1) + ' cm'],
    ['Nuages', f(at('cloud_cover', n)) + ' %']
  ];

  let light = '';

  if (d.sunrise?.[i] && d.sunset?.[i]) {
    const s = new Date(d.sunrise[i]);
    const e = new Date(d.sunset[i]);

    const cross = (deg, a, b, up) =>
      U.findSunCross(deg, a, b, place.lat, up, place.lon);

    const before = new Date(s - 108e5);
    const after = new Date(+e + 108e5);

    const t = [
      cross(-6, before, s, true),
      cross(-4, before, s, true),
      cross(6, s, after, true),
      cross(6, before, e, false),
      cross(-4, e, after, false),
      cross(-6, e, after, false)
    ];

    const pos = x => (x - new Date(day + 'T00:00')) / 864e3;

    const seg = (a, b, c) =>
      `<i style="left:${pos(a)}%;width:${pos(b) - pos(a)}%;background:${c}"></i>`;

    const age = (((new Date(day + 'T23:00') / 864e5 + 2440587.5 - 2451550.1) / 29.530588853) % 1 + 1) % 1;

    light = `
      <div>
        <b>Lumière du jour, ${f((e - s) / 36e5, 1)} h de soleil</b>
        <div class="daybar">
          ${seg(t[0], t[1], '#7fb2d9')}
          ${seg(t[1], t[2], '#f0b35a')}
          ${seg(t[2], t[3], '#cfe8c4')}
          ${seg(t[3], t[4], '#f0b35a')}
          ${seg(t[4], t[5], '#7fb2d9')}
        </div>
        <div class="times">
          <span>Premières lueurs ${hm(t[0])}<br>Lever ${hm(s)}</span>
          <span>Coucher ${hm(e)}<br>Dernières lueurs ${hm(t[5])}</span>
        </div>
        <small class="key">
          <b style="background:#7fb2d9;margin-left:0"></b>heure bleue
          <b style="background:#f0b35a"></b>heure dorée
          <b style="background:#cfe8c4"></b>plein jour
        </small><br>
        <small>Lune éclairée à ${Math.round((1 - Math.cos(age * 2 * Math.PI)) * 50)} %, ${age < 0.5 ? 'croissante' : 'décroissante'}</small>
      </div>`;
  }

  const strip = times.slice(n, n + 24).map((t, k) =>
    `<a href="#hourTabs">${t.slice(11, 13)} h<em>${icon(n + k)}</em><b>${f(at('temperature_2m', n + k))}°</b><br><small>${f(at('wind_speed_10m', n + k))} km/h</small></a>`
  ).join('');

  const name = String(place.name).replace(/[<>&]/g, '');

  $('now').innerHTML = `
    <div class="nowtop">
      <div>
        <small>${today ? 'Maintenant' : 'À midi'} à ${name}, ${new Date(day + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</small>
        <div class="temp">${icon(n)} ${f(at('temperature_2m', n), 1)}°</div>
        <b>${sky}</b><br>
        <small>${temps.length > 1 ? `Modèles : ${f(Math.min(...temps), 1)} à ${f(Math.max(...temps), 1)} °C` : 'Un seul modèle disponible'}</small>
      </div>

      <div class="facts">
        ${facts.map(x => `<p><span>${x[0]}</span><b>${x[1]}</b></p>`).join('')}
      </div>
    </div>

    ${light}
    <div class="strip">${strip}</div>`;

  $('now').classList.remove('hidden');

  const gust = Math.max(
    0,
    ...times.map((t, k) =>
      t.startsWith(day) ? at('wind_gusts_10m', k) || 0 : 0
    )
  );

  $('gust').textContent =
    `Rafales jusqu’à ${Math.round(gust)} km/h prévues ce jour : lestez le trépied et évitez les arbres fragiles. Estimation des modèles, à compléter par la vigilance Météo-France.`;

  $('gust').classList.toggle('hidden', gust < 60);
};

// Lune : altitude approchée, précision de quelques minutes sur lever et coucher
window.PM_UI.moonTimes = (day, lat, lon) => {
  const R = Math.PI / 180;

  const alt = t => {
    const n = t / 86400000 + 2440587.5 - 2451545;
    const M = (134.963 + 13.064993 * n) * R;
    const l = (218.316 + 13.176396 * n) * R + 6.289 * R * Math.sin(M);
    const b = 5.128 * R * Math.sin((93.272 + 13.22935 * n) * R);
    const e = 23.439 * R;

    const ra = Math.atan2(
      Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e),
      Math.cos(l)
    );

    const dec = Math.asin(
      Math.sin(b) * Math.cos(e) +
      Math.cos(b) * Math.sin(e) * Math.sin(l)
    );

    const ha = (280.46061837 + 360.98564736629 * n + lon) * R - ra;

    return Math.asin(
      Math.sin(lat * R) * Math.sin(dec) +
      Math.cos(lat * R) * Math.cos(dec) * Math.cos(ha)
    ) / R - 0.133;
  };

  const start = new Date(day + 'T00:00').getTime();

  let rise = null;
  let set = null;

  for (let t = start; t < start + 864e5; t += 120000) {
    const a = alt(t);
    const z = alt(t + 120000);

    if (a < 0 && z >= 0) rise = new Date(t);
    if (a >= 0 && z < 0) set = new Date(t);
  }

  return { rise, set };
};
