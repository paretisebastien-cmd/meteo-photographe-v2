# PhotoMétéo — version 4

Application web statique, responsive, en français, pensée pour préparer des sorties photo nature.

## Démarrage
- Ouvrir `index.html` dans un navigateur moderne.
- Pour la géolocalisation GPS, publier le dossier sur un hébergement HTTPS (GitHub Pages convient).
- Rechercher une ville ou un village, choisir un résultat, ou utiliser « Ma position ».
- Cliquer sur la carte ou déplacer le repère pour analyser un spot précis.
- Enregistrer des lieux favoris (stockés localement dans le navigateur).

## Données et modèles
L'application interroge séparément les flux Open-Meteo configurés :
ECMWF IFS, ECMWF AIFS, NOAA GFS, DWD ICON, Météo-France et JMA.
Les modèles peuvent être indisponibles selon le lieu ou la période. Les erreurs sont affichées et les valeurs manquantes ne sont pas remplacées par des estimations inventées.
IFS et AIFS appartiennent au même centre ECMWF ; ils ne constituent pas deux centres indépendants. UKMO n'est pas intégré dans cette version.

## Limites honnêtes
- L'indice météo simplifié est un indicateur exploratoire, pas une probabilité de réussite photographique.
- Les signaux de brume sont des indices très approximatifs.
- Le radar temps réel, le nowcasting, les vigilances officielles, la validation historique, les calculs détaillés d'heures dorées/bleues, la lune, les aurores et la Voie lactée ne sont pas encore intégrés.
- Les favoris sont locaux à l'appareil et au navigateur ; aucune synchronisation cloud.
- Le prototype dépend d'Open-Meteo et de services tiers (géocodage, tuiles OpenStreetMap, Leaflet).

## Publication GitHub Pages
1. Créer un dépôt GitHub.
2. Ajouter `index.html` et `README.md` à la racine.
3. Dans Settings → Pages, choisir la branche et le dossier `/root`.
4. Attendre la publication HTTPS. Le GPS nécessite un contexte sécurisé.

## Confidentialité
Aucun compte n'est créé et aucune donnée personnelle n'est envoyée à un serveur applicatif de ce projet. Les coordonnées sont envoyées aux services météo et cartographiques nécessaires à l'affichage. Les favoris restent dans le stockage local du navigateur.
