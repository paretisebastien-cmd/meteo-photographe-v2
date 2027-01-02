// Sections repliables (touchez le titre) et menu des rubriques
(() => {
  const KEY = 'pm_folds';
  const panels = [...document.querySelectorAll('section.panel')];
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* choix non mémorisés */ }
  const id = p => p.id || 'p' + panels.indexOf(p);

  function fold(p, closed, keep = true) {
    p.classList.toggle('folded', closed);
    if (keep) {
      saved[id(p)] = closed;
      try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* ignoré */ }
    }
    // Redessine la carte et le graphique, invisibles tant que la section est repliée
    if (!closed) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  // Par défaut, seule la pluie des 2 heures et les sections sans titre restent ouvertes
  panels.forEach(p => {
    p.classList.add('foldable');
    p.classList.toggle('folded', saved[id(p)] ?? (p.id !== 'nowcast' && !p.querySelector('#days')));
  });
  document.addEventListener('click', e => {
    const h = e.target.closest('section.panel h2');
    if (h) { const p = h.closest('section.panel'); fold(p, !p.classList.contains('folded')); }
  });

  // Les raccourcis du haut de page ouvrent aussi la section visée
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    const t = a && document.getElementById(a.getAttribute('href').slice(1));
    if (t) [t.closest('section.panel'), ...t.querySelectorAll('section.panel')].forEach(p => p && fold(p, false, false));
  });

  const menu = document.createElement('div');
  menu.className = 'navmenu';
  menu.innerHTML = '<div class="navlist" hidden></div><button type="button" class="navbtn" aria-label="Menu des rubriques">☰</button>';
  document.body.appendChild(menu);
  const list = menu.firstChild;
  const item = (text, action) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.onclick = () => { list.hidden = true; action(); };
    list.appendChild(b);
  };
  menu.lastChild.onclick = () => {
    list.hidden = !list.hidden;
    if (list.hidden) return;
    list.innerHTML = '';
    item('▲ Haut de page', () => scrollTo({ top: 0, behavior: 'smooth' }));
    item('Tout réduire', () => panels.forEach(p => p.querySelector('h2') && fold(p, true)));
    item('Tout ouvrir', () => panels.forEach(p => fold(p, false)));
    document.querySelectorAll('section.panel h2, #days').forEach(h => {
      const p = h.closest('section.panel');
      if (!h.closest('section').getClientRects().length) return;
      item(h.id === 'days' ? '📅 Jour par jour' : h.textContent.trim(), () => {
        if (p) fold(p, false);
        (p || h).scrollIntoView({ behavior: 'smooth' });
      });
    });
  };
})();
