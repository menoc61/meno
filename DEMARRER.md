# Démarrer Meno

Livraison du 17 novembre 2026 · MenoCorp · version de développement 0.1.0.

Le ZIP contient le studio React/Tauri, le backend Rust, l’admin **Next.js + shadcn/ui**, le site vitrine, les migrations, les tests, les images, les recherches et les guides. L’archive contient les sources. Pour générer la version statique du studio et du site dans `dist/`, exécuter `npm ci` puis `npm run build`. Il ne contient ni clés réelles, ni base client, ni installateurs signés. Les dépendances se réinstallent à partir des fichiers de verrouillage.

Le dépôt est rangé par application : `web/` contient le site, le studio et la page First Look ; `native/` contient l’application Tauri, ses bibliothèques Rust et les composants caméra ; `backend/` contient l’API, le protocole partagé et les migrations ; `admin/` contient Meno Control ; `deployment/` contient les fichiers Docker et edge.

**Les fonctions validées localement sont utilisables pour une évaluation. La commercialisation reste bloquée par les éléments documentés dans [PRODUCTION-READINESS.md](docs/PRODUCTION-READINESS.md).** Le programme refuse volontairement le mode backend `production` et les paiements Stripe réels tant que la mesure d’usage, la facturation vidéo et les composants système ne sont pas finalisés.

## 1. Démarrer tous les services locaux

Prérequis : Node.js 24 LTS, Docker avec Compose v2, Python 3 pour recréer un ZIP. Prévoir une connexion Internet pour télécharger les dépendances et images, au moins 12 Go de disque libre pour les compilations et 4 Go de RAM disponibles. Sous Windows, Docker Desktop avec WSL2 ; sous macOS, Docker Desktop ou un moteur compatible.

Depuis le dossier `meno/` extrait :

```sh
npm run setup
npm run stack -- up
npm run owner
```

- `setup` crée `.local/meno.env` avec des secrets aléatoires indépendants ; un second appel conserve les valeurs. Aucun compte ni mot de passe par défaut n’existe.
- `stack -- up` construit et démarre PostgreSQL, Redis, l’API Rust, l’admin et le studio. Le premier lancement peut prendre plusieurs minutes. La configuration Compose a été validée ; la construction de toutes les images ensemble doit encore être vérifiée sur une machine disposant de l’espace nécessaire.
- `owner` demande l’adresse et un nouveau mot de passe, masque sa saisie, crée le compte et lui donne le rôle administrateur via la console locale de confiance. Ce script ne peut pas être utilisé depuis le site public. Si le compte existe déjà, voir la procédure de promotion dans [SERVICES.md](docs/SERVICES.md).

| Application | Adresse locale |
|---|---|
| Site vitrine | http://localhost:4173/ |
| Studio web | http://localhost:4173/studio/ |
| Meno Control | http://localhost:3001 |
| API Rust | http://127.0.0.1:4318/health |

Le profil edge optionnel expose les trois services avec Caddy : `npm run stack -- edge`. Il utilise `https://meno.localhost`, `https://control.meno.localhost` et `https://api.meno.localhost`. Le profil local sans edge reste limité à la boucle locale.

Utiliser exactement `localhost` pour le navigateur : l’origine attendue de l’admin et du courtier vidéo est vérifiée. Toutes les entrées publiées par Compose sont limitées à la boucle locale. Ce profil est destiné à l’évaluation sur votre machine.

```sh
npm run stack -- logs
npm run stack -- down
```

L’arrêt conserve les volumes. Ne pas supprimer les volumes pour « réinitialiser » une installation contenant des données à conserver. Sauvegarder `.local/meno.env` de façon confidentielle : perdre la clé de chiffrement rend les identifiants chiffrés illisibles. Ne jamais joindre ce fichier à un message ni à un ZIP public.

## 2. Première utilisation du studio web

1. Ouvrir le studio web. **MenoSwap 1.0** est sélectionné par défaut ; l’écran principal donne la priorité à la sortie. Le bouton en haut du canevas affiche ou masque la vidéo d’entrée.
2. Dans **Character swap**, importer un portrait net d’une seule personne et confirmer votre autorisation d’utiliser son apparence. La photo de référence guide l’apparence ; votre caméra fournit les mouvements.
3. Démarrer la caméra pour ouvrir une session MenoSwap. Le modèle utilise 1280 × 720, jusqu’à 30 images/s. L’accès fournisseur et le résultat doivent être évalués avec une vraie session.
4. Ajuster le prompt et appliquer les changements avec **Apply look**. Le mode Fast utilise le niveau de calcul supérieur du fournisseur. **Stop** coupe la session ; afficher l’original n’interrompt pas une génération active.
6. La sortie caméra virtuelle est actuellement implémentée pour **Linux/v4l2loopback** et nécessite une validation matérielle. Les composants Windows et macOS restent à développer. Voir [README.md](README.md) pour les étapes système.

Les images d’effets sont des illustrations générées pour la marque, pas des résultats mesurés du modèle. Aucune fidélité parfaite ou latence garantie n’est annoncée.

## 3. Utiliser l’application de bureau sans compte Meno

Le mode bureau autonome est le mode par défaut et ne dépend pas du backend Meno ni de Docker. Dans `.env`, laisser `MENO_SAAS_ENABLED=false`. Lancer `npm run desktop`. Au premier démarrage, saisir sa propre clé API Decart ; **Save and verify** la teste puis la stocke dans le trousseau système. Ensuite, choisir la caméra et le microphone, ajouter le portrait de référence et démarrer. L’application indique l’état Internet et Decart. Le micro est demandé au démarrage ; le contrôle Audio reste désactivé tant que l’utilisateur ne l’active pas.

