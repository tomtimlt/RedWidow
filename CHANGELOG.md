# Journal des modifications

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Les versions sont celles de `packages/vscode/extension.manifest.json`. Les décisions d'architecture sont dans [`docs/adr/`](docs/adr/README.md).

## [Non publié]

### Ajouté
- `SECURITY.md`, `CODE_OF_CONDUCT.md`, modèles d'issues et de pull request.
- README : architecture, usage responsable, comparaison avec Exegol, feuille de route.

### Supprimé
- Fonction inutilisée `summaryBlock` (extension VS Code).

## [1.0.9] — 2026-11-14
- Un conteneur a toujours un dossier partagé ; un projet n'existe que dans un conteneur ; un seul bouton envoi/stop (ADR 0053 : conteneur toujours dossier partagé).

## [1.0.8] — 2026-11-12
- Dossier de projet choisi à la création, conteneurs multi-projets, export et import de projet (ADR 0052).

## [1.0.7] — 2026-11-11
- Première publication sur le Marketplace VS Code (étape automatique dans le workflow Release).

## [1.0.2] à [1.0.6] — 2026-11-11
- Dossier partagé choisi à la création d'un conteneur (ADR 0050) ; approbation de la politique du dépôt depuis l'extension ; correctifs de version.

## [1.0.0] et [1.0.1]
- Première version publique en bêta : extension VS Code (chat, cockpit, Monitor, kill chain, matrice de couverture, audit, rapport), conteneurs Kali/Exegol, gate d'approbation, profils de mission. Le détail commit par commit est dans l'historique git.

[Non publié]: https://github.com/tomtimlt/RedWidow/compare/main...HEAD
