/* Mes recettes : carnet de recettes personnel, hors connexion. */
"use strict";

const app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

let RECETTES = [];          // carnet partagé (recettes.json) + recettes ajoutées sur ce téléphone
let OFFICIELLES = [];       // recettes.json seul
let ecartees = [];          // recettes de recettes.json écartées par la vérification
const ui = { q: "", cat: "Toutes", portions: {}, step: {} };
let panier = store.get("panier", {});   // id -> portions
let coches = store.get("coches", {});   // clé ingrédient -> true
let extras = store.get("extras", []);   // [{id, texte}]
let ajouts = store.get("ajouts", []);   // recettes ajoutées sur ce téléphone, pas encore dans recettes.json
let assiettes = store.get("assiettes", {}); // id -> poids du plat cuit (g) et portions correspondantes
const savePanier = () => { store.set("panier", panier); updateBadge(); };

const RAYONS = [...FORMAT_RECETTES.rayons, "Autres"];
const CAT_COLORS = { "Plat du week-end": "var(--gluc)", "Cocotte": "var(--accent)", "Soir express": "var(--lip)" };
const catColor = (c) => CAT_COLORS[c] || "#8C7B6B";

/* ---------- Icônes ---------- */
const ICON = {
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  timer: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 9v4l2.5 2M9 2h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  pot: '<svg viewBox="0 0 24 24"><path d="M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-6zM2 10h2M20 10h2M8 7c0-1.5 1.8-3 4-3s4 1.5 4 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cart: '<svg viewBox="0 0 24 24"><path d="M4 5h2l2 11h10l2-8H7.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10.5 18.5h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
};

/* ---------- Quantités ---------- */
const nf = (n, d = 1) => n.toLocaleString("fr-FR", { maximumFractionDigits: d });
function frac(n) {
  const w = Math.floor(n + 1e-9), r = n - w;
  const f = Math.abs(r - 0.5) < 0.01 ? "½" : Math.abs(r - 0.25) < 0.01 ? "¼" : Math.abs(r - 0.75) < 0.01 ? "¾" : null;
  if (r < 0.01) return String(w);
  if (f) return (w ? w + " " : "") + f;
  return nf(n, 1);
}
const UNITS = {
  boite: ["boîte", "boîtes"], cas: ["c. à soupe", "c. à soupe"], cac: ["c. à café", "c. à café"],
  tranche: ["tranche", "tranches"], gousse: ["gousse", "gousses"], paquet: ["paquet", "paquets"],
  brique: ["brique", "briques"], sachet: ["sachet", "sachets"], pincee: ["pincée", "pincées"],
};
function roundQ(q, u) {
  if (u === "g" || u === "ml") { if (q >= 200) return Math.round(q / 10) * 10; if (q >= 20) return Math.round(q / 5) * 5; return Math.max(1, Math.round(q)); }
  if (u === "cl") return Math.max(1, Math.round(q));
  if (u === "piece" || u === "tranche" || u === "gousse") return Math.max(0.5, Math.round(q * 2) / 2);
  return Math.max(0.25, Math.round(q * 4) / 4);
}
function fmtQty(q, u, note) {
  if (q == null) return "";
  q = roundQ(q, u);
  if (u === "g") return q >= 1000 ? nf(q / 1000, 2) + " kg" : q + " g";
  if (u === "ml") return q >= 1000 ? nf(q / 1000, 2) + " l" : q >= 100 && q % 10 === 0 ? q / 10 + " cl" : q + " ml";
  if (u === "cl") return q + " cl";
  if (u === "piece" || !u) return frac(q) + (note ? " " + note : "");
  const [s, p] = UNITS[u] || [u, u];
  return frac(q) + " " + (q > 1 ? p : s) + (note ? ` (${note})` : "");
}
const noteFor = (i) => (i.note && i.unite !== "piece" ? ` <span class="note">(${i.unite === "boite" ? "boîte de " : ""}${esc(i.note)})</span>` : "");
const PACKS = ["boite", "brique", "paquet", "sachet", "piece"];
const byId = (id) => RECETTES.find((r) => r.id === id);
const portionsOf = (r) => ui.portions[r.id] ?? panier[r.id] ?? r.portions;
const stepFor = (p) => (p < 4 ? 0.5 : 1);
const fmtPortions = (p) => frac(p) + (p > 1 ? " portions" : " portion");
const fmtMin = (m) => (m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + String(m % 60).padStart(2, "0") : "") : m + " min");

/* ---------- Toast et badge ---------- */
let toastT;
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2200);
}
function updateBadge() {
  const n = Object.keys(panier).length + extras.length;
  const b = document.getElementById("badge");
  b.hidden = !n; b.textContent = n;
}

