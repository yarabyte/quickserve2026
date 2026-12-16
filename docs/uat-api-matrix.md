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
| Navigation | `GET /missions/:id/navigation?to=` | Destination + tracé GeoJSON + étapes (voir `BACKEND-NAVIGATION-CONTRACT.md`) |
| Route plan | `GET /missions/:id/route-plan` | Stops |
| Géoloc | `POST /v2/pings` | Coordonnées device (pas pin test) |
| Pickup code | `POST /orders/:id/pickup-proof` | 200 + passage `delivering` |
| Code client | `POST /orders/:id/delivery-proof` | Mission `completed` |
| Photo livraison | `POST /orders/:id/delivery-proof/photo` | Asset uploadé |
| Client absent | `POST /orders/:id/exceptions/client_absent` | Timer / fail enregistrés |

## Garde-fous code

- `TEST-*` missions : uniquement `__DEV__`. `lib/dev/testMission.ts` est le seul fichier qui connaît le préfixe, et `__tests__/noTestMocks.test.ts` échoue s'il apparaît ailleurs. En release, un id commençant par `TEST-` n'est plus traité comme local.
- Repli « Récupérer » (`claimAvailableOrder`) : en release il ne crée plus de mission. Il remonte l'erreur ou affiche le message du dispatch.
- GPS pin `TEST_DISPATCH_COORDS` : uniquement `__DEV__ && isCourierApp` (console.warn).
- Release : ces branches sont mortes (Metro strip `__DEV__`).

## Routes console restaurant uniquement (contrat §3.4)

Un compte **client** reçoit `403` sur ces routes : l'app cliente ne doit jamais les appeler.
Elle lit `open_now`, `rating` et `rating_count` dans `GET /v1/restaurants`.