La vidéo et l’audio du micro sont envoyés directement à Decart pendant la session. Meno ne les enregistre pas. Chaque personne qui utilise l’application doit disposer de sa propre clé API Decart. Le mode SaaS historique (`MENO_SAAS_ENABLED=true`) conserve les écrans de compte et de crédits ; les abonnements récurrents ne sont pas encore branchés.

## 4. Configurer le fournisseur dans l’admin web

Se connecter à Meno Control avec le compte propriétaire, ouvrir **Integrations**, saisir la clé et cliquer sur **Save encrypted key**. La clé est chiffrée en AES-256-GCM dans PostgreSQL et n’est jamais relue par le navigateur. L’événement de rotation ne contient pas sa valeur.

Le courtier local est activé dans la configuration d’évaluation. Il autorise uniquement `http://localhost:4173`, limite les demandes et émet un jeton client temporaire restreint. Le SDK officiel assure le WebRTC et les reconnexions. Il ne faut jamais placer une clé fournisseur permanente dans le champ de jeton temporaire du studio. Ce courtier est personnel/local ; **il ne débite pas le portefeuille Meno** et ne doit pas être exposé sur Internet. Les coûts de ces essais sont portés par le compte fournisseur configuré.

Le nom commercial affiché est **MenoSwap 1.0**. Les mentions légales gardent les informations exactes sur les sous-traitants. Voir [PROVIDER-LICENSING.md](docs/PROVIDER-LICENSING.md) pour les droits contractuels à obtenir avant de vendre le service.

## 5. Gérer les comptes et crédits

Meno Control permet de consulter les soldes, ajuster les crédits avec motif et idempotence, accorder/révoquer une licence, suspendre/restaurer un compte, modifier les packs et prompts, et consulter l’audit. Les listes sont limitées aux 100 derniers éléments ; la recherche filtre ces éléments chargés.

Les prix proposés sont documentés dans [BUSINESS-PLAN.md](docs/BUSINESS-PLAN.md). Un crédit Meno et un crédit fournisseur ne sont pas des unités interchangeables. L’achat réel et le débit de crédits par session vidéo restent désactivés. Aucun solde fictif n’est présenté comme une facturation commerciale fonctionnelle.

Stripe peut être configuré **en mode test uniquement**, via `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` et `MENO_PUBLIC_ORIGIN` dans la configuration serveur. L’origine de retour doit être HTTPS ; une redirection de test locale exige donc un tunnel HTTPS explicitement configuré par l’opérateur. Après une modification, recréer le service API avec `npm run stack -- up`. Seul un webhook signé et correspondant à un achat payé crédite le compte ; une page de retour ne suffit pas.

## 6. Développement sans reconstruire les images

Installer Rust stable, Node.js 24, PostgreSQL 17 et Redis 7. Le profil `compose.data.yaml` fournit seulement des données de test. Il utilise des identifiants de développement connus et ne doit jamais être publié. Ne pas mélanger ses volumes avec ceux de `compose.yaml`.

```sh
docker compose -p meno-dev -f compose.data.yaml up -d
npm ci
npm --prefix admin ci
npm run dev
```

Dans d’autres terminaux, lancer le backend avec `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET` et les clés d’évaluation indiquées dans `.env.example`, puis l’admin avec les variables d’`admin/.env.example`. Les fichiers `.env.example` sont des inventaires ; le backend ne charge pas automatiquement un fichier `.env`. Les variables doivent être injectées dans l’environnement. `npm --prefix admin start` nécessite d’abord `npm run admin:build`.

Pour développer le desktop : `npm run desktop` après installation des dépendances système décrites dans README. Le mode autonome utilise la clé Decart du trousseau et se connecte directement au fournisseur. Les fonctions historiques de compte/administration restent soumises à une API Meno configurée.

## 7. Vérifications reproductibles

Sur une **base de test dédiée**, services de développement arrêtés :

```sh
npm run build
npm run admin:build
npm --prefix admin test
# DATABASE_URL et REDIS_URL doivent désigner les services de test.
cargo test --workspace --locked
cargo build -p meno-backend --bin meno-backend --locked
# Renseigner le conteneur Postgres de test utilisé pour promouvoir les fixtures.
# MENO_TEST_DB_CONTAINER=... ; MENO_TEST_DB_NAME=...
npm run test:integration
```

`test:integration` démarre temporairement l’API, le studio et l’admin, génère des secrets en mémoire, exécute les dix scénarios navigateur et arrête les services. Il refuse de prendre des ports occupés. Les tests créent des comptes de simulation, modifient des données de test et nécessitent l’accès Docker au conteneur indiqué. Ne jamais utiliser une base client. Les captures et rapports sont dans `test-results/`.

Le navigateur de test est Chromium ; définir `PLAYWRIGHT_CHROMIUM_EXECUTABLE=playwright` après `npx playwright install chromium` pour utiliser la version Playwright au lieu de `/usr/bin/chromium`. Voir [VALIDATION.md](docs/VALIDATION.md) et les journaux dans `docs/verification/`.

Pour recréer une archive : `npm run package`. Le script inclut les sources et les documents, contrôle l’intégrité ZIP, produit une empreinte SHA-256 et exclut les clés, `.local/`, bases, caches et dépendances installées. Pour joindre la version statique, exécuter `npm run build` puis `npm run package -- --include-dist`.