/* ---------- Accueil ---------- */
function viewHome() {
  const cats = ["Toutes", ...new Set(RECETTES.map((r) => r.categorie))];
  app.innerHTML = `
    <header class="home-head">
      <p class="eyebrow">Carnet de famille</p>
      <h1>Mes recettes</h1>
      <label class="search">${ICON.search}<input id="q" type="search" placeholder="Recette, ingrédient…" value="${esc(ui.q)}" autocomplete="off" aria-label="Rechercher une recette ou un ingrédient"></label>
    </header>
    ${repriseHTML()}
    ${ecartees.length ? `<p class="warn">${ecartees.length} recette${ecartees.length > 1 ? "s" : ""} de recettes.json ${ecartees.length > 1 ? "sont ignorées" : "est ignorée"} car mal remplie${ecartees.length > 1 ? "s" : ""} : ${esc(ecartees.join(", "))}. Ouvre verifier.html pour le détail.</p>` : ""}
    <div class="chips" role="group" aria-label="Catégories">
      ${cats.map((c) => `<button class="chip" data-cat="${esc(c)}" aria-pressed="${c === ui.cat}">${esc(c)}</button>`).join("")}
    </div>
    <div id="list"></div>`;
  const q = document.getElementById("q");
  q.addEventListener("input", () => { ui.q = q.value; renderList(); });
  const ou = document.getElementById("oublier");
  if (ou) ou.onclick = () => { store.set("cuisine", null); ou.closest(".reprise").remove(); };
  app.querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => {
    ui.cat = b.dataset.cat;
    app.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", x === b));
    renderList();
  }));
  renderList();
}
function renderList() {
  const q = norm(ui.q);
  const list = RECETTES.filter((r) =>
    (ui.cat === "Toutes" || r.categorie === ui.cat) &&
    (!q || norm([r.titre, r.categorie, ...(r.tags || []), ...r.ingredients.map((i) => i.nom)].join(" ")).includes(q)));
  const el = document.getElementById("list");
  if (!list.length) { el.innerHTML = `<div class="empty"><h2>Aucune recette</h2><p>Essaie un autre mot ou une autre catégorie.</p></div>`; return; }
  el.innerHTML = `<p class="count">${list.length} recette${list.length > 1 ? "s" : ""}</p>
    <ul class="cards">${list.map((r) => {
      const tot = (r.temps?.preparation || 0) + (r.temps?.cuisson || 0);
      return `<li><a class="card" href="#/r/${esc(r.id)}" style="--c:${catColor(r.categorie)}">
        <span class="band"></span>
        <div><span class="cat">${esc(r.categorie)}</span>${r.local ? '<span class="incart">• Sur ce téléphone</span>' : ""}${panier[r.id] ? '<span class="incart">• Dans les courses</span>' : ""}
          <h3>${esc(r.titre)}</h3>
          <div class="meta">${tot ? fmtMin(tot) + " · " : ""}${r.nutrition ? r.nutrition.proteines + " g de protéines" : ""}</div></div>
        <div class="kcal">${r.nutrition ? `<b>${r.nutrition.kcal}</b><span>kcal</span>` : ""}</div>
      </a></li>`;
    }).join("")}</ul>`;
}

/* Reprise d'une recette en cours : iOS ferme souvent l'appli quand l'écran est verrouillé. */
function repriseHTML() {
  const c = store.get("cuisine", null);
  const r = c && byId(c.id);
  if (!r || Date.now() - c.at > 12 * 3600e3) return "";
  return `<div class="reprise"><a href="#/cuisine/${esc(r.id)}"><span class="eyebrow">Reprendre la recette en cours</span><b>${esc(r.titre)}</b><span>Étape ${Math.min(c.step + 1, r.etapes.length)} sur ${r.etapes.length}</span></a><button class="icon-btn" id="oublier" aria-label="Ne plus proposer de reprendre">${ICON.x}</button></div>`;
}

/* ---------- Fiche recette ---------- */
function ingList(r, p) {
  const f = p / r.portions;
  return `<ul class="ings">${r.ingredients.map((i) => {
    const q = i.quantite == null ? "" : fmtQty(i.quantite * f, i.unite, i.unite === "piece" ? i.note : null);
    const etat = i.etat ? ` <span class="note">(${esc(i.etat)})</span>` : "";
    return `<li><span class="q ${q ? "" : "none"}">${q ? esc(q) : "selon goût"}</span><span>${esc(i.nom)}${noteFor(i)}${etat}</span></li>`;
  }).join("")}</ul>`;
}
/* Minuteurs d'une étape : la durée prévue dans le fichier, sinon celles citées dans le texte. */
const minuteursEtape = (s) => (s.minuteur ? [s.minuteur] : dureesDansTexte(s.texte));
const fmtDuree = (sec) => fmtMin(Math.round(sec / 60));

/* Calories de l'assiette pesée : le plat cuit entier correspond aux portions affichées. */
function assietteHTML(r, p) {
  const a = assiettes[r.id];
  const plat = a ? Math.round((a.plat * p) / a.portions) : r.poidsCuit ? Math.round((r.poidsCuit * p) / r.portions) : "";
  return `<details class="assiette" ${a ? "open" : ""}>
    <summary>Peser mon assiette</summary>
    <p class="hint">Pèse le plat cuit entier (cocotte pleine moins cocotte vide), puis ton assiette : les valeurs ci-dessous sont celles de ce que tu manges vraiment.</p>
    <div class="pesee">
      <label>Plat cuit entier<span class="unit-field"><input id="plat" type="number" inputmode="numeric" min="1" value="${plat}" placeholder="0"><i>g</i></span><small id="platPour">pour ${fmtPortions(p)}</small></label>
      <label>Mon assiette<span class="unit-field"><input id="assiette" type="number" inputmode="numeric" min="1" placeholder="0"><i>g</i></span><small>&nbsp;</small></label>
    </div>
    <p class="pesee-res" id="peseeRes" aria-live="polite"></p>
  </details>`;
}
function bindAssiette(r) {
  const plat = document.getElementById("plat"), as = document.getElementById("assiette"), out = document.getElementById("peseeRes");
  if (!plat) return;
  const calc = () => {
    const p = portionsOf(r), n = r.nutrition;
    const P = +plat.value, A = +as.value;
    if (P > 0) { assiettes[r.id] = { plat: P, portions: p }; store.set("assiettes", assiettes); }
    document.getElementById("platPour").textContent = `pour ${fmtPortions(p)}`;
    if (!(P > 0 && A > 0)) { out.innerHTML = ""; return; }
    const f = (A / P) * p; // nombre de portions adultes dans l'assiette
    out.innerHTML = `<b>${nf(Math.round(n.kcal * f), 0)} kcal</b>${nf(n.proteines * f, 0)} g de protéines · ${nf(n.glucides * f, 0)} g de glucides · ${nf(n.lipides * f, 0)} g de lipides<span>soit ${nf(f, 2)} portion adulte</span>`;
  };
  plat.addEventListener("input", calc);
  as.addEventListener("input", calc);
  calc();
}

