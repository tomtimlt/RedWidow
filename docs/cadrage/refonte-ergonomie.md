# Cadrage : refonte ergonomique de l'extension VS Code

Branche : `feat/refonte-ergonomie`. Voie produit (`cadre` → `surface`). Aucune fonction ne disparaît :
on réduit les entrées et on range.

## 1. Décision

Trois espaces et des réglages, chacun derrière une seule porte.

| Espace | Rôle | Contenu |
|---|---|---|
| **Chat** (vue latérale et panneaux) | Faire | Conversation, historique, sessions, commandes « / » |
| **Mission** (un panneau à onglets, `redwidow.mission`) | Suivre et prouver | Vue d'ensemble · Kill chain · Toile · Preuves et audit · Rapport |
| **Cockpit** (panneau existant) | Outiller | Conteneurs, terminaux, environnement, processus |
| **Réglages** (panneau existant, périmètre réduit) | Configurer | Fournisseurs, Intégrations, Apparence (langue comprise), Système, Atlas |

Mécanisme du panneau Mission : **un seul onglet d'éditeur dont le contenu change**. L'hôte remplace
`webview.html` par la page de l'onglet choisi et rebranche le gestionnaire de messages de cette page.
Chaque page garde son script, sa CSS et son protocole. Une barre de navigation commune (deux niveaux),
rendue côté hôte, est injectée en tête de chaque page.

### Pourquoi, et alternatives écartées

- **Une seule webview qui charge tous les scripts** : écartée. Il faudrait fusionner sept protocoles et
  sept scripts dans un même document, ce qui fait courir le risque de casser la CSP et les états. Le
  lot serait aussi trop gros pour `surface`.
- **Garder les panneaux séparés et ajouter seulement une barre de liens entre eux** : écartée comme
  cible, parce qu'il resterait six onglets d'éditeur à gérer. Elle sert de repli pendant la migration :
  un onglet pas encore migré ouvre son ancien panneau.
