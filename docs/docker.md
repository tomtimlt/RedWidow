# Image Docker du serveur web

Ce guide installe le serveur web RedWidow (ADR 0054, ADR 0057 « image Docker du serveur web ») avec `docker compose`.

## Avertissement de sécurité

- Le conteneur tourne **en root** et reçoit le **socket Docker de l'hôte** (`/var/run/docker.sock`). Accéder à ce socket équivaut à un accès **root sur l'hôte**. Le conteneur n'est **pas une frontière de sécurité**.
- La gate d'approbation reste l'unique autorité sur les actions de l'agent (les `docker run` donnant accès à l'hôte restent refusés, Bash reste désactivé par défaut), mais un contournement de la gate donnerait un accès équivalent à root sur l'hôte.
- Le port est publié sur `127.0.0.1` seulement. **N'exposez jamais le service sans HTTPS** : passez par un proxy inverse (voir plus bas) et ne publiez pas le port sur `0.0.0.0`.
- Plateforme visée : **Linux** (Docker Engine, amd64 ou arm64). Docker Desktop (macOS, Windows) n'est pas garanti : le chemin des données doit être identique côté hôte et côté conteneur.

## Prérequis

- Docker Engine 24 ou plus, avec le plugin `docker compose`, sur Linux.
- Un dossier de données sur l'hôte, en chemin **absolu** (par exemple `/srv/redwidow`).
- Un compte Claude (saisi ensuite dans l'interface).

## Premier lancement

```bash
git clone https://github.com/tomtimlt/RedWidow.git && cd RedWidow
cp .env.example .env            # puis éditez REDWIDOW_DATA (chemin absolu)
sudo mkdir -p /srv/redwidow     # le dossier de données, à créer avant
docker compose up -d --build
docker compose logs redwidow | grep "Setup token"
```

1. Ouvrez <http://127.0.0.1:8787/setup>, collez le jeton de configuration affiché dans les journaux et choisissez un mot de passe (12 caractères au moins).
2. Le compte Claude se saisit ensuite depuis l'interface (chat) : aucune clé n'est à mettre dans `.env`.

`REDWIDOW_DATA` est monté au **même chemin** dans le conteneur : les dossiers d'échange des boîtes (`<données>/boxes`) sont montés par le démon Docker de l'hôte, qui doit les trouver à ce chemin. Ne le remplacez pas par un volume nommé.

## Sauvegarde

Arrêtez le service, copiez le dossier de données, puis relancez :

```bash
docker compose stop
sudo tar czf redwidow-donnees-$(date +%F).tgz -C "$(dirname /srv/redwidow)" "$(basename /srv/redwidow)"
docker compose start
```

Le dossier contient l'authentification, les secrets chiffrés (et la clé, sauf si `REDWIDOW_SECRET_KEY` est fourni), l'état, les réglages et les dossiers des boîtes. Conservez la sauvegarde avec les mêmes précautions qu'un secret.

## Mise à jour

```bash
git pull
docker compose up -d --build
```

Les données sont conservées (dossier hôte). Les anciennes images se retirent avec `docker image prune`.

## Accès distant : proxy inverse HTTPS

Placez un proxy inverse HTTPS (Caddy, nginx, Traefik…) devant `127.0.0.1:8787`, qui transmet le WebSocket et `X-Forwarded-For`. Puis, dans `.env` :

```
REDWIDOW_SECURE_COOKIE=1   # cookie de session marqué Secure
REDWIDOW_TRUST_PROXY=1     # limitation du débit de connexion selon le dernier X-Forwarded-For (celui ajouté par votre proxy)
```

`REDWIDOW_TRUST_PROXY=1` n'est sûr que si **seul** le proxy atteint le serveur et qu'il écrase l'en-tête reçu : sinon un client choisirait son adresse. Désactivé (défaut), l'en-tête est ignoré. Relancez avec `docker compose up -d`.

## Contrôle de santé

Le service est déclaré sain quand `GET /login` répond (page publique), via Node (pas de `curl` dans l'image). `docker compose ps` affiche l'état.

## Limites de cette version

- OpenCode n'est pas inclus dans l'image (seul l'agent Claude est disponible).
- La création de boîtes Exegol depuis l'interface web n'est pas disponible.
- Pas de publication sur un registre ni d'intégration continue de l'image : on construit localement.
- Le conteneur n'isole pas l'hôte (voir l'avertissement). Un proxy Docker filtré est prévu comme lot de durcissement ultérieur.
- La construction de l'image dépend du réseau (npm, images de base) et suppose Docker Engine sur Linux.

## Vérifier l'arborescence sans Docker

Après `pnpm build`, `node scripts/docker-layout-check.mjs` simule l'arborescence d'exécution (moteur préparé par `scripts/docker-prepare.mjs`, `bin/claude` et son empreinte, résolution du moteur par le serveur).
