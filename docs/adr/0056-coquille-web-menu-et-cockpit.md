# 0056 — Coquille web avec menu, et cockpit « projets et boîtes »

- Statut : accepté le 2026-12-15, avec les réponses de l'utilisateur (voir « Décisions de l'utilisateur »)
- Date : 2026-12-15

## Contexte
L'ADR 0054 (interface web en conteneur Docker) prévoit une page principale avec un menu latéral qui remplace la barre latérale de VS Code. L'ADR 0055 (projet sur le serveur, boîtes jetables) sépare le projet, qui est la donnée durable, des boîtes Kali et Exegol, qui sont jetables. Les lots 1 à 5 de ces ADR sont faits : serveur, chat web, projet autonome, rapatriement des résultats et outil d'envoi vers une boîte.

Faits du code :
- `/` sert un menu provisoire fait de simples liens (`web/src/pages.ts:56`). `/view/<nom>` ne sert que le chat. Les autres vues renvoient 501 (`web/src/server.ts:296`). Les vues sont interdites en cadre (`X-Frame-Options: DENY`, `frame-ancestors 'none'`, `view-html.ts:24`).
- Le moteur du chat s'arrête dès que le dernier onglet du chat se ferme (`web/src/chat.ts:32-36`). Une navigation pleine page vers une autre vue arrête donc le moteur et éteint le Bypass.
- Les dialogues de l'hôte vont au client le plus récent (`web/src/dialogs.ts:61`). Ils s'affichent dans la page de la vue, avec le shim (`public/vscode-shim.js:131`).
- Le cockpit actuel (`vscode/src/logic/cockpit.ts`, `media/cockpit.js`) suit encore le modèle « projet dans le conteneur » : `mountIssue`, `dismissMountIssue`, `relocateProject` (`project-relocate.ts`), `compatible` et `projects` calculés par le partage (`projectInSharedFolder`), `linkedBanner.workspace`, et le titre « Ce conteneur ne voit pas le dossier du projet ». Depuis le lot 3 de l'ADR 0055, ce code est mort.
- Le moteur lit les boîtes autorisées dans `containers` du projet actif, à chaque consigne (`engine/main.ts:107-119`). `send_file` vérifie que la boîte fait partie de cette liste (`core/src/docker/box-send.ts:182`). Choisir la boîte d'un projet revient donc à écrire `containers` et `primary` du projet, sans changer le protocole du moteur.
- La création d'une boîte Exegol passe par un terminal VS Code interactif (`extension.ts:1812`). La création Kali est non interactive, avec une progression (`extension.ts:1848-1927`). La suppression d'un conteneur conserve aujourd'hui les dossiers de l'hôte (`container-remove.ts`).
- La racine des boîtes est un réglage machine (`containers.root`, `extension.ts:1500`). Dans le web, elle doit être fixe : `<données>/boxes`.

## Décision

### 1. Coquille
1. **Un cadre par vue, conservé.** `/` affiche le menu et une zone de contenu. Chaque vue est chargée dans un `<iframe>` vers `/view/<nom>` à sa première ouverture. Ensuite, elle est seulement masquée (`hidden`), jamais déchargée. Le chat garde ainsi son moteur, son Bypass et ses demandes d'approbation quand on passe au cockpit. Recharger la coquille ferme tout, comme aujourd'hui.
2. **Cadrage autorisé seulement pour les vues.** Les `/view/*` passent à `frame-ancestors 'self'` et `X-Frame-Options: SAMEORIGIN`. Connexion, configuration et coquille restent à `DENY` et `'none'`. La coquille a sa propre CSP par nonce (`script-src 'nonce-…'`, `frame-src 'self'`, `style-src 'self'`, `form-action 'self'`), et un seul script statique `/static/shell.js`. Aucune bibliothèque n'est ajoutée.
3. **Menu, ordre et groupes.**
   - « Travail » : Chat, Cockpit (projets et boîtes), Sessions.
   - « Mission » : Programme, Engagement, Studio (avec le graphe), Visionneuse.
   - En pied de menu : Réglages, puis « Se déconnecter » (formulaire POST existant).
   
   Une vue non migrée reste visible, avec la mention « bientôt ». Elle n'est ni cliquable ni chargée (`aria-disabled="true"`). Le 501 n'est plus jamais affiché dans le cadre.
