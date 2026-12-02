/* Format de recettes.json : constantes, vérification et petits outils partagés
   par l'appli, verifier.html et les tests. Aucune dépendance. */
"use strict";

const FORMAT_RECETTES = {
  version: 1,
  unites: ["g", "ml", "cl", "piece", "boite", "cas", "cac", "tranche", "gousse", "paquet", "brique", "sachet", "pincee"],
  rayons: ["Fruits et légumes", "Boucherie", "Poissonnerie", "Frais", "Boulangerie", "Surgelés", "Épicerie", "Placard et épices"],
  etats: ["cru", "cuit"],
  seuilAtwater: 0.1,
};

const estNombre = (x) => typeof x === "number" && Number.isFinite(x);
const estPositif = (x) => estNombre(x) && x > 0;

/* Écart relatif entre les kcal annoncées et celles recalculées depuis les macros
   (4 kcal/g de protéines et de glucides, 9 kcal/g de lipides). */
function ecartAtwater(n) {
  if (!n || !estPositif(n.kcal) || ![n.proteines, n.glucides, n.lipides].every(estNombre)) return null;
  const calcule = 4 * n.proteines + 4 * n.glucides + 9 * n.lipides;
  return { calcule: Math.round(calcule), ecart: (n.kcal - calcule) / n.kcal };
}

/* Vérifie une recette. Renvoie une copie nettoyée (ou null si elle est inutilisable),
   les erreurs (bloquantes) et les avertissements (corrigés automatiquement ou à revoir). */
