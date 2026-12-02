/* Ajout de recettes : lecture d'une légende Instagram collée, ou de la réponse JSON de Claude.
   Fonctions pures, sans accès à la page : testables avec Node. */
"use strict";

const AJOUT = (() => {
  const sansAccent = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/œ/g, "oe").trim();

  /* ---------- Unités ---------- */
  // [expression, unité du format, multiplicateur]
  const UNITES_TEXTE = [
    [/^(?:kg|kilos?|kilogrammes?)$/, "g", 1000],
    [/^(?:g|gr|grs|grammes?)$/, "g", 1],
    [/^(?:l|litres?)$/, "ml", 1000],
    [/^(?:dl)$/, "ml", 100],
    [/^(?:cl)$/, "cl", 1],
    [/^(?:ml)$/, "ml", 1],
    [/^(?:c\.? ?a\.? ?s\.?|cas|cs|c\. a soupe|c a soupe|cuilleres? a soupe|cuil\. a soupe|tbsp|cuillere a soupe)$/, "cas", 1],
    [/^(?:c\.? ?a\.? ?c\.?|cac|cc|c\. a cafe|c a cafe|cuilleres? a cafe|cuil\. a cafe|tsp|cuillere a cafe)$/, "cac", 1],
    [/^(?:boites?|conserves?)$/, "boite", 1],
    [/^(?:sachets?)$/, "sachet", 1],
    [/^(?:gousses?)$/, "gousse", 1],
    [/^(?:tranches?)$/, "tranche", 1],
    [/^(?:pincees?)$/, "pincee", 1],
    [/^(?:briques?)$/, "brique", 1],
    [/^(?:paquets?)$/, "paquet", 1],
  ];
  // Formes longues à essayer avant les mots seuls (« c. à soupe » contient des espaces).
  const UNITES_LONGUES = /^(c\.? ?à\.? ?s\.?|c\.? ?à\.? ?c\.?|c\. ?à ?soupe|c\. ?à ?café|c à soupe|c à café|cuill(?:ère|ere)s? à soupe|cuill(?:ère|ere)s? à café|cuil\. à soupe|cuil\. à café)(?=\s|$|\.)/i;

  function lireUnite(mot) {
    const m = sansAccent(mot).replace(/\s+/g, " ");
    for (const [re, u, f] of UNITES_TEXTE) if (re.test(m)) return { unite: u, facteur: f };
    return null;
  }

  /* ---------- Quantités ---------- */
  const FRACTIONS = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 };
  const RE_QTE = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?\s*[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])(?:\s*(?:à|-|–)\s*\d+(?:[.,]\d+)?)?/;
  function lireNombre(t) {
    t = t.trim();
    let m;
    if ((m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
    if ((m = t.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
    if ((m = t.match(/^(\d+(?:[.,]\d+)?)?\s*([½¼¾⅓⅔⅛])$/))) return (m[1] ? parseFloat(m[1].replace(",", ".")) : 0) + FRACTIONS[m[2]];
    return parseFloat(t.replace(",", "."));
  }
  const arrondi = (x) => Math.round(x * 1000) / 1000;

  /* ---------- Rayons ---------- */
  const MOTS_RAYONS = [
    ["Surgelés", /surgele/],
    ["Poissonnerie", /poisson|saumon|cabillaud|colin|merlu|limande|lieu|dorade|bar\b|truite|crevette|moule|calamar|thon frais|sardine fraiche|maquereau frais/],
    ["Boucherie", /poulet|dinde|boeuf|veau|porc|agneau|canard|lapin|steak|hache|escalope|filet mignon|cuisse|blanc de volaille|saucisse|chipolata|merguez|roti/],
    ["Boulangerie", /\bpain|baguette|brioche|focaccia|pita|tortilla|wrap/],
    ["Frais", /creme|lait(?! de coco)|yaourt|fromage|beurre|oeuf|jambon|lardon|mozzarella|parmesan|emmental|comte|feta|ricotta|mascarpone|skyr|chevre|gruyere|pate feuilletee|pate brisee|galette|tofu|bacon/],
    ["Épicerie", /boite|conserve|pois chiche|haricots? rouges?|haricots? blancs?|mais|lait de coco|tomates? concassee|coulis|pulpe de tomate|thon|sardine|olive|cornichon|compote|chocolat|confiture/],
    ["Placard et épices", /\bsel\b|poivre|epice|curry|cumin|paprika|curcuma|cannelle|muscade|ras el hanout|herbes de provence|thym|romarin|laurier|origan|piment|gingembre moulu|huile|vinaigre|bouillon|sauce soja|moutarde|miel|sucre|farine|maizena|fecule|levure|pates|spaghetti|tagliatelle|riz|semoule|quinoa|boulgour|lentille|flocons|chapelure|fruits secs|abricots secs|amande|noix|noisette/],
    ["Fruits et légumes", /./],
  ];
  /* Le rayon est d'abord cherché dans le carnet (mêmes habitudes que les recettes existantes),
     puis dans la liste de mots ci-dessus. */
  function devinerRayon(nom, recettes = []) {
    const n = sansAccent(nom);
    for (const r of recettes) for (const i of r.ingredients || []) if (i.rayon && sansAccent(i.nom) === n) return i.rayon;
    const premier = n.split(/[ ,(]/)[0];
    if (premier.length > 3) for (const r of recettes) for (const i of r.ingredients || []) if (i.rayon && sansAccent(i.nom).split(/[ ,(]/)[0] === premier) return i.rayon;
    for (const [rayon, re] of MOTS_RAYONS) if (re.test(n)) return rayon;
    return "Fruits et légumes";
  }

  /* ---------- Une ligne d'ingrédient ---------- */
  const nettoyer = (s) => String(s ?? "")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{20E3}\u{1F1E6}-\u{1F1FF}]/gu, " ")
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .replace(/^[\s\-–—•·*▪◦►>✓✔]+/u, "")
    .replace(/\s+/g, " ").trim();
  const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function ligneIngredient(brute, recettes = []) {
    let t = nettoyer(brute);
    if (!t) return null;
    let note = null;
    const p = t.match(/\s*\(([^()]*)\)\s*$/);
    if (p) { note = p[1].trim() || null; t = t.slice(0, p.index).trim(); }

    let quantite = null, unite = null, nom = t;
    let m = t.match(RE_QTE);
    if (m) {
      // « 200 g de farine », « 2 c. à soupe d'huile », « 3 oignons »
      quantite = lireNombre(m[1]);
      let reste = t.slice(m[0].length).trim();
      const longue = reste.match(UNITES_LONGUES);
      const mot = longue ? longue[1] : (reste.match(/^([^\s]+)/) || [])[1];
      const u = mot && lireUnite(mot.replace(/\.$/, ""));
      if (u) { unite = u.unite; quantite *= u.facteur; reste = reste.slice(mot.length).replace(/^\.\s*/, "").trim(); }
      else unite = "piece";
      nom = reste.replace(/^(?:de |d'|d’|des |du )/i, "").trim();
    } else if ((m = t.match(/^(.*?)\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*([a-zA-Zàé.]+)?$/)) && m[1]) {
      // « Oignons : 200 g », « Poulet 600g »
      const u = m[3] ? lireUnite(m[3]) : null;
      if (!m[3] || u) {
        quantite = parseFloat(m[2].replace(",", ".")) * (u ? u.facteur : 1);
        unite = u ? u.unite : "piece";
        nom = m[1].replace(/[:\-–]\s*$/, "").trim();
      }
    }
    if (!nom) return null;
    nom = majuscule(nom.replace(/\s*[:,;.]$/, ""));
    const ing = { nom, quantite: quantite == null ? null : arrondi(quantite), unite: quantite == null ? null : unite, rayon: devinerRayon(nom, recettes) };
    if (note) ing.note = note;
    return ing;
  }

  /* Texte d'une ligne d'ingrédient, relisible par ligneIngredient (aller-retour dans l'aperçu). */
  const LIBELLES = { g: "g", ml: "ml", cl: "cl", cas: "c. à soupe", cac: "c. à café", boite: ["boîte", "boîtes"], tranche: ["tranche", "tranches"],
    gousse: ["gousse", "gousses"], paquet: ["paquet", "paquets"], brique: ["brique", "briques"], sachet: ["sachet", "sachets"], pincee: ["pincée", "pincées"] };
  function texteIngredient(i) {
    const q = i.quantite == null ? "" : String(arrondi(i.quantite)).replace(".", ",");
    const l = LIBELLES[i.unite];
    const u = !l || i.unite === "piece" ? "" : Array.isArray(l) ? l[i.quantite > 1 ? 1 : 0] : l;
    return [q, u, i.nom].filter(Boolean).join(" ") + (i.note ? ` (${i.note})` : "");
  }

  /* ---------- Légende complète ---------- */
  const TITRE_INGR = /^(?:les\s+)?ingr[ée]dients?\b/i;
  const TITRE_ETAPES = /^(?:la\s+)?(?:pr[ée]paration|[ée]tapes?|instructions?|m[ée]thode|recette|d[ée]roul[ée]|r[ée]alisation)\s*:?\s*$/i;
  const NUM_ETAPE = /^(?:[ée]tape\s*)?(\d{1,2})\s*[.)/:\-–]\s*|^\d️?⃣\s*/i;

  function minutesDans(re, t) {
    const m = t.match(re);
    if (!m) return null;
    return m[1] ? (+m[1]) * 60 + (+m[2] || 0) : +m[3];
  }

  function analyserTexte(texte, recettes = []) {
    const brut = String(texte || "").replace(/\r/g, "");
    const lignes = brut.split("\n");
    const plat = sansAccent(brut);
    const r = { titre: "", categorie: "", portions: 2, temps: {}, materiel: "", ingredients: [], etapes: [], source: null };

    const url = brut.match(/https?:\/\/\S+/);
    if (url) r.source = url[0];
    let m = plat.match(/pour\s+(\d+(?:[.,]\d+)?)\s*(?:personnes?|pers\b|portions?|parts?|adultes?)/) || plat.match(/(\d+(?:[.,]\d+)?)\s*(?:portions?|parts?|personnes)/);
    if (m) r.portions = parseFloat(m[1].replace(",", "."));
    const prep = minutesDans(/pr[ée]paration\s*:?\s*(?:(\d+)\s*h\s*(\d+)?|(\d+)\s*min)/i, brut);
    const cuis = minutesDans(/cuisson\s*:?\s*(?:(\d+)\s*h\s*(\d+)?|(\d+)\s*min)/i, brut);
    if (prep) r.temps.preparation = prep;
    if (cuis) r.temps.cuisson = cuis;

    const kcal = plat.match(/(\d{2,4})\s*kcal/);
    const macro = (re) => { const x = plat.match(re); return x ? Math.round(parseFloat((x[1] || x[2]).replace(",", "."))) : null; };
    const prot = macro(/prot[a-z]*\s*:?\s*(\d+(?:[.,]\d+)?)\s*g|(\d+(?:[.,]\d+)?)\s*g\s*(?:de\s*)?prot/);
    const gluc = macro(/glucides?\s*:?\s*(\d+(?:[.,]\d+)?)\s*g|(\d+(?:[.,]\d+)?)\s*g\s*(?:de\s*)?glucides?/);
    const lip = macro(/lipides?\s*:?\s*(\d+(?:[.,]\d+)?)\s*g|(\d+(?:[.,]\d+)?)\s*g\s*(?:de\s*)?lipides?/);
    if (kcal && prot != null && gluc != null && lip != null) r.nutrition = { kcal: +kcal[1], proteines: prot, glucides: gluc, lipides: lip };

    const app = [["air fryer", /air ?fryer/], ["Cookeo", /cookeo/], ["cocotte", /cocotte/], ["four", /\bfour\b/], ["poêle", /\bpoele\b/]]
      .filter(([, re]) => re.test(plat)).map(([n]) => n);
    if (app.length) r.materiel = majuscule(app.join(" ou "));
    const total = (r.temps.preparation || 0) + (r.temps.cuisson || 0);
    r.categorie = /cocotte|cookeo/.test(plat) ? "Cocotte" : total && total <= 35 ? "Soir express" : "Plat du week-end";

    let mode = null;
    for (const l0 of lignes) {
      const l = nettoyer(l0);
      if (!l) continue;
      if (/^(?:https?:|@\S+$)/.test(l) || /\bkcal\b/i.test(l) || /^(?:valeurs nutritionnelles|macros?|pour\s+\d+|pr[ée]paration\s*:?\s*\d|cuisson\s*:?\s*\d)/i.test(l)) continue;
      if (TITRE_INGR.test(l)) { mode = "ing"; const apres = l.replace(TITRE_INGR, "").replace(/^[^:]*:/, "").trim(); if (apres && /\d/.test(apres)) apres.split(/,\s*(?=\d)/).forEach((x) => { const i = ligneIngredient(x, recettes); if (i) r.ingredients.push(i); }); continue; }
      if (TITRE_ETAPES.test(l)) { mode = "etape"; continue; }
      if (!r.titre && !mode) { r.titre = majuscule(l.replace(/[.!:]+$/, "")).slice(0, 90); continue; }
      const numerotee = NUM_ETAPE.test(l0.trim()) || NUM_ETAPE.test(l);
      if (mode === "etape" || (numerotee && !RE_QTE.test(l.replace(NUM_ETAPE, "")))) {
        mode = "etape";
        r.etapes.push({ texte: majuscule(l.replace(NUM_ETAPE, "").trim()) });
      } else if (mode === "ing" || (RE_QTE.test(l) && l.length < 70)) {
        const i = ligneIngredient(l, recettes);
        if (i) r.ingredients.push(i);
      } else if (!mode && l.length >= 70) {
        r.etapes.push({ texte: majuscule(l) });
      }
    }
    if (!r.titre) r.titre = "Nouvelle recette";
    if (!r.materiel) delete r.materiel;
    return r;
  }

  /* ---------- Réponse JSON (de Claude ou exportée) ---------- */
  function lireJSON(texte) {
    let t = String(texte || "").trim();
    const bloc = t.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (bloc) t = bloc[1].trim();
    const a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    try {
      const d = JSON.parse(t.slice(a, b + 1));
      if (Array.isArray(d.recettes)) return d.recettes[0] || null;
      return d && typeof d === "object" ? d : null;
    } catch { return null; }
  }

  /* ---------- Consigne à copier dans l'application Claude ---------- */
  function consigneClaude(categories = []) {
    return `Transforme la recette ci-dessous (légende ou capture d'une publication Instagram) en un objet JSON pour mon carnet « Mes recettes ».
Réponds uniquement avec le JSON, sans texte avant ni après.

Format :
{
  "id": "titre-en-minuscules-avec-tirets",
  "titre": "Titre court et descriptif",
  "categorie": "${categories.length ? categories.join("\" ou \"") : "Cocotte"}",
  "tags": ["mots-clés utiles : appareil, congélation…"],
  "portions": 4,
  "temps": { "preparation": 15, "cuisson": 30 },
  "materiel": "Cocotte ou Cookeo",
  "poidsCuit": 1800,
  "nutrition": { "kcal": 550, "proteines": 40, "glucides": 55, "lipides": 15 },
  "ingredients": [
    { "nom": "Filet de poulet", "quantite": 600, "unite": "g", "rayon": "Boucherie", "etat": "cru" },
    { "nom": "Pois chiches", "quantite": 1, "unite": "boite", "note": "400 g", "rayon": "Épicerie" },
    { "nom": "Sel, poivre", "quantite": null, "unite": null, "rayon": "Placard et épices" }
  ],
  "etapes": [ { "texte": "Faire mijoter à couvert.", "minuteur": 1200 } ],
  "conseils": ["Se congèle bien."],
  "source": "lien de la publication"
}

Règles :
- "portions" = nombre de portions adultes. "nutrition" = valeurs pour UNE portion adulte, calculées à partir de la table CIQUAL, arrondies à l'unité. Vérifie que 4 × protéines + 4 × glucides + 9 × lipides tombe à moins de 10 % des kcal.
- "unite" parmi : ${FORMAT_RECETTES.unites.join(", ")}, ou null avec "quantite": null (selon goût). Litres et kilos convertis en ml et g.
- "rayon" parmi : ${FORMAT_RECETTES.rayons.join(", ")}. Pâtes, riz, semoule, lentilles sèches et farine vont dans « Placard et épices ».
- "etat" : "cru" ou "cuit" pour les féculents, viandes et poissons, sinon ne pas mettre le champ.
- "minuteur" : durée en secondes, seulement pour les étapes avec un temps précis.
- "poidsCuit" : poids total estimé du plat cuit en grammes, ou supprimer le champ si inconnu.
- Nous cuisinons en cocotte, au Cookeo, au four et à l'air fryer : adapte les étapes si l'appareil d'origine est différent et indique-le dans "materiel".
- Nous avons un enfant en bas âge : ajoute une étape « Prélever la part de l'enfant avant de saler » quand c'est pertinent.

Recette :
`;
  }

  return { ligneIngredient, texteIngredient, analyserTexte, lireJSON, devinerRayon, consigneClaude, lireNombre };
})();

if (typeof module === "object" && module.exports) module.exports = AJOUT;
