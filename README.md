# PhotoMétéo Multi-modèles

Application web statique pour préparer des sorties de photographie nature.

## Publication gratuite sur GitHub Pages
1. Créez un dépôt GitHub public.
2. Décompressez l'archive et placez `index.html` à la racine du dépôt.
3. Dans Settings → Pages, sélectionnez Deploy from a branch, `main`, `/ (root)`.
4. Ouvrez l'URL GitHub Pages fournie par GitHub.

## Données
Six flux Open-Meteo : ECMWF IFS, ECMWF AIFS, NOAA GFS, DWD ICON, Météo-France et JMA. Les médianes constituent le consensus présenté. Les cartes utilisent Leaflet et OpenStreetMap.

## Limites
Ce projet est indépendant et n'est pas une copie officielle du site de Gil Gautier. Six flux ne sont pas six centres indépendants : IFS et AIFS viennent d'ECMWF. L'indice photo et le signal de brume sont heuristiques, non validés par comparaison à des observations. Cette version ne comprend pas de radar temps réel, nowcasting à 15 minutes, vigilances officielles, historique de vérification, prévision fiable de givre/mer de nuages/aurores ou calcul de Voie lactée. Vérifiez les bulletins officiels avant toute sortie. Conditions Open-Meteo : https://open-meteo.com/en/terms


## Choisir sa position ou une destination
Au lancement, l'application demande l'autorisation GPS et tente d'afficher la météo du lieu où vous êtes. Le bouton « Ma position GPS » relance cette détection à tout moment. Pour préparer un voyage, saisissez une ville ou une destination dans le champ de recherche puis cliquez sur « Analyser cette destination ». La géolocalisation nécessite généralement que le site soit servi en HTTPS, ce qui est le cas de GitHub Pages.
