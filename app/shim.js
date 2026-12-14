/* Lapisan sambungan: Sistem Admin asal (ditulis untuk Claude) berjalan di server sendiri.
   claude.use("db" | "user" | "downloads" | "mcp") dilayan oleh /admin/api.php. */
(function () {
  "use strict";
  var API = "api.php";
  function req(a, method, body) {
    return fetch(API + "?a=" + a, {
      method: method || "GET", credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json", "X-CSRF": window.TBP_CSRF } : { "X-CSRF": window.TBP_CSRF },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (r.status === 401) { location.reload(); throw new Error("login"); }
      return r.json().then(function (j) { if (!r.ok || j.ok === false) { var e = new Error(j.error || "error"); e.code = j.error; throw e; } return j; });
    });
  }

  /* ---- Simpanan tempatan + langganan ---- */
  var state = { docs: {}, requests: [] }, subs = [], lastSig = {}, loading = null;
  function sigOf(x) { return JSON.stringify(x); }
  function collDocs(c) {
    return Object.keys(state.docs).filter(function (p) { return p.indexOf(c + "/") === 0; }).sort().map(function (p) {
      var d = state.docs[p]; return { id: p.slice(c.length + 1), data: function () { return JSON.parse(JSON.stringify(d)); } };
    });
  }
  function emit(force) {
    subs.forEach(function (s) {
      var snap, sig;
      if (s.kind === "coll") { var ds = collDocs(s.key); sig = sigOf(ds.map(function (d) { return [d.id, d.data()]; })); snap = { docs: ds, size: ds.length, empty: !ds.length }; }
      else { var v = state.docs[s.key]; sig = sigOf(v === undefined ? null : v); snap = { exists: v !== undefined, id: s.key.split("/")[1], data: function () { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); } }; }
      if (force || s.sig !== sig) { s.sig = sig; try { s.next(snap); } catch (e) { console.error(e); } }
    });
  }
  function refresh() {
    if (loading) return loading;
    loading = req("dump").then(function (j) {
      var docs = {}; j.docs.forEach(function (d) { docs[d.path] = d.data; });
      state.docs = docs; state.requests = j.requests || []; emit(false);
    }, function (e) { subs.forEach(function (s) { if (s.err) try { s.err(e); } catch (x) {} }); }).then(function () { loading = null; });
    return loading;
  }
  setInterval(function () { if (!document.hidden) refresh(); }, 6000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });

  function write(ops) {
    /* kemas kini tempatan dahulu supaya paparan terus berubah */
    ops.forEach(function (o) {
      if (o.op === "delete") delete state.docs[o.path];
      else if (o.op === "set") state.docs[o.path] = JSON.parse(JSON.stringify(o.data));
      else state.docs[o.path] = Object.assign({}, state.docs[o.path] || {}, JSON.parse(JSON.stringify(o.data)));
    });
    emit(false);
    return req("write", "POST", { ops: ops }).then(function () { return refresh(); }, function (e) { refresh(); throw e; });
  }
  function docRef(path) {
    return {
      id: path.split("/")[1], path: path,
      set: function (d) { return write([{ op: "set", path: path, data: d }]); },
      update: function (d) { return write([{ op: "update", path: path, data: d }]); },
      delete: function () { return write([{ op: "delete", path: path }]); },
      get: function () { return refresh().then(function () { var v = state.docs[path]; return { exists: v !== undefined, data: function () { return v; } }; }); },
      onSnapshot: function (next, err) { var s = { kind: "doc", key: path, next: next, err: err }; subs.push(s); refresh().then(function () { emit(false); }); return function () { subs.splice(subs.indexOf(s), 1); }; }
    };
  }
  var db = {
    collection: function (c) {
      return {
        doc: function (id) { return docRef(c + "/" + id); },
        onSnapshot: function (next, err) { var s = { kind: "coll", key: c, next: next, err: err }; subs.push(s); refresh().then(function () { emit(false); }); return function () { subs.splice(subs.indexOf(s), 1); }; }
      };
    },
    doc: function (p) { return docRef(p); }
  };

  /* ---- Pengganti Google Drive: permohonan & kalendar pelanggan kini dalam server ---- */
  var mcp = {
    callTool: function (server, tool, args) {
      if (tool === "download_file_content") return refresh().then(function () { return { payload: JSON.stringify(state.requests) }; });
      if (tool === "create_file") {
        var cal = {}; try { cal = JSON.parse(args.textContent || "{}"); } catch (e) {}
        return req("kalendar", "POST", cal).then(function () { return { payload: { id: "kalendar" } }; });
      }
      if (tool === "search_files") return Promise.resolve({ payload: { files: [] } });
      return Promise.resolve({ payload: {} });
    }
  };
  var downloads = {
    save: function (o) {
      var blob = new Blob([o.data], { type: o.mimeType || "application/octet-stream" }), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = o.filename || "fail"; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      return Promise.resolve();
    }
  };
  var user = { can: function () { return Promise.resolve(true); }, name: window.TBP_USER };
  window.claude = { use: function (n) { return Promise.resolve({ db: db, mcp: mcp, downloads: downloads, user: user }[n] || null); } };

  /* ---- Menu akaun: backup, pulihkan, tukar kata laluan, log keluar ---- */
  function el(t, a, h) { var e = document.createElement(t); if (a) Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); if (h) e.innerHTML = h; return e; }
  function toastMsg(m) { var t = document.getElementById("toast"); if (t) { t.textContent = m; t.classList.add("on"); setTimeout(function () { t.classList.remove("on"); }, 3200); } else alert(m); }
  document.addEventListener("DOMContentLoaded", function () {
    var css = el("style", null, ".tbp-acc{position:fixed;left:14px;bottom:14px;z-index:60;font-family:Montserrat,system-ui,sans-serif}" +
      ".tbp-acc>button{border:0;border-radius:999px;background:#1E1A1B;color:#fff;font:600 13px Montserrat,sans-serif;padding:9px 14px;box-shadow:0 4px 14px rgba(0,0,0,.18);cursor:pointer}" +
      ".tbp-menu{position:absolute;left:0;bottom:46px;background:#fff;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.18);padding:8px;min-width:230px;display:none}" +
      ".tbp-menu.on{display:block}.tbp-menu .who{font-size:12px;color:#6F6663;padding:6px 10px 8px;border-bottom:1px solid #EEE6DE;margin-bottom:4px}" +
      ".tbp-menu button,.tbp-menu a{display:block;width:100%;text-align:left;border:0;background:none;font:600 14px Montserrat,sans-serif;color:#1E1A1B;padding:10px;border-radius:8px;cursor:pointer;text-decoration:none}" +
      ".tbp-menu button:hover,.tbp-menu a:hover{background:#F7F3EE}.tbp-menu .out{color:#C0150A}" +
      ".tbp-dlg{position:fixed;inset:0;background:rgba(30,26,27,.45);display:none;align-items:center;justify-content:center;z-index:80;padding:16px}.tbp-dlg.on{display:flex}" +
      ".tbp-dlg form{background:#fff;border-radius:14px;padding:20px;width:100%;max-width:360px;font-family:Montserrat,sans-serif}" +
      ".tbp-dlg h3{margin:0 0 10px;font-size:17px}.tbp-dlg label{display:block;font-size:13px;font-weight:600;margin:10px 0 5px}" +
      ".tbp-dlg input{width:100%;box-sizing:border-box;padding:10px;border:1.5px solid #E2D8CF;border-radius:9px;font:500 14px Montserrat,sans-serif}" +
      ".tbp-dlg .row{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}.tbp-dlg .row button{border:0;border-radius:9px;padding:10px 14px;font:700 14px Montserrat,sans-serif;cursor:pointer}" +
      ".tbp-dlg .p{background:#F1220F;color:#fff}.tbp-dlg .g{background:#F1ECE6}.tbp-dlg .msg{font-size:13px;color:#A3170B;margin-top:8px;min-height:1em}");
    document.head.appendChild(css);
    var wrap = el("div", { class: "tbp-acc" });
    var btn = el("button", { type: "button", "aria-haspopup": "true" }, "⚙ Akaun");
    var menu = el("div", { class: "tbp-menu", role: "menu" });
    menu.appendChild(el("div", { class: "who" }, "Log masuk sebagai <b></b>"));
    menu.querySelector("b").textContent = window.TBP_USER || "";
    var bBackup = el("a", { href: "api.php?a=backup", role: "menuitem" }, "⬇ Muat turun backup data");
    var bRestore = el("button", { type: "button", role: "menuitem" }, "⬆ Pulihkan dari backup…");
    var bPw = el("button", { type: "button", role: "menuitem" }, "🔑 Tukar kata laluan");
    var outForm = el("form", { method: "post", action: "./" });
    outForm.appendChild(el("input", { type: "hidden", name: "act", value: "logout" }));
    outForm.appendChild(el("input", { type: "hidden", name: "csrf", value: window.TBP_CSRF }));
    var bOut = el("button", { type: "submit", class: "out", role: "menuitem" }, "Log keluar");
    outForm.appendChild(bOut);
    [bBackup, bRestore, bPw, outForm].forEach(function (x) { menu.appendChild(x); });
    wrap.appendChild(btn); wrap.appendChild(menu); document.body.appendChild(wrap);
    btn.addEventListener("click", function (e) { e.stopPropagation(); menu.classList.toggle("on"); });
    document.addEventListener("click", function (e) { if (!wrap.contains(e.target)) menu.classList.remove("on"); });

    var file = el("input", { type: "file", accept: "application/json,.json", style: "display:none" });
    document.body.appendChild(file);
    bRestore.addEventListener("click", function () { menu.classList.remove("on"); file.click(); });
    file.addEventListener("change", function () {
      var f = file.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var j; try { j = JSON.parse(String(rd.result)); } catch (e) { toastMsg("Fail bukan JSON yang sah."); return; }
        req("restore", "POST", j).then(function (r) { toastMsg("Dipulihkan: " + r.docs + " rekod, " + r.permohonan + " permohonan."); refresh(); }, function () { toastMsg("Gagal memulihkan backup."); });
        file.value = "";
      };
      rd.readAsText(f);
    });

    var dlg = el("div", { class: "tbp-dlg", role: "dialog", "aria-modal": "true" },
      '<form><h3>Tukar kata laluan</h3><label>Kata laluan semasa</label><input type="password" name="old" required autocomplete="current-password">' +
      '<label>Kata laluan baharu (min. 10 aksara)</label><input type="password" name="new" required minlength="10" autocomplete="new-password">' +
      '<label>Ulang kata laluan baharu</label><input type="password" name="new2" required minlength="10" autocomplete="new-password">' +
      '<div class="msg"></div><div class="row"><button type="button" class="g">Batal</button><button type="submit" class="p">Simpan</button></div></form>');
    document.body.appendChild(dlg);
    var fm = dlg.querySelector("form"), msg = dlg.querySelector(".msg");
    bPw.addEventListener("click", function () { menu.classList.remove("on"); fm.reset(); msg.textContent = ""; dlg.classList.add("on"); fm.old.focus(); });
    dlg.querySelector(".g").addEventListener("click", function () { dlg.classList.remove("on"); });
    fm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (fm.new.value !== fm.new2.value) { msg.textContent = "Kata laluan baharu tidak sepadan."; return; }
      req("password", "POST", { old: fm.old.value, new: fm.new.value }).then(function () { dlg.classList.remove("on"); toastMsg("Kata laluan dikemas kini."); },
        function (er) { msg.textContent = er.code === "old" ? "Kata laluan semasa salah." : er.code === "short" ? "Kata laluan terlalu pendek." : "Tidak berjaya. Cuba lagi."; });
    });
  });
})();
