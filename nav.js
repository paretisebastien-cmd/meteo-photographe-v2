// Navigation : accueil à tuiles, un sujet par écran, barre en bas
(() => {
  const $ = id => document.getElementById(id);
  const q = s => document.querySelector(s);
  const panel = id => $(id)?.closest('section.panel');

  // Écran(s) où chaque bloc apparaît
  const put = (el, views) => { if (el) el.dataset.view = views; };
  put(q('.search-panel'), 'accueil'); put($('status'), 'accueil'); put($('gust'), 'accueil jours');
  put($('favorites'), 'accueil favoris'); put($('nowcast'), 'pluie'); put($('now'), 'jours');
  put($('forecast-section'), 'jours'); put(panel('hourTabs'), 'jours');
  put(q('#light-section > section'), 'lumiere'); put(q('.aurora-card'), 'lumiere'); put($('night-section'), 'lumiere');
  put($('ambiance-section') || panel('ambiance'), 'occasions'); put(panel('advice'), 'occasions'); put($('cloudLayerPanel'), 'occasions');
  put(panel('ventAffut'), 'affut'); put($('releve'), 'releve');
  put($('map-section'), 'carte'); put(panel('webcamLink'), 'carte');
  put(panel('favAmbiance'), 'favoris');
  ['chartModels', 'chart', 'models', 'fiabilite', 'score'].forEach(i => put(panel(i), 'plus'));
  put(q('#light-section + .grid2 > section'), 'plus');
  put(q('main > .alert:not(#gust)'), 'plus'); put(q('.foot'), 'plus');

  const TILES = [['pluie', '🌧️', 'Pluie', 'Les 2 prochaines heures'], ['jours', '📅', '16 jours', 'Et heure par heure'],
    ['lumiere', '🌅', 'Lumière et nuit', 'Dorée, bleue, lune'], ['occasions', '📷', 'Occasions', 'Ambiance et brouillard'],
    ['affut', '🦌', 'Affût', 'Vent et placement'], ['releve', '📝', 'Relevé', 'Mes observations']];
  const NAMES = { pluie: 'Pluie', jours: 'Jour par jour', lumiere: 'Lumière et nuit', occasions: 'Occasions photo', affut: 'Affût', releve: 'Relevé de terrain', carte: 'Carte', favoris: 'Favoris', plus: 'Détails avancés' };

  const main = q('main');
  const home = document.createElement('div');
  home.dataset.view = 'accueil';
  home.innerHTML = `<div class="homehero"><div id="heroText">Choisissez un lieu</div></div>
    <div class="tiles">${TILES.map(t => `<a href="#v-${t[0]}"><span>${t[1]}</span><b>${t[2]}</b><small>${t[3]}</small></a>`).join('')}</div>
    <a class="morelink" href="#v-plus">Détails avancés : les 6 modèles, fiabilité ›</a>`;
  main.prepend(home);
  const title = document.createElement('div');
  title.className = 'viewtitle';
  main.prepend(title);
  const bar = document.createElement('nav');
  bar.className = 'tabbar';
  bar.innerHTML = [['accueil', '🏠', 'Accueil'], ['jours', '📅', 'Jours'], ['carte', '🗺️', 'Carte'], ['favoris', '⭐', 'Favoris']]
    .map(t => `<a href="#v-${t[0]}" data-tab="${t[0]}"><span>${t[1]}</span>${t[2]}</a>`).join('');
  document.body.appendChild(bar);

  function show() {
    const view = location.hash.startsWith('#v-') ? location.hash.slice(3) : 'accueil';
    document.querySelectorAll('[data-view]').forEach(e => e.classList.toggle('off', !e.dataset.view.split(' ').includes(view)));
    title.innerHTML = view === 'accueil' ? '' : `<a href="#v-accueil">‹ Accueil</a><b>${NAMES[view] || ''}</b>`;
    bar.querySelectorAll('a').forEach(a => a.classList.toggle('active', a.dataset.tab === view));
    scrollTo(0, 0);
    // La carte et les graphiques se redessinent une fois visibles
    requestAnimationFrame(() => {
      const map = view === 'carte' && window.PM_APP?.map();
      if (map) { const c = map.getCenter(), z = map.getZoom(); map.invalidateSize({ pan: false }); map.setView(c, z, { animate: false }); }
      window.dispatchEvent(new Event('resize'));
    });
  }
  addEventListener('hashchange', show);
  $('zoneBtn')?.addEventListener('click', () => { if ($('zoneBtn').textContent === 'Masquer la zone') location.hash = 'v-carte'; });
  $('favorites').addEventListener('click', e => { if (e.target.closest('[data-fav]')) location.hash = 'v-accueil'; });

  // Photo d'accueil : reprend le bloc « Maintenant »
  new MutationObserver(() => {
    const now = $('now'), temp = now.querySelector('.temp');
    if (!temp) return;
    const lines = [...now.querySelectorAll('.nowtop b')].slice(0, 3).filter(b => !b.closest('.facts'));
    $('heroText').innerHTML = `<small>${now.querySelector('small').innerHTML}</small><div>${temp.innerHTML}</div>${lines.map(b => `<p>${b.innerHTML}</p>`).join('')}`;
  }).observe($('now'), { childList: true });

  document.body.classList.remove('mode-simple');
  document.body.classList.add('app');
  show();
})();
