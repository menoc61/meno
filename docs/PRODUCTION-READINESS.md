# État de préparation à la production

État mis à jour le 27 novembre 2026. **Décision actuelle : ne pas commercialiser cette version comme une caméra virtuelle multiplateforme terminée.** Le code livré constitue une base fonctionnelle d’évaluation, avec des contrôles vérifiés et des blocages explicites.

La vérification locale du 27 novembre confirme le build Vite, le build standalone Next.js, 24 scénarios Chromium studio/landing, les tests SEO, les 4 tests unitaires admin, le workspace Rust avec 17 tests, le contrôle de compilation Tauri Windows et la génération du MSI Windows. Ce MSI est non signé. Les tests média utilisent une caméra simulée : aucun appareil Camera/Image physique n’est connecté à la machine d’évaluation. Sur Windows et macOS, le guide OBS est le chemin de caméra virtuelle pris en charge aujourd’hui ; les pilotes natifs Meno ne sont pas implémentés.

## Ce qui est validé

| Surface | Preuve | Portée |
|---|---|---|
| Studio et landing | Build TypeScript/Vite ; 24 scénarios Chromium | Caméra simulée, onboarding, consentement, référence, réglages persistants, appels/liaisons externes, comparaison, mobile, clavier, mouvements réduits |
| Admin Next.js + shadcn | Build Next standalone ; 2 tests de session ; 3 scénarios navigateur | Auth/rôles/CSRF, cookies HttpOnly, clé chiffrée, tarifs/prompts persistants, crédits/audit, licence activable, suspension/restauration, mobile |
| API/ledger Rust | 17 tests Rust dans le workspace ; tests SQLx sur Postgres | Pipeline HTTP simulé, validation, backpressure, épuisement crédit simulé ; chiffrement, sessions, autorisations, concurrence du portefeuille, idempotence et paiements signés |
| Requêtes SQL | SQLx vérifié avec migrations ; métadonnées offline | Neuf migrations ; fonction transactionnelle de réservation avec SQLSTATE métier |
| Préparation locale | Configuration Compose validée ; secrets aléatoires ; packaging contrôlé | Pas une validation d’exploitation Docker complète |

Les journaux de validation et captures d’interface sont conservés dans `verification/` et `screenshots/`. Les données des captures sont des fixtures. Aucun paiement réel ni appel vidéo fournisseur payant n’a été utilisé pour déclarer ces tests réussis.

## Bloquants de lancement

| Élément | État réel | Critère de sortie |
|---|---|---|
| Session cloud réelle | SDK officiel intégré ; aucun identifiant de test utilisable fourni | Connexion/reconnexion/arrêt observés ; validation références, ressemblance, cohérence temporelle, coûts et débit |
| Facturation Meno du temps vidéo | Ledger testé, mais courtier local indépendant du portefeuille | Autorisation liée au compte, réservation, durée réellement consommée attestée côté serveur, arrêt à zéro et réconciliation après panne ; tests de déconnexion/crash |
| Caméra Windows | Module renvoie explicitement une erreur non pris en charge | Composant natif signé, installation/désinstallation testées, matrice d’appels |
| Caméra macOS | Camera Extension non incluse | Target native, IPC, provisioning, signature, approbation OS, notarisation et essais WKWebView |
| Caméra Linux | Sink RGB24 + pont IPC implémentés | Essais réels v4l2loopback, formats, permissions, Secure Boot et Zoom/Meet/Teams/Discord/OBS |
| Application Tauri | Compilation Windows et build MSI vérifiés ; exécution avec matériel réel non vérifiée | Démarrage sur chaque OS ; keychain/SQLCipher, raccourci global, tray, caméra physique et reprise testés |
| TLS et mises à jour | TLS standard vers les services externes ; pins et updater non provisionnés | Pins certifiés avec rotation/secours, canal HTTPS, clé publique updater, signatures vérifiées et tests de refus d’une fausse mise à jour |
| Installateurs | MSI Windows généré, mais non signé ; aucune signature de production revendiquée | MSI signé, DMG notarisé, AppImage/deb vérifiés ; droits de redistribution des composants |
| Licence commerciale | Enveloppes Ed25519 et sièges activables ; contrôle complet de session absent | Vérification avant accès cloud, renouvellement/révocation/version, politique hors ligne et récupération testées |
| Paiements/clients | Checkout Stripe test et créditation webhook implémentés | Achat/refund/dispute réels de recette, fiscalité, remboursements et responsabilité des crédits non consommés |
| Authentification publique | Argon2, JWT/refresh, contrôles de rôle et limites locales | Vérification email, récupération de compte, MFA admin, protections distribuées par IP et procédures de révocation |
| Exploitation | Processus locaux ; reconnexion notifications best effort | TLS interne, sauvegarde/restauration testée, alertes redacted, réconciliation durable, déploiement reproductible/rollback |
| Droits fournisseur | Recherche documentée, aucun contrat commercial obtenu | Accord écrit couvrant le produit, sa clientèle, les jetons éphémères, la revente et les mentions requises |

## Performance

Objectifs à mesurer : ≤250 ms caméra-vers-sortie en régime stable, UI utilisable en moins de 2 s à froid. Ces objectifs ne sont pas des résultats. Les benchmarks backend courts observent un p99 de 25,46 ms pour le solde et de 55,01 ms pour des réservations neuves concurrentes sur le même portefeuille ; le sous-5 ms p99 demandé n’est pas atteint. Voir `VALIDATION.md` pour les conditions et limites.

Le chemin actuel emploie le SDK WebRTC officiel, provisoirement approuvé par le demandeur. L’admin Node/Next.js n’est pas dans le chemin vidéo. Le transfert WebRTC-vers-caméra Linux implique une lecture GPU/copie CPU ; il ne s’agit pas d’un chemin entièrement sans copie ni d’un moteur vidéo Rust natif terminé.

## Conditions de release

Conserver les blocages présents : `MENO_ENV=production` refuse le démarrage, les clés Stripe réelles sont rejetées, les fonctions desktop release non sécurisées ne sont pas ouvertes et le canal de mise à jour non provisionné reste désactivé. Les supprimer pour obtenir un écran « prêt » ne rendrait pas le produit exploitable.

La recette finale doit réunir une session réelle consentie, un achat puis un débit et un arrêt à zéro attestés, les essais matériels de chaque OS, une restauration après incident et des installateurs dont les signatures sont vérifiables. Le résultat doit être enregistré avec version de code, machine, réseau, mesures et preuves de signature.
