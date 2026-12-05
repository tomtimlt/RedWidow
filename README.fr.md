<div align="center">

<img src="docs/img/readme/hero-fr.png" alt="RedWidow. Tisse. Guette. Frappe. Emballe. L’atelier de pentest dopé à l’IA pour VS Code : le chat, la kill chain et le Monitor côte à côte" width="100%">

<br>
<br>

Vos conteneurs Exegol et Kali, vos terminaux, un Monitor en direct, une kill chain,
une matrice de couverture et un rapport au même endroit, avec un agent IA qui
n’exécute que ce que vous autorisez.

<br>

[![Version 1.0, bêta publique](https://img.shields.io/badge/version-1.0%20b%C3%AAta%20publique-E5132B?style=flat-square)](https://github.com/tomtimlt/RedWidow/releases)
[![CI](https://github.com/tomtimlt/RedWidow/actions/workflows/ci.yml/badge.svg)](https://github.com/tomtimlt/RedWidow/actions/workflows/ci.yml)
[![Licence MIT](https://img.shields.io/badge/licence-MIT-E5132B?style=flat-square)](LICENSE)
![VS Code 1.90+](https://img.shields.io/badge/VS%20Code-1.90%2B-606168?style=flat-square)
![Windows et Linux](https://img.shields.io/badge/Windows%20%7C%20Linux-606168?style=flat-square)
![Docker](https://img.shields.io/badge/Docker-requis-606168?style=flat-square)

**[Télécharger](https://github.com/tomtimlt/RedWidow/releases)** ·
**[Démarrage rapide](#démarrage-rapide)** ·
**[English](README.md)** ·
**[Signaler un problème](https://github.com/tomtimlt/RedWidow/issues)**

</div>

<br>

<div align="center">
<img src="docs/img/readme/preview-fr.gif" alt="Aperçu animé : une cible verrouillée dans la toile, la veuve descend sur son fil, le logo RedWidow apparaît" width="640">
<br>
<sub><a href="docs/video/redwidow-promo-fr.mp4">▶ Voir le film de 50 secondes</a></sub>
</div>

<br>

> [!WARNING]
> **Usage autorisé uniquement : CTF, laboratoires et missions encadrées.**
> Ne testez que des systèmes qui vous appartiennent ou pour lesquels vous avez
> une autorisation écrite. Vous restez responsable de ce que l’agent fait en
> votre nom.

## Tisse. Guette. Frappe. Emballe.

Un pentest, ce sont des dizaines de terminaux, de scans et de notes éparpillés.
RedWidow chasse comme la veuve noire, et réunit toute la mission au même endroit,
dans VS Code.

| | Phase | Ce que fait RedWidow |
| :-- | :-- | :-- |
| **[01 Tisse](#01-tisse--repérage)** | Repérage | Prépare vos conteneurs Exegol et Kali et y lance les scans. |
| **[02 Guette](#02-guette--analyse)** | Analyse | Montre chaque commande en direct et relie chaque trouvaille dans une kill chain. |
| **[03 Frappe](#03-frappe--action)** | Action | Demande votre accord avant chaque action sensible, ou travaille seul pour la durée que vous fixez. |
| **[04 Emballe](#04-emballe--rapport)** | Rapport | Suit la couverture, garde une trace d’audit et rédige le brouillon du rapport. |
| **[05 Apprends](#05-apprends--mode-apprentissage)** | Mode Apprentissage | Explique où vous en êtes à partir de votre cours et de votre terminal. Il n’exécute jamais rien. |

L’IA est une aide que vous appelez, pas le pilote.

### L’interface en quatre espaces

Chaque espace a une seule porte (**Mission**, **Cockpit**, **Réglages** dans la barre de titre de la vue et des onglets). Rien ne disparaît : le reste s’ouvre depuis là, depuis les commandes « / » du chat ou depuis le lanceur (`Alt+J Alt+J`, `Ctrl+J Ctrl+J` sur macOS).

| Espace | Rôle | Contenu |
| :-- | :-- | :-- |
| **Chat** | Faire | La conversation, l’historique, les sessions et les commandes « / » (`/mission`, `/killchain`, `/toile`, `/monitor`, `/cockpit`, `/environnement`…). La pastille **MODE** bascule entre Supervisé, Apprentissage et Bypass. |
| **Mission** | Suivre et prouver | Un seul onglet : Vue d’ensemble (Projet, Fiche programme, Engagement, Comptes de test), Kill chain, Toile (Graphe ou Liste des commandes), Preuves et audit, Rapport. |
| **Cockpit** | Outiller | Conteneurs, terminaux et Environnement du projet (état et observations). |
| **Réglages** | Configurer | Fournisseurs, Intégrations, Apparence (langue comprise), Système, Atlas. |

Raccourcis (`Alt+J`, puis) : `C` chat, `N` nouveau chat, `M` Mission, `K` Cockpit, `S` Réglages, `T` terminal. La palette de commandes ne liste que ce qui vaut d’être saisi : les autres commandes restent enregistrées et s’ouvrent depuis la Mission, le lanceur ou « / ».

<br>

## 01 Tisse · Repérage

<img src="docs/img/readme/01-weave-fr.png" alt="Tisse : le chat, où l’agent lance nmap, whatweb, ffuf et sqlmap dans le conteneur kali-1 et trouve une entrée" width="100%">

- **Conteneurs Exegol et Kali**, préparés et pilotés depuis le cockpit. Les terminaux s’ouvrent directement dedans, comme n’importe quel terminal de l’éditeur.
- **Donnez-lui une cible** dans le chat. L’agent lance les outils dans votre conteneur, lit les résultats et propose la suite.
- `@` cite un conteneur, `#` un terminal ouvert (l’agent lit sa sortie), `/` ouvre les commandes.
- Plusieurs conversations en parallèle, avec un historique partagé par projet.
- Le **fournisseur** et le **modèle** de votre choix pour le message suivant : OpenCode, Claude ou OpenAI.

## 02 Guette · Analyse

<img src="docs/img/readme/02-watch-fr.png" alt="Guette : la kill chain, graphe des trouvailles reliées, au-dessus du Monitor et de sa sortie numérotée en direct" width="100%">

- **La liste des commandes** (Mission › Toile › Liste, l’ancien Monitor) suit chaque commande et chaque requête web de l’agent, en direct, avec des filtres.
- **La kill chain** relie hôtes, identifiants, sites, étapes et butin. Chaque trouvaille a un état (confirmé, hypothèse, échec) et sa technique **MITRE ATT&CK**. **Rejouer** parcourt le chemin retenu nœud par nœud, et un clic sur un nœud ouvre sa fiche complète.
- **Les sorties longues** sont conservées en entier et se relisent par tranche ou par recherche.

## 03 Frappe · Action

<img src="docs/img/readme/03-strike-fr.png" alt="Frappe : une carte d’approbation avec l’outil, la commande sqlmap, la raison et les boutons Autoriser une fois, Refuser et Toujours" width="100%">

- **Pilotez-la.** L’agent propose, vous validez : une carte montre l’outil, la commande et la raison, avec *Autoriser une fois*, *Refuser* ou *Toujours*.
- **Ou lâchez la bête.** Le **Bypass** laisse l’agent travailler sans demander, pour la durée de votre choix (de 1 minute à 48 heures) ou sans limite. Il se coupe quand le moteur s’arrête.
- Le niveau d’encadrement **Acharné** pousse l’agent à continuer tant qu’il a des pistes à suivre seul, et à s’arrêter quand vous seul pouvez le débloquer.
- Un bouton **Stop** dans la zone de saisie pendant une exécution.
- **Comptes de test** : vos identifiants ou un cookie de session, gardés dans le coffre de secrets de VS Code, pour que l’agent teste les zones authentifiées. Les valeurs sont masquées dans les journaux et les exports.

## 04 Emballe · Rapport

<img src="docs/img/readme/04-wrap-fr.png" alt="Emballe : un rapport de constats avec une barre de gravités et des constats Élevée, Moyenne, Faible et Info" width="100%">

- **Une matrice de couverture** montre ce qui est testé, négatif, bloqué ou confirmé, en couleurs, avec un bandeau quand une faille est confirmée.
- **L’audit** garde les actions, les décisions et les captures du projet. Son export ZIP contient le fil de la mission, les journaux et des empreintes SHA-256.
- **Le brouillon du rapport** s’exporte en Markdown, prêt à compléter avec vos preuves et vos recommandations.
- **Mesurer une exécution** : la commande `trace` lit un ZIP d’audit et indique où l’agent a perdu du temps (appels, répétitions, recherches, blocage probable).

```bash
node packages/cli/dist/main.js trace mon-audit.zip
```

## 05 Apprends · Mode Apprentissage

<img src="docs/img/readme/05-learn-fr.png" alt="Mode Apprentissage : un terminal kali-1 à côté du chat, qui lit le terminal et le cours et donne un indice plutôt que la solution" width="100%">

Bloqué sur une box HTB ? Ajoutez votre cours, citez votre session de terminal
avec `#`, et RedWidow explique où vous en êtes à partir de ce que vous avez
réellement tapé. Le mode Apprentissage ne lit que les cours et le contexte du
terminal : il cite ses sources, donne un indice plutôt que la réponse, et
n’exécute ni n’écrit jamais rien.

Aucun cours n’est fourni avec RedWidow : ajoutez des sources sous licence
ouverte, un dossier par source.

## Un profil par type de mission

| Profil | Pour quoi | Document demandé |
| :-- | :-- | :-- |
| **Pentest** (par défaut) | Mission à la volée, tous les outils après approbation | Aucun |
| **HTB / CTF** | Énumération, exploitation, drapeaux | Aucun |
| **Bug bounty** | Respect des règles d’un programme, preuves minimales | Fiche programme |
| **Red Team** | Plan de campagne, ATT&CK, déconfliction | Fiche d’engagement |
| **Mentor** | Pédagogie : l’agent explique sans agir | Aucun |

Aucun profil n’impose les documents d’un autre. Pour un bug bounty, collez
l’adresse du programme et cliquez sur **Remplir par IA** : une conversation
dédiée lit la page et rédige le périmètre, les exclusions, le rythme et le
User-Agent, en citant ses sources. Rien ne s’applique avant votre validation.

## À votre façon

<img src="docs/img/readme/06-yours-fr.png" alt="La page Apparence avec les jeux de couleurs RedWidow : Widow, Sentinelle, Braise, Venin, Arctique et les autres" width="100%">

Chaque jeu de couleurs est réglé pour les thèmes clair, sombre et contraste élevé,
et s’applique aussitôt à toutes les vues. Widow, noir profond et cramoisi, est
le jeu par défaut.

<br>

## Architecture

Le schéma Mermaid est dans le [README anglais](README.md#architecture). En bref : l'extension VS Code pilote le moteur (`packages/core`), dont la **gate d'approbation** est l'unique autorité sur chaque appel d'outil, quel que soit l'adaptateur d'agent (`agent-sdk` pour Claude, `agent-opencode` pour OpenCode). Seuls les appels approuvés atteignent Docker, donc vos conteneurs Kali ou Exegol. Le recorder masque les secrets avant le journal JSONL, d'où sont tirés le graphe de kill chain, l'export HTML et l'audit. Les choix structurants sont dans les [ADR](docs/adr/README.md).

## Usage responsable

RedWidow est conçu pour les **tests de sécurité autorisés** : CTF, labs, bug bounty dans le respect de leurs règles, missions avec périmètre signé.

- Ne testez que des systèmes qui vous appartiennent ou pour lesquels vous avez une **autorisation écrite**, dans le périmètre et la période convenus.
- Ne visez jamais des tiers ; ne l'utilisez pas pour nuire, harceler ou extorquer.
- Vous êtes responsable de ce que l'agent fait en votre nom. Lisez chaque carte d'approbation ; n'utilisez **Bypass** que sur des cibles et pour des durées que vous maîtrisez.
- Un modèle peut se tromper : continuez de lire ce qu'il demande d'exécuter.

Une vulnérabilité dans RedWidow ? Voir [SECURITY.md](SECURITY.md).

## Par rapport à Exegol

[Exegol](https://exegol.com/) est un environnement de conteneurs de pentest mature, porté par sa communauté, avec une large boîte à outils. RedWidow ne le remplace pas : il **utilise des conteneurs Exegol (ou Kali)** et ajoute par-dessus une couche d'agent IA (approbations, Monitor, kill chain, audit) dans VS Code. Pour la seule boîte à outils, Exegol suffit ; pour la faire piloter par un agent sous votre contrôle, c'est le rôle de RedWidow.

## Installation

**Prérequis :** VS Code 1.90 ou plus, Docker démarré, un conteneur Exegol ou Kali
(RedWidow peut le préparer) et un compte chez un fournisseur de modèles (OpenCode
propose des modèles gratuits).

1. Téléchargez le `.vsix` de votre plateforme dans la [dernière version](https://github.com/tomtimlt/RedWidow/releases) :

   | Plateforme | Fichier |
   |---|---|
   | Windows (x64) | `redwidow-1.0.9-win32-x64.vsix` |
   | Linux (x64) | `redwidow-1.0.9-linux-x64.vsix` |
   | macOS, Apple Silicon | `redwidow-1.0.9-darwin-arm64.vsix` |
   | macOS, Intel | `redwidow-1.0.9-darwin-x64.vsix` |

2. Dans VS Code : **Extensions** → `···` → **Installer à partir de VSIX…**
3. Ouvrez **RedWidow** dans la barre d’activité.

Sous macOS, Docker Desktop doit être démarré. RedWidow cherche `docker` dans votre
`PATH`, dans `~/.docker/bin`, dans `/usr/local/bin` et dans `/opt/homebrew/bin`.

## Démarrage rapide

1. **Réglages → Fournisseurs** : configurez un fournisseur de modèles.
2. **Mission → Vue d’ensemble → Projet** : créez un projet. Son dossier est créé pour vous.
3. **Cockpit → Nouveau conteneur** : il se lie tout seul au projet.
4. Dans le chat, **Configurer** : choisissez le fournisseur, le modèle et le niveau d’encadrement.
5. Donnez-lui une cible, par exemple *« scanne 10.10.11.42 et résume les services exposés »*.

### Construire depuis les sources

Node.js 22.12+ et pnpm (version épinglée dans `package.json`).

```bash
pnpm install --frozen-lockfile
pnpm build
node packages/cli/dist/main.js --help
```

`pnpm check` lance lint, types et tests (comme la CI). Voir [CONTRIBUTING.md](CONTRIBUTING.md).

## Limites connues

- **Bêta publique.** RedWidow est utilisable au quotidien mais jeune : des défauts d’interface sont possibles, [signalez-les](https://github.com/tomtimlt/RedWidow/issues).
- Pas encore sur le Marketplace : installation par le fichier `.vsix`.
- Windows et Linux sont testés. **Les versions macOS existent mais n’ont pas encore été testées sur un vrai Mac** : signalez ce que vous constatez.
- Les résultats dépendent du modèle : un modèle gratuit trouve moins qu’un modèle de pointe, et RedWidow ne promet aucun résultat.
- La relance automatique du niveau Acharné fonctionne avec OpenCode.

## Feuille de route

Liste honnête tirée de [`docs/architecture-issues.md`](docs/architecture-issues.md), sans promesse de date :

- Valider macOS sur du vrai matériel, et les ajouts récents dans l'hôte VS Code réel et en remote.
- Support de podman (Docker uniquement aujourd'hui).
- Nettoyer les conteneurs quand le client Docker est tué par SIGKILL.
- Rotation des journaux (seul un plafond d'octets existe).
- Export HTML : recherche, pagination, repli de sous-arbres.
- Décider d'une publication npm des paquets.

## Licence et mentions

RedWidow est open source, sous licence **[MIT](LICENSE)**. Les contenus tiers
(OWASP, HackTricks, Attack Flow, OpenCode) et leurs licences sont listés dans
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Exegol, Kali Linux,
HackTheBox, OWASP et MITRE ATT&CK sont des noms de leurs propriétaires
respectifs ; RedWidow n’est affilié à aucun d’eux.

<div align="center">
<br>
<sub>Fait pour celles et ceux qui cassent des choses exprès, avec la permission.</sub>
</div>
