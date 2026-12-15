# 0059 — Interface des tasks

- Statut : proposé le 2026-12-15 (cadrage produit). Les questions en fin de document restent à poser à l'utilisateur.
- Date : 2026-12-15

## Contexte
L'ADR 0058 (tasks indépendantes et graphe d'exploration) fait de chaque task une session d'agent à part. Une task a sa page et un graphe d'exploration mis à jour en direct. L'agent la lance depuis le chat, après l'accord de l'utilisateur. L'ADR 0056 (coquille web, menu et cockpit) fixe la coquille : un menu à gauche et un cadre par vue, gardé en mémoire et seulement masqué quand on change de vue. Une vue est une page `/view/<nom>`. Elle a son script `media/*.js` en DOM natif, `vscode-shim.js` et `theme.css`.

Ce qui est fourni ou prévu :
- **Lot moteur 1** (`web/src/tasks.ts`, `TaskManager`) : `list`, `get`, `cancel`, `retry`, `approvals`, `answer` (refuser ou accepter une fois), `pendingApprovalCount`, `onChange` et `events(id, sinceSeq?)`. Une task a sept états : created, running, waiting, done, failed, cancelled, interrupted. Trois tasks au plus sont actives en même temps. Aucune task n'a de Bypass.
- **Lot moteur 2** : l'outil `mcp__task__create`, que l'agent propose et que l'utilisateur approuve sur la carte d'approbation existante. Les outils `mcp__task__graph_*`, dont chaque appel devient un événement du journal.
- Les cartes d'approbation du chat (`media/chat.js`) cachent déjà « Toujours » quand une demande n'est pas mémorisable (`canRemember`).
- La coquille n'accepte qu'un seul message venant d'un cadre : `rw.attention`, avec la même origine et une source qui est un cadre connu. La barre d'état (ADR 0056, lot 6) n'existe pas encore.

L'utilisateur veut une interface sobre. Il ne veut ni bandeau, ni compteur décoratif, ni entrée « bientôt », ni doublon, ni champ inutile.

## Décision

### 1. Menu et liste
1. **Une seule vue `tasks`, avec le libellé « Tasks », dans le groupe « Travail », entre Chat et Cockpit.** La liste et la page d'une task partagent le même cadre. Il n'y a donc qu'une connexion WebSocket pour toutes les tasks.
2. **Adresse.** `/#tasks` ouvre la liste. `/#tasks/<id>` ouvre une task. La coquille transmet l'identifiant au cadre en changeant seulement le fragment de son adresse (`/view/tasks#<id>`), ce qui ne recharge pas la page. Elle valide d'abord l'identifiant avec le motif défini par le lot moteur 1. Tous les liens vers une task, dans la liste comme dans le chat, sont des liens `/#tasks/<id>` qui visent la fenêtre principale (`target="_top"`). Les boutons Précédent et Suivant fonctionnent donc. Aucun nouveau message ne passe par la coquille pour la navigation.
3. **Une ligne par task**, entièrement cliquable :
   - le titre ;
   - l'état, en mot et en icône de forme. La couleur ne porte jamais seule l'information. Les états affichés sont « en file », « en cours », « attend votre accord », « terminée », « échouée », « annulée » et « interrompue » ;
   - le projet ;
   - la cible, tronquée, avec le texte complet au survol ;
   - l'heure relative du dernier changement d'état.
   Un seul bouton contextuel suit : « Annuler » pour une task active, « Relancer » pour une task échouée, annulée ou interrompue, rien pour une task terminée.
