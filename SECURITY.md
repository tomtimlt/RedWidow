# Politique de sécurité / Security policy

## Signaler une vulnérabilité / Reporting a vulnerability

**Ne publiez pas de vulnérabilité dans une issue publique.** / **Please do not open a public issue for a vulnerability.**

- Utilisez le signalement privé de GitHub : onglet **Security** du dépôt → **Report a vulnerability** (si l'option est visible pour vous).
- Si cette option n'est pas disponible, ouvrez une issue **sans détail d'exploitation** (« je souhaite signaler une vulnérabilité de sécurité, merci d'indiquer un canal privé ») : le mainteneur répondra avec un moyen de contact privé.

Merci d'indiquer : la version (`packages/vscode/extension.manifest.json` ou la release), le système, les étapes pour reproduire et l'impact que vous estimez.

Il s'agit d'un projet maintenu à titre personnel : aucun délai de réponse contractuel n'est garanti, mais les signalements de sécurité sont traités en priorité.

## Périmètre

RedWidow fait exécuter des outils offensifs par un agent IA, derrière une **gate d'approbation** (voir [l'architecture](README.md#architecture)). Sont considérés comme des vulnérabilités, par exemple :

- un contournement de la gate d'approbation hors d'un Bypass activé par l'utilisateur ;
- l'exécution de commandes ou l'accès à des chemins hors de l'espace de travail ou du conteneur prévu ;
- une fuite de secrets (jetons, comptes de test) dans les journaux, exports ou processus enfants ;
- l'application d'une politique de dépôt non approuvée.

Ne sont pas des vulnérabilités : le comportement d'un modèle d'IA (réponses erronées), ou les actions que vous avez vous-même approuvées ou autorisées via Bypass.

## Image Docker du serveur web / Web server Docker image

L'image du serveur web (`Dockerfile`, `docker-compose.yml`, ADR 0057) tourne **en root** dans le conteneur et reçoit le **socket Docker de l'hôte** : l'accès au socket équivaut à un accès root sur l'hôte. Le conteneur n'est **pas une frontière de sécurité** ; la gate d'approbation reste l'unique autorité. Ne l'exposez pas sans HTTPS (proxy inverse, `REDWIDOW_SECURE_COOKIE=1`, `REDWIDOW_TRUST_PROXY=1` seulement derrière ce proxy) et gardez le port publié sur `127.0.0.1`. Voir [docs/docker.md](docs/docker.md).

*The web server image runs as root and mounts the host Docker socket, which is equivalent to root on the host. The container is not a security boundary. Do not expose it without HTTPS. See docs/docker.md (French).*

## Versions prises en charge

Seule la dernière version publiée reçoit des correctifs (projet en bêta publique).

## Usage responsable

RedWidow est destiné aux tests autorisés. Voir [Usage responsable](README.md#responsible-use).
