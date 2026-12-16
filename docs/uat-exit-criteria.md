# UAT Exit Criteria — Coursier

Référence : rapport `UAT-DELIVERY-FRONTEND-001`.

Build : **production-courier** TestFlight.

## Critères section 6

- [ ] Aucune possibilité de retour non autorisé après acceptation (UAT-001).
- [ ] Cycle de vie synchronisé avec le backend (mission status / proofs).
- [ ] Navigation cartographique fluide (UAT-002).
- [ ] Position GPS interpolée + caméra sur marqueur smooth.
- [ ] Guidage vocal naturel via voix système (UAT-003) — FR/EN + preview.
- [ ] Tous les appels API métier vérifiés (voir `uat-api-matrix.md`).
- [ ] Aucune donnée mock en production-courier.
- [ ] Gestion erreurs réseau (accept / preuves / advance) + messages clairs.
- [ ] Persistance après kill/reopen (route restaurée).
- [ ] Après avoir balayé l'app : plus de notification « Position active » sur Android ni d'indicateur de localisation sur iOS, vérifié 2 minutes plus tard. Journal serveur : plus de `/pings`.
- [ ] Rouvrir l'app moins de 30 minutes après l'avoir fermée : le coursier est toujours en ligne. Plus de 30 minutes après : il est hors ligne et le service est fermé côté serveur.
- [ ] Session révoquée côté serveur pendant le service : le GPS s'arrête et l'app revient à la connexion.
- [ ] Écran éteint avec une course en cours : le journal serveur ne montre ni `/navigation`, ni `/courier/missions/active`, ni `/courier/offers` hors notifications ; ils reprennent au réveil de l'écran.
- [ ] Tests appareils physiques Android et iOS.
- [ ] Anomalies critiques retestées.

## Scénarios UAT-005 → 014

| ID | Scénario | Statut |
|---|---|---|
| UAT-005 | Offline (accept / preuves) | À tester — messages `getErrorMessage` |
| UAT-006 | Double clic Accepter | Code : `acceptingRef` + `actionBusy` |
| UAT-007 | Expiration offre | Countdown → refuse |
| UAT-008 | Kill app | Cold start `resolveCourierRoute` |
| UAT-009 | GPS off | Alert + Réglages |
| UAT-010 | GPS imprécis | Filtre `gpsFilter.ts` |
| UAT-011 | API fail | Alert + retry swipe |
| UAT-012 | Hors zone | Message goOnline / resolveZone |
| UAT-013 | Client absent | API `client_absent` |
| UAT-014 | Notifications BG | FCM + APNs Firebase |

## État au 15/12/2026

Aucune case ci-dessus n'est cochée : chaque critère se valide sur un téléphone, et rien n'a été lancé sur appareil, simulateur ou API réelle dans cette passe. Le tableau sépare ce que les tests automatiques (`npm test`, 48 fichiers, 500 tests) établissent de ce qui reste à vérifier à la main.

