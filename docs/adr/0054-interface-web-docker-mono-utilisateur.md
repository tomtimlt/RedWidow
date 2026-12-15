# 0054 — Interface web en conteneur Docker, un seul utilisateur

- Statut : accepté
- Date : 2026-12-15

## Contexte
L'utilisateur veut utiliser RedWidow depuis un navigateur, sans VS Code, avec les mêmes écrans que l'extension réunis derrière un menu, le tout lancé par `docker compose` (modèle : un panneau web auto-hébergé, comme ARTEX). Un seul utilisateur.

Faits du code :
- Seul `packages/vscode/src/extension/extension.ts:45` importe `vscode`. `src/logic/` et `src/engine/` en sont indépendants.
- Les écrans sont du JS navigateur sans framework (`packages/vscode/media/*.js`). Ils parlent à l'hôte uniquement par `acquireVsCodeApi()`, `postMessage`, `getState`/`setState` et l'événement `message` (`chat.js:2`, `cockpit.js:9`, `studio.js:361`…).
- Chaque vue a déjà un validateur des messages entrants, qui les traite comme non fiables (`approval.ts:148`, `cockpit.ts:97`, `studio.ts:166`, `session-grid.ts:108`, `program-controls.ts:137`, `engagement-controls.ts:403`).
- Le HTML et la CSP sont produits par `src/logic/html.ts` (huit builders, nonce `makeNonce`).
- Le moteur est un processus enfant `fork` avec canal IPC validé (`controller.ts:241`, `protocol.ts`).
- Le rôle d'hôte est concentré dans `activate()` (`extension.ts:228-5611`) : secrets, `globalState`, 18 réglages, 39 commandes, dialogues natifs, terminaux, ouverture de fichiers.

## Décision
1. **Nouveau paquet `@redwidow/web`.** C'est un serveur Node HTTP + WebSocket qui joue le rôle de l'hôte VS Code. Il réutilise `src/logic`, `src/engine`, `media/` et les builders HTML du paquet `vscode`, par import de sous-chemins. Il ne les copie pas.
2. **Contrat d'hôte `Host`.** Les besoins de l'hôte sont décrits par une interface sans dépendance à `vscode` : secrets, état persistant, réglages, dialogues (choix, saisie, confirmation, fichier), ouverture externe, espace de travail. Les gestionnaires de vues sortent d'`extension.ts`, une vue à la fois, vers des modules qui reçoivent un `Host`. L'extension VS Code et le serveur web en fournissent chacun une implémentation. L'extension reste fonctionnelle à chaque lot.
3. **Écrans réutilisés.** Le navigateur charge les mêmes `media/*.js` avec un script de compatibilité. Celui-ci fournit `acquireVsCodeApi()` : `postMessage` passe par WebSocket et l'état par `sessionStorage`. Les messages de l'hôte sont redistribués comme événements `message`. Une feuille de thème définit les variables `--vscode-*`. Les validateurs existants filtrent tout message entrant côté serveur, comme aujourd'hui.
4. **Coquille avec menu.** Une page principale avec un menu latéral (chat, cockpit, sessions, studio, programme, engagement, visionneuse, réglages) remplace la barre latérale et les panneaux de VS Code. La disposition détaillée relève du cadrage produit.
5. **Un utilisateur, authentification locale.** Au premier lancement, un jeton de configuration aléatoire est écrit dans les journaux du conteneur. `/setup` l'échange contre un mot de passe, haché avec scrypt. Les sessions utilisent un cookie `HttpOnly`, `SameSite=Strict`, et `Secure` derrière HTTPS. La connexion est limitée en débit. La mise à niveau WebSocket exige le cookie et une origine identique à l'hôte. La CSP stricte par nonce est conservée.
6. **Données et secrets.** Un volume `/data` contient l'état, les réglages, l'authentification et les secrets. Les secrets sont chiffrés en AES-256-GCM, avec une clé fournie par l'environnement ou générée dans `/data`. Tous les fichiers sont en mode `0600`. Aucun secret n'est envoyé au navigateur, et l'e-mail du compte n'est jamais journalisé.
7. **Conteneur.** Un `Dockerfile` en plusieurs étapes (build pnpm, puis image Node minimale, utilisateur non root) et un `docker-compose.yml`. Le port 8787 est publié sur `127.0.0.1` par défaut. Les projets sont montés sous `/workspace`.
8. **Invariants inchangés.** La gate reste l'unique autorité, et la politique comme les règles `docker run` ne sont pas touchées. Le Bypass n'est jamais persisté et s'éteint avec le moteur. Les enfants sont lancés avec `safeEnv`.

## Question ouverte
Le cockpit crée et pilote des conteneurs Kali et Exegol (ADR 0021 (création et suppression des conteneurs), ADR 0053 (projet toujours dans un conteneur)). Depuis l'image web, cela demande l'accès au démon Docker de l'hôte, ce qui donne un accès équivalent à root sur l'hôte. Décision de l'utilisateur (2026-12-15), précisée le même jour : le socket est monté, et le serveur comme le moteur y ont accès, comme l'extension VS Code aujourd'hui, car les outils d'exécution dans les boîtes tournent dans le moteur (ADR 0057 (image Docker)). Un premier énoncé, « moteur sans accès au socket », était inexact.

## Alternatives écartées
- Réécrire l'interface dans un framework (React, Next.js) : on referait ~11 000 lignes d'écrans qui marchent déjà.
- Copier `extension.ts` dans le serveur et remplacer les appels `vscode` : deux hôtes divergeraient à chaque évolution.
- Abandonner l'extension : elle sert encore, et la cohabitation coûte seulement le contrat `Host`.
- Multi-utilisateur : non demandé, et cela ferait entrer comptes, droits et isolation des sessions.

## Conséquences
- Positives : un seul code d'écrans et de logique pour deux hôtes, et un déploiement en une commande.
- Négatives : `extension.ts` est découpé progressivement, et chaque lot touche ce fichier. Les lots sont donc séquentiels.
- Risques : exposition réseau (rester sur `127.0.0.1` par défaut, et prévoir un proxy HTTPS pour un accès distant). Les dialogues natifs synchrones de VS Code deviennent des aller-retours asynchrones.

## Plan
1. Socle `@redwidow/web` : serveur, authentification, script de compatibilité, thème, service des écrans, pont WebSocket. Contrat `Host` déclaré.
2. Chat : gestionnaire sorti d'`extension.ts` vers un module avec `Host`. Le chat fonctionne dans les deux hôtes.
3. Coquille avec menu (cadrage produit, puis réalisation).
4. Une vue par lot : cockpit, sessions, programme, engagement, studio et graphe, visionneuse, réglages.
5. `Dockerfile`, `docker-compose.yml`, documentation d'installation.