4. **État actif et adresse.** La vue active est dans le fragment (`/#cockpit`). Elle porte `aria-current="page"`. Les boutons Précédent et Suivant du navigateur changent de vue. La page d'accueil par défaut est toujours le Chat (voir « Chat libre »). Un fragment valide l'emporte toujours.
5. **Clavier.** Le menu est une liste de liens dans `<nav>`. Il y a un lien d'évitement « Aller au contenu ». Après un changement de vue, le focus va au cadre. Pas de raccourcis globaux en V1, car les cadres captent les touches.
6. **Écran étroit (< 720 px).** Le menu devient une barre en haut, avec un bouton « Menu » (`aria-expanded`) qui ouvre la liste par-dessus le contenu. Choisir une vue referme la liste.
7. **Attention.** Quand un cadre masqué reçoit un dialogue (`rw.dialog`), le shim prévient la coquille par `window.parent.postMessage({type:"rw.attention", view}, location.origin)`. La coquille affiche alors cette vue. Elle n'accepte que ce message, avec l'origine identique et une source qui est l'un de ses cadres. Aucune autre donnée ne transite par la coquille.
8. **Barre d'état permanente (lot 6).** En pied de menu, on voit l'état du moteur (arrêté, prêt, tour en cours), le projet actif, la boîte choisie et le nombre d'approbations en attente, sous forme de pastille sur « Chat ». **Le Bypass actif est toujours visible**, avec son échéance. Ces informations arrivent par un canal serveur → coquille en lecture seule, qui n'accepte aucun message entrant. Ce n'est pas dans la V1 de la coquille.

### 2. Cockpit (modèle partagé par l'extension et le web)
1. **Deux listes séparées.**
   - Projets : nom, actif ou non, boîte préférée et son état (démarrée, arrêtée, absente, aucune), et les lignes programme et engagement du projet actif (déjà présentes).
   - Boîtes : nom court, famille, image, état, et état du dossier d'échange. Cet état vaut « ok », « manquant » ou « ancien montage ». « Ancien montage » signifie que le montage n'est pas sous la racine des boîtes : c'est un conteneur d'avant l'ADR 0055. Il porte le conseil « recréez la boîte ». Pour chaque boîte, on indique aussi les projets qui la préfèrent.
2. **Actions sur les projets.** Créer (un nom seulement : le serveur choisit `<données>/projects/<slug>`). Activer, avec les mêmes règles que l'extension : refus pendant un tour, Bypass coupé. Choisir la boîte préférée (liste des boîtes, ou « aucune »). Supprimer un projet efface son dossier (décision Q1, règles en 3.7).
3. **Actions sur les boîtes.** Créer une boîte Kali (nom facultatif, image prise dans la liste proposée). Démarrer, arrêter, détruire. La destruction supprime le conteneur, puis son dossier d'échange.
4. **Boîte du tour = boîte préférée du projet.** Le chat affiche dans son en-tête un sélecteur « Boîte : <nom> | aucune », réservé aux boîtes démarrées. Il est désactivé pendant un tour. Choisir une boîte écrit `containers = [boîte]` et `primary = boîte` sur le projet actif. Choisir « aucune » écrit `containers = []`. La boîte préférée est donc la dernière choisie, et le moteur la relit à la consigne suivante. Une boîte arrêtée ou détruite reste affichée comme préférée, marquée « arrêtée » ou « absente », mais n'est pas proposée au tour.
5. **Terminal.** Dans le web, le bouton « Terminal » est remplacé par « Copier la commande ». Il copie `docker exec -it <nom> bash`, construit par le serveur à partir du nom listé. Le serveur ne l'exécute jamais. L'extension garde son terminal. La charge utile porte `capabilities: { terminal, copyExec, createExegol }`, ce qui permet à `cockpit.js` de n'afficher que ce que l'hôte sait faire.
6. **Exegol dans le web.** Démarrer, arrêter, détruire et choisir une boîte Exegol existante : oui. Création : reportée (`createExegol: false`), décision Q2.
7. **Retiré du cockpit (code mort).** Le bandeau « conteneur non monté » (`mountIssue`, `dismissMountIssue`, `CockpitMountIssue`). L'action « déplacer dans un conteneur » (`relocateProject`, `project-relocate.ts` et son test). Le calcul « projets dans le partage » (`projects` par `projectInSharedFolder`, `compatible`, `canLink` et `linkTitle` fondés sur le partage). Le chemin de projet dans `linkedBanner`. Le bouton « Lier » au sens « le conteneur voit le projet », remplacé par le choix de boîte préférée. Le relais moteur de `project.workspaceNotMounted` (`protocol.ts`, `controller.ts`) relève de la voie moteur : il est signalé à l'orchestrateur et n'est pas retiré par `surface`. Le cas `unassociated` du studio est traité avec la vue studio.

