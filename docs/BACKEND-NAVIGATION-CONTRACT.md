# Contrat de navigation coursier

Endpoint : `GET /v1/missions/{mission_id}/navigation?to=restaurant|client`
Auth : Bearer du coursier. Statut : contrat validé par le backend le 15/12/2026.

Ce document décrit ce que l'app attend de cette réponse et ce qu'elle en fait.

## Réponse 200

```json
{
  "success": true,
  "data": {
    "mission_id": "MIS-123",
    "order_id": "ORD-123",
    "target": "client",
    "status": "delivering",
    "origin": { "latitude": 3.848, "longitude": 11.5021 },
    "destination": { "latitude": 3.8667, "longitude": 11.5174, "address": "Yaoundé, Cameroun" },
    "route": {
      "distance_meters": 5200,
      "duration_seconds": 780,
      "geometry": {
        "type": "LineString",
        "coordinates": [[11.5021, 3.848], [11.505, 3.851], [11.5174, 3.8667]],
        "encoding": "geojson"
      },
      "steps": [
        {
          "id": 1,
          "instruction": "Continuez tout droit",
          "voice_instruction": "Continuez tout droit",
          "distance_meters": 500,
          "duration_seconds": 75,
          "maneuver": "straight",
          "bearing_before": 0,
          "bearing_after": 15,
          "start_location": { "latitude": 3.848, "longitude": 11.5021 },
          "end_location": { "latitude": 3.851, "longitude": 11.505 }
        }
      ],
      "provider": "valhalla",
      "generated_at": "2026-12-15T10:00:00Z"
    }
  }
}
```

## Comment l'app lit la réponse

| Champ                                         | Usage                                                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `geometry.coordinates`                      | Tracé sur la carte. L'ordre est `[longitude, latitude]` (GeoJSON). L'app inverse les paires. Une paire hors limites est ignorée. |
| `geometry.encoding`                         | Doit valoir `geojson` ou être absent. Toute autre valeur rend la route inutilisable.                                              |
| `steps[].start_location` / `end_location` | L'app place chaque étape sur le tracé en projetant ces deux points. Il n'y a pas d'index dans la polyligne.                        |
| `steps[].voice_instruction`                 | Texte lu à voix haute. À défaut, l'app lit `instruction`.                                                                       |
| `steps[].distance_meters`                   | Sert aux annonces « dans 300 mètres… ». L'app les déclenche elle-même à partir de la distance restante.                       |
| `maneuver`                                  | Gardé tel quel, sans liste fermée. Sert à choisir l'icône du bandeau.                                                            |
| `route.duration_seconds`                    | Durée de base. L'ETA affichée est corrigée par la vitesse réellement observée (rapport borné entre 0,6 et 1,8).                |
| `generated_at`                              | Ancienneté de la route.                                                                                                             |

Une route a besoin d'au moins 2 points valides. Sinon l'app garde le marqueur de destination, n'affiche ni tracé ni consigne vocale, et montre au coursier « Itinéraire indisponible pour le moment » avec un bouton Réessayer.

## Remise et encaissement (16/12)

Ajoutés par le backend (`docs/REMISE-ET-ESPECES.md` côté serveur). L'app les lit si
elle les trouve et reste valable avec un serveur plus ancien.

`destination` vers le client peut contenir, en plus de `address` :

| Champ | Usage |
| ----- | ----- |
| `notes` | Consignes du client (portail, étage, repère). Affichées avant et pendant la remise. |
| `payment.method`, `payment.amount_to_collect`, `payment.currency` | Montant à encaisser pour une commande en espèces. Sans `amount_to_collect`, l'app n'affiche aucun encaissement. |
| `handover.code_ready`, `verified`, `locked`, `attempts_left` | État du code de remise. `verified` permet de terminer la course même si le téléphone a perdu la preuve ; `locked` désactive la saisie et propose de relire l'état. |

`POST /missions/{id}/status` avec `completed` envoie `cash_received` pour une commande en
espèces. L'app le valide avant l'envoi (jamais inférieur au dû) ; le serveur répond
`422 cash_insufficient` sinon. Un montant corrigé repart avec une nouvelle clé d'idempotence,
un rejeu après coupure garde la même.

