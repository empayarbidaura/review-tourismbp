/* Tab Direktori: senarai tempat & servis di daerah Batu Pahat untuk dihubungi team (prospek Paid Review).
   Data: koleksi "direktori/<id>" + "config/direktori" (templat WhatsApp). Senarai awal: app/direktori.json (api.php?a=direktori_seed). */
(function () {
  "use strict";
  var STATUS = [
    { k: "baru", t: "Belum dihubungi", c: "" },
    { k: "hubung", t: "Sudah dihubungi", c: "warn" },
    { k: "susul", t: "Perlu susulan", c: "warn" },
    { k: "minat", t: "Berminat", c: "ok" },
    { k: "klien", t: "Jadi klien", c: "ok" },
    { k: "tolak", t: "Tidak berminat", c: "bad" },
    { k: "tiada", t: "Tiada kontak / tutup", c: "bad" }
  ];
  var ST = {}; STATUS.forEach(function (s) { ST[s.k] = s; });
  /* 10 sektor AJK TourismBP (Profil Tourism BP: Pecahan Jawatankuasa) */
  var SEKTOR = ["Niaga & Festival", "Media & Pemasaran", "Perhotelan & Inap Desa", "Eko Pelancongan", "Gastronomi", "Pelancongan Agro", "Perubatan & Kesihatan", "Sukan & Rekreasi", "Pendidikan", "Seni Warisan Budaya"];
  function sekList() { var extra = uniq("kategori").filter(function (k) { return SEKTOR.indexOf(k) < 0; }); return SEKTOR.concat(extra); }
  var DEF_TPL = "Salam {nama}, saya {pic} dari Tourism Batu Pahat (TourismBP), persatuan pelancongan daerah Batu Pahat.\n\n" +
    "Kami sedang mencari bisnes menarik di {kawasan} untuk dipromosikan melalui video review di akaun TikTok, Instagram & Facebook TourismBP.\n\n" +
    "Pakej dan tarikh yang masih kosong boleh dilihat di https://review.tourismbp.com — atau balas mesej ini, kami terangkan. Terima kasih!";

  var db = null, items = [], bookings = [], team = [], cfg = {}, loaded = false;
  var f = { q: "", kat: "", kaw: "", st: "", tel: false, awam: true, susul: false };
  var editing = null, shown = 60, openG = {}, openR = {};

  function $(s, r) { return (r || document).querySelector(s); }
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === "text") e.textContent = v; else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else if (k === "class") e.className = v; else e.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c == null) return; e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function toast(m) { var n = $("#toast"); if (!n) return; n.textContent = m; n.classList.add("on"); clearTimeout(toast._t); toast._t = setTimeout(function () { n.classList.remove("on"); }, 2200); }
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function fmtD(iso) { if (!iso) return ""; var d = new Date(iso); if (isNaN(d)) return iso; return d.toLocaleDateString("ms-MY", { day: "numeric", month: "short", year: "numeric" }); }
  function slug(s) { return norm(s).replace(/ /g, "-").slice(0, 50) || "x"; }

  /* Nombor: pisah, kenal pasti mudah alih (WhatsApp) vs talian tetap */
  function nums(tel) {
    return String(tel || "").split(/[\/,;]| atau /i).map(function (p) {
      var d = p.replace(/[^0-9+]/g, "").replace(/^\+/, "");
      if (d.length < 8) return null;
      if (d.indexOf("60") === 0) d = "0" + d.slice(2);
      return { raw: p.replace(/^\s*WA\s*/i, "").trim(), local: d, intl: "6" + d, mobile: /^01/.test(d) };
    }).filter(Boolean);
  }
  function waNum(it) { var n = nums(it.telefon).filter(function (x) { return x.mobile; }); return n.length ? n[0].intl : ""; }
  function isAwam(it) { return it.jenis === "awam"; }
  function mapsUrl(it) { return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(it.nama + ", " + (it.kawasan || "") + ", Batu Pahat, Johor"); }
  function sosUrl(s) {
    s = String(s || "").split("·")[0].trim(); if (!s) return "";
    var m = s.match(/^(?:https?:\/\/)?((?:www\.)?[a-z0-9.\-]+\.[a-z]{2,}(?:\/[^\s]*)?)$/i);
    return m ? "https://" + m[1] : "";
  }

  /* Padanan dengan tempahan sedia ada (nama bisnes dalam medan lokasi) */
  function clientHits(it) {
    var n = norm(it.nama).split(" ").filter(function (w) { return w.length > 2 && ["restoran", "kafe", "cafe", "the", "batu", "pahat", "hotel", "homestay", "kedai", "dan"].indexOf(w) < 0; });
    if (!n.length) return [];
    var key = n.slice(0, 2).join(" ");
    return bookings.filter(function (b) { var l = norm(b.lokasi); if (!l) return false; return n.length > 1 ? l.indexOf(key) >= 0 : (l === n[0] || l.indexOf(n[0] + " ") === 0); });
  }

  function statusOf(it) { return ST[it.status] ? it.status : "baru"; }
  function dueSusul(it) { return it.susulan && it.susulan <= today() && ["klien", "tolak", "tiada"].indexOf(statusOf(it)) < 0; }

  function filtered() {
    var q = norm(f.q);
    return items.filter(function (it) {
      if (!f.awam && isAwam(it)) return false;
      if (f.kat && it.kategori !== f.kat) return false;
      if (f.kaw && it.kawasan !== f.kaw) return false;
      if (f.st && statusOf(it) !== f.st) return false;
      if (f.tel && !nums(it.telefon).length) return false;
      if (f.susul && !dueSusul(it)) return false;
      if (q) { var hay = norm([it.nama, it.alamat, it.kawasan, it.kategori, it.subkategori, it.nota, it.pic, it.catatan].join(" ")); if (hay.indexOf(q) < 0) return false; }
      return true;
    }).sort(function (a, b) {
      var da = dueSusul(a) ? 0 : 1, dbb = dueSusul(b) ? 0 : 1; if (da !== dbb) return da - dbb;
      var ta = nums(a.telefon).length ? 0 : 1, tb = nums(b.telefon).length ? 0 : 1; if (ta !== tb) return ta - tb;
      return a.nama.localeCompare(b.nama);
    });
  }

  /* ---------- Paparan ---------- */
  function uniq(key) { var s = {}; items.forEach(function (i) { if (i[key]) s[i[key]] = (s[i[key]] || 0) + 1; }); return Object.keys(s).sort(); }
  function fillSelect(sel, vals, label) {
    var cur = sel.value; sel.innerHTML = "";
    sel.appendChild(h("option", { value: "", text: label }));
    vals.forEach(function (v) { sel.appendChild(h("option", { value: v, text: v })); });
    sel.value = vals.indexOf(cur) >= 0 ? cur : "";
  }

  function renderChips() {
    var box = $("#dChips"); box.innerHTML = "";
    [""].concat(sekList()).forEach(function (k) {
      var n = k ? items.filter(function (i) { return i.kategori === k; }).length : items.length;
      box.appendChild(h("button", { type: "button", class: "chip", "aria-pressed": f.kat === k ? "true" : "false", onclick: function () { f.kat = k; $("#dKat").value = k; shown = 60; render(); } },
        [k || "Semua sektor", h("span", { class: "n", text: String(n) })]));
    });
  }
  function renderStats() {
    var box = $("#dStats"); box.innerHTML = "";
    var biz = items.filter(function (i) { return !isAwam(i); });
    var c = function (k) { return biz.filter(function (i) { return statusOf(i) === k; }).length; };
    var due = items.filter(dueSusul).length;
    [["Prospek bisnes", biz.length, biz.filter(function (i) { return nums(i.telefon).length; }).length + " ada nombor telefon", ""],
     ["Belum dihubungi", c("baru"), "", "baru"],
     ["Dalam proses", c("hubung") + c("susul") + c("minat"), c("minat") + " berminat", "minat"],
     ["Jadi klien", c("klien"), due ? due + " susulan hari ini" : "", "klien"]].forEach(function (t) {
      var tile = h("button", { type: "button", class: "tile dtile", title: t[3] ? "Tapis: " + t[0] : "", onclick: function () { f.st = t[3]; f.susul = false; $("#dSt").value = t[3]; render(); } },
        [h("div", { class: "k", text: t[0] }), h("div", { class: "v num", text: String(t[1]) }), t[2] ? h("div", { class: "s", text: t[2] }) : null]);
      box.appendChild(tile);
    });
  }

  function card(it) {
    var st = ST[statusOf(it)], ns = nums(it.telefon), wa = waNum(it), hits = clientHits(it), sos = sosUrl(it.sosial);
    var top = h("div", { class: "dtop" }, [
      h("div", { class: "dname" }, [h("b", { text: it.nama }), h("span", { class: "dsub", text: [it.kategori + (it.subkategori && it.subkategori !== it.kategori ? " › " + it.subkategori : ""), it.kawasan].filter(Boolean).join(" · ") })]),
      h("span", { class: "pill " + st.c, text: st.t })
    ]);
    var pills = h("div", { class: "pills" });
    if (dueSusul(it)) pills.appendChild(h("span", { class: "pill new", text: "Susulan " + fmtD(it.susulan) }));
    else if (it.susulan && statusOf(it) !== "klien") pills.appendChild(h("span", { class: "pill", text: "Susulan " + fmtD(it.susulan) }));
    if (hits.length) pills.appendChild(h("span", { class: "pill ok", text: "Ada " + hits.length + " tempahan dalam sistem" }));
    if (isAwam(it)) pills.appendChild(h("span", { class: "pill", text: "Lokasi kandungan (tiada pemilik untuk dihubungi)" }));
    if (!ns.length && !isAwam(it)) pills.appendChild(h("span", { class: "pill warn", text: "Tiada nombor — cari di Maps/media sosial" }));
    if (it.pic) pills.appendChild(h("span", { class: "pill", text: "PIC: " + it.pic }));
    if (it.tarikhHubung) pills.appendChild(h("span", { class: "pill", text: "Dihubungi " + fmtD(it.tarikhHubung) }));

    var info = h("div", { class: "dinfo" }, [
      it.alamat ? h("div", { text: it.alamat }) : null,
      it.nota ? h("div", { class: "dnote", text: it.nota }) : null,
      it.catatan ? h("div", { class: "dcat", text: "📝 " + it.catatan }) : null
    ]);

    var acts = h("div", { class: "dacts" });
    if (wa) acts.appendChild(h("a", { class: "btn small wa", href: "https://wa.me/" + wa + "?text=" + encodeURIComponent(fillTpl(it)), target: "_blank", rel: "noopener", onclick: function () { logContact(it, "WhatsApp"); } }, ["WhatsApp"]));
    ns.forEach(function (n) { acts.appendChild(h("a", { class: "btn small ghost", href: "tel:" + n.local, onclick: function () { logContact(it, "Panggilan"); } }, ["📞 " + n.raw])); });
    acts.appendChild(h("a", { class: "btn small ghost", href: mapsUrl(it), target: "_blank", rel: "noopener" }, ["Maps"]));
    if (sos) acts.appendChild(h("a", { class: "btn small ghost", href: sos, target: "_blank", rel: "noopener" }, [/instagram/.test(sos) ? "Instagram" : /tiktok/.test(sos) ? "TikTok" : /facebook/.test(sos) ? "Facebook" : "Laman web"]));
    else if (it.sosial) acts.appendChild(h("span", { class: "dsos", text: it.sosial }));

    var sel = h("select", { class: "rsel", "aria-label": "Status " + it.nama, onchange: function () { setStatus(it, sel.value); } });
    STATUS.forEach(function (s) { sel.appendChild(h("option", { value: s.k, text: s.t })); });
    sel.value = statusOf(it);
    acts.appendChild(h("span", { class: "sp" }));
    acts.appendChild(sel);
    acts.appendChild(h("button", { class: "btn small", type: "button", onclick: function () { openForm(it); } }, ["Ubah"]));

    return h("div", { class: "dbody" }, [pills, info, acts]);
  }

  /* Satu baris senarai: ringkasan + butiran yang boleh dibuka (dropdown) */
  function row(it) {
    var st = ST[statusOf(it)], ns = nums(it.telefon), hits = clientHits(it);
    var sub = [it.subkategori && it.subkategori !== it.kategori ? it.subkategori : "", it.kawasan].filter(Boolean).join(" · ");
    var flags = [];
    if (dueSusul(it)) flags.push(h("span", { class: "pill new", text: "Susulan" }));
    if (hits.length) flags.push(h("span", { class: "pill ok", text: "Klien" }));
    var sum = h("summary", { class: "dsum" }, [
      h("span", { class: "dn" }, [h("b", { text: it.nama }), h("span", { class: "dsub", text: sub })]),
      h("span", { class: "dt num", text: ns.length ? ns[0].raw : (isAwam(it) ? "Lokasi awam" : "—") }),
      h("span", { class: "ds" }, flags.concat([h("span", { class: "pill " + st.c, text: st.t })])),
      h("span", { class: "dchev", "aria-hidden": "true", text: "▾" })
    ]);
    var d = h("details", { class: "drow" + (statusOf(it) === "tolak" || statusOf(it) === "tiada" ? " dim" : "") }, [sum]);
    if (openR[it.id]) { d.open = true; d.appendChild(card(it)); }
    d.addEventListener("toggle", function () {
      openR[it.id] = d.open;
      if (d.open && !d.querySelector(".dbody")) d.appendChild(card(it));
    });
    return d;
  }

  function render() {
    if (!$("#v-direktori")) return;
    var empty = $("#dEmpty"), main = $("#dMain");
    if (!loaded) return;
    empty.classList.toggle("hidden", items.length > 0);
    main.classList.toggle("hidden", items.length === 0);
    if (!items.length) return;
    fillSelect($("#dKat"), sekList(), "Semua sektor");
    renderChips();
    fillSelect($("#dKaw"), uniq("kawasan"), "Semua kawasan");
    renderStats();
    var list = filtered(), box = $("#dList"); box.innerHTML = "";
    $("#dCount").textContent = list.length + " daripada " + items.length + " rekod";
    if (!list.length) box.appendChild(h("p", { class: "empty", text: "Tiada rekod sepadan dengan tapisan." }));
    var narrowed = !!(f.q || f.kat || f.kaw || f.st || f.susul);
    sekList().forEach(function (k) {
      var rows = list.filter(function (it) { return it.kategori === k; });
      if (!rows.length) return;
      var belum = rows.filter(function (it) { return statusOf(it) === "baru" && !isAwam(it); }).length;
      var g = h("details", { class: "dgrp" }, [h("summary", { class: "dgsum" }, [
        h("b", { text: k }), h("span", { class: "dgc", text: rows.length + " rekod" + (belum ? " · " + belum + " belum dihubungi" : "") }), h("span", { class: "dchev", "aria-hidden": "true", text: "▾" })])]);
      var head = h("div", { class: "dhead", "aria-hidden": "true" }, [h("span", { text: "Nama" }), h("span", { text: "Telefon" }), h("span", { text: "Status" }), h("span")]);
      var wrap = h("div", { class: "drows" }, [head]);
      g.appendChild(wrap);
      var fill = function () { if (wrap.childNodes.length > 1) return; rows.forEach(function (it) { wrap.appendChild(row(it)); }); };
      if (openG[k] != null ? openG[k] : narrowed) { g.open = true; fill(); }
      g.addEventListener("toggle", function () { openG[k] = g.open; if (g.open) fill(); });
      box.appendChild(g);
    });
    $("#dMore").classList.add("hidden");
  }

  /* ---------- Tindakan ---------- */
  function fillTpl(it) {
    var pic = it.pic || "";
    return (cfg.templat || DEF_TPL).split(" {pic} ").join(pic ? " " + pic + " " : " wakil ").split("{nama}").join(it.nama).split("{kawasan}").join(it.kawasan || "Batu Pahat").split("{pic}").join(pic);
  }
  function save(it, patch, msg) {
    patch.updatedAt = new Date().toISOString();
    return db.collection("direktori").doc(it.id).update(patch).then(function () { if (msg) toast(msg); }, function () { toast("Gagal menyimpan. Cuba lagi."); });
  }
  function addLog(it, entry) { var log = (it.log || []).slice(-29); log.push(entry); return log; }
  function logContact(it, cara) {
    var p = { tarikhHubung: new Date().toISOString(), log: addLog(it, { at: new Date().toISOString(), cara: cara }) };
    if (statusOf(it) === "baru") p.status = "hubung";
    if (!it.susulan && ["baru", "hubung"].indexOf(statusOf(it)) >= 0) { var d = new Date(); d.setDate(d.getDate() + 3); p.susulan = d.toISOString().slice(0, 10); }
    save(it, p);
  }
  function setStatus(it, k) {
    var p = { status: k, log: addLog(it, { at: new Date().toISOString(), status: ST[k].t }) };
    if (["klien", "tolak", "tiada"].indexOf(k) >= 0) p.susulan = "";
    save(it, p, "Status: " + ST[k].t);
  }

  /* ---------- Borang tambah / ubah ---------- */
  function openForm(it) {
    editing = it || null;
    var fm = $("#dForm"), o = it || {};
    $("#dFormTitle").textContent = it ? "Ubah rekod" : "Tambah tempat / servis";
    ["nama", "alamat", "telefon", "sosial", "nota", "catatan", "susulan"].forEach(function (k) { fm.elements[k].value = o[k] || ""; });
    fillSelect(fm.elements.kategori, sekList(), "— Pilih sektor —"); fm.elements.kategori.value = o.kategori || ""; fm.elements.subkategori.value = o.subkategori || "";
    fm.elements.kawasan.value = o.kawasan || "";
    var pic = fm.elements.pic; pic.innerHTML = ""; pic.appendChild(h("option", { value: "", text: "— Belum ditetapkan —" }));
    team.concat(o.pic && team.indexOf(o.pic) < 0 ? [o.pic] : []).forEach(function (n) { pic.appendChild(h("option", { value: n, text: n })); });
    pic.value = o.pic || "";
    fm.elements.awam.checked = o.jenis === "awam";
    $("#dDel").classList.toggle("hidden", !it); $("#dDel").textContent = "Padam"; $("#dDel").dataset.armed = "";
    var lg = $("#dLog"); lg.innerHTML = "";
    (o.log || []).slice().reverse().forEach(function (l) { lg.appendChild(h("li", { text: fmtD(l.at) + " — " + (l.cara ? "Dihubungi melalui " + l.cara : "Status: " + l.status) })); });
    $("#dLogWrap").classList.toggle("hidden", !(o.log || []).length);
    $("#dOv").classList.add("on"); fm.elements.nama.focus();
  }
  function closeForm() { $("#dOv").classList.remove("on"); editing = null; }
  function submitForm(e) {
    e.preventDefault();
    var fm = $("#dForm"), d = {};
    ["nama", "kategori", "subkategori", "kawasan", "alamat", "telefon", "sosial", "nota", "catatan", "pic", "susulan"].forEach(function (k) { d[k] = fm.elements[k].value.trim(); });
    if (!d.nama) { fm.elements.nama.focus(); return; }
    d.jenis = fm.elements.awam.checked ? "awam" : "";
    d.updatedAt = new Date().toISOString();
    var p;
    if (editing) p = db.collection("direktori").doc(editing.id).update(d);
    else {
      var id = slug(d.nama); if (items.some(function (i) { return i.id === id; })) id += "-" + Math.random().toString(36).slice(2, 6);
      d.status = "baru"; d.sumber = "Ditambah oleh team"; d.createdAt = d.updatedAt; d.log = [];
      p = db.collection("direktori").doc(id).set(d);
    }
    p.then(function () { closeForm(); toast("Disimpan."); }, function () { toast("Gagal menyimpan."); });
  }
  function delItem() {
    var b = $("#dDel"); if (!editing) return;
    if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Tekan sekali lagi untuk padam"; return; }
    db.collection("direktori").doc(editing.id).delete().then(function () { closeForm(); toast("Rekod dipadam."); });
  }

  /* ---------- Templat WhatsApp ---------- */
  function openTpl() { $("#dTplTxt").value = cfg.templat || DEF_TPL; $("#dTplOv").classList.add("on"); }
  function saveTpl(e) {
    e.preventDefault();
    var t = $("#dTplTxt").value.trim() || DEF_TPL;
    db.doc("config/direktori").set(Object.assign({}, cfg, { templat: t, updatedAt: new Date().toISOString() })).then(function () { $("#dTplOv").classList.remove("on"); toast("Templat disimpan."); });
  }

  /* ---------- Senarai awal & CSV ---------- */
  function seed(btn) {
    btn.disabled = true; btn.textContent = "Memuatkan…";
    fetch("api.php?a=direktori_seed", { method: "POST", credentials: "same-origin", headers: { "X-CSRF": window.TBP_CSRF } })
      .then(function (r) { return r.json(); }).then(function (j) {
        if (!j.ok) throw new Error(j.error);
        toast((j.added ? j.added + " rekod baharu ditambah" : "Tiada rekod baharu") + (j.updated ? ", " + j.updated + " dikemas kini ke sektor AJK." : "."));
        return db.collection("direktori").doc("_x").get();
      }).catch(function () { toast("Gagal memuatkan senarai awal."); }).then(function () { btn.disabled = false; btn.textContent = btn.dataset.label; });
  }
  function csv() {
    var cols = [["nama", "Nama"], ["kategori", "Sektor"], ["subkategori", "Jenis"], ["kawasan", "Kawasan"], ["alamat", "Alamat"], ["telefon", "Telefon"], ["sosial", "Media sosial / web"], ["status", "Status"], ["pic", "PIC"], ["tarikhHubung", "Tarikh dihubungi"], ["susulan", "Susulan"], ["nota", "Nota"], ["catatan", "Catatan team"], ["sumber", "Sumber"]];
    var esc = function (v) { v = String(v == null ? "" : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var rows = [cols.map(function (c) { return c[1]; }).join(",")].concat(filtered().map(function (it) {
      return cols.map(function (c) { var v = it[c[0]]; if (c[0] === "status") v = ST[statusOf(it)].t; if (c[0] === "tarikhHubung") v = v ? v.slice(0, 10) : ""; return esc(v); }).join(",");
    }));
    var blob = new Blob(["﻿" + rows.join("\n")], { type: "text/csv" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "direktori-tourismbp-" + today() + ".csv"; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ---------- Markup ---------- */
  function build() {
    var css = h("style", { text:
      ".dtile{text-align:left;cursor:pointer;font:inherit;color:inherit}.dtile:hover{border-color:var(--ink)}" +
      ".dbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}.dbar input[type=search]{flex:1 1 220px;border:1.5px solid var(--line);border-radius:10px;padding:9px 11px;background:var(--paper)}" +
      ".dbar label.tg{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600}.dcount{font-size:12.5px;color:var(--muted);margin:0 0 8px}" +
      ".dlist{display:flex;flex-direction:column;gap:10px}" +
      ".dgrp{background:var(--paper);border:1px solid var(--line);border-radius:14px;overflow:hidden}" +
      ".dgsum{display:flex;align-items:center;gap:10px;padding:13px 16px;cursor:pointer;list-style:none}.dgsum::-webkit-details-marker,.dsum::-webkit-details-marker{display:none}" +
      ".dgsum b{font-size:15.5px}.dgc{font-size:12.5px;color:var(--muted);font-weight:600}.dgsum .dchev{margin-left:auto}" +
      ".dchev{transition:transform .15s;color:var(--muted);font-size:14px}details[open]>summary .dchev{transform:rotate(180deg)}" +
      ".dhead,.dsum{display:grid;grid-template-columns:minmax(0,1fr) 150px 230px 18px;gap:10px;align-items:center;padding:9px 16px}" +
      ".dhead{font-size:11px;font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.4px;background:var(--cream);border-top:1px solid var(--line)}" +
      ".drow{border-top:1px solid var(--line)}.drow.dim .dsum{opacity:.6}.dsum{cursor:pointer;list-style:none}.dsum:hover{background:#FBF8F4}.drow[open]>.dsum{background:var(--cream)}" +
      ".dn b{display:block;font-size:14px;line-height:1.3}.dt{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ds{display:flex;gap:4px;justify-content:flex-end;flex-wrap:wrap}" +
      ".dbody{padding:4px 16px 14px;display:flex;flex-direction:column;gap:6px;background:var(--cream)}.dbody .pills:empty{display:none}" +
      ".dtop{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}.dname b{display:block;font-size:15px;line-height:1.3}.dsub{font-size:12px;color:var(--muted);font-weight:600}" +
      ".dcard .pills{margin-top:0}.dinfo{font-size:13px;color:#3d3534}.dnote{color:var(--muted);font-size:12.5px}.dcat{font-size:12.5px;margin-top:3px}" +
      ".dacts{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:auto;padding-top:4px}.dacts .sp{flex:1}.dacts .rsel{font-size:12.5px;padding:6px 8px}.dsos{font-size:12px;color:var(--muted)}" +
      ".dgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px}#dLog{margin:4px 0 0;padding-left:18px;font-size:12.5px;color:var(--muted);max-height:120px;overflow:auto}" +
      ".dchips{margin:-4px 0 12px}.dchips .chip .n{opacity:.6;font-weight:600;margin-left:5px}.dtip{font-size:12.5px;color:var(--muted);margin:6px 0 0}.dgrid .full{grid-column:1/-1}" +
      "@media(max-width:760px){nav.tabs a{padding:10px 2px;font-size:11.5px;letter-spacing:-.1px}.dhead{display:none}.dsum{grid-template-columns:minmax(0,1fr) 18px;gap:4px 8px;padding:10px 14px}.dsum .dn{grid-column:1}.dsum .dt{grid-column:1;grid-row:2;font-size:12.5px;color:var(--muted)}.dsum .ds{grid-column:1;grid-row:3;justify-content:flex-start}.dsum .dchev{grid-column:2;grid-row:1}.dgsum{padding:12px 14px;flex-wrap:wrap}.dbody{padding:4px 14px 14px}.dgrid{grid-template-columns:1fr}.dbar select{flex:1 1 45%}}"
    });
    document.head.appendChild(css);

    var sec = h("section", { class: "view", id: "v-direktori" });
    sec.innerHTML =
      '<div class="panel hidden" id="dEmpty"><h3>Direktori tempat & servis Batu Pahat</h3>' +
      '<p class="empty">Senarai prospek untuk team hubungi — restoran, kafe, penginapan, agro, kraf, spa dan lain-lain di seluruh daerah Batu Pahat.</p>' +
      '<button class="btn primary" type="button" id="dSeed1">Muatkan senarai awal</button></div>' +
      '<div id="dMain" class="hidden">' +
      '<div class="tiles" id="dStats"></div><div class="chips dchips" id="dChips" role="group" aria-label="Sektor AJK"></div>' +
      '<div class="panel"><div class="dbar">' +
      '<input type="search" id="dQ" placeholder="Cari nama, jalan, menu…" aria-label="Cari">' +
      '<select class="rsel" id="dKat" aria-label="Sektor"></select><select class="rsel" id="dKaw" aria-label="Kawasan"></select>' +
      '<select class="rsel" id="dSt" aria-label="Status"></select></div>' +
      '<div class="dbar"><label class="tg"><input type="checkbox" id="dTel"> Ada nombor telefon</label>' +
      '<label class="tg"><input type="checkbox" id="dSusul"> Susulan hari ini</label>' +
      '<label class="tg"><input type="checkbox" id="dAwam" checked> Papar lokasi kandungan (pantai, bukit…)</label>' +
      '<span style="flex:1"></span><button class="btn small primary" type="button" id="dAdd">+ Tambah</button>' +
      '<button class="btn small ghost" type="button" id="dTpl">Templat WhatsApp</button>' +
      '<button class="btn small ghost" type="button" id="dCsv">Muat turun CSV</button>' +
      '<button class="btn small ghost" type="button" id="dSeed2">Kemas kini senarai awal</button></div>' +
      '<p class="dtip">Direktori disusun ikut 10 sektor AJK TourismBP. Tekan WhatsApp untuk hantar mesej berdasarkan templat. Rekod akan ditanda "Sudah dihubungi" dan susulan ditetapkan 3 hari kemudian. Tekan nama sektor untuk buka senarai, tekan baris untuk butiran. Tempat yang sudah pernah ditempah ditanda \"Klien\".</p></div>' +
      '<p class="dcount" id="dCount"></p><div class="dlist" id="dList"></div>' +
      '<p style="text-align:center;margin:14px 0 70px"><button class="btn hidden" type="button" id="dMore"></button></p></div>';
    var main = document.querySelector("main"); main.appendChild(sec);
    if (location.hash === "#direktori") sec.classList.add("on");

    var ov = h("div", { class: "overlay", id: "dOv", role: "dialog", "aria-modal": "true", "aria-labelledby": "dFormTitle" });
    ov.innerHTML = '<form class="dialog" id="dForm"><h2 id="dFormTitle">Rekod</h2><div class="dgrid">' +
      '<div class="field full"><label for="dfN">Nama</label><input id="dfN" name="nama" required></div>' +
      '<div class="field"><label for="dfK">Sektor AJK</label><select id="dfK" name="kategori" required></select></div><div class="field"><label for="dfJ">Jenis</label><input id="dfJ" name="subkategori" list="dSubList" placeholder="cth. Kafe & Bakeri"></div>' +
      '<div class="field"><label for="dfW">Kawasan</label><input id="dfW" name="kawasan" list="dKawList" placeholder="cth. Parit Raja"></div>' +
      '<div class="field full"><label for="dfA">Alamat</label><input id="dfA" name="alamat"></div>' +
      '<div class="field"><label for="dfT">Telefon</label><input id="dfT" name="telefon" inputmode="tel" placeholder="012-345 6789"><span class="hint">Pisahkan beberapa nombor dengan /</span></div>' +
      '<div class="field"><label for="dfS">Media sosial / web</label><input id="dfS" name="sosial" placeholder="instagram.com/…"></div>' +
      '<div class="field"><label for="dfP">PIC team</label><select id="dfP" name="pic"></select></div>' +
      '<div class="field"><label for="dfU">Tarikh susulan</label><input id="dfU" name="susulan" type="date"></div>' +
      '<div class="field full"><label for="dfO">Nota (waktu operasi, menu, dll.)</label><input id="dfO" name="nota"></div>' +
      '<div class="field full"><label for="dfC">Catatan team (hasil perbualan)</label><textarea id="dfC" name="catatan" rows="3"></textarea></div>' +
      '<label class="tg full" style="font-size:13px;font-weight:600"><input type="checkbox" name="awam"> Lokasi kandungan awam (tiada pemilik untuk dihubungi)</label>' +
      '<div class="field full hidden" id="dLogWrap"><label>Sejarah hubungan</label><ul id="dLog"></ul></div></div>' +
      '<div class="dbar" style="margin-top:14px"><button class="btn danger" type="button" id="dDel">Padam</button><span style="flex:1"></span>' +
      '<button class="btn ghost" type="button" id="dCancel">Batal</button><button class="btn primary" type="submit">Simpan</button></div></form>' +
      '<datalist id="dKawList"></datalist><datalist id="dSubList"></datalist>';
    document.body.appendChild(ov);

    var tov = h("div", { class: "overlay", id: "dTplOv", role: "dialog", "aria-modal": "true", "aria-labelledby": "dTplH" });
    tov.innerHTML = '<form class="dialog" id="dTplForm"><h2 id="dTplH">Templat WhatsApp</h2>' +
      '<div class="field"><label for="dTplTxt">Mesej pertama kepada bisnes</label><textarea id="dTplTxt" rows="9"></textarea>' +
      '<span class="hint">{nama} = nama bisnes · {kawasan} = kawasan · {pic} = nama PIC team</span></div>' +
      '<div class="dbar" style="margin-top:14px"><button class="btn ghost" type="button" id="dTplReset">Guna templat asal</button><span style="flex:1"></span>' +
      '<button class="btn ghost" type="button" id="dTplX">Batal</button><button class="btn primary" type="submit">Simpan</button></div></form>';
    document.body.appendChild(tov);

    var st = $("#dSt"); st.appendChild(h("option", { value: "", text: "Semua status" })); STATUS.forEach(function (s) { st.appendChild(h("option", { value: s.k, text: s.t })); });
    $("#dQ").addEventListener("input", function () { f.q = this.value; shown = 60; render(); });
    $("#dKat").addEventListener("change", function () { f.kat = this.value; shown = 60; render(); });
    $("#dKaw").addEventListener("change", function () { f.kaw = this.value; shown = 60; render(); });
    st.addEventListener("change", function () { f.st = this.value; shown = 60; render(); });
    $("#dTel").addEventListener("change", function () { f.tel = this.checked; render(); });
    $("#dSusul").addEventListener("change", function () { f.susul = this.checked; render(); });
    $("#dAwam").addEventListener("change", function () { f.awam = this.checked; render(); });
    $("#dMore").addEventListener("click", function () { shown += 60; render(); });
    $("#dAdd").addEventListener("click", function () { openForm(null); });
    $("#dCsv").addEventListener("click", csv);
    $("#dTpl").addEventListener("click", openTpl);
    [$("#dSeed1"), $("#dSeed2")].forEach(function (b) { b.dataset.label = b.textContent; b.addEventListener("click", function () { seed(b); }); });
    $("#dForm").addEventListener("submit", submitForm);
    $("#dCancel").addEventListener("click", closeForm);
    $("#dDel").addEventListener("click", delItem);
    $("#dTplForm").addEventListener("submit", saveTpl);
    $("#dTplX").addEventListener("click", function () { $("#dTplOv").classList.remove("on"); });
    $("#dTplReset").addEventListener("click", function () { $("#dTplTxt").value = DEF_TPL; });
    [ov, tov].forEach(function (o) { o.addEventListener("click", function (e) { if (e.target === o) o.classList.remove("on"); }); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") { ov.classList.remove("on"); tov.classList.remove("on"); } });
  }

  function onRoute() { if ((location.hash || "") === "#direktori") render(); }

  document.addEventListener("DOMContentLoaded", function () {
    build();
    window.addEventListener("hashchange", onRoute);
    claude.use("db").then(function (d) {
      db = d;
      db.collection("direktori").onSnapshot(function (s) {
        items = s.docs.map(function (x) { return Object.assign({ id: x.id }, x.data()); });
        loaded = true;
        var dl = $("#dKawList"); dl.innerHTML = ""; uniq("kawasan").forEach(function (k) { dl.appendChild(h("option", { value: k })); });
        var sl = $("#dSubList"); sl.innerHTML = ""; uniq("subkategori").forEach(function (k) { sl.appendChild(h("option", { value: k })); });
        render();
      });
      db.collection("bookings").onSnapshot(function (s) { bookings = s.docs.map(function (x) { return x.data(); }); render(); });
      db.doc("config/team").onSnapshot(function (s) { team = s.exists && Array.isArray(s.data().names) ? s.data().names : []; });
      db.doc("config/direktori").onSnapshot(function (s) { cfg = s.exists ? s.data() : {}; });
    });
  });
})();
