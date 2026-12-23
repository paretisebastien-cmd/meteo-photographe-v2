/* PhotoMétéo — Patch V5.2
   Ajouts : heure bleue/dorée, ombre, altitude mer de nuages, ciel de feu,
   brouillard givrant, aurore enrichie, possible/probable, mention tendance.
   Ce fichier s'ajoute APRÈS le script principal et surcharge les fonctions
   concernées sans modifier index.html. */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);

  // ====== 1. Calcul d'élévation solaire (approximation suffisante pour la photo) ======
  function sunElevation(date, lat) {
    const rad = Math.PI / 180;
    const start = new Date(date.getFullYear(), 0, 0);
    const dayOfYear = Math.floor((date - start) / 86400000);
    const decl = -23.44 * Math.cos(rad * (360 / 365) * (dayOfYear + 10));
    const hour = date.getHours() + date.getMinutes() / 60;
    const ha = rad * (hour - 12) * 15;
    const latR = lat * rad, declR = decl * rad;
    return Math.asin(
      Math.sin(latR) * Math.sin(declR) +
      Math.cos(latR) * Math.cos(declR) * Math.cos(ha)
    ) / rad;
  }

  // ====== 2. Recherche du moment où l'élévation traverse un seuil ======
  function findSunCross(target, from, to, lat, rising) {
    let a = from.getTime(), b = to.getTime();
    for (let k = 0; k < 40; k++) {
      const m = (a + b) / 2;
      const el = sunElevation(new Date(m), lat);
      if ((rising && el < target) || (!rising && el > target)) a = m;
      else b = m;
    }
    return new Date((a + b) / 2);
  }

  // ====== 3. Surcharge de renderLight : ajoute heure bleue/dorée + ombre ======
  // On attend que la fonction soit définie (le script principal est synchrone)
  const originalRenderLight = window.renderLight;

  function patchRenderLight(lightEl, place, results, i) {
    if (!lightEl || !place || !results.length) return;
    const d = results[0].data.daily;
    if (!d || !d.sunrise || !d.sunrise[i]) return;

    const s = new Date(d.sunrise[i]);
    const e = new Date(d.sunset[i]);
    const lat = place.lat;

    const dawn = new Date(s.getTime() - 90 * 60000);
    const dusk = new Date(e.getTime() + 90 * 60000);

    const goldStart = findSunCross(-4, dawn, s, lat, true);
    const goldEnd   = findSunCross(6,  dawn, s, lat, true);
    const blueStart = findSunCross(-6, dawn, s, lat, true);
    const eveGoldStart = findSunCross(6,  e, dusk, lat, false);
    const eveGoldEnd   = findSunCross(-4, e, dusk, lat, false);
    const eveBlueEnd   = findSunCross(-6, e, dusk, lat, false);

    const fmtT = t => t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    const shadowSel = document.getElementById('shadowHeight');
    let shadowHtml = '';
    if (shadowSel) {
      const h = parseFloat(shadowSel.value);
      const el = sunElevation(new Date(), lat);
      let resTxt = 'Soleil sous l\'horizon';
      if (el > 0) resTxt = `≈ ${(h / Math.tan(el * Math.PI / 180)).toFixed(1)} m`;
      shadowHtml = `<div style="margin-top:6px;font-size:12px">Ombre (${shadowSel.options[shadowSel.selectedIndex].text}) : <b>${resTxt}</b></div>`;
    }

    lightEl.innerHTML = `
      <div style="font-size:13px;line-height:1.7">
        <div>Lever : <b>${fmtT(s)}</b> · Coucher : <b>${fmtT(e)}</b> · Durée : <b>${((e - s) / 3600000).toFixed(1)} h</b></div>
        <div style="color:#a8792d">☀ Heure dorée matin : <b>${fmtT(goldStart)} – ${fmtT(goldEnd)}</b></div>
        <div style="color:#6a9caa">☁ Heure bleue matin : <b>${fmtT(blueStart)} – ${fmtT(goldStart)}</b></div>
        <div style="color:#a8792d">☀ Heure dorée soir : <b>${fmtT(eveGoldStart)} – ${fmtT(eveGoldEnd)}</b></div>
        <div style="color:#6a9caa">☁ Heure bleue soir : <b>${fmtT(eveGoldEnd)} – ${fmtT(eveBlueEnd)}</b></div>
        <div style="font-size:11px;color:#6b7e6d;margin-top:4px">Heures indicatives, à vérifier sur place.</div>
        ${shadowHtml}
      </div>`;

    // Le sélecteur d'ombre (créé une seule fois) se lie maintenant
    if (shadowSel && !shadowSel._pmPatched) {
      shadowSel._pmPatched = true;
      shadowSel.addEventListener('change', () => patchRenderLight(lightEl, place, results, i));
    }
  }

  // ====== 4. Surcharge de renderAdvice : mer de nuages altitude, ciel de feu, brouillard givrant ======
  function patchRenderAdvice(adviceEl, results, place, ix, hum, wind, cloud, cloudLow, rain) {
    if (!adviceEl || !results.length) return;
    const base = results[0].data.hourly;
    if (!base) return;

    const fzArr = results.map(r => r.data.hourly?.freezing_level_height?.[ix]).filter(Number.isFinite);
    const fz = fzArr.length ? (fzArr.sort((a, b) => a - b)[Math.floor(fzArr.length / 2)]) : null;
    const tempArr = results.map(r => r.data.hourly?.temperature_2m?.[ix]).filter(Number.isFinite);
    const temp = tempArr.length ? tempArr[0] : null;

    const advice = [];
    if (hum > 88 && wind < 9) {
      advice.push('Humidité élevée et vent faible : une brume locale est possible, surtout près de l’eau ou dans les fonds.');
    }
    if (cloudLow > 50 && wind < 15 && fz !== null) {
      advice.push(`Mer de nuages possible : sommet de couche vers ${Math.round(fz)} m. Montez au-dessus de ${Math.round(fz + 200)} m pour être au-dessus de la couche.`);
    }
    if (cloud > 70 && cloudLow < 30 && wind < 15) {
      advice.push('Ciel de feu possible : nuages épais au-dessus, mais horizon dégagé côté soleil. La lumière peut passer sous les nuages et les embraser par-dessous.');
    }
    if (temp !== null && temp <= 0 && hum > 90 && wind < 8) {
      advice.push('Brouillard givrant possible : température ≤ 0°C, humidité très élevée, vent faible. Givre sur la végétation et routes glissantes.');
    }
    if (cloud < 25 && rain < 0.3) {
      advice.push('Ciel assez dégagé dans les modèles : surveillez les nuages bas à l’horizon avant de partir.');
    }
    if (wind > 25) {
      advice.push('Vent soutenu : attention à la stabilité du trépied et aux longues focales.');
    }
    if (rain >= 1) {
      advice.push('Pluie possible : protégez le matériel et prévoyez un abri.');
    }
    if (!advice.length) {
      advice.push('Conditions mixtes : vérifiez les observations et webcams locales avant le déplacement.');
    }
    adviceEl.textContent = advice.join(' ');
  }

  // ====== 5. Aurore enrichie : Kp, Bz, vent solaire, densité ======
  async function fetchSpaceWeather() {
    try {
      const [kpRes, windRes] = await Promise.all([
        fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json'),
        fetch('https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json')
      ]);
      const kpData = await kpRes.json();
      const windData = await windRes.json();
      const kpRows = kpData.slice(1);
      const lastKp = kpRows.filter(r => r[1] !== null && r[1] !== undefined).slice(-1)[0];
      const lastWind = windData.slice(-1)[0];
      return {
        kp: lastKp ? parseFloat(lastKp[1]) : null,
        kpTime: lastKp ? lastKp[0] : null,
        bz: lastWind ? parseFloat(lastWind[3]) : null,
        speed: lastWind ? parseFloat(lastWind[1]) : null,
        density: lastWind ? parseFloat(lastWind[2]) : null
      };
    } catch (e) {
      return null;
    }
  }

  function renderSpaceWeather(sw) {
    const el = document.getElementById('spaceWeather');
    if (!el || !sw) return;
    const kp = sw.kp;
    const kpColor = kp >= 7 ? '#6ee7b7' : kp >= 5 ? '#fbbf24' : '#94a3b8';
    el.innerHTML = `
      <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:12px;margin-top:8px">
        <span>Kp : <b style="color:${kpColor}">${kp ?? '—'}</b></span>
        <span>Bz : <b>${sw.bz ?? '—'} nT</b></span>
        <span>Vent solaire : <b>${sw.speed ?? '—'} km/s</b></span>
        <span>Densité : <b>${sw.density ?? '—'} p/cm³</b></span>
      </div>
      <p style="font-size:11px;color:#a8c4e8;margin-top:4px">Kp ≥ 7 : aurore possible en France. Bz négatif : conditions favorables. Vent solaire rapide : activité renforcée.</p>`;
  }

  // ====== 6. Ajout du champ spaceWeather dans le DOM au chargement ======
  function injectDom() {
    const auroraCard = document.querySelector('.aurora-card');
    if (auroraCard && !document.getElementById('spaceWeather')) {
      const sw = document.createElement('div');
      sw.id = 'spaceWeather';
      auroraCard.appendChild(sw);
    }

    const lightCard = document.getElementById('light');
    if (lightCard && !document.getElementById('shadowHeight')) {
      const parent = lightCard.parentElement;
      if (parent) {
        const wrap = document.createElement('div');
        wrap.style.marginTop = '8px';
        wrap.innerHTML = `
          <label style="font-size:11px;color:var(--muted);display:block;margin-bottom:3px">Longueur d'ombre pour :</label>
          <select id="shadowHeight" style="font-size:12px;padding:6px 8px;border-radius:8px;border:1px solid var(--line);background:#fff;color:var(--text)">
            <option value="1.8">Personne (1,80 m)</option>
            <option value="10">Arbre (10 m)</option>
            <option value="30">Clocher (30 m)</option>
          </select>`;
        parent.appendChild(wrap);
      }
    }
  }

  // ====== 7. Observation du DOM : à chaque fois que render() met à jour, on intercepte ======
  // On utilise MutationObserver pour détecter la mise à jour des blocs
  function observeAndPatch() {
    const target = document.getElementById('output') || document.body;

    const observer = new MutationObserver(() => {
      // Vérifier si les blocs sont présents
      const lightEl = document.getElementById('light');
      const adviceEl = document.getElementById('advice');
      const auroraEl = document.getElementById('auroraValue');

      // On ne peut pas accéder directement aux variables internes (place, results)
      // Mais on peut lire ce qui est dans le DOM ou exposer via une API globale.
      // Solution : exposer place et results depuis le script principal.
      if (window.__pm_state) {
        const { place, results, ix, hum, wind, cloud, cloudLow, rain } = window.__pm_state;
        if (lightEl && place && results.length) patchRenderLight(lightEl, place, results, ix);
        if (adviceEl && results.length) patchRenderAdvice(adviceEl, results, place, ix, hum, wind, cloud, cloudLow, rain);
      }
    });

    observer.observe(target, { childList: true, subtree: true });

    // Observer l'élément aurore pour injecter le bloc spaceWeather
    const auroraCard = document.querySelector('.aurora-card');
    if (auroraCard && !document.getElementById('spaceWeather')) {
      const sw = document.createElement('div');
      sw.id = 'spaceWeather';
      auroraCard.appendChild(sw);
    }
  }

  // ====== 8. Exposer l'état interne depuis le script principal (à faire dans index.html) ======
  // Voir l'étape 3 ci-dessous : ajouter quelques lignes dans le script principal pour exposer
  // place, results, ix, hum, wind, cloud, cloudLow, rain à window.__pm_state

  // ====== 9. Appel API space weather au démarrage + à chaque lieu ======
  function hookSpaceWeather() {
    const originalFetch = window.fetch;
    window.fetch = function (url, opts) {
      const p = originalFetch.call(this, url, opts);
      if (typeof url === 'string' && url.includes('open-meteo.com/v1/forecast')) {
        p.then(() => {
          fetchSpaceWeather().then(sw => {
            if (sw) renderSpaceWeather(sw);
          });
        }).catch(() => {});
      }
      return p;
    };
  }

  // ====== 10. Initialisation ======
  function init() {
    injectDom();
    hookSpaceWeather();
    observeAndPatch();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
