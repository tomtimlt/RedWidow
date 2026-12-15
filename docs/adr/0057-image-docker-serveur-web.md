# 0057 — Image Docker du serveur web

- Statut : accepté le 2026-12-15 (accès Docker : choix de l'utilisateur, « même accès que VS Code »)
- Date : 2026-12-15

## Contexte
L'ADR 0054 (interface web en conteneur Docker, un seul utilisateur) prévoit un `Dockerfile` et un `docker-compose.yml`. Les lots précédents ont livré le serveur, la coquille, le chat, le cockpit, les projets et les boîtes.

Faits du code :
- Le moteur est un processus enfant du serveur, forké par `controller.ts` (`vscode/src/logic/controller.ts:241`). Les outils d'exécution dans les boîtes (`exegol`, `kali`, `box`) sont créés dans ce processus et lancent le binaire `docker` (`engine/main.ts:104`, `engine/runner-options.ts:30-32`, `core/src/docker/client.ts:497-501`). Le moteur a donc besoin du démon Docker.
- Les outils Kali parlent à un serveur HTTP dans le conteneur, par `docker exec` (`kali/api.ts`), sans port publié.
- Le moteur cherche `bin/claude` sous le dossier du paquet `vscode` (`engine/main.ts:66-67`) et vérifie son empreinte (`main.ts:194-197`). L'extension l'embarque depuis le paquet optionnel `@anthropic-ai/claude-agent-sdk-<cible>` (`vscode/scripts/package-vsix.mjs:69-71`, version exacte `0.3.299`).
- Le serveur web n'est pas empaqueté : `packages/web/dist/main.js` (tsc) et `node_modules` sont nécessaires à l'exécution. Node ≥ 22.12.
- Les boîtes montent un dossier d'échange sous `<données>/boxes` (ADR 0055). Le chemin de ce montage est interprété par le démon Docker **de l'hôte**, pas par le conteneur du serveur.
- Les fichiers qu'une boîte crée dans son dossier d'échange appartiennent à `root` (les boîtes Kali tournent en root).

## Décision
1. **Même accès à Docker que l'extension VS Code.** Le serveur et le moteur tournent dans le même conteneur et partagent l'accès au socket Docker de l'hôte. La gate reste l'unique autorité (les `docker run` donnant accès à l'hôte restent refusés par la politique, Bash reste désactivé par défaut). **Risque assumé et documenté** : un agent qui contournerait la gate aurait sur l'hôte un accès équivalent à root. Le conteneur n'est pas une frontière de sécurité.
2. **Utilisateur : root dans le conteneur.** Le socket Docker donne déjà ce pouvoir, et les fichiers d'une boîte appartiennent à root : un serveur non-root ne pourrait ni les rapatrier ni supprimer un dossier d'échange. Cette décision est notée dans `SECURITY.md` (ou la documentation d'installation) et dans la procédure de durcissement.
3. **Image en deux étapes.** Étape de construction (Node 22, pnpm à la version du dépôt, `pnpm install --frozen-lockfile`, `pnpm build`, retrait des dépendances de développement). Étape d'exécution (Node 22 en variante « slim », binaire `docker` client seulement, sans le démon). Elle contient : le serveur (`packages/web/dist`), le moteur (`packages/vscode/dist/engine` et `media/`), les dépendances de production, et `bin/claude` avec son empreinte, tiré du paquet optionnel du SDK pour la cible `linux-x64` et `linux-arm64`. Pas de sources de test, pas de documentation de développement.
4. **`docker-compose.yml`.** Un service `redwidow`. Port publié `127.0.0.1:8787:8787` par défaut (un accès distant passe par un proxy HTTPS choisi par l'utilisateur). Montage du socket `/var/run/docker.sock`. Redémarrage `unless-stopped`. Contrôle de santé sur `/login` (page publique).
5. **Données au même chemin absolu.** La variable `REDWIDOW_DATA` (chemin absolu de l'hôte, dans `.env`) est montée au même chemin dans le conteneur (`${REDWIDOW_DATA}:${REDWIDOW_DATA}`) et transmise telle quelle au serveur. Ainsi, la source d'un montage de boîte (`<données>/boxes/<nom>`) est valide pour le démon de l'hôte (ADR 0055, point 6). Plateformes : Linux (Docker Engine) est visée. Docker Desktop (macOS, Windows) n'est pas garanti ; ce point est documenté, pas résolu.
6. **Adresse d'écoute.** Dans le conteneur, `REDWIDOW_HOST=0.0.0.0` (indispensable pour le port publié). La restriction à `127.0.0.1` se fait sur l'hôte, par la publication du port.
7. **Proxy inverse.** Deux réglages explicites, désactivés par défaut : `REDWIDOW_TRUST_PROXY=1` (la limitation du débit de connexion lit alors le dernier `X-Forwarded-For`, celui qu'ajoute le proxy ; le premier est forgeable par le client) et `REDWIDOW_SECURE_COOKIE=1` (cookie `Secure`). Sans `REDWIDOW_TRUST_PROXY`, l'en-tête est ignoré, pour qu'un client ne puisse pas se choisir son adresse.
8. **Premier lancement.** Le jeton de configuration est lu dans les journaux (`docker compose logs redwidow`). Le compte Claude est saisi depuis l'interface (chat).
9. **Ce que l'image n'apporte pas dans cette version** : OpenCode, création de boîtes Exegol, publication sur un registre, intégration continue de l'image.

## Alternatives écartées
- **Moteur sans accès au socket** (première version de l'ADR 0055, point 7) : impossible sans réécrire les outils, qui lancent `docker` dans le moteur.
- **Proxy Docker filtré** (liste d'opérations autorisées, refus de `create`, `rm`, montages et `exec` privilégié) : une vraie isolation, mais un composant de sécurité à écrire et à tester, avec les flux interactifs de `docker exec`. Reporté comme lot de durcissement.
- **Utilisateur non-root avec groupe `docker`** : le socket reste root-équivalent, et les fichiers de boîte seraient inaccessibles.
- **Volume nommé pour les données** : le démon ne verrait pas le même chemin, et les montages de boîtes échoueraient.

## Conséquences
- Positives : un déploiement par `docker compose up -d`, mêmes droits que l'extension, aucun changement de comportement du moteur.
- Négatives : le conteneur n'isole pas l'hôte (voir la décision 1). L'image est plus lourde (binaire `claude`, client Docker).
- Risques : la construction de l'image n'est pas vérifiable dans les environnements sans Docker ; elle est validée sur la machine de l'utilisateur. Sur une machine où le chemin des données diffère entre hôte et conteneur, les boîtes se créent mais leur montage échoue.

## Plan
1. `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.env.example`, réglages `REDWIDOW_TRUST_PROXY` et vérification du démarrage depuis une arborescence de production simulée.
2. Documentation d'installation (premier lancement, sauvegarde du dossier de données, mise à jour, proxy HTTPS, limites) et mise à jour de `SECURITY.md`.
3. Lot de durcissement ultérieur : proxy Docker filtré.