4. **Tri et regroupement.** Les tasks actives viennent en tête : celles qui attendent votre accord, puis celles en cours, puis celles en file. Elles sont suivies des tasks finies, de la plus récente à la plus ancienne. Les tasks finies sont rangées dans un bloc repliable « Terminées », replié par défaut. Aucun filtre ni aucune recherche en V1 : ils seront ajoutés quand le volume les rendra utiles.
5. **Liste vide.** Une seule phrase : « Aucune task. Demandez-en une dans le chat. » Le mot « chat » est un lien vers `/#chat`. La liste n'a pas de bouton « Nouvelle task », parce qu'une task se lance par l'agent (ADR 0058).
6. **Accord attendu.** Une pastille numérique discrète apparaît sur l'entrée « Tasks » seulement si le nombre est supérieur à zéro (`pendingApprovalCount`). La pastille n'est accompagnée ni de bandeau ni de son. Une demande d'une task ne fait pas basculer la vue, contrairement à `rw.attention`. La ligne concernée affiche « attend votre accord » et passe en tête de liste.
7. **Annuler** demande une confirmation posée par le serveur (`host.dialogs`, oui ou non), parce que le travail en cours est perdu. **Relancer** ne demande pas de confirmation.

### 2. Page d'une task
1. **En-tête sur deux lignes.**
   - Ligne 1 : un lien « Tasks » de retour, le titre, l'état, et le bouton Annuler ou Relancer de la liste.
   - Ligne 2, en petit : l'objectif (replié s'il dépasse deux lignes), la cible, le projet et l'heure de début.
   - L'erreur s'affiche sous l'en-tête, en une ligne, et seulement pour une task échouée.
2. **Demandes d'accord en ligne, pas d'onglet.** Les demandes en attente (`approvals(id)`) s'affichent entre l'en-tête et les onglets. Elles reprennent le langage visuel des cartes du chat : l'outil, l'entrée lisible, et les boutons « Refuser » et « Accepter une fois ». Il n'y a ni « Toujours » ni Bypass. Quand aucune demande n'attend, rien n'est affiché à cet endroit.
3. **Deux onglets : Graphe (par défaut) et Journal.** Il n'y a pas d'onglet Fichiers : les résultats sont dans le projet, déjà visible ailleurs. Il n'y a pas d'onglet Approbations : les demandes sont affichées en ligne (point 2). Le graphe causal sera ajouté plus tard comme troisième onglet.
4. **Journal.** Il montre la suite des événements de la task, lue avec `events(id, sinceSeq)` :
   - les messages de l'agent ;
   - les appels d'outils, avec leur sortie repliée et plafonnée ;
   - les demandes d'accord et leur réponse.
   Le rendu est en lecture seule, avec le style des messages du chat. Chaque élément porte une ancre `seq` que le graphe peut viser. En direct, la page ne défile vers le bas que si l'utilisateur est déjà en bas.
5. **Premières secondes.** L'en-tête est affiché tout de suite. Tant que le graphe est vide, une ligne s'affiche : « En attente des premiers éléments de l'agent. » Pour une task en file, elle devient « En file : démarre dès qu'une place se libère. » La page ne simule aucun nœud.
6. **Task introuvable** (identifiant inconnu ou supprimé) : la page affiche une phrase et un lien vers la liste.

### 3. Vue graphe
1. **SVG natif, sans bibliothèque.** La disposition se fait par niveaux, de haut en bas. Le niveau d'un nœud est la longueur du plus long chemin de dérivation depuis une racine `objectif`. À un même niveau, les nœuds sont ordonnés par ordre d'arrivée. Un nouveau nœud s'ajoute donc à droite de son niveau, et **les nœuds déjà placés ne bougent jamais**. Les arêtes de dérivation sont des lignes pleines fléchées. Les arêtes de preuve sont des lignes pointillées vers le nœud prouvé. *Pourquoi* : un graphe d'exploration est presque un arbre, et une disposition par forces bougerait à chaque ajout.
2. **Types de nœuds.** Chaque type a une forme, un préfixe textuel et une couleur prise dans les variables du thème. Il n'y a jamais de code couleur seul.

   | Type | Forme | Préfixe |
   |---|---|---|
   | Objectif | rectangle arrondi à bordure épaisse | « Objectif » |
   | Hypothèse | rectangle à bordure pointillée | « Hypothèse » |
   | Fait | rectangle simple | « Fait » |
   | Finding | rectangle avec une barre d'accent à gauche | « Finding » |

   Le texte d'un nœud tient sur deux lignes au plus. Le contraste respecte le niveau AA sur le thème sombre.