function nutriBlock(r, p) {
  const n = r.nutrition;
  if (!n) return r.local ? `<p class="warn">Valeurs nutritionnelles à compléter : modifie la recette pour les ajouter.</p>` : "";
  const at = ecartAtwater(n);
  const e = n.proteines * 4 + n.glucides * 4 + n.lipides * 9 || 1;
  const pc = (x) => ((x / e) * 100).toFixed(1) + "%";
  return `<section class="nutri" aria-label="Valeurs nutritionnelles">
    <div class="nutri-top"><div class="big">${n.kcal}<small>kcal</small></div><div class="per">par portion<br>adulte</div></div>
    <div class="bar"><i style="width:${pc(n.proteines * 4)};background:var(--prot)"></i><i style="width:${pc(n.glucides * 4)};background:var(--gluc)"></i><i style="width:${pc(n.lipides * 9)};background:var(--lip)"></i></div>
    <div class="macros">
      <div class="macro" style="--dot:var(--prot)"><b>${n.proteines} g</b>protéines</div>
      <div class="macro" style="--dot:var(--gluc)"><b>${n.glucides} g</b>glucides</div>
      <div class="macro" style="--dot:var(--lip)"><b>${n.lipides} g</b>lipides</div>
    </div>
    <div class="total" id="total">Pour ${fmtPortions(p)} : ${nf(Math.round(n.kcal * p), 0)} kcal au total</div>
    ${at && Math.abs(at.ecart) > FORMAT_RECETTES.seuilAtwater ? `<p class="warn">Valeurs à vérifier : les macros donnent ${at.calcule} kcal par portion, la fiche en annonce ${n.kcal}.</p>` : ""}
    ${assietteHTML(r, p)}
  </section>`;
}
function stepperHTML(p, cls = "") {
  return `<div class="stepper ${cls}"><button data-d="-1" aria-label="Moins" ${p <= 0.5 ? "disabled" : ""}>−</button><output>${fmtPortions(p)}</output><button data-d="1" aria-label="Plus">+</button></div>`;
}
function viewRecipe(id) {
  const r = byId(id);
  if (!r) return viewNotFound();
  const p = portionsOf(r);
  const t = r.temps || {};
  app.innerHTML = `
    <div class="topbar"><a class="back" href="#/">${ICON.back}Recettes</a></div>
    <header class="recipe-head">
      <span class="eyebrow">${esc(r.categorie)}</span>
      <h1>${esc(r.titre)}</h1>
      <ul class="facts">
        ${t.preparation ? `<li><b>${fmtMin(t.preparation)}</b> de préparation</li>` : ""}
        ${t.cuisson ? `<li><b>${fmtMin(t.cuisson)}</b> de cuisson</li>` : ""}
        ${r.materiel ? `<li>${esc(r.materiel)}</li>` : ""}
      </ul>
    </header>
    ${nutriBlock(r, p)}
    <div class="section-head"><h2>Ingrédients</h2><span id="stp">${stepperHTML(p)}</span></div>
    <div id="ings">${ingList(r, p)}</div>
    <div class="section-head"><h2>Préparation</h2></div>
    <ol class="steps">${r.etapes.map((s, i) => `<li>${esc(s.texte)}${minuteursEtape(s).length ? `<div class="step-timers">${minuteursEtape(s).map((sec) => `<button class="timer-btn" data-t="${i}" data-s="${sec}" aria-label="Lancer un minuteur de ${fmtDuree(sec)}">${ICON.timer}${fmtDuree(sec)}</button>`).join("")}</div>` : ""}</li>`).join("")}</ol>
    ${r.conseils?.length ? `<aside class="tips"><span class="eyebrow" style="color:var(--gluc)">Bon à savoir</span>${r.conseils.map((c) => `<p>${esc(c)}</p>`).join("")}</aside>` : ""}
    ${/^https?:\/\//.test(r.source || "") ? `<a class="source" href="${esc(r.source)}" target="_blank" rel="noopener">Voir la publication d'origine</a>` : ""}
    ${r.local ? `<aside class="local">
      <span class="eyebrow">Sur ce téléphone seulement</span>
      <p>Cette recette n'est pas encore dans le carnet partagé. Envoie-la à Claude pour l'ajouter à recettes.json : elle apparaîtra alors aussi sur l'autre iPhone.</p>
      <div class="local-actions"><button class="btn primary" id="envoyer">Envoyer la recette</button><a class="btn" href="#/ajouter/${esc(r.id)}">Modifier</a><button class="btn ghost" id="supprimer">Supprimer</button></div>
    </aside>` : ""}
    <div class="actionbar">
      <button class="btn ${panier[r.id] ? "on" : ""}" id="cartBtn">${ICON.cart}<span>${panier[r.id] ? "Dans les courses" : "Aux courses"}</span></button>
      <a class="btn primary" href="#/cuisine/${esc(r.id)}">${ICON.pot}Cuisiner</a>
    </div>`;

  const refresh = () => {
    const np = portionsOf(r);
    document.getElementById("stp").innerHTML = stepperHTML(np);
    document.getElementById("ings").innerHTML = ingList(r, np);
    const tot = document.getElementById("total");
    if (tot && r.nutrition) tot.textContent = `Pour ${fmtPortions(np)} : ${nf(Math.round(r.nutrition.kcal * np), 0)} kcal au total`;
    const plat = document.getElementById("plat");
    if (plat && assiettes[r.id]) plat.value = Math.round((assiettes[r.id].plat * np) / assiettes[r.id].portions);
    else if (plat && r.poidsCuit) plat.value = Math.round((r.poidsCuit * np) / r.portions);
    if (plat) plat.dispatchEvent(new Event("input"));
    bindStepper();
  };
  const bindStepper = () => document.querySelectorAll("#stp button").forEach((b) => b.addEventListener("click", () => {
    const cur = portionsOf(r);
    const d = +b.dataset.d;
    const next = Math.max(0.5, d > 0 ? cur + stepFor(cur) : cur - stepFor(cur - 0.01));
    ui.portions[r.id] = Math.round(next * 2) / 2;
    if (panier[r.id]) { panier[r.id] = ui.portions[r.id]; savePanier(); }
    refresh();
  }));
  bindStepper();
  if (r.nutrition) bindAssiette(r);
  app.querySelectorAll(".timer-btn").forEach((b) => b.addEventListener("click", () => {
    startTimer(+b.dataset.s, `${r.titre} · étape ${+b.dataset.t + 1}`);
  }));
  const env = document.getElementById("envoyer");
  if (env) env.onclick = () => partagerRecette(r);
  const sup = document.getElementById("supprimer");
  if (sup) sup.onclick = () => {
    if (!confirm(`Supprimer « ${r.titre} » de ce téléphone ?`)) return;
    ajouts = ajouts.filter((x) => x.id !== r.id); store.set("ajouts", ajouts);
    delete panier[r.id]; savePanier();
    fusionner(); toast("Recette supprimée"); location.hash = "#/";
  };
  document.getElementById("cartBtn").addEventListener("click", (e) => {
    const btn = e.currentTarget;
    if (panier[r.id]) { delete panier[r.id]; toast("Retirée des courses"); }
    else { panier[r.id] = portionsOf(r); toast(`Ajoutée aux courses : ${fmtPortions(panier[r.id])}`); }
    savePanier();
    btn.classList.toggle("on", !!panier[r.id]);
    btn.querySelector("span").textContent = panier[r.id] ? "Dans les courses" : "Aux courses";
  });
}
function viewNotFound() {
  app.innerHTML = `<div class="empty"><h2>Recette introuvable</h2><p><a class="source" href="#/">Revenir aux recettes</a></p></div>`;
}

/* ---------- Mode cuisine ---------- */
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && "wakeLock" in navigator && document.visibilityState === "visible") wakeLock = await navigator.wakeLock.request("screen");
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}
document.addEventListener("visibilitychange", () => { if (document.body.classList.contains("cooking")) keepAwake(true); });

function viewCook(id) {
  const r = byId(id);
  if (!r) return viewNotFound();
  document.body.classList.add("cooking");
  keepAwake(true);
  const n = r.etapes.length;
  const enCours = store.get("cuisine", null);
  let i = Math.min(ui.step[id] ?? (enCours && enCours.id === id ? enCours.step : 0), n);
  const draw = () => {
    ui.step[id] = i;
    const fin = i >= n;
    if (fin) store.set("cuisine", null); else store.set("cuisine", { id, step: i, at: Date.now() });
    const s = r.etapes[i];
    const durees = fin ? [] : minuteursEtape(s);
    app.innerHTML = `<div class="cook">
      <div class="cook-top"><button id="close">Fermer</button><span class="ttl">${esc(r.titre)}</span><button id="ingBtn">Ingrédients</button></div>
      <div class="progress"><i style="width:${(Math.min(i + 1, n) / n) * 100}%"></i></div>
      <div class="cook-body">${fin
        ? `<div class="done-msg"><h2>Bon appétit !</h2><p class="facts" style="justify-content:center">${esc(r.titre)}</p></div>`
        : `<span class="num">Étape ${i + 1} sur ${n}</span><p class="txt">${esc(s.texte)}</p>
           ${durees.map((sec) => `<div class="timer-row"><button class="timer-btn" data-s="${sec}">${ICON.timer}Lancer ${fmtDuree(sec)}</button><button class="ios-timer" data-s="${sec}">${ICON.phone}Minuteur iPhone</button></div>`).join("")}`}
      </div>
      <div class="cook-nav">
        <button class="btn" id="prev" ${i === 0 ? "disabled style='opacity:.4'" : ""}>Précédent</button>
        ${fin ? `<button class="btn primary" id="end">Terminer</button>` : `<button class="btn primary" id="next">${i === n - 1 ? "J'ai fini" : "Suivant"}</button>`}
      </div>
    </div>`;
    document.getElementById("close").onclick = exitCook;
    document.getElementById("ingBtn").onclick = () => openSheet(`<h2>Ingrédients</h2><p class="facts">Pour ${fmtPortions(portionsOf(r))}</p>${ingList(r, portionsOf(r))}`);
    document.getElementById("prev").onclick = () => { if (i > 0) { i--; draw(); } };
    const nx = document.getElementById("next"); if (nx) nx.onclick = () => { i++; draw(); };
    const en = document.getElementById("end"); if (en) en.onclick = () => { ui.step[id] = 0; store.set("cuisine", null); exitCook(); };
    app.querySelectorAll(".cook-body .timer-btn").forEach((b) => b.onclick = () => startTimer(+b.dataset.s, `${r.titre} · étape ${i + 1}`));
    app.querySelectorAll(".ios-timer").forEach((b) => b.onclick = () => minuteurIPhone(+b.dataset.s));
  };
  function exitCook() { location.hash = "#/r/" + r.id; }
  draw();
  let x0 = null;
  app.ontouchstart = (e) => { x0 = e.touches[0].clientX; };
  app.ontouchend = (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) < 70) return;
    if (dx < 0 && i < n) { i++; draw(); } else if (dx > 0 && i > 0) { i--; draw(); }
  };
}
function openSheet(html) {
  const bg = document.createElement("div"); bg.className = "sheet-bg";
  const sh = document.createElement("div"); sh.className = "sheet";
  sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true");
  sh.innerHTML = `<div class="grip"></div>${html}`;
  const close = () => { bg.remove(); sh.remove(); };
  bg.onclick = close;
  document.body.append(bg, sh);
  return { el: sh, close };
}

/* Minuteur de l'app Horloge, lancé par le raccourci iOS « Minuteur recette » :
   il sonne même écran verrouillé, ce qu'une web-app ne peut pas faire seule. */
const RACCOURCI = "Minuteur recette";
function lancerRaccourci(sec) {
  location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(RACCOURCI)}&input=text&text=${Math.round(sec / 60)}`;
}
function minuteurIPhone(sec) {
  if (store.get("raccourciOK", false)) return lancerRaccourci(sec);
  const s = openSheet(`<h2>Minuteur de l'iPhone</h2>
    <p class="hint">Le minuteur de l'appli s'arrête quand l'écran se verrouille. Celui de l'iPhone sonne toujours. Il faut créer une fois le raccourci :</p>
    <ol class="howto">
      <li>Ouvre l'app <b>Raccourcis</b> et touche <b>+</b>.</li>
      <li>Ajoute l'action <b>Obtenir les nombres de l'entrée</b>.</li>
      <li>Ajoute l'action <b>Démarrer le minuteur</b>. Touche la durée, choisis la variable <b>Nombres</b>, et l'unité <b>minutes</b>.</li>
      <li>Nomme le raccourci exactement <b>${RACCOURCI}</b>, puis touche <b>OK</b>.</li>
    </ol>
    <p class="hint">Après le lancement, reviens dans l'appli en balayant vers la droite le bas de l'écran.</p>
    <div class="cart-actions"><button class="btn primary" id="rcOK">C'est fait, lancer ${fmtDuree(sec)}</button><button class="btn ghost" id="rcNon">Plus tard</button></div>`);
  s.el.querySelector("#rcOK").onclick = () => { store.set("raccourciOK", true); s.close(); lancerRaccourci(sec); };
  s.el.querySelector("#rcNon").onclick = s.close;
}

