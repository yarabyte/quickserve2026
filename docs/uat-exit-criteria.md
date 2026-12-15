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

## Smoke TestFlight

1. Build EAS lancé : `production-courier` **1.0.0 (7)**  
   https://expo.dev/accounts/shakemill/projects/quickserve-courier/builds/6870b6d2-0c34-417c-8fbd-1ab83bd6485a
2. Transporter / submit → TestFlight (même flux que build 6).
3. Installer le build avec Firebase configs réelles + clé APNs uploadée.
4. Parcours complet : online → offre → accept → pickup → dropoff → code.
5. Vérifier : pas de retour offre après accept ; kill/reopen reprend pickup/dropoff ; carte fluide ; voix settings.