Côté client, `GET /orders/{id}/delivery-code` donne `qr_payload` (`QS1.<commande>.<code>`)
affiché en QR code, et `POST /orders/{id}/delivery-code/refresh` remplace un code perdu,
expiré ou bloqué (trois fois au plus). Le livreur scanne le QR (caméra) ou tape le code ;
les deux passent par `POST /orders/{id}/delivery-proof` avec `kind: "code"`.

Le client reçoit un push `order_cash_received` (`order_id`, `cash_received`, `change`) : l'app ouvre le suivi de la commande.

## Suivi client en direct (16/12)

L'écran de suivi du client lit `GET /orders/{id}/eta` pour dessiner le tracé du livreur et décompter l'arrivée.

| Champ | Usage dans l'app |
| --- | --- |
| `route.coordinates` (`[lng, lat]`) | Tracé restant, dessiné en trait plein. La partie déjà parcourue disparaît quand le livreur avance. Sans `route`, l'app garde le trait droit pointillé vers l'adresse, et ne dessine aucun faux tracé. |
| `route.distance_meters` | Longueur de référence du décompte et des kilomètres restants. |
| `remaining_sec` | Base du décompte. Entre deux relèves, le temps restant suit l'avancement du livreur sur le tracé et ne remonte jamais ; la relève suivante le recale. |
| `courier` | Place le livreur dès l'ouverture de l'écran, avant le premier point du flux `/track`. Le flux le remplace dès qu'un point arrive. |

- **Cadence.** En livraison (`PICKED_UP`, `DELIVERING`, `AT_CLIENT`) l'app relit l'ETA toutes les 20 s, une fois par minute avant. Le cache serveur de 15 s correspond.
- **Marqueur.** Il glisse le long du tracé et tourne avec la route. Quand le livreur s'écarte de plus de 60 m, il retombe sur le trait droit jusqu'au prochain tracé.
- **Vitesse affichée.** Elle est déduite de deux positions successives, lissée, et retirée si aucune position n'arrive pendant 15 s. L'app n'envoie rien au serveur pour ça.
- **Unité de `ts`.** L'app accepte des secondes ou des millisecondes pour l'horodatage des positions, mais le flux `/track` et `GET /couriers/{id}/position` devraient en choisir une seule. À confirmer.

## Erreurs

Le backend ne renvoie jamais de ligne droite en repli. L'app non plus : elle n'en trace pas.

| Code                       | Sens                            | Ce que voit le coursier                                              | Réessayer |
| -------------------------- | ------------------------------- | -------------------------------------------------------------------- | ---------- |
| 401                        | Non authentifié                | Rafraîchissement du jeton, puis nouvel essai automatique            | auto       |
| 403                        | Mission non autorisée          | « Cette course ne vous est pas attribuée. »                       | non        |
| 404                        | Mission inconnue                | « Course introuvable. »                                            | non        |
| 409                        | Mission terminée ou annulée   | « Cette course est déjà terminée ou annulée. »                 | non        |
| 422                        | Coordonnées ou route invalides | « Adresse ou itinéraire invalide. Utilisez votre GPS externe. »   | oui        |
| 503                        | Redis ou Valhalla indisponible  | « Calcul d'itinéraire indisponible. Réessayez dans un instant. » | oui        |
| réseau / délai dépassé | Pas de réponse en 20 s         | « Pas de connexion… » ou « Le serveur met trop de temps… »     | oui        |

Sur chaque erreur, le bouton « Itinéraire » reste actif et ouvre le GPS du téléphone. Le dernier tracé valide est conservé tant que l'étape visée est la même. Quand l'étape change (restaurant puis client), il est effacé pour ne pas guider vers l'ancien point.

Un GET qui échoue en 502, 503 ou 504, ou par une coupure réseau, est rejoué une seule fois après 600 ms.

## À confirmer avec le backend

Ces points sont des hypothèses de l'app. Aucun n'est dans le contrat reçu.

1. **Recalcul.** Quand le coursier sort de l'itinéraire, l'app rappelle ce même endpoint. Le serveur calcule-t-il alors depuis la dernière position connue (ping dans Redis) ou renvoie-t-il la route déjà calculée ? Dans le second cas, il faut un moyen de forcer le recalcul, par exemple `POST /missions/{id}/reroute` ou un paramètre `refresh=1`.
   Cadence prévue côté app : au plus un appel toutes les 10 s, avec attente de 10, 20 puis 40 s, et 6 appels maximum par fenêtre de 5 minutes. La limite de débit côté serveur doit au moins accepter ça.