### 3. Règles de sécurité de l'interface
1. Les actions sur les boîtes (création, démarrage, arrêt, destruction) et sur les projets n'existent que dans le gestionnaire de la vue `cockpit`. Elles se déclenchent sur un message validé d'une session authentifiée, donc sur un clic humain. Aucun message du moteur ni du chat ne les déclenche. Le moteur n'a pas accès au démon Docker (ADR 0055, point 7).
2. La destruction d'une boîte demande une confirmation **posée par le serveur** (`host.dialogs`) au client qui a cliqué. Il faut saisir le nom exact de la boîte : une saisie différente annule. Le message de confirmation dit que le dossier d'échange sera supprimé, et que seul `outputs/` a déjà été rapatrié dans les projets.
3. Le navigateur n'envoie jamais de chemin. Les messages ne portent que des noms (même motif que `CREATE_NAME`), une référence d'image prise dans la liste et un identifiant de projet (UUID). Le serveur décide `<données>/boxes/<dossier>` et `<données>/projects/<slug>`. Le cockpit web n'utilise jamais `pickPath`. La racine des boîtes n'est pas un réglage modifiable depuis le navigateur.
4. Le dossier d'échange n'est supprimé qu'après la suppression réussie du conteneur, et seulement si trois conditions sont réunies : son `realpath` est un enfant direct du `realpath` de `<données>/boxes`, l'entrée n'est pas un lien symbolique, et aucun conteneur listé ne monte encore ce dossier. Sinon, le dossier est conservé et l'échec est affiché. Un conteneur d'ancien montage n'entraîne jamais de suppression de dossier.
5. Une boîte ne monte jamais un dossier projet : la source de création est le dossier d'échange réservé.
6. Les invariants restent inchangés : la gate est l'unique autorité, le Bypass n'est jamais persisté, les chemins sensibles ne sont pas mémorisables. Changer de projet coupe le Bypass.

7. **Suppression d'un projet (décision Q1 : effacer le dossier).** Même confirmation que pour une boîte : saisie du nom exact, posée par le serveur. Refusée pendant un tour et pour le projet actif. Le dossier n'est effacé que si son `realpath` est un enfant direct du `realpath` de `<données>/projects`, n'est pas un lien symbolique et ne contient aucun lien sortant suivi (suppression sans suivre les liens). Un projet adopté depuis un dossier hors de `<données>/projects` n'est **jamais** effacé : il est seulement retiré de la liste. L'entrée du registre n'est retirée qu'après l'effacement réussi. Les journaux et les résultats rapatriés du projet sont dans le dossier, donc effacés avec lui, et le message de confirmation le dit.

### 4. Chat libre, campagne et tâches (précision de l'utilisateur)
1. **Le chat est libre, comme dans Artex.** Il s'ouvre sans projet et sans boîte, et l'on peut y parler de n'importe quoi. C'est la page d'accueil. Sans projet, le moteur travaille dans un espace neutre `<données>/chat/` (dossier réservé au serveur, validé comme tout dossier de travail, sans accès au dossier des projets). La gate et la politique s'appliquent comme partout. Sans boîte, les outils offensifs ne sont pas proposés.
2. **Campagne et tâches depuis le chat.** Ce n'est pas un bouton « lancer » : l'utilisateur le demande dans la conversation, et l'agent agit avec ses outils, sous la gate. Une campagne est un plan approuvé par empreinte et rattaché à un projet : l'agent le rédige (`program_draft`), l'utilisateur l'approuve dans les vues Programme et Engagement, puis l'agent avance les étapes (`record_step`, toujours demandé). Une tâche est une commande longue en arrière-plan dans une boîte (`task_start`, toujours demandé et non mémorisable) : elle exige un projet et une boîte. Quand la conversation demande l'un des deux sans projet actif, l'interface propose de choisir ou de créer un projet (un nom seulement), puis la conversation continue dans ce projet. Rien ne démarre sans réponse humaine.
3. **Faits établis (2026-12-15).** Sans projet actif, le moteur ne refuse rien : il garde le dossier de départ du `start` (`engine/main.ts:113-121`, `engine.ts:249-256`), sans conteneur ni campagne, et la gate reçoit ce dossier (`engine.ts:276-282`). Le moteur relit le projet actif à chaque consigne (`main.ts:135-145`) ; le dossier de la gate, lui, n'est fixé qu'au démarrage du moteur. Le web passe aujourd'hui `REDWIDOW_WORKSPACE` ou le dossier courant (`web/src/chat.ts:23`, `config.ts:51`) : il doit passer `<données>/chat/`. Changer de projet pendant une session peut refuser un tour (`main.ts:148-149`) : à vérifier au lot, en redémarrant le moteur au changement de projet.

