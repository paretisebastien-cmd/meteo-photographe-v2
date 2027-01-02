// Relevé de terrain : observations comparées aux prévisions, conservées sur l'appareil
window.PM_RELEVE = (() => {
  const KEY = 'pm_releves';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fr = x => Number.isFinite(x) ? x.toFixed(1).replace('.', ',') : '—';
  let place = null, results = [];

  const read = () => {
    try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  };
  const write = a => {
    try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, 100))); return true; }
    catch (e) { return false; }
  };
  const sky = c => c < 25 ? 'dégagé' : c <= 65 ? 'partiel' : 'couvert';
  const status = (text, color) => { $('obsStatus').textContent = text; $('obsStatus').style.color = color; };

  function forecast() {
    const times = results[0].data.hourly.time;
    const n = window.PM_UI.nearestHourIndex(times, new Date());
    const at = k => window.PM_UI.medOf(results.map(r => r.data.hourly?.[k]?.[n]));
    return { temp: at('temperature_2m'), rain: at('precipitation'), cloud: at('cloud_cover') };
  }

  function compare(x) {
    const out = [];
    if (Number.isFinite(x.prev.rain)) {
      const wet = x.temps === 'Pluie' || x.temps === 'Neige';
      out.push(`${wet === (x.prev.rain >= 0.1) ? '✅' : '❌'} pluie (prévu ${fr(x.prev.rain)} mm)`);
    }
    if (Number.isFinite(x.prev.cloud)) out.push(`${sky(x.prev.cloud) === x.ciel ? '✅' : '❌'} ciel (prévu ${sky(x.prev.cloud)})`);
    if (Number.isFinite(x.temp) && Number.isFinite(x.prev.temp)) out.push(`écart ${fr(x.temp - x.prev.temp)} °C`);
    return out.join(' · ');
  }

  function render() {
    const list = read();
    $('obsList').innerHTML = list.slice(0, 10).map((x, k) => `<div class="obsitem">
      <div><b>${new Date(x.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · ${esc(x.lieu)}</b><br>
      Observé : ${esc(x.temps)}, ciel ${esc(x.ciel)}${Number.isFinite(x.temp) ? ', ' + fr(x.temp) + ' °C' : ''}${x.note ? ' · ' + esc(x.note) : ''}<br>
      <small>${compare(x)}</small></div>
      <button type="button" class="quiet" data-del="${k}" aria-label="Supprimer ce relevé">×</button></div>`).join('');
    [...$('obsList').querySelectorAll('[data-del]')].forEach(b => b.onclick = () => {
      if (b.textContent === '×') { b.textContent = 'Supprimer ?'; return; }
      const a = read(); a.splice(+b.dataset.del, 1); write(a); render();
    });
  }

  $('obsForm').addEventListener('submit', e => {
    e.preventDefault();
    if (!place || !results.length) { status('Attendez le chargement des prévisions.', '#a8792d'); return; }
    const t = $('obsTemp').value.trim().replace(',', '.');
    const a = read();
    a.unshift({
      date: new Date().toISOString(), lieu: place.name, lat: place.lat, lon: place.lon,
      temps: $('obsTemps').value, ciel: $('obsCiel').value,
      temp: t === '' ? null : Number(t), note: $('obsNote').value.trim().slice(0, 200),
      prev: forecast()
    });
    if (!write(a)) { status('Enregistrement impossible sur cet appareil.', '#c4453d'); return; }
    $('obsTemp').value = ''; $('obsNote').value = '';
    status('✓ Relevé enregistré sur cet appareil', '#397b50');
    render();
  });

  render();
  return { setContext(p, r) { place = p; results = r; } };
})();