- **Choix retenu** (contenu du panneau changé par l'hôte) : un seul onglet pour la Mission, et aucune
  page à réécrire. Coût : remanier `extension.ts` pour que chaque gestionnaire puisse s'attacher à
  n'importe quel panneau (lots 8 et 9), et recharger la page à chaque changement d'onglet. Les pages
  se réhydratent déjà sur `ready`/`refresh`. Un état purement visuel qui serait perdu (disposition de
  la Toile) est gardé par l'hôte.

### Règles transverses (tous les lots)

- La navigation (`missionNav`, commande « / », pastille MODE, suggestions d'accueil) n'envoie que des
  **identifiants**. L'hôte les valide contre une liste fermée. Tout identifiant inconnu est ignoré.
- Le Bypass passe toujours par la confirmation hôte et le choix de durée (`src/logic/bypass.ts`). Un
  clic dans la webview ne fait que *demander*.
- CSP inchangée : pas de style inline, pas de `on*=`, nonce. Mouvement réduit (`css-motion.test.ts`)
  et contraste élevé (`contrast.test.ts`) restent verts.
- Tout nouveau libellé est en fr complet et en en, dans `packages/messages`, puis
  `node scripts/sync-ui-i18n.mjs` régénère `media/i18n.js`.
- Aucun secret ni aucune entrée brute d'outil n'est envoyé à la webview pour les résumés. On part de
  l'événement déjà masqué par le recorder.

### Inventaire avant → après (aucune perte)

**Commandes (37, `extension.manifest.json:25-186`).** « Palette » = visible dans la palette après la
refonte. « Alias » = enregistré, fonctionnel, masqué (`when: false`).

| Commande | Avant | Après |
|---|---|---|
| `openChat` | palette, Alt+J N, menus | palette, Alt+J N |
| `focusChat` | masquée, Alt+J C | inchangé (Alt+J C) |
| `launcher` | palette, Alt+J Alt+J, menus | palette, Alt+J Alt+J, lanceur réordonné par espace |
| `openMission` (nouvelle) | — | palette, Alt+J M, porte view/title et editor/title |
| `openCockpit` | palette, Alt+J K, menus | palette, Alt+J K, porte |
| `openStudio` | palette (« Réglages »), Alt+J S, menus | palette, Alt+J S, porte |
| `openTerminal` | masquée, Alt+J T, menus | masquée, Alt+J T, Cockpit, `/terminal` |
| `openProgram` | palette, menus | alias → Mission › Vue d'ensemble › Fiche programme ; `/programme` |
| `openEngagement` | palette | alias → Mission › Vue d'ensemble › Engagement ; `/engagement` |
| `openKillchain` | masquée, Alt+J G, menus | alias → Mission › Kill chain ; `/killchain` |
| `openToile` | masquée, tools-pop | alias → Mission › Toile › Graphe ; `/toile` |
| `openMonitor` | masquée, Alt+J M, menus | alias → Mission › Toile › Liste ; `/monitor` |
| `previewReport` | masquée | alias → Mission › Rapport ; `/rapport` |
| `openSessions` | palette, Alt+J E, menus | alias ; Chat › Historique › « Toutes les sessions » ; `/sessions` |
| `openAudit` | masquée | alias → Mission › Preuves et audit ; `/audit` |
| `listProjectEvidence` | masquée | Mission › Preuves et audit ; `/preuves` |
| `captureEditorEvidence`, `captureTerminalEvidence` | palette | palette, Mission › Preuves et audit, `/preuve` |
| `exportAudit` | masquée | palette, Mission › Preuves et audit |
| `exportReport`, `exportAttackFlow` | masquées | `exportReport` en palette ; les deux dans Mission › Rapport |
| `exportKillchain` | masquée | Mission › Kill chain (bouton existant) |
| `missionContext` | palette | palette, `/contexte` |
| `prepareMission`, `openWorkspace`, `chooseProfile` | masquées | Mission › Vue d'ensemble › Projet (action principale ou menu « … ») |
| `trustRepoPolicy` | palette | palette (action de sécurité, reste visible), Réglages › Système |
| `exportChat` | palette, menu « + » | palette, menu « … » de l'en-tête du chat, `/exporter` |
| `configureProvider`, `setToken`, `clearToken` | 1 masquée, 2 palette | Réglages › Fournisseurs ; `setToken`/`clearToken` restent en palette (clavier) |
| `configureIntegrations`, `configureBurp`, `testBurp` | masquées | Réglages › Intégrations |
| `choosePalette` | masquée | Réglages › Apparence |
| `diagnostic` | palette | palette, Réglages › Système |
| `disableBypass` | masquée | pastille MODE (« Arrêter le Bypass »), barre d'état inchangée |
| `revealPendingApproval` | masquée | inchangé (notification, barre d'état) |

**Panneaux (11).**

| Avant | Après |
|---|---|
| Chat (vue + panneaux) | Chat |
| Cockpit | Cockpit (+ Environnement) |
| Programme, Engagement | Mission › Vue d'ensemble (sous-onglets) |
| Kill chain | Mission › Kill chain |
| Toile | Mission › Toile › Graphe |
| Monitor | Mission › Toile › Liste |
| Rapport (viewer) | Mission › Rapport |
| Sessions | panneau conservé, ouvert depuis l'Historique du chat et `/sessions` |
| Watch (« Sortie ») | panneau contextuel conservé, ouvert depuis une carte d'outil (ce n'est pas une porte) |
| Réglages | Réglages (5 pages) |
| Page Environnement du chat | Cockpit › Environnement (`/environnement`) |

**Pages des Réglages (`studio.ts:16-27`).**

| Avant | Après |
|---|---|
| Projet | Mission › Vue d'ensemble › Projet (hiérarchisée au lot 2) |
| Comptes de test | Mission › Vue d'ensemble › Comptes de test |
| Conteneurs | Cockpit. Toute action absente du Cockpit y est ajoutée avant le retrait (lot 11) |
| Kill chain (vide) | retirée (lot 2) |
| Audit | Mission › Preuves et audit |
| Intégrations | Réglages › Intégrations (affiche le projet concerné) |
| Fournisseurs, Atlas, Système | Réglages |
| Apparence | Réglages, avec le sélecteur de langue (sorti de la tête du menu) |
| Liens « Fiche programme ↗ », « Engagement ↗ » | inutiles (Mission) |

**Chat.**

| Avant | Après |
|---|---|
| Badges mode/roe, Apprentissage, Bypass dans l'en-tête | une pastille MODE : Supervisé / Apprentissage / Bypass (+ durée restante, Arrêter) |
| Bypass et Apprentissage dans `cfg-pop` | pastille MODE seulement |
| Modèle dans `cfg-pop` et dans `model-pop` | un sélecteur avec le nom du modèle, près d'Envoyer (seul endroit) |
| `cfg-pop` : modèle, fournisseur, effort, encadrement, Apprentissage, Bypass | « Réglages du chat » : effort, encadrement, fournisseur, Configurer les outils |
| Menu « + » : Fichiers (désactivé), Citer un conteneur, Citer un terminal, Commandes, Exporter le fil, Configurer les outils, Rechercher pour ce message | « + » = contexte : Fichiers, Citer un conteneur, Citer un terminal, Rechercher pour ce message. Commandes → « / ». Exporter → « … ». Configurer les outils → Réglages du chat |
| `tools-pop` : Environnement, Monitor, Kill chain, Toile, Rapport, Cockpit | retiré au lot 14 : portes Mission/Cockpit + commandes « / » |
| Slash : `/clear` seul | registre « / » avec autocomplétion (lot 7) |
| Suggestions d'accueil génériques | suggestions contextuelles (lot 4) |
| « N appels d'outils » | « Lit 2 fichiers · appelle shop.local » (lot 5) |
| Historique, Terminal, Envoyer, « + » qui pivote | conservés (Envoyer compact et « + » pivotant intacts) |

**Menus.**
- `view/title` (9 entrées) et `editor/title` (9 entrées) → **3 portes** : Mission, Cockpit, Réglages,
  dans cet ordre. Le lanceur reste accessible par Alt+J Alt+J et par la palette.

**Raccourcis (accord Alt+J / Ctrl+J).**

| Touche | Avant | Après |
|---|---|---|
| J (double) | Lanceur | Lanceur |
| C | Focus chat | Focus chat |
| N | Nouveau chat | Nouveau chat |
| M | Monitor | **Mission** |
| K | Cockpit | Cockpit |
| S | Réglages | Réglages |
| T | Terminal | Terminal (action la plus fréquente du Cockpit, gardée) |
| G | Kill chain | retiré (Mission › Kill chain, `/killchain`) |
| E | Sessions | retiré (Historique, `/sessions`) |

**Réglages du manifeste (18)** : inchangés.

**Restauration des fenêtres (`src/logic/windows.ts`).** Nouvelle entrée `{ kind: "mission", tab }`
(liste fermée des onglets). Les anciennes entrées `killchain`, `toile` et `monitor` restent lues et
rouvrent la Mission sur l'onglet correspondant. `settings`, `cockpit`, `chat` et `terminal` ne changent pas.

## 2. Lots pour `surface`

Chaque lot est livrable seul et laisse `pnpm check` vert. Les aperçus sont les fichiers
`packages/vscode/preview/<nom>-{dark,light}.html` générés par `packages/vscode/test/preview.test.ts`.
Interdits communs à tous les lots : pas de modification de `packages/core`, `agent-sdk`,
`agent-opencode` ou `cli`, sauf mention contraire. Pas de style inline. Pas de nouvel identifiant de
modèle. Ne pas toucher la gate, la politique ni `safeEnv`. Ne pas pousser hors de la branche.

### Lot 1 — Aperçus fiables

- **Objectif** : les aperçus Réglages, Cockpit et Kill chain s'affichent remplis.
- **Fichiers** : `packages/vscode/test/preview.test.ts`.
- **Étapes** : le shim répond à `ready` (et à `refresh`) pour studio, cockpit et killchain. Actuellement
  il n'attend que `refresh` (~l.655), alors que `media/studio.js:3024` et `media/cockpit.js:1113`
  envoient `ready`. Ajouter une aide de génération réutilisable par les lots suivants (nom d'état + vue
  injectée).
- **Critères** : les fichiers `studio-*`, `cockpit-*` et `killchain-*` contiennent leur contenu rendu
  après exécution (test qui vérifie qu'un message de vue est bien rejoué sur `ready`). `pnpm check` vert.
- **Interdits** : aucun changement dans `media/` ni dans `src/`.

### Lot 2 — Réglages : retouches rapides

- **Objectif** : retirer la page Kill chain vide, déplacer la langue dans Apparence, hiérarchiser la
  page Projet.
- **Fichiers** : `src/logic/studio.ts`, `media/studio.js`, `media/css/studio.css`, `src/logic/html.ts`
  (studioHtml), `src/extension/extension.ts` (messages studio), `test/studio.test.ts`,
  `packages/messages`.
- **Étapes** :
  1. Retirer `killchain` de `STUDIO_PAGES`, `GROUPS`, `LABELS`. Un état sauvegardé qui pointe vers
     `killchain` retombe sur `project`.
  2. Sélecteur de langue dans Apparence, retiré de la tête du menu.
  3. Page Projet : une carte « projet actif » (affichée une seule fois) avec **une** action principale
     (Préparer la mission, ou Créer un projet s'il n'y en a pas) ; un menu « … » pour Renommer, Exporter,
     Ouvrir l'espace de travail et Choisir le profil ; une zone « Danger » distincte pour Supprimer. La
     suppression passe par une confirmation modale côté hôte, nom du projet rappelé.
- **Critères** : `studio.test.ts` mis à jour (pages, repli de `killchain`). Un test vérifie que
  Supprimer ne s'exécute pas sans confirmation hôte. Aperçus `studio-project`,
  `studio-project-empty` (aucun projet) et `studio-appearance`.
- **Interdits** : ne pas encore déplacer de page hors des Réglages (lot 11).

### Lot 3 — Pastille MODE

- **Objectif** : une pastille unique Supervisé / Apprentissage / Bypass dans l'en-tête du chat. Bypass et
  Apprentissage sortent de « Réglages du chat ».
- **Fichiers** : `src/logic/html.ts` (en-tête :155, `cfg-pop` :244-262), `media/chat.js`,
  `media/css/chat.css`, `src/extension/extension.ts`, `test/html.test.ts`, `test/bypass.test.ts`,
  `test/bypass-mirror.test.ts`, `packages/messages`.
- **Étapes** : la pastille ouvre un menu de trois modes. « Bypass » envoie une *demande* ; l'hôte affiche
  la confirmation et le choix de durée existants. En Bypass actif, la pastille montre la durée restante
  et « Arrêter le Bypass » (`disableBypass`). Les badges roe et sandbox restent, en informatif.
- **Critères** : aucun chemin webview n'active le Bypass sans la confirmation hôte (test). Le Bypass
  n'apparaît plus dans `cfg-pop` (test html). Aperçus `chat-mode-supervise`, `chat-mode-menu` et
  `chat-mode-bypass`, en contraste élevé compris.
- **Interdits** : ne pas modifier `bypass.ts` sur le fond (durées, extinction, mémorisation).

### Lot 4 — Suggestions d'accueil contextuelles

- **Objectif** : l'accueil du chat propose ce qui est utile maintenant.
- **Fichiers** : nouveau `src/logic/welcome.ts` (fonction pure), `src/extension/extension.ts`,
  `media/chat.js`, `src/logic/html.ts`, nouveau `test/welcome.test.ts`, `packages/messages`.
- **Étapes** : `welcomeSuggestions(état)` renvoie au plus 4 suggestions codées, selon la priorité
  suivante : pas de fournisseur → configurer ; pas de projet → créer ; fiche programme vide → la
  remplir ; conteneur en marche → l'explorer (nom) ; sinon, reprendre la dernière session ou les
  prochaines étapes de la kill chain. Chaque suggestion est soit un texte de prompt, soit un
  identifiant d'action validé par l'hôte.
- **Critères** : tests unitaires pour chaque cas et pour la priorité. Un identifiant d'action inconnu est
  ignoré. Aperçus `chat-welcome-no-provider`, `chat-welcome-project` et `chat-welcome-container`.
- **Interdits** : pas de texte d'exemple générique, pas d'envoi automatique du prompt.

### Lot 5 — Groupes d'outils qui racontent

- **Objectif** : remplacer « N appels d'outils » par un résumé (« Lit 2 fichiers · appelle shop.local »).
- **Fichiers** : `src/extension/extension.ts` (ou le module qui pousse les éléments d'outil au chat),
  `media/chat.js` (~l.297-347), `packages/messages`, `media/i18n.js` (via sync), test dédié.
- **Étapes** : l'hôte joint à chaque élément d'outil `action: { verb, target: { kind, value } }`, calculé
  par `classifyTool` (`@redwidow/core`, ADR 0054) à partir de l'entrée déjà masquée. La webview
  regroupe par verbe et formate avec des libellés au pluriel, en 3 segments au plus, puis « +N ».
- **Critères** : test du résumé (lecture seule, mélange, cible hôte, débordement). L'entrée brute n'est
  pas ajoutée au message. `value` est plafonnée (`ACTIVITY_VALUE_MAX`). Aperçu `chat-tool-groups`.
- **Interdits** : ne pas modifier `classifyTool`. Ne pas envoyer de secret ni de chemin non masqué.

### Lot 6 — Compositeur

- **Objectif** : « + » réservé au contexte, sélecteur de modèle visible, « Réglages du chat » réduit.
- **Fichiers** : `src/logic/html.ts` (:191-262), `media/chat.js`, `media/css/chat.css`,
  `test/html.test.ts`, `test/chat-capabilities.test.ts`, `packages/messages`.
- **Étapes** :
  1. « + » : Fichiers, Citer un conteneur, Citer un terminal, Rechercher pour ce message.
  2. Un bouton avec le nom du modèle courant à gauche d'Envoyer ouvre `model-pop`, qui devient le seul
     endroit où choisir le modèle. Le modèle est retiré de `cfg-pop`.
  3. `cfg-pop` = effort, encadrement, fournisseur, Configurer les outils.
  4. Un menu « … » dans l'en-tête du chat contient Exporter le fil et Historique des sessions.
  5. « Commandes » est retiré du « + » quand le lot 7 est livré. D'ici là, il reste en place.
- **Critères** : chaque action d'avant reste joignable (test qui liste les identifiants de boutons
  attendus). Le bouton Envoyer reste compact et le « + » pivote toujours. Aperçus `chat-plus-menu`,
  `chat-model-picker` et `chat-settings-pop`.
- **Interdits** : ne pas toucher `tools-pop` (lot 14).

### Lot 7 — Commandes « / »

- **Objectif** : tout s'ouvre au clavier depuis le chat, avec autocomplétion.
- **Fichiers** : nouveau `src/logic/slash.ts` (registre : id, libellé, description, commande VS Code
  cible), `media/chat.js` (remplace le `/clear` codé en dur, ~l.1158), `src/logic/html.ts`,
  `src/extension/extension.ts`, `media/css/chat.css`, nouveau `test/slash.test.ts`, `packages/messages`.
- **Étapes** : registre initial `/clear`, `/nouveau`, `/sessions`, `/mission`, `/programme`,
  `/engagement`, `/killchain`, `/toile`, `/monitor`, `/rapport`, `/audit`, `/preuves`, `/preuve`,
  `/contexte`, `/cockpit`, `/terminal`, `/environnement`, `/reglages`, `/exporter`, `/outils`, `/aide`.
  L'hôte envoie le registre (libellés seulement) à la webview. Une fenêtre d'autocomplétion apparaît sur
  « / » en début de saisie, se filtre à la frappe et se navigue avec ↑ ↓, Entrée, Tab et Échap. La
  webview envoie `{ type: "slash", id }`, que l'hôte exécute via la table fermée. Retirer « Commandes »
  du menu « + ».
- **Critères** : tests sur le registre (identifiants uniques, chaque cible est une commande du
  manifeste) et sur le refus d'un id inconnu. Accessibilité : `role="listbox"`, `aria-activedescendant`.
  Aperçus `chat-slash-open` et `chat-slash-filtered`.
- **Interdits** : pas d'exécution de texte libre, pas d'argument transmis à une commande sans validation.

### Lot 8 — Gestionnaires attachables (1/2), sans changement visible

- **Objectif** : Programme, Engagement et Kill chain peuvent être montés dans n'importe quel panneau.
- **Fichiers** : `src/extension/extension.ts` (:2588, :2767, :3178), nouveau
  `src/extension/page-host.ts` (interface `{ render(webview), onMessage, onReady, dispose }`).
- **Étapes** : extraire de chaque ouvreur la création du HTML et le gestionnaire de messages, sans
  changer le comportement. Les singletons (`killchainPanel`…) deviennent une référence au panneau
  courant.
- **Critères** : tous les tests existants restent verts sans modification de fond. Aperçus inchangés.
- **Interdits** : aucun changement d'interface, de message ou de manifeste.

### Lot 9 — Gestionnaires attachables (2/2)

- **Objectif** : même chose pour Toile, Monitor, Rapport et Réglages (avec un paramètre de périmètre
  `scope: "mission" | "settings"` pour le studio, inactif pour l'instant).
- **Fichiers** : `src/extension/extension.ts` (:3308, :2973, :3693, :4241), `page-host.ts`,
  `src/logic/studio.ts`.
- **Critères et interdits** : les mêmes qu'au lot 8. La disposition de la Toile survit à un nouveau
  rendu : l'hôte la garde en cache (test).

### Lot 10 — Panneau Mission

- **Objectif** : un panneau `redwidow.mission` avec la barre d'onglets à deux niveaux.
- **Fichiers** : `src/extension/extension.ts`, `src/logic/html.ts` (composant `missionNav`), nouveau
  `media/mission-nav.js` (inclus dans chaque page montée), `media/css/base.css`, `src/logic/windows.ts`,
  `extension.manifest.json` (commande `openMission`), `test/windows.test.ts`,
  `test/manifest-commands.test.ts`, `packages/messages`.
- **Étapes** :
  1. Onglets : Vue d'ensemble (sous-onglets Projet, Fiche programme, Engagement, Comptes de test ;
     Projet et Comptes de test arriveront au lot 11 et ouvrent d'ici là les Réglages), Kill chain,
     Toile, Preuves et audit (lot 11), Rapport.
  2. `missionNav` envoie `{ type: "missionNav", tab, sub }`. L'hôte valide, démonte la page courante et
     monte la suivante.
  3. `openProgram`, `openEngagement`, `openKillchain`, `openToile`, `openMonitor` (provisoirement vers
     Toile › Graphe, ou vers l'ancien panneau tant que le lot 12 n'est pas livré) et `previewReport`
     ouvrent la Mission sur l'onglet voulu.
  4. Restauration : `{ kind: "mission", tab }`. Les anciennes entrées sont converties.
- **Critères** : tests de `parseWindows` (onglet inconnu rejeté, anciennes entrées converties,
  singleton). `missionNav` avec un onglet inconnu est ignoré. Les anciennes commandes rouvrent bien la
  bonne page. Aperçus `mission-overview-program`, `mission-killchain`, `mission-toile` et
  `mission-report`.
- **Interdits** : ne pas supprimer les anciens viewTypes avant le lot 14. Pas de deuxième panneau
  Mission.

### Lot 11 — Réglages et Mission : partage des pages

- **Objectif** : Réglages = Fournisseurs, Intégrations, Apparence, Système, Atlas. Projet et Comptes
  de test vont dans Mission › Vue d'ensemble, Audit dans Mission › Preuves et audit, et les Conteneurs
  dans le Cockpit.
- **Fichiers** : `src/logic/studio.ts`, `media/studio.js`, `media/cockpit.js`, `src/logic/cockpit.ts`,
  `src/extension/extension.ts`, `test/studio.test.ts`, `test/cockpit*.test.ts`, `packages/messages`.
- **Étapes** :
  1. Activer `scope` : le studio monté dans la Mission n'affiche que les pages `project`, `accounts` et
     `audit`, sans menu latéral (la navigation est faite par `missionNav`).
  2. Preuves et audit : page audit, plus les boutons Lister les preuves, Capturer depuis l'éditeur,
     Capturer depuis le terminal et Exporter l'audit.
  3. Conteneurs : dresser la liste des actions de la page studio et vérifier que chacune existe dans le
     Cockpit. Ajouter au Cockpit celles qui manquent, puis retirer la page.
  4. Intégrations affiche le nom du projet concerné.
- **Critères** : un test de parité « actions Conteneurs du studio ⊆ actions du Cockpit » est écrit
  avant le retrait. Aperçus `settings-providers`, `mission-overview-project`,
  `mission-overview-accounts`, `mission-evidence` et `cockpit-containers`.
- **Interdits** : `trustRepoPolicy` garde son approbation d'empreinte. Ne pas affaiblir le contrôle du
  chemin du projet (`project-relocate`, `shared-folder`).

### Lot 12 — Toile : Graphe | Liste

- **Objectif** : la Liste de la Toile remplace l'onglet Monitor.
- **Fichiers** : `media/toile.js`, `src/logic/html.ts` (toileHtml, viewerHtml), `media/viewer.js`,
  `src/extension/extension.ts`, test toile/viewer.
- **Étapes** : un commutateur Graphe | Liste. Liste = vue Monitor (même source d'événements), montée
  comme sous-onglet. `openMonitor` et `/monitor` ouvrent Toile › Liste. Watch reste un panneau
  contextuel.
- **Critères** : la Liste montre les mêmes événements que l'ancien Monitor (test sur la même vue).
  Aperçus `mission-toile-graph` et `mission-toile-list`.
- **Interdits** : ne pas toucher au rendu façon Maltego du graphe.

### Lot 13 — Cockpit : Environnement

- **Objectif** : la page Environnement passe du chat au Cockpit.
- **Fichiers** : `src/logic/html.ts` (:156), `media/chat.js`, `media/cockpit.js`, `src/logic/cockpit.ts`,
  `src/extension/extension.ts`, tests cockpit et html.
- **Étapes** : la section Environnement du Cockpit reprend le contenu et les actions de la page. Dans le
  chat, la page est remplacée par `/environnement` et par la suggestion d'accueil « pas de fournisseur »,
  qui ouvre les Réglages.
- **Critères** : chaque action de l'ancienne page existe dans le Cockpit (test). Aperçus
  `cockpit-environment` et `cockpit-processes`.
- **Interdits** : aucune détection nouvelle qui lirait l'environnement en dehors de `safeEnv`.

### Lot 14 — Portes, palette, raccourcis, nettoyage

- **Objectif** : l'état final des entrées.
- **Fichiers** : `extension.manifest.json` (menus :191-286, `commandPalette` :287-371, keybindings
  :376-421), `src/logic/shortcuts.ts`, lanceur dans `extension.ts`, `src/logic/html.ts` (retrait de
  `tools-pop` :202-209), `media/chat.js`, `test/manifest-commands.test.ts`, test des raccourcis,
  `test/html.test.ts`, les deux README.
- **Étapes** :
  1. `view/title` et `editor/title` : Mission, Cockpit, Réglages.
  2. Palette visible : `launcher`, `openChat`, `openMission`, `openCockpit`, `openStudio`,
     `captureEditorEvidence`, `captureTerminalEvidence`, `missionContext`, `exportAudit`,
     `exportReport`, `exportChat`, `trustRepoPolicy`, `setToken`, `clearToken`, `diagnostic`. Toutes
     les autres commandes deviennent des alias masqués.
  3. Raccourcis : J, C, N, M → Mission, K, S, T. G et E sont retirés.
  4. Lanceur groupé par espace, avec les actions de mission.
  5. Retirer `tools-pop` et l'ancien code des panneaux Programme, Engagement, Kill chain, Toile, Monitor
     et Rapport en tant qu'onglets autonomes. Les commandes restent en alias.
  6. Mettre à jour les README (section interface).
- **Critères** : `manifest-commands.test.ts` fige la nouvelle liste, et un test vérifie que les 37
  commandes d'origine sont toujours enregistrées. Un test vérifie que `shortcuts.ts` et le manifeste
  sont égaux. Aperçus `chat-final`, `mission-overview-project` et `settings-appearance`.
- **Interdits** : ne pas changer la version du manifeste (pas de release dans ce lot). Ne retirer
  aucune commande enregistrée.

## 3. Décisions requises

Aucune. Points tranchés par le cadrage, que l'utilisateur peut contester :
- Alt+J T (Terminal) est gardé en plus d'un raccourci par espace.
- Watch reste un panneau contextuel et n'entre pas dans la Liste de la Toile.
- Intégrations va dans Réglages, même si sa configuration dépend du projet. Le projet concerné est
  affiché sur la page.
- Alt+J M passe de Monitor à Mission.
