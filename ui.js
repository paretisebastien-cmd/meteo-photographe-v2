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

    const goldStartE = findSunCross(6, preDawn, e, place.lat, false, place.lon);
    const goldEndE = findSunCross(-4, e, postDusk, place.lat, false, place.lon);
    const blueEndE = findSunCross(-6, e, postDusk, place.lat, false, place.lon);

    window.showSunOnMap?.({ day: d.time[i], tz, lat: place.lat, lon: place.lon });

    const altTxt = placeAlt !== null ? `${Math.round(placeAlt)} m` : '—';

    el.innerHTML = `
      <div style="font-size:13px;line-height:1.7">
        ${window.sunDisplay({ blueStart: blueStartM, goldStart: goldStartM, rise: s, dayStart: findSunCross(6, s, postDusk, place.lat, true, place.lon), goldEvening: goldStartE, blueEvening: goldEndE, blueEnd: blueEndE, set: e }, tz)}
        <div style="font-size:12px;color:#294532;margin-top:6px">Altitude du lieu : <b>${altTxt}</b></div>
        <div style="font-size:11px;color:#6b7e6d;margin-top:2px">Fuseau : ${tz} · dorée : matin de -4° au lever, soir de +6° à -4° · bleue : -6° à -4°.</div>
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
      if (timeLabel) timeLabel.textContent = 'Données indisponibles';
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
        weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz
      });
    }

    const levels = profile.levels
      .map(p => ({
        z: h[`geopotential_height_${p}hPa`]?.[i],
        cc: h[`cloud_cover_${p}hPa`]?.[i]
      }))
      .filter(x => Number.isFinite(x.z) && Number.isFinite(x.cc))
      .sort((a, b) => a.z - b.z);

    const near = levels.filter(x => x.z >= ground - 350);

    if (near.length < 3) {
      el.innerHTML = `
        <b>Altitude du lieu : ${Math.round(ground)} m</b>
        <p>Pas assez de niveaux verticaux exploitables près du sol pour estimer la base et le sommet des nuages.</p>`;
      return;
    }

    let start = near.findIndex(x => x.cc >= 50);

    const rh = h.relative_humidity_2m?.[i];
    const wind = h.wind_speed_10m?.[i];

    const modelIdx = nearestHourIndex(
      results[0].data.hourly.time,
      new Date(sourceTimes[i])
    );

    const vis = medOf(results.map(r => r.data.hourly?.visibility?.[modelIdx]));
    const dew = medOf(results.map(r => r.data.hourly?.dew_point_2m?.[modelIdx]));
    const temp = medOf(results.map(r => r.data.hourly?.temperature_2m?.[modelIdx]));

    const fogLikely =
      Number.isFinite(vis) && vis <= 1000 &&
      Number.isFinite(rh) && rh >= 95;

    const mistPossible =
      Number.isFinite(rh) && rh >= 95 &&
      Number.isFinite(temp) && Number.isFinite(dew) &&
      temp - dew <= 1.5 &&
      Number.isFinite(wind) && wind < 10;

    if (start < 0) {
      let status, color;

      if (fogLikely) {
        status = 'Brouillard probable à votre altitude : vous êtes dans le brouillard';
        color = '#a8792d';
      } else if (mistPossible) {
        status = 'Brume ou brouillard local possible près du sol';
        color = '#a8792d';
      } else {
        status = 'Ciel dégagé à votre altitude : aucune couche nuageuse basse détectée';
        color = '#397b50';
      }

      el.innerHTML = `
        <div style="font-size:17px;font-weight:700;color:${color}">${status}</div>
        <p>
          Altitude du lieu : <b>${Math.round(ground)} m</b>
          · Humidité : <b>${Number.isFinite(rh) ? Math.round(rh) + '%' : '—'}</b>
          · Visibilité : <b>${Number.isFinite(vis) ? (vis / 1000).toFixed(1).replace('.', ',') + ' km' : 'non disponible'}</b>
        </p>
        <small>La base et le sommet ne sont pas estimables avec les niveaux disponibles à cette heure.</small>`;
      return;
    }

    let end = start;
    while (end + 1 < near.length && near[end + 1].cc >= 50) end++;

    const first = near[start];
    const last = near[end];

    const lowerClear = start > 0 ? near[start - 1] : null;
    const upperClear = end + 1 < near.length ? near[end + 1] : null;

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

    let verdict, color, detail;

    const inLayer = ground >= first.z && ground <= last.z;

    if (inLayer) {
      verdict = 'Vous êtes dans la couche : brouillard ou nuages autour de vous';
      color = '#a8792d';
      detail = 'Visibilité probablement réduite, ciel bouché, peu ou pas de vue sur le paysage.';
    } else if (baseLow !== null && ground < baseLow) {
      const d = Math.round(baseLow - ground);
      verdict = `Vous êtes sous la couche : ciel nuageux au-dessus de vous (base ≈ ${d} m plus haut)`;
      color = '#6a9caa';
      detail = 'Le plafond nuageux vous surplombe : lumière diffuse, pas de vue sur les sommets.';
    } else if (topHigh !== null && ground > topHigh) {
      const d = Math.round(ground - topHigh);
      verdict = `Vous êtes au-dessus de la couche : mer de nuages possible en contrebas (sommet ≈ ${d} m plus bas)`;
      color = '#397b50';
      detail = 'Ciel dégagé au-dessus de vous, vue plongeante sur la mer de nuages si le relief le permet.';
    } else {
      verdict = 'Position par rapport à la couche indéterminée : limite verticale insuffisamment résolue';
      color = '#a8792d';
      detail = 'Les niveaux de pression disponibles ne permettent pas de trancher.';
    }

    if (fogLikely) {
      verdict = 'Brouillard probable à votre altitude : vous êtes dans le brouillard';
      color = '#a8792d';
      detail = 'Visibilité modélisée ≤ 1 km et humidité ≥ 95 %.';
    } else if (mistPossible && ground <= (baseLow ?? first.z)) {
      detail += ' Brume locale possible au sol.';
    }

    el.innerHTML = `
      <div style="font-size:17px;font-weight:700;color:${color}">${verdict}</div>
      <p style="margin:6px 0 0;color:#637769;font-size:13px">${detail}</p>

      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0">
        <div class="metric"><b>${baseText}</b><span>Base estimée</span></div>
        <div class="metric"><b>${topText}</b><span>Sommet estimé</span></div>
        <div class="metric"><b>${Math.round(ground)} m</b><span>Votre altitude</span></div>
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

  // ===== Limite pluie-neige, verglas, vent affût =====

  function renderLigneNeige(results) {
    const el = $('ligneNeige');
    if (!el || !results.length) return;

    const h = results[0].data.hourly;
    if (!h?.freezing_level_height) {
      el.textContent = 'Limite pluie-neige indisponible pour ce lieu.';
      return;
    }

    const nowIdx = nearestHourIndex(h.time, new Date());
    const vals = results
      .map(r => r.data.hourly?.freezing_level_height?.[nowIdx])
      .filter(Number.isFinite);

    if (!vals.length) {
      el.textContent = 'Limite pluie-neige indisponible à cette heure.';
      return;
    }

    const medV = medOf(vals);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);

    const pluie = medOf(results.map(r => r.data.hourly?.precipitation?.[nowIdx]));
    const temp = medOf(results.map(r => r.data.hourly?.temperature_2m?.[nowIdx]));

    let verdict = '';
    let color = '#397b50';

    if (medV <= 500) {
      verdict = 'Limite pluie-neige basse : neige possible dès les premières hauteurs';
      color = '#6a9caa';
    } else if (medV <= 1500) {
      verdict = 'Limite pluie-neige à moyenne altitude : neige en montagne';
      color = '#6a9caa';
    } else {
      verdict = 'Limite pluie-neige élevée : pluie en plaine, neige seulement en altitude';
      color = '#397b50';
    }

    const spreadTxt = maxV - minV > 300
      ? ` · écart modèles ${Math.round(minV)}–${Math.round(maxV)} m`
      : '';

    el.innerHTML = `
      <div style="font-size:14px;font-weight:700;color:${color}">${verdict}</div>
      <p style="margin:4px 0 0;font-size:13px">
        Limite pluie-neige consensus : <b>${Math.round(medV)} m</b>${spreadTxt}
        · Température : <b>${Number.isFinite(temp) ? temp.toFixed(1) + ' °C' : '—'}</b>
        · Précipitations : <b>${Number.isFinite(pluie) ? pluie.toFixed(1) + ' mm/h' : '—'}</b>.
      </p>`;
  }

  function renderVerglas(results) {
    const el = $('verglas');
    if (!el || !results.length) return;

    const h = results[0].data.hourly;
    if (!h?.temperature_2m) {
      el.textContent = 'Risque de verglas indisponible.';
      return;
    }

    const nowIdx = nearestHourIndex(h.time, new Date());
    const horizon = Math.min(h.time.length, nowIdx + 24);

    let riskLevel = 0;
    let riskHour = null;
    let riskType = '';

    for (let i = nowIdx; i < horizon; i++) {
      const temp = medOf(results.map(r => r.data.hourly?.temperature_2m?.[i]));
      const dew = medOf(results.map(r => r.data.hourly?.dew_point_2m?.[i]));
      const rain = medOf(results.map(r => r.data.hourly?.precipitation?.[i]));
      const snow = medOf(results.map(r => r.data.hourly?.snowfall?.[i]));
      const wind = medOf(results.map(r => r.data.hourly?.wind_speed_10m?.[i]));

      if (!Number.isFinite(temp)) continue;

      if (Number.isFinite(rain) && rain > 0.1 && temp <= 1 && temp >= -3) {
        if (riskLevel < 3) { riskLevel = 3; riskHour = i; riskType = 'pluie verglaçante possible'; }
      }
      if (Number.isFinite(rain) && rain > 0.1 && temp <= 0 && temp >= -5) {
        if (riskLevel < 2) { riskLevel = 2; riskHour = i; riskType = 'regel après pluie possible'; }
      }
      const rh = medOf(results.map(r => r.data.hourly?.relative_humidity_2m?.[i]));
      if (temp <= 0 && Number.isFinite(rh) && rh >= 95 && Number.isFinite(wind) && wind < 8 && (!Number.isFinite(snow) || snow < 0.1)) {
        if (riskLevel < 1) { riskLevel = 1; riskHour = i; riskType = 'brouillard givrant possible'; }
      }
    }

    if (riskLevel === 0) {
      el.innerHTML = `<div style="font-size:14px;font-weight:700;color:#397b50">Pas de risque de verglas détecté dans les 24 h</div>`;
      return;
    }

    const tz = results[0].data.timezone || 'Europe/Paris';
    const when = riskHour !== null
      ? new Date(h.time[riskHour]).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz })
      : '—';

    const color = riskLevel === 3 ? '#b85b4f' : riskLevel === 2 ? '#a8792d' : '#6a9caa';
    const label = riskLevel === 3 ? 'Verglas probable' : riskLevel === 2 ? 'Verglas possible' : 'Risque faible';

    el.innerHTML = `
      <div style="font-size:14px;font-weight:700;color:${color}">${label} vers ${when}</div>
      <p style="margin:4px 0 0;font-size:13px">${riskType}</p>`;
  }

  function renderWindAffut(results) {
    const el = $('ventAffut');
    if (!el || !results.length) return;

    const h = results[0].data.hourly;
    if (!h?.wind_speed_10m) {
      el.textContent = 'Vent pour affût indisponible.';
      return;
    }

    const nowIdx = nearestHourIndex(h.time, new Date());
    const horizon = Math.min(h.time.length, nowIdx + 12);

    const wind = medOf(results.map(r => r.data.hourly?.wind_speed_10m?.[nowIdx]));
    const gust = medOf(results.map(r => r.data.hourly?.wind_gusts_10m?.[nowIdx]));
    const dir = medOf(results.map(r => r.data.hourly?.wind_direction_10m?.[nowIdx]));

    if (!Number.isFinite(wind)) {
      el.textContent = 'Vent pour affût indisponible à cette heure.';
      return;
    }

    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    const dirTxt = Number.isFinite(dir) ? dirs[Math.round(dir / 45) % 8] : '—';

    let bestIdx = null;
    let bestScore = Infinity;

    for (let i = nowIdx; i < horizon; i++) {
      const w = medOf(results.map(r => r.data.hourly?.wind_speed_10m?.[i]));
      const g = medOf(results.map(r => r.data.hourly?.wind_gusts_10m?.[i]));
      if (!Number.isFinite(w)) continue;
      const s = w + (Number.isFinite(g) ? g * 0.3 : 0);
      if (s < bestScore) { bestScore = s; bestIdx = i; }
    }

    const tz = results[0].data.timezone || 'Europe/Paris';
    let bestTxt = '';
    let verdict = '';
    let color = '#397b50';

    if (bestIdx !== null) {
      const bw = medOf(results.map(r => r.data.hourly?.wind_speed_10m?.[bestIdx]));
      const bg = medOf(results.map(r => r.data.hourly?.wind_gusts_10m?.[bestIdx]));
      const bh = new Date(h.time[bestIdx]).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });

      if (bw < 8 && (!Number.isFinite(bg) || bg < 15)) {
        verdict = 'Fenêtre favorable à l’affût';
        color = '#397b50';
      } else if (bw < 14 && (!Number.isFinite(bg) || bg < 25)) {
        verdict = 'Fenêtre acceptable pour l’affût';
        color = '#6a9caa';
      } else {
        verdict = 'Vent trop soutenu pour un affût discret';
        color = '#a8792d';
      }

      bestTxt = `Meilleure fenêtre : ${bh} (${bw.toFixed(0)} km/h${Number.isFinite(bg) ? ', rafales ' + bg.toFixed(0) : ''})`;
    }

    el.innerHTML = `
      <div style="font-size:14px;font-weight:700;color:${color}">${verdict}</div>
      <p style="margin:4px 0 0;font-size:13px">
        Maintenant : vent ${wind.toFixed(0)} km/h ${dirTxt}
        ${Number.isFinite(gust) ? '· rafales ' + gust.toFixed(0) + ' km/h' : ''}
      </p>
      ${bestTxt ? `<p style="margin:4px 0 0;font-size:13px">${bestTxt}</p>` : ''}
      <small>Pour un affût animalier, visez un vent de face ou de travers faible, sans rafales brusques.</small>`;
  }

  // ===== Voie lactée =====

  function galacticCoreAltitude(date, lat, lon) {
    const rad = Math.PI / 180;
    const jd = date.getTime() / 86400000 + 2440587.5;
    const n = jd - 2451545.0;

    const gmst = ((18.697374558 + 24.06570982441908 * n) % 24) * 15 * rad;
    const ra = 266.4167 * rad;
    const dec = -29.0078 * rad;
    const ha = gmst + lon * rad - ra;

    return Math.asin(
      Math.sin(lat * rad) * Math.sin(dec) +
      Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)
    ) / rad;
  }

  function renderVoieLactee(day, lat, lon, results, lp) {
    const el = $('voieLactee');
    if (!el) return;

    const d = results[0].data.daily;
    const i = d.time.indexOf(day);
    const tz = results[0].data.timezone || 'Europe/Paris';

    const sunset = d.sunset?.[i] ? new Date(d.sunset[i]) : null;
    const sunriseNext = d.sunrise?.[i + 1] ? new Date(d.sunrise[i + 1]) : null;

    if (!sunset || !sunriseNext) {
      el.textContent = 'Voie lactée : heures de nuit indisponibles.';
      return;
    }

    let coreVisible = false;
    let coreMaxAlt = -90;
    let coreBestTime = null;

    for (let t = sunset.getTime(); t <= sunriseNext.getTime(); t += 15 * 60000) {
      const alt = galacticCoreAltitude(new Date(t), lat, lon);
      if (alt > coreMaxAlt) { coreMaxAlt = alt; coreBestTime = t; }
      if (alt > 10) coreVisible = true;
    }

    const moonIllum = (() => {
      const jd = new Date(day + 'T23:00').getTime() / 86400000 + 2440587.5;
      const age = ((jd - 2451550.1) / 29.530588853) % 1;
      const phase = (age + 1) % 1;
      return Math.round((1 - Math.cos(phase * 2 * Math.PI)) / 2 * 100);
    })();

    const cloudAvg = (() => {
      const times = results[0].data.hourly.time;
      const idxs = times.map((t, k) => {
        const dt = new Date(t);
        return dt >= sunset && dt <= sunriseNext ? k : -1;
      }).filter(k => k >= 0);
      if (!idxs.length) return null;
      const vals = idxs.map(k => medOf(results.map(r => r.data.hourly?.cloud_cover?.[k]))).filter(Number.isFinite);
      if (!vals.length) return null;
      return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    })();

    let verdict = '';
    let color = '#397b50';

    if (!coreVisible) {
      verdict = 'Cœur galactique jamais au-dessus de 10° cette nuit';
      color = '#a8792d';
    } else if (moonIllum > 60) {
      verdict = 'Lune trop lumineuse pour la Voie lactée';
      color = '#a8792d';
    } else if (cloudAvg !== null && cloudAvg > 60) {
      verdict = `Ciel trop nuageux cette nuit (${cloudAvg}% de nuages)`;
      color = '#a8792d';
    } else if (moonIllum < 25 && cloudAvg !== null && cloudAvg < 25 && coreMaxAlt > 25) {
      verdict = 'Très bonnes conditions pour la Voie lactée';
      color = '#397b50';
    } else {
      verdict = 'Conditions moyennes pour la Voie lactée';
      color = '#6a9caa';
    }

    const fmtT = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });

    el.innerHTML = `
      <div style="font-size:14px;font-weight:700;color:${color}">${verdict}</div>
      <p style="margin:4px 0 0;font-size:13px">
        Cœur galactique : altitude max <b>${Math.round(coreMaxAlt)}°</b>
        ${coreBestTime ? `vers <b>${fmtT(coreBestTime)}</b>` : ''}
        · Lune : <b>${moonIllum}%</b>
        ${cloudAvg !== null ? `· Nuages : <b>${cloudAvg}%</b>` : ''}
      </p>
      ${lp && Number.isFinite(lp.radiance) ? `<p style="margin:4px 0 0;font-size:13px">Pollution lumineuse : Bortle <b>${lp.bortle}</b></p>` : ''}`;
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

  // Détecte le meilleur ciel coloré / ciel de feu dans une fenêtre ±20 min autour de T
  function bestSkyAround(results, centerDate, tz) {
    if (!centerDate) return null;
    const times = results[0].data.hourly.time;
    const offsets = [-20, -10, 0, 10, 20]; // minutes
    let best = null;
    for (const off of offsets) {
      const t = new Date(centerDate.getTime() + off * 60000);
      const idx = nearestHourIndex(times, t);
      const sky = evalColorfulSky(results, idx);
      if (!sky) continue;
      const rank = sky.type === 'feu' ? 2 : 1;
      if (!best || rank > best.rank) {
        best = { sky, rank, time: t };
      }
    }
    return best;
  }

  // ===== Ambiance photo : occasions par famille =====
  function evalAmbiance(results, place, day) {
    const out = { familles: {}, day };
    const d = results[0].data.daily;
    const times = results[0].data.hourly.time;
    const i = d.time.indexOf(day);
    if (i < 0) return out;

    const tz = results[0].data.timezone || 'Europe/Paris';
    const ground = results[0].data.elevation ?? place?.elevation ?? 0;

    const at = (key, idx) => medOf(results.map(r => r.data.hourly?.[key]?.[idx]));
    const fmtT = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });

    const dayStart = new Date(day + 'T00:00');
    const dayEnd = new Date(day + 'T23:59');
    const idxDay = times.map((t, k) => {
      const dt = new Date(t);
      return dt >= dayStart && dt <= dayEnd ? k : -1;
    }).filter(k => k >= 0);

    const minMax = (key) => {
      const vals = idxDay.map(k => at(key, k)).filter(Number.isFinite);
      return vals.length ? { min: Math.min(...vals), max: Math.max(...vals) } : null;
    };

    // 1. Neige et givre
    const snow = minMax('snowfall');
    const tempMin = medOf(results.map(r => r.data.daily?.temperature_2m_min?.[i]));
    const snowFam = [];

    if (snow && snow.max >= 0.5) {
      const level = snow.max >= 2 ? 3 : snow.max >= 1 ? 2 : 1;
      snowFam.push({ level, text: 'Neige fraîche', detail: `Jusqu'à ${snow.max.toFixed(1)} cm`, conseil: 'Sortez tôt avant le piétinement.' });
    }
    if (tempMin !== null && tempMin <= 0 && snow && snow.max < 0.5) {
      const level = tempMin <= -3 ? 2 : 1;
      snowFam.push({ level, text: 'Gelée blanche', detail: `T min ${tempMin.toFixed(1)} °C`, conseil: "Cherchez l'ombre humide au lever du soleil." });
    }
    if (snowFam.length) out.familles['Neige et givre'] = snowFam;

    // 2. Brume et nuages
    const rhM = minMax('relative_humidity_2m');
    const windM = minMax('wind_speed_10m');
    const brumeFam = [];

    if (rhM && rhM.max >= 95 && windM && windM.max < 10) {
      const level = rhM.max >= 98 ? 3 : rhM.max >= 96 ? 2 : 1;
      brumeFam.push({ level, text: 'Brouillard possible', detail: `Humidité max ${Math.round(rhM.max)}%`, conseil: 'Vallées et points bas au lever du soleil.' });
    } else if (rhM && rhM.max >= 90 && windM && windM.max < 12) {
      brumeFam.push({ level: 1, text: 'Brume légère possible', detail: `Humidité max ${Math.round(rhM.max)}%`, conseil: 'Lever du soleil en sous-bois.' });
    }
    if (brumeFam.length) out.familles['Brume et nuages'] = brumeFam;

    if (results.profile) {
      const sea = evalSeaOfClouds(results.profile, d.sunrise?.[i]);
      if (sea && sea.text && !sea.text.includes('indisponible') && !sea.text.includes('pas de mer')) {
        const level = sea.text.includes('Visez') ? 1 : sea.text.includes('devrait être au-dessus') ? 2 : 1;
        brumeFam.push({ level, text: 'Mer de nuages', detail: sea.text, conseil: 'Point haut au-dessus de la couche.' });
        out.familles['Brume et nuages'] = brumeFam;
      }
    }

    // 3. Lumière (fenêtre ±20 min autour du lever et du coucher)
    const lumFam = [];

    const riseBest = bestSkyAround(results, d.sunrise?.[i] ? new Date(d.sunrise[i]) : null, tz);
    const setBest  = bestSkyAround(results, d.sunset?.[i]  ? new Date(d.sunset[i])  : null, tz);

    if (riseBest) {
      const lvl = riseBest.rank === 2 ? 3 : 2;
      lumFam.push({
        level: lvl,
        text: `Lever : ${riseBest.sky.text}`,
        detail: `vers ${fmtT(riseBest.time)} (lever ${fmtT(d.sunrise[i])})`,
        conseil: 'Arrivez 30 min avant.'
      });
    }
    if (setBest) {
      const lvl = setBest.rank === 2 ? 3 : 2;
      lumFam.push({
        level: lvl,
        text: `Coucher : ${setBest.sky.text}`,
        detail: `vers ${fmtT(setBest.time)} (coucher ${fmtT(d.sunset[i])})`,
        conseil: 'Repérez un premier plan.'
      });
    }

    const cloudM = minMax('cloud_cover');
    if (cloudM && cloudM.max < 25) {
      lumFam.push({ level: 2, text: 'Ciel bien dégagé', detail: `Nuages max ${Math.round(cloudM.max)}%`, conseil: 'Paysage large ou contre-jour.' });
    }
    if (lumFam.length) out.familles['Lumière'] = lumFam;

    // 4. Averses et orages
    const rainM = minMax('precipitation');
    const gustM = minMax('wind_gusts_10m');
    const aversesFam = [];

    if (rainM && rainM.max >= 1) {
      const level = rainM.max >= 8 ? 3 : rainM.max >= 3 ? 2 : 1;
      aversesFam.push({ level, text: 'Pluie / averses', detail: `Jusqu'à ${rainM.max.toFixed(1)} mm/h`, conseil: "Arc-en-ciel possible après l'averse." });
    }
    if (gustM && gustM.max >= 60) {
      aversesFam.push({ level: 2, text: 'Rafales violentes', detail: `Jusqu'à ${Math.round(gustM.max)} km/h`, conseil: "Restez à l'abri, évitez les crêtes." });
    }
    if (aversesFam.length) out.familles['Averses et orages'] = aversesFam;

    // 5. Nuit
    const nuitFam = [];
    const moon = (() => {
      const jd = new Date(day + 'T23:00').getTime() / 86400000 + 2440587.5;
      const age = ((jd - 2451550.1) / 29.530588853) % 1;
      const phase = (age + 1) % 1;
      return Math.round((1 - Math.cos(phase * 2 * Math.PI)) / 2 * 100);
    })();

    const nightIdx = idxDay.filter(k => {
      const t = new Date(times[k]);
      const s = d.sunset?.[i] ? new Date(d.sunset[i]) : null;
      const sn = d.sunrise?.[i + 1] ? new Date(d.sunrise[i + 1]) : null;
      if (!s) return false;
      return t >= s && (!sn || t <= sn) && sunElevation(t, place?.lat, place?.lon) < -18;
    });
    const nightClouds = nightIdx.map(k => at('cloud_cover', k)).filter(Number.isFinite);
    const cloudAvg = nightClouds.length ? Math.round(nightClouds.reduce((a, b) => a + b, 0) / nightClouds.length) : null;

    if (cloudAvg !== null && cloudAvg < 30 && moon < 25) {
      const level = cloudAvg < 15 && moon < 10 ? 3 : 2;
      nuitFam.push({ level, text: 'Nuit étoilée', detail: `Nuages ${cloudAvg}% · Lune ${moon}%`, conseil: 'Repérez la Voie lactée.' });
    } else if (cloudAvg !== null && cloudAvg < 50 && moon < 50) {
      nuitFam.push({ level: 1, text: 'Nuit partiellement dégagée', detail: `Nuages ${cloudAvg}% · Lune ${moon}%`, conseil: 'Trouées possibles.' });
    }
    if (nuitFam.length) out.familles['Nuit'] = nuitFam;

    return out;
  }

  function renderAmbiance(results, place, day) {
    const el = $('ambiance');
    const lab = $('ambianceDay');
    if (!el || !results.length) return;

    if (lab) {
      const tz = results[0].data.timezone || 'Europe/Paris';
      lab.textContent = new Date(day + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz });
    }

    const amb = evalAmbiance(results, place, day);
    const fams = Object.entries(amb.familles);

    if (!fams.length) {
      el.innerHTML = `<div style="font-size:14px;color:#637769">Aucune occasion photo marquante détectée pour ce jour.</div>`;
      return;
    }

    const levelLabel = l => l === 3 ? '★ idéal' : l === 2 ? 'probable' : 'possible';
    const levelColor = l => l === 3 ? '#245747' : l === 2 ? '#397b50' : '#6a9caa';

    el.innerHTML = fams.map(([fam, items]) => `
      <div class="ambfam">
        <div class="ambfam-title">${fam}</div>
        <div class="amblist">
          ${items.sort((a, b) => b.level - a.level).map(x => `
            <div class="ambitem">
              <div class="ambitem-head">
                <b>${x.text}</b>
                <span class="amblevel" style="color:${levelColor(x.level)}">${levelLabel(x.level)}</span>
              </div>
              <div class="ambitem-detail">${x.detail}</div>
              <div class="ambitem-conseil">${x.conseil}</div>
            </div>`).join('')}
        </div>
      </div>`).join('');
  }

  function renderAdvice(results, place, i) {
    const el = $('advice');
    if (!el || !results.length || !place) return;

    const d = results[0].data.daily;
    const times = results[0].data.hourly.time;
    const tz = results[0].data.timezone || 'Europe/Paris';

    const sunrise = d?.sunrise?.[i];
    const sunset = d?.sunset?.[i];

    const sunriseIdx = sunrise ? nearestHourIndex(times, new Date(sunrise)) : -1;
    const sunsetIdx = sunset ? nearestHourIndex(times, new Date(sunset)) : -1;

    const isToday = d.time[i] === new Date().toLocaleDateString('en-CA');
    const nowIdx = isToday ? nearestHourIndex(times, new Date()) : sunriseIdx;

    const sunriseSky = sunriseIdx >= 0 ? evalColorfulSky(results, sunriseIdx) : null;
    const sunsetSky = sunsetIdx >= 0 ? evalColorfulSky(results, sunsetIdx) : null;

    const sea = evalSeaOfClouds(results.profile, sunrise);

    const hum = medOf(results.map(r => r.data.hourly?.relative_humidity_2m?.[nowIdx]));
    const wind = medOf(results.map(r => r.data.hourly?.wind_speed_10m?.[nowIdx]));
    const cloud = medOf(results.map(r => r.data.hourly?.cloud_cover?.[nowIdx]));
    const rain = medOf(results.map(r => r.data.hourly?.precipitation?.[nowIdx]));
    const temp = medOf(results.map(r => r.data.hourly?.temperature_2m?.[nowIdx]));

    const fmtT = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });

    const a = [];

    if (sunriseSky && sunrise) a.push(`Lever (${fmtT(sunrise)}) : ${sunriseSky.text}.`);
    if (sunsetSky && sunset) a.push(`Coucher (${fmtT(sunset)}) : ${sunsetSky.text}.`);
    a.push(`Au lever du soleil : ${sea.text}.`);

    if (hum !== null && hum > 88 && wind !== null && wind < 9) a.push('Humidité élevée et vent faible : brume locale possible.');
    if (temp !== null && temp <= 0 && hum !== null && hum > 90 && wind !== null && wind < 8) a.push('Brouillard givrant possible.');
    if (cloud !== null && cloud < 25 && rain !== null && rain < 0.3) a.push('Ciel assez dégagé.');
    if (wind !== null && wind > 25) a.push('Vent soutenu : attention au trépied.');
    if (rain !== null && rain >= 1) a.push('Pluie possible : protégez le matériel.');
    if (!a.length) a.push('Conditions mixtes : vérifiez localement.');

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
      if (lab) lab.textContent = 'Source indisponible';
      if (bar) bar.style.width = '0%';
      return;
    }

    el.textContent = prob + '%';
    el.className = 'aurora-value ' + (prob >= 30 ? 'high' : prob >= 10 ? 'mid' : 'low');

    if (lab) lab.textContent = prob >= 30
      ? 'Conditions favorables'
      : prob >= 10
        ? 'À surveiller'
        : prob > 0
          ? 'Faible probabilité'
          : 'Aucune aurore modélisée à ce point';

    if (bar) bar.style.width = Math.min(100, prob * 2) + '%';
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

  function renderStatus(msg, loading = false, level = 'idle') {
    const s = $('status');
    if (!s) return;
    s.innerHTML = (loading ? '<span class="loader"></span>' : `<span class="dot ${level}"></span>`) + msg;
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
    medOf,
    renderLigneNeige,
    renderVerglas,
    renderWindAffut,
    renderVoieLactee,
    evalAmbiance,
    renderAmbiance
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

  const at = (k, n) => U.medOf(results.map(r => r.data.hourly?.[k]?.[n]));
  const f = (v, dec = 0) => Number.isFinite(v) ? v.toFixed(dec).replace('.', ',') : '—';

  let n = today ? U.nearestHourIndex(times, new Date()) : times.indexOf(day + 'T12:00');
  if (n < 0) n = 0;

  const icon = k =>
    at('snowfall', k) > 0 ? '🌨️'
      : at('precipitation', k) >= 0.1 ? '🌧️'
        : at('cloud_cover', k) > 65 ? '☁️'
          : at('cloud_cover', k) > 25 ? '⛅'
            : '☀️';

  let end = n;
  while (end < times.length && at('precipitation', end) >= 0.1) end++;

  const sky = end > n
    ? (times[end] ? `Pluie ou neige jusque vers ${times[end].slice(11, 13)} h` : 'Précipitations durables')
    : 'Temps sec à cette heure';

  const temps = results.map(r => r.data.hourly.temperature_2m?.[n]).filter(Number.isFinite);
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const dir = results[0].data.hourly.wind_direction_10m?.[n] ?? at('wind_direction_10m', n);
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

  // Ciel dynamique : moment de référence = maintenant, ou midi pour un autre jour
  const ref = today ? new Date() : new Date(day + 'T12:00');
  let moment = 'jour';
  let nextLight = '';

  let light = '';
  if (d.sunrise?.[i] && d.sunset?.[i]) {
    const s = new Date(d.sunrise[i]);
    const e = new Date(d.sunset[i]);

    const cross = (deg, a, b, up) => U.findSunCross(deg, a, b, place.lat, up, place.lon);

    const before = new Date(s - 108e5);
    const after = new Date(+e + 108e5);

    const t = [
      cross(-6, before, s, true),
      cross(-4, before, s, true),
      s,
      cross(6, before, e, false),
      cross(-4, e, after, false),
      cross(-6, e, after, false)
    ];

    const ok = x => x instanceof Date && !isNaN(x);
    const golden = cross(6, s, after, true);
    if (ok(t[0]) && ok(t[5]) && (ref < t[0] || ref > t[5])) moment = 'nuit';
    else if ((ok(t[1]) && ref < t[1]) || (ok(t[4]) && ref > t[4])) moment = 'bleue';
    else if ((ok(golden) && ref < golden) || (ok(t[3]) && ref > t[3])) moment = 'doree';

    if (today) {
      const hm = x => x.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: results[0].data.timezone || 'Europe/Paris' });
      const next = [['heure bleue du matin', t[0]], ['heure dorée du matin', t[1]], ['heure dorée du soir', t[3]], ['heure bleue du soir', t[4]]]
        .find(([, x]) => ok(x) && x > ref);
      if (next) nextLight = `Prochaine lumière : ${next[0]} à ${hm(next[1])}`;
      else if (d.sunrise[i + 1]) nextLight = `Prochaine lumière : demain, lever du soleil à ${d.sunrise[i + 1].slice(11, 16)}`;
    }

    const age = (((new Date(day + 'T23:00') / 864e5 + 2440587.5 - 2451550.1) / 29.530588853) % 1 + 1) % 1;

    light = `
      <div>
        <b>Lumière du jour, ${f((e - s) / 36e5, 1)} h de soleil</b>
        ${window.sunDisplay({ blueStart: t[0], goldStart: t[1], rise: s, dayStart: cross(6, s, after, true), goldEvening: t[3], blueEvening: t[4], blueEnd: t[5], set: e }, results[0].data.timezone || 'Europe/Paris')}
        <small>Lune éclairée à ${Math.round((1 - Math.cos(age * 2 * Math.PI)) * 50)} %, ${age < 0.5 ? 'croissante' : 'décroissante'}</small>
      </div>`;
  }

  const strip = times.slice(n, n + 24).map((t, k) =>
    `<a href="#hourTabs">${t.slice(11, 13)} h<em>${icon(n + k)}</em><b>${f(at('temperature_2m', n + k))}°</b><br><small>${f(at('wind_speed_10m', n + k))} km/h</small></a>`
  ).join('');

  const name = String(place.name).replace(/[<>&]/g, '');

  const wet = at('precipitation', n) >= 0.1;
  const grey = at('cloud_cover', n) > 65;
  const colors = moment === 'nuit' ? ['#0b1433', '#1d2b57']
    : wet ? ['#34434f', '#546776']
      : moment === 'bleue' ? ['#183a6b', '#3565a8']
        : grey ? ['#4a5a66', '#66777f']
          : moment === 'doree' ? ['#7a3b1d', '#a86518']
            : ['#1d5c94', '#2f7fb0'];
  $('now').style.background = `linear-gradient(160deg,${colors[0]},${colors[1]})`;
  const mainIcon = moment === 'nuit' && !wet && !grey ? '🌙' : icon(n);

  $('now').innerHTML = `
    <div class="nowtop">
      <div>
        <small>${today ? 'Maintenant' : 'À midi'} à ${name}, ${new Date(day + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</small>
        <div class="temp">${mainIcon} ${f(at('temperature_2m', n), 1)}°</div>
        <b>${sky}</b><br>
        ${nextLight ? `<b>📷 ${nextLight}</b><br>` : ''}
        <small>${temps.length > 1 ? `Modèles : ${f(Math.min(...temps), 1)} à ${f(Math.max(...temps), 1)} °C` : 'Un seul modèle disponible'}</small>
      </div>

      <div class="facts">
        ${facts.map(x => `<p><span>${x[0]}</span><b>${x[1]}</b></p>`).join('')}
      </div>
    </div>

    ${light}
    <div class="strip">${strip}</div>`;

  $('now').classList.remove('hidden');

  const gust = Math.max(0, ...times.map((t, k) => t.startsWith(day) ? at('wind_gusts_10m', k) || 0 : 0));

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