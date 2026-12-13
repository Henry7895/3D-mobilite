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

## Limites
- Positions **théoriques** calculées d'après les horaires. Aucun GPS, pas de temps réel ni d'alertes.
- Pas de widget ni d'affichage sur l'écran verrouillé : cela demande une application native.
- Recherche d'adresses : villes françaises uniquement (IGN). Ailleurs, recherche d'arrêts.
- Vérifiez la licence de chaque réseau avant de diffuser largement le site.

## Non vérifié
Testé avec un réseau fictif. Les sources réelles de chaque ville, les fonds de carte et les performances
avec tous les bus sur téléphone restent à vérifier. Les adresses Helsinki et Montréal n'ont pas été confirmées.