| Route | Usage | Écran |
|---|---|---|
| `GET /restaurants/{id}/operating-status` | État d'ouverture | Restaurant → onglet Avis |
| `GET /restaurants/{id}/reviews` | Avis clients (`order_ratings`) | Restaurant → onglet Avis |
| `PUT /restaurants/{id}/reviews/{order_id}/reply` | Réponse du restaurant | Restaurant → onglet Avis |
| `GET /restaurants/{id}/closures` | Fermetures exceptionnelles (celles finies depuis moins d'un jour comprises). Tous les rôles | Restaurant → onglet Gestion → Fermetures |
| `POST /restaurants/{id}/closures` | Créer `{starts_at, ends_at, reason?}` → `201`. Propriétaire ou gérant. `400 restaurant_closure_invalid` si fin <= début | Restaurant → onglet Gestion → Fermetures |
| `DELETE /restaurants/{id}/closures/{closure_id}` | Supprimer → `204`. Propriétaire ou gérant. `404` si déjà supprimée | Restaurant → onglet Gestion → Fermetures |
| `GET /restaurants/{id}/promotions` | Codes promo du restaurant `{items}`. Propriétaire seul (`403` sinon) | Restaurant → onglet Gestion → Promotions |
| `PUT /restaurants/{id}/promotions/{code}` | Création ou remplacement complet. Le code est lu dans le **corps**, pas dans l'URL. `409 promotion_conflict` si le code est à un autre restaurant. Propriétaire seul | Restaurant → onglet Gestion → Promotions |
| `DELETE /restaurants/{id}/promotions/{code}` | Supprimer → `204`, `404` si le code n'est pas à ce restaurant. Propriétaire seul | Restaurant → onglet Gestion → Promotions |
| `GET /restaurants/{id}/performance?days=7\|28\|90` | Score, entonnoir, ponctualité, avis, qualité du menu, conseils. `400 growth_period_invalid` hors 7, 28, 90. Propriétaire seul. `score_status=shadow` : score sans effet sur le classement | Restaurant → onglet Gestion → Performance |
| `GET /restaurants/{id}/operation-settings` | Prise de commandes et délai d'acceptation (même réponse que `operating-status`). Tous les rôles | Restaurant → onglet Gestion → Réglages |
| `PATCH /restaurants/{id}/operation-settings` | `{acceptance_sla_sec}` entier de 120 à 300, sinon `400 acceptance_sla_invalid`. Propriétaire seul | Restaurant → onglet Gestion → Réglages |
| `GET /restaurants/{id}/members` | Membres `{items}`. Propriétaire seul (`403` sinon) | Restaurant → onglet Gestion → Équipe |
| `PATCH /restaurants/{id}/members/{account_id}` | `{status: "active"\|"suspended"}` → `204`. `409 last_restaurant_owner` pour le dernier propriétaire actif. Propriétaire seul | Restaurant → onglet Gestion → Équipe |
| `POST /restaurants/{id}/invitations` | `{email, role: owner\|manager\|kitchen}` → `201` avec `token` (affiché une seule fois, valable 72 h). `409 invitation_pending`. Propriétaire seul | Restaurant → onglet Gestion → Équipe |

Les 12 routes de l'onglet Gestion ont été comparées le 16/12/2026 aux handlers Go (`restaurant_console.go`, `consoles.go`, `restaurant.go`), aux magasins (`internal/store`) et à `docs/openapi-restaurant-v1.json` du backend. Aucun appel réel n'a été exécuté. Les écritures exigent `Idempotency-Key` (le serveur répond `400 idempotency_key_required` sans elle) ; l'app la garde identique entre deux essais tant que l'issue est inconnue (réseau coupé, délai dépassé, 5xx).

Les réponses des fermetures et de la performance n'ont pas de schéma OpenAPI : lecture défensive dans `lib/api/restaurantPartner.ts`. Autres schémas JSON non documentés : même principe, à confirmer sur un appel réel.

Non branchées, faute de route côté serveur ou hors périmètre : lister ou révoquer une invitation en attente (aucune route), `PATCH /restaurants/{id}/operating-status` (pause des commandes, route réelle mais hors de cette passe), `PUT /restaurants/{id}/hours` (déjà utilisée par l'onglet Horaires).

## Inventaire des endpoints appelés par le code

Extrait automatiquement de `lib/api/*.ts` le 15/12/2026 : 99 appels distincts (méthode + chemin). Les 12 lignes de `restaurantPartner.ts` sur les fermetures, promotions, performance, réglages et équipe ont été ajoutées à la main le 16/12/2026.
La matrice ci-dessus ne suit que les scénarios du parcours coursier. Cet inventaire est plus large.
Il n'a pas été recoupé avec les contrats backend dans cette passe, et aucun appel n'a été exécuté.
`/pings` part en version 2 de l'API (`/v2/pings`). Les écritures envoient `Idempotency-Key` (colonne « Clé »).

### `auth.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| POST | `/auth/signup` | oui |
| POST | `/auth/signup/verify` | oui |
| POST | `/auth/signup/resend` | oui |
| POST | `/auth/oauth/google` | oui |
| POST | `/auth/login` |  |
| POST | `/auth/refresh` | oui |
| POST | `/auth/revoke` | oui |
| POST | `/auth/password-reset/request` |  |
| POST | `/auth/password-reset/confirm` |  |

### `cartCodes.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| POST | `/restaurants/{restaurant_id}/menu/cart-codes` |  |
| GET | `/cart-codes` |  |

### `chat.ts`

Ajoutés à la main le 16/12/2026 (messagerie client ↔ coursier).

| Méthode | Chemin | Clé |
|---|---|---|
| GET | `/orders/{id}/messages` |  |
| POST | `/orders/{id}/messages` | oui |
| POST | `/orders/{id}/messages/read` |  |
| GET | `/orders/{id}/contact` |  |

### `config.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| GET | `/config` |  |

Lit `payment_providers` (fournisseurs de paiement enregistrés) : l'option Fapshi n'est proposée que si elle y figure.

### `courier.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| POST | `/courier/kyc/documents` | oui |
| POST | `/courier/kyc/submit` | oui |
| POST | `/courier/shift` | oui |
| GET | `/courier/cash` |  |
| GET | `/courier/earnings` |  |
| GET | `/courier/rest` |  |
| POST | `/courier/pause` | oui |
| POST | `/courier/resume` | oui |
| POST | `/courier/rest/lift` | oui |
| POST | `/cash/remittances` | oui |
| POST | `/offers/{offer_id}/respond` | oui |
| GET | `/courier/offers` |  |
| POST | `/missions/{mission_id}/status` | oui |
| POST | `/missions/{mission_id}/route-stops/{stop_id}/complete` | oui |
| GET | `/missions/{mission_id}/navigation` |  |
| GET | `/missions/{mission_id}/route-plan` |  |
| POST | `/orders/{order_id}/pickup-proof` | oui |
| POST | `/orders/{order_id}/delivery-proof` | oui |
| POST | `/orders/{order_id}/delivery-proof/photo` | oui |
| POST | `/orders/{order_id}/exceptions/client_absent` | oui |
| POST | `/courier/safety-alerts` | oui |
| GET | `/couriers/{courier_id}/reputation` |  |
| POST | `/pings` |  |

### `devices.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| PUT | `/devices/push-token` | oui |
| DELETE | `/devices/push-token` | oui |

### `discovery.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| POST | `/discovery/events` | oui |

### `dispatch.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| GET | `/dispatch/nearby` |  |
| POST | `/dispatch/offer` | oui |
| POST | `/dispatch/assign` | oui |

### `notificationPreferences.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| GET | `/notification-preferences` |  |
| PUT | `/notification-preferences` | oui |

### `orders.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| POST | `/orders/quote` |  |
| POST | `/orders` | oui |
| POST | `/orders/{order_id}/pay` | oui |
| GET | `/orders/{order_id}` |  |
| GET | `/orders/{order_id}/tracking` |  |
| GET | `/courier/position/{courier_id}` |  |
| GET | `/orders/{order_id}/delivery-code` |  |
| POST | `/orders/{order_id}/delivery-code/refresh` | oui |
| GET | `/orders/{order_id}/cancellation` |  |
| POST | `/orders/{order_id}/cancel` | oui |
| GET | `/orders/{order_id}/eta` |  |
| PATCH | `/orders/{order_id}/delivery-address` | oui |
| POST | `/orders/{order_id}/claim` | oui |
| POST | `/orders/{order_id}/item-adjustments/{adjustment_id}/decision` | oui |
| POST | `/orders/{order_id}/rating` | oui |

### `places.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| GET | `/places/search` |  |
| GET | `/places/reverse` |  |

### `privacy.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| POST | `/privacy/requests` | oui |

### `profileMedia.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| POST | `/profile/avatar` | oui |
| POST | `/profile/kyc/documents` |  |

### `restaurantPartner.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| GET | `/restaurants/{restaurant_id}/menu` |  |
| GET | `/restaurants/{restaurant_id}/profile` |  |
| GET | `/restaurants/{restaurant_id}/kyc` |  |
| POST | `/restaurants/{restaurant_id}/kyb/documents` | oui |
| POST | `/restaurants/{restaurant_id}/kyc` | oui |
| PATCH | `/restaurants/{restaurant_id}/location` | oui |
| PUT | `/restaurants/{restaurant_id}/hours` | oui |
| PUT | `/restaurants/{restaurant_id}/menu-items/{item_id}` | oui |
| POST | `/restaurants/{restaurant_id}/media/images` | oui |
| GET | `/restaurants/{restaurant_id}/orders` |  |
| GET | `/restaurants/{restaurant_id}/orders/{order_id}` |  |
| POST | `/restaurants/{restaurant_id}/orders/{order_id}/acceptance` | oui |
| POST | `/restaurants/{restaurant_id}/orders/{order_id}/reject` | oui |
| POST | `/restaurants/{restaurant_id}/orders/{order_id}/status` | oui |
| GET | `/restaurants/{restaurant_id}/kds/tickets` |  |
| GET | `/restaurants/{restaurant_id}/orders/{order_id}/pickup-code` |  |
| POST | `/restaurants/{restaurant_id}/orders/{order_id}/item-adjustments` | oui |
| PATCH | `/restaurants/{restaurant_id}/delivery-policy` | oui |
| PATCH | `/restaurants/{restaurant_id}/cash-policy` | oui |
| GET | `/restaurants/{restaurant_id}/couriers` |  |
| POST | `/restaurants/{restaurant_id}/couriers/{courier_id}/link` | oui |
| DELETE | `/restaurants/{restaurant_id}/couriers/{courier_id}/link` | oui |
| POST | `/restaurants/{restaurant_id}/orders/{order_id}/courier-rating` | oui |
| GET | `/restaurants/{restaurant_id}/couriers/{courier_id}/performance` |  |
| POST | `/restaurants/{restaurant_id}/kds/tickets/{order_id}/acknowledgement` | oui |
| GET | `/restaurants/{restaurant_id}/operating-status` |  |
| GET | `/restaurants/{restaurant_id}/reviews` |  |
| PUT | `/restaurants/{restaurant_id}/reviews/{order_id}/reply` | oui |
| GET | `/restaurants/{restaurant_id}/closures` |  |
| POST | `/restaurants/{restaurant_id}/closures` | oui |
| DELETE | `/restaurants/{restaurant_id}/closures/{closure_id}` | oui |
| GET | `/restaurants/{restaurant_id}/promotions` |  |
| PUT | `/restaurants/{restaurant_id}/promotions/{code}` | oui |
| DELETE | `/restaurants/{restaurant_id}/promotions/{code}` | oui |
| GET | `/restaurants/{restaurant_id}/performance` |  |
| GET | `/restaurants/{restaurant_id}/operation-settings` |  |
| PATCH | `/restaurants/{restaurant_id}/operation-settings` | oui |
| GET | `/restaurants/{restaurant_id}/members` |  |
| PATCH | `/restaurants/{restaurant_id}/members/{account_id}` | oui |
| POST | `/restaurants/{restaurant_id}/invitations` | oui |

### `restaurants.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| GET | `/restaurants` |  |
| GET | `/restaurants/{restaurant_id}/menu` |  |
| POST | `/restaurants/{restaurant_id}/menu/items/{item_id}/like` | oui |

### `wallet.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| GET | `/wallet` |  |
| POST | `/wallet/topups` | oui |
| GET | `/wallet/topups/{topup_id}` |  |

### `zones.ts`

| Méthode | Chemin | Clé |
|---|---|---|
| GET | `/zones` |  |
| GET | `/landmarks/nearest` |  |
| GET | `/zones/resolve` |  |

### À part, en développement uniquement

- `lib/api/testInbox.ts` : relais local `/__test/orders`, désactivé hors `__DEV__` (renvoie une liste vide).
- `lib/api/dispatch.ts` : `assignDispatchOrder` envoie par défaut `TEST_DISPATCH_COORDS` comme retrait et livraison. Il n'est appelé que par le bouton « Récupérer » du pool de test, absent des builds release.
