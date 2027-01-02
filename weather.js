// Appels API et calculs météo
window.PM_WEATHER = (() => {
  const C = window.PM_CONFIG;

  async function fetchModel(model, lat, lon) {
    const params = new URLSearchParams({
      latitude: lat,
      longitude: lon,
      models: model.id,
      timezone: 'auto',
      forecast_days: C.FORECAST_DAYS,
      hourly: C.HOURLY_VARS,
      daily: C.DAILY_VARS
    });

    const r = await fetch(C.OPEN_METEO + '?' + params);
    if (!r.ok) throw Error('HTTP ' + r.status);

    const d = await r.json();

    if (!d.daily?.time?.length || !d.hourly?.time?.length) {
      throw Error('Données incomplètes');
    }

    return { model, data: d };
  }

  async function fetchAllModels(lat, lon) {
    const settled = await Promise.allSettled(
      C.MODELS.map(m => fetchModel(m, lat, lon))
    );

    return settled
      .filter(x => x.status === 'fulfilled')
      .map(x => x.value);
  }

  // ===== Pluie au quart d'heure (2 prochaines heures) =====
  async function fetchNowcast(lat, lon) {
    const params = new URLSearchParams({
      latitude: lat,
      longitude: lon,
      timezone: 'auto',
      minutely_15: 'precipitation',
      forecast_minutely_15: 9
    });
    const r = await fetch(C.OPEN_METEO + '?' + params);
    if (!r.ok) throw Error('HTTP ' + r.status);
    return (await r.json()).minutely_15;
  }

  // ===== Aurores boréales (interpolation bilinéaire sur la grille NOAA) =====
  async function fetchAurora(lat, lon) {
    try {
      const r = await fetch(C.OVATION);
      if (!r.ok) throw Error('HTTP ' + r.status);

      const d = await r.json();

      if (!Array.isArray(d?.coordinates) || !d.coordinates.length) {
        console.warn('[PhotoMétéo] OVATION : coordinates vide ou absent', d);
        return null;
      }

      // Indexation par (lat, lon) pour interpolation
      const grid = new Map();
      for (const row of d.coordinates) {
        const [plon, plat, prob] = row;
        if (!Number.isFinite(plon) || !Number.isFinite(plat) || !Number.isFinite(prob)) continue;
        grid.set(plat + '|' + plon, prob);
      }

      const latF = Math.floor(lat), lonF = Math.floor(lon);
      const latC = latF + 1, lonC = lonF + 1;

      const p00 = grid.get(latF + '|' + lonF);
      const p01 = grid.get(latF + '|' + lonC);
      const p10 = grid.get(latC + '|' + lonF);
      const p11 = grid.get(latC + '|' + lonC);

      // Si les 4 coins existent, interpolation bilinéaire
      if ([p00, p01, p10, p11].every(Number.isFinite)) {
        const fx = lon - lonF;
        const fy = lat - latF;
        const top = p00 * (1 - fx) + p01 * fx;
        const bot = p10 * (1 - fx) + p11 * fx;
        return Math.round(top * (1 - fy) + bot * fy);
      }

      // Sinon, point de grille le plus proche avec seuil de distance
      let best = null;
      let bestDist = Infinity;

      for (const [key, prob] of grid) {
        const [plat, plon] = key.split('|').map(Number);
        const dist = Math.hypot(plat - lat, plon - lon);
        if (dist < bestDist) {
          bestDist = dist;
          best = prob;
        }
      }

      if (best === null) {
        console.warn('[PhotoMétéo] OVATION : aucun point exploitable');
        return null;
      }

      if (bestDist > 15) {
        console.warn('[PhotoMétéo] OVATION : point le plus proche à ' + bestDist.toFixed(1) + '° — valeur non fiable');
        return null;
      }

      return Math.round(best);
    } catch (e) {
      console.warn('Données aurores indisponibles :', e);
      return null;
    }
  }

  // ===== Météo spatiale =====
  async function fetchSpaceWeather() {
    const get = async url => {
      try {
        const r = await fetch(url);
        return r.ok ? await r.json() : [];
      } catch (e) {
        return [];
      }
    };

    const [kpData, windData, magData] = await Promise.all([
      get(C.KP_FORECAST),
      get(C.SOLAR_WIND),
      get(C.SOLAR_MAG)
    ]);

    const num = v =>
      v !== null &&
      v !== undefined &&
      v !== '' &&
      Number(v) > -9999
        ? Number(v)
        : null;

    const latest = (rows, key) => {
      const ok = rows
        .filter(r => num(r[key]) !== null)
        .sort((a, b) =>
          String(b.time_tag).localeCompare(String(a.time_tag))
        );

      return num((ok.find(r => r.active) || ok[0])?.[key]);
    };

    const kpRows = kpData
      .map(r =>
        Array.isArray(r)
          ? { time_tag: r[0], Kp: r[1] }
          : { ...r, Kp: r.Kp ?? r.kp }
      )
      .filter(r => r.time_tag !== 'time_tag');

    return {
      kp: latest(kpRows, 'Kp'),
      bz: latest(magData, 'bz_gsm'),
      speed: latest(windData, 'proton_speed'),
      density: latest(windData, 'proton_density')
    };
  }

  // ===== Profil vertical pour la mer de nuages =====

  const LEVELS = [
    1000, 975, 950, 925, 900, 875, 850,
    825, 800, 775, 750, 725, 700
  ];

  async function fetchProfile(lat, lon) {
    try {
      const vars = [
        'wind_speed_10m',
        'relative_humidity_2m',
        'temperature_2m',
        'dew_point_2m',
        'visibility'
      ];

      LEVELS.forEach(p => {
        vars.push(`cloud_cover_${p}hPa`);
        vars.push(`geopotential_height_${p}hPa`);
      });

      const params = new URLSearchParams({
        latitude: lat,
        longitude: lon,
        models: 'meteofrance_seamless',
        timezone: 'auto',
        forecast_days: C.FORECAST_DAYS,
        hourly: vars.join(',')
      });

      const r = await fetch(C.OPEN_METEO + '?' + params);

      if (!r.ok) {
        console.warn(
          'Profil vertical indisponible : HTTP',
          r.status
        );
        return null;
      }

      const d = await r.json();
      const hourly = d.hourly || {};

      const availableLevels = LEVELS.filter(p =>
        Array.isArray(hourly[`cloud_cover_${p}hPa`]) &&
        Array.isArray(hourly[`geopotential_height_${p}hPa`])
      );

      const diagnostic = {
        elevation: d.elevation,
        requestedLevels: LEVELS,
        availableLevels,
        variables: Object.keys(hourly),
        sample: Object.fromEntries(
          Object.entries(hourly)
            .filter(([key]) =>
              key.includes('cloud_cover_') ||
              key.includes('geopotential_height_')
            )
            .map(([key, values]) => [
              key,
              values?.slice(0, 5)
            ])
        )
      };

      console.log(
        'Profil vertical Météo-France :',
        diagnostic
      );

      window.PM_PROFILE_DIAGNOSTIC = diagnostic;

      return {
        levels: availableLevels,
        requestedLevels: LEVELS,
        hourly,
        elevation: d.elevation,
        availableLevels,
        timezone: d.timezone
      };

    } catch (e) {
      console.error(
        'Erreur lors de la récupération du profil vertical :',
        e
      );

      return null;
    }
  }

  // ===== Géolocalisation par recherche =====
  async function geocode(q) {
    const u =
      C.GEOCODING +
      '?name=' + encodeURIComponent(q) +
      '&count=7&language=fr&format=json';

    const r = await fetch(u);

    if (!r.ok) {
      throw Error('Recherche indisponible');
    }

    return (await r.json()).results || [];
  }

  // ===== Géocodage inversé =====
  async function reverseGeocode(lat, lon) {
    try {
      const u =
        `https://nominatim.openstreetmap.org/reverse` +
        `?format=jsonv2&lat=${lat}&lon=${lon}` +
        `&zoom=10&addressdetails=1&accept-language=fr`;

      const r = await fetch(u, {
        headers: {
          'Accept': 'application/json'
        }
      });

      if (!r.ok) return null;

      const d = await r.json();
      const a = d.address || {};

      return (
        a.village ||
        a.town ||
        a.city ||
        a.municipality ||
        a.hamlet ||
        a.county ||
        null
      );

    } catch (e) {
      return null;
    }
  }

  // ===== Pollution lumineuse =====
  async function fetchLightPollution(lat, lon) {
    if (
      !C.LIGHT_POLLUTION_KEY ||
      C.LIGHT_POLLUTION_KEY === 'VOTRE_CLE_ICI'
    ) {
      return null;
    }

    try {
      const url =
        `${C.LIGHT_POLLUTION}` +
        `?ql=${C.LIGHT_POLLUTION_LAYER}` +
        `&qt=point_t` +
        `&qd=${lon},${lat}` +
        `&key=${C.LIGHT_POLLUTION_KEY}`;

      const r = await fetch(url);

      if (!r.ok) return null;

      const text = await r.text();

      const parts = text
        .trim()
        .split(';')
        .map(Number)
        .filter(Number.isFinite);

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

      return {
        radiance,
        bortle
      };

    } catch (e) {
      console.warn('Pollution lumineuse indisponible :', e);
      return null;
    }
  }

  // ===== Calculs statistiques =====

  const med = a => {
    const b = a
      .filter(Number.isFinite)
      .sort((x, y) => x - y);

    if (!b.length) return null;

    const m = Math.floor(b.length / 2);

    return b.length % 2
      ? b[m]
      : (b[m - 1] + b[m]) / 2;
  };

  const spread = a => {
    const b = a.filter(Number.isFinite);

    return b.length > 1
      ? Math.max(...b) - Math.min(...b)
      : null;
  };

  const fmt = (v, n = 0) =>
    Number.isFinite(v)
      ? v.toFixed(n)
      : '—';

  // ===== Fonctions accessibles aux autres fichiers =====
  return {
    fetchModel,
    fetchAllModels,
    fetchNowcast,
    fetchProfile,
    fetchAurora,
    fetchSpaceWeather,
    geocode,
    reverseGeocode,
    fetchLightPollution,
    med,
    spread,
    fmt
  };

})();
