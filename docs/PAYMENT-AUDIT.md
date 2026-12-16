# Audit du paiement (16/12)

Ce que ce document dit, et ce qu'il ne dit pas :

- **Vérifié** : j'ai lu le code (app et backend) et, quand une correction existe, j'ai écrit un test et vérifié qu'il échoue quand on défait la correction. Aucun de ces points n'a tourné sur un téléphone, ni contre un vrai prestataire de paiement.
- **Signalé, non revérifié** : relevé par un agent de relecture en lecture seule. Je n'ai pas relu le code correspondant. À traiter comme une piste, pas comme un fait.
- Les statuts : **corrigé** (code + test), **partiel**, **ouvert** (rien de fait), **question backend**.

Le fournisseur Fapshi a sa propre page, dans le dépôt backend : `docs/PAYMENT-FAPSHI.md`.

## Défauts vérifiés

| # | Défaut | Gravité | Statut |
|---|--------|---------|--------|
| A1 | `POST /orders/{id}/pay` ne mettait jamais à jour `orders.payment_method`. Une commande « portefeuille » créée puis annulée en brouillon était recréditée d'un montant jamais débité : **création d'argent**. | Critique | **Corrigé** (backend). Le moyen réellement utilisé est enregistré avant le paiement, et le remboursement du portefeuille est plafonné à ce qui a été débité. Tests : `TestPayEnregistreLeMoyenReellementUtilise`, `TestWalletRefundNeverExceedsWhatWasDebited`. |
| A2 | Après un refus net du prestataire, la commande restait `PAYMENT_PENDING` sans issue. | Majeur | **Corrigé côté backend** pour un refus net (`ErrRejected`, numéro invalide) : retour à `DRAFT`, « Payer à nouveau » refonctionne. Une issue **inconnue** (délai dépassé, 5xx) reste `PAYMENT_PENDING` volontairement : le paiement a peut-être abouti. L'app propose alors « Annuler la commande » (gratuite à ce stade). |
| A3 | Après une coupure réseau, un second appui sur « Commander » rejouait `POST /orders` avec la **même clé** mais un **nouveau jeton de devis** : 409 `idempotency_key_reused` en boucle. | Majeur | **Corrigé** (app). Le jeton est mémorisé avec la clé et rejoué tant qu'il est valide ; périmé ou refusé net (4xx), clé et jeton sont renouvelés. Tests : `__tests__/checkout/attempt.test.ts` (7 cas). |
| A6 | Recharge : après un refus du prestataire, la même clé était rejouée pour le même montant et le même numéro. | Majeur | **Partiel**. Backend : une issue inconnue laisse la recharge en attente au lieu de la marquer échouée. App : la clé est renouvelée quand la recharge atteint un état final. **Non testé** (logique dans l'écran, vérifiée par `tsc` seulement). |
| A14 | `patchLastOrder` fusionnait un statut sans vérifier de quelle commande il s'agissait : ouvrir une ancienne commande depuis l'historique écrasait le statut de la dernière. | Majeur | **Corrigé**. `mergeOrderPatch` ne touche que la commande visée et ne recule jamais un statut. Tests : `statusGuard.test.ts`. |
| A15 | Le bandeau de la carte annonçait « En préparation » pour une commande non payée ou pas encore acceptée. | Moyen | **Corrigé**. « Paiement en attente », « En attente du restaurant », puis « En préparation » seulement après acceptation. Tests : `orderStatusChip.test.ts`. |
| A18 | Annulation : une clé neuve à chaque appel. Si la réponse se perdait, le second essai tombait sur une commande déjà annulée et l'écran disait « annulation impossible ». | Moyen | **Corrigé**. Clé stable par commande tant que l'issue est inconnue, et une commande déjà `CANCELLED` à la relecture compte comme un succès. Tests : `orderCancelKey.test.ts`. |
| A20 | L'écran de confirmation affichait « Total payé » pour une commande en espèces, avant la livraison. | Moyen | **Corrigé** (libellé « Total à payer à la livraison »). Le **montant** affiché reste `total_charged` alors que le rappel d'espèces utilise `total_cash` : question backend ci-dessous. |
| A23 | Aucun plafond de pourboire, ni dans l'app ni sur le serveur : un chiffre en trop était facturé tel quel. | Moyen | **Corrigé côté app** : plafond de 20 000 XAF, message sous le champ, pas de devis tant qu'il est dépassé. Tests : `tip.test.ts`. Le plafond est un choix à valider (voir questions). |

## Signalés par l'agent de relecture, non revérifiés

| # | Constat rapporté | Statut |
|---|------------------|--------|
| A4 | Aucun remboursement automatique pour Mobile Money et carte ; le message de l'app sur ce point prête à confusion. | Ouvert. Question backend : un remboursement PSP existe-t-il ? Fapshi n'en offre pas (voir `docs/PAYMENT-FAPSHI.md` du dépôt backend). |
| A5 | Une capture tardive du prestataire sur une commande déjà `CANCELLED` est ignorée, et l'événement est marqué traité avant le règlement. | Question backend. |
| A7 | Le panier n'est pas vidé après un paiement tardif (`pendingCart.ts` est en mémoire). | Ouvert. |
| A8 | Le compteur d'utilisation des promotions n'est jamais incrémenté ; `max_uses_per_user` n'est pas appliqué. | Question backend. |
| A9 | Le devis est relancé à l'appui sans comparer les totaux ; `refreshQuote` n'a pas de garde de séquence. | Ouvert. |
| A10 | Les coordonnées de livraison ne sont pas liées au jeton de devis. | Question backend. |
| A11 | Les options d'un plat ne sont pas envoyées au serveur (`option_ids`). | Ouvert. |
| A12 | L'aperçu des frais d'annulation peut être périmé. | Ouvert. |
| A13 | Aucun bouton pour rouvrir la page de paiement par carte. | Ouvert. |
| A16–A17 | Un brouillon n'expire jamais ; une clé d'idempotence « en cours » reste bloquée 24 h. | Question backend. |
| A19 | Le détail du devis n'additionne pas (`small_order_fee` masqué) ; totaux du panier incohérents avec ceux du devis. | Ouvert. |
| A21–A22 | Moyen de paiement non persisté (espèces par défaut) ; solde du portefeuille périmé après une recharge. | Ouvert. |
| A24 | `return_url` sans liste blanche côté serveur. | Question backend. |
| A25 | Le hash du numéro payeur n'est pas salé ; les corps d'erreur des prestataires sont journalisés. | Question backend. |
| A26 | `cash_received` sans plafond. | Question backend. |
| A27 | Aucune limite de débit sur `/orders`, `/quote`, `/pay`. | Question backend. |
| A28 | L'app attend 2 minutes un paiement Mobile Money, le serveur 10. | Ouvert. |
| A29 | Le webhook ne compare ni le montant ni la devise. | Question backend. Pour Fapshi, le montant est relu chez Fapshi. |
| A30 | Barème d'annulation : `total_cash` et `total_charged` ne se recoupent pas dans l'écran espèces. | Question backend. |

## Questions pour le backend (à ajouter à celles de BACKEND-NAVIGATION-CONTRACT.md)

1. `POST /orders` : la clé d'idempotence est-elle vérifiée **avant** le jeton de devis ? Un rejeu avec la même clé et un jeton périmé doit-il renvoyer la commande déjà créée ? L'app renouvelle clé et jeton à l'expiration, ce qui peut laisser un brouillon orphelin si le premier appel avait réussi.
2. Un plafond de pourboire côté serveur (l'app plafonne à 20 000 XAF) : quelle valeur ?
3. `total_cash` : quand diffère-t-il de `total_charged` (arrondi à la pièce ?) et lequel afficher au client ?
4. Un remboursement automatique existe-t-il pour Mobile Money et carte ?
5. Les brouillons non payés expirent-ils ? Au bout de combien de temps ?
6. Une capture tardive d'un prestataire sur une commande annulée : crédit au portefeuille, remboursement, ou revue manuelle ?
7. Les promotions : où est incrémenté `uses`, et où `max_uses_per_user` est-il appliqué ?

## Ce qui n'a pas été testé

- Aucun paiement réel (Mobile Money, carte, portefeuille) sur téléphone.
- Aucun appel à Fapshi ni à un autre prestataire : le fournisseur Fapshi n'est testé que contre des serveurs simulés.
- La correction A6 côté écran n'a pas de test automatique.
