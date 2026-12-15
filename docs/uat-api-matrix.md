# UAT-004 — Matrice API coursier

**Build de validation :** EAS profile `production-courier`  
(`EXPO_PUBLIC_APP_VARIANT=courier`, `__DEV__ === false`)

**Ne pas UAT sur** `development-courier` / `expo start --courier` : GPS pin Yaoundé, pool « Récupérer », missions `TEST-*`, bypass KYC.

Base URL production : `https://api.quickserve.food/v1` (pings en `/v2/pings`).

| Fonctionnalité | Endpoint | Preuve |
|---|---|---|
| Réception offres | `GET /courier/offers` + push FCM | Logs réseau + offre à l’écran |
| Acceptation | `POST /offers/:id/respond` `{accept:true}` | Mission créée, écran pickup |
| Refus | `POST /offers/:id/respond` `{accept:false}` | Offre disparue |
| Statut mission | `POST /missions/:id/status` | Statut serveur aligné |
| Stops multi | `POST /missions/:id/route-stops/:stopId/complete` | Next stop mis à jour |
| Navigation | `GET /missions/:id/navigation?to=` | Lat/lng + adresse |
| Route plan | `GET /missions/:id/route-plan` | Stops |
| Géoloc | `POST /v2/pings` | Coordonnées device (pas pin test) |
| Pickup code | `POST /orders/:id/pickup-proof` | 200 + passage `delivering` |
| Code client | `POST /orders/:id/delivery-proof` | Mission `completed` |
| Photo livraison | `POST /orders/:id/delivery-proof/photo` | Asset uploadé |
| Client absent | `POST /orders/:id/exceptions/client_absent` | Timer / fail enregistrés |

## Garde-fous code

- `TEST-*` missions : uniquement `__DEV__` via fallback « Récupérer ».
- GPS pin `TEST_DISPATCH_COORDS` : uniquement `__DEV__ && isCourierApp` (console.warn).
- Release : ces branches sont mortes (Metro strip `__DEV__`).
