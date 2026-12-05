# 0054 — L'activité de l'agent est dérivée par le moteur, pas notée par l'IA

- Statut : accepté
- Date : 2026-12-05

## Contexte
L'utilisateur veut une page « Toile » qui montre en direct ce que fait l'agent : l'araignée au centre, un fil vers chaque cible touchée (fichier, commande, site), coupé quand la gate refuse. La Kill chain actuelle est remplie par l'IA elle-même (outil `note`, `findings.json`) : si l'agent oublie de noter ou se trompe, le graphe est vide ou faux. Le moteur, lui, voit chaque appel d'outil (`tool.requested` : `tool`, `input`, `agentId`), la décision de la gate (`approval.decided`) et le résultat (`tool.result`), reliés par `toolUseId`.

Faits du code : le cœur extrait déjà les chemins (`extractPaths`, `packages/core/src/approval/paths.ts:246`) et analyse les commandes shell (`parseShell`, `programName`, `packages/core/src/approval/shell.ts:27`, `:228`). Aucune catégorie lecture/écriture/exécution/réseau n'existe. Les noms d'outils Claude arrivent bruts ; la table OpenCode → Claude (`NATIVE_TOOLS`) vit dans `agent-opencode`, que le cœur ne peut pas importer.

## Décision
1. **Fonction pure du cœur** `classifyTool(tool, input, platform)` dans `packages/core/src/activity/` : renvoie un verbe (`read`, `search`, `write`, `execute`, `fetch`, `delegate`, `other`) et une cible (`file`, `command`, `host`, `query`, `agent`, `tool` + valeur). Elle réutilise `extractPaths` et `parseShell` ; une commande `curl`/`wget` devient `fetch` vers l'hôte de son URL. Les noms Claude et OpenCode sont reconnus par une table locale insensible à la casse ; un outil inconnu ou MCP donne `other` / `tool`, sauf si ses arguments portent un hôte, voir ADR 0055 (cibles réseau des outils MCP dans la Toile).
   Chaque action porte aussi un `detail` (`string | null`, plafonné comme la valeur) pour le niveau « détail » de la vue graphe : `"<MÉTHODE> <chemin+requête>"` pour un fetch (curl/wget/httpie, WebFetch ; méthode lue dans `-X`/`--request`/`--method`, sinon `POST` si un corps est fourni, sinon `GET`), description d'un sous-agent, nom d'outil MCP ; `null` sinon. La détection fetch d'une commande shell parcourt tous ses segments.
2. **Réducteur incrémental** `applyActivity(state, event)` : construit l'état de la Toile (cibles, actions par `toolUseId` avec statut `pending`/`ok`/`error`/`denied`, agent responsable, compteurs, phase `recon`/`action`/`verify`, une lecture après écriture de la même cible valant `verify`). Il marche en direct comme sur un journal relu.
3. **Rien de stocké, rien d'affiché par le cœur.** L'activité est dérivée des événements existants : pas de nouveau `kind`, pas de nouveau code de raison, uniquement des codes ; les libellés viendront de `messages`. L'IA n'écrit rien : son texte existant pourra servir de sous-titre, jamais de source.
4. **Sécurité inchangée.** La dérivation lit des événements déjà masqués par le recorder ; elle ne décide rien et n'alimente ni la gate ni la politique.

## Conséquences
- La Toile, les cartes « avant → après » et les sous-titres du chat partageront la même source, vraie par construction, identique pour Claude et OpenCode, sans jeton consommé.
- La table de noms locale double en partie `NATIVE_TOOLS` : un nouvel outil OpenCode devra être ajouté aux deux endroits.
- Le branchement dans l'extension (envoi à la webview, page Toile) fera l'objet de lots produit séparés.