## Décisions de l'utilisateur (2026-12-15)
- **Q1** : supprimer un projet efface son dossier (règles en 3.7).
- **Q2** : création de boîtes Kali seulement en V1. Les boîtes Exegol existantes restent pilotables.
- **Q3** : une boîte préférée par projet, valable pour toutes ses conversations.
- **Q4** : barre d'état au lot 6.
- **Chat libre** : section 4.

## Alternatives écartées
- **Navigation pleine page avec le menu injecté dans chaque vue** : chaque changement de vue fermerait le WebSocket du chat, ce qui arrêterait le moteur et éteindrait le Bypass.
- **Application d'une seule page qui charge les `media/*.js` dans le même document** : les scripts supposent un document à eux (identifiants, `message` global, CSS). Il faudrait les réécrire.
- **Cockpit web distinct de `cockpit.js`** : deux écrans divergeraient, ce qui est contraire à l'ADR 0054.
- **Boîte préférée et boîte du tour séparées** : il faudrait un nouveau champ dans le protocole du moteur, pour un seul utilisateur qui choisit de toute façon avant de parler.
- **Terminal web (xterm et pseudo-terminal)** : une bibliothèque de plus, et un shell sur la boîte ouvert depuis le navigateur. Hors V1.

## Conséquences
- Positives : le chat survit aux changements de vue. Le cockpit reflète le modèle de l'ADR 0055 dans les deux hôtes. Le code mort lié à l'ADR 0053 disparaît.
- Négatives : plusieurs WebSocket sont ouverts (une par vue ouverte, dans la limite de 32 du serveur). Le shim et la coquille ont un petit protocole `rw.attention` à tenir. La boîte d'un projet change pour toutes ses conversations.
- Risques : l'ouverture du cadrage, limitée à `'self'` et aux seules vues. La suppression récursive d'un dossier sur le serveur : ses règles (point 3.4) sont contrôlées par l'orchestrateur à la revue.

## Plan
Chaque lot fait au plus ~600 lignes de source, laisse `pnpm check` vert et garde l'extension fonctionnelle. La vérification Playwright se fait à la main par l'orchestrateur, avec l'outil de navigateur, sur un serveur local. Aucune dépendance n'est ajoutée.

### Lot 1 — Coquille avec menu
- Objectif : la décision 1, points 1 à 7. Le chat est la seule vue active, les autres sont marquées « bientôt ».
- Fichiers : `web/src/pages.ts` (coquille), `web/src/server.ts` (CSP de `/`, en-têtes de cadrage des `/view/*`, page par défaut), `web/src/view-html.ts` (`frame-ancestors 'self'`), `web/src/views.ts` (groupes, libellés, état « disponible »), `web/public/shell.js` (nouveau), `web/public/theme.css`, `web/public/vscode-shim.js` (`rw.attention`), tests `web/test/view.test.ts` et `ws.test.ts`.
- Critères : `/` renvoie une CSP avec nonce et `frame-src 'self'`. `/view/chat` autorise `'self'`, `/login` reste `DENY`. Une vue « bientôt » n'a pas de lien. `#cockpit` est actif au premier rendu sans projet. Le message `rw.attention` est ignoré s'il vient d'une autre origine. Playwright : passer du Chat à une autre entrée puis revenir garde la conversation et le moteur. Retour arrière du navigateur. Menu étroit à 600 px. Déconnexion.
- Interdits : pas de framework. Pas de `'unsafe-inline'`. Pas de cadrage pour `/login`, `/setup` ni `/`. Pas de changement du chat.

### Lot 2 — Modèle du cockpit et retrait du code mort (partagé)
- Objectif : les décisions 2.1 et 2.7, et le champ `capabilities` (2.5), dans l'extension. L'extension garde terminal et création Exegol.
- Fichiers : `vscode/src/logic/cockpit.ts` (charge utile en deux listes, parseur), `vscode/media/cockpit.js`, `media/css/cockpit.css`, `extension.ts` (gestionnaire du cockpit seulement), suppression de `logic/project-relocate.ts` et de `test/project-relocate.test.ts`, tests `cockpit.test.ts` et `cockpit-render.test.ts`.
- Critères : plus aucune occurrence de `mountIssue`, `relocateProject` ou `dismissMountIssue` dans le cockpit. L'état du dossier d'échange (ok, manquant, ancien montage) est testé. Le parseur refuse `relocateProject`. Le rendu sans `capabilities.terminal` ne montre pas de bouton Terminal.
- Interdits : ne pas toucher `protocol.ts`, `controller.ts` ni `engine/`. Le retrait de `workspaceNotMounted` est signalé à l'orchestrateur. Ne pas toucher le studio.