| Critère | Prouvé par test automatique | Reste à vérifier sur appareil |
|---|---|---|
| Pas de retour non autorisé (UAT-001) | `missionMachine` reprend la table de transitions du serveur (contrat §7.2) et refuse un saut d'étape, un retour en arrière et toute action sur une mission terminée, avant l'appel réseau. Les étapes de passage obligatoires (`to_pickup`, `near_client`, `at_client`) sont envoyées d'elles-mêmes. Pendant une course, tous les écrans renvoient vers le retrait ou la livraison, le bouton retour Android est neutralisé et le passage hors ligne est refusé (tests `missionLock`, `missionBackGuard`, `sessionFlows`). Un refus ne part jamais pendant une acceptation en cours. | Bouton retour Android, geste iOS, kill puis réouverture pendant l'acceptation. |
| Cycle de vie synchronisé | Transitions et statuts inconnus du build (le serveur tranche). Une offre expirée ou prise ne fait plus disparaître une course acceptée ; une annulation est vérifiée auprès du serveur (`navigation` répond 409). Le changement de compte vide la session coursier. | Parcours complet contre le backend, annulation par le client pendant une course. |
| Navigation (UAT-002) | Lecture de la route GeoJSON, projection sur le tracé, sortie de route, recalcul limité, ETA, annonces : 165 tests sur `lib/nav`. Le hook de guidage est testé avec des positions simulées. | Fluidité de la carte, caméra inclinée et orientée, bandeau de consigne, recalcul sur une vraie sortie de route. |
| GPS interpolé | Filtre de Kalman et interpolation du cap (passage 359° → 0°). | Absence de saut du marqueur sur le terrain. |
| Guidage vocal (UAT-003) | Annonces émises une seule fois par étape et par seuil. File vocale avec priorités : deux annonces s'enchaînent sans se couper, une répétition immédiate est ignorée, une consigne trop ancienne est abandonnée. Voix : celle du téléphone (`expo-speech`). | Qualité et moment des annonces, baisse du volume de la musique. Piper/Sherpa n'est pas branché : voir `native/sherpa-tts-spike/README.md`. |
| Erreurs réseau | Délai de 20 s (60 s pour un envoi de photo), un seul nouvel essai pour les GET, aucun pour les écritures. Chaque action garde sa clé d'idempotence et son corps tant que son résultat est inconnu (délai dépassé, coupure, 5xx) : acceptation, étapes de course, preuves, remise d'espèces, actions restaurant, commande et paiement (tests `intent`, `orderActionGuard`, `attempt`, `sessionFlows`). Un rafraîchissement de jeton qui échoue hors ligne ne déconnecte plus. | Réseau lent ou absent, avion, bascule 4G/Wi-Fi. |
| Aucune donnée mock en production | `__tests__/noTestMocks` interdit le préfixe `TEST-` hors `lib/dev`. En release, un id `TEST-` n'est plus local. | Build `production-courier` : vérifier qu'aucune mission locale n'apparaît. |
| Persistance après kill | L'écriture locale de la mission ne bloque jamais une action déjà acceptée par le serveur (test `missionStorage`). L'écran d'offre renvoie vers la mission active au lieu de rester vide. Une preuve de livraison acceptée est mémorisée avec la mission : après un kill, l'app termine la course sans redemander le code client, qui ne sert qu'une fois (test `sessionFlows`). Le panier est sauvegardé par compte. | Kill puis réouverture sur `pickup` et `dropoff`. Si le stockage local est perdu (réinstallation), l'app ne sait pas retrouver la mission : aucun appel ne lit la mission active côté serveur, à confirmer avec le backend. |
| Panier et paiement (client) | Panier séparé par compte et vidé à la déconnexion, confirmation avant de remplacer le panier d'un autre restaurant (ajout, recommande, code de table), lignes sans plat ou sans prix écartées, 50 articles au plus. Un changement de moyen de paiement réutilise la commande existante. Le panier n'est vidé qu'une fois la commande payée. Seuls les liens de paiement `https` s'ouvrent. La commande n'est plus envoyée vers la position de repli quand le GPS est refusé, et l'adresse choisie garde ses coordonnées (tests `cart/*`, `checkout/*`). | Paiement Mobile Money et carte en environnement de test, retour depuis la page de paiement, adresse saisie à la main (bloquée tant qu'elle n'a pas de coordonnées). |
| Messagerie client ↔ coursier | Le fil (relève 4 s ouvert, 15 s sinon), l'envoi rejoué avec la même clé après une coupure, le dédoublonnage, « lu » marqué une fois par arrivée, la fermeture (`chat_closed`) et l'absence de messagerie (404/405) sont testés (`useOrderChat`, `thread`). Badge de messages non lus (`useChatUnread`), lien `tel:` filtré (`contact`), réponses rapides (`quickReplies`), statuts où les boutons apparaissent (`availability`). Pendant une course, l'écran de messagerie reste accessible et rien d'autre (`missionLock`). Une notification de message n'ouvre la conversation qu'au toucher, côté coursier comme côté client (`messagePush`, `clientPush`). | Échange dans les deux sens sur deux téléphones, notification en arrière-plan puis toucher, appel via `tel:`, clavier qui ne masque pas la saisie, messagerie fermée après la livraison, lecteur d'écran sur les bulles. Les écrans eux-mêmes (`ChatThread`) n'ont pas de test de rendu. |
| Console restaurant | Rafraîchissement sans chevauchement et suspendu en arrière-plan, verrou par commande, clés stables par action, commandes `PAYMENT_PENDING` affichées à part sans bouton (tests `orderActionGuard`, `dispatchKeys`). | Acceptation, refus et « Terminé » sur un vrai compte restaurant. |
| Tests Android et iOS | Non applicable. | Tous les scénarios. |
| Interface coursier (refonte du 15/12) | Composants testés au rendu (bouton GO, cartes, barre d'onglets, swipe désactivé). Aucun texte en « tu » dans l'app et aucune couleur en dur dans les écrans coursier (tests de garde). Bundles iOS et Android exportés. Captures web à 320, 360, 390 et 430 pt sans débordement. | Rendu natif (polices, ombres, dégradés, carte MapLibre), clavier sur le formulaire de remise, sélecteur de photo KYC, geste du swipe, `VoiceOver` et `TalkBack`. |

Choses que l'app ne peut pas faire sans le backend : voir `BACKEND-NAVIGATION-CONTRACT.md`, section « À confirmer avec le backend ».

## Smoke TestFlight

1. Build EAS lancé : `production-courier` **1.0.0 (7)**  
   https://expo.dev/accounts/shakemill/projects/quickserve-courier/builds/6870b6d2-0c34-417c-8fbd-1ab83bd6485a
2. Transporter / submit → TestFlight (même flux que build 6).
3. Installer le build avec Firebase configs réelles + clé APNs uploadée.
4. Parcours complet : online → offre → accept → pickup → dropoff → code.
5. Vérifier : pas de retour offre après accept ; kill/reopen reprend pickup/dropoff ; carte fluide ; voix settings.
