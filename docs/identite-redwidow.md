# RedWidow — identité et compatibilité (0.3.66)

Décision du 30 octobre 2026, à partir des visuels fournis par le propriétaire.
Cette décision complète la charte « Acier et signature » sans changer les
contrats d’exécution, d’approbation ou du mode Apprentissage.

## Nom et présentation

Le nom public **RedWidow** apparaît dans les commandes, les fenêtres, les
terminaux, les notifications et la documentation d’utilisation. Le
mot-symbole utilise le premier plan du thème et la signature de la palette.
Sentinelle fournit le turquoise des visuels ; les autres palettes restent
disponibles. Les crochets, l’étincelle et le satellite du symbole sont conservés.

La signature « Pentest in VS Code, with AI on call. » accompagne l’accueil
sans conversation. Le texte français rappelle les conteneurs, les terminaux,
la Kill chain et l’IA optionnelle. L’absence de fournisseur bloque l’envoi au
chat, pas la lecture de l’accueil ni l’utilisation des parcours manuels.
Les titres contextuels Monitor et rapport restent distincts du mot-symbole.

Les surfaces utilisent les couleurs de VS Code. Les thèmes clairs, contrastés,
les couleurs forcées et le mouvement réduit restent respectés. Aucun nouveau
compteur ou résultat de mission n’est créé pour la présentation.

## Mise à jour des installations existantes

Les installations neuves utilisent l’identifiant `tomtimlt.redwidow`, les
commandes et réglages `redwidow.*`, la CLI `redwidow` et les variables
`REDWIDOW_*`. Les nouveaux terminaux portent le titre RedWidow.

1. Avant de mettre à jour, sauvegarder les réglages, les projets, les journaux
   et les dossiers de configuration hors des dépôts de travail.
   Fermer les terminaux de l’ancienne
   version après avoir enregistré le travail en cours.
2. Transférer les réglages et raccourcis utiles vers leur équivalent
   `redwidow.*`. Le nouveau dossier utilisateur est
   `%APPDATA%/redwidow` sous Windows, ou
   `${XDG_CONFIG_HOME:-$HOME/.config}/redwidow` sur les autres plateformes.
   Consulter les politiques et données existantes dans la sauvegarde avant de
   les recopier. Reconfigurer les secrets dans l’interface et les identifiants
   de fournisseurs personnalisés avec le préfixe `redwidow-`.
3. Avant de reprendre les exécutions, vérifier que les politiques nécessaires
   ont été transférées. Pour chaque projet, placer la politique dans
   `.redwidow/policy.json`, puis la relire et approuver son empreinte dans
   RedWidow. Les approbations sont liées au chemin du fichier. Garder l’ancien
   stockage en sauvegarde.
4. Si les conversations se trouvent sous un ancien identifiant d’extension
   VS Code, fournir cet identifiant dans `REDWIDOW_PREVIOUS_EXTENSION_ID`
   dans l’environnement de l’hôte de l’extension. La reprise lit ses journaux
   sans les déplacer ni les modifier. Laisser cette variable définie pour
   que les journaux d’origine restent accessibles. Voir l’[ADR 0051](adr/0051-reprise-historique-ancien-identifiant.md).

Les images Docker locales utilisent le nouvel espace de noms `redwidow/` et
les conteneurs créés auparavant gardent leurs métadonnées. Préserver leurs
dossiers et volumes avant tout remplacement de conteneur.

Le mode Apprentissage consulte les cours `.md`/`.txt` et les extraits de terminal
fournis par l’utilisateur. Les visuels de référence ne constituent pas une
implémentation de lecture PDF, d’exécution ou d’accès automatique aux terminaux.

## Vérification de la livraison

Vérifier le préfixe des terminaux, les mentions et la limite de
sessions, puis les rendus des vues en petite et grande largeur, dans les trois
thèmes et les cinq palettes. Les sept raccourcis de navigation restent exposés.
La livraison suit la pipeline locale décrite dans AGENTS.md.
