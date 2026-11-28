/* Tastevin : carnet de dégustation. Tout est gardé sur le téléphone, puis synchronisé avec le serveur (backend/). */
(function(){
"use strict";

var API = "https://script.google.com/macros/s/AKfycbx6TtDCO3fKeaxl26MX8qkIV5tPDdk2MYaPyFnI72DFk0Vw0nN3a92kGUcFXjVCpKIgtA/exec";   // URL « /exec » du serveur Google Apps Script (backend/README.md)
var KEY = "tastevin-v1";

function $(id){ return document.getElementById(id); }
function esc(t){ return String(t == null ? "" : t).replace(/[&<>"]/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]; }); }
function trim(v){ return v == null ? "" : String(v).trim(); }
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function p2(n){ return (n < 10 ? "0" : "") + n; }
function today(){ var d = new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
var MOIS = ["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
function fdate(iso){ var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? parseInt(m[3], 10) + " " + MOIS[parseInt(m[2], 10) - 1] + " " + m[1] : ""; }
function norm(t){ return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
var toastT = 0;
function toast(msg){ var t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(function(){ t.classList.remove("on"); }, 2600); }

/* ---------- Données ---------- */
var S = {t:{}, queue:[], me:"", code:"", local:false, last:0, draft:null, org:false, dev:"", claims:{}, unlocked:{}};
try { var saved = JSON.parse(localStorage.getItem(KEY) || "null"); if (saved) Object.keys(S).forEach(function(k){ if (saved[k] != null) S[k] = saved[k]; }); } catch(e) {}
if (!S.dev) S.dev = Date.now().toString(36) + Math.random().toString(36).slice(2, 9);   /* identifiant de ce téléphone */
function save(){ try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e) { toast("Mémoire du téléphone pleine : synchronise pour libérer les photos"); } }
/* Le carnet ne liste que les dégustations : sessions, bouteilles de session et thèmes sont rangés à part */
function list(){ return Object.keys(S.t).map(function(k){ return S.t[k]; }).filter(function(x){ return !x.deleted && (x.kind || "tasting") === "tasting"; }); }
function put(item){ S.t[item.id] = item; if (S.queue.indexOf(item.id) < 0) S.queue.push(item.id); save(); sync(); }

var T_TYPES = {
  vin:{icon:"🍷", label:"Vin", fams:[["Blanc","#EBD77A"],["Rouge","#9B1B30"],["Rosé","#F4B092"],["Orange","#E59A3A"],["Effervescent","#F3E9A0"],["Moelleux / liquoreux","#C8963A"]]},
  biere:{icon:"🍺", label:"Bière", fams:[["Blonde","#ECC14A"],["Blanche","#F0E2A6"],["Ambrée","#B9672A"],["Brune","#6B3A1E"],["Stout / porter","#2A1A12"],["IPA","#D9A33A"],["Lager / pils","#F6E27F"],["Triple / abbaye","#D49A3A"],["Sour / gueuze","#E8B86A"]]},
  spiritueux:{icon:"🥃", label:"Spiritueux", fams:[["Whisky","#C27A2C"],["Rhum","#9A5420"],["Cognac / armagnac","#8A4A1C"],["Eau-de-vie de fruit","#F4F6F8"],["Gin","#EEF3F5"],["Vodka","#F4F6F8"],["Liqueur","#7FA34A"],["Marc","#E7D9A6"]]}
};
var T_COLORS = {
  "vin:Blanc":[["Vert pâle","#E6EAB2"],["Citron","#EFE7A1"],["Jaune pâle","#F1DF8C"],["Jaune paille","#E8CF6E"],["Doré","#DDB84A"],["Or","#D3A63E"],["Vieil or","#C8963A"],["Ambre clair","#CFA552"],["Ambré","#A86A2A"]],
  "vin:Rouge":[["Rubis clair","#B8323F"],["Cerise","#A8213A"],["Rubis","#9B1B30"],["Pourpre","#6E1640"],["Violacé","#5B1640"],["Grenat","#7A1F2B"],["Tuilé","#8F3E2A"],["Brique","#A0522D"]],
  "vin:Rosé":[["Gris","#F2DCD3"],["Pétale","#F5C6C3"],["Pêche","#F4B092"],["Saumon","#EE9779"],["Corail","#E9785F"],["Framboise","#D9536B"]],
  "vin:Orange":[["Orangé","#E59A3A"],["Cuivré","#C0702F"],["Ambré","#A86A2A"]],
  "vin:Effervescent":[["Blanc argenté","#F1EFD8"],["Jaune pâle","#F3E9A0"],["Doré","#DDB84A"],["Rosé","#F5C3C2"]],
  "vin:Moelleux / liquoreux":[["Doré","#DDB84A"],["Vieil or","#C8963A"],["Topaze","#B57B2C"],["Ambré","#A86A2A"]],
  biere:[["Voilée","#F0E2A6"],["Paille","#F6E27F"],["Blonde","#ECC14A"],["Dorée","#D9A33A"],["Ambrée","#B9672A"],["Cuivrée","#A0522D"],["Brune","#6B3A1E"],["Noire","#2A1A12"]],
  spiritueux:[["Vert","#9BBF4A"],["Incolore","#F4F6F8"],["Paille","#EBD77A"],["Or","#D9A33A"],["Ambre","#B9672A"],["Cuivré","#A0522D"],["Acajou","#7A3B1C"]]
};
var T_ASPECT = {
  base:["Limpide","Brillant","Voilé","Trouble","Soyeux","Huileux","Crémeux","Pétillant","Larmes fines","Larmes grasses"],
  biere:["Mousse fine","Mousse épaisse","Mousse tenace","Bulles fines","Bulles grossières"],
  spiritueux:["Jambes lentes","Jambes rapides"]
};
var T_AROMES = [
  ["fruite","🍎","Fruité",["Agrumes","Pomme","Poire","Pêche","Abricot","Coing","Fruits exotiques","Litchi","Fruits rouges","Fruits noirs","Fruits secs","Fruits confits"]],
  ["floral","🌸","Floral",["Fleurs blanches","Acacia","Rose","Violette","Tilleul","Sureau","Miel"]],
  ["vegetal","🌿","Végétal",["Herbe coupée","Foin","Poivron","Fougère","Menthe","Thé","Houblon herbacé","Houblon résineux","Houblon agrumes"]],
  ["mineral","💎","Minéral",["Pierre à fusil","Silex","Craie","Iodé","Hydrocarbure","Graphite"]],
  ["lactique","🥛","Lactique",["Beurre","Crème","Lait","Yaourt","Fromage"]],
  ["fermentaire","🍞","Fermentaire",["Levure","Brioche","Pain","Mie de pain","Malt","Céréales","Biscuit"]],
  ["chimique","🧪","Chimique",["Soufre","Solvant","Vernis","Colle","Plastique","Médicinal"]],
  ["boise","🪵","Boisé",["Chêne","Cèdre","Vanille","Toasté","Résineux","Fût neuf"]],
  ["epice","🌶️","Épicé",["Poivre","Cannelle","Clou de girofle","Réglisse","Gingembre","Muscade","Anis"]],
  ["empyreumatique","🔥","Empyreumatique",["Café","Cacao","Caramel","Grillé","Pain grillé","Fumé","Tabac"]],
  ["animal","🦌","Animal",["Cuir","Musc","Gibier","Écurie","Fourrure"]],
  ["sousbois","🍄","Sous-bois",["Champignon","Humus","Feuilles mortes","Truffe","Terre humide","Mousse"]],
  ["oxydatif","🥜","Oxydatif",["Noix","Amande","Noisette","Pâte d’amande","Rancio","Curry","Pomme blette"]],
  ["defauts","⚠️","Défauts",["Bouchonné","Moisi","Vinaigre","Œuf pourri","Oxydé","Brett"]]
];
var T_MORE = {
  fruite:["Citron","Pamplemousse","Orange","Mandarine","Pomme verte","Pomme cuite","Melon","Ananas","Mangue","Fruit de la passion","Banane","Cerise","Fraise","Framboise","Groseille","Cassis","Mûre","Myrtille","Prune","Pruneau","Figue","Datte","Raisin sec","Kirsch","Mirabelle"],
  floral:["Chèvrefeuille","Fleur d’oranger","Lilas","Lavande","Camomille","Jasmin","Pivoine","Géranium","Aubépine","Fleur de vigne"],
  vegetal:["Buis","Bourgeon de cassis","Asperge","Tomate","Eucalyptus","Herbes de Provence","Cire","Sauge","Ortie","Lierre"],
  mineral:["Pierre mouillée","Calcaire","Ardoise","Craie humide","Fumée de silex","Pétrole","Sel","Galet"],
  lactique:["Beurre frais","Crème fraîche","Lait caillé","Petit-lait","Fromage frais","Croûte de fromage"],
  fermentaire:["Autolyse","Brioche grillée","Lie","Pâte à pain","Cidre","Bière","Kombucha","Pain d’épices","Croûte de pain"],
  chimique:["Acétone","Éthanol","Caoutchouc","Allumette","Iode","Dissolvant","Peinture","Pharmacie"],
  boise:["Fût toasté","Copeaux","Crayon","Bois de santal","Pin","Coco","Sciure"],
  epice:["Safran","Curcuma","Cardamome","Coriandre","Badiane","Piment","Poivre blanc","Poivre noir","Cumin","Paprika"],
  empyreumatique:["Torréfaction","Chocolat noir","Moka","Amande grillée","Noisette grillée","Brûlé","Goudron","Cendre","Feu de bois","Pain brûlé"],
  animal:["Viande","Sueur","Cire d’abeille","Peau","Bouillon","Lard"],
  sousbois:["Cèpe","Feuilles humides","Racines","Betterave","Terreux","Lichen"],
  oxydatif:["Noix verte","Vin jaune","Xérès","Madère","Pomme oxydée","Fruits secs grillés","Caramel au beurre"],
  defauts:["TCA","Géranium (sorbate)","Souris","Colle","Écurie forte","Évent","Poussière","Carton mouillé"]
};
/* Anciennes familles de la première bêta, rangées dans les nouvelles pour ne rien perdre */
var T_OLD_FAMS = {torrefie:"empyreumatique", cereale:"fermentaire", gourmand:"oxydatif"};
var T_SAVEURS = [
  ["sucre","🍬","Sucré",["Léger","Mielleux","Sirupeux","Confit","Caramélisé"]],
  ["acide","🍋","Acide",["Frais","Vif","Citronné","Acidulé","Tranchant"]],
  ["amer","🌱","Amer",["Zeste","Houblon","Quinine","Cacao","Végétal"]],
  ["sale","🧂","Salé",["Salin","Iodé","Minéral"]],
  ["umami","🍜","Umami",["Bouillon","Champignon","Sauce soja"]]
].concat(T_AROMES.filter(function(f){ return ["fruite","floral","vegetal","mineral","lactique","boise","epice","empyreumatique"].indexOf(f[0]) >= 0; }));
var T_POWER = ["Discret","Léger","Moyen","Marqué","Puissant"];
var T_STRUCT = [
  ["acidite","Acidité","Molle","Tranchante"],["sucre","Sucre","Sec","Liquoreux"],["corps","Corps","Léger","Puissant"],
  ["attaque","Attaque","Discrète","Explosive"],["longueur","Longueur","Courte","Interminable"],["alcool","Alcool","Léger","Chaud"],
  ["amertume","Amertume","Absente","Intense",function(d){ return d.type !== "vin"; }],
  ["tanins","Tanins","Soyeux","Asséchants",function(d){ return d.type === "vin" && d.famille === "Rouge"; }],
  ["bulles","Effervescence","Fine","Explosive",function(d){ return d.type === "biere" || d.famille === "Effervescent"; }],
  ["equilibre","Équilibre","Bancal","Parfait"]
];

/* Trois façons de déguster : chaque mode a sa suite d’écrans */
var MODES = {
  normal:{label:"Dégustation complète", short:"Complète", desc:"Robe, nez, bouche, structure et note, en sept écrans.",
    steps:[["boisson","Boisson"],["details","Détails"],["oeil","L’œil"],["nez","Le nez"],["bouche","La bouche"],["structure","Structure"],["note","Note"]]},
  rapide:{label:"Fiche rapide", short:"Rapide", desc:"Quand le temps manque : la bouteille, une photo, une note et tes remarques. Un seul écran.",
    steps:[["rapide","Fiche rapide"]]},
  aveugle:{label:"À l’aveugle", short:"Aveugle", desc:"Sans voir l’étiquette : on décrit, on note, puis on devine le cépage, la région et le château. On compare ensuite tous ensemble.",
    steps:[["oeil","L’œil"],["nez","Le nez"],["bouche","La bouche"],["structure","Structure"],["note","Note"],["prono","Mes pronostics"]]}
};
function stepsOf(d){ return (MODES[d.mode] || MODES.normal).steps; }
function sid(){ return V.d ? stepsOf(V.d)[V.step][0] : ""; }
/* Pictogrammes au trait */
var LS = 'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
var ICON = {
  vin:'<svg viewBox="0 0 24 24" aria-hidden="true" '+LS+'><path d="M7.5 3h9c.7 4.5.3 7.4-1.6 9.2A4.3 4.3 0 0 1 12 13.4a4.3 4.3 0 0 1-2.9-1.2C7.2 10.4 6.8 7.5 7.5 3z M12 13.4V20 M8.5 21h7 M7.2 7.5h9.6"/></svg>',
  biere:'<svg viewBox="0 0 24 24" aria-hidden="true" '+LS+'><path d="M6 6h10l-1 15H7z M16 9h1.5a2 2 0 0 1 2 2v3.5a2 2 0 0 1-2 2H15.4 M6 6c0-1.7 1.3-3 3-3 .6-.7 1.6-1 2.5-.7A2.7 2.7 0 0 1 16 4.5V6 M9.5 10v8 M12.5 10v8"/></svg>',
  spiritueux:'<svg viewBox="0 0 24 24" aria-hidden="true" '+LS+'><path d="M5 8h14l-1.4 12.2c-.1.5-.5.8-1 .8H7.4c-.5 0-.9-.3-1-.8z M6 13.5h12 M9.5 15.5h3.5v3H9.5z"/></svg>',
  search:'<svg viewBox="0 0 24 24" aria-hidden="true" '+LS+'><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  leaf:'<svg viewBox="0 0 48 32" aria-hidden="true" '+LS+'><path d="M2 26c8-1 13-5 17-11 M19 15c-1-5 1-9 5-11 1 3 3 4 6 4-1 3 0 5 3 6-3 2-4 4-3 7-4-1-7 0-9 2-1-3-2-5-2-8z M19 15l10-4"/><path d="M33 23c3 0 5-2 5-4 2 0 4 1 4 3s-2 4-4 4" /><circle cx="40" cy="27.5" r="1.6"/><circle cx="36.5" cy="28.5" r="1.6"/><circle cx="38.5" cy="30.6" r="1.4"/></svg>'
};
var VINE = '<svg class="vine" viewBox="0 0 260 120" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">'+
  '<path d="M4 96c40-6 70-24 96-50 20-20 46-30 74-28 30 2 52 18 82 14"/>'+
  '<path d="M100 46c-6-14-2-28 10-36 2 8 8 12 16 12-2 8 0 14 8 18-8 4-10 10-8 18-10-4-18-2-24 4-2-6-2-10-2-16z"/><path d="M100 46l30-14 M112 34l-2-14 M118 40l14 4"/>'+
  '<path d="M186 20c-4 6-2 12 4 16 M190 36c8 2 12-2 12-8" opacity=".7"/><path d="M60 74c4 6 10 8 16 6 M66 78c-2 6 0 10 6 12" opacity=".7"/>'+
  '<g fill="currentColor" stroke="none" opacity=".85"><circle cx="150" cy="56" r="5"/><circle cx="161" cy="55" r="5"/><circle cx="144" cy="65" r="5"/><circle cx="155" cy="65" r="5"/><circle cx="166" cy="64" r="5"/><circle cx="150" cy="74" r="5"/><circle cx="161" cy="74" r="5"/><circle cx="155" cy="83" r="5"/></g>'+
  '<path d="M156 50c0-6 2-10 6-14"/></svg>';
var T_REGIONS = ["Alsace","Bourgogne","Beaujolais","Bordeaux","Champagne","Jura","Savoie","Loire","Rhône nord","Rhône sud","Provence","Languedoc","Roussillon","Sud-Ouest","Corse","Moselle","Rheingau","Pfalz","Wachau","Piémont","Toscane","Vénétie","Rioja","Ribera del Duero","Priorat","Douro","Napa Valley","Oregon","Mendoza","Barossa","Marlborough","Afrique du Sud"];
var T_GRAPES = ["Chardonnay","Pinot noir","Riesling","Gewurztraminer","Pinot gris","Sauvignon","Chenin","Syrah","Grenache","Mourvèdre","Merlot","Cabernet sauvignon","Cabernet franc","Gamay","Malbec","Viognier","Sylvaner","Muscat","Savagnin","Assemblage"];

function col(s){ return s == null ? "var(--muted)" : s >= 16 ? "var(--good)" : s >= 13 ? "var(--accent)" : s >= 10 ? "var(--warn)" : "var(--muted)"; }
function fmt(s){ return s == null || s === "" ? "–" : (Math.round(s * 10) / 10).toString().replace(".", ","); }
function lbl(s){ return s <= 1 ? "C’est Jeff qui a apporté la bouteille ?" : s < 8 ? "À oublier" : s < 11 ? "Bof" : s < 13 ? "Correct" : s < 15 ? "Bon" : s < 17 ? "Très bon" : s < 19 ? "Superbe" : "Légendaire"; }
function guessOf(d){ var g = d.guess || {}; return {cepages:g.cepages || (g.cepage ? [g.cepage] : []), region:g.region || "", chateau:g.chateau || ""}; }
function guessText(d){ var g = guessOf(d); return [g.cepages.join(", "), g.region, g.chateau].filter(Boolean).join(" · "); }
function title(d){ if (d.sessionId && !d.nom) return (d.sessionName || "Session")+" · bouteille "+d.bottleN; return d.nom || (d.mode === "aveugle" && !d.domName ? "Vin à l’aveugle" : d.famille || (T_TYPES[d.type] || {}).label || "Dégustation"); }
var T_BLIND = [["Vert pâle","#E6EAB2"],["Jaune paille","#E8CF6E"],["Doré","#DDB84A"],["Ambré","#B57B2C"],["Pêche","#F4B092"],["Saumon","#EE9779"],["Rubis","#9B1B30"],["Grenat","#7A1F2B"],["Tuilé","#8F3E2A"],["Brun","#5A3420"]];
function palette(d){ return !d.type ? T_BLIND : T_COLORS[d.type === "vin" ? "vin:" + d.famille : d.type] || T_COLORS["vin:Blanc"]; }
function hexOf(d){ return d.couleur ? d.couleur.split("|")[1] : (((T_TYPES[d.type] || {}).fams || []).filter(function(f){ return f[0] === d.famille; })[0] || [])[1] || "var(--panel-2)"; }
function years(cur){ var y0 = new Date().getFullYear() - 1, ys = []; for (var y = y0; y > y0 - 12; y--) ys.push(String(y)); if (cur && ys.indexOf(String(cur)) < 0) ys.push(String(cur)); return ys; }
function known(field){ var seen = {}; list().forEach(function(x){ var v = trim(x[field]); if (v) seen[v] = 1; }); return Object.keys(seen).sort(); }

/* Petits composants */
function pills(name, opts, val, multi){
  var vals = multi ? (val || []) : [val];
  return '<div class="pills'+(multi ? '' : ' one')+'">'+opts.map(function(o){
    return '<label><input type="checkbox" name="'+name+'" value="'+esc(o)+'"'+(vals.indexOf(o) >= 0 ? ' checked' : '')+'><span>'+esc(o)+'</span></label>';
  }).join("")+'</div>';
}
function field(label, inner, wide){ return '<label class="f'+(wide ? ' wide' : '')+'"><span>'+label+'</span>'+inner+'</label>'; }
function group(label, inner){ return '<div class="f wide"><span>'+label+'</span>'+inner+'</div>'; }
function input(name, val, attrs){ return '<input class="inp" name="'+name+'" value="'+esc(val == null ? "" : val)+'" '+(attrs || 'type="text"')+'>'; }
function text(name, val, ph){ return '<textarea class="inp" name="'+name+'" rows="2" placeholder="'+esc(ph || "")+'">'+esc(val || "")+'</textarea>'; }
function datalist(id, vals){ return '<datalist id="'+id+'">'+vals.map(function(v){ return '<option value="'+esc(v)+'">'; }).join("")+'</datalist>'; }
function top(t, sub, back){
  return '<header class="top">'+(back ? '<button class="ic" type="button" data-a="back" aria-label="Retour">‹</button>' : '')+
    '<div class="tt"><h1>'+esc(t)+'</h1>'+(sub ? '<small>'+esc(sub)+'</small>' : '')+'</div>'+(V.screen === "wiz" ? '<button class="ic" type="button" data-a="quit" aria-label="Quitter la saisie">✕</button>' : '')+'</header>';
}
function fams(obj){
  var out = {};
  Object.keys(obj || {}).forEach(function(k){
    var nk = T_OLD_FAMS[k] || k, c = obj[k], ci = c.i != null ? c.i : (c.p || 3) * 2, cur = out[nk];
    out[nk] = cur ? {sub:cur.sub.concat((c.sub || []).filter(function(x){ return cur.sub.indexOf(x) < 0; })), i:Math.max(cur.i, ci)} : {sub:(c.sub || []).slice(), i:ci};
  });
  return out;
}

/* ---------- Écrans ---------- */
var V = {screen:"home", back:[], d:null, step:0, id:null, q:"", type:"all", sort:"date", sheet:null, photo:null, adv:false};

function card(d, rank){
  var ph = d.photoData || d.photo;
  return '<button class="card" type="button" data-a="view" data-id="'+esc(d.id)+'"><span class="rk">'+(rank ? (rank <= 3 ? ["🥇","🥈","🥉"][rank - 1] : rank) : '')+'</span>'+
    '<span class="th" style="background:'+hexOf(d)+'">'+(ph ? '<img src="'+esc(ph)+'" alt="" loading="lazy" onerror="this.remove()">' : ICON[d.type] || ICON.vin)+'</span>'+
    '<span class="ct"><b>'+esc(title(d))+(d.millesime ? ' '+esc(d.millesime) : '')+'</b><small>'+esc(d.mode === "aveugle" && !d.domName ? (guessText(d) ? 'Pronostic : '+guessText(d) : 'Sans pronostic') : [d.domName, d.appellation || d.region].filter(Boolean).join(" · "))+'</small>'+
    '<small>'+(d.mode && d.mode !== "normal" ? '<em class="tag">'+MODES[d.mode].short+'</em> ' : '')+esc([(T_TYPES[d.type] || {}).label, d.famille, d.author, fdate(d.date)].filter(Boolean).join(" · "))+'</small></span>'+
    '<span class="sc" style="--s:'+col(d.score)+'">'+(d.score ? fmt(d.score)+'<small>/20</small>' : '<small>non noté</small>')+'</span></button>';
}
function syncLine(){
  if (!API) return '<p class="sync">Carnet sur ce téléphone.</p>';
  if (!S.code) return '<p class="sync">Carnet sur ce téléphone. <button class="link" type="button" data-go="settings">Rejoindre une cave partagée</button></p>';
  var n = S.queue.length;
  if (V.busy) return '<p class="sync">Synchronisation…</p>';
  if (V.err) return '<p class="sync err">⚠️ '+esc(V.err)+(n ? ' · '+n+' en attente' : '')+' <button class="link" type="button" data-a="sync">Réessayer</button></p>';
  if (n) return '<p class="sync">'+n+' dégustation'+(n > 1 ? 's' : '')+' en attente d’envoi</p>';
  if (!S.last) return '<p class="sync">Connexion…</p>';
  var d = new Date(S.last); return '<p class="sync">Synchronisé à '+p2(d.getHours())+':'+p2(d.getMinutes())+'</p>';
}
function home(){
  var all = list(), q = norm(V.q);
  var rows = all.filter(function(d){
    if (V.type !== "all" && d.type !== V.type) return false;
    if (!q) return true;
    return norm([d.nom, d.domName, d.famille, d.appellation, d.region, d.pays, d.parcelle, d.millesime, d.author, d.txt, (d.cepages || []).join(" "), guessText(d)].join(" ")).indexOf(q) >= 0;
  });
  rows.sort(V.sort === "score" ? function(a, b){ return (b.score || -1) - (a.score || -1); } : function(a, b){ return (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0); });
  var h = '<header class="top"><div class="tt"><span class="brand">'+ICON.leaf+'<span>Taste<i>vin</i></span></span><small>'+all.length+' dégustation'+(all.length > 1 ? 's' : '')+' au carnet</small></div></header>';
  h += '<span id="syncLine">'+syncLine()+'</span>';
  if (S.draft) h += '<button class="btn block" type="button" data-a="resume" style="margin-bottom:var(--s-s)">Reprendre la saisie en cours</button>';
  h += '<label class="search">'+ICON.search+'<input id="q" type="search" value="'+esc(V.q)+'" placeholder="Domaine, cuvée, cépage, millésime…" aria-label="Rechercher"></label>';
  h += '<div class="chips">'+[["all","Tout"],["vin","Vins"],["biere","Bières"],["spiritueux","Spiritueux"]].map(function(f){
    return '<button class="chip" type="button" data-a="type" data-v="'+f[0]+'" aria-pressed="'+(V.type === f[0])+'">'+f[1]+'</button>';
  }).join("")+'<button class="chip" type="button" data-a="sort" aria-pressed="false">'+(V.sort === "score" ? '↓ Meilleures notes' : '↓ Plus récentes')+'</button></div>';
  if (!all.length) return h + '<div class="empty-vine">'+VINE+'<p class="empty">Ton carnet est encore vierge.<br>Touche « Déguster » pour noter ton premier vin.</p></div>';
  if (!rows.length) return h + '<p class="empty">Aucune dégustation ne correspond.</p>';
  var last = "";
  h += '<div class="list">'+rows.map(function(d, k){
    var m = V.sort === "date" && d.date ? d.date.slice(0, 7) : "", sep = "";
    if (m && m !== last) { last = m; sep = '<p class="day">'+MOIS[parseInt(m.slice(5), 10) - 1].replace(".", "")+' '+m.slice(0, 4)+'</p>'; }
    return sep + card(d, V.sort === "score" ? k + 1 : 0);
  }).join("")+'</div>';
  return h;
}

/* Saisie en 7 écrans */
function newDraft(mode){ return {mode:mode || "normal", type:"", famille:"", aspect:[], aromes:{}, saveurs:{}, structure:{}, cepages:[], guess:{}, date:today(), author:S.me}; }
function collect(){
  var f = $("wf"); if (!f) return;
  var d = V.d, fd = new FormData(f), step = f.getAttribute("data-step");
  function g(k){ return trim(fd.get(k)); }
  if (fd.has("famille")) d.famille = g("famille") || d.famille;
  if (step === "details" || step === "rapide") {
    ["domName","nom","millesime","pays","region","appellation","parcelle","degre","elevage","infos"].forEach(function(k){ if (fd.has(k)) d[k] = g(k); });
    if (fd.has("autreAnnee") && g("autreAnnee")) d.millesime = g("autreAnnee");
    if (fd.has("cep_present")) d.cepages = fd.getAll("cepages");
    if (V.photo) { d.photoData = V.photo; V.photo = null; }
  }
  if (step === "rapide") { d.score = parseFloat(fd.get("score")) || null; d.author = g("author"); d.date = g("date") || d.date; d.txt = g("txt"); }
  else if (step === "prono") {
    var cs = fd.getAll("g_cepages"), extra = g("g_autre");
    if (extra) extra.split(/\s*[,;+]\s*/).forEach(function(c){ if (c && cs.indexOf(c) < 0) cs.push(c); });
    d.guess = {cepages:cs, region:g("g_region"), chateau:g("g_chateau")};
  }
  else if (step === "oeil") { d.couleur = g("couleur"); d.cpos = fd.get("cpos") ? parseInt(fd.get("cpos"), 10) : null; d.intensite = parseInt(fd.get("intensite"), 10) || 0; d.aspect = fd.getAll("aspect"); }
  else if (step === "structure") { var st = {}; T_STRUCT.forEach(function(s){ if (fd.has("st_" + s[0])) st[s[0]] = parseInt(fd.get("st_" + s[0]), 10) || 0; }); d.structure = st; }
  else if (step === "note") { d.score = parseFloat(fd.get("score")) || null; d.author = g("author"); d.date = g("date") || d.date; if (fd.has("lieu")) d.lieu = g("lieu"); d.accords = g("accords"); d.txt = g("txt"); }
  S.draft = d; save();
}
function hexRgb(h){ var n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function mix(pal, t){
  if (pal.length < 2) return pal[0][1];
  var x = Math.max(0, Math.min(1, t)) * (pal.length - 1), k = Math.min(pal.length - 2, Math.floor(x)), f = x - k, a = hexRgb(pal[k][1]), b = hexRgb(pal[k + 1][1]);
  return "#" + [0,1,2].map(function(j){ var v = Math.round(a[j] + (b[j] - a[j]) * f); return (v < 16 ? "0" : "") + v.toString(16); }).join("").toUpperCase();
}
function grad(pal){ return "linear-gradient(90deg," + pal.map(function(c, k){ return c[1] + " " + Math.round(k / (pal.length - 1) * 100) + "%"; }).join(",") + ")"; }
function glass(type, hex){
  var g = 'fill="rgba(127,127,127,.08)" stroke="var(--muted)" stroke-width="3"';
  if (type === "biere") return '<svg viewBox="0 0 200 300" aria-hidden="true"><path d="M52 26 L148 26 L136 276 L64 276 Z" '+g+'/><path id="liq" d="M56 70 L144 70 L134.6 271 L65.4 271 Z" fill="'+hex+'"/>'+
    '<path d="M54 34 L146 34 L144 74 Q120 82 100 74 Q80 66 56 74 Z" fill="#FFF6E2"/><circle cx="80" cy="52" r="7" fill="#fff"/><circle cx="112" cy="48" r="9" fill="#fff"/><path d="M70 90 L76 255" stroke="rgba(255,255,255,.35)" stroke-width="6" stroke-linecap="round"/></svg>';
  if (type === "spiritueux") return '<svg viewBox="0 0 200 300" aria-hidden="true"><path d="M46 110 L154 110 L146 276 L54 276 Z" '+g+'/><path id="liq" d="M49.5 190 L150.5 190 L145.6 262 L54.4 262 Z" fill="'+hex+'"/>'+
    '<rect x="70" y="150" width="34" height="30" rx="6" fill="rgba(255,255,255,.35)" transform="rotate(-12 87 165)"/><path d="M62 125 L66 250" stroke="rgba(255,255,255,.35)" stroke-width="6" stroke-linecap="round"/></svg>';
  return '<svg viewBox="0 0 200 300" aria-hidden="true"><path d="M58 18 L142 18 C152 80 154 120 146 152 C137 186 119 198 100 200 C81 198 63 186 54 152 C46 120 48 80 58 18 Z" '+g+'/>'+
    '<path id="liq" d="M51 108 C72 116 128 116 149 106 C152 124 151 140 146 153 C137 186 119 197 100 198 C81 197 63 186 54 153 C49 140 48 124 51 108 Z" fill="'+hex+'"/>'+
    '<path d="M70 40 C64 90 62 120 66 150" stroke="rgba(255,255,255,.4)" stroke-width="6" fill="none" stroke-linecap="round"/>'+
    '<rect x="96" y="200" width="8" height="70" fill="rgba(127,127,127,.12)" stroke="var(--muted)" stroke-width="2"/><ellipse cx="100" cy="276" rx="52" ry="9" fill="rgba(127,127,127,.12)" stroke="var(--muted)" stroke-width="2"/></svg>';
}
function colorSet(t, touched){
  var pal = palette(V.d), k = Math.round(t * (pal.length - 1)), hex = mix(pal, t);
  var liq = $("liq"); if (liq) liq.setAttribute("fill", hex);
  $("cg").value = Math.round(t * 1000);
  if (touched) { $("cv").value = pal[k][0] + "|" + hex; $("cp").value = Math.round(t * 1000); $("cn").textContent = pal[k][0]; }
  Array.prototype.forEach.call(document.querySelectorAll(".sw"), function(b, j){ b.setAttribute("aria-pressed", touched && j === k ? "true" : "false"); });
}
/* Note sur 20 : vierge tant qu’on n’a pas touché au curseur ou aux boutons */
function scoreHTML(s){
  var has = s != null && s !== "";
  return '<button type="button" class="sb" data-a="score" data-d="-0.5" aria-label="Baisser la note">−</button><span class="sv"><b>'+(has ? fmt(s) : '–')+'</b><small>/20</small><span>'+(has ? lbl(s) : 'Pas encore noté')+'</span></span>'+
    '<button type="button" class="sb" data-a="score" data-d="0.5" aria-label="Monter la note">+</button>';
}
function scoreSet(v){
  var o = $("so"), r = $("sr"), h = $("srv"); if (!o || !r) return;
  if (v == null) { h.value = ""; r.value = 10; r.classList.add("unset"); o.style.setProperty("--s", "var(--muted)"); o.innerHTML = scoreHTML(null); $("srx").hidden = true; return; }
  v = Math.max(1, Math.min(20, v)); r.value = v; h.value = v; r.classList.remove("unset"); o.style.setProperty("--s", col(v)); o.innerHTML = scoreHTML(v); $("srx").hidden = false;
}

function kindPicker(d, auto){
  var h = '<div class="types">'+Object.keys(T_TYPES).map(function(k){ var t = T_TYPES[k];
    return '<button type="button" class="type" data-a="kind" data-v="'+k+'" aria-pressed="'+(d.type === k)+'">'+ICON[k]+t.label+'</button>'; }).join("")+'</div>';
  if (d.type) h += '<span class="lbl">Famille'+(auto ? ' <small>· passe à la suite</small>' : '')+'</span><div class="fams">'+T_TYPES[d.type].fams.map(function(f){
    return '<label class="fam"><input type="radio" name="famille" value="'+esc(f[0])+'"'+(d.famille === f[0] ? ' checked' : '')+'><span><i style="background:'+f[1]+'"></i>'+esc(f[0])+'</span></label>'; }).join("")+'</div>';
  return h;
}
function photoRow(d){
  var ph = V.photo || d.photoData || d.photo;
  return '<div class="sec ph"><div class="pv" id="pv">'+(ph ? '<img src="'+esc(ph)+'" alt="Photo">' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3l2-2h6l2 2h3v12H4z M12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>')+'</div>'+
    '<label class="btn">Photo<input type="file" accept="image/*" capture="environment" data-photo hidden></label><label class="btn">Galerie<input type="file" accept="image/*" data-photo hidden></label></div>';
}
function identity(d){
  var vin = d.type !== "biere" && d.type !== "spiritueux";
  return '<div class="sec"><div class="grid">'+
    field(vin ? "Domaine" : "Producteur", input("domName", d.domName, 'type="text" list="dlDom" placeholder="'+(vin ? 'Ex. Domaine Weinbach' : 'Ex. Brasserie Météor')+'"'), true)+
    field("Cuvée / nom", input("nom", d.nom, 'type="text" list="dlNom" placeholder="Ex. Schlossberg"'), true)+
    group(vin ? "Millésime" : "Année", pills("millesime", years(d.millesime), d.millesime ? String(d.millesime) : ""))+
    '</div>'+datalist("dlDom", known("domName"))+datalist("dlNom", known("nom"))+'</div>';
}
function scoreBlock(d){
  var sc = d.score || null;
  return '<div class="score" id="so" style="--s:'+(sc ? col(sc) : 'var(--muted)')+'">'+scoreHTML(sc)+'</div>'+
    '<input class="big-range'+(sc ? '' : ' unset')+'" id="sr" type="range" min="1" max="20" step="0.5" value="'+(sc || 10)+'" aria-label="Note sur 20">'+
    '<input type="hidden" name="score" id="srv" value="'+(sc || "")+'">'+
    '<p class="sx"><button type="button" class="link" id="srx" data-a="noscore"'+(sc ? '' : ' hidden')+'>Effacer la note</button></p>'+
    '<div class="scale20" aria-hidden="true"><span>1</span><span>5</span><span>10</span><span>15</span><span>20</span></div>';
}
function step(id){
  var d = V.d, h = '';
  if (id === "rapide") {
    h += '<div class="sec">'+kindPicker(d, false)+'</div>'+photoRow(d)+identity(d);
    h += '<div class="sec"><span class="lbl">Note</span>'+scoreBlock(d)+'<div class="grid">'+
      field("Dégusté par", input("author", d.author || S.me, 'type="text" list="dlAut" placeholder="Ton prénom"'))+
      field("Date", input("date", d.date || today(), 'type="date"'))+
      field("Notes personnelles", text("txt", d.txt, "Ce qui t’a marqué, ce qu’a dit le vigneron…"), true)+
      '</div>'+datalist("dlAut", known("author"))+'</div>';
    return h;
  }
  if (id === "prono") {
    var gs = guessOf(d);
    h += '<p class="lead">Pas de bonne ou de mauvaise réponse : note ce que tu crois, vous comparerez ensemble.</p>';
    h += '<div class="sec"><span class="lbl">Cépage ou cépages</span>'+pills("g_cepages", T_GRAPES.concat(gs.cepages.filter(function(c){ return T_GRAPES.indexOf(c) < 0; })), gs.cepages, true)+
      '<div class="grid" style="margin-top:var(--s-s)">'+field("Autre cépage", input("g_autre", "", 'type="text" list="dlCep" placeholder="Ex. Petit manseng"'))+'</div>'+datalist("dlCep", T_GRAPES)+'</div>';
    h += '<div class="sec"><div class="grid">'+field("Région", input("g_region", gs.region, 'type="text" list="dlReg" placeholder="Ex. Bourgogne"'))+
      field("Château ou domaine", input("g_chateau", gs.chateau, 'type="text" list="dlDom" placeholder="Facultatif"'))+'</div>'+
      datalist("dlReg", known("region").concat(T_REGIONS).filter(function(v, k, a){ return a.indexOf(v) === k; }))+datalist("dlDom", known("domName"))+'</div>';
    return h;
  }
  var i = ["boisson","details","oeil","nez","bouche","structure","note"].indexOf(id);
  if (i === 0) {
    h += kindPicker(d, true);
    if (!d.type) h += '<p class="empty">Vin, bière ou spiritueux ?</p>';
  }
  else if (i === 1) {
    var vin = d.type === "vin";
    h += photoRow(d)+identity(d);
    h += '<details class="adv"'+(V.adv ? ' open' : '')+' data-adv><summary>Mode avancé : origine, cépages, parcelle, élevage…</summary><div class="sec"><div class="grid">'+
      field("Autre année", input("autreAnnee", "", 'type="number" inputmode="numeric" min="1900" max="2100" placeholder="Ex. 1998"'))+
      field("Pays", input("pays", d.pays, 'type="text" list="dlPays" placeholder="France"'))+
      field("Région", input("region", d.region, 'type="text" list="dlReg" placeholder="Alsace"'))+
      field(vin ? "Appellation" : "Style / origine", input("appellation", d.appellation, 'type="text" list="dlApp"'))+
      field("Parcelle / lieu-dit", input("parcelle", d.parcelle, 'type="text"'), true)+
      (vin ? '<input type="hidden" name="cep_present" value="1">'+group("Cépages", pills("cepages", T_GRAPES.concat((d.cepages || []).filter(function(c){ return T_GRAPES.indexOf(c) < 0; })), d.cepages, true)) : '')+
      field("Degré (%)", input("degre", d.degre, 'type="number" inputmode="decimal" step="0.1" min="0" max="80"'))+
      field("Élevage", input("elevage", d.elevage, 'type="text" placeholder="Foudre, barrique, 12 ans…"'))+
      field("Infos", text("infos", d.infos, "Sol, vinification, ce qu’a raconté le producteur…"), true)+
      '</div>'+datalist("dlPays", known("pays").concat(["France","Italie","Espagne","Allemagne","Portugal","Belgique","Écosse","Japon"]))+datalist("dlReg", known("region"))+datalist("dlApp", known("appellation"))+'</div></details>';
  }
  else if (i === 2) {
    var pal = palette(d), t = d.cpos != null && d.couleur ? d.cpos / 1000 : 0.5, hex = d.couleur ? d.couleur.split("|")[1] : mix(pal, t);
    h += '<div class="sec"><span class="lbl">Couleur</span><div class="glass">'+glass(d.type, hex)+'</div>'+
      '<p class="cname" id="cn">'+(d.couleur ? esc(d.couleur.split("|")[0]) : 'Glisse ou touche une pastille')+'</p>'+
      '<input type="range" class="grad" id="cg" min="0" max="1000" value="'+Math.round(t * 1000)+'" style="background:'+grad(pal)+'" aria-label="Couleur">'+
      '<input type="hidden" name="couleur" id="cv" value="'+esc(d.couleur || "")+'"><input type="hidden" name="cpos" id="cp" value="'+(d.cpos != null ? d.cpos : "")+'">'+
      '<div class="sws">'+pal.map(function(c, k){ return '<button type="button" class="sw" data-a="sw" data-i="'+k+'" style="background:'+c[1]+'" aria-label="'+esc(c[0])+'" aria-pressed="'+(!!d.couleur && d.couleur.split("|")[0] === c[0])+'"></button>'; }).join("")+'</div>'+
      '<label class="rng"><span>Intensité</span><input type="range" min="1" max="5" name="intensite" value="'+(d.intensite || 3)+'" data-pw><output>'+T_POWER[(d.intensite || 3) - 1]+'</output></label></div>';
    h += '<div class="sec"><span class="lbl">Aspect et texture</span>'+pills("aspect", T_ASPECT.base.concat(d.type ? T_ASPECT[d.type] || [] : ["Mousse fine","Bulles fines"]), d.aspect, true)+'</div>';
  }
  else if (i === 3 || i === 4) {
    var cur = fams(i === 3 ? d.aromes : d.saveurs);
    h += '<div class="fhead"><p>'+(i === 3 ? 'Quels arômes sens-tu ?' : 'Quelles saveurs en bouche ?')+' Touche une famille.</p><button type="button" class="ic" data-a="search" aria-label="Rechercher un arôme">'+ICON.search+'</button></div>';
    h += '<div class="flist">'+(i === 3 ? T_AROMES : T_SAVEURS).map(function(f){
      var c = cur[f[0]], v = c ? c.i : 0;
      return '<button type="button" class="frow'+(c ? ' on' : '')+'" data-a="fam" data-f="'+f[0]+'"><span class="fi">'+f[1]+'</span><span class="fn">'+esc(f[2])+(c && c.sub.length ? '<small>'+esc(c.sub.join(", "))+'</small>' : '')+'</span>'+
        '<span class="fb" aria-label="Intensité '+v+' sur 10"><b style="width:'+(v * 10)+'%"></b></span></button>';
    }).join("")+'</div>';
  }
  else if (i === 5) {
    h += '<div class="sec">'+T_STRUCT.filter(function(s){ return !s[4] || !d.type || s[4](d); }).map(function(s){
      var v = d.structure[s[0]] || 0;
      return '<label class="st"><span class="sl">'+s[1]+' <b>'+(v ? v + '/5' : '–')+'</b></span><i class="a">'+s[2]+'</i><input type="range" min="0" max="5" name="st_'+s[0]+'" value="'+v+'" data-st><i class="b">'+s[3]+'</i></label>';
    }).join("")+'</div>';
  }
  else {
    h += '<div class="sec">'+scoreBlock(d)+'<div class="grid">'+
      field("Dégusté par", input("author", d.author || S.me, 'type="text" list="dlAut" placeholder="Ton prénom"'))+
      (d.sessionId ? '' : field("Date", input("date", d.date || today(), 'type="date"'))+
        field("Lieu", input("lieu", d.lieu, 'type="text" list="dlLieu" placeholder="Au domaine, chez des amis…"'), true))+
      field("Accords", input("accords", d.accords, 'type="text" placeholder="Ex. munster, volaille"'), true)+
      field("Commentaire", text("txt", d.txt, "Ton avis en une phrase"), true)+
      '</div>'+datalist("dlAut", known("author"))+datalist("dlLieu", known("lieu"))+'</div>';
  }
  return h;
}
function wiz(){
  var i = V.step, d = V.d, st = stepsOf(d), last = st.length - 1, m = MODES[d.mode] || MODES.normal, lock = d.mode === "normal" && !d.type;
  var h = top(d.sessionId ? "Bouteille "+d.bottleN : d.id ? "Modifier" : m.label, (d.sessionId ? (d.sessionName || "Session")+" · " : "")+(st.length > 1 ? (i + 1)+'/'+st.length+' · '+st[i][1] : 'Un seul écran')+(d.type && d.mode !== "aveugle" ? ' · '+T_TYPES[d.type].label+(d.famille ? ' '+d.famille.toLowerCase() : '') : ''));
  if (st.length > 1) h += '<ol class="prog">'+st.map(function(s, k){
    return '<li><button type="button" data-a="go" data-i="'+k+'" class="'+(k === i ? 'on' : k < i ? 'done' : '')+'"'+(k > 0 && lock ? ' disabled' : '')+' aria-label="'+esc(s[1])+'"'+(k === i ? ' aria-current="step"' : '')+'><span>'+esc(s[1])+'</span></button></li>';
  }).join("")+'</ol>';
  h += '<form id="wf" data-step="'+st[i][0]+'" autocomplete="off">'+step(st[i][0])+
    '<div class="bar-nav">'+(i > 0 ? '<button type="button" class="btn" data-a="prev">‹ Retour</button>' : '<span></span>')+
    (i < last ? '<button type="button" class="btn pri" data-a="next">Suivant ›</button>' : '<button type="submit" class="btn pri">Enregistrer</button>')+'</div></form>';
  return h;
}
function modePick(){
  var h = top("Nouvelle dégustation", "Choisis ta façon de déguster", true);
  if (S.draft) h += '<button class="btn block" type="button" data-a="resume" style="margin-bottom:var(--s-s)">Reprendre la saisie en cours</button>';
  h += '<div class="modes">'+["rapide","normal","aveugle"].map(function(k){ var m = MODES[k];
    return '<button class="mode" type="button" data-a="mode" data-v="'+k+'"><span class="mode-ic" aria-hidden="true">'+MODE_IC[k]+'</span><span><b>'+m.label+'</b><small>'+m.desc+'</small></span></button>'; }).join("")+'</div>';
  return h;
}
var MODE_IC = {
  rapide:'<svg viewBox="0 0 32 32"><path d="M17 3 7 18h8l-2 11 12-17h-8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  normal:'<svg viewBox="0 0 32 32"><path d="M10 3h12c1 6 1 10-2 13-1.2 1.2-2.6 1.8-4 1.8s-2.8-.6-4-1.8C9 13 9 9 10 3zM16 18v9M11 29h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M9.6 9h12.8" stroke="currentColor" stroke-width="1.2" opacity=".5"/></svg>',
  aveugle:'<svg viewBox="0 0 32 32"><path d="M3 16c3.5-5 8-8 13-8s9.5 3 13 8c-3.5 5-8 8-13 8s-9.5-3-13-8z M5 27 27 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="16" cy="16" r="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
};
function famText(obj, lst){
  obj = fams(obj);
  return lst.filter(function(f){ return obj[f[0]]; }).map(function(f){ var c = obj[f[0]];
    return '<p><b>'+f[1]+' '+esc(f[2])+'</b> '+c.i+'/10'+(c.sub.length ? ' · '+esc(c.sub.join(", ")) : '')+'</p>'; }).join("");
}
function view(){
  var d = S.t[V.id];
  if (!d || d.deleted) { V.screen = "home"; V.back = []; return home(); }
  var ph = d.photoData || d.photo, c = d.couleur ? d.couleur.split("|") : null;
  var h = top(title(d) + (d.millesime ? " " + d.millesime : ""), [d.domName, (T_TYPES[d.type] || {}).label, d.famille].filter(Boolean).join(" · "), true);
  if (ph) h += '<div class="photo"><img src="'+esc(ph)+'" alt="Photo de la bouteille" onerror="this.parentNode.remove()"></div>';
  h += '<div class="hero" style="--s:'+col(d.score)+'"><div><b class="big">'+(d.score ? fmt(d.score)+'<small>/20</small>' : '<small>Pas encore noté</small>')+'</b><br><span class="muted">'+(d.score ? esc(lbl(d.score)) : '')+(d.author ? ' · '+esc(d.author) : '')+(d.date ? ' · '+fdate(d.date) : '')+'</span></div>'+
    '<div class="row"><button class="btn" type="button" data-a="edit">Modifier</button><button class="btn" type="button" data-a="again" title="Nouvelle dégustation du même vin">Re-déguster</button></div></div>';
  var kv = [["Producteur", d.domName], ["Cuvée", d.nom], [d.type === "vin" ? "Millésime" : "Année", d.millesime], ["Origine", [d.appellation, d.region, d.pays].filter(Boolean).join(", ")], ["Parcelle", d.parcelle],
    ["Cépages", (d.cepages || []).join(", ")], ["Degré", d.degre ? d.degre + " %" : ""], ["Élevage", d.elevage], ["Lieu", d.lieu], ["Infos", d.infos]];
  var ses = d.sessionId ? S.t[d.sessionId] : null;
  if (ses && ses.closed) {
    var rb = sBottles(ses.id).filter(function(x){ return x.n === d.bottleN; })[0];
    if (rb) { var pt = bottlePoints(d, rb);
      h += '<div class="sec"><span class="lbl">La réalité · '+pt.pts+' point'+(pt.pts > 1 ? 's' : '')+'</span><dl class="kv">'+[["Vin", bottleName(rb)], ["Cépages", (rb.cepages || []).join(", ")], ["Région", rb.region || rb.appellation]].filter(function(r){ return r[1]; }).map(function(r){
        return '<dt>'+r[0]+'</dt><dd>'+esc(r[1])+'</dd>'; }).join("")+'</dl></div>'; }
  }
  if (d.mode === "aveugle") {
    var gu = guessOf(d);
    h += '<div class="sec"><span class="lbl">Mes pronostics</span><dl class="kv">'+[["Cépages", gu.cepages.join(", ")], ["Région", gu.region], ["Château", gu.chateau]].map(function(r){
      return '<dt>'+r[0]+'</dt><dd>'+(r[1] ? esc(r[1]) : '<span class="muted">–</span>')+'</dd>'; }).join("")+'</dl></div>';
  }
  var kvs = kv.filter(function(r){ return r[1]; });
  if (kvs.length) h += '<div class="sec"><span class="lbl">Identité'+(d.mode && d.mode !== "normal" ? ' · '+MODES[d.mode].short.toLowerCase() : '')+'</span><dl class="kv">'+kvs.map(function(r){ return '<dt>'+r[0]+'</dt><dd>'+esc(r[1])+'</dd>'; }).join("")+'</dl></div>';
  h += '<div class="sec txt"><span class="lbl">L’œil</span>'+(c ? '<p><span class="swatch" style="background:'+c[1]+'"></span><b>'+esc(c[0])+'</b> · intensité '+T_POWER[(d.intensite || 3) - 1].toLowerCase()+'</p>' : '<p class="muted">–</p>')+((d.aspect || []).length ? '<p>'+esc(d.aspect.join(", "))+'</p>' : '')+'</div>';
  h += '<div class="sec txt"><span class="lbl">Le nez</span>'+(famText(d.aromes, T_AROMES.concat(W_FAM_ARR)) || '<p class="muted">–</p>')+'</div>';
  h += '<div class="sec txt"><span class="lbl">La bouche</span>'+(famText(d.saveurs, T_SAVEURS.concat(W_FAM_ARR))+wStructText(d) || '<p class="muted">–</p>')+'</div>';
  var st = T_STRUCT.filter(function(s){ return d.structure && d.structure[s[0]]; });
  if (st.length) h += '<div class="sec"><span class="lbl">Structure</span><div class="bars">'+st.map(function(s){ var v = d.structure[s[0]];
    return '<div><span>'+s[1]+'</span><i><b style="width:'+(v * 20)+'%"></b></i><em>'+v+'/5</em></div>'; }).join("")+'</div></div>';
  if (d.txt || d.accords) h += '<div class="sec txt"><span class="lbl">Avis</span>'+(d.txt ? '<p class="quote">« '+esc(d.txt)+' »</p>' : '')+(d.accords ? '<p><b>Accords</b> '+esc(d.accords)+'</p>' : '')+'</div>';
  h += '<div class="row"><button class="btn" type="button" data-a="del">Supprimer</button></div>';
  return h;
}
function stats(){
  var all = list(), scored = all.filter(function(d){ return d.score; });
  var avg = scored.length ? scored.reduce(function(s, d){ return s + d.score; }, 0) / scored.length : null;
  var h = top("Palmarès", "Tes meilleures dégustations");
  h += '<div class="kpis"><div class="kpi"><b>'+all.length+'</b><small>dégustations</small></div><div class="kpi"><b>'+fmt(avg)+'</b><small>note moyenne</small></div><div class="kpi"><b>'+known("domName").length+'</b><small>producteurs</small></div></div>';
  if (!all.length) return h + '<p class="empty">Note quelques bouteilles pour voir ton palmarès.</p>';
  var by = V.type;
  h += '<div class="chips">'+[["all","Tout"],["vin","Vins"],["biere","Bières"],["spiritueux","Spiritueux"]].map(function(f){
    return '<button class="chip" type="button" data-a="type" data-v="'+f[0]+'" aria-pressed="'+(by === f[0])+'">'+f[1]+'</button>'; }).join("")+'</div>';
  var rows = scored.filter(function(d){ return by === "all" || d.type === by; }).sort(function(a, b){ return b.score - a.score; });
  if (rows.length) h += '<span class="lbl">Top 10</span><div class="list" style="margin-bottom:var(--s-s)">'+rows.slice(0, 10).map(function(d, k){ return card(d, k + 1); }).join("")+'</div>';
  else h += '<p class="empty">Aucune note pour l’instant.</p>';
  var prod = {};
  rows.forEach(function(d){ if (!d.domName) return; var p = prod[d.domName] || (prod[d.domName] = {s:0, n:0}); p.s += d.score; p.n++; });
  var pl = Object.keys(prod).map(function(k){ return [k, prod[k].s / prod[k].n, prod[k].n]; }).sort(function(a, b){ return b[1] - a[1]; }).slice(0, 8);
  if (pl.length) h += '<div class="sec"><span class="lbl">Producteurs</span><ol class="rank">'+pl.map(function(p){ return '<li><span>'+esc(p[0])+' <small class="muted">'+p[2]+' vin'+(p[2] > 1 ? 's' : '')+'</small></span><b style="color:'+col(p[1])+'">'+fmt(p[1])+'</b></li>'; }).join("")+'</ol></div>';
  var blind = all.filter(function(d){ return d.mode === "aveugle"; }).sort(function(a, b){ return (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0); });
  if (blind.length) {
    var byDay = {};
    blind.forEach(function(d){ (byDay[d.date || ""] = byDay[d.date || ""] || []).push(d); });
    h += '<div class="sec"><span class="lbl">À l’aveugle · les pronostics</span>'+Object.keys(byDay).sort().reverse().map(function(day){
      return '<p class="day">'+(day ? fdate(day) : 'Sans date')+'</p><div class="guesses">'+byDay[day].map(function(d){ var g = guessOf(d);
        return '<button type="button" class="guess" data-a="view" data-id="'+esc(d.id)+'"><span class="gh"><b>'+esc(d.author || "–")+'</b><em>'+(d.score ? fmt(d.score)+'<small>/20</small>' : '<small>non noté</small>')+'</em></span>'+
          '<span class="gl"><i>Cépages</i>'+esc(g.cepages.join(", ") || "–")+'</span><span class="gl"><i>Région</i>'+esc(g.region || "–")+'</span><span class="gl"><i>Château</i>'+esc(g.chateau || "–")+'</span></button>'; }).join("")+'</div>';
    }).join("")+'</div>';
  }
  var ar = {};
  rows.forEach(function(d){ var f = fams(d.aromes); Object.keys(f).forEach(function(k){ f[k].sub.forEach(function(a){ ar[a] = (ar[a] || 0) + 1; }); }); });
  var al = Object.keys(ar).sort(function(a, b){ return ar[b] - ar[a]; }).slice(0, 10);
  if (al.length) h += '<div class="sec"><span class="lbl">Arômes les plus cités</span><ol class="rank">'+al.map(function(a){ return '<li><span>'+esc(a)+'</span><b>'+ar[a]+'</b></li>'; }).join("")+'</ol></div>';
  return h;
}
function settings(){
  var h = top("Réglages", "Profil, cave partagée, sauvegarde");
  h += '<form id="sf" class="sec"><div class="grid">'+field("Ton prénom", input("me", S.me, 'type="text" placeholder="Il signe tes dégustations"'))+
    (API ? field("Code de la cave partagée", input("code", S.code, 'type="text" autocomplete="off" placeholder="Pour partager le carnet"')) : '')+
    '</div><div class="row" style="margin-top:.5rem"><button class="btn pri" type="submit">Enregistrer</button></div></form>';
  h += '<span id="syncLine">'+syncLine()+'</span>';
  h += '<div class="sec"><span class="lbl">Sauvegarde</span><div class="row"><button class="btn" type="button" data-a="export">Exporter (JSON)</button><button class="btn" type="button" data-a="csv">Exporter (tableur CSV)</button>'+
    '<label class="btn">Importer<input type="file" accept="application/json,.json" data-import hidden></label></div>'+
    '<p class="muted" style="font-size:.8rem;margin:.5rem 0 0">L’import accepte aussi l’export de Vinlo (dégustations avancées).</p></div>';
  h += '<div class="sec"><span class="lbl">Organisateur</span>'+(isOrg()
    ? '<p style="margin-bottom:var(--s-xs)">Mode organisateur activé : tu peux créer des sessions et préparer les bouteilles.</p><button class="btn" type="button" data-a="orgoff">Désactiver</button>'
    : '<form id="orgf" class="theme-f"><input class="inp" name="pass" type="password" autocomplete="off" placeholder="Mot de passe organisateur" aria-label="Mot de passe organisateur"><button class="btn" type="submit">Activer</button></form>')+'</div>';
  h += '<p class="muted" style="font-size:.8rem">Tastevin garde tout sur ce téléphone, même hors ligne. Avec un code de cave, les dégustations sont partagées et sauvegardées sur le serveur.</p>';
  return h;
}
function welcome(){
  return '<div class="welcome">'+VINE+'<h1>Taste<i>vin</i></h1><p>Le carnet de dégustation : robe, nez, bouche, structure et note sur vingt. Vins, bières et spiritueux.</p>'+
    '<form id="wl" class="sec"><div class="grid">'+field("Ton prénom", input("me", S.me, 'type="text" required autocomplete="given-name"'), true)+
    (API ? field("Code de la cave partagée (facultatif)", input("code", "", 'type="text" autocomplete="off" placeholder="Donné par l’organisateur"'), true) : '')+
    '</div><div class="row" style="margin-top:.6rem"><button class="btn pri block" type="submit">Commencer</button></div></form></div>';
}
var SCREENS = {home:home, wiz:wiz, view:view, stats:stats, settings:settings, welcome:welcome, mode:modePick};
/* Mise à jour fine du DOM : compare l’ancien et le nouveau contenu nœud par nœud */
function morphHTML(el, html){ var t = document.createElement("template"); t.innerHTML = html; morphChildren(el, t.content); }
function morphChildren(from, to){
  var a = from.childNodes, b = to.childNodes, i;
  for (i = 0; i < b.length; i++) {
    var nb = b[i], na = a[i];
    if (!na) { from.appendChild(nb.cloneNode(true)); continue; }
    if (na.nodeType !== nb.nodeType || na.nodeName !== nb.nodeName || (na.nodeType === 1 && na.id !== nb.id)) { from.replaceChild(nb.cloneNode(true), na); continue; }
    if (na.nodeType !== 1) { if (na.nodeValue !== nb.nodeValue) na.nodeValue = nb.nodeValue; continue; }
    morphAttrs(na, nb); morphChildren(na, nb);
  }
  while (a.length > b.length) from.removeChild(from.lastChild);
}
function morphAttrs(x, y){
  var i, at;
  for (i = x.attributes.length - 1; i >= 0; i--) { at = x.attributes[i].name; if (!y.hasAttribute(at)) x.removeAttribute(at); }
  for (i = 0; i < y.attributes.length; i++) { at = y.attributes[i]; if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value); }
  if (x.nodeName === "INPUT") {
    if (x.type === "checkbox" || x.type === "radio") x.checked = y.hasAttribute("checked");
    else if (x !== document.activeElement && x.value !== (y.getAttribute("value") || "")) x.value = y.getAttribute("value") || "";
  }
  else if (x.nodeName === "TEXTAREA" && x !== document.activeElement && x.value !== y.textContent) x.value = y.textContent;
  else if (x.nodeName === "DETAILS") x.open = y.hasAttribute("open");
}
function render(){
  document.documentElement.classList.toggle("wiz", V.screen === "wiz" || V.screen === "welcome");
  document.documentElement.classList.toggle("in-wiz", V.screen === "wiz");
  /* L’Arène a son propre univers ; ses animations d’entrée ne jouent qu’à l’arrivée sur un écran */
  var key = V.screen + "|" + (V.sid || "") + "|" + (V.g ? V.g.step : "") + "|" + (V.rv ? V.rv.podium : "");
  document.documentElement.classList.toggle("arena", V.screen === "session" || V.screen === "play");
  document.documentElement.classList.toggle("still", key === V.lastKey);
  V.lastKey = key;
  var html = (SCREENS[V.screen] || home)();
  /* Même écran : on ne touche qu’à ce qui a changé (pas de saut, le défilement et la saisie restent) ; nouvel écran : on reconstruit */
  if (document.documentElement.classList.contains("still")) morphHTML($("app"), html); else $("app").innerHTML = html;
  if (V.screen === "session" && !document.documentElement.classList.contains("still")) countUp();
  Array.prototype.forEach.call(document.querySelectorAll("#nav [data-go]"), function(b){
    var g = b.getAttribute("data-go"), on = g === V.screen || (g === "home" && V.screen === "view") || (g === "sessions" && ["session","sedit","sbottle"].indexOf(V.screen) >= 0);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
}
function go(screen, keep){ V.back.push({screen:V.screen, id:V.id}); V.screen = screen; if (!keep) V.photo = null; render(); window.scrollTo(0, 0); }
function back(){ var p = V.back.pop() || {screen:"home"}; V.screen = p.screen; V.id = p.id; render(); window.scrollTo(0, 0); }
function editing(){ var a = document.activeElement; return !!(a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)); }

/* Navigation de la saisie */
function goStep(i){
  sheetClose(); collect();
  if (i > 0 && V.d.mode === "normal" && !V.d.type) { toast("Choisis d’abord le type de boisson"); return; }
  V.step = Math.max(0, Math.min(stepsOf(V.d).length - 1, i)); render(); window.scrollTo(0, 0);
}
function startWiz(d){ V.d = d; V.step = 0; V.photo = null; S.draft = d; save(); V.back = [{screen:V.screen === "wiz" ? "home" : V.screen, id:V.id}]; V.screen = "wiz"; render(); window.scrollTo(0, 0); }
function saveEntry(){
  collect();
  var d = V.d;
  if (!d.type && d.mode !== "aveugle") { V.step = 0; render(); toast("Choisis le type de boisson"); return; }
  if (!d.author) { toast("Indique qui déguste"); return; }
  if (!S.me) S.me = d.author;
  var old = d.id ? S.t[d.id] || {} : {}, e = JSON.parse(JSON.stringify(d));
  e.id = d.id || uid(); e.createdAt = old.createdAt || Date.now(); e.updatedAt = Date.now();
  if (!e.photoData && old.photo) e.photo = old.photo;
  S.draft = null; put(e);
  if (e.sessionId) { V.sid = e.sessionId; V.back = [{screen:"sessions"}]; V.screen = "session";
    var tot = sBottles(e.sessionId).length, dn = sBottles(e.sessionId).filter(function(b){ return myEntry(e.sessionId, b.n); }).length;
    render(); window.scrollTo(0, 0); toast("Bouteille "+e.bottleN+" enregistrée · "+dn+"/"+tot); return; }
  else { V.id = e.id; V.back = [{screen:"home"}]; V.screen = "view"; }
  render(); window.scrollTo(0, 0);
  toast(e.score ? "Enregistré : " + fmt(e.score) + "/20" : "Enregistré");
}

/* Fenêtre d’une famille d’arômes */
function famList(){ return sid() === "nez" ? T_AROMES : T_SAVEURS; }
function famDef(k){ return famList().filter(function(f){ return f[0] === k; })[0]; }
function sheetChips(){
  var sh = V.sheet, q = norm(sh.q);
  if (sh.all) {
    if (!q) return '<p class="muted" style="font-size:.85rem">Tape un arôme : café, citron, truffe…</p>';
    var hits = [];
    famList().forEach(function(f){ f[3].concat(T_MORE[f[0]] || []).forEach(function(a){ if (norm(a).indexOf(q) >= 0) hits.push([f, a]); }); });
    return hits.length ? '<div class="sh-chips">'+hits.slice(0, 30).map(function(x){ return '<button type="button" class="sh-chip" data-a="pick" data-f="'+x[0][0]+'" data-v="'+esc(x[1])+'">'+x[0][1]+' '+esc(x[1])+'</button>'; }).join("")+'</div>' : '<p class="muted">Aucun arôme trouvé.</p>';
  }
  var f = famDef(sh.fam), lst = q ? f[3].concat(T_MORE[f[0]] || []).filter(function(a){ return norm(a).indexOf(q) >= 0; }) : f[3].slice();
  sh.sub.forEach(function(a){ if (lst.indexOf(a) < 0 && (!q || norm(a).indexOf(q) >= 0)) lst.push(a); });
  var h = '<span class="lbl">'+(q ? 'Résultats' : 'Les plus courants')+'</span><div class="sh-chips">'+lst.map(function(a){
    return '<button type="button" class="sh-chip" data-a="sub" data-v="'+esc(a)+'" aria-pressed="'+(sh.sub.indexOf(a) >= 0)+'">'+esc(a)+'</button>'; }).join("")+'</div>';
  if (q && lst.map(norm).indexOf(q) < 0) h += '<button type="button" class="sh-add" data-a="sub" data-v="'+esc(trim(sh.q))+'">＋ Ajouter « '+esc(trim(sh.q))+' »</button>';
  return h;
}
function sheetOpen(fam, preset){
  var cur = fams(sid() === "nez" ? V.d.aromes : V.d.saveurs)[fam] || {sub:[], i:0};
  V.sheet = {fam:fam, i:cur.i, sub:cur.sub.slice(), q:""};
  if (preset && V.sheet.sub.indexOf(preset) < 0) { V.sheet.sub.push(preset); if (!V.sheet.i) V.sheet.i = 5; }
  sheetRender();
}
function sheetRender(){
  var sh = V.sheet, el = $("sheet"), f = sh.all ? null : famDef(sh.fam);
  if (!el) { el = document.createElement("div"); el.id = "sheet"; el.className = "sh-back"; document.body.appendChild(el); }
  el.innerHTML = '<div class="sh" role="dialog" aria-modal="true" aria-label="'+(f ? esc(f[2]) : 'Rechercher un arôme')+'"><div class="sh-h"><h2>'+(f ? f[1]+' '+esc(f[2]) : 'Rechercher un arôme')+'</h2>'+
    '<button type="button" class="sh-x" data-a="shclose" aria-label="Fermer sans enregistrer">✕</button></div>'+
    (f ? '<p class="sh-v" id="shv">Intensité : <b>'+sh.i+'/10</b></p><input type="range" id="shi" min="0" max="10" value="'+sh.i+'" aria-label="Intensité">'+
      '<div class="scale"><span>0</span><span>2</span><span>4</span><span>6</span><span>8</span><span>10</span></div>' : '')+
    '<label class="search">'+ICON.search+'<input id="shq" type="search" value="'+esc(sh.q)+'" placeholder="Rechercher un arôme…" autocomplete="off"></label>'+
    '<div id="shc">'+sheetChips()+'</div><div class="sh-f"><button type="button" class="btn" data-a="shclose">Annuler</button>'+(f ? '<button type="button" class="btn pri" data-a="shok">Valider</button>' : '')+'</div></div>';
  document.documentElement.classList.add("sh-open");
}
function sheetClose(){ var el = $("sheet"); if (el) el.remove(); V.sheet = null; document.documentElement.classList.remove("sh-open"); }
function sheetSave(){
  var sh = V.sheet, k = sid() === "nez" ? "aromes" : "saveurs", obj = fams(V.d[k]);
  if (sh.i > 0 || sh.sub.length) obj[sh.fam] = {sub:sh.sub, i:sh.i || 5}; else delete obj[sh.fam];
  V.d[k] = obj; S.draft = V.d; save(); sheetClose(); render();
}

/* Photo réduite avant stockage */
function resize(file){
  return new Promise(function(res, rej){
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function(){ var w = img.naturalWidth, h = img.naturalHeight, r = Math.min(1, 1000 / Math.max(w, h)), c = document.createElement("canvas");
      c.width = Math.round(w * r); c.height = Math.round(h * r); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.7)); };
    img.onerror = function(){ URL.revokeObjectURL(url); rej(new Error("image")); };
    img.src = url;
  });
}

/* ---------- Synchronisation ---------- */
function apiJson(r){
  return r.text().then(function(t){
    var j; try { j = JSON.parse(t); } catch(e) { throw new Error(/authori[sz]|autoris|accounts\.google/i.test(t) ? "auth" : "html"); }
    if (!j.ok) throw new Error(j.error || "erreur");
    return j;
  });
}
function errText(e){
  var m = e && e.message;
  if (m === "token") return "Code de cave refusé";
  if (m === "auth") return "Serveur pas encore autorisé (lancer « setup »)";
  if (m === "html") return "Le serveur répond mal (déploiement)";
  if (e instanceof TypeError) return navigator.onLine === false ? "Hors ligne : tout est gardé ici" : "Serveur injoignable";
  return "Erreur du serveur : " + (m || "inconnue");
}
function push(){
  return S.queue.slice().reduce(function(chain, id){
    return chain.then(function(){
      var item = S.t[id]; if (!item) { S.queue = S.queue.filter(function(q){ return q !== id; }); return; }
      var send = JSON.parse(JSON.stringify(item)), photo = send.photoData; delete send.photoData;
      return fetch(API, {method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"}, body:JSON.stringify({action:"upsert", token:S.code, item:send, photo:photo})}).then(apiJson).then(function(j){
        var cur = S.t[id];
        if (cur && photo && cur.photoData === photo && j.item.photo) { cur.photo = j.item.photo; delete cur.photoData; }
        if (cur && cur.updatedAt > item.updatedAt) return;
        S.t[id] = j.item; S.queue = S.queue.filter(function(q){ return q !== id; });
      }, function(e){ if (e && e.message === "bad request") { S.queue = S.queue.filter(function(q){ return q !== id; }); return; } throw e; });
    });
  }, Promise.resolve());
}
function pull(){
  return fetch(API + "?token=" + encodeURIComponent(S.code) + "&t=" + Date.now()).then(apiJson).then(function(j){
    (j.tastings || []).forEach(function(it){
      if (!it || !it.id || S.queue.indexOf(it.id) >= 0) return;
      var cur = S.t[it.id]; if (!cur || (it.updatedAt || 0) >= (cur.updatedAt || 0)) S.t[it.id] = it;
    });
  });
}
function sync(){
  var line = function(){ var el = $("syncLine"); if (el) el.innerHTML = syncLine(); };
  if (!API || !S.code || V.busy || navigator.onLine === false) { line(); return; }
  V.busy = true; line();
  var pe = null;
  push().catch(function(e){ pe = e; }).then(pull).then(function(){ if (pe) throw pe; S.last = Date.now(); V.err = ""; }, function(e){ V.err = errText(e); })
    .then(function(){ V.busy = false; save(); if (["home","stats","view","sessions","session"].indexOf(V.screen) >= 0 && !editing() && !V.sheet) render(); else line(); });
}
setInterval(function(){ if (document.visibilityState === "visible") sync(); }, 60000);
window.addEventListener("online", sync);
document.addEventListener("visibilitychange", function(){ if (document.visibilityState === "visible") sync(); });

/* ---------- Import / export ---------- */
function download(name, type, content){
  var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], {type:type})); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function toCsv(){
  var cols = [["date","Date"],["author","Dégustateur"],["type","Type"],["famille","Famille"],["domName","Producteur"],["nom","Cuvée"],["millesime","Millésime"],["appellation","Appellation"],["region","Région"],["pays","Pays"],["score","Note /20"],["txt","Commentaire"]];
  var q = function(v){ v = String(v == null ? "" : v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return "﻿" + cols.map(function(c){ return c[1]; }).join(";") + "\n" + list().map(function(d){ return cols.map(function(c){ return q(d[c[0]]); }).join(";"); }).join("\n");
}
function importJson(data){
  var src = data.t || data.pro || data.tastings || {}, n = 0;
  if (Array.isArray(src)) { var o = {}; src.forEach(function(x){ if (x && x.id) o[x.id] = x; }); src = o; }
  Object.keys(src).forEach(function(k){ var x = src[k]; if (!x || !x.type || x.deleted) return; if (!S.t[x.id] || (x.updatedAt || 0) > (S.t[x.id].updatedAt || 0)) { S.t[x.id] = x; if (S.queue.indexOf(x.id) < 0) S.queue.push(x.id); n++; } });
  save(); sync(); return n;
}

/* ---------- Sessions de dégustation à l’aveugle ----------
   L’organisateur crée une session et ses bouteilles numérotées (identité complète, cachée aux participants).
   Chaque participant déguste les bouteilles à l’aveugle et donne ses pronostics, voit ceux des autres
   et propose le thème commun. À la fin, l’organisateur clôt la session : pronostics et réalité sont
   comparés et le vainqueur est désigné. Tout passe par le carnet partagé (code de cave). */
var ORG_HASH = "51c43dbfb9381bbb4da4496f9776b3a3b6d3eb72feebdfe4fddfb28a36aa7cdd";
function items(kind){ return Object.keys(S.t).map(function(k){ return S.t[k]; }).filter(function(x){ return !x.deleted && (x.kind || "tasting") === kind; }); }
function sessions(){ return items("session").sort(function(a, b){ return (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0); }); }
function sBottles(sid){ return items("sbottle").filter(function(b){ return b.sessionId === sid; }).sort(function(a, b){ return a.n - b.n; }); }
function sEntries(sid){ return list().filter(function(d){ return d.sessionId === sid; }); }
function sThemes(sid){ return items("theme").filter(function(x){ return x.sessionId === sid; }); }
function same(a, b){ return norm(trim(a)) === norm(trim(b)); }
/* Note moyenne d’une bouteille pour l’ensemble des juges */
function bottleAvg(sid, n){
  var ns = sEntries(sid).filter(function(e){ return e.bottleN === n && e.score; });
  return ns.length ? {avg:ns.reduce(function(t, e){ return t + e.score; }, 0) / ns.length, n:ns.length} : null;
}
function avgText(a){ return a ? 'Moyenne '+fmt(a.avg)+'/20 · '+a.n+' juge'+(a.n > 1 ? 's' : '') : 'Pas encore de note'; }
/* Qui joue sur ce téléphone dans cette session : le prénom choisi dans la liste d’invités, sinon celui des Réglages */
function who(sid){ return (S.claims || {})[sid] || S.me; }
function guests(s){ return (s.guests || []).filter(function(g){ return trim(g); }); }
function sClaims(sid){ return items("claim").filter(function(c){ return c.sessionId === sid; }); }
function claimOf(sid, name){ return sClaims(sid).filter(function(c){ return same(c.name, name); })[0] || null; }
function needsPick(s){
  if (!guests(s).length || (isOrg() && (S.watch || {})[s.id])) return false;
  var mine = (S.claims || {})[s.id], c = mine && claimOf(s.id, mine);
  if (mine && (!c || c.dev === S.dev)) return false;   /* déjà choisi (ou pas encore synchronisé) */
  if (mine) { delete S.claims[s.id]; save(); }         /* pris entre-temps par un autre téléphone */
  return true;
}
function freeGuests(s){ return guests(s).filter(function(g){ var c = claimOf(s.id, g); return !c || c.dev === S.dev; }); }
function myEntry(sid, n){ return sEntries(sid).filter(function(d){ return d.bottleN === n && same(d.author, who(sid)); })[0] || null; }
function players(sid){
  var seen = {};
  sEntries(sid).concat(sThemes(sid)).forEach(function(x){ if (trim(x.author)) seen[norm(trim(x.author))] = trim(x.author); });
  return Object.keys(seen).map(function(k){ return seen[k]; }).sort();
}
function putItem(x){ x.updatedAt = Date.now(); x.createdAt = x.createdAt || Date.now(); put(x); }

/* Correspondance tolérante : accents, majuscules, fautes de frappe (bigrammes de Dice) */
function bigrams(t){ var out = []; for (var i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2)); return out; }
function dice(a, b){
  if (a === b) return 1; var x = bigrams(a), y = bigrams(b); if (!x.length || !y.length) return 0;
  var hit = 0, pool = y.slice(); x.forEach(function(g){ var k = pool.indexOf(g); if (k >= 0) { hit++; pool.splice(k, 1); } });
  return 2 * hit / (x.length + y.length);
}
function clean(t){ return norm(t).replace(/\b(domaine|chateau|maison|famille|cave|clos|du|de|des|la|le|les|et|d|l)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim(); }
function near(a, b){
  a = clean(a); b = clean(b); if (!a || !b) return false;
  return a === b || (a.length > 3 && b.indexOf(a) >= 0) || (b.length > 3 && a.indexOf(b) >= 0) || dice(a, b) >= 0.72;
}
var STOP = ["vins","vin","les","des","du","de","la","le","et","en","au","aux","dégustation","degustation","theme","thème"];
function themeNear(g, real){
  if (!trim(g) || !trim(real)) return false;
  if (near(g, real)) return true;
  var w = function(t){ return clean(t).split(" ").filter(function(x){ return x.length > 3 && STOP.indexOf(x) < 0; }); };
  var a = w(g), b = w(real);
  return a.some(function(x){ return b.some(function(y){ return near(x, y); }); });
}
/* Barème : 3 points par cépage trouvé (−1 par cépage faux, jamais en dessous de 0 sur la bouteille),
   2 points pour la région, 3 pour le château, 5 pour le thème. */
var PTS = {cep:3, cepBad:1, region:2, chateau:3, theme:5};
function bottlePoints(entry, b){
  var g = guessOf(entry), real = b.cepages || [], r = {cep:[], region:false, chateau:false, pts:0};
  g.cepages.forEach(function(c){ var ok = real.some(function(x){ return near(c, x); }); r.cep.push([c, ok]); r.pts += ok ? PTS.cep : -PTS.cepBad; });
  r.region = near(g.region, b.region) || near(g.region, b.appellation);
  r.chateau = near(g.chateau, b.domName);
  r.pts = Math.max(0, r.pts) + (r.region ? PTS.region : 0) + (r.chateau ? PTS.chateau : 0);
  return r;
}
function results(s){
  var bs = sBottles(s.id), score = {};
  players(s.id).concat(sClaims(s.id).map(function(c){ return c.name; })).forEach(function(p){ if (!score[norm(p)]) score[norm(p)] = {name:p, pts:0, bottles:{}, theme:null}; });
  sEntries(s.id).forEach(function(e){
    var b = bs.filter(function(x){ return x.n === e.bottleN; })[0], k = norm(trim(e.author)); if (!b || !score[k]) return;
    var r = bottlePoints(e, b); score[k].bottles[b.n] = r; score[k].pts += r.pts;
  });
  sThemes(s.id).forEach(function(t){ var k = norm(trim(t.author)); if (!score[k]) return; var ok = themeNear(t.theme, s.theme); score[k].theme = ok; if (ok) score[k].pts += PTS.theme; });
  var out = Object.keys(score).map(function(k){ return score[k]; }).sort(function(a, b){ return b.pts - a.pts || a.name.localeCompare(b.name); });
  out.forEach(function(r, k){ r.rank = k && out[k - 1].pts === r.pts ? out[k - 1].rank : k + 1; });   /* ex aequo : même rang */
  return out;
}

/* Écrans */
function bottleName(b){ return [b.domName, b.nom, b.millesime].filter(Boolean).join(" · ") || "Identité à compléter"; }
function sessionsScreen(){
  var h = top("Sessions", isOrg() ? "Mode organisateur" : "Dégustations à l’aveugle en groupe");
  if (!S.code) h += '<p class="sync">Pour jouer à plusieurs, tout le monde doit utiliser le même code de cave (Réglages).</p>';
  if (isOrg()) h += '<button class="btn pri block" type="button" data-a="snew" style="margin-bottom:var(--s-s)">Créer une session</button>';
  var ss = sessions();
  if (!ss.length) return h + '<p class="empty">Aucune session pour l’instant.'+(isOrg() ? '' : '<br>L’organisateur la crée, elle apparaîtra ici.')+'</p>';
  h += '<div class="list">'+ss.map(function(s){
    var n = sBottles(s.id).length, p = players(s.id).length;
    return '<button class="card" type="button" data-a="sopen" data-id="'+esc(s.id)+'"><span class="th sess"><b>'+n+'</b></span><span class="ct"><b>'+esc(s.name || "Session")+'</b>'+
      '<small>'+esc(fdate(s.date))+' · '+n+' bouteille'+(n > 1 ? 's' : '')+' · '+p+' participant'+(p > 1 ? 's' : '')+'</small></span>'+
      '<span class="state '+(s.closed ? 'done' : 'live')+'">'+(s.closed ? 'Terminée' : 'En cours')+'</span></button>';
  }).join("")+'</div>';
  return h;
}
function sessionScreen(){
  var s = S.t[V.sid]; if (!s || s.deleted) { V.screen = "sessions"; return sessionsScreen(); }
  var bs = sBottles(s.id), h = top(s.name || "Session", fdate(s.date)+' · '+(s.closed ? 'terminée' : 'en cours'), true);
  if (isOrg()) h += '<div class="row" style="margin-bottom:var(--s-s)"><button class="btn" type="button" data-a="sedit">Préparer les bouteilles</button>'+
    (s.closed ? '<button class="btn" type="button" data-a="sreopen">Rouvrir</button>' : '<button class="btn pri" type="button" data-a="sclose">Déclarer la fin</button>')+'</div>';
  if (bs.length && !s.closed) {
    var done = bs.filter(function(b){ return myEntry(s.id, b.n); }), next = bs.filter(function(b){ return !myEntry(s.id, b.n); })[0];
    h += '<div class="sec where"><span class="lbl">Où tu en es</span><p><b>'+done.length+'</b> bouteille'+(done.length > 1 ? 's' : '')+' dégustée'+(done.length > 1 ? 's' : '')+' sur <b>'+bs.length+'</b></p>'+
      '<span class="pbar" aria-hidden="true"><b style="width:'+Math.round(done.length / bs.length * 100)+'%"></b></span>'+
      (next ? '<button class="btn pri block" type="button" data-a="stile" data-n="'+next.n+'">Déguster la bouteille '+next.n+'</button>' : '<p class="muted">Tu as tout dégusté. Propose le thème commun plus bas.</p>')+'</div>';
  }
  if (s.closed) h += resultsBlock(s);
  if (!bs.length) h += '<p class="empty">L’organisateur n’a pas encore ajouté de bouteilles.</p>';
  else {
    h += '<span class="lbl">'+(s.closed ? 'Les bouteilles dévoilées' : 'Les bouteilles · touche pour déguster')+'</span><div class="tiles">'+bs.map(function(b){
      var me = myEntry(s.id, b.n), av = bottleAvg(s.id, b.n), ph = b.photoData || b.photo;
      return '<button class="tile'+(me ? ' done' : '')+'" type="button" data-a="stile" data-n="'+b.n+'">'+
        (s.closed && ph ? '<img src="'+esc(ph)+'" alt="" onerror="this.remove()">' : '')+'<span class="tn">'+b.n+'</span>'+
        '<span class="tt2">'+(s.closed ? esc(bottleName(b)) : 'Bouteille '+b.n)+'</span>'+
        '<span class="ts">'+[me ? 'Ta note : '+(me.score ? fmt(me.score)+'/20' : '–') : s.closed ? '' : 'À déguster'].filter(Boolean).join(' · ')+'</span>'+
        '<span class="ta">'+(av ? 'Moyenne <b>'+fmt(av.avg)+'</b> · '+av.n+' juge'+(av.n > 1 ? 's' : '') : 'Aucune note')+'</span></button>';
    }).join("")+'</div>';
  }
  /* Thème commun */
  var mine = sThemes(s.id).filter(function(t){ return same(t.author, who(s.id)); })[0];
  h += '<div class="sec"><span class="lbl">Le thème commun</span>'+(s.closed && s.theme ? '<p class="quote" style="margin-bottom:var(--s-xs)">C’était : « '+esc(s.theme)+' »</p>' : '')+
    (!s.closed ? '<form id="thf" class="theme-f"><input class="inp" name="theme" value="'+esc(mine ? mine.theme : "")+'" placeholder="Ex. Rieslings d’Alsace, vieux millésimes…" aria-label="Ton idée du thème"><button class="btn pri" type="submit">'+(mine ? 'Modifier' : 'Proposer')+'</button></form>' : '')+
    themeList(s)+'</div>';
  /* Pronostics de la tablée */
  var ent = sEntries(s.id);
  if (ent.length) h += '<div class="sec"><span class="lbl">Les pronostics de la tablée</span>'+bs.map(function(b){
    var es = ent.filter(function(e){ return e.bottleN === b.n; }); if (!es.length) return '';
    return '<p class="day">Bouteille '+b.n+(s.closed ? ' · '+esc(bottleName(b)) : '')+'</p><p class="muted avg">'+avgText(bottleAvg(s.id, b.n))+'</p><div class="guesses">'+es.map(function(e){ var g = guessOf(e);
      return '<div class="guess"><span class="gh"><b>'+esc(e.author || "–")+'</b><em>'+(e.score ? fmt(e.score)+'<small>/20</small>' : '')+'</em></span>'+
        '<span class="gl"><i>Cépages</i>'+esc(g.cepages.join(", ") || "–")+'</span><span class="gl"><i>Région</i>'+esc(g.region || "–")+'</span><span class="gl"><i>Château</i>'+esc(g.chateau || "–")+'</span></div>'; }).join("")+'</div>';
  }).join("")+'</div>';
  return h;
}
function themeList(s){
  var ts = sThemes(s.id); if (!ts.length) return '<p class="muted" style="font-size:var(--step--1)">Personne n’a encore proposé de thème.</p>';
  return '<ul class="themes">'+ts.map(function(t){ var ok = s.closed && themeNear(t.theme, s.theme);
    return '<li><b>'+esc(t.author)+'</b><span>'+esc(t.theme)+(ok ? ' <em class="hit">+'+PTS.theme+'</em>' : '')+'</span></li>'; }).join("")+'</ul>';
}
function resultsBlock(s){
  var rs = results(s), bs = sBottles(s.id); if (!rs.length) return '<p class="empty">Session terminée, sans participant.</p>';
  var h = '<div class="sec podium"><span class="lbl">Résultats</span>'+(rs[0].pts > 0 ? '<p class="winner"><span aria-hidden="true">🏆</span> '+esc(rs[0].name)+' l’emporte avec '+rs[0].pts+' point'+(rs[0].pts > 1 ? 's' : '')+'</p>' : '')+
    '<ol class="rank">'+rs.map(function(r, k){ return '<li><span>'+(k < 3 ? ["🥇","🥈","🥉"][k]+' ' : (k + 1)+'. ')+esc(r.name)+'</span><b>'+r.pts+' pt'+(r.pts > 1 ? 's' : '')+'</b></li>'; }).join("")+'</ol>'+
    '<details class="adv" style="margin:var(--s-s) 0 0"><summary>Le détail des points</summary>'+bs.map(function(b){
      var line = rs.filter(function(r){ return r.bottles[b.n]; }).map(function(r){ var x = r.bottles[b.n];
        return '<li><b>'+esc(r.name)+'</b><span>'+x.cep.map(function(c){ return '<i class="'+(c[1] ? 'ok' : 'ko')+'">'+esc(c[0])+'</i>'; }).join(" ")+
          (x.region ? ' <i class="ok">région</i>' : '')+(x.chateau ? ' <i class="ok">château</i>' : '')+'</span><em>'+x.pts+'</em></li>'; }).join("");
      return '<p class="day">Bouteille '+b.n+'</p><p class="muted" style="font-size:var(--step--1);margin-bottom:var(--s-2xs)">'+avgText(bottleAvg(s.id, b.n))+' · '+esc(bottleName(b))+((b.cepages || []).length ? ' · '+esc(b.cepages.join(", ")) : '')+(b.region ? ' · '+esc(b.region) : '')+'</p>'+(line ? '<ul class="pts">'+line+'</ul>' : '');
    }).join("")+'<p class="muted" style="font-size:var(--step--2);margin-top:var(--s-s)">Barème : '+PTS.cep+' pts par cépage trouvé (−'+PTS.cepBad+' par cépage faux), '+PTS.region+' pour la région, '+PTS.chateau+' pour le château, '+PTS.theme+' pour le thème.</p></details></div>';
  return h;
}
function sEditScreen(){
  var s = S.t[V.sid], bs = sBottles(s.id);
  var h = top("Préparer la session", "Visible seulement par l’organisateur", true);
  h += '<form id="sef" class="sec"><div class="grid">'+field("Nom de la session", input("name", s.name, 'type="text" required placeholder="Ex. Soirée Riesling"'), true)+
    field("Date", input("date", s.date || today(), 'type="date"'))+
    field("Thème réel (caché jusqu’à la fin)", input("theme", s.theme, 'type="text" placeholder="Ex. Grands crus d’Alsace"'), true)+
    field("Invités, un prénom par ligne", '<textarea class="inp" name="guests" rows="5" placeholder="Vivien&#10;Rémi&#10;Kevin">'+esc(guests(s).join("\n"))+'</textarea>', true)+
    field("Mot de passe de la session"+(s.lock ? " (déjà défini, laisser vide pour le garder)" : " (facultatif)"), input("spass", "", 'type="text" autocomplete="off" autocapitalize="characters" placeholder="'+(s.lock ? '••••' : 'Ex. 3MARR')+'"'), true)+
    (s.lock ? '<label class="f wide"><span><input type="checkbox" name="nolock" value="1"> Retirer le mot de passe</span></label>' : '')+
    '</div><div class="row" style="margin-top:var(--s-s)"><button class="btn pri" type="submit">Enregistrer</button></div></form>';
  h += '<span class="lbl">Les bouteilles</span><div class="list">'+bs.map(function(b){ var ph = b.photoData || b.photo;
    return '<button class="card" type="button" data-a="sbedit" data-id="'+esc(b.id)+'"><span class="th sess">'+(ph ? '<img src="'+esc(ph)+'" alt="" onerror="this.remove()">' : '<b>'+b.n+'</b>')+'</span>'+
      '<span class="ct"><b>Bouteille '+b.n+'</b><small>'+esc(bottleName(b))+'</small><small>'+esc([(b.cepages || []).join(", "), b.region].filter(Boolean).join(" · "))+'</small></span></button>'; }).join("")+'</div>';
  h += '<button class="btn block" type="button" data-a="sbadd" style="margin-top:var(--s-s)">Ajouter la bouteille '+(bs.length ? bs[bs.length - 1].n + 1 : 1)+'</button>';
  h += '<div class="sec danger"><span class="lbl">Supprimer la session</span><p class="muted">La session, ses bouteilles et les thèmes proposés disparaissent pour tout le monde. Les fiches des participants restent dans leur carnet.</p>'+
    '<button class="btn del" type="button" data-a="sdel">Supprimer la session</button></div>';
  return h;
}
function sBottleScreen(){
  var b = V.sb, vin = b.type !== "biere" && b.type !== "spiritueux";
  var h = top("Bouteille "+b.n, "Identité réelle, cachée aux participants", true);
  h += '<form id="sbf" data-step="sbottle" autocomplete="off"><div class="sec">'+kindPicker(b, false)+'</div>'+photoRow(b)+
    '<div class="sec"><div class="grid">'+
    field(vin ? "Château ou domaine" : "Producteur", input("domName", b.domName, 'type="text" list="dlDom"'), true)+
    field("Cuvée", input("nom", b.nom, 'type="text"'))+
    field("Millésime", input("millesime", b.millesime, 'type="number" inputmode="numeric" min="1900" max="2100"'))+
    field("Région", input("region", b.region, 'type="text" list="dlReg"'))+
    field("Appellation", input("appellation", b.appellation, 'type="text"'))+
    '<input type="hidden" name="cep_present" value="1">'+group("Cépages", pills("cepages", T_GRAPES.concat((b.cepages || []).filter(function(c){ return T_GRAPES.indexOf(c) < 0; })), b.cepages, true))+
    field("Autre cépage", input("autreCep", "", 'type="text" placeholder="Séparer par des virgules"'), true)+
    field("Notes", text("infos", b.infos, "Pour l’organisateur"), true)+
    '</div>'+datalist("dlDom", known("domName"))+datalist("dlReg", known("region").concat(T_REGIONS))+'</div>'+
    '<div class="bar-nav">'+(b.id ? '<button class="btn" type="button" data-a="sbdel">Retirer</button>' : '<span></span>')+'<button class="btn pri" type="submit">Enregistrer la bouteille</button></div></form>';
  return h;
}
SCREENS.sessions = sessionsScreen; SCREENS.session = sessionScreen; SCREENS.sedit = sEditScreen; SCREENS.sbottle = sBottleScreen;

function isOrg(){ return !!S.org; }
function sha(t){ return crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)).then(function(b){ return Array.prototype.map.call(new Uint8Array(b), function(x){ return (x < 16 ? "0" : "") + x.toString(16); }).join(""); }); }
function sbCollect(){
  var f = $("sbf"); if (!f) return; var fd = new FormData(f), b = V.sb;
  ["domName","nom","millesime","region","appellation","infos"].forEach(function(k){ if (fd.has(k)) b[k] = trim(fd.get(k)); });
  if (fd.has("cep_present")) b.cepages = fd.getAll("cepages");
}
function goSession(sid){ V.sid = sid; V.back = [{screen:"sessions"}]; V.screen = "session"; render(); window.scrollTo(0, 0); }

document.addEventListener("click", function(e){
  var b = e.target.closest("[data-a]"); if (!b) return;
  var a = b.getAttribute("data-a");
  if (a === "snew") { var s = {id:uid(), kind:"session", name:"", date:today(), theme:"", closed:false, owner:S.me}; putItem(s); V.sid = s.id; V.back = [{screen:"sessions"}]; V.screen = "sedit"; render(); window.scrollTo(0, 0); }
  else if (a === "sopen") goSession(b.getAttribute("data-id"));
  else if (a === "sedit") go("sedit");
  else if (a === "sbadd") { var bs = sBottles(V.sid); V.sb = {kind:"sbottle", sessionId:V.sid, n:bs.length ? bs[bs.length - 1].n + 1 : 1, type:"vin", cepages:[]}; V.photo = null; go("sbottle", true); }
  else if (a === "sbedit") { V.sb = JSON.parse(JSON.stringify(S.t[b.getAttribute("data-id")])); V.photo = null; go("sbottle", true); }
  else if (a === "sbdel") {
    if (!b.getAttribute("data-sure")) { b.setAttribute("data-sure", "1"); b.textContent = "Confirmer"; return; }
    var x = JSON.parse(JSON.stringify(S.t[V.sb.id])); x.deleted = true; delete x.photoData; putItem(x); back(); toast("Bouteille retirée");
  }
  else if (a === "sdel") {
    if (!b.getAttribute("data-sure")) { b.setAttribute("data-sure", "1"); b.textContent = "Confirmer la suppression"; return; }
    var sid = V.sid;
    Object.keys(S.t).forEach(function(k){ var it = S.t[k];
      if (!it || it.deleted || !(it.id === sid || (it.sessionId === sid && it.kind && it.kind !== "tasting"))) return;
      var z = JSON.parse(JSON.stringify(it)); z.deleted = true; delete z.photoData; putItem(z); });
    if (S.claims) delete S.claims[sid]; save();
    V.sid = null; V.screen = "sessions"; V.back = []; render(); window.scrollTo(0, 0); toast("Session supprimée");
  }
  else if (a === "sclose") {
    if (!b.getAttribute("data-sure")) { b.setAttribute("data-sure", "1"); b.textContent = "Confirmer la fin"; return; }
    var s1 = JSON.parse(JSON.stringify(S.t[V.sid])); s1.closed = true; s1.closedAt = Date.now(); putItem(s1); V.rv = null; render(); window.scrollTo(0, 0); setTimeout(confetti, 700);
  }
  else if (a === "sreopen") { var s2 = JSON.parse(JSON.stringify(S.t[V.sid])); s2.closed = false; putItem(s2); render(); }
  else if (a === "stile") {
    var s3 = S.t[V.sid], n = parseInt(b.getAttribute("data-n"), 10), me = myEntry(V.sid, n);
    if (me) { V.id = me.id; V.back = [{screen:"session"}]; V.screen = "view"; render(); window.scrollTo(0, 0); return; }
    if (s3.closed) { toast("Session terminée"); return; }
    if (!S.me) { toast("Indique ton prénom dans Réglages"); return; }
    var d = newDraft("aveugle"); d.sessionId = V.sid; d.bottleN = n; d.sessionName = s3.name; startWiz(d); V.back = [{screen:"session"}];
  }
  else if (a === "orgoff") { S.org = false; save(); render(); toast("Mode organisateur désactivé"); }
});
document.addEventListener("submit", function(e){
  var f = e.target, fd = new FormData(f);
  if (f.id === "sef") {
    e.preventDefault();
    var s = JSON.parse(JSON.stringify(S.t[V.sid])); s.name = trim(fd.get("name")); s.date = trim(fd.get("date")) || s.date; s.theme = trim(fd.get("theme"));
    var seen = {}; s.guests = String(fd.get("guests") || "").split(/[\n,;]+/).map(trim).filter(function(g){ var k = norm(g); if (!g || seen[k]) return false; seen[k] = 1; return true; });
    var pw = trim(fd.get("spass")).toUpperCase();
    var done = function(){ putItem(s); toast("Session enregistrée"); render(); };
    if (fd.get("nolock")) { delete s.lock; done(); }
    else if (pw) { if (!window.crypto || !crypto.subtle) { toast("Ouvre l’appli en https"); return; } sha("session:" + pw).then(function(h){ s.lock = h; done(); }); }
    else done();
  }
  else if (f.id === "sbf") {
    e.preventDefault();
    var b = V.sb;
    ["domName","nom","millesime","region","appellation","infos"].forEach(function(k){ b[k] = trim(fd.get(k)); });
    if (fd.has("famille")) b.famille = trim(fd.get("famille")) || b.famille;
    b.cepages = fd.getAll("cepages"); trim(fd.get("autreCep")).split(/\s*[,;+]\s*/).forEach(function(c){ if (c && b.cepages.indexOf(c) < 0) b.cepages.push(c); });
    if (V.photo) { b.photoData = V.photo; V.photo = null; }
    b.id = b.id || uid(); putItem(JSON.parse(JSON.stringify(b))); back(); toast("Bouteille "+b.n+" enregistrée");
  }
  else if (f.id === "thf") {
    e.preventDefault();
    var me = who(V.sid), tb = sBottles(V.sid);
    if (!me) { toast("Indique ton prénom dans Réglages"); return; }
    if (tb.some(function(x){ return !myEntry(V.sid, x.n); })) { toast("Déguste d’abord toutes les bouteilles"); return; }
    var id = "th-" + V.sid + "-" + norm(me).replace(/[^a-z0-9]+/g, "-");
    putItem({id:id, kind:"theme", sessionId:V.sid, author:me, theme:trim(fd.get("theme")), createdAt:(S.t[id] || {}).createdAt});
    render(); toast("Thème proposé");
  }
  else if (f.id === "slf") {
    e.preventDefault();
    var ls = S.t[V.sid]; if (!ls) return;
    if (!window.crypto || !crypto.subtle) { toast("Ouvre l’appli en https"); return; }
    sha("session:" + trim(fd.get("pass")).toUpperCase()).then(function(h){
      if (h === ls.lock) { S.unlocked = S.unlocked || {}; S.unlocked[V.sid] = true; save(); render(); window.scrollTo(0, 0); }
      else { toast("Mot de passe incorrect"); var inp = f.querySelector("input"); inp.value = ""; f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake"); }
    });
  }
  else if (f.id === "orgf") {
    e.preventDefault();
    if (!window.crypto || !crypto.subtle) { toast("Ouvre l’appli en https"); return; }
    sha(trim(fd.get("pass"))).then(function(h){ if (h === ORG_HASH) { S.org = true; save(); render(); toast("Mode organisateur activé"); } else toast("Mot de passe incorrect"); });
  }
}, true);
/* Pendant une session, les avis des autres arrivent vite */
setInterval(function(){ if (V.screen === "session" && document.visibilityState === "visible") sync(); }, 15000);

/* ==========================================================================
   L’Arène : la session vue comme un jeu. Lobby, dégustation en quiz, révélation.
   Ses écrans ont leur propre ambiance (classe « arena » sur <html>).
   ========================================================================== */
var AV_COL = ["#FF5C7A","#FFC24B","#4BE3A6","#8B7CFF","#4BC6FF","#FF8F4B","#E26BFF","#9BE34B"];
function avColor(name){ var h = 0; String(name || "").split("").forEach(function(c){ h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return AV_COL[h % AV_COL.length]; }
function initials(name){ return trim(name).split(/\s+/).map(function(w){ return w[0] || ""; }).join("").slice(0, 2).toUpperCase() || "?"; }
function avatar(name, cls){ return '<span class="av'+(cls ? ' '+cls : '')+'" style="--c:'+avColor(name)+'" title="'+esc(name)+'">'+esc(initials(name))+'</span>'; }
var FACES = ["😖","😕","😐","🙂","😋","🤩"];
function gcol(s){ return s == null ? "#8a7c86" : s >= 16 ? "#4BE3A6" : s >= 13 ? "#FFC24B" : s >= 10 ? "#FF8F4B" : "#FF5C7A"; }   /* couleurs de l’Arène */
function face(s){ return s == null ? "🤔" : FACES[Math.min(5, Math.max(0, Math.floor((s - 1) / 3.5)))]; }

/* Points d’implication pendant la partie (les vrais points tombent à la révélation) */
function xpOf(e){
  var g = guessOf(e), x = 20 + Object.keys(e.aromes || {}).length * 3 + Object.keys(e.saveurs || {}).length * 3 + (e.score ? 5 : 0);
  return x + Math.min(3, g.cepages.length) * 4 + (g.region ? 4 : 0) + (g.chateau ? 4 : 0);
}
function myXp(sid){
  var x = sEntries(sid).filter(function(e){ return same(e.author, who(sid)); }).reduce(function(t, e){ return t + xpOf(e); }, 0);
  return x + (sThemes(sid).some(function(t){ return same(t.author, who(sid)); }) ? 15 : 0);
}
function streak(sid){ var bs = sBottles(sid), k = 0; while (k < bs.length && myEntry(sid, bs[k].n)) k++; return k; }

function ring(done, total){
  var r = 52, c = 2 * Math.PI * r, f = total ? done / total : 0;
  return '<svg class="ring" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="'+r+'" class="ring-bg"/>'+
    '<circle cx="60" cy="60" r="'+r+'" class="ring-fg" style="--c:'+c.toFixed(1)+';--o:'+(c * (1 - f)).toFixed(1)+'"/></svg>';
}
function arTop(title, sub, extra){
  return '<header class="ar-top"><button class="ar-ic" type="button" data-a="arexit" aria-label="Quitter l’arène">✕</button>'+
    '<div class="ar-tt"><small>'+esc(sub)+'</small><h1>'+esc(title)+'</h1></div>'+(extra || '')+'</header>';
}

/* ---------- Lobby ---------- */
function arena(){
  var s = S.t[V.sid]; if (!s || s.deleted) { V.screen = "sessions"; return sessionsScreen(); }
  if (s.lock && !isOrg() && !(S.unlocked || {})[s.id]) return lockScreen(s);
  if (s.closed) return reveal(s);
  if (needsPick(s)) return pickScreen(s);
  var me = who(s.id);
  var bs = sBottles(s.id), done = bs.filter(function(b){ return myEntry(s.id, b.n); }), next = bs.filter(function(b){ return !myEntry(s.id, b.n); })[0];
  var ps = players(s.id); if (me && !ps.some(function(p){ return same(p, me); })) ps.unshift(me);
  guests(s).forEach(function(g){ if (claimOf(s.id, g) && !ps.some(function(p){ return same(p, g); })) ps.push(g); });
  var h = '<div class="ar">'+arTop(s.name || "Session", "Session à l’aveugle", '<span class="ar-live"><i></i>En direct</span>');
  h += '<section class="ar-hero pop" style="--i:0"><div class="ar-ring">'+ring(done.length, bs.length)+'<span><b data-count="'+done.length+'">'+done.length+'</b><small>/ '+bs.length+'</small></span></div>'+
    '<div class="ar-stats"><p class="ar-hello">'+(me ? 'À toi de jouer, '+esc(me)+' !' : 'Choisis ton prénom dans Réglages')+(S.claims && S.claims[s.id] ? ' <button type="button" class="ar-link" data-a="unclaim">Ce n’est pas moi</button>' : '')+'</p>'+
    '<div class="ar-badges"><span class="bdg xp">⚡ <b data-count="'+myXp(s.id)+'">'+myXp(s.id)+'</b> XP</span><span class="bdg fire">🔥 série <b>'+streak(s.id)+'</b></span></div></div></section>';
  if (ps.length) h += '<div class="ar-players pop" style="--i:1">'+ps.map(function(p){
    var n = sEntries(s.id).filter(function(e){ return same(e.author, p); }).length;
    return '<span class="pl">'+avatar(p)+'<small>'+esc(p)+'</small><em>'+n+'/'+bs.length+'</em></span>'; }).join("")+'</div>';
  if (!bs.length) h += '<p class="ar-empty pop" style="--i:2">L’organisateur prépare les bouteilles…</p>';
  else h += '<h2 class="ar-h pop" style="--i:2">Les bouteilles</h2><div class="ar-grid">'+bs.map(function(b, k){
    var me = myEntry(s.id, b.n), av = bottleAvg(s.id, b.n), isNext = next && next.n === b.n;
    return '<button type="button" class="lvl pop'+(me ? ' done' : '')+(isNext ? ' next' : '')+'" style="--i:'+(k + 3)+'" data-a="gplay" data-n="'+b.n+'">'+
      '<span class="lvl-n">'+b.n+'</span>'+(me ? '<span class="lvl-ok" aria-label="dégustée">✓</span>' : '')+
      '<span class="lvl-s">'+(me ? (me.score ? '<b>'+fmt(me.score)+'</b>/20' : 'Notée') : isNext ? 'À toi !' : 'À jouer')+'</span>'+
      '<span class="lvl-a">'+(av ? '★ '+fmt(av.avg)+' · '+av.n+' juge'+(av.n > 1 ? 's' : '') : 'Aucune note')+'</span></button>';
  }).join("")+'</div>';
  /* Thème commun */
  var mine = sThemes(s.id).filter(function(t){ return same(t.author, me); })[0], left = bs.length - done.length;
  h += '<section class="ar-card pop" style="--i:'+(bs.length + 3)+'"><h2 class="ar-h">🎯 Le thème commun <small>+15 XP</small></h2>'+
    (left > 0 || !bs.length ? '<p class="ar-lock">🔒 Tu pourras proposer le thème une fois toutes les bouteilles dégustées'+(bs.length ? ' (encore '+left+')' : '')+'.</p>' : '<form id="thf" class="ar-theme"><input name="theme" value="'+esc(mine ? mine.theme : "")+'" placeholder="Quel est le fil rouge ?" aria-label="Ton idée du thème" autocomplete="off"><button class="ar-btn sm" type="submit">'+(mine ? 'Changer' : 'Proposer')+'</button></form>')+
    (sThemes(s.id).length ? '<div class="ar-feed">'+sThemes(s.id).map(function(t){ return '<p class="bub">'+avatar(t.author, "sm")+'<span><b>'+esc(t.author)+'</b> '+esc(t.theme)+'</span></p>'; }).join("")+'</div>' : '')+'</section>';
  /* Fil de la tablée */
  var ent = sEntries(s.id).slice().sort(function(a, b){ return (b.updatedAt || 0) - (a.updatedAt || 0); });
  if (ent.length) h += '<section class="ar-card pop" style="--i:'+(bs.length + 4)+'"><h2 class="ar-h">💬 Ce que pense la tablée</h2><div class="ar-feed">'+ent.slice(0, 30).map(function(e){ var g = guessOf(e);
    return '<p class="bub">'+avatar(e.author, "sm")+'<span><b>'+esc(e.author)+'</b> <i class="tagb">B'+e.bottleN+'</i> '+esc([g.cepages.join(", "), g.region, g.chateau].filter(Boolean).join(" · ") || "pas de pronostic")+(e.score ? ' <em>'+fmt(e.score)+'/20</em>' : '')+'</span></p>'; }).join("")+'</div></section>';
  if (isOrg()) h += '<section class="ar-card org pop" style="--i:'+(bs.length + 5)+'"><h2 class="ar-h">🎩 Organisateur</h2>'+
    (guests(s).length ? '<div class="ar-guests">'+guests(s).map(function(g){ var c = claimOf(s.id, g);
      return '<span class="gst'+(c ? ' on' : '')+'">'+esc(g)+(c ? ' <button type="button" data-a="release" data-v="'+esc(g)+'" aria-label="Libérer '+esc(g)+'">✕</button>' : '')+'</span>'; }).join("")+'</div>' : '')+
    '<div class="ar-row">'+
    '<button class="ar-btn ghost" type="button" data-a="sedit">Préparer les bouteilles</button><button class="ar-btn gold" type="button" data-a="sclose">Lancer la révélation</button></div></section>';
  h += '<div class="ar-space"></div>';
  if (next) h += '<div class="ar-cta"><button class="ar-btn big pulse" type="button" data-a="gplay" data-n="'+next.n+'">▶ Jouer la bouteille '+next.n+'</button></div>';
  else if (bs.length) h += '<div class="ar-cta"><p class="ar-done">🏁 Toutes tes bouteilles sont jouées. Attends la révélation !</p></div>';
  return h + '</div>';
}

function lockScreen(s){
  return '<div class="ar">'+arTop(s.name || "Session", "Session privée")+'<section class="ar-gate pop"><span class="gate-ic">🔐</span><h2 class="q-t">Mot de passe</h2>'+
    '<p class="q-sub">Demande-le à l’organisateur.</p><form id="slf" class="ar-theme"><input name="pass" autocomplete="off" autocapitalize="characters" placeholder="Mot de passe" aria-label="Mot de passe de la session"><button class="ar-btn" type="submit">Entrer</button></form></section></div>';
}
function pickScreen(s){
  var free = freeGuests(s), taken = guests(s).length - free.length;
  return '<div class="ar">'+arTop(s.name || "Session", "Bienvenue")+'<section class="ar-gate pop"><span class="gate-ic">🍷</span><h2 class="q-t">Qui es-tu ?</h2>'+
    '<p class="q-sub">'+(free.length ? 'Choisis ton prénom. Il disparaît ensuite de la liste des autres.' : 'Tous les prénoms sont déjà pris : demande à l’organisateur.')+'</p>'+
    '<div class="pick">'+free.map(function(g, k){ return '<button type="button" class="pick-b pop" style="--i:'+(k + 1)+'" data-a="claim" data-v="'+esc(g)+'">'+avatar(g)+'<b>'+esc(g)+'</b></button>'; }).join("")+'</div>'+
    (taken ? '<p class="ar-lock">'+taken+' prénom'+(taken > 1 ? 's' : '')+' déjà pris</p>' : '')+
    (isOrg() ? '<button type="button" class="ar-btn ghost" data-a="orgwatch" style="margin-top:1rem">🎩 J’organise sans jouer</button>' : '')+'</section></div>';
}

/* ---------- La partie : une question par écran ---------- */
/* ---------- Lexique de dégustation, d’après la méthode systématique du WSET ----------
   Trois couches d’arômes : primaires (le raisin), secondaires (la vinification), tertiaires (le temps).
   Chaque famille dit comment la reconnaître et où on la rencontre ; certains descripteurs ont leur fiche. */
var W_LAYERS = [
  ["p","🍇","Primaires","Ce que donne le raisin lui-même : fruits, fleurs, herbes, épices."],
  ["s","🛢️","Secondaires","Ce qu’apporte la vinification : levures, fermentation malolactique, fût de chêne."],
  ["t","⏳","Tertiaires","Ce qu’apporte le temps : oxydation et vieillissement en bouteille."]
];
var W_CL = [
  {k:"w_floral", ic:"🌸", lb:"Floral", l:"p", d:["Acacia","Fleur d’oranger","Chèvrefeuille","Rose","Violette","Sureau","Tilleul","Lavande"],
    tip:"Un bouquet frais et parfumé, souvent perçu dès la première inspiration.", typ:"Gewurztraminer, Muscat, Viognier, Riesling"},
  {k:"w_vert", ic:"🍏", lb:"Fruits verts", l:"p", d:["Pomme verte","Pomme jaune","Poire","Groseille à maquereau","Raisin frais"],
    tip:"Croquant, acidulé, comme une pomme pas tout à fait mûre.", typ:"Chablis, Muscadet, Riesling jeune"},
  {k:"w_agrumes", ic:"🍋", lb:"Agrumes", l:"p", d:["Citron","Citron vert","Pamplemousse","Orange","Mandarine","Zeste"],
    tip:"Vif et zesté : il réveille le nez comme un zeste qu’on presse.", typ:"Sauvignon, Riesling, Albariño"},
  {k:"w_noyau", ic:"🍑", lb:"Fruits à noyau", l:"p", d:["Pêche blanche","Pêche jaune","Abricot","Nectarine"],
    tip:"Charnu et juteux : le signe d’un raisin bien mûr.", typ:"Viognier, Chenin, Riesling mûr"},
  {k:"w_tropical", ic:"🍍", lb:"Fruits exotiques", l:"p", d:["Ananas","Mangue","Fruit de la passion","Banane","Litchi","Melon"],
    tip:"Doux et opulent : maturité poussée ou climat chaud.", typ:"Gewurztraminer, Sauvignon de Nouvelle-Zélande, Chardonnay du Nouveau Monde"},
  {k:"w_rouges", ic:"🍒", lb:"Fruits rouges", l:"p", d:["Groseille","Framboise","Fraise","Cerise rouge","Canneberge"],
    tip:"Frais et acidulé : la signature des rouges légers.", typ:"Pinot noir, Gamay, Grenache"},
  {k:"w_noirs", ic:"🫐", lb:"Fruits noirs", l:"p", d:["Cassis","Mûre","Myrtille","Prune noire","Cerise noire"],
    tip:"Plus profond et plus sombre que les fruits rouges.", typ:"Cabernet sauvignon, Syrah, Malbec, Merlot"},
  {k:"w_cuits", ic:"🍯", lb:"Fruits secs et cuits", l:"p", d:["Figue","Pruneau","Raisin sec","Confiture","Fruits confits","Coing"],
    tip:"Comme une compote ou des fruits secs : raisins très mûrs ou passerillés.", typ:"Amarone, Porto, vendanges tardives"},
  {k:"w_herbace", ic:"🌿", lb:"Herbacé", l:"p", d:["Herbe coupée","Poivron vert","Feuille de tomate","Asperge","Bourgeon de cassis","Buis"],
    tip:"Vert et végétal, comme une pelouse fraîchement tondue.", typ:"Sauvignon, Cabernet franc"},
  {k:"w_herbes", ic:"🌱", lb:"Herbes aromatiques", l:"p", d:["Menthe","Eucalyptus","Fenouil","Thym","Garrigue","Thé"],
    tip:"Des herbes de cuisine ou du maquis : plus sec que l’herbacé.", typ:"Rouges du Sud, Cabernet d’Australie"},
  {k:"w_epices", ic:"🌶️", lb:"Épices du raisin", l:"p", d:["Poivre noir","Poivre blanc","Réglisse","Clou de girofle"],
    tip:"Piquant au nez, sans bois : le raisin lui-même est épicé.", typ:"Syrah, Grüner Veltliner, Gewurztraminer"},
  {k:"w_mineral", ic:"🪨", lb:"Minéral", l:"p", d:["Pierre à fusil","Silex","Pierre mouillée","Craie","Iodé","Laine mouillée"],
    tip:"Pas un goût de caillou : une impression de fraîcheur, de pierre après la pluie.", typ:"Chablis, Sancerre, Riesling"},
  {k:"w_levures", ic:"🍞", lb:"Levures", l:"s", d:["Brioche","Biscuit","Pain grillé","Mie de pain","Pâte à pain","Levure"],
    tip:"L’élevage sur lies : le vin repose sur ses levures mortes.", typ:"Champagne, crémants, Muscadet sur lie"},
  {k:"w_malo", ic:"🧈", lb:"Malolactique", l:"s", d:["Beurre","Crème","Yaourt","Fromage frais"],
    tip:"Une fermentation qui adoucit l’acidité et donne un côté lacté.", typ:"Chardonnay de Bourgogne et du Nouveau Monde"},
  {k:"w_bois", ic:"🪵", lb:"Fût de chêne", l:"s", d:["Vanille","Noix de coco","Clou de girofle","Muscade","Toasté","Fumé","Cèdre","Caramel","Chocolat","Café"],
    tip:"Vanille et coco : souvent chêne américain. Toasté et épices douces : chêne français.", typ:"Rioja, Bordeaux, Chardonnay boisé"},
  {k:"w_oxyd", ic:"🌰", lb:"Évolution oxydative", l:"t", d:["Amande","Noisette","Noix","Pâte d’amande","Caramel","Toffee"],
    tip:"Le vin a été au contact de l’air, volontairement ou non.", typ:"Vin jaune, Xérès, vieux Porto tawny"},
  {k:"w_fruitev", ic:"🍂", lb:"Fruit évolué", l:"t", d:["Abricot sec","Marmelade","Pomme cuite","Figue sèche","Pruneau"],
    tip:"Le fruit frais devient sec ou confit avec les années.", typ:"Vins de garde, liquoreux"},
  {k:"w_ageblanc", ic:"🛢️", lb:"Vieux blancs", l:"t", d:["Hydrocarbure","Miel","Cire","Foin","Champignon","Noisette grillée"],
    tip:"Avec la bouteille, le fruit s’efface au profit de notes plus complexes.", typ:"Riesling âgé, Chenin, Sémillon"},
  {k:"w_agerouge", ic:"🍄", lb:"Vieux rouges", l:"t", d:["Cuir","Sous-bois","Terre","Champignon","Tabac","Gibier","Feuilles mortes","Truffe"],
    tip:"Les grands rouges âgés évoluent vers la forêt et le cuir.", typ:"Bourgogne, Bordeaux, Barolo âgés"},
  {k:"w_defaut", ic:"⚠️", lb:"Défauts", l:"t", d:["Bouchonné","Vinaigre","Œuf pourri","Écurie","Pomme blette","Allumette"],
    tip:"Quand un défaut écrase le fruit, le vin a un problème.", typ:"N’importe quel vin, malheureusement"}
];
var W_HINT = {
  "Pierre à fusil":"Odeur de silex frotté ou d’allumette éteinte. Classique des Sauvignons de Pouilly-Fumé.",
  "Hydrocarbure":"L’odeur de « pétrole » d’un Riesling qui a vieilli (molécule TDN). Recherchée par les amateurs.",
  "Poivre noir":"La carte de visite de la Syrah, due à une molécule nommée rotundone.",
  "Cassis":"Typique du Cabernet sauvignon, surtout à Bordeaux.",
  "Litchi":"Le marqueur numéro un du Gewurztraminer.",
  "Rose":"Gewurztraminer, Muscat, Nebbiolo.",
  "Violette":"Souvent dans la Syrah, le Malbec et les Pinots noirs fins.",
  "Pamplemousse":"Fréquent dans le Sauvignon et le Riesling.",
  "Citron vert":"Signe d’un blanc vif de climat frais, comme le Riesling.",
  "Bourgeon de cassis":"Note verte et piquante, très typique du Sauvignon de Loire.",
  "Poivron vert":"Raisin un peu moins mûr : Cabernet franc ou Cabernet sauvignon.",
  "Herbe coupée":"Le Sauvignon jeune par excellence.",
  "Beurre":"Vient de la fermentation malolactique, typique des Chardonnays.",
  "Vanille":"Vient presque toujours du fût de chêne neuf.",
  "Noix de coco":"Indice d’un élevage en chêne américain.",
  "Brioche":"Élevage sur lies : Champagne et crémants qui ont vieilli.",
  "Pain grillé":"Fût bien chauffé ou long élevage sur lies.",
  "Miel":"Liquoreux ou vieux blancs : Chenin, Sauternes.",
  "Cire":"Note des Chenins de Loire qui ont quelques années.",
  "Cuir":"Un rouge qui a évolué en bouteille.",
  "Sous-bois":"Odeur de forêt humide : vieux Pinot noir, vieux Bordeaux.",
  "Truffe":"Le graal des vieux Pinots noirs et du Barolo.",
  "Fruit de la passion":"Typique du Sauvignon de Nouvelle-Zélande.",
  "Pêche blanche":"Viognier, Riesling, Chardonnay frais.",
  "Abricot":"Le Viognier de Condrieu en est l’emblème.",
  "Coing":"Signature des Chenins de Loire.",
  "Amande":"Évolution oxydative, ou noyau de cerise dans certains rouges italiens.",
  "Noix":"Le marqueur du vin jaune du Jura.",
  "Réglisse":"Rouges du Sud mûrs : Grenache, Syrah.",
  "Fraise":"Gamay du Beaujolais, Grenache, rosés.",
  "Framboise":"Pinot noir, Grenache.",
  "Bouchonné":"Odeur de carton mouillé ou de cave humide qui écrase tout. Le vin est à changer.",
  "Vinaigre":"Acidité volatile excessive : piqûre acétique.",
  "Écurie":"Brettanomyces, une levure : discrète, elle ajoute de la complexité ; forte, c’est un défaut.",
  "Œuf pourri":"Réduction : laisse le vin s’aérer, elle s’en va souvent.",
  "Iodé":"Embruns, coquille d’huître : Muscadet, Chablis, Albariño.",
  "Garrigue":"Thym, romarin, laurier : les rouges du Languedoc et de Provence.",
  "Eucalyptus":"Cabernets d’Australie, parfois de Bordeaux.",
  "Toasté":"Chêne bien chauffé à la fabrication du fût.",
  "Fumé":"Fût très toasté, ou Syrah du nord du Rhône.",
  "Tabac":"Rouges de garde : Bordeaux, Rioja.",
  "Champignon":"Évolution : le vin a de l’âge."
};
var W_STRUCT = [
  ["w_sucre","🍬","Sucre",["Sec","Demi-sec","Moelleux","Doux","Liquoreux"],"Le bout de la langue détecte le sucre. Un vin sec n’en laisse aucune impression, un liquoreux nappe la bouche."],
  ["w_acid","🍋","Acidité",["Faible","Moyenne−","Moyenne","Moyenne+","Élevée"],"Elle fait saliver : après avoir avalé, compte combien de temps ta bouche reste humide."],
  ["w_tanin","🫖","Tanins",["Faibles","Moyens−","Moyens","Moyens+","Élevés"],"Ils assèchent les gencives et le dessus de la langue, comme un thé noir trop infusé. Surtout dans les rouges."],
  ["w_alcool","🔥","Alcool",["Faible","Moyen","Élevé"],"Une chaleur dans la gorge. Au-delà de 14 %, elle se sent nettement."],
  ["w_corps","🥛","Corps",["Léger","Moyen−","Moyen","Moyen+","Ample"],"Le poids du vin en bouche, comme la différence entre lait écrémé et lait entier."],
  ["w_int","🎚️","Intensité des saveurs",["Légère","Moyenne−","Moyenne","Moyenne+","Prononcée"],"La force des arômes une fois le vin en bouche."],
  ["w_finale","⏱️","Finale",["Courte","Moyenne−","Moyenne","Moyenne+","Longue"],"Après avoir avalé ou craché, compte les secondes : moins de 5, c’est court ; plus de 15, c’est long."]
];
var W_NOSE_INT = ["Légère","Moyenne−","Moyenne","Moyenne+","Prononcée"];
var W_FAM_ARR = W_CL.map(function(c){ return [c.k, c.ic, c.lb, c.d]; });
function wFind(k){ return W_CL.filter(function(c){ return c.k === k; })[0] || null; }

/* Écrans du nez et de la bouche : couches, puis familles */
function wClusters(d, key){
  var g = V.g, layer = g.layer || "p", o = d[key] || {}, L = W_LAYERS.filter(function(x){ return x[0] === layer; })[0];
  var h = '<div class="layers" role="tablist">'+W_LAYERS.map(function(x){ var n = W_CL.filter(function(c){ return c.l === x[0] && o[c.k]; }).length;
    return '<button type="button" role="tab" class="ly'+(x[0] === layer ? ' on' : '')+'" data-a="glayer" data-v="'+x[0]+'" aria-selected="'+(x[0] === layer)+'"><span>'+x[1]+'</span>'+x[2]+(n ? '<i>'+n+'</i>' : '')+'</button>'; }).join("")+'</div>';
  h += '<p class="layer-tip">'+L[3]+'</p><div class="cl-grid">'+W_CL.filter(function(c){ return c.l === layer; }).map(function(c){ var s = o[c.k];
    return '<button type="button" class="cl'+(s ? ' on' : '')+'" data-a="gcl" data-k="'+key+'" data-f="'+c.k+'"><span class="cl-ic">'+c.ic+'</span><b>'+esc(c.lb)+'</b>'+
      '<small>'+(s && s.sub && s.sub.length ? esc(s.sub.join(", ")) : esc(c.d.slice(0, 3).join(", "))+'…')+'</small>'+(s ? '<i class="cl-ok">✓</i>' : '')+'</button>'; }).join("")+'</div>';
  var picked = W_CL.filter(function(c){ return o[c.k]; });
  if (picked.length) h += '<div class="picked">'+picked.map(function(c){ var s = o[c.k];
    return '<span>'+c.ic+' '+esc(c.lb)+(s.sub && s.sub.length ? ' · '+esc(s.sub.join(", ")) : '')+'</span>'; }).join("")+'</div>';
  return h;
}
/* Jauge : barres de hauteur croissante, extrêmes aux bords, valeur choisie en clair */
function gauge(levels, v, act, key){
  return '<div class="gauge" role="radiogroup">'+levels.map(function(x, k){
    return '<button type="button" role="radio" aria-checked="'+(v === k + 1)+'" aria-label="'+esc(x)+'" class="'+(v >= k + 1 ? 'fill' : '')+(v === k + 1 ? ' on' : '')+'" style="--h:'+((k + 1) / levels.length).toFixed(2)+'" data-a="'+act+'"'+(key ? ' data-k="'+key+'"' : '')+' data-v="'+(k + 1)+'"><i></i></button>'; }).join("")+'</div>'+
    '<div class="g-ends"><span>'+esc(levels[0])+'</span><span>'+esc(levels[levels.length - 1])+'</span></div>';
}
function wNose(d){
  var h = '<div class="seg-card"><div class="seg-hd"><span>👃</span><b>Intensité du nez</b><em class="g-val">'+(d.nezInt ? esc(W_NOSE_INT[d.nezInt - 1]) : '–')+'</em></div>'+gauge(W_NOSE_INT, d.nezInt || 0, "gnint")+'</div>';
  return h + wClusters(d, "aromes");
}
function wMouth(d){
  var nose = W_CL.filter(function(c){ return (d.aromes || {})[c.k]; }), h = '';
  if (nose.length) h += '<div class="echo"><span class="seg-lb">Retrouvé du nez ?</span><div class="echo-c">'+nose.map(function(c){ var on = !!(d.saveurs || {})[c.k];
    return '<button type="button" class="cg'+(on ? ' on' : '')+'" data-a="gcopy" data-f="'+c.k+'">'+c.ic+' '+esc(c.lb)+'</button>'; }).join("")+'</div></div>';
  return h + wClusters(d, "saveurs");
}
function wStructure(d){
  var st = d.structure || {}, tip = V.g.tip;
  return '<p class="q-sub">Une échelle par critère, comme sur une fiche du WSET. Touche « ? » pour apprendre à le sentir.</p>'+W_STRUCT.map(function(x){ var v = st[x[0]] || 0;
    return '<div class="seg-card"><div class="seg-hd"><span>'+x[1]+'</span><b>'+x[2]+'</b><em class="g-val">'+(v ? esc(x[3][v - 1]) : '–')+'</em><button type="button" class="tipb'+(tip === x[0] ? ' on' : '')+'" data-a="gtip" data-v="'+x[0]+'" aria-label="Comment sentir : '+esc(x[2])+'">?</button></div>'+
      (tip === x[0] ? '<p class="tipx">'+esc(x[4])+'</p>' : '')+gauge(x[3], v, "gst5", x[0])+'</div>';
  }).join("");
}
/* Pour la fiche : la structure WSET en mots */
function wStructText(d){
  var st = d.structure || {}, rows = W_STRUCT.filter(function(x){ return st[x[0]]; });
  return rows.length ? rows.map(function(x){ return '<p><b>'+x[1]+' '+esc(x[2])+'</b> '+esc(x[3][st[x[0]] - 1] || "")+'</p>'; }).join("") : '';
}

var G_STEPS = [
  ["couleur","Question 1","De quelle couleur est-il ?"],
  ["nez","Question 2","Qu’est-ce que tu sens ?"],
  ["bouche","Question 3","Qu’est-ce que tu goûtes ?"],
  ["structure","Question 4","Sa structure en bouche"],
  ["note","Question 5","Ta note"],
  ["cepages","Pronostic 1","Quel cépage ?"],
  ["region","Pronostic 2","Quelle région ?"],
  ["chateau","Pronostic 3","Quel château ?"]
];
function gStart(n){
  var me = myEntry(V.sid, n), s = S.t[V.sid];
  var d = me ? JSON.parse(JSON.stringify(me)) : {mode:"aveugle", sessionId:V.sid, bottleN:n, sessionName:s.name, author:who(V.sid), date:s.date || today(), aromes:{}, saveurs:{}, structure:{}, guess:{cepages:[], region:"", chateau:""}};
  d.guess = guessOf(d);
  V.g = {n:n, step:0, d:d, dir:"in", q:"", layer:"p", tip:""};
  V.screen = "play"; render(); window.scrollTo(0, 0);
}
function play(){
  var g = V.g, st = G_STEPS[g.step], d = g.d, last = g.step === G_STEPS.length - 1;
  var h = '<div class="ar ar-play">'+arTop("Bouteille "+g.n, (S.t[V.sid] || {}).name || "Session", '<span class="ar-step">'+(g.step + 1)+'/'+G_STEPS.length+'</span>');
  h += '<div class="ar-prog" aria-hidden="true">'+G_STEPS.map(function(x, k){ return '<i class="'+(k < g.step ? 'ok' : k === g.step ? 'on' : '')+'"></i>'; }).join("")+'</div>';
  h += '<section class="q'+(g.dir ? ' q-'+g.dir : '')+'"><p class="q-k">'+st[1]+'</p><h2 class="q-t">'+st[2]+'</h2>'+qBody(st[0], d)+'</section>';
  h += '<footer class="ar-foot"><button class="ar-btn ghost" type="button" data-a="gprev"'+(g.step ? '' : ' disabled')+' aria-label="Question précédente">←</button>'+
    '<button class="ar-btn big'+(last ? ' gold' : '')+'" type="button" data-a="gnext">'+(last ? 'Valider ma bouteille' : 'Continuer')+'</button></footer></div>';
  g.dir = "";
  return h;
}
function qBody(id, d){
  if (id === "couleur") {
    var c = d.couleur ? d.couleur.split("|") : null;
    return '<div class="q-glass"><div class="wave">'+glass(null, c ? c[1] : "#3a2430")+'</div><p class="q-pick">'+(c ? esc(c[0]) : 'Touche une teinte')+'</p></div>'+
      '<div class="sw-grid">'+T_BLIND.map(function(x, k){ return '<button type="button" class="swb'+(c && c[0] === x[0] ? ' on' : '')+'" style="--c:'+x[1]+'" data-a="gcol" data-i="'+k+'" aria-label="'+esc(x[0])+'"></button>'; }).join("")+'</div>';
  }
  if (id === "nez") return wNose(d);
  if (id === "bouche") return wMouth(d);
  if (id === "structure") return wStructure(d);
  if (id === "note") {
    var sc = d.score;
    return '<div class="q-score" style="--s:'+gcol(sc)+'"><span class="face" id="gface">'+face(sc)+'</span><b id="gsc">'+(sc ? fmt(sc) : '–')+'</b><small>/20</small></div>'+
      '<input class="q-range" id="grange" type="range" min="1" max="20" step="0.5" value="'+(sc || 10)+'" aria-label="Note sur 20">'+
      '<div class="q-pm"><button type="button" class="ar-btn ghost sm" data-a="gpm" data-d="-0.5">− ½</button><span id="glbl">'+(sc ? esc(lbl(sc)) : 'Fais glisser')+'</span><button type="button" class="ar-btn ghost sm" data-a="gpm" data-d="0.5">+ ½</button></div>';
  }
  if (id === "cepages") {
    var q = norm(V.g.q), sel = d.guess.cepages, pool = T_GRAPES.concat(sel.filter(function(c){ return T_GRAPES.indexOf(c) < 0; }));
    var shown = q ? pool.filter(function(c){ return norm(c).indexOf(q) >= 0; }) : pool;
    return '<p class="q-sub">Un ou plusieurs. Attention : un cépage faux coûte un point.</p>'+(sel.length ? '<div class="sel">'+sel.map(function(c){ return '<button type="button" class="selc" data-a="gcep" data-v="'+esc(c)+'">'+esc(c)+' ✕</button>'; }).join("")+'</div>' : '')+
      '<label class="q-search"><span aria-hidden="true">🔍</span><input id="gq" value="'+esc(V.g.q)+'" placeholder="Chercher ou ajouter un cépage" autocomplete="off"></label>'+
      '<div class="chips-g">'+shown.map(function(c){ return '<button type="button" class="cg'+(sel.indexOf(c) >= 0 ? ' on' : '')+'" data-a="gcep" data-v="'+esc(c)+'">🍇 '+esc(c)+'</button>'; }).join("")+
      (q && !shown.some(function(c){ return norm(c) === q; }) ? '<button type="button" class="cg add" data-a="gcep" data-v="'+esc(trim(V.g.q))+'">＋ '+esc(trim(V.g.q))+'</button>' : '')+'</div>';
  }
  if (id === "region") {
    var r = d.guess.region, q2 = norm(V.g.q), regs = T_REGIONS.filter(function(x){ return !q2 || norm(x).indexOf(q2) >= 0; });
    return '<label class="q-search"><span aria-hidden="true">🗺️</span><input id="gq" value="'+esc(V.g.q || "")+'" placeholder="'+(r ? esc(r) : 'Chercher une région')+'" autocomplete="off"></label>'+
      '<div class="chips-g">'+regs.map(function(x){ return '<button type="button" class="cg'+(same(x, r) ? ' on' : '')+'" data-a="greg" data-v="'+esc(x)+'">'+esc(x)+'</button>'; }).join("")+
      (q2 && !regs.some(function(x){ return norm(x) === q2; }) ? '<button type="button" class="cg add" data-a="greg" data-v="'+esc(trim(V.g.q))+'">＋ '+esc(trim(V.g.q))+'</button>' : '')+'</div>';
  }
  var sug = known("domName").slice(0, 12);
  return '<p class="q-sub">Facultatif, mais ça rapporte gros : 3 points.</p><label class="q-search"><span aria-hidden="true">🏰</span><input id="gchat" value="'+esc(d.guess.chateau)+'" placeholder="Château ou domaine" autocomplete="off"></label>'+
    '<button type="button" class="noidea'+(V.g.noidea && !trim(d.guess.chateau) ? ' on' : '')+'" data-a="gnoidea">🤷 Honnêtement, j’en ai aucune idée</button>'+
    (sug.length ? '<div class="chips-g">'+sug.map(function(x){ return '<button type="button" class="cg'+(same(x, d.guess.chateau) ? ' on' : '')+'" data-a="gchat" data-v="'+esc(x)+'">'+esc(x)+'</button>'; }).join("")+'</div>' : '');
}
/* Fenêtre des sous-catégories (nez, bouche) */
function gSubsSummary(o, lst){
  var parts = lst.filter(function(f){ return o && o[f[0]] && o[f[0]].sub && o[f[0]].sub.length; }).map(function(f){ return f[1]+' '+o[f[0]].sub.join(", "); });
  return parts.length ? '<p class="q-subs">'+esc(parts.join(" · "))+'</p>' : '';
}
function gSubOpen(key, f){
  var c = wFind(f), lst = key === "aromes" ? T_AROMES : T_SAVEURS, old = lst.filter(function(x){ return x[0] === f; })[0];
  var fam = c ? [c.k, c.ic, c.lb, c.d] : old, cur = (V.g.d[key] || {})[f] || {sub:[], i:6};
  V.gs = {key:key, f:f, fam:fam, c:c, sub:(cur.sub || []).slice(), i:cur.i != null ? cur.i : 6, q:"", last:""};
  gSubRender();
}
function gSubRender(){
  var sh = V.gs, fam = sh.fam, c = sh.c, q = norm(sh.q), extra = (T_MORE[fam[0]] || []);
  var all = fam[3].concat(extra), lst = q ? all.filter(function(a){ return norm(a).indexOf(q) >= 0; }) : fam[3].slice();
  sh.sub.forEach(function(a){ if (lst.indexOf(a) < 0) lst.push(a); });
  var lv = sh.i <= 4 ? 1 : sh.i <= 7 ? 2 : 3, hint = sh.last && W_HINT[sh.last];
  var el = $("gsheet"); if (!el) { el = document.createElement("div"); el.id = "gsheet"; el.className = "gs-back"; document.body.appendChild(el); }
  var gsNew = !el.firstChild;
  var gsHtml = '<div class="gs" role="dialog" aria-modal="true" aria-label="'+esc(fam[2])+'"><div class="gs-h"><span class="gs-ic">'+fam[1]+'</span><b>'+esc(fam[2])+'</b>'+
    (c ? '<em class="gs-ly">'+W_LAYERS.filter(function(x){ return x[0] === c.l; })[0][2]+'</em>' : '')+'<button type="button" class="ar-ic" data-a="gsubno" aria-label="Fermer">✕</button></div>'+
    (c ? '<div class="learn"><p>💡 '+esc(c.tip)+'</p><p class="typ"><span>On le trouve dans</span> '+esc(c.typ)+'</p></div>' : '')+
    '<span class="seg-lb">Intensité</span><div class="seg s3 gs-seg">'+["Discret","Moyen","Marqué"].map(function(x, k){ return '<button type="button" class="'+(lv === k + 1 ? 'on' : '')+'" data-a="gsi3" data-v="'+[3, 6, 9][k]+'">'+x+'</button>'; }).join("")+'</div>'+
    '<span class="seg-lb">Ce que tu reconnais</span><div class="chips-g gs-c">'+lst.map(function(a){ return '<button type="button" class="cg'+(sh.sub.indexOf(a) >= 0 ? ' on' : '')+(W_HINT[a] ? ' has-h' : '')+'" data-a="gsub" data-v="'+esc(a)+'">'+esc(a)+'</button>'; }).join("")+
    (q && !all.some(function(a){ return norm(a) === q; }) ? '<button type="button" class="cg add" data-a="gsub" data-v="'+esc(trim(sh.q))+'">＋ '+esc(trim(sh.q))+'</button>' : '')+'</div>'+
    (hint ? '<p class="hint"><b>🔎 '+esc(sh.last)+'</b> '+esc(hint)+'</p>' : '<p class="hint dim">Touche un arôme marqué d’un point pour apprendre à le reconnaître.</p>')+
    '<label class="q-search"><span aria-hidden="true">🔍</span><input id="gsq" value="'+esc(sh.q)+'" placeholder="Autre arôme ?" autocomplete="off"></label>'+
    '<div class="gs-f"><button type="button" class="ar-btn ghost" data-a="gsubno">Annuler</button><button type="button" class="ar-btn" data-a="gsubok">Valider</button></div></div>';
  if (gsNew) el.innerHTML = gsHtml; else morphHTML(el, gsHtml);
  var qi = $("gsq"); if (qi && sh.q) { qi.focus(); qi.setSelectionRange(sh.q.length, sh.q.length); }
}
function gSubClose(){ var el = $("gsheet"); if (el) el.remove(); V.gs = null; }

function gStep(k){
  var g = V.g; if (!g) return; gSubClose();
  g.dir = k > g.step ? "in" : "back"; g.step = Math.max(0, Math.min(G_STEPS.length - 1, k)); g.q = "";
  render(); window.scrollTo(0, 0);
}
function gFinish(){
  var d = V.g.d, ch = $("gchat"); if (ch) d.guess.chateau = trim(ch.value);
  if (!who(V.sid)) { toast("Indique ton prénom dans Réglages"); return; }
  d.author = d.author || who(V.sid);
  var old = d.id ? S.t[d.id] || {} : {};
  d.id = d.id || uid(); d.createdAt = old.createdAt || Date.now(); d.updatedAt = Date.now();
  put(JSON.parse(JSON.stringify(d)));
  var gain = xpOf(d), n = V.g.n;
  V.g = null; V.screen = "session"; render(); window.scrollTo(0, 0);
  celebrate("Bouteille "+n+" dégustée !", "+"+gain+" XP");
}

/* ---------- Révélation ---------- */
function reveal(s){
  var bs = sBottles(s.id), rs = results(s), rv = V.rv && V.rv.sid === s.id ? V.rv : (V.rv = {sid:s.id, open:{}, podium:true});
  var all = bs.length && bs.every(function(b){ return rv.open[b.n]; });
  var h = '<div class="ar ar-rv">'+arTop(s.name || "Session", "La révélation", '<span class="ar-live off">Terminée</span>');
  if (!rv.podium) {
    h += '<p class="rv-lead pop" style="--i:0">Touche chaque bouteille pour la retourner.</p><div class="rv-grid">'+bs.map(function(b, k){
      var ph = b.photoData || b.photo, av = bottleAvg(s.id, b.n);
      var line = rs.filter(function(r){ return r.bottles[b.n]; }).sort(function(a, z){ return z.bottles[b.n].pts - a.bottles[b.n].pts; }).map(function(r){
        return '<li>'+avatar(r.name, "sm")+'<span>'+esc(r.name)+'</span><b>+'+r.bottles[b.n].pts+'</b></li>'; }).join("");
      return '<button type="button" class="flip pop'+(rv.open[b.n] ? ' open' : '')+'" style="--i:'+(k + 1)+'" data-a="rflip" data-n="'+b.n+'"><span class="fl-in">'+
        '<span class="fl-front"><b>'+b.n+'</b><small>Touche pour révéler</small></span>'+
        '<span class="fl-back">'+(ph ? '<img src="'+esc(ph)+'" alt="" onerror="this.remove()">' : '')+'<span class="fl-txt"><small>Bouteille '+b.n+'</small><b>'+esc(bottleName(b))+'</b>'+
        '<i>'+esc([(b.cepages || []).join(", "), b.region].filter(Boolean).join(" · "))+'</i>'+(av ? '<em>★ '+fmt(av.avg)+'/20</em>' : '')+'</span>'+(line ? '<ul class="fl-pts">'+line+'</ul>' : '')+'</span></span></button>';
    }).join("")+'</div>';
    h += '<div class="ar-space"></div><div class="ar-cta">'+(all ? '<button class="ar-btn big gold pulse" type="button" data-a="rpodium">🏆 Voir le podium</button>' : '<button class="ar-btn big" type="button" data-a="rall">Tout révéler</button>')+'</div>';
  } else {
    var top3 = [rs[1], rs[0], rs[2]];
    var themeHtml = (s.theme ? '<section class="ar-card pop" style="--i:6"><h2 class="ar-h">🎯 Le thème était</h2><p class="rv-theme">« '+esc(s.theme)+' »</p>'+
      (sThemes(s.id).length ? '<div class="ar-feed">'+sThemes(s.id).map(function(t){ var ok = themeNear(t.theme, s.theme);
        return '<p class="bub">'+avatar(t.author, "sm")+'<span><b>'+esc(t.author)+'</b> '+esc(t.theme)+(ok ? ' <em class="win">+'+PTS.theme+'</em>' : '')+'</span></p>'; }).join("")+'</div>' : '')+'</section>' : '');
    if (rs.length) {
      h += '<h2 class="ar-h lb-t pop" style="--i:0">🏁 Le classement</h2><section class="podium-g">'+top3.map(function(r, k){ if (!r) return '<div class="pd empty"></div>'; var place = [2, 1, 3][k], shown = r.rank;
        return '<button type="button" class="pd p'+place+'" data-a="rdet" data-p="'+esc(r.name)+'">'+avatar(r.name, "lg")+'<b class="pd-n">'+esc(r.name)+'</b><span class="pd-p"><span data-count="'+r.pts+'">0</span> pts</span><div class="pd-col"><span>'+shown+'</span></div></button>'; }).join("")+'</section>';
      var winners = rs.filter(function(r){ return r.rank === 1; });
      h += '<p class="rv-win pop" style="--i:4">'+(winners.length > 1 ? '🤝 Égalité ! '+winners.map(function(r){ return esc(r.name); }).join(" et ")+' se partagent la victoire' : '🏆 '+esc(rs[0].name)+' remporte la session !')+'</p>';
      h += '<section class="ar-card pop" style="--i:5"><h2 class="ar-h">Tous les participants <small>touche pour le détail</small></h2><ol class="ar-rank">'+rs.map(function(r, k){
        return '<li><button type="button" class="rk-b" data-a="rdet" data-p="'+esc(r.name)+'"><span class="rk">'+r.rank+'</span>'+avatar(r.name, "sm")+'<span class="nm">'+esc(r.name)+'</span><b>'+r.pts+' pts</b><i aria-hidden="true">›</i></button></li>'; }).join("")+'</ol>'+
        '<p class="ar-scale">Barème : '+PTS.cep+' par cépage trouvé (−'+PTS.cepBad+' par faux), '+PTS.region+' pour la région, '+PTS.chateau+' pour le château, '+PTS.theme+' pour le thème.</p></section>';
    }
    h += themeHtml;
    h += '<div class="ar-row" style="margin-top:1rem"><button class="ar-btn ghost" type="button" data-a="rback">Retourner les bouteilles</button>'+(isOrg() ? '<button class="ar-btn ghost" type="button" data-a="sreopen">Rouvrir la session</button>' : '')+'</div>';
  }
  return h + '</div>';
}

/* Détail des points d’un participant */
function pointsDetail(name){
  var s = S.t[V.sid], r = results(s).filter(function(x){ return same(x.name, name); })[0]; if (!r) return;
  var h = '<div class="gs rd" role="dialog" aria-modal="true" aria-label="Points de '+esc(name)+'"><div class="gs-h">'+avatar(name)+'<b>'+esc(name)+'</b><em class="rd-tot">'+r.pts+' pts</em><button type="button" class="ar-ic" data-a="rdclose" aria-label="Fermer">✕</button></div>';
  h += sBottles(s.id).map(function(b){
    var e = sEntries(s.id).filter(function(x){ return x.bottleN === b.n && same(x.author, name); })[0], x = r.bottles[b.n];
    var head = '<div class="rd-b"><div class="rd-bh"><span class="rd-n">'+b.n+'</span><span class="rd-real"><b>'+esc(bottleName(b))+'</b><i>'+esc([(b.cepages || []).join(", "), b.region].filter(Boolean).join(" · "))+'</i></span><em>'+(x ? '+'+x.pts : '0')+'</em></div>';
    if (!e) return head + '<p class="rd-none">Pas dégustée</p></div>';
    var g = guessOf(e), chip = function(t, ok){ return '<i class="'+(ok ? 'ok' : 'ko')+'">'+esc(t)+'</i>'; };
    return head + '<div class="rd-g">'+
      '<p><span>Cépages</span>'+(g.cepages.length ? x.cep.map(function(c){ return chip(c[0], c[1]) + (c[1] ? '<small>+'+PTS.cep+'</small>' : '<small>−'+PTS.cepBad+'</small>'); }).join(" ") : '<em>–</em>')+'</p>'+
      '<p><span>Région</span>'+(g.region ? chip(g.region, x.region)+(x.region ? '<small>+'+PTS.region+'</small>' : '') : '<em>–</em>')+'</p>'+
      '<p><span>Château</span>'+(g.chateau ? chip(g.chateau, x.chateau)+(x.chateau ? '<small>+'+PTS.chateau+'</small>' : '') : '<em>–</em>')+'</p>'+
      (e.score ? '<p><span>Sa note</span><em>'+fmt(e.score)+'/20</em></p>' : '')+'</div></div>';
  }).join("");
  var t = sThemes(s.id).filter(function(x){ return same(x.author, name); })[0];
  h += '<div class="rd-b"><div class="rd-bh"><span class="rd-n">🎯</span><span class="rd-real"><b>Thème</b><i>'+esc(s.theme || "–")+'</i></span><em>'+(r.theme ? '+'+PTS.theme : '0')+'</em></div>'+
    '<div class="rd-g"><p><span>Proposé</span>'+(t ? '<i class="'+(r.theme ? 'ok' : 'ko')+'">'+esc(t.theme)+'</i>' : '<em>–</em>')+'</p></div></div>';
  h += '<p class="ar-scale">Barème : '+PTS.cep+' par cépage trouvé, −'+PTS.cepBad+' par cépage faux (jamais moins de 0 par bouteille), '+PTS.region+' pour la région, '+PTS.chateau+' pour le château, '+PTS.theme+' pour le thème.</p></div>';
  var el = document.createElement("div"); el.id = "rdet"; el.className = "gs-back"; el.innerHTML = h; document.body.appendChild(el);
}

/* ---------- Effets ---------- */
function countUp(){
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  Array.prototype.forEach.call(document.querySelectorAll("[data-count]"), function(el){
    var to = parseFloat(el.getAttribute("data-count")) || 0, t0 = performance.now(), dur = 900 + Math.min(900, to * 20);
    (function tick(t){ var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e); if (k < 1) requestAnimationFrame(tick); })(t0);
  });
}
function confetti(){
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var c = document.createElement("canvas"), x = c.getContext("2d"), W = c.width = innerWidth * devicePixelRatio, H = c.height = innerHeight * devicePixelRatio;
  c.className = "confetti"; document.body.appendChild(c);
  var ps = []; for (var i = 0; i < 140; i++) ps.push({x:W / 2 + (Math.random() - .5) * W * .3, y:H * .35, vx:(Math.random() - .5) * 18 * devicePixelRatio, vy:(-Math.random() * 16 - 6) * devicePixelRatio, r:(Math.random() * 6 + 4) * devicePixelRatio, c:AV_COL[i % AV_COL.length], a:Math.random() * 6, s:Math.random() * .3 - .15});
  var t0 = performance.now();
  (function f(t){
    x.clearRect(0, 0, W, H);
    ps.forEach(function(p){ p.vy += .45 * devicePixelRatio; p.x += p.vx; p.y += p.vy; p.vx *= .99; p.a += p.s;
      x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); x.restore(); });
    if (t - t0 < 2600) requestAnimationFrame(f); else c.remove();
  })(t0);
}
function celebrate(title, gain){
  if (navigator.vibrate) navigator.vibrate([20, 40, 30]);
  var el = document.createElement("div"); el.className = "celebr";
  el.innerHTML = '<div class="cb-in"><span class="cb-glass">🍷</span><b>'+esc(title)+'</b><em>'+esc(gain)+'</em></div>';
  document.body.appendChild(el); confetti();
  setTimeout(function(){ el.classList.add("out"); setTimeout(function(){ el.remove(); }, 400); }, 1500);
}

SCREENS.session = arena; SCREENS.play = play;

document.addEventListener("click", function(e){
  if (e.target.id === "gsheet") { gSubClose(); return; }
  if (e.target.id === "rdet") { $("rdet").remove(); return; }
  var b = e.target.closest("[data-a]"); if (!b) return;
  var a = b.getAttribute("data-a"), g = V.g;
  if (a === "arexit") { if (V.screen === "play") { V.screen = "session"; render(); } else { V.screen = "sessions"; V.back = []; render(); } window.scrollTo(0, 0); }
  else if (a === "gplay") { if ((S.t[V.sid] || {}).closed) return; if (!who(V.sid)) { toast("Indique ton prénom dans Réglages"); return; } gStart(parseInt(b.getAttribute("data-n"), 10)); }
  else if (a === "gnext") { if (g.step === G_STEPS.length - 1) gFinish(); else { var ch = $("gchat"); if (ch) g.d.guess.chateau = trim(ch.value); gStep(g.step + 1); } }
  else if (a === "gprev") gStep(g.step - 1);
  else if (a === "gcol") { var c = T_BLIND[parseInt(b.getAttribute("data-i"), 10)]; g.d.couleur = c[0] + "|" + c[1]; tap(b); render(); }
  else if (a === "gfam") {
    var k = b.getAttribute("data-k"), f = b.getAttribute("data-f"), o = g.d[k] = g.d[k] || {}, now = Date.now(), lt = V.lastTap;
    V.lastTap = {f:f, t:now};
    if (lt && lt.f === f && now - lt.t < 400) { if (!o[f]) o[f] = {sub:[], i:6}; V.lastTap = null; render(); gSubOpen(k, f); return; }   /* double-toucher */
    if (o[f]) delete o[f]; else o[f] = {sub:[], i:6}; tap(b); render();
  }
  else if (a === "gsub") { var sv = b.getAttribute("data-v"), sh = V.gs, si = sh.sub.indexOf(sv); if (si >= 0) sh.sub.splice(si, 1); else { sh.sub.push(sv); sh.last = sv; } if (b.classList.contains("add")) sh.q = ""; tap(b); gSubRender(); }
  else if (a === "gsi3") { V.gs.i = parseInt(b.getAttribute("data-v"), 10); gSubRender(); }
  else if (a === "glayer") { g.layer = b.getAttribute("data-v"); render(); }
  else if (a === "gcl") gSubOpen(b.getAttribute("data-k"), b.getAttribute("data-f"));
  else if (a === "gnint") { var ni = parseInt(b.getAttribute("data-v"), 10); g.d.nezInt = g.d.nezInt === ni ? 0 : ni; tap(b); render(); }
  else if (a === "gcopy") { var cf = b.getAttribute("data-f"), sv2 = g.d.saveurs = g.d.saveurs || {}; if (sv2[cf]) delete sv2[cf]; else sv2[cf] = JSON.parse(JSON.stringify(g.d.aromes[cf])); tap(b); render(); }
  else if (a === "gtip") { var tk = b.getAttribute("data-v"); g.tip = g.tip === tk ? "" : tk; render(); }
  else if (a === "gst5") { var sk = b.getAttribute("data-k"), sv3 = parseInt(b.getAttribute("data-v"), 10); g.d.structure = g.d.structure || {}; g.d.structure[sk] = g.d.structure[sk] === sv3 ? 0 : sv3; tap(b); render(); }
  else if (a === "gsubok") { var gg = V.g.d[V.gs.key] = V.g.d[V.gs.key] || {}; gg[V.gs.f] = {sub:V.gs.sub, i:V.gs.i}; gSubClose(); render(); }
  else if (a === "gsubno") gSubClose();
  else if (a === "claim") {
    var nm = b.getAttribute("data-v"), cs = S.t[V.sid], cl = claimOf(V.sid, nm);
    if (cl && cl.dev !== S.dev) { toast(nm + " est déjà pris"); render(); return; }
    putItem({id:"cl-" + V.sid + "-" + norm(nm).replace(/[^a-z0-9]+/g, "-"), kind:"claim", sessionId:V.sid, name:nm, dev:S.dev});
    S.claims[V.sid] = nm; save(); render(); window.scrollTo(0, 0); celebrate("Bienvenue " + nm + " !", cs && cs.name ? cs.name : "C’est parti");
  }
  else if (a === "orgwatch") { S.watch = S.watch || {}; S.watch[V.sid] = true; save(); render(); }
  else if (a === "unclaim") {
    var mc = claimOf(V.sid, S.claims[V.sid]);
    if (mc && mc.dev === S.dev) { var x = JSON.parse(JSON.stringify(mc)); x.deleted = true; putItem(x); }
    delete S.claims[V.sid]; save(); render();
  }
  else if (a === "release") {
    var rc = claimOf(V.sid, b.getAttribute("data-v")); if (!rc) return;
    if (!b.getAttribute("data-sure")) { b.setAttribute("data-sure", "1"); b.textContent = "Libérer ?"; return; }
    var y = JSON.parse(JSON.stringify(rc)); y.deleted = true; putItem(y); render(); toast(rc.name + " est de nouveau libre");
  }
  else if (a === "gpm") gScore((g.d.score || 10) + parseFloat(b.getAttribute("data-d")));
  else if (a === "gcep") { var v = b.getAttribute("data-v"), arr = g.d.guess.cepages, i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); if (b.classList.contains("add")) g.q = ""; tap(b); render(); }
  else if (a === "greg") { var r = b.getAttribute("data-v"); g.d.guess.region = same(r, g.d.guess.region) ? "" : r; g.q = ""; tap(b); render(); }
  else if (a === "gchat") { g.d.guess.chateau = b.getAttribute("data-v"); g.noidea = false; render(); }
  else if (a === "gnoidea") { g.d.guess.chateau = ""; g.noidea = true; var gi = $("gchat"); if (gi) gi.value = ""; tap(b); render(); }
  else if (a === "rflip") { V.rv.open[b.getAttribute("data-n")] = true; b.classList.add("open"); if (navigator.vibrate) navigator.vibrate(15);
    if (sBottles(V.sid).every(function(x){ return V.rv.open[x.n]; })) setTimeout(render, 700); }
  else if (a === "rall") { sBottles(V.sid).forEach(function(x){ V.rv.open[x.n] = true; }); render(); }
  else if (a === "rpodium") { V.rv.podium = true; render(); window.scrollTo(0, 0); setTimeout(confetti, 900); }
  else if (a === "rback") { V.rv.podium = false; render(); window.scrollTo(0, 0); }
  else if (a === "rdet") pointsDetail(b.getAttribute("data-p"));
  else if (a === "rdclose") { var rd = $("rdet"); if (rd) rd.remove(); }
});
function tap(b){ if (navigator.vibrate) navigator.vibrate(8); }
function gScore(v){
  var g = V.g; v = Math.max(1, Math.min(20, v)); g.d.score = v;
  var o = document.querySelector(".q-score"); if (!o) return;
  o.style.setProperty("--s", gcol(v)); $("gsc").textContent = fmt(v); $("glbl").textContent = lbl(v); $("grange").value = v;
  var fc = $("gface"), nf = face(v); if (fc.textContent !== nf) { fc.textContent = nf; fc.classList.remove("boing"); void fc.offsetWidth; fc.classList.add("boing"); if (navigator.vibrate) navigator.vibrate(6); }
}
document.addEventListener("input", function(e){
  var t = e.target, g = V.g;
  if (V.gs && t.id === "gsi") { V.gs.i = parseInt(t.value, 10); return; }
  if (V.gs && t.id === "gsq") { V.gs.q = t.value; gSubRender(); return; }
  if (!g || V.screen !== "play") return;
  if (t.id === "grange") gScore(parseFloat(t.value));
  else if (t.hasAttribute("data-gst")) { g.d.structure = g.d.structure || {}; g.d.structure[t.getAttribute("data-gst")] = parseInt(t.value, 10); }
  else if (t.id === "gq") { g.q = t.value; var pos = t.selectionStart; render(); var q = $("gq"); if (q) { q.focus(); q.setSelectionRange(pos, pos); } }
  else if (t.id === "gchat") { g.d.guess.chateau = t.value; if (g.noidea && trim(t.value)) { g.noidea = false; var nb = document.querySelector(".noidea"); if (nb) nb.classList.remove("on"); } }
});

/* ---------- Événements ---------- */
document.addEventListener("click", function(e){
  var g = e.target.closest("[data-go]");
  if (g) {
    var to = g.getAttribute("data-go");
    if (to === "new") { V.back = [{screen:V.screen === "wiz" ? "home" : V.screen, id:V.id}]; V.screen = "mode"; render(); window.scrollTo(0, 0); return; }
    V.back = []; V.screen = to; render(); window.scrollTo(0, 0); return;
  }
  if (e.target.id === "sheet") { sheetClose(); return; }
  var b = e.target.closest("[data-a]"); if (!b) return;
  var a = b.getAttribute("data-a");
  if (a === "back") back();
  else if (a === "quit") { collect(); sheetClose(); V.screen = "home"; V.back = []; render(); toast("Saisie gardée : « Reprendre » sur le carnet"); }
  else if (a === "resume") startWiz(S.draft);
  else if (a === "mode") startWiz(newDraft(b.getAttribute("data-v")));
  else if (a === "view") { V.id = b.getAttribute("data-id"); go("view"); }
  else if (a === "type") { V.type = b.getAttribute("data-v"); render(); }
  else if (a === "sort") { V.sort = V.sort === "date" ? "score" : "date"; render(); }
  else if (a === "sync") sync();
  else if (a === "kind" && V.screen === "sbottle") { sbCollect(); var tk = b.getAttribute("data-v"); if (V.sb.type !== tk) { V.sb.type = tk; V.sb.famille = ""; } render(); }
  else if (a === "kind") { collect(); var t = b.getAttribute("data-v"); if (V.d.type !== t) { V.d.type = t; V.d.famille = ""; if (V.d.mode !== "aveugle") V.d.couleur = ""; }   /* à l’aveugle, la couleur vue garde sa valeur */ S.draft = V.d; save(); render(); }
  else if (a === "next") goStep(V.step + 1);
  else if (a === "prev") goStep(V.step - 1);
  else if (a === "go") goStep(parseInt(b.getAttribute("data-i"), 10));
  else if (a === "sw") colorSet(parseInt(b.getAttribute("data-i"), 10) / (palette(V.d).length - 1), true);
  else if (a === "score") scoreSet($("srv").value ? parseFloat($("srv").value) + parseFloat(b.getAttribute("data-d")) : 10);
  else if (a === "noscore") scoreSet(null);
  else if (a === "fam") sheetOpen(b.getAttribute("data-f"));
  else if (a === "search") { V.sheet = {all:true, q:"", sub:[], i:0}; sheetRender(); setTimeout(function(){ $("shq").focus(); }, 50); }
  else if (a === "pick") sheetOpen(b.getAttribute("data-f"), b.getAttribute("data-v"));
  else if (a === "sub") {
    var v = b.getAttribute("data-v"), k = V.sheet.sub.indexOf(v);
    if (k >= 0) V.sheet.sub.splice(k, 1); else { V.sheet.sub.push(v); if (!V.sheet.i) { V.sheet.i = 5; $("shi").value = 5; $("shv").innerHTML = 'Intensité : <b>5/10</b>'; } }
    if (b.classList.contains("sh-add")) { V.sheet.q = ""; $("shq").value = ""; }
    $("shc").innerHTML = sheetChips();
  }
  else if (a === "shok") sheetSave();
  else if (a === "shclose") sheetClose();
  else if (a === "edit") startWiz(JSON.parse(JSON.stringify(S.t[V.id])));
  else if (a === "again") {
    var src = S.t[V.id], d = newDraft("normal");
    ["type","famille","domName","nom","millesime","pays","region","appellation","parcelle","cepages","degre","elevage"].forEach(function(k){ if (src[k] != null) d[k] = JSON.parse(JSON.stringify(src[k])); });
    if (src.photo) d.photo = src.photo;
    startWiz(d); V.step = 2; render();
  }
  else if (a === "del") {
    if (!b.getAttribute("data-sure")) { b.setAttribute("data-sure", "1"); b.textContent = "Confirmer la suppression"; return; }
    var x = JSON.parse(JSON.stringify(S.t[V.id])); x.deleted = true; x.updatedAt = Date.now(); delete x.photoData; put(x);
    V.screen = "home"; V.back = []; render(); toast("Dégustation supprimée");
  }
  else if (a === "export") download("tastevin.json", "application/json", JSON.stringify({t:S.t}, null, 1));
  else if (a === "csv") download("tastevin.csv", "text/csv", toCsv());
});
document.addEventListener("submit", function(e){
  e.preventDefault();
  var f = e.target, fd = new FormData(f);
  if (f.id === "wf") { if (V.step < stepsOf(V.d).length - 1) goStep(V.step + 1); else saveEntry(); }
  else if (f.id === "sf" || f.id === "wl") {
    S.me = trim(fd.get("me")) || S.me; if (fd.has("code")) S.code = trim(fd.get("code")); S.local = true; V.err = ""; save();
    V.screen = "home"; V.back = []; render(); sync(); toast(f.id === "wl" ? "Bienvenue " + S.me + " !" : "Réglages enregistrés");
  }
});
document.addEventListener("change", function(e){
  var t = e.target;
  if (t.matches(".pills.one input") && t.checked) Array.prototype.forEach.call(t.closest(".pills").querySelectorAll("input"), function(i){ if (i !== t) i.checked = false; });
  if (t.name === "famille" && t.closest("#wf")) setTimeout(function(){ if (V.screen === "wiz" && sid() === "boisson") goStep(1); }, 150);
  if (t.hasAttribute("data-photo") && t.files && t.files[0]) {
    resize(t.files[0]).then(function(data){ V.photo = data; $("pv").innerHTML = '<img src="'+data+'" alt="Photo">'; }, function(){ toast("Photo illisible, réessaie"); });
    t.value = "";
  }
  if (t.hasAttribute("data-import") && t.files && t.files[0]) {
    t.files[0].text().then(function(txt){ var n = importJson(JSON.parse(txt)); render(); toast(n + " dégustation" + (n > 1 ? "s" : "") + " importée" + (n > 1 ? "s" : "")); }).catch(function(){ toast("Fichier illisible"); });
    t.value = "";
  }
});
document.addEventListener("input", function(e){
  var t = e.target;
  if (t.id === "q") { V.q = t.value; var pos = t.selectionStart; render(); var q = $("q"); q.focus(); q.setSelectionRange(pos, pos); }
  else if (t.id === "cg") colorSet(parseInt(t.value, 10) / 1000, true);
  else if (t.id === "sr") scoreSet(parseFloat(t.value));
  else if (t.hasAttribute("data-pw")) t.nextElementSibling.textContent = T_POWER[parseInt(t.value, 10) - 1];
  else if (t.hasAttribute("data-st")) { var v = parseInt(t.value, 10); t.parentNode.querySelector(".sl b").textContent = v ? v + "/5" : "–"; }
  else if (t.id === "shi") { V.sheet.i = parseInt(t.value, 10); $("shv").innerHTML = 'Intensité : <b>'+V.sheet.i+'/10</b>'; }
  else if (t.id === "shq") { V.sheet.q = t.value; $("shc").innerHTML = sheetChips(); }
});
document.addEventListener("toggle", function(e){ if (e.target.hasAttribute && e.target.hasAttribute("data-adv")) V.adv = e.target.open; }, true);
document.addEventListener("keydown", function(e){ if (e.key === "Escape" && V.sheet) sheetClose(); });

/* ---------- Démarrage ---------- */
if (!S.me && !S.local) V.screen = "welcome";
render();
sync();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function(){});
})();