### Lot 3 — Cockpit web : lecture et pilotage des boîtes
- Objectif : brancher la vue `cockpit` dans le web. Liste, actualisation, démarrage, arrêt, « Copier la commande », destruction avec confirmation par le nom et suppression du dossier d'échange (décision 3).
- Fichiers : `web/src/cockpit.ts` (nouveau, sur le modèle de `chat.ts`), `web/src/server.ts` (service de la vue), `web/src/views.ts` (validateur), `web/src/config.ts` (racine `<données>/boxes`), un utilitaire de suppression du dossier d'échange dans `web/src`, tests `web/test/cockpit.test.ts`.
- Critères : un message `createKali` envoyé sur la vue `chat` est ignoré. Une confirmation avec un nom différent n'entraîne aucune suppression. Un lien symbolique, un dossier hors racine ou un ancien montage n'entraînent aucune suppression. Un message portant un chemin est refusé. Les tests utilisent un faux client Docker. Playwright : arrêter puis démarrer une boîte, et détruire une boîte en vérifiant le dossier.
- Interdits : pas de terminal ni de `pickPath`. Pas d'accès Docker depuis le moteur. Ne pas modifier `removeListedContainer` sans le signaler.

### Lot 4 — Cockpit web : création de boîte Kali et projets
- Objectif : créer une boîte Kali (progression et annulation) dans `<données>/boxes`. Créer un projet par son nom. Activer un projet avec les règles de l'extension (refus pendant un tour, Bypass coupé). Supprimer un projet : effacement du dossier avec les règles du 3.7.
- Fichiers : `web/src/cockpit.ts`, extraction de la progression d'opération d'`extension.ts` vers `vscode/src/logic/` si elle sert aux deux hôtes, `vscode/src/logic/project-controls.ts`, et les tests.
- Critères : la source du montage est sous `<données>/boxes`. La suppression d'un projet : nom différent → rien ; projet actif ou tour en cours → refus ; dossier hors `<données>/projects` ou lien symbolique → entrée retirée sans effacer ; un lien sortant dans le dossier n'est pas suivi. L'image est hors de la liste → refus. Le nom de projet invalide → refus sans dossier créé. Une activation pendant un tour est refusée. Le Bypass est éteint après une activation.
- Interdits : pas de création Exegol. Aucun chemin venu du navigateur.

### Lot 5 — Boîte du tour et boîte préférée
- Objectif : la décision 2.4. Sélecteur dans l'en-tête du chat (les deux hôtes), et choix de la boîte préférée depuis la liste des projets du cockpit.
- Fichiers : `vscode/media/chat.js`, `vscode/src/logic/chat-host.ts` et son validateur (`approval.ts`), `vscode/src/logic/cockpit.ts`, `media/cockpit.js`, et les tests.
- Critères : choisir une boîte écrit `containers` et `primary`. « Aucune » vide la liste. Le sélecteur est désactivé pendant un tour. Une boîte arrêtée n'est pas proposée. Le validateur refuse un nom absent de la liste. Playwright : avec « aucune », l'agent ne voit pas les outils offensifs.
- Interdits : ne pas modifier le protocole du moteur. Si `link` du cœur refuse encore une boîte au nom du partage, s'arrêter et le signaler.

### Lot 6 — Barre d'état de la coquille
- Objectif : la décision 1.8 (moteur, projet, boîte, Bypass et échéance, pastille d'approbations).
- Fichiers : `web/src/server.ts` (canal coquille en lecture seule), `web/src/chat.ts` (diffusion de l'état), `web/public/shell.js`, et les tests.
- Critères : le canal refuse tout message entrant. Le Bypass actif reste visible depuis n'importe quelle vue. La pastille disparaît après une réponse.
- Interdits : ne pas exposer de secret ni l'e-mail du compte. Pas d'action depuis la barre.

### Lot 7 — Chat libre, campagne et tâches (voie moteur puis surface)
- Objectif : la section 4. D'abord un lot moteur pour `dev` : conversation sans projet dans `<données>/chat/`, après lecture des faits (4.3). Ensuite un lot interface : choix ou création de projet au moment de lancer une campagne ou des tâches.
- Critères : le chat s'ouvre sans projet ni boîte ; l'espace neutre refuse les chemins sensibles et les liens ; aucune campagne ni tâche ne démarre sans action humaine.
- Interdits : ne pas affaiblir la gate. Ne pas donner à l'espace neutre l'accès au dossier des projets.

Suite : sessions, programme et engagement, studio (avec le retrait d'`unassociated`), visionneuse, réglages. Chaque vue fait l'objet d'un cadrage court et d'un lot sur le modèle du lot 3.