2. **Valeurs de `maneuver`.** Une liste fermée suffit (`straight`, `turn-left`, `turn-right`, `slight-left`, `uturn`, `roundabout`, `arrive`…). Sans elle, l'icône du bandeau est générique.
3. **Noms de rues.** Le contrat n'en contient pas. L'annonce vocale dira « tournez à droite » sans « rue de… ». Si tu veux l'un, ajoute `street_names: string[]` par étape.
4. **Profil de routage.** Le coursier est à moto ou à scooter. Valhalla est-il appelé en `motor_scooter` ou en `auto` ? La durée dépend du choix.
5. **Trafic.** Valhalla ne connaît pas le trafic en direct. `duration_seconds` est donc une estimation à vitesse libre. L'ETA de l'app se corrige avec la vitesse observée.
6. **Langue.** `instruction` et `voice_instruction` sont en `fr-FR`. Y a-t-il un paramètre `language` pour d'autres langues ?
7. **`origin`.** Est-ce la position du coursier au moment du calcul, ou le point de départ d'origine de la route ? L'app l'utilise seulement pour l'affichage tant qu'elle n'a pas de position GPS.

## Autres questions pour le backend (15/12)

Relevées pendant la chasse aux failles des parcours coursier, client et restaurant. L'app ne simule aucune de ces réponses.

**Coursier**

1. **Mission active.** `GET /v1/courier/missions/active` existe côté serveur. L'app s'en sert pour retrouver la course après une réinstallation et, depuis le 16/12, pour vérifier toutes les 30 s environ que la course est encore la sienne (voir la section suivante).
2. **Fin de course décidée ailleurs.** Le contrat réserve `GET /v1/orders/{id}` au client. L'app s'en sert pour voir une annulation ; si elle reçoit 403 ou 404, elle se rabat sur `GET /missions/{id}/navigation` (409 = terminée ou annulée) toutes les 30 s environ. Y a-t-il une notification coursier pour une mission annulée, et sous quel nom d'événement ?
3. **`debug_code`.** L'app ne l'affiche plus qu'en développement. Le serveur de production doit-il encore le renvoyer ?

**Client**

4. **Paiement après changement de moyen.** `POST /orders/{id}/pay` accepte-t-il un autre moyen que celui envoyé à `POST /orders` ? L'app réutilise la commande au lieu d'en créer une seconde.
5. **Après un paiement refusé**, la commande reste-t-elle `PAYMENT_PENDING`, repasse-t-elle `DRAFT` ou devient-elle `CANCELLED` ? Les boutons « Payer à nouveau » supposent qu'elle reste payable.
6. **Annulation pendant un paiement Mobile Money en cours.** Est-elle possible, et une confirmation tardive est-elle sans risque ?
7. **Coordonnées des adresses.** Le profil n'a pas de champ `lat`/`lng` : l'app les garde sur le téléphone. Une adresse saisie à la main ne peut pas être localisée sans endpoint de géocodage autre que `/places/search`.

**Restaurant**

8. **Motif de refus.** `POST /restaurants/{id}/orders/{id}/reject` attend-il `reason` en identifiant (`rupture`, `trop_occupe`, `ferme`, `autre`) ou en texte libre ? L'app envoie aujourd'hui le libellé.

## Persistance après fermeture de l'app (16/12)

Constats faits en lisant le code, sans appareil ni serveur réel. Ce qui suit décrit ce que l'app fait maintenant et ce qu'il reste à trancher côté serveur.

**Ce que l'app fait maintenant**

- **Sonde de course.** Quand `GET /v1/orders/{id}` est refusé au coursier, l'app interrogeait `GET /missions/{id}/navigation` toutes les 30 s environ, uniquement pour savoir si la course était finie. Cet appel recalcule l'itinéraire à chaque fois. Elle interroge maintenant `GET /v1/courier/missions/active` : `{"mission": null}` ou une autre mission, deux fois de suite, veut dire que la course n'est plus la sienne. Si la route répond 404 ou 405, elle revient à la navigation.
- **Écran éteint.** Les interrogations (offres, état de la course, suivi de commande côté client, ETA) ne partent plus quand l'app n'est pas à l'écran. Un retour au premier plan relance un appel tout de suite. Les notifications restent le moyen de savoir quoi que ce soit hors de l'écran.
- **Service du coursier.** Le téléphone écrit un signe de vie toutes les minutes tant qu'il est en ligne. À la réouverture, l'app reprend le service si ce signe date de moins de 30 minutes, ou si une course est encore en cours. Au-delà, elle se met hors ligne, coupe le GPS et ferme le service côté serveur (`POST /v1/courier/shift` avec `action: close`).
- **GPS.** Le service de position Android s'arrête avec l'app (`killServiceOnDestroy`). La tâche d'arrière-plan s'arrête seule après 3 refus 401 de suite sur `/pings`. Une session qui se termine sans déconnexion (jeton révoqué) coupe aussi le GPS.

