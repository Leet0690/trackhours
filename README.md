# Heures — suivi des présences

Application React pour suivre les présences à MIAGE et ECIG, calculer les honoraires et exporter un récapitulatif Excel.

## Utilisation

```bash
npm install
npm run dev
```

Sans variables Firebase, les données sont enregistrées dans le stockage local du navigateur. Elles ne se synchronisent pas entre appareils.

## Retrouver ses données sur un autre appareil

### Lien privé réutilisable

1. Sur le téléphone qui affiche vos données, ouvrez **Jumeler**, puis **Obtenir mon lien**. Copiez le lien ou utilisez **Partager le lien** si le navigateur propose cette option.
2. Ouvrez ce lien sur l’ordinateur. Les données du téléphone s’affichent en lecture seule et se mettent à jour lorsque vous les modifiez.

Gardez le lien pour votre usage personnel. Toute personne qui l’ouvre peut consulter vos données. Le lien reste valable jusqu’à sa désactivation depuis **Jumeler → Obtenir mon lien → Désactiver le lien**. Depuis **Accès des ordinateurs**, vous pouvez aussi retirer un jumelage individuel. Sur l’ordinateur, **Revenir à mes données** retire l’accès et rouvre l’espace de ce navigateur.

### Connexion par e-mail

1. Sur le navigateur qui affiche déjà vos données, ouvrez **Compte** puis **Associer ce navigateur**. Renseignez une adresse e-mail et un mot de passe. Vos présences et votre calendrier prévisionnel restent associés à ce compte.
2. Sur l’autre appareil, ouvrez TrackHours puis choisissez **Compte** et **Se connecter**. Utilisez les mêmes identifiants.

Si l’autre navigateur contient déjà des présences ou un calendrier personnalisé, associez d’abord ces données à un compte avec une adresse e-mail différente. Chaque compte conserve ses propres données.

## Firebase configuré

- Projet : `trackhours-miage-ecig-26`
- Base Cloud Firestore : région `europe-west1`
- Authentification anonyme et connexion par adresse e-mail et mot de passe
- Règles Firestore autorisant l’écriture au propriétaire et la consultation aux navigateurs jumelés
- Hébergement : https://trackhours-miage-ecig-26.web.app

La configuration de l’application Web est dans `.env` (ignoré par Git). Pour redéployer après une modification :

```bash
npm run deploy
```

La commande reconstruit l’application, active les fournisseurs d’authentification, publie les règles Firestore puis déploie Firebase Hosting.
