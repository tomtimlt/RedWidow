# 0058 — Tasks indépendantes et graphe d'exploration

- Statut : accepté le 2026-12-15 (choix de l'utilisateur : graphe d'exploration d'abord ; lancement par l'agent)
- Date : 2026-12-15

## Contexte
L'utilisateur veut, comme dans Artex (`github.com/baarai/artex`), des **tasks** indépendantes : chacune a sa page, sa vue graphe, et l'on peut en lancer une depuis le chat principal.

Faits sur Artex (lecture du dépôt, documents résumés, non vérifiés ligne à ligne) : une tâche a son périmètre et ses objectifs, son budget, son propre graphe d'exploration (nœuds `goal`, `intent`, `fact`, `finding`, `hint`, arêtes `spawns`, `derived_from`, `yields`, `proves`) relié à un graphe d'actifs partagé ; un planificateur et des workers par tâche, dans des conteneurs jetables. Le transport temps réel de la vue graphe n'a pas été confirmé.

Faits sur RedWidow (explorateur) :
- Une « tâche » actuelle est une commande de fond dans une boîte (`task_start`, `core/src/tasks/tools.ts:14-29`). Son état vit dans le conteneur. Elle n'a ni identifiant ni liste côté serveur.
- Le cœur construit un graphe causal par run (`core/src/graph/build.ts:80-84`). Seule la CLI le rend. La kill chain de VS Code se fonde sur les findings (`media/studio.js:115`), pas sur ce graphe.
- Le chat web est une session unique (`web/src/chat.ts:7-8`, `vscode/src/logic/chat-host.ts:371-391`). Chaque run moteur est un processus enfant avec son journal (`engine/engine.ts:150,241-244`). Le journal n'est pas suivi en direct.
- Une vue se porte dans le web par `registry.register` (`web/src/registry.ts:23-34`) et `AVAILABLE_VIEWS` (`web/src/views.ts:40`).

## Décision
1. **Une task est un objet du serveur.** Dossier `<données>/tasks/<id>/` avec `task.json` (identifiant, titre, objectif, cible, projet, état, dates). États : `created`, `running`, `waiting` (une approbation attend l'utilisateur), `done`, `failed`, `cancelled`, `interrupted` (arrêt du serveur ; relance manuelle, pas de reprise automatique).
2. **Une task = une session d'agent indépendante.** Elle a son propre processus moteur, son journal, sa file d'approbation, son graphe, et elle est rattachée à un projet existant ou créé pour elle (ADR 0055 (projet sur le serveur, boîtes jetables)). Elle utilise la boîte préférée du projet, ou une nouvelle boîte Kali. Rien n'est partagé avec le chat principal ni avec une autre task, sauf le projet quand deux tasks le choisissent.
3. **La gate reste l'unique autorité, par task.** Une task n'hérite pas du Bypass du chat : sans Bypass, chaque demande sensible attend l'utilisateur. Les demandes en attente de toutes les tasks sont comptées dans un indicateur global.
4. **Le graphe d'une task est un graphe d'exploration** (choix de l'utilisateur) : nœuds `objectif`, `hypothèse`, `fait`, `finding`, arêtes de dérivation et de preuve. L'agent l'alimente par des outils dédiés (`mcp__task__graph_*`), journalisés comme événements (nouveaux `kind` : validateur et `KIND_CLASS` de l'export HTML, règle du dépôt). Les écritures sont bornées (taille, nombre de nœuds) et ne touchent que le dossier de la task. Le graphe causal existant (`buildGraph`) viendra ensuite comme second onglet, sans bloquer la première version.
5. **Lancement depuis le chat par l'agent** (choix de l'utilisateur) : outil `mcp__task__create` (objectif, cible, projet existant ou nouveau). Demande toujours `ask`, jamais mémorisable (comme `mcp__box__send_file`, ADR 0055). Il crée la task, la démarre en arrière-plan, et rend au chat son identifiant et le lien vers sa page. Le protocole moteur-hôte n'a qu'un couple requête/réponse, celui de l'approbation (`logic/protocol.ts:82-114`) ; on n'en ajoute pas. Le moteur et le serveur partagent le disque du conteneur : après l'accord de la gate, l'outil (code de confiance, dans le moteur) écrit atomiquement `<données>/tasks/<id>/task.json` à l'état `created`, et le `TaskManager` du serveur (balayage court du dossier) le prend. Le serveur traite ce fichier comme une entrée non fiable : schéma strict, projet existant, bornes de taille. Une task ne peut pas en créer une autre en première version (pas de cascade). L'outil est exclu explicitement de `sessionKey` (`gate.ts:146`) pour ne jamais être mémorisable.
6. **Limites de la première version.** 3 tasks actives en parallèle par défaut (réglable plus tard) ; les suivantes restent `created` et démarrent à la libération d'une place. L'arrêt du serveur interrompt les tasks. Pas de budget en jetons au départ (annulation manuelle).
7. **Pas de multi-utilisateur** : toutes les tasks appartiennent à l'unique utilisateur (ADR 0054 (interface web Docker mono-utilisateur)).

## Alternatives écartées
- **Plusieurs agents dans un seul moteur** : un blocage ou un crash toucherait toutes les tasks, et la gate devrait distinguer les files.
- **Graphe causal seul** : disponible vite, mais moins parlant pour un pentest (choix de l'utilisateur).
- **Planificateur autonome avec workers à la Artex** : trop lourd pour une première version ; la task garde un agent unique et ses approbations.

## Conséquences
- Positives : tasks isolées, relançables, observables ; un graphe lisible ; réutilise le moteur, la gate, les projets et les boîtes.
- Négatives : plusieurs processus moteur en parallèle (mémoire, appels au modèle facturés en parallèle) ; il faut refactorer le chat web (session unique) en fabrique de sessions ; nouveaux outils et événements à sécuriser ; l'agent doit bien alimenter le graphe (qualité dépendante du prompt).
- Risques : une task qui boucle consomme sans limite tant qu'aucun budget n'existe (d'où l'annulation manuelle et le plafond de tasks actives) ; une approbation oubliée bloque une task (d'où l'indicateur global).

## Précisions de vocabulaire
`task_start` (commande de fond dans une boîte) garde son nom ; dans l'interface, « task » désigne la session d'agent de cet ADR. Les outils de cet ADR sont sous `mcp__task__`.

## Plan
1. Faits d'architecture : faits.
2. Lot moteur 1 : `TaskManager` du serveur, fabrique de sessions, états, journal par task, flux en direct, limite de parallélisme.
3. Lot moteur 2 : outils `mcp__task__create` et `mcp__task__graph_*`, politique `ask` / bornes, événements du graphe.
4. Cadrage produit (`cadre`), puis lots produit (`surface`) : liste des tasks, page d'une task (graphe, journal, approbations, terminal du moteur), lancement depuis le chat.
