
# PhotoMétéo V5 — édition verte + aurore

Cette version conserve le fonctionnement météo de la V4 et adopte une identité visuelle nature :
- fond clair vert sauge, cartes blanches et accents vert forêt ;
- contraste renforcé pour les boutons, chiffres et états ;
- affichage responsive conservé pour téléphone et ordinateur.

## Nouveauté V5.1 — probabilité d'aurore

Une carte « Probabilité d'aurore » a été ajoutée dans le hero, à droite du photocard.
Elle interroge l'API publique NOAA SWPC OVATION (`ovation_aurora_latest.json`) et affiche
la probabilité de visibilité au zénith pour le point choisi. Un signal « Aurore possible »
est également ajouté dans les chips du photocard lorsque la probabilité dépasse 10 %.

**Limites** : la prévision d'aurore OVATION est un nowcast fiable à environ 30 minutes.
Une probabilité faible n'exclut pas une aurore à l'horizon nord. Les prévisions à 1-3 jours
ne donnent qu'une tendance.

## Utilisation

Ouvrir `index.html` dans un navigateur. Pour la géolocalisation, utiliser un site servi en HTTPS
(par exemple GitHub Pages) et autoriser la localisation.

## Sources de données

- Prévisions météo multi-modèles : Open-Meteo (gratuit, sans clé)
- Probabilité d'aurore : NOAA SWPC OVATION (gratuit, sans clé)
- Carte : OpenStreetMap / Leaflet

## Limites fonctionnelles

Les données viennent des modèles accessibles via Open-Meteo. Les indicateurs photo restent
indicatifs et ne sont pas une probabilité de réussite. Radar temps réel, nowcasting, vigilances
officielles et validation statistique historique ne sont pas intégrés.

## Nouveauté — base/sommet des nuages et brouillard à l'altitude du spot

Un panneau « Couche nuageuse & brouillard » compare désormais :
- l'altitude du terrain fournie par le modèle ;
- la base et le sommet approximatifs de la couche nuageuse basse ;
- la visibilité et l'humidité près du sol pour qualifier un brouillard probable ou une brume possible.

Le verdict indique si le point est vraisemblablement sous, dans ou au-dessus de la couche.

**Limite importante :** les altitudes sont estimées à partir des niveaux de pression espacés du modèle Météo-France. Ce ne sont ni une observation directe ni une mesure précise de la base du brouillard. Le brouillard local peut varier fortement selon les vallées, pentes et inversions thermiques. La visibilité modélisée et l'humidité servent d'indice complémentaire.