/* ---------- Minuteurs ---------- */
let timers = store.get("timers", []);   // [{id, label, end, total}]
let actx;
function unlockAudio() {
  try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch {}
}
document.addEventListener("pointerdown", unlockAudio, { passive: true });
let audioT;
function beep() {
  if (!actx) return;
  // Sur iPhone, le mode « lecture » fait sonner même avec le bouton silencieux activé.
  // On le rend à la fin de la sonnerie pour ne pas couper la musique en continu.
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; actx.resume(); } catch {}
  clearTimeout(audioT);
  audioT = setTimeout(() => { try { if (navigator.audioSession) navigator.audioSession.type = "auto"; } catch {} }, 1800);
  const t = actx.currentTime;
  for (let k = 0; k < 4; k++) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = k % 2 ? 660 : 880;
    o.connect(g); g.connect(actx.destination);
    const s = t + k * 0.35;
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(0.5, s + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, s + 0.28);
    o.start(s); o.stop(s + 0.3);
  }
  if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
}
/* Annonce VoiceOver ponctuelle (la zone des minuteurs change chaque seconde, elle n'est pas lue). */
function annoncer(msg) { const a = document.getElementById("annonce"); a.textContent = ""; setTimeout(() => { a.textContent = msg; }, 50); }
function startTimer(sec, label) {
  unlockAudio();
  timers.push({ id: Date.now(), label, end: Date.now() + sec * 1000, total: sec });
  store.set("timers", timers);
  toast(`Minuteur lancé : ${fmtMin(Math.round(sec / 60))}`);
  renderTimers();
}
function renderTimers() {
  const el = document.getElementById("timers");
  const now = Date.now();
  el.innerHTML = timers.map((t) => {
    const left = Math.max(0, Math.round((t.end - now) / 1000));
    const ring = left === 0;
    const hh = Math.floor(left / 3600), mm = String(Math.floor((left % 3600) / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
    const txt = ring ? "C'est prêt" : (hh ? hh + ":" : "") + mm + ":" + ss;
    return `<div class="tmr ${ring ? "ring" : ""}"><span class="t">${txt}</span><span class="lbl">${esc(t.label)}</span><button data-id="${t.id}" aria-label="${ring ? "Arrêter la sonnerie" : "Arrêter le minuteur"} : ${esc(t.label)}">${ring ? "OK" : "Arrêter"}</button></div>`;
  }).join("");
  el.querySelectorAll("button").forEach((b) => b.onclick = () => {
    timers = timers.filter((t) => t.id !== +b.dataset.id); store.set("timers", timers); renderTimers();
  });
}
setInterval(() => {
  if (!timers.length) return;
  const now = Date.now();
  timers.forEach((t) => {
    if (!t.rang && t.end <= now) { t.rang = true; t.lastBeep = now; beep(); store.set("timers", timers); annoncer(`C'est prêt : ${t.label}`); }
    else if (t.rang && now - t.lastBeep > 6000) { t.lastBeep = now; beep(); }
  });
  renderTimers();
}, 1000);

/* ---------- Courses ---------- */
function shoppingItems() {
  const map = new Map();
  for (const [id, p] of Object.entries(panier)) {
    const r = byId(id);
    if (!r) continue;
    const f = p / r.portions;
    for (const i0 of r.ingredients) {
      // 40 cl et 400 ml du même ingrédient s'additionnent.
      const i = i0.unite === "cl" && i0.quantite != null ? { ...i0, unite: "ml", quantite: i0.quantite * 10 } : i0;
      const key = norm(i.nom) + "|" + (i.unite || "") + "|" + (i.note || "");
      const cur = map.get(key) || { key, nom: i.nom, unite: i.unite, note: i.note, rayon: RAYONS.includes(i.rayon) ? i.rayon : "Autres", quantite: null, from: new Set() };
      if (i.quantite != null) cur.quantite = (cur.quantite || 0) + i.quantite * f;
      cur.from.add(r.titre.split(/,| et | aux /)[0]);
      map.set(key, cur);
    }
  }
  for (const x of extras) map.set("extra|" + x.id, { key: "extra|" + x.id, nom: x.texte, rayon: "Autres", quantite: null, extra: x.id, from: new Set() });
  return [...map.values()];
}
function viewCart() {
  const items = shoppingItems();
  // Oublier les coches d'articles qui ne sont plus dans la liste.
  const cles = new Set(items.map((x) => x.key));
  if (Object.keys(coches).some((k) => !cles.has(k))) { coches = Object.fromEntries(Object.entries(coches).filter(([k]) => cles.has(k))); store.set("coches", coches); }
  const ids = Object.keys(panier).filter(byId);
  const groups = RAYONS.map((ry) => [ry, items.filter((x) => x.rayon === ry).sort((a, b) => (coches[a.key] ? 1 : 0) - (coches[b.key] ? 1 : 0) || a.nom.localeCompare(b.nom, "fr"))]).filter(([, l]) => l.length);
  const reste = items.filter((x) => !coches[x.key]).length;
  app.innerHTML = `
    <header class="home-head"><p class="eyebrow">Liste de courses</p><h1>Courses</h1></header>
    ${!ids.length && !extras.length ? `<div class="empty"><h2>Liste vide</h2><p>Ouvre une recette et touche « Aux courses ». Les ingrédients s'additionnent ici, rayon par rayon.</p></div>` : `
    ${ids.length ? `<div class="section-head" style="margin-top:12px"><h2>Recettes</h2></div>
    <ul class="cart-recipes">${ids.map((id) => {
      const r = byId(id);
      return `<li data-id="${esc(id)}"><a href="#/r/${esc(id)}">${esc(r.titre)}</a>${stepperHTML(panier[id], "small")}<button class="icon-btn rm" aria-label="Retirer">${ICON.x}</button></li>`;
    }).join("")}</ul>` : ""}
    <div class="section-head"><h2>À acheter</h2><span class="facts">${reste} sur ${items.length}</span></div>
    ${groups.map(([ry, l]) => `<p class="rayon">${esc(ry)}</p><ul class="shop">${l.map((x) => `
      <li class="${coches[x.key] ? "done" : ""}"><label>
        <input type="checkbox" data-k="${esc(x.key)}" ${coches[x.key] ? "checked" : ""}>
        <span class="name">${esc(x.nom)}${noteFor(x)}${ids.length > 1 && x.from.size ? `<span class="from">${esc([...x.from].join(" · "))}</span>` : ""}</span>
        <span class="qty">${x.quantite != null ? esc(shopQty(x)) : x.extra ? "" : "à vérifier"}</span>
      </label></li>`).join("")}</ul>`).join("")}`}
    <form class="add-extra" id="addForm"><input id="extra" placeholder="Ajouter un article (pain, yaourts…)" autocomplete="off"><button>Ajouter</button></form>
    ${items.length ? `<div class="cart-actions">
      <button class="btn primary" id="share">Envoyer la liste</button>
      <button class="btn ghost" id="uncheck">Tout décocher</button>
      <button class="btn ghost" id="clear">Tout vider</button>
    </div>` : ""}`;

  app.querySelectorAll(".cart-recipes li").forEach((li) => {
    const id = li.dataset.id;
    li.querySelector(".rm").onclick = () => { delete panier[id]; delete ui.portions[id]; savePanier(); viewCart(); };
    li.querySelectorAll(".stepper button").forEach((b) => b.onclick = () => {
      const cur = panier[id], d = +b.dataset.d;
      panier[id] = Math.max(0.5, Math.round((d > 0 ? cur + stepFor(cur) : cur - stepFor(cur - 0.01)) * 2) / 2);
      ui.portions[id] = panier[id]; savePanier(); viewCart();
    });
  });
  app.querySelectorAll(".shop input").forEach((c) => c.onchange = () => {
    if (c.checked) coches[c.dataset.k] = true; else delete coches[c.dataset.k];
    store.set("coches", coches);
    c.closest("li").classList.toggle("done", c.checked);
  });
  document.getElementById("addForm").onsubmit = (e) => {
    e.preventDefault();
    const v = document.getElementById("extra").value.trim();
    if (!v) return;
    extras.push({ id: Date.now(), texte: v }); store.set("extras", extras); updateBadge(); viewCart();
  };
  const sh = document.getElementById("share");
  if (sh) sh.onclick = () => shareList(groups);
  const un = document.getElementById("uncheck");
  if (un) un.onclick = () => { coches = {}; store.set("coches", coches); viewCart(); };
  const cl = document.getElementById("clear");
  if (cl) cl.onclick = () => {
    if (!confirm("Vider toute la liste de courses ?")) return;
    panier = {}; coches = {}; extras = []; ui.portions = {};
    store.set("coches", coches); store.set("extras", extras); savePanier(); viewCart();
  };
}
function shopQty(x) {
  const q = PACKS.includes(x.unite) ? Math.ceil(x.quantite - 0.05) || 1 : x.quantite;
  return fmtQty(q, x.unite, x.unite === "piece" ? x.note : null);
}
async function shareList(groups) {
  const lines = ["Courses", ""];
  for (const [ry, l] of groups) {
    const todo = l.filter((x) => !coches[x.key]);
    if (!todo.length) continue;
    lines.push(ry.toUpperCase());
    todo.forEach((x) => lines.push("- " + x.nom + (x.note && x.unite !== "piece" ? ` (${x.unite === "boite" ? "boîte de " : ""}${x.note})` : "") + (x.quantite != null ? " : " + shopQty(x) : "")));
    lines.push("");
  }
  const text = lines.join("\n").trim();
  try {
    if (navigator.share) { await navigator.share({ title: "Courses", text }); return; }
    await navigator.clipboard.writeText(text); toast("Liste copiée");
  } catch (e) { if (e && e.name !== "AbortError") toast("Partage impossible"); }
}

/* ---------- Ajouter une recette ---------- */
let brouillon = null;        // recette en cours d'ajout ou de modification
let brouillonPour = null;    // id de la recette modifiée, null pour un ajout
let brouillonIng = new Map(), brouillonEtapes = new Map();

function viewAjout(id) {
  const edition = id ? ajouts.find((a) => a.id === id) : null;
  if (id && !edition) return viewNotFound();
  if (edition) { brouillon = JSON.parse(JSON.stringify(edition)); brouillonPour = id; }
  else if (brouillonPour) { brouillon = null; brouillonPour = null; }
  const cats = [...new Set(RECETTES.map((r) => r.categorie))];
  app.innerHTML = `
    <header class="home-head"><p class="eyebrow">${edition ? "Modifier" : "Nouvelle recette"}</p><h1>${edition ? esc(edition.titre) : "Ajouter"}</h1></header>
    ${edition ? "" : `
    <section class="ajout-etape">
      <h2><span>1</span>Copier la consigne</h2>
      <p class="hint">Dans l'application Claude, colle la consigne avec la capture ou la légende de la publication Instagram. Claude calcule les calories et renvoie la recette au bon format.</p>
      <button class="btn" id="consigne">Copier la consigne pour Claude</button>
    </section>
    <section class="ajout-etape">
      <h2><span>2</span>Coller la réponse</h2>
      <p class="hint">Colle la réponse de Claude. Une légende Instagram copiée directement marche aussi, mais sans calcul des calories.</p>
      <textarea id="colle" rows="5" placeholder="Réponse de Claude ou légende de la publication"></textarea>
      <button class="btn primary" id="analyser">Lire la recette</button>
    </section>`}
    <form id="apercu" class="apercu" ${brouillon ? "" : "hidden"} novalidate>
      ${edition ? "" : `<h2 class="apercu-titre"><span>3</span>Vérifier et enregistrer</h2>`}
      <label class="champ">Titre<input name="titre" required></label>
      <div class="champs2">
        <label class="champ">Catégorie<input name="categorie" list="cats"><datalist id="cats">${cats.map((c) => `<option value="${esc(c)}">`).join("")}</datalist></label>
        <label class="champ">Portions adultes<input name="portions" type="number" inputmode="decimal" step="0.5" min="0.5"></label>
      </div>
      <div class="champs2">
        <label class="champ">Préparation (min)<input name="preparation" type="number" inputmode="numeric" min="0"></label>
        <label class="champ">Cuisson (min)<input name="cuisson" type="number" inputmode="numeric" min="0"></label>
      </div>
      <label class="champ">Matériel<input name="materiel" placeholder="Cocotte, Cookeo, four, air fryer…"></label>
      <fieldset class="champ"><legend>Par portion adulte</legend>
        <div class="champs4">
          <label>kcal<input name="kcal" type="number" inputmode="numeric" min="0"></label>
          <label>Protéines<input name="proteines" type="number" inputmode="numeric" min="0"></label>
          <label>Glucides<input name="glucides" type="number" inputmode="numeric" min="0"></label>
          <label>Lipides<input name="lipides" type="number" inputmode="numeric" min="0"></label>
        </div>
      </fieldset>
      <label class="champ">Poids du plat cuit entier (g, facultatif)<input name="poidsCuit" type="number" inputmode="numeric" min="0"></label>
      <label class="champ">Ingrédients <small>un par ligne : « 200 g Oignons », « 2 c. à soupe Huile d'olive », « Sel, poivre »</small><textarea name="ingredients" rows="8"></textarea></label>
      <label class="champ">Étapes <small>une par ligne</small><textarea name="etapes" rows="8"></textarea></label>
      <label class="champ">Bon à savoir <small>facultatif, un conseil par ligne</small><textarea name="conseils" rows="2"></textarea></label>
      <label class="champ">Lien de la publication<input name="source" type="url" inputmode="url" placeholder="https://www.instagram.com/p/…"></label>
      <div id="controle" class="controle" aria-live="polite"></div>
      <div class="cart-actions"><button class="btn primary" type="submit">Enregistrer sur ce téléphone</button>${edition ? `<a class="btn ghost" href="#/r/${esc(edition.id)}">Annuler</a>` : `<button class="btn ghost" type="button" id="effacer">Effacer</button>`}</div>
    </form>
    ${!edition && ajouts.length ? `<section class="ajout-etape">
      <h2>Sur ce téléphone</h2>
      <p class="hint">${ajouts.length} recette${ajouts.length > 1 ? "s" : ""} pas encore dans le carnet partagé. Envoie-les à Claude pour les ajouter à recettes.json : elles apparaîtront sur les deux iPhone.</p>
      <button class="btn" id="exporter">Envoyer ${ajouts.length > 1 ? "les " + ajouts.length + " recettes" : "la recette"}</button>
    </section>` : ""}`;

  const form = document.getElementById("apercu");
  if (brouillon) remplirApercu(form, brouillon);
  const c = document.getElementById("consigne");
  if (c) c.onclick = () => copier(AJOUT.consigneClaude(cats), "Consigne copiée : colle-la dans Claude");
  const an = document.getElementById("analyser");
  if (an) an.onclick = () => {
    const t = document.getElementById("colle").value;
    if (!t.trim()) return toast("Colle d'abord la recette");
    const json = AJOUT.lireJSON(t);
    brouillon = json || AJOUT.analyserTexte(t, RECETTES);
    remplirApercu(form, brouillon);
    form.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    toast(json ? "Recette lue" : "Légende lue : vérifie chaque ligne");
  };
  form.addEventListener("input", () => controler(form));
  form.onsubmit = (e) => {
    e.preventDefault();
    const r = lireApercu(form);
    if (!edition) {
      const base = /^[a-z0-9-]+$/.test(r.id) ? r.id : slugRecette(r.titre);
      let k = 2;
      r.id = base;
      while (byId(r.id)) r.id = `${base}-${k++}`;
    }
    const v = validerRecette(r);
    if (!v.recette) { controler(form); return toast("Recette incomplète : voir les points en rouge"); }
    ajouts = ajouts.filter((a) => a.id !== r.id).concat(r);
    store.set("ajouts", ajouts);
    brouillon = null; brouillonPour = null;
    fusionner();
    toast(edition ? "Recette modifiée" : "Recette enregistrée");
    location.hash = "#/r/" + encodeURIComponent(r.id);
  };
  const ef = document.getElementById("effacer");
  if (ef) ef.onclick = () => { brouillon = null; viewAjout(); };
  const ex = document.getElementById("exporter");
  if (ex) ex.onclick = () => partager(
    `Ajoute ${ajouts.length > 1 ? "ces recettes" : "cette recette"} à recettes.json en gardant les id, puis publie la mise à jour :\n\n` + JSON.stringify({ version: 1, recettes: ajouts }, null, 2),
    "Recettes à ajouter au carnet");
}

function remplirApercu(form, d) {
  const f = form.elements, t = d.temps || {}, n = d.nutrition || {};
  const ing = (d.ingredients || []).map((i) => [AJOUT.texteIngredient(i), i]);
  const et = (d.etapes || []).map((e) => (typeof e === "string" ? { texte: e } : e)).map((e) => [e.texte, e]);
  brouillonIng = new Map(ing); brouillonEtapes = new Map(et);
  f.titre.value = d.titre || ""; f.categorie.value = d.categorie || ""; f.portions.value = d.portions || "";
  f.preparation.value = t.preparation ?? ""; f.cuisson.value = t.cuisson ?? ""; f.materiel.value = d.materiel || "";
  for (const k of ["kcal", "proteines", "glucides", "lipides"]) f[k].value = n[k] ?? "";
  f.poidsCuit.value = d.poidsCuit || "";
  f.ingredients.value = ing.map(([l]) => l).join("\n");
  f.etapes.value = et.map(([l]) => l).join("\n");
  f.conseils.value = (d.conseils || []).join("\n");
  f.source.value = d.source || "";
  controler(form);
}

function lireApercu(form) {
  const f = form.elements, num = (x) => (x.value === "" ? null : +x.value);
  const lignes = (x) => x.value.split("\n").map((l) => l.trim()).filter(Boolean);
  const r = {
    id: brouillon?.id || "", titre: f.titre.value.trim(), categorie: f.categorie.value.trim(), tags: brouillon?.tags || [],
    portions: num(f.portions), temps: {},
    ingredients: lignes(f.ingredients).map((l) => brouillonIng.get(l) || AJOUT.ligneIngredient(l, RECETTES)).filter(Boolean),
    etapes: lignes(f.etapes).map((l) => brouillonEtapes.get(l) || { texte: l }),
  };
  if (num(f.preparation) != null) r.temps.preparation = num(f.preparation);
  if (num(f.cuisson) != null) r.temps.cuisson = num(f.cuisson);
  if (f.materiel.value.trim()) r.materiel = f.materiel.value.trim();
  const nu = ["kcal", "proteines", "glucides", "lipides"].map((k) => num(f[k]));
  if (nu.every((x) => x != null)) r.nutrition = { kcal: nu[0], proteines: nu[1], glucides: nu[2], lipides: nu[3] };
  if (num(f.poidsCuit)) r.poidsCuit = num(f.poidsCuit);
  const co = lignes(f.conseils);
  if (co.length) r.conseils = co;
  r.source = f.source.value.trim() || null;
  return r;
}

function controler(form) {
  const r = lireApercu(form);
  const v = validerRecette({ ...r, id: r.id || slugRecette(r.titre) });
  const nu = ["kcal", "proteines", "glucides", "lipides"].map((k) => form.elements[k].value);
  const avert = v.avertissements.filter((a) => !/« id »|« source » devrait/.test(a));
  if (nu.some((x) => x !== "") && nu.some((x) => x === "")) avert.push("Nutrition : remplir les quatre valeurs (kcal, protéines, glucides, lipides).");
  const el = document.getElementById("controle");
  el.innerHTML = `<p class="ok">${r.ingredients.length} ingrédient${r.ingredients.length > 1 ? "s" : ""} · ${r.etapes.length} étape${r.etapes.length > 1 ? "s" : ""}${r.nutrition ? ` · ${r.nutrition.kcal} kcal par portion` : ""}</p>`
    + v.erreurs.map((x) => `<p class="err">${esc(x)}</p>`).join("")
    + avert.map((x) => `<p class="warn">${esc(x)}</p>`).join("");
}

async function copier(texte, msg) {
  try { await navigator.clipboard.writeText(texte); toast(msg); }
  catch { partager(texte, "Consigne pour Claude"); }
}
async function partager(text, title) {
  try {
    if (navigator.share) { await navigator.share({ title, text }); return; }
    await navigator.clipboard.writeText(text); toast("Copié");
  } catch (e) { if (e && e.name !== "AbortError") toast("Partage impossible"); }
}
function partagerRecette(r) {
  const { local, ...propre } = r;
  partager("Ajoute cette recette à recettes.json en gardant son id, puis publie la mise à jour :\n\n" + JSON.stringify(propre, null, 2), r.titre);
}

/* ---------- Chargement ---------- */
function fusionner() {
  const ids = new Set(OFFICIELLES.map((r) => r.id));
  const avant = ajouts.length;
  ajouts = ajouts.filter((a) => !ids.has(a.id));
  if (ajouts.length !== avant) { store.set("ajouts", ajouts); toast("Nouvelle recette dans le carnet partagé"); }
  const locales = ajouts.map((a) => validerRecette(a).recette).filter(Boolean).map((r) => ({ ...r, local: true }));
  RECETTES = [...OFFICIELLES, ...locales].sort((a, b) => a.titre.localeCompare(b.titre, "fr"));
}
let chargeA = 0;
async function chargerRecettes() {
  const res = await fetch("recettes.json", { cache: "no-cache" });
  if (!res.ok) throw new Error("reseau");
  let data;
  try { data = JSON.parse(await res.text()); } catch { throw new Error("syntaxe"); }
  const v = validerCarnet(data);
  if (!v.recettes.length && v.globales.length) throw new Error("syntaxe");
  OFFICIELLES = v.recettes;
  ecartees = v.rapport.filter((x) => x.erreurs.length).map((x) => x.titre || x.id || `n° ${x.position}`);
  chargeA = Date.now();
  fusionner();
}

/* ---------- Navigation ---------- */
function route() {
  const h = location.hash || "#/";
  const [, page, id] = h.split("/");
  if (page !== "cuisine") { document.body.classList.remove("cooking"); keepAwake(false); app.ontouchstart = app.ontouchend = null; }
  const onglet = page === "courses" ? "courses" : page === "ajouter" ? "ajouter" : "recettes";
  document.querySelectorAll(".tabs a").forEach((a) => {
    a.classList.toggle("active", a.dataset.tab === onglet);
    if (a.dataset.tab === onglet) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  if (page === "r" && id) viewRecipe(decodeURIComponent(id));
  else if (page === "cuisine" && id) viewCook(decodeURIComponent(id));
  else if (page === "courses") viewCart();
  else if (page === "ajouter") viewAjout(id ? decodeURIComponent(id) : null);
  else viewHome();
  window.scrollTo(0, 0);
}

async function init() {
  try {
    await chargerRecettes();
  } catch (e) {
    app.innerHTML = e.message === "syntaxe"
      ? `<div class="empty"><h2>recettes.json est illisible</h2><p>Une virgule ou une accolade manque sans doute. Ouvre verifier.html pour trouver l'erreur.</p></div>`
      : `<div class="empty"><h2>Recettes indisponibles</h2><p>Ouvre l'appli une fois avec une connexion pour les télécharger.</p></div>`;
    return;
  }
  for (const id of Object.keys(panier)) if (!byId(id)) delete panier[id];
  updateBadge();
  renderTimers();
  window.addEventListener("hashchange", route);
  route();
  // Demande à iOS de ne pas effacer les données de l'appli (courses, ajouts, pesées).
  try { navigator.storage?.persist?.(); } catch {}
}
init();

/* Retour dans l'appli : nouvelles recettes et nouvelle version, sans attendre une relance. */
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  renderTimers();
  if (Date.now() - chargeA > 30 * 60e3 && !document.body.classList.contains("cooking")) {
    const avant = JSON.stringify(OFFICIELLES);
    chargerRecettes().then(() => {
      const page = (location.hash || "#/").split("/")[1];
      if (JSON.stringify(OFFICIELLES) !== avant && !page) viewHome();
    }).catch(() => {});
  }
  navigator.serviceWorker?.getRegistration().then((r) => r && r.update()).catch(() => {});
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  const avaitVersion = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!avaitVersion) return;
    const m = document.getElementById("maj");
    m.hidden = false;
    document.getElementById("majBtn").onclick = () => location.reload();
  });
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
