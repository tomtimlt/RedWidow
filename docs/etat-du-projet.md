> **Lot 0.3.70 — Audit automatique :** T01/T02/T05/T06 et première capture
> manuelle durable sont décrits dans [Audit](audit.md), [ADR 0033](adr/0033-audit-automatique-par-projet.md)
> et [la livraison 0.3.70](livraison-0.3.70.md). Les relevés ci-dessous restent historiques.

> **Travail local 0.3.63, 30 octobre 2026 :** le manifeste est désormais 0.3.63 sur
> `temp/0.3.63-agent-solo`. Bureau de mission, preuves explicites et export Attack
> Flow sont décrits dans [la livraison locale](livraison-0.3.63.md) et
> [ADR 0032](adr/0032-bureau-de-mission-sans-memoire-implicite.md).
> Push, tag et publication attendent la décision utilisateur. Les statuts 0.3.62
> ci-dessous restent le relevé historique, pas une publication de la 0.3.63.

# RedWidow — parcours, état actuel et reprise

État inspecté le 28 octobre 2026 pour la version 0.3.62. Ce document sert de point d'entrée produit ;
les ADR expliquent les décisions, les idées restent une réserve.

## Le parcours de référence

**Choisir un projet → travailler avec l'agent (dans un conteneur qui voit son
dossier) → approuver les actions nécessaires → consulter les résultats et les
traces.**

Le projet regroupe un dossier de travail et les trouvailles, sans liste de
conteneurs (ADR 0054, racine commune). Il vit sous la racine `redwidow.root`
(`projets/`, `conteneurs/`, `ressources/`) ; un conteneur démarré peut servir
l'agent si le dossier du projet est sous l'un de ses montages. Le conteneur par
défaut (`primary`) est une simple préférence ; il n'autorise pas à lui seul une
exécution, la gate approuve chaque appel. Le mode Apprentissage constitue un
parcours distinct, en lecture seule sur les cours.

## Quelle version décrit-on ?

