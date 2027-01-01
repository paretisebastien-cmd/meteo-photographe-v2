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

  // Aucune couche nuageuse nette détectée
  if (start < 0) {
    let status;
    let color;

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

  // ===== Verdict orienté « ce que vous voyez » =====
  let verdict, color, detail;

  const inLayer = ground >= first.z && ground <= last.z;

  if (inLayer) {
    // Vous êtes dans la tranche nuageuse
    verdict = 'Vous êtes dans la couche : brouillard ou nuages autour de vous';
    color = '#a8792d';
    detail = 'Visibilité probablement réduite, ciel bouché, peu ou pas de vue sur le paysage.';
  } else if (baseLow !== null && ground < baseLow) {
    // Sous la couche
    const d = Math.round(baseLow - ground);
    verdict = `Vous êtes sous la couche : ciel nuageux au-dessus de vous (base ≈ ${d} m plus haut)`;
    color = '#6a9caa';
    detail = 'Le plafond nuageux vous surplombe : lumière diffuse, pas de vue sur les sommets.';
  } else if (topHigh !== null && ground > topHigh) {
    // Au-dessus de la couche
    const d = Math.round(ground - topHigh);
    verdict = `Vous êtes au-dessus de la couche : mer de nuages possible en contrebas (sommet ≈ ${d} m plus bas)`;
    color = '#397b50';
    detail = 'Ciel dégagé au-dessus de vous, vue plongeante sur la mer de nuages si le relief le permet.';
  } else {
    verdict = 'Position par rapport à la couche indéterminée : limite verticale insuffisamment résolue';
    color = '#a8792d';
    detail = 'Les niveaux de pression disponibles ne permettent pas de trancher.';
  }

  // Brouillard / brume au sol prioritaires sur le verdict générique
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