3. **Détail.** Un clic sur un nœud, ou la touche Entrée sur un nœud qui a le focus, ouvre un panneau à droite. Sur un écran étroit, le panneau passe sous le graphe. Il montre :
   - le type et le titre ;
   - le contenu complet ;
   - les parents et les preuves, sous forme de liens qui sélectionnent le nœud visé ;
   - « Voir dans le journal », qui ouvre l'onglet Journal à l'ancre de l'événement source.
   La touche Échap ferme le panneau. Tout texte est inséré avec `textContent`.
4. **Navigation.** La molette zoome, sous le pointeur. Un glisser déplace la vue. Deux boutons seulement, « + » et « − », et un bouton « Ajuster ». Au clavier, la touche Tab passe d'un nœud à l'autre dans l'ordre d'arrivée, et les touches + et − zooment. Chaque nœud a un `aria-label` (type et titre).
5. **Direct sans saut.** Tant que l'utilisateur n'a ni zoomé ni déplacé la vue, elle s'ajuste seule aux ajouts. Dès qu'il l'a fait, elle ne bouge plus, et seul « Ajuster » relance l'ajustement automatique. Un nouveau nœud est surligné brièvement, sans animation si `prefers-reduced-motion` est actif.
6. **Gros graphes.** Le rendu est plafonné à 300 nœuds. Au-delà, les nœuds `fait` d'un même parent sont regroupés en un nœud « + N faits », qui se déplie au clic. Si le plafond reste dépassé, une ligne indique que le reste est dans le Journal. Le texte d'un nœud est tronqué à l'affichage. Le contenu complet n'est montré que dans le panneau de détail.

### 4. Lancement depuis le chat
1. **Carte d'approbation de `mcp__task__create`.** C'est la carte existante, avec un rendu lisible propre à cet outil. Elle a pour titre « Lancer une task » et trois champs nommés :
   - Objectif, en texte complet ;
   - Cible ;
   - Projet, avec son nom, ou « nouveau : <nom> ».
   Les boutons sont « Refuser » et « Accepter une fois ». La demande n'étant pas mémorisable, « Toujours » est absent. Le JSON brut n'est pas affiché.
2. **Après l'accord, une carte « Task lancée »** remplace le résultat brut de l'outil dans le fil. Elle porte le titre, l'état en direct (un mot) et un bouton « Ouvrir » (`/#tasks/<id>`). Quand la task attend un accord, la carte affiche « attend votre accord ». C'est ainsi que l'utilisateur resté dans le chat le voit. Rien d'autre n'est ajouté au fil : pas de message de fin, pas de résumé automatique.
3. Un refus garde le rendu normal d'une demande refusée.

## Alternatives écartées
- **Un cadre par task** : une connexion par task ouverte, et un menu qui grossirait sans fin. La liste suffit à passer d'une task à l'autre.
- **Pastille par un canal serveur → coquille** (ADR 0056, lot 6) : ce canal est plus large et n'existe pas encore. Le message `rw.badge` venant du cadre `tasks` (lot 2) est plus petit et suit la même validation que `rw.attention`. Quand le lot 6 existera, il pourra le remplacer.
- **Onglets Approbations et Fichiers** : le premier ferait doublon avec l'affichage en ligne, le second avec le projet.
- **Disposition par forces ou bibliothèque de graphe** : elle bouge à chaque ajout, et ajouterait une dépendance avec un risque de chaîne d'approvisionnement.
- **Bouton « Nouvelle task » dans la liste** : contraire à l'ADR 0058 (lancement par l'agent).

