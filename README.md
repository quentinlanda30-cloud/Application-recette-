# Mes recettes

Carnet de recettes familial, installable sur iPhone comme une appli et utilisable hors connexion.

- Recherche par nom ou par ingrédient, filtres par catégorie.
- Portions ajustables : tous les grammages sont recalculés.
- Calories, protéines, glucides et lipides par portion adulte (valeurs approximatives, table CIQUAL), avec contrôle de cohérence.
- Pesée : en pesant le plat cuit entier puis son assiette, l'appli donne les calories et les macros exactes de l'assiette.
- Mode cuisine : une étape par écran en gros caractères, écran qui reste allumé, minuteurs (y compris pour les durées écrites dans le texte), lancement du minuteur de l'iPhone, reprise de la recette en cours après une fermeture de l'appli.
- Liste de courses : les recettes choisies s'additionnent rayon par rayon, articles à cocher, envoi vers Notes, Rappels ou Messages.

## Installer sur l'iPhone

1. Ouvrir l'adresse de l'appli dans **Safari**.
2. Toucher le bouton **Partager**, puis **Sur l'écran d'accueil**, puis **Ajouter**.
3. L'icône « Recettes » apparaît : l'appli s'ouvre en plein écran et fonctionne sans réseau.

## Minuteur de l'iPhone (à faire une fois par téléphone)

Le minuteur de l'appli reste juste quand l'écran se verrouille, mais il ne peut sonner qu'une fois l'appli rouverte. Le bouton « Minuteur iPhone » du mode cuisine lance le minuteur de l'app Horloge, qui sonne toujours. Il faut créer un raccourci :

1. App **Raccourcis**, toucher **+**.
2. Action **Obtenir les nombres de l'entrée**.
3. Action **Démarrer le minuteur** : durée = variable **Nombres**, unité **minutes**.
4. Nommer le raccourci exactement **Minuteur recette**.

## Ajouter une recette

Deux façons :

- **Dans l'appli, onglet Ajouter** : copier la consigne, la coller dans l'application Claude avec la capture ou la légende Instagram, puis coller la réponse dans l'appli. Une légende copiée directement fonctionne aussi (sans calcul des calories). La recette est vérifiée, modifiable, et visible tout de suite **sur ce téléphone seulement**. Le bouton « Envoyer la recette » la transmet à Claude pour l'ajouter à `recettes.json` en gardant son `id` : la copie locale disparaît alors d'elle-même et la recette apparaît sur les deux iPhone.
- **Directement** : envoyer à Claude la capture de la publication. Claude ajoute la recette dans `recettes.json` et publie la mise à jour : elle apparaît dans l'appli à la prochaine ouverture avec du réseau (ou au retour dans l'appli, au plus tard 30 minutes après).

Après toute modification de `recettes.json`, ouvrir `verifier.html` (adresse de l'appli suivie de `/verifier.html`) : la page signale les erreurs de syntaxe, les champs manquants, les unités et rayons inconnus et les calories incohérentes. Une recette en erreur est ignorée par l'appli, les autres restent utilisables.

## Fichiers

| Fichier | Rôle |
|---|---|
| `recettes.json` | Toutes les recettes (seul fichier à modifier pour en ajouter) |
| `index.html`, `styles.css`, `app.js` | L'appli |
| `format.js` | Vérification du format, partagée par l'appli et `verifier.html` |
| `ajout.js` | Lecture des légendes Instagram et des réponses de Claude |
| `verifier.html` | Contrôle de `recettes.json` |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installation sur l'écran d'accueil et mode hors connexion |
| `tests/` | Tests automatiques : `node --test tests/*.test.js` (Node 18 ou plus) |

## Format d'une recette

```json
{
  "id": "curry-poulet-butternut",
  "titre": "Curry doux de poulet…",
  "categorie": "Cocotte",
  "tags": ["cocotte", "congélation"],
  "portions": 8,
  "temps": { "preparation": 20, "cuisson": 25 },
  "materiel": "Cocotte ou Cookeo",
  "poidsCuit": 3200,
  "nutrition": { "kcal": 657, "proteines": 50, "glucides": 85, "lipides": 11 },
  "ingredients": [
    { "nom": "Filet de poulet", "quantite": 1200, "unite": "g", "rayon": "Boucherie", "etat": "cru" },
    { "nom": "Pois chiches", "quantite": 2, "unite": "boite", "note": "400 g", "rayon": "Épicerie" },
    { "nom": "Curry doux", "quantite": null, "unite": null, "rayon": "Placard et épices" }
  ],
  "etapes": [ { "texte": "Laisser mijoter.", "minuteur": 1200 } ],
  "conseils": ["Se congèle très bien."],
  "source": "https://www.instagram.com/p/…"
}
```

- `nutrition` : valeurs pour **une** portion.
- `unite` : `g`, `ml`, `cl`, `piece`, `boite`, `cas` (c. à soupe), `cac` (c. à café), `tranche`, `gousse`, `paquet`, `brique`, `sachet`, `pincee`, ou `null` (selon goût).
- `rayon` : Fruits et légumes, Boucherie, Poissonnerie, Frais, Boulangerie, Surgelés, Épicerie, Placard et épices.
- `minuteur` : durée en secondes, facultatif. Sans minuteur, les durées écrites dans le texte (« 20 min », « 1 h 30 ») deviennent des boutons.
- `poidsCuit` : facultatif, poids total du plat cuit en grammes pour le nombre de `portions` ; pré-remplit la pesée.
- `etat` : facultatif, `cru` ou `cuit`, pour les féculents, viandes et poissons (100 g de riz cru ou cuit, ce n'est pas la même chose).
- Les champs facultatifs peuvent manquer : les recettes existantes restent valides sans migration.

Après un changement des fichiers de l'appli (hors `recettes.json`), augmenter `VERSION` dans `sw.js` : au retour dans l'appli, un bandeau « Nouvelle version de l'appli » propose de recharger.
