# 0055 — La Toile montre les cibles réseau visées par les outils MCP (Kali, Exegol)

- Statut : accepté
- Date : 2026-12-05

## Contexte
L'agent atteint Kali et Exegol par des outils MCP (`mcp__kali__nmap_scan`, `mcp__kali__execute_command`, `mcp__exegol__exec`, tâches `task_start`). `classifyTool` (ADR 0054, activité de l'agent dérivée par le moteur) ne lit que le nom d'un outil MCP : la cible est le serveur (`kali`), jamais le domaine, l'IP ou l'hôte attaqué. La page Live montre donc « il utilise un outil », pas « il attaque ce domaine ». Or le cœur sait déjà extraire ces hôtes : `programTargets` (`packages/core/src/program/scope.ts`) lit `target`, `url`, `additional_args`, `command` et `argv` pour la politique de périmètre.

## Décision
1. `classifyTool` réutilise `programTargets` pour un outil MCP. Si au moins un hôte est trouvé, l'action devient une cible `host` (le premier hôte), le verbe `execute` (ou `fetch` pour une requête HTTP), et `detail` porte l'outil lancé (par exemple `nmap_scan`, ou la commande abrégée). Sans hôte (état du conteneur, notes, fichiers), le comportement actuel est conservé : cible `tool`.
2. Une action peut viser plusieurs hôtes (nmap sur une plage, commande avec deux URL) : elle les porte tous (plafonnés), le réducteur crée un fil par hôte, et le statut (en cours, ok, erreur, refusé) suit le même `toolUseId`.
3. Seul l'hôte est retenu : jamais l'identifiant, le mot de passe, le chemin sensible ni le corps d'une requête. Pas d'analyse de la sortie dans ce lot : un hôte n'apparaît que s'il est dans la commande envoyée.
4. Aucun nouveau `kind` d'événement, aucun nouveau code de raison, aucune décision de sécurité : la dérivation lit des événements déjà masqués et n'alimente ni la gate ni la politique. Les tests de la gate et de la politique ne changent pas.

## Conséquences
- La page Live montre les domaines, IP et serveurs touchés, avec l'outil qui les touche : une kill chain en direct, identique pour Claude et OpenCode.
- Une cible présente seulement dans la sortie d'un outil (redirection découverte, serveur trouvé par un scan) n'apparaîtra pas encore : à traiter dans un lot ultérieur si besoin.