## Conséquences
- Positives : une seule vue de plus dans le menu. Les accords en attente se voient sans bandeau. Le graphe reste stable sous les yeux. Le chat reste le point d'entrée.
- Négatives : le cadre `tasks` est chargé au démarrage de la coquille pour faire vivre la pastille, ce qui coûte une connexion WebSocket de plus. `chat.js`, partagé avec l'extension, reçoit deux rendus propres au web, inertes dans l'extension.
- Dépendances envers la voie moteur, à confirmer par l'orchestrateur :
  - (a) le motif d'identifiant d'une task ;
  - (b) un nœud du graphe porte `seq` (l'événement qui l'a créé), son type, son titre, son contenu, ses parents et ses preuves ;
  - (c) le résultat de `mcp__task__create` porte l'identifiant et le titre ;
  - (d) idéalement, la racine `objectif` est créée par le moteur au démarrage de la task, à partir de son objectif.

## Plan
Chaque lot fait au plus ~600 lignes de source et laisse `pnpm check` vert. L'orchestrateur vérifie chaque lot avec Playwright, à la main. Aucun lot n'ajoute de dépendance.

Interdits communs à tous les lots :
- ne pas toucher `packages/core`, la gate, la politique, `TaskManager` ni le protocole du moteur ;
- ne pas modifier la sécurité de la coquille : CSP, nonce, authentification, `frame-ancestors`, `X-Frame-Options` ;
- aucun `innerHTML` avec des données de la task ;
- aucun chemin venu du navigateur.

### Lot 1 — Vue Tasks : liste, page, journal, accords (après le lot moteur 1)
- Objectif : décisions 1.1 à 1.5, 1.7, et la section 2 sans le graphe. L'onglet Graphe affiche son état vide.
- Fichiers :
  - `web/src/views.ts` : `tasks` dans `VIEWS`, `VIEW_LABELS`, `MENU_GROUPS` et `AVAILABLE_VIEWS`, plus le validateur `parseTasksWebMessage` ;
  - `web/src/tasks-view.ts` (nouveau) : gestionnaire sur le modèle de `cockpit.ts`, avec `registry.register` et `onChange` vers `hub.postToView` ;
  - `web/src/view-html.ts` (`renderTasks`), `web/src/server.ts` (service de la vue) ;
  - `web/public/shell.js` : transmission du fragment `tasks/<id>` au cadre ;
  - `vscode/media/tasks.js` et `vscode/media/css/tasks.css` (nouveaux) ;
  - tests `web/test/tasks-view.test.ts`, `web/test/shell.test.ts` et `vscode/test/tasks-render.test.ts` (par `runInNewContext`, comme `cockpit-render.test.ts`).
- Critères :
  - le validateur n'accepte que les messages `ready`, `open`, `cancel`, `retry` et `answer`, avec des champs exacts et un identifiant conforme au motif. Il refuse un champ en plus ainsi que les choix « always » et « bypass » ;
  - un message `answer` envoyé sur la vue `chat` est ignoré ;
  - l'ordre de tri est testé ;
  - la liste vide ne contient que la phrase et le lien ;
  - un `#tasks/<id>` mal formé retombe sur la liste ;
  - la confirmation d'annulation est posée par le serveur. Une réponse « non » n'appelle pas `cancel` ;
  - le Journal ne défile pas quand l'utilisateur n'est pas en bas ;
  - Playwright : ouvrir une task depuis la liste, revenir avec Précédent, accepter une demande, annuler puis relancer.
- Interdits : pas de filtre, pas de compteur dans la liste, pas de bouton « Nouvelle task ».

### Lot 2 — Pastille d'accord sur le menu (après le lot 1)
- Objectif : décision 1.6.
- Fichiers :
  - `web/public/shell.js` : le cadre `tasks` est préchargé et masqué ; la coquille accepte `rw.badge` ;
  - `vscode/media/tasks.js` : envoi de `rw.badge` ;
  - `web/test/shell.test.ts`.
- Critères :
  - `rw.badge` n'est accepté que du cadre `tasks`, de la même origine, avec un entier de 0 à 99 ;
  - tout autre champ ou toute autre source est ignoré ;
  - à 0, la pastille disparaît du DOM ;
  - recevoir une demande ne change pas de vue.