La version du manifeste est **0.3.62**. Les paragraphes
0.3.19 à 0.3.29 ci-dessous sont des relevés historiques, pas les preuves de
validation de ce lot. Les artefacts publiés sont accessibles dans les
[releases GitHub](https://github.com/tomtimlt/RedWidow/releases).

## Lot 0.3.62 — atelier de mission et bureau agent (poussé, publication bloquée)

Commandes d’ouverture/restauration du layout, préparation des dossiers sans
écrasement, montage réel ajouté au contexte et lecture paginée de fichiers sous
la racine approuvée. Le Monitor présente une frise latérale indépendante avec
sélection persistante ; Terminal, Chat et Monitor sont accessibles directement.

Catalogue fermé de dix connecteurs MCP locaux, configuration utilisateur machine
par UUID et maximum quatre services par projet. Les deux adaptateurs utilisent
les outils neutres et le transport de l’extension, sans SDK MCP dans core. Gate,
Bypass, TLS et mode Apprentissage sont conservés. Les serveurs tiers restent à
installer/configurer ; cette version ne lance pas de commande stdio arbitraire.

Cinq profils méthodologiques et SKILL.md (mentor, bug bounty, out of the box,
red team, HTB), sources Superpowers et Trail of Bits épinglées, attribution et
licences embarquées. Résumé initial court, textes complets consultables par outil
à la demande. Voir [atelier-agent.md](atelier-agent.md) et ADR 0031 pour la phase
finale de réflexion sur le contexte du modèle et les limites exactes du lot.

Validation locale : **2 043 tests réussis, 14 ignorés**, typage et build réussis.
Neuf parcours Chromium couvrent trois thèmes et deux largeurs, la sélection
persistante du Monitor, le catalogue et les boutons de mission. Le transport
générique est testé avec des serveurs MCP factices SSE/HTTP et les limites de
chemin, configuration et droits sont vérifiées. Les packagings locaux Linux et
Windows ont réussi ; leurs VSIX, manifestes, médias, binaires et fichiers SHA-256
ont été vérifiés. Les quatre fichiers sont conservés dans le dossier local de
livraison `/workspace/work/redwidow-release-0.3.62`, sans ajout au dépôt.

Le commit **fe29abe** et le tag **v0.3.62** sont poussés sous `tomtimlt`.
Le [workflow 40780315709](https://github.com/tomtimlt/RedWidow/actions/runs/40780315709)
a été bloqué avant toute étape : GitHub signale des paiements récents échoués
ou un plafond de dépenses à augmenter dans « Billing & plans ». Aucune release
0.3.62 ni aucun asset public n’ont été publiés par ce workflow. La dernière
release publiée et vérifiée reste **0.3.61**. Aucun réglage de facturation n’a
été modifié et aucune publication manuelle n’a contourné ce blocage.

Après résolution de la facturation par le titulaire du compte, relancer le
même workflow avec `gh run rerun 40780315709 --repo tomtimlt/RedWidow`, sans
déplacer le tag. Suivre son exécution, puis télécharger et vérifier les deux
VSIX distants et leurs fichiers SHA-256 avant d’annoncer la release disponible.

Les logiciels tiers, la disposition native Windows et le correctif HTTPS sur
le poste utilisateur ne sont pas présentés comme validés par les tests cloud.
Aucun appel payant exécuté.

## Lot 0.3.61 — projets et MCP Burp Suite (publié)

La page Projet permet de renommer et retirer une fiche active ou inactive, avec
saisie/confirmation natives et revalidation après dialogue. Le dossier VS Code,
les conteneurs, les notes, les trouvailles et les journaux ne sont pas supprimés.
Un projet actif retiré n’en active aucun autre ; ses conversations restent isolées.
L’ancienne action ambiguë « Délier le conteneur affiché » passe aussi par le
parcours confirmé ; son bouton est remplacé par la gestion explicite des projets.

Le MCP Burp officiel est connecté en option, désactivé par défaut, sur le poste
local seulement : port utilisateur machine, SSE ou HTTP. Claude et OpenCode
utilisent le même transport dans l’extension et les définitions d’outils neutres du cœur. La gate
plafonne les appels à ask et refuse leur mémorisation globale ; le Bypass conserve
son contrat. L’Apprentissage reste limité aux cours. Une commande et des boutons
Contrôle système configurent et testent la connexion sans appel au modèle.
Aucune commande Java ou configuration MCP arbitraire n’est exécutée. Voir ADR 0030.

Le maximum de pièces jointes passe à **10 fichiers**, avec les limites actuelles
64 Kio/fichier et 256 Kio cumulés. **40 Mo/fichier et 400 Mo cumulés ne sont pas
implémentés** : la stratégie de consultation des gros fichiers reste à préciser.

Validation locale : **2 030 tests réussis, 14 ignorés**, typage et build réussis.
Les trois parcours Chromium couvrent les projets actifs/inactifs, les boutons,
le brouillon de notes, les tours en cours et les états de connexion Burp dans les
thèmes sombre, clair et contraste élevé. Le test d’architecture du cœur reste
inchangé et passe : aucun SDK MCP ou agent dans ses dépendances. Les essais du
transport MCP utilisent des serveurs factices SSE/HTTP, sans appel au modèle.
Le packaging Linux local a réussi. Le commit **93bb465**, poussé sous `tomtimlt`,
est marqué **v0.3.61**. Le [workflow 40770806950](https://github.com/tomtimlt/RedWidow/actions/runs/40770806950)
a réussi dès sa première exécution. Les quatre assets de la
[release 0.3.61](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.61) ont été
téléchargés et vérifiés : SHA-256 GitHub et fichiers conformes, ZIP intègres,
manifeste 0.3.61, binaires natifs et empreintes embarquées conformes, code de
gestion des projets et client MCP présents, médias identiques aux sources.
La connexion à Burp réel et les certificats HTTPS Windows restent à confirmer
sur le poste utilisateur ; les tests cloud ne prouvent pas cette recette.

## Lot 0.3.60 — fichiers joints au chat (publié)

Le trombone et le glisser-déposer dans la zone de saisie ajoutent des textes,
logs et fichiers de code UTF-8. Les noms et boutons de retrait restent visibles
avant envoi : 5 fichiers au maximum, 64 Kio chacun, 256 Kio cumulés. Les images,
PDF et autres formats binaires ne sont pas interprétés par cette version.
Les contenus sont transmis comme données au fournisseur, sans chemin local et
sans copie automatique dans le conteneur. Le journal du moteur conserve le prompt
avec les protections de masquage existantes ; éviter de joindre des secrets.

L’extension revalide tailles, forme, confiance, conversation et projet. Les
mentions de terminal contenues dans un fichier ne déclenchent pas de lecture.
Un refus conserve le brouillon ; un changement de conversation retire les pièces
jointes et invalide les lectures en cours. Aucun contenu de fichier n’est stocké
dans l’état persistant de la webview. Gate, CSP et TLS strict restent inchangés.

Validation locale : **2 003 tests réussis, 14 ignorés**, typage et build réussis.
Trois parcours Chromium couvrent les thèmes sombre, clair et contraste élevé :
sélection, dépôt, retrait, formats et tailles refusés, acquittement, brouillon
conservé après refus, réponses périmées et lecture retardée après changement de
chat. Le premier essai de la suite complète a été interrompu en bac à sable
restreint ; l’exécution avec processus et serveurs locaux autorisés a réussi.
Aucun appel payant effectué. Voir ADR 0029.

Le commit **ec490ed**, poussé sous `tomtimlt`, est marqué **v0.3.60**. Le
[workflow 40703480393](https://github.com/tomtimlt/RedWidow/actions/runs/40703480393)
a réussi dès sa première exécution. Les quatre assets de la
[release 0.3.60](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.60) ont été
téléchargés puis vérifiés : SHA-256 GitHub et fichiers conformes, archives
intègres, manifeste 0.3.60, binaires Linux/Windows et empreintes embarquées
conformes, présence des pièces jointes et correspondance des médias aux sources.
La sélection native et le correctif HTTPS restent à confirmer dans VS Code sur
le poste Windows de l’utilisateur ; les contrôles cloud ne prouvent pas ce test.

## Lot 0.3.59 — six teintes et effet d’effort maximal (publié)

Les commits jusqu’à `7749b8f` sont adaptés : six teintes Multicolore sans jaune
ni orange décoratifs, et dégradé animé au dernier niveau d’effort disponible.
Le calcul suit les niveaux et variantes réellement exposés ; Auto n’anime pas
le curseur. Mouvement réduit, contraste élevé, couleurs forcées et vues masquées
sont respectés. Les corrections de contraste, l’enregistrement des palettes,
les confirmations natives et les consignes agents restent conservés. Voir les
[retours d’intégration](retour-refonte-interface.md).

Validation locale : **1 981 tests réussis, 14 ignorés**, typage et build réussis.
Les 15 parcours Chromium couvrent les cinq palettes et les trois thèmes : Auto,
minimum/maximum, variantes OpenCode, mouvement réduit, couleurs forcées, vue
masquée et six pastilles. Diff relu ; aucun appel payant lancé.

Le commit **264d46b**, poussé sous `tomtimlt`, est marqué **v0.3.59**. Le
[workflow 40691312127](https://github.com/tomtimlt/RedWidow/actions/runs/40691312127)
a réussi après relance identique. La première tentative s’était arrêtée sur le
test Linux de huit tâches concurrentes : état encore `starting` au contrôle au
lieu de `running`. Aucun code de superviseur ni assertion n’a été modifié ; la
suite complète passe à la relance, suivie du build et des deux packagings.
Les quatre assets de la [release 0.3.59](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.59)
ont été téléchargés et vérifiés : deux VSIX et leurs SHA-256, digests GitHub
conformes, ZIP intègres, manifeste 0.3.59, binaires natifs conformes à leurs
empreintes et médias identiques au commit validé. Six teintes, six pastilles et
effet maximal sont présents ; protections et consignes agents sont conservées.
La vérification native Windows des certificats système reste ouverte.

## Lot 0.3.58 — Apparence et Multicolore (publié)

Les trois commits jusqu’à `834cff1` de `design/ui-vscode` sont examinés. Apparence
est raccordée au vrai réglage `redwidow.palette` : cinq cartes, clavier, aperçus
indépendants, validation stricte, enregistrement confirmé et propagation sans
rechargement. Multicolore répartit huit teintes ; Bastion se replie sur Sentinelle.
La cascade et les contrastes du prototype sont corrigés ; états et contraste
élevé sont préservés. Le crédit du cerveau externe reste incomplet et ce SVG
n’est pas repris. Les confirmations natives et les consignes de mission restent
conservées. Voir les [retours d’intégration](retour-refonte-interface.md).

Validation locale : **1 981 tests réussis, 14 ignorés**, typage et build réussis.
Les tests vérifient les messages de palette, le rejet des champs/valeurs inconnus,
la cohérence des listes et les contrastes. Les neuf parcours Chromium couvrent
Apparence, chat et Monitor sur trois thèmes et trois largeurs : confirmation,
erreur/reprise, clavier, brouillon conservé et états préservés. Trois essais
complémentaires valident le cycle des liserés sur les conteneurs réels du chat.
Captures et diff relus ; aucun appel payant lancé.

Le commit **54d7b2b**, poussé sous `tomtimlt`, est marqué **v0.3.58**. Le
[workflow 40687792826](https://github.com/tomtimlt/RedWidow/actions/runs/40687792826)
a réussi. Les quatre assets de la [release 0.3.58](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.58)
ont été téléchargés et vérifiés : deux VSIX et leurs SHA-256, digests GitHub
conformes, ZIP intègres, manifeste 0.3.58, binaires natifs conformes à leurs
empreintes et médias identiques au commit validé. Apparence, la liste blanche,
Multicolore et ses aperçus sont présents ; le SVG externe reste absent. Les
confirmations natives, les consignes communes de tenue de mission et le
transport HTTPS strict sont conservés. La recette native Windows, notamment
ses certificats système, reste à confirmer sur le poste utilisateur.

## Lot 0.3.57 — contrat explicite de tenue de mission (publié)

Les instructions communes imposent désormais la tenue de la Kill Chain à chaque
étape significative, sans rappel utilisateur : notes et états vérifiés, parents
réels, chemin retenu corrigé et écritures contrôlées. Le rapport final est requis
même si la mission est incomplète ; son contenu, son dossier et les limites de
l’aperçu actuel sont précisés. Animations et rejeu ne sont pas des outils à
inventer. Lecture seule, outils absents, arrêt immédiat et isolation des contextes
restent respectés. Voir le [contrat des agents](methodologie-agent.md).

Il s’agit de consignes injectées, pas d’un verrou du moteur ni d’un nouveau
contrat structuré de rapport pour l’interface. Aucun test d’obéissance facturé
n’est lancé. Validation locale : **1 979 tests réussis, 14 ignorés**, typage et
build réussis. Les tests des adaptateurs vérifient l’injection de la constante
commune, les reprises, l’apprentissage et le hook des sous-agents Claude.
Diff relu. Le commit **52f0b14**, poussé sous `tomtimlt`, est marqué **v0.3.57**.
Le [workflow 40667425123](https://github.com/tomtimlt/RedWidow/actions/runs/40667425123)
a réussi. Les quatre assets de la [release 0.3.57](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.57)
ont été téléchargés et vérifiés : deux VSIX et leurs SHA-256, digests GitHub
conformes, ZIP intègres, manifeste 0.3.57, binaires natifs conformes à leurs
empreintes et présence des deux contrats obligatoires dans le moteur distribué.
Les médias et protections précédents sont conservés. La vérification native
Windows des certificats système reste ouverte.

## Lot 0.3.56 — menu compact et cartes d’autorisation (publié)

Les deux nouveaux commits `122139c` et `6281a6b` de `design/ui-vscode` sont
adaptés : Configurer plus compact, texte fournisseur dépliable au clic et au
clavier, descriptions complètes accessibles, interrupteurs resserrés et retrait
du badge « À vérifier » des cartes. La navigation Tab inclut le sélecteur et le
texte dépliable. L’avertissement complet du Bypass demeure visible ; le masquage
proposé dans la maquette n’est pas repris. Les fonctions réelles, les réponses
uniques des cartes et les corrections du compteur sont conservées. Le maintien
reste supprimé. La carte est aussi restaurée après annulation ou erreur de la
confirmation native « Toujours » ; aucune autorisation n’est déduite de l’attente
et une confirmation périmée ne peut répondre à une nouvelle carte. Voir les
[retours au designer](retour-refonte-interface.md).

Validation locale : **1 979 tests réussis, 14 ignorés**, typage et build réussis
sous le reaper prescrit. Les tests de session couvrent annulation et erreur de
confirmation, reprise sans mémorisation et réponse périmée après changement de
conversation. Les **18 parcours Chromium** couvrent trois thèmes, largeurs
280/360/1 000 px et hauteurs 480/800 px : menu de 414–416 px dans ces cas, texte
repliable au clavier, Tab, avertissement intégral visible, 54 réponses initiales
sans doublon et 18 reprises de carte après annulation simulée. Captures et diff
relus ; aucun appel payant lancé.

Le commit **53ae824**, poussé sous `tomtimlt`, est marqué **v0.3.56**. Le
[workflow 40653406286](https://github.com/tomtimlt/RedWidow/actions/runs/40653406286)
a réussi. Les quatre assets de la [release 0.3.56](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.56)
ont été téléchargés et vérifiés : deux VSIX et leurs SHA-256, digests GitHub
conformes, ZIP intègres, manifeste 0.3.56 et binaires natifs conformes à leurs
empreintes embarquées. Les médias sont identiques au commit validé ; menu
compact, descriptions dépliables, état de confirmation et récupération après
annulation sont présents. Le maintien reste absent, l’avertissement Bypass
visible, et les archives, exports, méthodologie et TLS strict sont conservés.
La recette native Windows et ses certificats système restent à confirmer.

## Lot 0.3.55 — seconde passe graphique (publié)

Les nouveaux commits de `design/ui-vscode`, de `11543e8` à `d72f0e0`, sont
adaptés aux composants réels : en-tête et Monitor, focus clavier conservé sans
contour au clic souris, curseur d’effort sans éclair, cerveau original et repli
du formulaire de conteneur. Ce repli conserve le brouillon et rend le focus au
bouton d’ouverture.

Le Bypass utilise une aura magenta et un compteur fondé sur l’échéance réelle,
sans changer les permissions. Attente de confirmation, mode actif, expiration
et apprentissage sont distincts. Un seul minuteur de rendu est conservé ; il
s’arrête au masquage et à la fermeture. Le mouvement réduit et le contraste
élevé sont respectés, y compris sur l’aura de page. Le SVG externe dont la
licence reste à confirmer est écarté au profit du dessin original de `c874a10`.
L’appui maintenu reste supprimé. Voir les [retours au designer](retour-refonte-interface.md)
et l’amendement de l’[ADR 0028](adr/0028-integration-refonte-interface.md).

Validation locale : **1 976 tests réussis, 14 ignorés**, typage et build réussis
sous le reaper prescrit. Les tests ajoutés couvrent l’expiration de l’indication
Bypass et les contrastes du badge et du compteur. Les **18 parcours Chromium**
couvrent trois thèmes et trois largeurs : états réels, échéance, un seul
minuteur, masquage, apprentissage, mouvement réduit, focus clavier et repli sans
perte du brouillon. Captures relues et diff vérifié. Aucun appel payant lancé.
Le commit **4445a94**, poussé sous `tomtimlt`, est marqué **v0.3.55**. Le
[workflow 40649885839](https://github.com/tomtimlt/RedWidow/actions/runs/40649885839)
a réussi. Les quatre assets de la [release 0.3.55](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.55)
ont été téléchargés et vérifiés : deux VSIX et leurs SHA-256, digests GitHub
conformes, ZIP intègres, manifeste 0.3.55, binaires natifs des deux cibles
conformes à leurs empreintes embarquées. Les médias distribués sont identiques
au commit validé ; compteur, aura, repli et cerveau original sont présents,
et le maintien et le SVG externe sont absents. Archives, exports, méthodologie
et transport HTTPS strict restent présents. La recette native Windows reste
à confirmer ; la publication ne clôture pas la vérification des certificats
système sur le poste utilisateur.

## Lot 0.3.54 — retrait de l’appui maintenu (publié)

À la demande du propriétaire, le réglage « Appui maintenu », son délai de 900 ms,
son état local et sa jauge sont retirés. **Autoriser une fois**, **Refuser** et
**Toujours** répondent au clic simple ou au clavier. Une carte ne transmet
qu’une seule réponse ; la confirmation native « Toujours » et les contrôles
de la gate restent en place. Le reste de la refonte 0.3.53 est conservé.

Validation locale : **1 973 tests réussis, 14 ignorés**, typage et build réussis.
Le test spécifique au maintien retiré n’a plus lieu d’être. Les **18 validations
Chromium** couvrent les trois choix au clic ou au clavier, sur trois thèmes,
avec l’ancien réglage actif ou inactif : aucune attente et une seule réponse
par carte. Le réglage n’apparaît plus. Diff relu ; aucun appel payant lancé.
Le commit **5ad13af**, poussé sous `tomtimlt`, est marqué **v0.3.54**. Le
[workflow 40647064593](https://github.com/tomtimlt/RedWidow/actions/runs/40647064593)
a réussi. Les quatre assets de la [release 0.3.54](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.54)
ont été téléchargés : deux VSIX et leurs SHA-256 conformes aux digests GitHub,
ZIP intègres, manifeste 0.3.54 et binaires natifs conformes à leurs empreintes.
Les médias sont identiques au commit validé ; réglage, code et styles du
maintien sont absents des paquets. Les passages de la 0.3.53 ci-dessous
concernant le maintien sont historiques et remplacés par cette correction.

## Lot 0.3.53 — intégration de la refonte (publié)

La branche `design/ui-vscode` au commit `4565ce6` est portée dans les composants
réels : charte, cinq palettes, polices locales Geist, logo, cartes d’approbation,
Monitor, réglages et Kill Chain. Les contrats et protections de production sont
conservés, ainsi que les archives par pages et l’export SVG complet de la 0.3.52.
Le changement de palette ne recharge pas les vues ; l’appui maintenu de 900 ms
s’annule dès que la demande devient périmée. La gate conserve tous ses contrôles.

Les éléments simulés ont été raccordés aux données disponibles : le rail compte
l’activité de la page, l’horloge mesure le tour actif, le rejeu n’est qu’une
visualisation du chemin vert, et l’aperçu du rapport utilise les notes réelles,
sans identifiants ni loot et avec gravités « À évaluer ». Aucune progression
ni réussite n’est inventée. Voir l’[ADR 0028](adr/0028-integration-refonte-interface.md)
et les [retours au designer](retour-refonte-interface.md).

Validation locale : **1 974 tests réussis, 14 ignorés**, typage et build réussis.
Les anciennes assertions de charte ont été remplacées par celles de la refonte ;
les tests des protocoles, de la CSP et des contrôles de projet sont conservés.
Les **51 parcours Chromium** couvrent cinq vues, trois thèmes, trois largeurs et les
interactions de production ; aucun appel payant n’a été lancé. Diff relu.
Le commit **6ef6880**, sous `tomtimlt`, est poussé sur `main` et marqué
**v0.3.53**. Le [workflow 40607740766](https://github.com/tomtimlt/RedWidow/actions/runs/40607740766)
a réussi : contrôles, build et packaging Linux/Windows. Les quatre assets de la
[release 0.3.53](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.53) ont été
téléchargés et vérifiés : deux VSIX et leurs SHA-256, empreintes conformes aux
digests GitHub, ZIP intègres, manifeste 0.3.53, binaires natifs des deux cibles
conformes à leurs empreintes embarquées. Les médias de la refonte sont identiques
au commit validé ; les deux polices et leur licence locale, les commandes de
palette et d’aperçu, les archives, les exports, la méthodologie et le transport
HTTPS strict sont présents. Les fichiers SHA préexistants non suivis ne sont
pas ajoutés au dépôt.

La recette native Windows, notamment la
reconnaissance des autorités HTTPS système, reste à confirmer sur le poste
utilisateur ; cette refonte ne constitue pas une preuve de résolution TLS.

## Lot 0.3.52 — image complète et archives par pages (publié)

**Exporter l’image** et la commande `redwidow.exportKillchain` produisent un SVG
complet, avec noms entiers sur plusieurs lignes, tous les types et états et le
chemin vert persisté. Ni le cadrage ni les filtres ne retranchent d’élément.
L’hôte génère le XML échappé depuis les trouvailles du projet actif ; aucun SVG
ni chemin n’est accepté de la webview. Le dialogue natif et les contrôles de
projet et de documents non enregistrés précèdent l’écriture.

Le chat et le Monitor proposent **Précédents / Suivants / Revenir au direct**.
Chaque page reste limitée à 300 éléments ; les archives sont relues par blocs
depuis les journaux validés de cette conversation, y compris au-delà de 16 Mio,
sans accumuler tous les événements en mémoire. Le moteur et ses approbations
restent actifs pendant la lecture. Les lectures périmées et caches sont invalidés
au changement de conversation. Les lignes invalides et journaux absents sont
signalés. La rétention et les limites des sorties restent inchangées.

Le Monitor ne masque plus les commandes 201 à 300 de la page et ne construit
plus le chat invisible. Les cartes repliées créent leurs détails à l’ouverture ;
les nœuds inchangés sont réutilisés sans dupliquer les longues sorties. Les
corrélations de processus sont nettoyées et le flux est regroupé toutes les
100 ms, sans retarder les approbations, résultats, erreurs ni fins de tour.

Sur 300 commandes simulées et 20 actualisations, le DOM du chat passe de
5 276 à 3 776 éléments, celui du Monitor de 6 876 à 2 573. Le tas JavaScript
après GC est respectivement d’environ 4,25 → 4,23 Mo et 4,36 → 4,21 Mo dans
ce scénario Chromium. Ces mesures locales ne représentent pas la RAM totale
de VS Code Windows, des agents ou de Docker ; aucun plafond n’est promis.
Le chantier n’inclut pas une refonte des runtimes ni des optimisations demandant
une recherche approfondie. Voir l’[ADR 0027](adr/0027-pages-de-journal-et-export-image.md).

Validation locale : **2 023 tests réussis, 14 ignorés**, typage et build réussis.
Les tests couvrent 905 éléments sans trou ni doublon, résultats tardifs, lecture
au-delà de 16 Mio, journal invalide et lecture annulée après changement de
conversation. Les 27 parcours Chromium, puis neuf rejoués après le dernier
ajustement du cache, couvrent chat/Monitor/suivi, trois thèmes, fenêtres étroites,
détails à la demande et isolation des conversations. Neuf parcours Kill Chain
vérifient le bouton d’export ; le SVG est relu dans Chromium (six nœuds de démo,
tous les liens et aucun texte hors cadre). Diff relu. Un test de processus a
échoué sous concurrence Chromium avant réception du PID attendu (NaN) ; la
suite complète exécutée seule passe sans modification de ses assertions.

Le commit **b1abd63**, sous `tomtimlt`, est poussé sur `main` et marqué
**v0.3.52**. Le [workflow 40552923476](https://github.com/tomtimlt/RedWidow/actions/runs/40552923476)
a réussi : contrôles, build et packaging Linux/Windows. Les quatre assets de la
[release 0.3.52](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.52) ont été
téléchargés et vérifiés : deux VSIX et leurs fichiers SHA-256, empreintes
conformes aux digests GitHub, ZIP intègres, manifeste 0.3.52 et présence du
lecteur paginé, de l’export SVG et des scripts finaux. Les confirmations Windows
déjà ouvertes (autorités HTTPS et restauration du dossier) restent distinctes.

## Lot 0.3.51 — icône de suivi du bas (publié)

Le bouton du Monitor et du suivi de commande affiche uniquement une flèche
vers le bas. Le nom accessible, l'infobulle d'action et `aria-pressed` conservent
le sens et l'état du suivi. Cliquer ne remplace plus l'icône par du texte.
Le comportement de suivi et de lecture libre est conservé.
Validation : **2 014 tests réussis, 14 ignorés**, typage et build réussis.
Les 18 parcours Chromium (Monitor/suivi, trois thèmes et trois largeurs)
vérifient le suivi, le clavier, l'absence de texte visible et la conservation
de l'icône après bascule. Diff relu.
Le commit **18e88a0**, sous `tomtimlt`, est poussé et marqué **v0.3.51**.
Le [workflow 40518939581](https://github.com/tomtimlt/RedWidow/actions/runs/40518939581)
a réussi. Les deux VSIX et leurs SHA-256 de la
[release 0.3.51](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.51)
ont été téléchargés : empreintes conformes aux fichiers SHA et digests GitHub,
ZIP intègres, version et flèche vérifiées. Le script embarqué conserve l'icône
lors des bascules du suivi.

## Lot 0.3.50 — Kill Chain, chemin retenu et préparation des rapports (publié)

Les liens peuvent être marqués en vert par l'agent (`mark_path`) et corrigés
par l'utilisateur. Le champ `pathFrom` reste un sous-ensemble de `from` ; les
états et les preuves ne sont pas changés. Le marquage persiste par projet,
les écritures sont sérialisées avec les notes et la gate garde les refus
explicites. Voir [ADR 0026](adr/0026-chemin-retenu-killchain.md).

Clic dans le vide et Échap désélectionnent. La légende se replie et ses boutons
Type/État atténuent les autres nœuds, avec critères combinables et remise à zéro.
La barre d'actions a sa propre rangée pour ne plus couvrir la légende en petit
écran. Le bouton et la commande d'export créent un brouillon Markdown local,
sans identifiants ni loot, à reprendre dans SysReptor ou un autre rédacteur.
Ce n'est ni un PDF final ni une archive d'import SysReptor ; aucune instance
n'est encore installée. Les fichiers non enregistrés ne sont pas écrasés.

[Étude des rapports et MCP](rapports-et-mcp.md) : SysReptor dispose de `reptor mcp`,
Ghostwriter est une alternative DOCX. Le MCP officiel Burp 1.3.0 a été compilé
et ses **97 tests ont réussi**, dont initialisation/listage MCP sur serveur
réel avec API Montoya simulée. Un vrai Burp Windows et un raccordement de ses
outils à la gate RedWidow restent à tester. La modularité MCP/harnais reste dans
la feuille de route ; aucun serveur MCP arbitraire n'est branché dans ce lot.

Validation : suite complète **2 013 tests réussis, 14 ignorés**, typage et build
réussis ; après le dernier durcissement du parseur d'export, **58 tests ciblés**,
le typage et le build repassent. **9 parcours Chromium** passent (280, 360 et
900 px, thèmes sombre, clair et contraste élevé), avec sélection, filtres,
repli, clavier, liens, export et absence de débordement. Captures inspectées.
Le jeton GitHub du terminal fonctionne à nouveau sous `tomtimlt` au contrôle
préalable. Diff relu.

Le commit **669dec0**, sous `tomtimlt`, est poussé et marqué **v0.3.50**.
Le [workflow 40511870286](https://github.com/tomtimlt/RedWidow/actions/runs/40511870286)
a réussi avec **2 014 tests réussis, 14 ignorés** dans sa suite complète.
Les deux VSIX et leurs SHA-256 de la
[release 0.3.50](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.50)
ont été téléchargés : quatre assets publiés, empreintes conformes aux fichiers
SHA et digests GitHub, ZIP intègres, version, outil autonome, données de chemin,
filtres, repli de légende et export vérifiés dans les bundles. Aucun binaire,
certificat utilisateur, secret ou artefact de l'essai Burp n'est ajouté au dépôt.
Le dialogue d'export et les intégrations avec de vraies instances Windows
restent à confirmer sur le poste de l'utilisateur.

## Lot 0.3.49 — refus de quota et attente fournisseur visibles (publié)

Test réel autorisé avec la clé de l'environnement cloud, le binaire embarqué,
l'isolation activée et le modèle gratuit découvert au runtime
`opencode/deepseek-v4.1-flash-free`. Sur « hey », Zen renvoie « Free usage
exceeded, subscribe to Go » après environ 3 secondes ; OpenCode annonce une
nouvelle tentative dans 42 994 999 ms (environ 12 heures). Le chat ignorait
`api.retry` et continuait à afficher « Réflexion ». Le test initial a été
interrompu par son signal à 90 secondes, sans réponse et sans coût annoncé.

Le refus de quota connu termine maintenant le tour avec un diagnostic français.
Un retry annoncé à plus de 60 secondes termine aussi le tour en erreur explicite.
Ce seuil vise seulement le délai d'une nouvelle tentative, pas la durée d'une
réponse en cours, d'une tâche ou d'une approbation. Les retries courts restent
possibles et le chat affiche leur diagnostic avec un indicateur fournisseur,
effacé à la reprise de la réponse ou à la fin du tour.

Un second essai réel obtient le même refus et termine en **4,3 secondes**,
avec `QuotaExceeded`, sans nouvelle tentative ni réponse inventée. Le quota du
PC Windows n'est pas directement observé : cette cause cloud doit être confirmée
sur ce poste par le nouveau diagnostic. Aucun appel payant ni changement de clé,
de permissions ou de TLS. Aucun secret ajouté aux fichiers ou au dépôt.
Validation : **2 001 tests réussis, 14 ignorés**, typage et build réussis.
Après sécurisation du libellé des retries courts (statut et délai uniquement,
sans message brut fournisseur), les 78 tests ciblés, le typage et le build
repassent. Le jeton GitHub du terminal répond 401 ; les connexions GitHub de
l'application et Composio sont confirmées sous `tomtimlt` pour la livraison.
Diff relu. Le commit **a1729eb** a été transféré à l'identique par API (arbre,
auteur et empreinte identiques au commit local) et marqué **v0.3.49** sous
`tomtimlt`. Le [workflow 40502029090](https://github.com/tomtimlt/RedWidow/actions/runs/40502029090)
a réussi. Les deux VSIX et leurs SHA-256 de la
[release 0.3.49](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.49)
ont été téléchargés par l'API authentifiée du dépôt privé : empreintes conformes
aux fichiers SHA et digests GitHub, ZIP intègres, version, gestion des quotas,
attentes longues et libellé du fournisseur vérifiés. Aucun jeton GitHub n'a
été copié dans le dépôt ; celui du terminal reste invalide. Confirmation du
diagnostic sur le PC personnel attendue.

## Lot 0.3.48 — configuration OpenCode isolée (publié)

Le serveur de l'extension charge une configuration temporaire isolée pour le
catalogue et les conversations, comme le faisait déjà le mode OpenAI. Les
plugins/hooks et agents globaux personnels ne sont pas importés. Les fichiers
personnels restent intacts et le magasin d'authentification Zen reste au même
emplacement. Les fournisseurs personnalisés déclarés uniquement dans la
configuration globale ne sont plus importés par l'extension.
La validation `opencode.unsafeConfig`, TLS et la gate restent strictes.
Le réglage précis du PC personnel reste inconnu ; l'isolation est testée sur
une configuration locale contenant un plugin qui échouerait à son chargement
et un agent personnel autorisant Bash. Confirmation sur Windows attendue.

Validation : **1 996 tests réussis, 14 ignorés**, typage et build réussis.
Les 19 tests ciblés réussissent, dont les 7 contrats avec le vrai binaire
OpenCode et un fournisseur simulé local. Catalogue, conversation, isolation
des plugins/agents personnels et fichiers auth/config inchangés sont vérifiés.
Diff relu. Le commit **a41dc5b**, sous `tomtimlt`, est poussé et marqué
**v0.3.48**. Le [workflow 40499184539](https://github.com/tomtimlt/RedWidow/actions/runs/40499184539)
a réussi. Les deux VSIX et leurs SHA-256 de la
[release 0.3.48](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.48)
ont été téléchargés et vérifiés : quatre assets publiés, empreintes conformes
aux fichiers SHA et digests GitHub, ZIP intègres, version et activation de
l'isolation présentes dans les bundles. Confirmation sur le PC personnel attendue.

## Lot 0.3.47 — méthode commune des agents (publié)

Le skill [Conduite vérifiable d'une mission](methodologie-agent.md) est embarqué
dans les deux adaptateurs, pour tous les modèles, dans la CLI et l'extension.
Il distingue faits/hypothèses, impose une vérification des préconditions utiles,
un registre propre à la mission et un diagnostic après deux échecs sur une
branche ou 25 minutes sans fait nouveau. La créativité est structurée par des
explications concurrentes, des tests discriminants et un raisonnement à rebours
depuis l'objectif ; aucune technique d'exploitation n'est ajoutée.

Les reprises et les sous-agents des serveurs gérés reçoivent aussi la méthode.
Les rôles, la gate et le mode Apprentissage restent préservés. Le seuil est une
consigne au modèle, pas un minuteur automatique ; le benchmark HTB difficile
devra être rejoué pour évaluer l'effet réel. Les validations Windows du catalogue
OpenCode Zen et des certificats système restent ouvertes.

Validation locale : **1 994 tests réussis, 13 ignorés**, typage et build réussis.
Les **6 tests de contrat OpenCode avec fournisseur simulé local**, désactivés
dans la suite standard, ont aussi été exécutés et réussissent. Le nouveau
contrat vérifie le texte complet envoyé au parent et au sous-agent natif,
une seule fois chacun. Aucun appel d'inférence facturé ni benchmark HTB n'a
été lancé. Diff relu.

Le commit **9b48e67**, sous `tomtimlt`, est poussé et marqué **v0.3.47**.
Le [workflow 40480457214](https://github.com/tomtimlt/RedWidow/actions/runs/40480457214)
a réussi. Les deux VSIX et leurs SHA-256 de la
[release 0.3.47](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.47)
ont été téléchargés et vérifiés : quatre assets publiés, empreintes des fichiers
et digests GitHub conformes, ZIP intègres, version et injections du skill
présentes dans les bundles.

Nouveau retour du PC personnel : le catalogue échoue désormais avec
`opencode.unsafeConfig`, alors que le PC professionnel fonctionne. Cela localise
le refus à la validation de configuration effective ; le réglage exact n'est
pas encore connu. Aucun contrôle de configuration n'est relâché.

## Lot 0.3.46 — chargement et diagnostic du catalogue (publié)

Le sondage du catalogue reçoit désormais le même délai de 45 secondes que
l'interface, au lieu du délai implicite de 30 secondes du contrôleur. Les
erreurs structurées du moteur ne sont plus réduites à une exception générique.
Le bandeau et Sortie → RedWidow distinguent démarrage OpenCode, code de sortie,
intégrité du binaire, refus de configuration, statut HTTP et dépassement de délai.
Une liste fermée de diagnostics exclut les messages bruts, sorties du serveur,
corps HTTP, URL et identifiants secrets. Les erreurs inconnues restent génériques.

Signalement utilisateur : impossible de charger les modèles OpenCode Zen sur
un PC Windows personnel avec une nouvelle clé. La cause sur ce poste n'est
pas encore identifiée : le message de la 0.3.45 effaçait le diagnostic. Aucun
effacement de connexion, relâchement TLS ou contournement des contrôles de
configuration n'est ajouté. Le fonctionnement sur ce PC devra être confirmé
après installation de la version avec diagnostic détaillé.
Validation locale : **1 986 tests réussis, 12 ignorés**, typage et build réussis.
Les tests couvrent le diagnostic IPC réel, les refus HTTP locaux, le code de
sortie Windows, le délai transmis et l'absence de secrets dans la vue et les logs.

Le commit **298cf70**, sous `tomtimlt`, est poussé et marqué **v0.3.46**.
Le [workflow 40469595071](https://github.com/tomtimlt/RedWidow/actions/runs/40469595071)
a réussi. Les deux VSIX et leurs SHA-256 de la
[release 0.3.46](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.46)
ont été téléchargés : empreintes conformes, ZIP intègres, version, délai et
diagnostic vérifiés dans les bundles. L'essai sur le PC personnel de
l'utilisateur reste attendu ; la publication ne clôt pas ce signalement.

## Lot 0.3.45 — scans longs supervisés (publié)

Un scan Nmap complet demandé par `nmap_scan` est refusé avant tout lancement
avec le code `kali.taskRequired`, traduit en français et en anglais. L'agent
doit choisir `task_start` explicitement, avec ses approbations habituelles.
Les vérifications Nmap courtes restent disponibles. Les commandes longues
arbitraires ne sont pas automatiquement converties ni reprises.

Les consignes Kali et du moteur expliquent le cycle `task_list`, `task_start`,
`task_status`, `task_cancel`, les processus synchrones absents de `task_list`,
le shell POSIX sans expansion des accolades et le respect du dossier demandé
par l'utilisateur pour les résultats. Les journaux techniques des tâches
restent dans leur dossier interne annoncé. Six tests vérifient le refus sans
appel à l'API Kali de différentes formes du scan complet ; 68 tests ciblés
des outils Kali, des tâches et du moteur réussissent.
Validation complète : **1 978 tests réussis, 12 ignorés**, typage et build réussis.

Publication vérifiée : commit **3c01c54** attribué à `tomtimlt`, tag **v0.3.45**,
[workflow 40411696951](https://github.com/tomtimlt/RedWidow/actions/runs/40411696951)
réussi. Les deux VSIX et leurs SHA-256 de la
[release 0.3.45](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.45)
ont été téléchargés : empreintes conformes, archives intègres, version et
garde-fou présents dans les bundles. Le changement de chat ne tue pas les
anciens processus synchrones ni les tâches supervisées encore actives.

## Lot 0.3.44 — compatibilité des proxys HTTP (publié)

Les URL HTTP derrière un proxy HTTP sont transmises sans tunnel CONNECT,
avec l'IP validée dans l'URL et le Host d'origine. Les URL HTTPS conservent
CONNECT, SNI, les autorités système/Node et la vérification TLS stricte.
Les tests GET et POST vérifient la forme absolue, l'IP épinglée, le Host,
le corps et le refus des redirections vers une adresse privée.

Essais cloud avec les vrais outils : deux recherches Exa et six lectures HTTPS
(Bing, GitHub, README brut, Node.js, Microsoft Learn, example.com) réussies.
L'essai HTTP example.com passe d'une fermeture de tunnel à une réponse 403 :
le transport compatible est implémenté, mais cette lecture reste refusée dans
le cloud. Aucun contournement des contrôles IP/DNS n'est ajouté.
La validation TLS avec les autorités internes sur le poste Windows reste ouverte.
Le bouton Monitor et la restauration du dossier de projet sont conservés.
Validation locale : **1 971 tests réussis, 12 ignorés**, typage et build réussis.

Le commit **6b791da**, attribué à `tomtimlt`, est poussé sur `main` et marqué
**v0.3.44**. Le
[workflow 40407538702](https://github.com/tomtimlt/RedWidow/actions/runs/40407538702)
a réussi. Les deux VSIX et leurs SHA-256 de la
[release 0.3.44](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.44)
ont été téléchargés : empreintes conformes, archives intègres, version et
présence du correctif HTTP vérifiées. TLS strict, autorités système, bouton
Monitor et restauration du dossier sont également présents dans les bundles.

## Lot 0.3.43 — suivi du bas dans le Monitor (publié)

Le bouton **Suivi du bas** du Monitor et du suivi de commande permet de forcer
le défilement vers les dernières sorties ou de conserver la position de lecture.
Il est activé par défaut dans chaque panneau ; le réactiver revient immédiatement
en bas. Le bouton reste accessible en haut pendant le défilement.

Validation : **1 969 tests réussis, 12 ignorés**, typage et build réussis.
Les 18 scénarios Chromium couvrent les deux panneaux, trois thèmes, trois
largeurs, la lecture stable pendant les mises à jour et la bascule au clavier.
Le volet web, HTTPS strict et la restauration du dossier actif sont conservés.
L'essai de `search_web` et `read_url` avec les certificats système sur le poste
Windows reste ouvert, de même que l'essai natif de restauration du dossier.

Publication vérifiée : commit **f33d904** attribué à `tomtimlt`, tag **v0.3.43**,
[workflow 40406107262](https://github.com/tomtimlt/RedWidow/actions/runs/40406107262)
réussi et [release 0.3.43](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.43)
disponible. Les VSIX Linux et Windows et leurs SHA-256 ont été téléchargés :
empreintes conformes, archives intègres, version 0.3.43 et bouton présents.

## Lot 0.3.41 — autorités HTTPS du système (publié)

Les outils web fusionnent les autorités par défaut de Node (certificats
supplémentaires compris) avec celles du système, lorsque l’API Node 22.15+
est disponible. La confiance est locale aux connexions web : aucune autorité
n’est installée ni ajoutée globalement. La connexion directe et les deux
couches d’un proxy HTTPS conservent `rejectUnauthorized: true` et la
vérification du nom du serveur. Si l’API manque ou échoue, Node garde ses
réglages stricts par défaut ; aucune désactivation de TLS.

Diagnostic du poste : certificat HTTPS signé par une autorité interne,
reconnue par le navigateur mais pas par le moteur web. Aucun certificat du
propriétaire n’est versionné ni approuvé automatiquement. Le correctif doit
encore être essayé dans VS Code sur son poste Windows : vérifier séparément
`search_web` et `read_url` avec les certificats système. **Ce problème reste
ouvert tant que cet essai réel n'est pas confirmé** ; les tests automatisés,
la construction du VSIX Windows et sa publication ne constituent pas cette
confirmation. Le volet web déjà intégré et ce correctif HTTPS sont conservés
dans la 0.3.42, sans modification de la vérification TLS.

Validation locale : **1 963 tests réussis, 12 ignorés**, typage et compilation
réussis. HTTPS réel local avec une CA éphémère : connexion reconnue, refus
sans cette CA, refus du mauvais nom et proxy HTTPS vérifiés. Aucun certificat
installé sur l’hôte ; les tests cryptographiques OpenSSL ciblent Linux, les
tests de fusion et de repli restent multiplateformes.

L'authentification GitHub fonctionne. Le tag distant **v0.3.41**, absent lors de
la reprise, a été créé sur **5fabef5**. Le workflow
[Release 40398961001](https://github.com/tomtimlt/RedWidow/actions/runs/40398961001)
a réussi le 26 octobre 2026. La
[release 0.3.41](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.41)
contient les VSIX **linux-x64** et **win32-x64** et leurs deux fichiers SHA-256.
Les quatre fichiers publiés ont été téléchargés : les deux empreintes sont
conformes, les archives ZIP sont intègres et leurs manifestes portent 0.3.41.

## Lot 0.3.42 — ouverture du dossier actif (publié)

L'extension ouvre automatiquement le dossier du projet actif au démarrage
d'une fenêtre sans dossier. La création et l'activation d'un projet ouvrent
aussi son dossier. Les documents modifiés, y compris les onglets d'éditeurs
spécialisés, entraînent une ouverture dans une nouvelle fenêtre ; les contrôles
de confiance restent ceux de VS Code. Une tentative automatique est mémorisée
avant l'ouverture pour éviter les boucles. Une sélection explicite permet de
réessayer. Une fenêtre déjà occupée n'est pas remplacée au démarrage.

L'ancienne fenêtre conserve ses conversations et ses brouillons. L'envoi et
la reprise sont refusés si son dossier ne correspond plus au projet actif,
en complément des contrôles existants du projet de chaque conversation.
Ce correctif est publié dans les VSIX 0.3.42 ; il n'est pas inclus dans la 0.3.41.
Le parcours natif de sauvegarde et de confiance reste à essayer dans VS Code
sur le poste utilisateur.
Validation locale : **1 969 tests réussis, 12 ignorés**, typage et compilation
réussis. Les tests couvrent la restauration, la sélection et la création,
les documents modifiés, les erreurs de lecture et d'ouverture, l'absence de
boucle et le refus d'exécution depuis le dossier d'un autre projet.

Le commit **188c114** a été poussé sur `main`, puis le tag **v0.3.42** a déclenché
[Release 40404551736](https://github.com/tomtimlt/RedWidow/actions/runs/40404551736),
terminé avec succès. La
[release 0.3.42](https://github.com/tomtimlt/RedWidow/releases/tag/v0.3.42)
contient les deux VSIX **linux-x64** et **win32-x64** et leurs fichiers SHA-256.
Les quatre fichiers ont été téléchargés et comparés aux empreintes GitHub ;
les empreintes des deux VSIX correspondent aussi aux fichiers SHA-256 publiés.
Les archives ZIP sont intègres, les manifestes portent 0.3.42 et les bundles
contiennent la restauration du dossier, `search_web`, `read_url` et la fusion
des autorités système avec vérification TLS. Cette inspection du contenu ne
valide pas le fonctionnement HTTPS sur le poste Windows : l'essai réel indiqué
dans le lot 0.3.41 reste ouvert.

## Lot 0.3.40 — recherche proactive dans le contexte des agents

Une consigne commune est injectée dans le contexte système de Claude et dans
chaque tour OpenCode/OpenAI lorsque `search_web` et `read_url` sont exposés.
Elle demande de vérifier une information inconnue, incertaine ou récente,
et la documentation des technologies/versions nouvellement découvertes,
avant de recommander une suite. Sources officielles, dates et versions
concernées sont privilégiées ; une CVE ne prouve pas à elle seule une vulnérabilité.

La consigne distingue l’échec du service de l’absence d’information, évite
les recherches répétitives et conserve les contraintes hors ligne,
confidentialité et approbations. Elle complète la consigne existante sans
la remplacer. Sans outils web — notamment en Apprentissage — le contexte
reste inchangé. Tests avec moteurs factices, sans inférence ni recherche réelle.

Validation locale : **1 959 tests réussis, 12 ignorés**, typage et compilation
réussis.

## Lot 0.3.39 — erreurs de recherche et lecture web

Les échecs DNS, TLS, connexion, délai de 25 secondes et quota HTTP 429 ont
maintenant des diagnostics distincts. Seuls des codes réseau connus sont
exposés : aucun message brut contenant une URL de proxy ou des identifiants.
Une erreur non gérée reproduite à la fermeture d’un corps HTTP non lu est
corrigée (erreurs HTTP, redirections et contenus refusés). Les erreurs de
lecture continuent d’être propagées ; la vérification TLS reste active.

La recherche exacte « PHP2shell » fonctionne depuis le cloud, ainsi qu’une
requête témoin. Le propriétaire confirme `read_url` fonctionnel pour
`https://example.com` sur son poste. La cause précise de l’échec de recherche
sur ce poste n’est pas établie : ce lot corrige le traitement des erreurs et
permet de distinguer les causes, sans prétendre avoir rétabli Exa sur Windows.

Validation locale : **1 953 tests réussis, 12 ignorés**, typage et compilation
réussis ; cas HTTP réels locaux et recherche Exa réelle vérifiés.

## Lot 0.3.38 — tâches longues dans les conteneurs

Quatre outils communs aux trois fournisseurs et aux familles Kali/Exegol :
lancer, lister, consulter, annuler. Supervision dans le conteneur, état privé
par projet, fichiers persistés dans `outputs`, durée et volume de sortie
bornés. Un lancement reste sous la gate et hérite des refus de l’outil
synchrone ; hors Bypass, son autorisation n’est pas mémorisable.

Essais Docker réels sur une image Python Linux portant les labels de chaque
famille : lancement court, résultat/code final, lecture des fichiers depuis
l’hôte non root, annulation, interruption au redémarrage et isolation des
projets. Aucun scan ni appel d’inférence effectué. Ces essais valident la
mécanique commune, pas les services MCP ni tous les outils de l’image Kali
complète ou d’une image Exegol. Voir [ADR 0024](adr/0024-taches-longues-conteneurs.md)
et le guide pour les limites de cycle de vie.

Validation locale : **1 937 tests réussis, 12 ignorés**, typage et compilation
réussis ; VSIX Windows et Linux construits.

## Lot 0.3.37 — catalogue de modèles lisible

Le sélecteur regroupe les modèles par fournisseur runtime, affiche leur identifiant
complet et conserve l’ordre des modèles de chaque fournisseur. Le choix par défaut
et les valeurs envoyées au moteur restent identiques. Le badge « Gratuit » reprend
uniquement « Free » dans le nom ou le suffixe `:free` de l’identifiant ; aucun prix
n’est déduit pour les autres modèles. Le filtre recherche aussi le fournisseur et
le mot « gratuit ». Vérification Chromium des groupes, de la recherche, du choix
au clavier et du rendu sûr sur quatre largeurs et trois thèmes.

## Lot 0.3.36 — exécution Nmap dans Kali

Erreur 126 reproduite avec le paquet Kali Nmap 7.991 : le binaire demande
NET_ADMIN alors que Docker ne la fournit pas. La préparation adapte les
capacités réseau connues du binaire au jeu autorisé, puis vérifie son lancement.
Aucun privilège Docker ajouté et aucun scan déclenché. La recette Kali complète
inclut libcap2-bin et les capacités Nmap compatibles ; les images déjà en cache
bénéficient du contrôle au prochain démarrage/liaison par le cockpit.

Validation locale : **1 922 tests réussis, 12 ignorés**, typage et compilation
réussis. Essai réel sur un Kali minimal : version bloquée avant correction,
version 7.991 fonctionnelle après, puis seconde préparation idempotente.
La reconstruction de l’image Kali complète n’a pas été relancée pour ce lot ;
l’essai concerne le paquet réel dans un conteneur Docker aux capacités standard.

## Lot 0.3.35 — recherche et lecture web

`search_web` et `read_url` sont disponibles avec Claude, OpenAI et OpenCode,
sans module CVE spécifique. Recherche Exa publique sans clé, puis lecture de
pages, documentation et GitHub en texte. Sources et date de consultation sont
retournées ; le service public applique ses limites. Installation et exécution
restent des actions distinctes des conteneurs, sous leurs approbations.

Lecture publique bornée, contrôle DNS/redirections et épinglage d’IP ; aucun
JavaScript exécuté. Mode Apprentissage local conservé. Voir [ADR 0023](adr/0023-recherche-et-lecture-web.md).
Recherche Exa et lecture de README/page GitHub ont été vérifiées dans le cloud,
y compris après bundling, sans inférence. Validation locale : **1 920 tests
réussis, 12 ignorés**, types et compilation réussis ; garde MCP, annulation,
redirections, types de contenus et plafonds couverts.

## Lot 0.3.34 — suppression dans la Kill chain

Sélection d’un nœud puis Supprimer, avec confirmation native et actualisation
du graphe. `delete_note` est disponible pour l’agent sous la gate existante.
Une suppression conserve les autres éléments et retire les liens pointant
vers le nœud supprimé ; aucun effacement en cascade. Projet et cible sont
revérifiés juste avant le commit. Les mutations sont coordonnées entre le
moteur et l’interface pour éviter pertes et résurrections concurrentes.
Voir [ADR 0022](adr/0022-suppression-des-trouvailles.md), notamment la récupération
d’un verrou laissé après un arrêt brutal.

Validation locale : **1 879 tests réussis, 12 ignorés**, lint, typage et
compilation réussis. Tests entre véritables processus pour les écritures
concurrentes ; contrôles Chromium de la sélection, suppression, annulation,
erreurs et caméra dans quatre largeurs et trois thèmes. Revue architecte
du commit atomique, des changements de projet et de la gate effectuée.

## Lot 0.3.33 — catalogue OpenCode dépassant 100 modèles

Reproduction avec une clé OpenCode fournie au cloud comme secret : le moteur
retourne 112 modèles, mais la validation IPC de l’extension en acceptait au
plus 100. Le catalogue était donc rejeté avant son affichage.

Le plafond passe à 1 000, sans troncature ni assouplissement des validations
individuelles. Après correction, les 112 entrées passent la validation et le
cache. Tests de régression du catalogue, de son dernier modèle et du protocole.
Validation locale : **1 848 tests réussis, 12 ignorés**, lint, types et compilation
réussis. Aucun appel d’inférence effectué, aucune clé enregistrée dans le dépôt
ou les journaux. La lecture du catalogue local ne valide pas un appel facturé
au fournisseur ; un essai HTTPS distant de métadonnées a répondu 403.

## Lot 0.3.32 — changements et limites

- **Catalogue** : chargement global borné à 45 secondes, lecture de connexion
  comprise ; annulation du sondage HTTP, nouvel essai possible et messages fixes
  pour connexion indisponible, délai dépassé ou liste vide. Configuration de
  la connexion accessible dans le popover de modèle.
- **Effort OpenAI/OpenCode** : variantes exactes du modèle réellement utilisé,
  annoncées au runtime et revalidées ; Auto omet `variant`. Les alias Claude
  et le préréglage Ultracode restent propres à Claude.
- **Continuité du fil (ADR 0020 amendé)** : même conversation, projet, fil et
  `runIds` lors d’un changement de fournisseur, avec une nouvelle session SDK
  à chaque changement, même A → B → A. Transfert des seuls messages
  utilisateur/assistant du fil courant, masqués : 80 messages, 80 000 caractères
  au total, 8 000 par message. Le contexte partiel est signalé au modèle.
- **Frontière de sécurité** : aucun rejeu d’outil ou de verdict. Les mentions
  anciennes n’autorisent aucune cible ; `onPrompt` et le journal `user.message`
  ne reçoivent que la nouvelle consigne. La gate reste inchangée.

Validation locale : **1 846 tests réussis, 12 ignorés**, lint, typage et
compilation réussis. Les contrôles Chromium couvrent le curseur de variantes
(Auto, singleton et clavier), le chargement relançable et les messages/connexion
dans quatre largeurs et trois thèmes. Les tests vérifient le transfert A → B → A,
les échecs avant confirmation du premier tour, la reprise, l’isolation des autres
conversations et l’absence d’effet des anciennes mentions sur les cibles.
Le **binaire Linux réel a renvoyé 9 modèles sans inférence** ; cette lecture
ne valide pas un tour d’agent. La cause exacte de l’incident sur le PC utilisateur
reste à démontrer. Aucun compte OAuth ou API réel n’a été validé pour ce lot ;
la vérification du catalogue par le vrai binaire Windows est ajoutée à la CI ;
le parcours dans VS Code sur le poste utilisateur reste à effectuer.

## Lot 0.3.30 — code présent et limites

- **Fournisseurs (ADR 0020)** : Claude, OpenAI et OpenCode dans le chat ;
  OpenCode 1.19.0 embarqué et vérifié. Abonnement ChatGPT par OAuth Codex,
  ou clé API OpenAI dans `SecretStorage`, avec isolation des deux modes.
  À l’origine de ce lot, changement de fournisseur : nouvelle conversation
  et effort désactivé hors Claude ; ces deux règles sont remplacées en
  préparation 0.3.32. Catalogues runtime sans inférence.
- **Création et suppression (ADR 0021)** : Exegol dans un terminal interactif,
  choix natif du VPN OpenVPN/WireGuard/dossier et du workspace, NAT, bureau
  web loopback 6080, ressources et `--log`/`script`. Suppression humaine par
  ID Docker après confirmation et revérification ; volumes, images et
  dossiers hôtes conservés, associations de projets nettoyées.
- **Kali complet** : image locale `redwidow/kali:complete-1`, construite depuis
  Kali rolling avec `kali-linux-headless`, MCP et subfinder/httpx/nuclei.
  Pull avec progression par couche, vitesse et annulation ; rotation des
  logs des nouveaux Kali : `json-file`, 10 Mio × 3.
- **Résultats** : consigne par session de conserver les scans sous
  `/workspace/outputs`, stderr et code de retour compris. `list_notes` et
  `update_note` permettent la lecture/correction des trouvailles du projet
  sans réinjecter d’historique de conversation.

Preuves réelles rapportées pour ce lot : construction complète de l’image
réussie ; pull Alpine via l’API Docker réussi ; catalogue OpenCode de
11 modèles obtenu sans inférence. **Le démarrage de l’image complète n’est
pas validé** : le stockage cloud de 32 Go et le pilote Docker `vfs` n’ont pas
permis de conserver les couches nécessaires à cet essai. La réussite de la
construction ne prouve donc pas le démarrage du conteneur ni ses scans.

Validation locale finale : **1 777 tests réussis, 12 ignorés**, lint, typage
et compilation réussis ; VSIX Linux et Windows construits. Vérification Chromium
des fournisseurs, options Exegol, suppression, progression et annulation sur
quatre largeurs et trois thèmes ; graphe et sorties Kali également contrôlés.
Le moteur Linux empaqueté obtient 11 modèles sans inférence et refuse le mode
API sans clé. Les deux binaires et leurs empreintes sont contrôlés dans les
VSIX. Revue architecte des frontières d’authentification et de la suppression
effectuée ; annulation vérifiée immédiatement avant la suppression Docker.

OAuth et clé API avec des comptes réels, parcours
VS Code Windows, VPN et bureau Exegol ne sont pas validés. Aucun appel
d’inférence réel n’est attesté par la lecture du catalogue.

### Portabilité des tests — 0.3.31

La CI Windows de la 0.3.30 a révélé trois échecs dans les nouveaux tests :
un faux serveur dépendait d’un shebang POSIX et deux chemins attendus
utilisaient des séparateurs Linux. Le faux serveur passe désormais par Node
avec des arguments structurés et les chemins de test suivent la plateforme.
Les assertions d’isolation restent identiques ; le code fonctionnel est inchangé.
Les 17 tests ciblés passent localement.

### Recette restante — à reprendre pour la 0.3.32

| Essai | Résultat attendu |
|---|---|
| Installer les VSIX de cette version | Binaires embarqués vérifiés ; chat et cockpit utilisables |
| Connecter ChatGPT puis tester la clé API séparément | Chaque mode utilise sa propre authentification, sans repli sur l’autre |
| Passer de Claude à OpenAI/OpenCode | Même conversation et projet ; nouvelle session SDK, y compris au retour au fournisseur initial |
| Actualiser les modèles | Catalogue runtime borné ; variantes exactes OpenAI/OpenCode, Auto omet la variante |
| Créer un Exegol avec VPN et bureau | Dialogue natif, terminal interactif, NAT et bureau loopback ; logs présents |
| Construire puis démarrer Kali complet avec assez de disque | Image locale, conteneur actif, santé MCP et outils attendus |
| Annuler un pull, puis reprendre | Annulation visible ; aucune création présentée comme réussie |
| Supprimer un conteneur lié à plusieurs projets | Confirmation, suppression du bon ID, associations nettoyées, volumes et dossiers préservés |
| Exécuter un scan autorisé et corriger sa trouvaille | Fichiers réels dans outputs avec stderr/code ; update_note conserve les autres champs |

## Lot 0.3.20 — état et validation

Les changements ci-dessous constituent le lot 0.3.20 ; les contrôles automatisés
décrits ici sont réussis. Le succès de publication sur GitHub doit être vérifié
séparément ; le parcours réel Windows/VS Code reste à valider.

### Preuves de validation automatisée

- `pnpm check` : **74 fichiers de tests réussis, 1 634 tests réussis,
  12 tests ignorés** ; Biome signale **29 avertissements**.
- `pnpm build` et contrôles CLI : réussis.
- Smoke Chromium : choix/création de projet, verrouillage des contrôles pendant
  un travail en cours, édition du résumé, conservation du brouillon, retours de
  sauvegarde/erreur après navigation et filtre d’historique réussis.
- Prévisualisations Chromium : **30 rendus sans débordement horizontal** ;
  navigation lisible à 280 px.
- Empaquetages finaux VSIX Linux et Windows : réussis. Manifestes, médias
  finaux, bundles et empreintes SHA-256 des binaires embarqués vérifiés.
- Moteur Linux empaqueté : échange IPC `ready`/`start`, puis refus attendu
  `auth.missingApiKey`, **sans appel API** ; empreinte du binaire conforme.
  Ce contrôle valide le démarrage et le refus d’authentification, pas un tour
  d’agent avec un fournisseur réel.

La base 0.3.19 avait également passé les contrôles avec 1 615 tests. Ces
résultats ne constituent pas une validation dans VS Code/Windows.

## Inventaire du parcours

« Présent » signifie repéré dans le code, pas validé ici dans un VS Code réel.

| Étape | Présent dans le code de travail | Limite ou travail restant |
|---|---|---|
| Choisir un projet | Page Projet : liste réelle, activation, création avec nom et dossier choisi par dialogue natif ; stockage ; sous la racine commune ou dossier existant | Changement de projet bloqué pendant un tour actif ; vérifier le parcours dans VS Code réel |
| Disposer d'un conteneur qui voit le projet | Cockpit, Exegol/Kali, création et cycle de vie pilotés par l'humain, montages uniformes (ADR 0054), visibilité par conteneur, conteneur par défaut (`primary`) | Un conteneur ancien ne voit que son partage ; vérifier sur machine réelle le montage sous `/workspace` d'Exegol |
| Travailler avec l'agent | Chat, plusieurs conversations, mentions, choix de modèle/effort, outils Exegol/Kali, apprentissage | Claude, OpenAI et OpenCode branchés dans l’extension ; comptes réels à valider |
| Approuver | Gate, cartes de réponse, Bypass borné | Le Bypass universel de la 0.3.19 est décrit ci-dessous |
| Consulter les résultats | Trouvailles par projet, Kill chain avec minimap, Monitor, historique, journaux et export HTML CLI | Historique filtré par projet et édition du résumé réalisés ; rapport d’engagement encore à concevoir |

## Fonctions intégrées en 0.3.19

### Mémoire et historique de projet — ADR 0016

- S1 : stockage d'un résumé par projet, masqué et plafonné à 8 Kio.
- S2 : outil `remember`, injection du résumé au démarrage d'une conversation
  neuve, neutralisation des fermetures de balises dans le bloc injecté.
- Ajouts 0.3.20 : H1 réalisé, avec association immuable de la conversation
  à son projet et filtre d’historique. L’envoi et la reprise sont bloqués si
  le projet actif diffère ; une ancienne conversation exige de revenir à son
  contexte de projet, sans réattribution automatique.
- Édition du résumé réalisée dans la page Projet : texte réel, limite 8 Kio,
  brouillon conservé, retour d’enregistrement et erreurs explicites.

Mémoire de projet et historique des conversations sont deux fonctions
différentes : un résumé disponible ne signifie pas que l'historique est filtré.

### Bypass — ADR 0017

La 0.3.19 remplace le Bypass limité de la 0.3.18 par une autorisation ponctuelle
de tout verdict non autorisé, refus compris, si le Bypass est actif et qu'un
Asker est fourni. L'Asker est le canal de réponse : sa présence ne signifie
pas que l'humain confirme chaque action pendant le Bypass. Aucune règle n'est
mémorisée ; le journal conserve la cause du verdict initial. L'apprentissage
et la CLI sans Asker restent exclus.

Ce contrat doit être décrit uniformément dans l'interface et la documentation
dans les versions intégrées. Il ne rend pas automatiquement disponibles les outils que
le runner n'expose pas et ne supprime pas les validations hors de la gate.

## Simplification réalisée et suites

Les réglages passent de treize rubriques à cinq pages utilisables : **Projet,
Conteneurs, Kill chain, Atlas, Contrôle système**. Les pages vides ne figurent
plus dans la navigation quotidienne. Projet sert à choisir/créer le projet et
éditer son résumé ; le cockpit reste l’espace de gestion des conteneurs.
Les guides séparent désormais code présent, décisions historiques et limites
non validées.

1. **Base intégrée : fait.** PR #14/#15 fusionnées, base `8682ea2`, tag
   `v0.3.19` et contrôles de base confirmés.
2. **Lisibilité : réalisée, contrôles automatisés réussis.** Navigation réduite,
   parcours central et documentation remis en cohérence.
3. **Boucle par projet : réalisée, contrôles automatisés réussis.** Choix et
   création de projet, H1, filtre d’historique, garde de contexte et édition
   du résumé. Les contrôles UI n’effectuent pas de transaction avec un outil
   externe qui modifierait les fichiers de projet pendant un tour : éviter
   ces écritures concurrentes.
4. **Validation automatisée : réussie.** Suite, build, CLI, smoke résumé/filtre,
   rendus et démarrage du moteur empaqueté vérifiés ci-dessus. Empaquetages finaux des deux cibles et smoke projet complémentaires réussis. Le parcours réel sous
   Windows/VS Code reste non exécuté ; utiliser la recette ci-dessous.
5. **Release 0.3.20 : artefacts validés localement.** Le tag déclenche la
   publication ; vérifier le workflow et les deux VSIX distants avant
   d’annoncer la disponibilité sur GitHub.

Suites identifiées lors de la 0.3.20 : dossiers hôtes supplémentaires et
rapport d'engagement. L’intégration Kali et OpenCode a évolué depuis ; se
référer au lot 0.3.30 en tête de document. Pour Kali, le toolset est déjà branché sur main : comparer aux
critères exacts de K2 avant de reprendre « à faire » comme absence totale.
Leur priorité n'est pas encore décidée ; aucune nouvelle implémentation n'est
engagée par ce document.

## Règle de release

`.github/workflows/release.yml` se déclenche au push d'un tag `vX.Y.Z`, pas au
simple push de `main`. Le tag doit correspondre à la version de
`packages/vscode/extension.manifest.json`. Il exécute les contrôles et le build,
empaquette `linux-x64` et `win32-x64`, produit les empreintes SHA-256 et publie
les fichiers dans une release GitHub. Vérifier le résultat du workflow et les
artefacts avant d'annoncer que la version est téléchargeable.

## Rôle des documents

- Ce fichier : où en est le parcours et quel travail reprendre.
- README et guide de l'extension : comment utiliser la version actuelle.
- ADR : pourquoi une décision a été prise ; un statut « accepté » ne prouve
  pas son implémentation ni sa validation.
- Suivi d'architecture : lots techniques et preuves de livraison.
- Idées : possibilités non engagées, à recouper avec le code avant cadrage.

## Recette historique Windows / VS Code — version 0.3.20

Cette recette décrit le contrat historique de la 0.3.20 ; l’injection du
résumé a été retirée depuis la 0.3.27. Pour la version actuelle, utiliser la
recette 0.3.30 en tête de document. Les tests automatisés Linux et
les captures Chromium ne la remplacent pas. Utiliser les VSIX issus du tag de
la version, garder les journaux utiles et noter chaque résultat.

| Essai | Résultat attendu |
|---|---|
| Installer le VSIX Windows et ouvrir un dossier approuvé | Extension active, aucun défaut de chargement ; dossier non approuvé : exécution inactive |
| Choisir A, avoir un Exegol ou Kali démarré qui voit son dossier | Projet et conteneurs visibles affichés correctement ; choix du conteneur par défaut sans effet d’autorisation |
| Créer un chat sous A, envoyer une consigne simple | Modèle et contexte cohérents ; exécution visible dans Monitor |
| Demande d’approbation hors Bypass, puis refus | Refus respecté ; résultat et état de l’outil visibles |
| Activer puis désactiver le Bypass sur une opération de test maîtrisée | Avertissement explicite, absence de demande pendant activation, retour à la politique ensuite ; cause tracée |
| Écrire/lire/modifier le résumé de A | Texte réel affiché et conservé ; nouveau chat reçoit le résumé, B reste indépendant |
| Filtrer l’historique et reprendre sous A | Conversations de A identifiables ; reprise sans réattribution |
| Passer sur B avec un chat de A ouvert, envoyer ou reprendre | Envoi/reprise bloqués avec explication ; aucune bascule automatique du projet |
| Consulter une ancienne conversation sans projet sous B | Lecture possible ; reprise bloquée tant que le contexte ne correspond pas |
| Noter une trouvaille et ouvrir Kill chain/minimap | Trouvaille du bon projet, navigation du graphe et de la minimap utilisable |
| Stopper une exécution puis fermer/recharger VS Code | Processus arrêtés ; historique et résumé persistants |

## Retour Windows et correctif 0.3.21

Le choix/création du projet a été validé par le propriétaire sur son PC Windows.
La création de Kali avec un dossier local a échoué avec `source : chemin non
analysable`. La validation pouvait refuser un dossier de travail distinct dès
que Windows empêchait la résolution d'un dossier sensible protégé. Le correctif
utilise ses métadonnées et son parent réel lorsque cela suffit à établir sa
position sans ouvrir son contenu ; les liens non résolvables, les métadonnées
inaccessibles et la source inaccessible restent refusés.

Le scénario est couvert sous Windows simulé ; le nouvel essai sur le PC du
propriétaire reste nécessaire pour confirmer la cause du retour initial.

Validation du correctif : `pnpm check` réussi, **1 639 tests réussis et
12 ignorés** ; compilation réussie. Revue des garde-fous effectuée.

## Retour Kali et correctif 0.3.22

Le conteneur créé avec une image à shell affichait une invite puis sortait
avec le code 0. La création détachée Kali ouvre désormais stdin et un
pseudo-terminal, sans remplacer la commande de l’image. Les conteneurs
existants ne sont pas reconfigurés : créer un nouveau nom avec le même dossier
permet de conserver l’ancien conteneur pendant la vérification.

Validation : 1 639 tests réussis, 12 ignorés. Essai Docker réel avec Alpine
à shell : ancien mode arrêté code 0 ; création via le client RedWidow corrigé
active, dossier monté lisible, arrêt/redémarrage réussi. Cet essai ne valide
pas les services spécifiques à l’image Kali du propriétaire.

## Préparation Kali automatique — 0.3.23

Créer, Démarrer et Lier depuis le cockpit préparent désormais le serveur Kali :
vérification des binaires, installation conditionnelle sur Kali/APT, puis
contrôle de santé. Une progression est affichée ; l’échec conserve le conteneur
et ouvre la sortie RedWidow. Aucun paquet n’est installé depuis un outil agent.
L’installation ne prend pas les paquets recommandés et ne se répète pas si les
prérequis existent. Les commandes de l’API s’exécutent depuis `/workspace`.
Décision : ADR 0018.

Validation : 1 651 tests réussis et 12 ignorés ; compilation et VSIX Windows
construits. Essai avec Docker réel et image officielle Kali rolling :
installation effective du paquet `mcp-kali-server` et de Python, santé valide,
seconde préparation sans réinstallation ; `pwd; whoami` renvoie `/workspace`
et `root`. L’essai utilise le miroir officiel HTTPS `kali.download` et le
certificat du proxy cloud dans le seul conteneur de test, en conservant les
vérifications TLS et les signatures APT. Les outils de scan et le parcours
VS Code Windows ne sont pas validés par cet essai.

## Graphe et sorties Kali — 0.3.24

Graphe circulaire inspiré de la référence du propriétaire, libellés sous les
icônes, caméra conservée lors des mises à jour du même projet. Actualisation
par surveillance des fichiers de trouvailles et du projet actif, regroupement
des événements et déduplication des vues identiques. Une lecture plus ancienne
ne peut pas remplacer une nouvelle ; erreurs visibles sans effacer le graphe.

Sorties Kali normalisées avant troncature pour le chat, le Monitor et
l’historique : stdout/stderr lisibles, ANSI neutralisé, erreurs/timeout/code
et résultats partiels conservés. Les journaux et paramètres d’outils restent
bruts. Vérification sur des données fictives, sans requête vers les domaines
d’exemple fournis par le propriétaire.

Validation : 1 658 tests réussis, 12 ignorés, compilation réussie. Chromium
vérifie ajout de nœuds/caméra, changement de projet, erreur sur graphe vide,
les trois thèmes, absence de débordement à 280 px et sortie Kali décodée.
La surveillance des fichiers utilise l’API native de VS Code ; son comportement
sur le poste du propriétaire reste à confirmer.

## Refonte de l’interface — 0.3.25

Charte révisée dans `docs/design-interface-2026.md` selon les captures du
propriétaire : surfaces intégrées au thème, accent fonctionnel du thème,
icônes SVG locales cohérentes. Chat, outils, composer, Configurer, historique,
Monitor et réglages partagent les mêmes contrôles et espacements.
Les niveaux d’effort sont des boutons utilisables au clavier. Les bascules
Apprentissage/Bypass sont regroupées dans Configurer ; les fonctions futures
non disponibles sont retirées. Aucun changement de contrat d’approbation.

Conteneurs : état système compact, création repliée avec brouillon conservé,
détails des lignes dépliables et persistants aux actualisations. Accès direct
à la gestion depuis les réglages. Les nœuds, la minimap, l’actualisation et la
caméra du graphe sont conservés.

Validation : 1 661 tests passés, 12 ignorés ; typage et compilation réussis.
Contrôles Chromium sur le chat, Configurer, approbations, historique, projet
et conteneurs à 280/360/520/900 px, en sombre/clair/contraste élevé ; outils et
création dépliés, aucune erreur JavaScript ni débordement horizontal.
La validation visuelle dans VS Code sur le poste Windows du propriétaire reste
à effectuer avec le VSIX de cette version.

## Lisibilité et réglage d’effort — 0.3.26

Envoyer et les voyants sont ronds ; police Inter variable embarquée sous OFL.
Slider natif souris/clavier, borné aux efforts compatibles, retour Auto
conservé. Projet actif distinct des panneaux Choisir/Nouveau, contexte rappelé
dans la navigation, brouillon conservé et commandes natives inchangées.
Validation : 1 661 tests passés, 12 ignorés. Chromium vérifie la police locale,
le slider souris/clavier et les panneaux/création/brouillon dans trois thèmes
à 280/360/520/900 px. Essai dans VS Code Windows à confirmer par le propriétaire.

## Isolation des conversations — 0.3.27

L’ADR 0019 remplace le partage implicite du résumé de l’ADR 0016 dans
l’extension : aucune réinjection, aucun outil remember exposé, mémoire SDK
automatique désactivée. Nouvelle conversation isole aussi les événements et
démarrages tardifs d’un ancien moteur. Notes et historique conservés ;
reprise explicite et changement de modèle dans le même échange inchangés.
Les sources explicitement jointes (#terminal) et les fichiers de projet ne
sont pas assimilés à l’historique des conversations.

Validation de la 0.3.27 : 1 663 tests passés, 12 ignorés, typage et compilation
réussis. Régressions sur l’absence d’injection, les outils exposés, les
événements tardifs et l’annulation pendant la lecture du jeton. Revue
architecte du correctif effectuée ; aucun appel facturé à un modèle.

## Activité et contexte conteneur — 0.3.28

Anneau de réflexion animé, rangée non rétractable pour éviter l’icône coupée ;
pause approbation/vue masquée et mouvement réduit respectés. Vérification
Chromium à 280/520/900 px, hauteurs 360/900 px, pause et mouvement réduit.

Chaque tour reçoit les noms, familles et états des seuls conteneurs allowlistés
vérifiés, afin d’éviter de choisir les outils Kali pour un Exegol lié. Contexte
courant uniquement ; aucun historique ou résumé injecté. Texte original
conservé pour targets.note et user.message ; gate/résolution inchangées.
Inventaire absent distingué d’une liste vide ; délai Docker borné par commande.

Validation : 1 670 tests réussis, 12 ignorés, typage et compilation réussis.
Régressions Exegol/Kali/mixte, inventaire indisponible, filtrage des métadonnées
et conservation du journal original. Revue architecte du branchement effectuée.

## Erreur de libellé de trouvaille — 0.3.29

Un label note dépassant 200 caractères renvoyait à tort project.invalid, alors
que le projet pouvait être valide. Limite documentée et exposée dans le schéma,
erreur finding.labelInvalid traduite en français/anglais, refus sans écriture
ni troncature puis réessai possible avec un titre court. La limite du graphe
et les validations du projet restent inchangées.
Validation : 1 672 tests réussis, 12 ignorés, typage/compilation et VSIX Windows
réussis. Régression sur la borne 200/201, le schéma exposé, l’absence d’écriture
en cas de rejet, la conservation des trouvailles et le réessai valide.
