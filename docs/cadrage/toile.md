# Cadrage — page « Toile » (extension VS Code)

Source moteur : ADR 0054 (activité dérivée du moteur pour la Toile). La Kill chain ne change pas.

## Décision

1. **Calcul sur l'hôte de l'extension.** Une carte `activities: Map<chatId, ActivityState>` est tenue dans `extension.ts`, mise à jour par `applyActivity(state, event, process.platform)` dans le rappel existant `onObservedEvent` (`extension.ts:893`), panneau ouvert ou non (ouvrir la Toile en cours de session montre l'état déjà acquis). `event === null` remet l'état à `emptyActivity()` ; `run.started` le fait déjà dans le réducteur.
2. **Provenance des événements (vérifiée).** Ils viennent du moteur enfant : `recorder.subscribe` → `send` (`packages/vscode/src/engine/engine.ts:302-303`), et `send` applique `redact` à tout message sauf `missionContext` (`engine.ts:194-203`). Ils arrivent ensuite par `controller.ts:199` et `session.ts:587-589`. L'hôte ne voit donc que des événements masqués, sans copie brute à côté.
3. **Projection pure, testable** : `packages/vscode/src/logic/toile.ts` réduit l'`ActivityState` en une vue d'affichage bornée (`ToileView`) et calcule le placement. La webview ne fait qu'afficher et animer.
4. **Protocole hôte → page** : `{ type: "view", page: "toile", chatNumber, view: ToileView }`. Envoi au plus une fois toutes les 120 ms (minuterie de fin de rafale), dédoublonné par empreinte JSON comme `pushKillchain` (`extension.ts:3110-3115`). Rien n'est envoyé quand le panneau est caché : la vue est marquée « à envoyer » et part à `onDidChangeViewState` visible. La Toile suit le chat actif (`activeId`) et se réinitialise quand il change.
5. **Page → hôte** : `ready`, `rendered`, `refresh`, rien d'autre (analyseur dédié, liste fermée). Aucun message ne décide quoi que ce soit.
6. **Bornes de `ToileView`** : 48 nœuds au plus (8 par type de cible), les 64 dernières actions (fils), valeurs coupées à 96 caractères, 4 sous-agents au plus. Compteurs : `total`, `denied`, `error`, `pending`, lus dans `counts` (ils restent exacts au-delà des plafonds).
7. **Placement stable** : six secteurs fixes de 60°, un par type, dans cet ordre : `file`, `command`, `host`, `query`, `tool`, `agent`. Dans un secteur, chaque cible reçoit un emplacement (slot) à son arrivée : les slots 0-2 sont sur l'anneau 1, les slots 3-7 sur l'anneau 2, et l'angle vaut `début + (rang + 0,5) × 60° / taille de l'anneau`. Un nœud placé ne bouge plus. Secteur plein : la cible la plus ancienne par `lastSeq` qui n'est pas `pending` libère son slot pour la nouvelle, et un badge « +N » compte les cibles masquées. Les slots sont conservés d'un appel à l'autre (`toileView(state, previous)` renvoie aussi `slots`).
8. **Animations** : fil tracé en `stroke-dashoffset` (300 ms) ; nœud qui apparaît en `scale` (240 ms) ; `pending` pulse, `ok` en vert, `error` en rouge ; `denied` = fil coupé au milieu avec un cadenas, nœud éteint. L'araignée centrale se déplace par `transform` (450 ms) vers la cible de la dernière action `pending`, puis revient au centre. Chaque sous-agent est une petite araignée (`RedWidowSpider.createMini`) de couleur secondaire, posée sur un anneau intérieur ; ses fils partent d'elle. Statut porté aussi par une forme (coche, croix, cadenas), pas seulement par la couleur. En mouvement réduit ou contraste élevé : aucune transition ni pulsation, araignée posée sur la cible courante, la page reste lisible à l'arrêt.
9. **Entrées** : commande `redwidow.openToile`, bouton `toile-btn` placé juste après `killchain-btn` dans `tools-pop` (`html.ts:204`), message chat `openToile`, restauration des fenêtres (`kind: "toile"`). Pas de raccourci clavier dans ce lot.

**Alternatives écartées.**
- Calcul dans la webview : il faudrait lui envoyer le flux brut avec les `input` d'outils, donc plus de données exposées, plus de débit et un code non testable par vitest.
- Placement en graphe de forces : instable d'une image à l'autre, illisible en vidéo.
- Réutiliser `studio.js` : risque de régression sur la Kill chain.

**Coût.** Un réducteur de plus sur chaque événement (copie O(n), n ≤ 2000) et une nouvelle page de taille moyenne (JS et CSS) à maintenir.

## Lot A (`surface`) — branchement, projection, coquille

**Objectif.** Ouvrir une Toile alimentée en direct, avec un rendu SVG statique correct (nœuds placés, couleurs de statut, compteurs). Les animations viennent au lot B.

**Fichiers.**
- `packages/vscode/src/logic/toile.ts` (nouveau) : `toileView(state, previous?)`, plafonds, secteurs, slots, troncature ; `parseToileMessage(raw)`.
- `packages/vscode/src/extension/extension.ts` : carte `activities` alimentée dans `onObservedEvent` ; `openToile` et `pushToile` calqués sur `openKillchain` et `pushKillchain` (`retainContextWhenHidden`, `enableCommandUris: false`, `localResourceRoots: [media]`) ; minuterie de 120 ms ; changement de `activeId` ; commande enregistrée près de `extension.ts:5210` ; restauration près de `extension.ts:5727` ; cas `openToile` dans la branche sans dossier (`extension.ts:1280`) et dans le traitement des messages du chat (`extension.ts:1628`).
- `packages/vscode/src/logic/approval.ts` : message `{ type: "openToile" }` (près de `:140` et `:304`).
- `packages/vscode/src/logic/html.ts` : `toileHtml(options)`, même CSP et mêmes contrôles `SAFE` que `killchainHtml` ; bouton `toile-btn` dans `tools-pop`.
- `packages/vscode/media/chat.js` : clic sur `toile-btn` → `openToile` (comme `chat.js:1134`).
- `packages/vscode/media/toile.js`, `packages/vscode/media/css/toile.css` (nouveaux).
- `packages/vscode/extension.manifest.json` : commande `redwidow.openToile` et ses entrées de menu, comme `redwidow.openKillchain`.
- Le parseur des fenêtres enregistrées : ajouter `kind: "toile"`.
- `packages/messages/src/ui-domains/` et `packages/vscode/media/i18n.js` : libellés en fr et en (titre, compteurs, types de cible, verbes, « +N », état vide).
- `packages/vscode/media/icons.js` : icônes `lock` et `globe` si elles manquent.

**Étapes.**
1. Écrire `toile.ts` et ses tests.
2. Ajouter la carte `activities` et `pushToile`.
3. Ajouter la coquille, la commande, le bouton et les libellés.
4. Écrire un rendu SVG minimal dans `toile.js`, où positions et classes passent par des attributs SVG ou par le CSSOM, jamais par une chaîne `style=`.

**Critères.**
- `pnpm check` vert.
- Tests de `toile.ts` : plafonds respectés ; un nœud déjà placé garde son slot après 100 nouvelles cibles ; l'éviction ne touche jamais un nœud `pending` ; troncature à 96 caractères ; `denied` reste `denied` après un `tool.result`.
- `html.test.ts` : CSP de `toileHtml` sans `unsafe-inline` ; `toile-btn` présent dans `tools-pop` ; `"redwidow.openToile"` présent dans l'extension.
- `css-split.test.ts` : ajouter la paire `toile`.
- Exhaustivité i18n verte.

**Interdits.** Gate, politique, approbation, recorder, `packages/core/src/activity/`, adaptateurs, processus moteur. Ne pas toucher `studio.js` ni `killchain.css`. Dans `chat.css`, ne pas toucher les règles du bouton Envoyer et du « + ». Aucun message de la page qui agisse sur une session. Aucun identifiant de modèle.

## Lot B (`surface`) — animations et aperçus

**Objectif.** Rendre la Toile spectaculaire en direct (point 8 de la décision) et fournir les états de capture.

**Fichiers.** `media/toile.js`, `media/css/toile.css`, `packages/vscode/test/preview.test.ts`, et `scripts/ui-snapshots.mjs` si l'outil de captures y liste les pages.

**Étapes.**
1. Tracé des fils, apparition des nœuds, pulsation, coupure du fil avec cadenas.
2. Course de l'araignée vers la cible courante et retour au centre ; petites araignées pour les sous-agents.
3. Règles `body:not(.reduce-motion, .vscode-high-contrast, .vscode-high-contrast-light)` pour toute animation (keyframes préfixées `tl-`, définies dans `toile.css`).
4. Aperçus construits avec la vraie chaîne `foldActivity(événements fictifs)` → `toileView`.

**Critères.**
- `pnpm check` vert.
- `preview/` contient, pour chaque thème :
  - `toile-vide` ;
  - `toile-magasin-en-cours` : lecture de `catalogue.json` ; trois `curl -X PUT https://shop.local/api/products/N` réussis et un en cours ; une commande refusée par la gate ; un sous-agent actif ;
  - `toile-magasin-fin` : tout est réglé, dont une erreur ;
  - `toile-mouvement-reduit`.
- Couleurs tirées des variables de palette existantes (`base.css`), sans hexadécimal en dur.

**Interdits.** Ceux du lot A. Ne pas modifier `toile.ts` sauf correction de bogue signalée.

## Révision : graphe façon Maltego

La disposition radiale est remplacée par un graphe d'information en colonnes, de gauche à droite.

1. **Colonnes.** (0) racine : l'agent principal, icône araignée, fixe ; (1) sous-agents (`agentId`), icône araignée plus petite, 4 au plus ; (2) cibles (fichier, commande, hôte, recherche, outil), 8 par type, « +N » au-delà ; (3) détails (`detail` distinct de la cible, ex. `PUT /api/products/12`), 6 par cible puis une entité « +N ». Les actions de l'agent principal partent de la racine, celles d'un sous-agent de son entité. Les rangées vont du centre vers l'extérieur (0, +1, −1, +2…), attribuées à l'arrivée : une entité placée ne bouge plus. Le `viewBox` s'ajuste pour tout contenir, centré verticalement.
2. **Entités.** Tuile carrée arrondie (44 px) avec l'icône du type, nom en dessous en police mono (nom de fichier seul, chemin complet en `<title>`), badge de statut au coin : coche (ok), croix (erreur), cadenas (refus), point (en cours). Le statut est porté par la forme autant que par la couleur.
3. **Liens.** Traits fins à flèche. Étiquette de verbe au milieu pour racine ou agent vers cible (lit, écrit, exécute, appelle, cherche, délègue), rien entre cible et détail. Refus : rouge, pointillé, cadenas au milieu. En cours : pointillés qui défilent.
4. **Animation.** Une entité apparaît en fondu avec une mise à l'échelle de 0,9 à 1 (220 ms), puis son lien se trace. Rien d'autre ne bouge (plus de course d'araignée, de mini-araignées mobiles ni de filigrane radial). Fond à grille de points. Mouvement réduit et contraste élevé : statique.
5. **Projection.** `toileView` produit `entities`, `links`, `counts`, `slots` (emplacement par type) et `rows` (rangée par entité), tous bornés ; `slots` et `rows` repassent en `previous` pour la stabilité.

## Décisions requises

Aucune bloquante. Deux points restent à poser à l'utilisateur :
- Faut-il un raccourci clavier pour la Toile, et lequel ?
- La Toile doit-elle suivre le chat actif (choix retenu), ou rester épinglée sur le chat d'où elle a été ouverte ?
