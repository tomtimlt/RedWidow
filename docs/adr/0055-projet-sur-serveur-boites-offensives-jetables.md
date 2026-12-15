# 0055 — Le projet vit sur le serveur ; les conteneurs sont des boîtes offensives jetables

- Statut : accepté le 2026-12-15 (remplace l'ADR 0053 et, de l'ADR 0035, le partage du dossier projet avec le conteneur)
- Date : 2026-12-15

## Contexte
Avec l'interface web (ADR 0054 (interface web en conteneur Docker)), l'utilisateur veut un autre modèle. Le projet est la donnée durable, stockée sur le serveur. Les conteneurs Kali et Exegol sont des outils : on les crée, on s'en sert, on les détruit sans rien perdre.

Faits du code :
- Un projet exige au moins un conteneur : `assertContainers` lève `project.containerRequired` (`packages/core/src/project.ts:425-434`). Ce contrôle est appelé par `createProject`, `createManagedProject`, `adoptProjectDirectory` et `registerImportedProject`.
- Le moteur refuse un tour si le partage du conteneur ne contient pas le projet. C'est fait dans `prepareContainerProjectWorkspace` (`project-workspace.ts:305-352`), appelé depuis `engine/main.ts:153-179`, qui lève `project.workspaceNotMounted`.
- Les commandes passent par `docker exec --workdir /workspace` (`core/src/docker/client.ts:604-670`) et par l'API Kali avec `cd /workspace` (`core/src/kali/api.ts:114-118`). Les fichiers produits reviennent par le montage du dossier projet lui-même (ADR 0035 (workspace projet partagé), `docker/output-capture.ts:16`).
- Le `cwd` du moteur et de la gate est le dossier du projet sur l'hôte (`engine/main.ts:115-124`, `engine.ts:284-312`).

## Décision
1. **Projet autonome.** Un projet est un dossier sous la racine des projets du serveur (`<données>/projects/<slug>/`, avec les sous-dossiers usuels). Il n'exige aucun conteneur : `containers` devient facultatif, et `project.containerRequired` ainsi que `projectPlacement` sont retirés. Le `cwd` du moteur et de la gate reste le dossier projet.
2. **Boîte jetable.** Une boîte (Kali ou Exegol) se crée, se démarre, s'arrête et se détruit depuis l'interface, sans aucun lien obligatoire avec un projet. Elle ne monte jamais un dossier projet. Elle monte seulement son propre dossier d'échange `<données>/boxes/<nom>/` sur `/workspace`. Ce dossier est détruit avec la boîte après confirmation.
3. **Choix de la boîte au tour.** Un projet mémorise une boîte préférée, facultative. Au lancement d'une conversation, l'utilisateur choisit une boîte démarrée ou aucune. Sans boîte, les outils offensifs ne sont pas proposés, et l'agent travaille seulement dans le projet.
4. **Rapatriement des résultats.** Après chaque commande dans une boîte, le moteur copie dans `<projet>/outputs/<boîte>/` les fichiers nouveaux ou modifiés de `/workspace/outputs`. La copie est bornée en taille et en nombre, ne suit pas les liens symboliques et refuse les noms dangereux. C'est le moteur qui copie, pas l'agent. Un résultat ne dépend donc jamais de la survie de la boîte.
5. **Envoi vers la boîte.** Un fichier du projet n'entre dans une boîte que par une action explicite : un outil dédié, soumis à la gate. Il est copié dans `/workspace/inputs/`.
6. **Chemins en conteneur.** Quand le serveur tourne lui-même en conteneur et crée les boîtes via le démon de l'hôte, `<données>` est monté au même chemin absolu dans le serveur et sur l'hôte. Ainsi, la source des montages des boîtes est valide pour le démon.
7. **Accès au démon Docker (corrigé le 2026-12-15 par l'ADR 0057 (image Docker)).** Le texte initial de ce point promettait un moteur sans accès au socket ; c'était faux, car les outils d'exécution dans les boîtes tournent dans le processus du moteur et lancent le binaire `docker` (`engine/main.ts:104`, `runner-options.ts:30-32`, `docker/client.ts:497-501`). Dans l'image, le serveur et le moteur ont donc le même accès à Docker que l'extension VS Code aujourd'hui. La gate reste l'unique autorité : les `docker run` donnant accès à l'hôte restent refusés par la politique. Le durcissement par un proxy Docker filtré est reporté (ADR 0057).
8. **Invariants inchangés.** La gate, la politique, les règles `docker run`, les chemins sensibles et `mountExposesSensitive` (appliqué au dossier d'échange) sont conservés.

## Alternatives écartées
- Monter le dossier projet dans la boîte, comme aujourd'hui : la boîte n'est alors plus jetable, et un outil offensif écrit directement dans le projet.
- Copie seulement à la demande : on perd des résultats si la boîte est détruite avant l'import.
- Garder un projet par conteneur : c'est contraire au besoin exprimé.

## Conséquences
- Positives : les projets survivent à toute boîte. Une boîte compromise ou cassée se détruit sans perte. Une seule racine de données est à sauvegarder.
- Négatives : il faut une étape de copie après chaque commande, et donc un coût sur les gros résultats, d'où les bornes. Les tests qui figent l'ancienne règle sont réécrits (`core/test/managed-project.test.ts`, `project-folders.test.ts`, `project-workspace.test.ts`, `no-container.test.ts`, `vscode/test/engine.test.ts`, `project-container-link.test.ts`, `cockpit-render.test.ts`).
- Migration : les projets existants restent en place. Un projet lié à un conteneur garde cette boîte comme préférée. Leur dossier n'est ni déplacé ni supprimé.

## Plan
1. Cœur : modèle de projet sans conteneur obligatoire, retrait du contrôle de partage au tour, racine des projets.
2. Exécution : dossier d'échange par boîte, rapatriement borné après chaque commande, outil d'envoi soumis à la gate.
3. Cockpit (web et extension) : listes séparées des projets et des boîtes, choix de la boîte au tour (cadrage produit).
4. Conteneur serveur : voir l'ADR 0057 (image Docker) : mêmes droits que VS Code, montage des données au même chemin absolu que sur l'hôte.