function validerRecette(src, ids = new Set()) {
  const erreurs = [], avert = [];
  if (!src || typeof src !== "object" || Array.isArray(src)) return { recette: null, erreurs: ["Ce n'est pas une recette (objet attendu)."], avertissements: [] };
  const r = JSON.parse(JSON.stringify(src));

  if (typeof r.id !== "string" || !r.id.trim()) erreurs.push("« id » manquant.");
  else {
    if (ids.has(r.id)) erreurs.push(`« id » en double : ${r.id}.`);
    if (!/^[a-z0-9-]+$/.test(r.id)) avert.push("« id » : utiliser seulement minuscules, chiffres et tirets.");
  }
  if (typeof r.titre !== "string" || !r.titre.trim()) erreurs.push("« titre » manquant.");
  if (!estPositif(r.portions)) erreurs.push("« portions » doit être un nombre supérieur à 0.");
  if (typeof r.categorie !== "string" || !r.categorie.trim()) { avert.push("« categorie » manquante : rangée dans « Autres »."); r.categorie = "Autres"; }

  if (!Array.isArray(r.ingredients) || !r.ingredients.length) erreurs.push("« ingredients » doit être une liste non vide.");
  else r.ingredients.forEach((i, k) => {
    const ou = `Ingrédient ${k + 1}`;
    if (!i || typeof i.nom !== "string" || !i.nom.trim()) { erreurs.push(`${ou} : « nom » manquant.`); return; }
    const nom = `${ou} (${i.nom})`;
    if (i.quantite === undefined) i.quantite = null;
    if (i.unite === undefined) i.unite = null;
    if (i.quantite !== null && !estPositif(i.quantite)) erreurs.push(`${nom} : « quantite » doit être un nombre positif ou null.`);
    if (i.unite !== null && !FORMAT_RECETTES.unites.includes(i.unite)) erreurs.push(`${nom} : unité inconnue « ${i.unite} ».`);
    if (i.quantite === null && i.unite !== null) avert.push(`${nom} : unité sans quantité.`);
    if (i.quantite !== null && i.unite === null) { avert.push(`${nom} : quantité sans unité, comptée en pièces.`); i.unite = "piece"; }
    if (!FORMAT_RECETTES.rayons.includes(i.rayon)) { avert.push(`${nom} : rayon ${i.rayon ? `« ${i.rayon} » inconnu` : "manquant"}, rangé dans « Autres ».`); i.rayon = "Autres"; }
    if (i.etat != null && !FORMAT_RECETTES.etats.includes(i.etat)) { avert.push(`${nom} : « etat » doit valoir « cru » ou « cuit », ignoré.`); delete i.etat; }
  });

  if (!Array.isArray(r.etapes) || !r.etapes.length) erreurs.push("« etapes » doit être une liste non vide.");
  else r.etapes = r.etapes.map((e, k) => {
    if (typeof e === "string") { avert.push(`Étape ${k + 1} : texte seul, converti au format { "texte": … }.`); e = { texte: e }; }
    if (!e || typeof e.texte !== "string" || !e.texte.trim()) { erreurs.push(`Étape ${k + 1} : « texte » manquant.`); return e; }
    if (e.minuteur != null && !(Number.isInteger(e.minuteur) && e.minuteur > 0)) { avert.push(`Étape ${k + 1} : « minuteur » doit être un nombre entier de secondes, ignoré.`); delete e.minuteur; }
    return e;
  });

  if (r.nutrition == null) avert.push("« nutrition » manquante : pas de calories affichées.");
  else if (!["kcal", "proteines", "glucides", "lipides"].every((k) => estNombre(r.nutrition[k]) && r.nutrition[k] >= 0)) {
    avert.push("« nutrition » incomplète (kcal, proteines, glucides, lipides attendus), ignorée."); delete r.nutrition;
  } else {
    const a = ecartAtwater(r.nutrition);
    if (a && Math.abs(a.ecart) > FORMAT_RECETTES.seuilAtwater) avert.push(`Calories à vérifier : les macros donnent ${a.calcule} kcal, la fiche en annonce ${r.nutrition.kcal}.`);
  }
  if (r.temps != null) for (const k of ["preparation", "cuisson"]) if (r.temps[k] != null && !(estNombre(r.temps[k]) && r.temps[k] >= 0)) { avert.push(`« temps.${k} » doit être un nombre de minutes, ignoré.`); delete r.temps[k]; }
  if (r.poidsCuit != null && !estPositif(r.poidsCuit)) { avert.push("« poidsCuit » doit être un poids en grammes, ignoré."); delete r.poidsCuit; }
  if (r.source != null && !/^https?:\/\//.test(r.source)) avert.push("« source » devrait être un lien http(s).");

  return { recette: erreurs.length ? null : r, erreurs, avertissements: avert };
}

/* Vérifie le fichier entier. Les recettes invalides sont écartées, pas tout le carnet. */
function validerCarnet(data) {
  const globales = [];
  if (!data || typeof data !== "object") return { recettes: [], rapport: [], globales: ["Le fichier ne contient pas d'objet JSON."] };
  if (data.version !== FORMAT_RECETTES.version) globales.push(`« version » vaut ${JSON.stringify(data.version)}, l'appli attend ${FORMAT_RECETTES.version}.`);
  if (!Array.isArray(data.recettes)) return { recettes: [], rapport: [], globales: [...globales, "« recettes » doit être une liste."] };
  const ids = new Set(), recettes = [], rapport = [];
  data.recettes.forEach((src, k) => {
    const v = validerRecette(src, ids);
    if (v.recette) { recettes.push(v.recette); ids.add(v.recette.id); }
    rapport.push({ position: k + 1, id: src && src.id, titre: src && src.titre, erreurs: v.erreurs, avertissements: v.avertissements });
  });
  return { recettes, rapport, globales };
}

/* Durées citées dans le texte d'une étape (« 20 min », « 1 h 30 », « 15 à 20 min »),
   en secondes. Pour une fourchette, on garde la borne basse : on vérifie plus tôt. */
function dureesDansTexte(texte) {
  const re = /(\d+)\s*(?:h|heures?)(?![a-zà-ÿ])\s*(\d{1,2})?(?:\s*(?:min|mn|minutes?)(?![a-zà-ÿ]))?|(\d+)(?:\s*(?:à|-|–)\s*\d+)?\s*(?:min|mn|minutes?)(?![a-zà-ÿ])/gi;
  const out = [];
  for (const m of String(texte || "").matchAll(re)) {
    const s = m[1] != null ? (+m[1] * 60 + (+m[2] || 0)) * 60 : +m[3] * 60;
    if (s > 0 && s <= 24 * 3600 && !out.includes(s)) out.push(s);
  }
  return out.slice(0, 3);
}

/* Identifiant lisible à partir d'un titre. */
function slugRecette(titre) {
  return String(titre || "recette").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/œ/g, "oe").replace(/æ/g, "ae")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").split("-").slice(0, 6).join("-") || "recette";
}

if (typeof module === "object" && module.exports) module.exports = { FORMAT_RECETTES, ecartAtwater, validerRecette, validerCarnet, dureesDansTexte, slugRecette };
