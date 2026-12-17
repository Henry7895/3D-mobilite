# IDF LIVE 3D (version GitHub Pages)
Carte 3D des transports d'Île-de-France. Rien à installer : GitHub prépare les horaires et publie le site.

## Mise en ligne (depuis le navigateur)
1. Sur github.com : **New repository**, nom `idf-live-3d`, **Public**, puis **Create repository**.
2. **uploading an existing file** : glissez le *contenu* du dossier décompressé (dossiers compris), puis **Commit changes**.
3. **Settings > Pages > Source : GitHub Actions**.
4. **Add file > Create new file**, nom `.github/workflows/site.yml`, collez le contenu du fichier `site.yml`, puis **Commit changes**.
   (Si ce fichier a déjà été envoyé à l'étape 2 : onglet **Actions > Publier le site > Run workflow**.)
5. Onglet **Actions** : attendez la coche verte. L'adresse s'affiche dans **Settings > Pages**.

Les horaires sont rafraîchis chaque nuit. GitHub peut suspendre cette tâche programmée après une longue inactivité du dépôt : relancez-la depuis **Actions**.

## Mettre à jour un dépôt existant
**Add file > Upload files**, glissez le contenu du nouveau dossier, **Commit changes**. Le site se reconstruit seul.

## Villes
Paris (Île-de-France), Tours, Toulouse, Bordeaux, Nantes, Strasbourg, Boston, Helsinki, Montréal : liste dans `cities.json`.
Une ville dont la source est en panne est ignorée (avertissement dans l'onglet Actions), les autres sont publiées.
Pour en ajouter une : une ligne avec l'adresse de son GTFS, son fuseau et sa licence.

## Sur téléphone
Ouvrez l'adresse, puis « Sur l'écran d'accueil » dans le menu du navigateur.

## Info trafic (Paris)
1. Créez une clé gratuite sur https://prim.iledefrance-mobilites.fr
2. Dépôt **Settings > Secrets and variables > Actions > New repository secret** : nom `PRIM_API_KEY`, valeur : la clé.
3. **Actions > Info trafic > Run workflow**. Relevé ensuite environ toutes les 15 minutes (GitHub peut retarder).

La durée des arrêts en station est illustrative.

## Limites
- Positions **théoriques** calculées d'après les horaires. Aucun GPS, pas de temps réel.
- Pas de widget ni d'affichage sur l'écran verrouillé : cela demande une application native.
- Recherche d'adresses : villes françaises uniquement (IGN). Ailleurs, recherche d'arrêts.
- Vérifiez la licence de chaque réseau avant de diffuser largement le site.

## Non vérifié
Testé avec un réseau fictif. Les sources réelles de chaque ville, les fonds de carte et les performances
avec tous les bus sur téléphone restent à vérifier. Les adresses Helsinki et Montréal n'ont pas été confirmées.

## Version 4
- **Installer l'application** : Réglages → Installer (Android/Chrome), ou Safari → Partager → « Sur l'écran d'accueil » (iPhone).
- **Suivi** : « Démarrer » (itinéraire) ou « Suivre » (véhicule) crée une notification. « Afficher sur l'écran verrouillé » affiche une carte de lecteur multimédia (elle coupe la musique en cours).
- Limites : pas de widget ni de Dynamic Island (réservés aux apps natives). Sans serveur d'envoi, la notification peut cesser de se mettre à jour écran verrouillé. Toutes les heures sont les horaires prévus.
- Villes ajoutées : Lille, Nice, Rennes, Montpellier, Grenoble, Rouen, Brest, Dijon, Angers. Leurs sources n'ont pas été téléchargées pendant le développement (celle de Rouen est la moins sûre). Une ville en échec est ignorée avec un avertissement dans le journal GitHub Actions.

## Version 5
- Animation de lancement, livrées différentes par mode (stylisées, pas des copies exactes des rames).
- Horaires : heure de départ officielle (et non d'arrivée), arrêts sans heure conservés, trajets après minuit, comptes à rebours actualisés. Chaque publication relit le fichier officiel de chaque ville : voir « Contrôle des horaires » dans le journal Actions.
- Perturbations (Paris) : ⚠ sur les véhicules, les arrêts et le suivi. Nécessite le secret `PRIM_API_KEY`.
- Retards en direct (Paris, facultatif) : déployer `relais/prim.js` (mode d'emploi en tête du fichier), puis créer la variable `PRIM_PROXY`. Ils s'affichent aux arrêts et dans le suivi ; la position des véhicules sur la carte reste celle des horaires prévus. Relais non testé avec la vraie API.
- Carte Apple : non utilisée (MapKit JS demande un compte développeur Apple payant).

## Version 6
- Positions : accélération/croisière/freinage, deux sens décalés, 30 images/s, calcul limité à l'écran. Avec le relais PRIM, les 5 lignes les plus présentes à l'écran sont recalées sur les passages temps réel (non testé avec la vraie API ; sans relais, positions d'après les horaires).
- Barre du bas façon « verre » : pastille qui glisse sous le doigt, barre qui se réduit quand on déplace la carte. Animation de lancement refaite.
- Carte de jour : façades à fenêtres, toits, ombres, voies ferrées, marquage, ciel (dessinés d'après OpenStreetMap, illustratifs).

## Version 7
- Performance : mode « Économique » automatique sur appareil modeste (Réglages → Performance pour le forcer) : résolution réduite, moins de couches, 20 images/s, 160 véhicules 3D max, pas de flou. Plus de regroupement des véhicules (coûteux) ; en vue large, bus masqués.
- Thème verre liquide étendu à tous les panneaux, boutons et champs.

## Version 8

- Mode nuit automatique (lever/coucher du soleil calculés par ville, `lib/client/sun.ts`) ; réglable dans Réglages → « Nuit automatique ».
- Véhicules éclairés la nuit : phares, faisceaux, feux arrière, fenêtres allumées (`lib/client/models.ts`).
- Interface animée : ouverture de la carte en vol, barre de chargement, panneaux élastiques, listes en cascade.
- Pop-up « Mise à jour » au lancement, une seule fois par version. Pour chaque mise à jour : changer `VERSION` et `NEWS` dans `lib/version.ts` (uniquement les nouveautés).
