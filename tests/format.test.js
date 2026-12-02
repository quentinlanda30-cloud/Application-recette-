/* Tests sans dépendance : node --test tests/ */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const F = require("../format.js");
global.FORMAT_RECETTES = F.FORMAT_RECETTES;
const A = require("../ajout.js");
const carnet = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "recettes.json"), "utf8"));

test("recettes.json : aucune erreur", () => {
  const v = F.validerCarnet(carnet);
  assert.deepEqual(v.globales, []);
  for (const r of v.rapport) assert.deepEqual(r.erreurs, [], r.id);
  assert.equal(v.recettes.length, carnet.recettes.length);
});

test("une recette cassée est écartée sans bloquer les autres", () => {
  const v = F.validerCarnet({ version: 1, recettes: [{ id: "a", titre: "A" }, carnet.recettes[0], carnet.recettes[0]] });
  assert.equal(v.recettes.length, 1);
  assert.ok(v.rapport[0].erreurs.length);
  assert.match(v.rapport[2].erreurs.join(), /double/);
});

test("corrections automatiques : rayon inconnu, étapes en texte, minuteur invalide", () => {
  const r = { id: "x", titre: "X", portions: 2, ingredients: [{ nom: "Truc", quantite: 1, unite: "g", rayon: "Cave" }], etapes: ["Cuire.", { texte: "Servir", minuteur: 12.5 }] };
  const v = F.validerRecette(r);
  assert.equal(v.recette.ingredients[0].rayon, "Autres");
  assert.deepEqual(v.recette.etapes[0], { texte: "Cuire." });
  assert.equal(v.recette.etapes[1].minuteur, undefined);
});

test("contrôle des calories", () => {
  assert.ok(Math.abs(F.ecartAtwater({ kcal: 500, proteines: 30, glucides: 50, lipides: 20 }).ecart) < 0.1);
  const v = F.validerRecette({ id: "y", titre: "Y", portions: 1, ingredients: [{ nom: "a" }], etapes: [{ texte: "b" }], nutrition: { kcal: 300, proteines: 30, glucides: 50, lipides: 20 } });
  assert.match(v.avertissements.join(), /Calories à vérifier/);
});

test("durées dans le texte", () => {
  assert.deepEqual(F.dureesDansTexte("Cuire 20 min à 200 °C"), [1200]);
  assert.deepEqual(F.dureesDansTexte("Laisser mijoter 1 h 30, ou 35 min au Cookeo"), [5400, 2100]);
  assert.deepEqual(F.dureesDansTexte("1h30 au four"), [5400]);
  assert.deepEqual(F.dureesDansTexte("Cuire 15 à 20 minutes"), [900]);
  assert.deepEqual(F.dureesDansTexte("Ajouter 2 hachis et 200 g"), []);
});

test("lignes d'ingrédients", () => {
  const L = (t) => A.ligneIngredient(t, carnet.recettes);
  assert.deepEqual(L("200 g de farine"), { nom: "Farine", quantite: 200, unite: "g", rayon: "Placard et épices" });
  assert.deepEqual(L("1,2 kg de filet de poulet"), { nom: "Filet de poulet", quantite: 1200, unite: "g", rayon: "Boucherie" });
  assert.equal(L("2 c. à soupe d'huile d'olive").unite, "cas");
  assert.equal(L("2 c. à soupe d'huile d'olive").nom, "Huile d'olive");
  assert.equal(L("1 càc de cumin").unite, "cac");
  assert.equal(L("½ citron").quantite, 0.5);
  assert.equal(L("1 1/2 oignon").quantite, 1.5);
  assert.deepEqual(L("🧅 3 oignons"), { nom: "Oignons", quantite: 3, unite: "piece", rayon: "Fruits et légumes" });
  assert.deepEqual(L("- 25 cl de crème légère"), { nom: "Crème légère", quantite: 25, unite: "cl", rayon: "Frais" });
  assert.deepEqual(L("Poulet : 600 g"), { nom: "Poulet", quantite: 600, unite: "g", rayon: "Boucherie" });
  assert.deepEqual(L("Sel, poivre"), { nom: "Sel, poivre", quantite: null, unite: null, rayon: "Placard et épices" });
  assert.equal(L("0,5 l de lait").quantite, 500);
  assert.equal(L("2 boîtes de pois chiches (400 g)").note, "400 g");
});

test("aller-retour texte de l'aperçu", () => {
  for (const r of carnet.recettes) for (const i of r.ingredients) {
    const back = A.ligneIngredient(A.texteIngredient(i), carnet.recettes);
    assert.equal(back.quantite, i.quantite, A.texteIngredient(i));
    assert.equal(back.unite, i.quantite == null ? null : i.unite, A.texteIngredient(i));
    const complet = (x) => x.nom + (x.note ? ` (${x.note})` : "");
    assert.equal(complet(back), complet(i), A.texteIngredient(i));
    assert.equal(back.rayon, i.rayon, A.texteIngredient(i));
  }
});

test("légende Instagram typique", () => {
  const t = `🍗 Poulet crémeux aux champignons 🍄 (prêt en 25 min !)
Pour 4 personnes
Préparation : 10 min · Cuisson : 15 min
Par portion : 480 kcal · 42 g de protéines · 30 g de glucides · 20 g de lipides

Ingrédients :
- 600 g de blancs de poulet
- 250 g de champignons de Paris
- 20 cl de crème légère
- 1 oignon
- 2 gousses d'ail
- Sel, poivre

Préparation :
1. Émincer l'oignon et l'ail.
2. Faire dorer le poulet 5 min dans une cocotte.
3. Ajouter la crème et laisser mijoter 10 min.

#recettefacile #healthy #airfryer`;
  const r = A.analyserTexte(t, carnet.recettes);
  assert.equal(r.titre, "Poulet crémeux aux champignons (prêt en 25 min !)");
  assert.equal(r.portions, 4);
  assert.deepEqual(r.temps, { preparation: 10, cuisson: 15 });
  assert.deepEqual(r.nutrition, { kcal: 480, proteines: 42, glucides: 30, lipides: 20 });
  assert.equal(r.ingredients.length, 6);
  assert.equal(r.ingredients[4].unite, "gousse");
  assert.equal(r.ingredients[4].nom, "Ail");
  assert.equal(r.etapes.length, 3);
  assert.equal(r.etapes[1].texte, "Faire dorer le poulet 5 min dans une cocotte.");
  assert.equal(r.categorie, "Cocotte");
  const v = F.validerRecette({ ...r, id: "poulet" });
  assert.deepEqual(v.erreurs, []);
});

test("réponse JSON de Claude, avec ou sans bloc de code", () => {
  const r = carnet.recettes[0];
  assert.equal(A.lireJSON("Voici :\n```json\n" + JSON.stringify(r) + "\n```").id, r.id);
  assert.equal(A.lireJSON(JSON.stringify({ version: 1, recettes: [r] })).id, r.id);
  assert.equal(A.lireJSON("pas de json"), null);
});

test("slug", () => {
  assert.equal(F.slugRecette("Bœuf carottes & pommes de terre, Cookeo"), "boeuf-carottes-pommes-de-terre-cookeo");
});