**Questions pour le backend** (les trois premières sont traitées dans la branche `feat/courier-navigation`, voir `NAVIGATION-API-AUDIT.md` côté serveur)

1. **Lire le service. Fait : `GET /v1/courier/shift`.** Répond `{"shift": {id, courier_id, zone_id?, started_at}}` ou `{"shift": null}`, `no-store`. L'app l'appelle à la réouverture, juste après avoir repris le service depuis son stockage : sur `null`, sans course en cours, elle passe hors ligne, coupe le GPS et efface son drapeau local, sans renvoyer de fermeture (le serveur l'a déjà faite). Une réponse inconnue (404/405 sur un ancien serveur, corps illisible) ou une requête qui échoue garde l'état local. Les builds de test locaux (`__DEV__` + app coursier) ne sont jamais coupés.
2. **Service oublié. Fait : fermeture automatique.** Le serveur ferme une session sans ping depuis `COURIER_SHIFT_IDLE_MINUTES` minutes (15 par défaut, 0 désactive), jamais pendant une mission (`assigned`, `to_pickup`, `at_restaurant`, `delivering`), repasse le coursier `offline` et compte chaque fermeture (`qs_courier_idle_shifts_closed_total`). Le signe de vie du téléphone (60 s) reste sous ce délai : le téléphone ne se fait donc pas couper tant que l'app tourne.
3. **Coût de `/missions/{id}/navigation`. Fait : cache serveur.** Le dernier tracé est resservi 10 s tant que le coursier a bougé de moins de 40 m, pour la même destination, le même véhicule et la même langue. Le contrôle d'accès passe avant le cache (une mission annulée répond toujours 409) et les erreurs ne sont jamais mises en cache. `origin` et `route.generated_at` décrivent le calcul d'origine, pas la requête. L'app les lit dans `lib/nav/parse.ts` mais ne s'en sert nulle part : aucun effet aujourd'hui, à garder en tête si une logique de fraîcheur s'y appuie un jour.
4. **Notifications coursier.** `offer_withdrawn` était confondue avec une nouvelle offre dans l'app (corrigé). `order_message` : au toucher de la notification, l'app ouvre la messagerie de la course en cours (jamais quand la notification arrive pendant que l'app est ouverte : le badge du bouton « Message » suffit). Côté client, le toucher d'une notification dont le `kind` ou l'`event` contient `message` ouvre la conversation de la commande.

## Paiement (16/12)

Détail et statuts dans [PAYMENT-AUDIT.md](PAYMENT-AUDIT.md) ; le fournisseur Fapshi dans `docs/PAYMENT-FAPSHI.md` (dépôt backend).

**Réponses apportées côté serveur** (branche `feat/courier-navigation`, non testées sur un vrai prestataire)

- **Question 4 (changement de moyen) : fait.** `POST /orders/{id}/pay` enregistre le moyen réellement utilisé quand il diffère de celui de la commande, tant qu'elle est en `DRAFT`.
- **Question 5 (après un refus) : fait pour un refus net.** La commande repasse `DRAFT` ; une issue inconnue reste `PAYMENT_PENDING`.
- **`GET /v1/config`** expose `payment_providers` (la liste des fournisseurs enregistrés). L'app n'affiche l'option Fapshi que si elle y figure ; un serveur plus ancien, sans ce champ, la masque.

**Nouvelles questions**

9. `POST /orders` : la clé d'idempotence est-elle vérifiée avant le jeton de devis ? Un rejeu avec un jeton périmé renvoie-t-il la commande créée ?
10. Plafond de pourboire côté serveur (l'app plafonne à 20 000 XAF) ?
11. `total_cash` et `total_charged` : quand diffèrent-ils, et lequel montrer au client ?
12. Remboursement automatique pour Mobile Money et carte ? Les brouillons non payés expirent-ils ?
13. Capture tardive d'un prestataire sur une commande annulée : crédit, remboursement ou revue manuelle ?