- Interdits : pas de son, pas de bandeau, pas de titre de page clignotant. Pas d'autre donnée transmise à la coquille.

### Lot 3 — Rendu du graphe sur données factices (en parallèle du lot moteur 2, après le lot 1)
- Objectif : section 3 complète, alimentée par des données de test.
- Fichiers :
  - `vscode/media/task-graph.js` (nouveau) : disposition pure et rendu SVG, chargé par la page de la task ;
  - `vscode/media/css/tasks.css` ;
  - `vscode/media/tasks.js` : onglet Graphe et panneau de détail ;
  - tests `vscode/test/task-graph.test.ts`, avec des jeux factices dans le test : graphe vide, arbre simple, preuves croisées, 500 nœuds.
- Critères :
  - ajouter un nœud ne change les coordonnées d'aucun nœud existant ;
  - le niveau d'un nœud est la longueur de son plus long chemin de dérivation ;
  - chaque type a sa forme et son préfixe ;
  - au-delà de 300 nœuds, les faits sont regroupés et le nombre d'éléments SVG reste borné ;
  - un contenu `<script>` est rendu en texte ;
  - le suivi automatique s'arrête après un déplacement et reprend avec « Ajuster » ;
  - les touches Échap et Entrée fonctionnent ;
  - Playwright sur un jeu factice injecté par le test.
- Interdits : aucun mode démo ni donnée factice livrée dans l'interface. Pas de bibliothèque.

### Lot 4 — Branchement du graphe réel (après le lot moteur 2 et le lot 3)
- Objectif : construire le modèle du graphe à partir des événements `mcp__task__graph_*` de la task, et le tenir à jour en direct. Ajouter le lien « Voir dans le journal ».
- Fichiers : `web/src/tasks-view.ts` (projection événements → nœuds, bornée), `vscode/media/tasks.js`, et les tests.
- Critères :
  - un événement mal formé ou trop grand est ignoré, sans casser la page ;
  - une reconnexion reprend à partir de `sinceSeq`, sans doublon ;
  - le lien vers le journal vise le bon `seq`.
- Interdits : ne pas lire le dossier de la task depuis le navigateur. Ne pas ajouter d'événement ni de `kind`, ce qui relève de la voie moteur.

### Lot 5 — Lancement depuis le chat (après le lot moteur 2 et le lot 1)
- Objectif : section 4.
- Fichiers :
  - `vscode/media/chat.js` : rendu de la carte « Lancer une task » et de la carte « Task lancée » ;
  - `media/css/chat.css` ;
  - `web/src/chat.ts` : relais de l'état des tasks citées dans le fil, en lecture seule ;
  - tests de rendu du chat et `web/test/chat.test.ts`.
- Critères :
  - la carte n'a jamais « Toujours » ;
  - les champs sont affichés en texte ;
  - « Ouvrir » vise `/#tasks/<id>` avec `target="_top"` ;
  - l'état de la carte change en direct, y compris vers « attend votre accord » ;
  - dans l'extension, sans relais d'état, la carte reste lisible et n'a pas de lien cassé.
- Interdits : ne pas modifier la gate, `canRemember` ni la politique de `mcp__task__create`. Aucune action sur une task depuis le chat autre que « Ouvrir ».

## Questions pour l'utilisateur
1. **Supprimer une task finie ?** Le `TaskManager` ne le permet pas. Recommandation : pas en V1. Les tasks finies restent repliées sous « Terminées ». Si l'utilisateur dit oui, il faut d'abord un lot moteur, puis un bouton dans la page de la task, avec une confirmation.
2. **Écrire à une task en cours** (ajouter une consigne) ? Recommandation : non en V1. La task reste autonome, et l'utilisateur intervient par les accords, l'annulation ou la relance.
3. **Afficher les tasks d'un seul projet ?** Recommandation : non. La liste montre toutes les tasks avec leur projet. Un filtre par projet sera ajouté quand il servira.
