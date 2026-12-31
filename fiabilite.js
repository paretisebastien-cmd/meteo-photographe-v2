// Affiche resultats.json (produit par verif_meteo.py) dans le panneau « Fiabilité ».
(async () => {
  const zone = document.getElementById('fiabilite');
  try {
    const rep = await fetch('resultats.json', { cache: 'no-cache' });
    if (!rep.ok) return;
    const d = await rep.json();
    if (d.methode !== 'mediane') return; // autre calcul que celui de l'application
    const r = d.resultats.multi;
    const fr = x => Number(x).toLocaleString('fr-FR');
    const jour = s => new Date(s + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    zone.innerHTML = `<p>Prévisions de la veille comparées aux mesures de ${d.stations.length} stations Météo-France, du ${jour(d.du)} au ${jour(d.au)}.</p>
      <p>🌧️ Pluie ou pas : juste dans <b>${fr(r.pluie_justes_pct)} %</b> des cas (${fr(r.toujours_sec_pct)} % en annonçant toujours « sec »).</p>
      <p>☔ Jours de pluie annoncés : <b>${fr(r.pluies_annoncees_pct)} %</b> · fausses alertes : ${fr(r.fausses_alertes_pct)} % des annonces.</p>
      <p>🌡️ Température : <b>${fr(r.temp_erreur_moyenne)} °C</b> d'écart moyen · plus de 3 °C d'écart : ${fr(r.temp_rates_3deg_pct)} % du temps.</p>`;
  } catch (e) { /* le message « Résultats à venir » reste affiché */ }
})();
