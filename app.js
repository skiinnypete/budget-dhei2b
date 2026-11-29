/* B2Finance – Oberfläche */
(function () {
  'use strict';
  var L = window.B2Logic;
  var KEY = 'b2finance.v1';
  var view = document.getElementById('view');
  var sheetRoot = document.getElementById('sheet-root');

  var saveFailed = false;
  var state = load();
  var ui = { tab: 'overview', month: L.currentPeriodKey(state, new Date()), query: '', chartSel: null };

  /* ---------- Speichern & Laden ---------- */
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { saveFailed = true; }
    if (!raw) return L.defaultState();
    try { return L.sanitizeState(JSON.parse(raw)); }
    catch (e) {
      // Beschädigte Daten NICHT überschreiben: erst als Kopie sichern.
      try { localStorage.setItem(KEY + '.beschaedigt', raw); } catch (e2) { /* nichts */ }
      return L.defaultState();
    }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); saveFailed = false; }
    catch (e) { saveFailed = true; }
  }

  /* ---------- Hilfsfunktionen ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(c) { return L.formatMoney(c, state.settings.currency); }
  function uid() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  var CHEVRON_L = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
  var CHEVRON_R = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';
  var CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  /* ---------- Darstellung (hell/dunkel) ---------- */
  function applyTheme() {
    var t = state.settings.theme;
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
    else document.documentElement.removeAttribute('data-theme');
    var dark = t === 'dark' || (t === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#1B2640' : '#F4F7FC');
  }

  /* ---------- Ansichten ---------- */
  var DATE_SHORT = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
  function rangeText(key) {
    var r = L.periodRange(state, key);
    var last = new Date(r.end.getFullYear(), r.end.getMonth(), r.end.getDate() - 1);
    return DATE_SHORT.format(r.start) + ' – ' + DATE_SHORT.format(last);
  }

  function monthNav() {
    return '<div class="month-nav">' +
      '<button class="icon-btn" data-action="month" data-delta="-1" aria-label="Vorheriger Monat">' + CHEVRON_L + '</button>' +
      '<div class="center"><button class="label" data-action="month-today" aria-label="Zum aktuellen Monat">' + esc(L.monthLabel(ui.month)) + '</button>' +
      '<button class="range" data-action="payday" aria-label="Zahltag für diesen Monat ändern">' + esc(rangeText(ui.month)) + ' · Zahltag ändern</button></div>' +
      '<button class="icon-btn" data-action="month" data-delta="1" aria-label="Nächster Monat">' + CHEVRON_R + '</button>' +
    '</div>';
  }

  function warnings() {
    var h = '';
    if (saveFailed) h += '<div class="notice warn"><b>Speichern nicht möglich.</b> Dein Browser blockiert gerade das Speichern. Bitte exportiere ein Backup (Einstellungen), damit nichts verloren geht.</div>';
    return h;
  }

  var SEARCH_ICON = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
  function pageHead(title) {
    return '<div class="page-head"><h1>' + title + '</h1><button class="icon-btn" data-action="tab" data-tab="search" aria-label="Suche">' + SEARCH_ICON + '</button></div>';
  }

  function potLabel(p) {
    return p.name + (p.shared ? ' (gemeinsam)' : '') + (p.type === 'percent' ? ' · ' + String(p.value).replace('.', ',') + ' %' : '');
  }
  function potRowsHtml(c) {
    if (!c.pots.length) return '<div class="row"><span class="k">Rücklagen</span><span class="v">− ' + esc(money(0)) + '</span></div>';
    return c.pots.map(function (p) {
      return '<div class="row"><span class="k">' + esc(potLabel(p)) + '</span><span class="v">− ' + esc(money(p.cents)) + '</span></div>';
    }).join('');
  }

  function viewOverview() {
    var m = L.readMonth(state, ui.month);
    var rates = L.ratesForMonth(state, ui.month);
    var c = L.computeMonth(m, rates);
    var today = new Date();
    var cur = L.currentPeriodKey(state, today);
    var h = pageHead('Übersicht') + warnings() + monthNav();

    if (!m.items.length && !rates.length) {
      h += '<div class="card empty"><h2>Los geht\'s</h2><p>Trag zuerst dein Gehalt und deine Fixkosten ein, dann rechnet B2Finance alles für dich aus.</p>' +
        '<button class="btn" data-action="tab" data-tab="items">Posten eintragen</button></div>';
      return h;
    }

    var noIncome = c.income === 0; // z. B. neuer Monat, in dem das Gehalt noch fehlt: kein Alarm
    var minus = c.free < 0 && !noIncome;
    h += '<div class="card hero' + (minus ? ' minus' : '') + '">' +
      '<div class="eyebrow">Frei verfügbar</div>' +
      '<div class="big">' + esc(money(c.free)) + '</div>';
    if (noIncome) h += '<div class="pill">Noch keine Einnahmen eingetragen</div>' +
      '<div class="sub">Trag dein Gehalt unter „Posten" ein, dann stimmt die Rechnung.</div>';
    else if (minus) h +='<div class="pill">Du bist im Minus – Ausgaben übersteigen die Einnahmen</div>';
    else if (ui.month >= cur) {
      var r = L.periodRange(state, ui.month);
      var pdText = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }).format(r.end);
      if (ui.month === cur) {
        var days = L.daysUntil(today, r.end);
        h += '<div class="pill">' + esc(money(L.dailyBudget(c.free, days))) + ' pro Tag</div>' +
          '<div class="sub">noch ' + days + (days === 1 ? ' Tag' : ' Tage') + ' bis zum nächsten Zahltag (' + esc(pdText) + ')</div>';
      } else {
        var total = L.daysUntil(r.start, r.end);
        h += '<div class="pill">' + esc(money(L.dailyBudget(c.free, total))) + ' pro Tag</div>' +
          '<div class="sub">Vorschau über ' + total + ' Tage – dieser Monat beginnt am ' + esc(new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }).format(r.start)) + '</div>';
      }
    }
    h += '</div>';

    h += '<div class="card"><div class="section-title">So kommt die Zahl zustande</div><div class="rows">' +
      '<div class="row"><span class="k">Einnahmen</span><span class="v">' + esc(money(c.income)) + '</span></div>' +
      '<div class="row"><span class="k">Fixkosten</span><span class="v">− ' + esc(money(c.fixed)) + '</span></div>' +
      '<div class="row"><span class="k">Raten (Später zahlen)</span><span class="v">− ' + esc(money(c.installments)) + '</span></div>' +
      '<div class="row"><span class="k">Variable Posten</span><span class="v">− ' + esc(money(c.variable)) + '</span></div>' +
      potRowsHtml(c) +
      '<div class="row total"><span class="k">Frei verfügbar</span><span class="v' + (minus ? ' neg' : '') + '">' + esc(money(c.free)) + '</span></div>' +
    '</div></div>';

    // Vorschau: was im nächsten Monat schon feststeht
    var nextKey = L.shiftMonth(ui.month, 1);
    var nm = L.readMonth(state, nextKey);
    var nc = L.computeMonth(nm, L.ratesForMonth(state, nextKey));
    var planned = nc.fixed + nc.installments;
    if (planned > 0) {
      var later = L.futureRates(state, nextKey);
      h += '<div class="card"><div class="section-title">Vorschau ' + esc(L.monthLabel(nextKey)) + '</div>' +
        '<div class="rows">' +
        '<div class="row"><span class="k">Fixkosten</span><span class="v">' + esc(money(nc.fixed)) + '</span></div>' +
        '<div class="row"><span class="k">Raten</span><span class="v">' + esc(money(nc.installments)) + '</span></div>' +
        '<div class="row total"><span class="k">Schon verplant</span><span class="v">' + esc(money(planned)) + '</span></div></div>' +
        (c.income > 0 ? '<div class="small" style="margin-top:8px">Das sind ' + Math.round(planned / c.income * 100) + ' % deiner Einnahmen aus diesem Monat.</div>' : '') +
        (later.count ? '<div class="small" style="margin-top:4px">Danach kommen noch ' + later.count + (later.count === 1 ? ' Rate' : ' Raten') + ' über ' + esc(money(later.total)) + '.</div>' : '') +
        '</div>';
    }

    if (c.expenseCount) {
      var pct =Math.round(c.expensePaidCount / c.expenseCount * 100);
      h += '<div class="card"><div class="section-title">Bezahlt</div>' +
        '<div><b>' + c.expensePaidCount + ' von ' + c.expenseCount + '</b> Ausgaben abgehakt</div>' +
        '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
        '<div class="small">Noch offen: ' + esc(money(c.openCents)) + '</div></div>';
    }
    return h;
  }

  function itemRow(i) {
    return '<div class="item' + (i.paid ? ' paid' : '') + '">' +
      '<button class="check" data-action="toggle" data-id="' + esc(i.id) + '" aria-pressed="' + i.paid + '" aria-label="' + (i.type === 'income' ? 'Eingegangen' : 'Bezahlt') + ': ' + esc(i.name) + '">' + CHECK + '</button>' +
      '<button class="main" data-action="edit" data-id="' + esc(i.id) + '"><span class="name">' + esc(i.name) + '</span><span class="amt">' + esc(money(i.cents)) + '</span></button>' +
    '</div>';
  }

  function rateRow(r) {
    var sub = 'Rate ' + r.index + ' von ' + r.count + (r.provider ? ' · ' + r.provider : '');
    return '<div class="item' + (r.paid ? ' paid' : '') + '">' +
      '<button class="check" data-action="toggle-rate" data-id="' + esc(r.id) + '" aria-pressed="' + r.paid + '" aria-label="Bezahlt: ' + esc(r.name) + ', ' + esc(sub) + '">' + CHECK + '</button>' +
      '<button class="main" data-action="edit-plan" data-id="' + esc(r.id) + '"><span class="name">' + esc(r.name) + '<small class="sub-line">' + esc(sub) + '</small></span><span class="amt">' + esc(money(r.cents)) + '</span></button>' +
    '</div>';
  }

  function potRow(p) {
    var sub = (p.shared ? 'Gemeinsam' : 'Für mich') + ' · ' + (p.type === 'percent' ? String(p.value).replace('.', ',') + ' % vom Gehalt' : 'fest pro Monat') + (p.partner ? ' · Partner +' + money(p.partner) : '');
    return '<div class="item' + (p.paid ? ' paid' : '') + '">' +
      '<button class="check" data-action="toggle-pot" data-id="' + esc(p.id) + '" aria-pressed="' + p.paid + '" aria-label="Eingezahlt: ' + esc(p.name) + '">' + CHECK + '</button>' +
      '<button class="main" data-action="edit-pot" data-id="' + esc(p.id) + '"><span class="name">' + esc(p.name) + '<small class="sub-line">' + esc(sub) + '</small></span><span class="amt">' + esc(money(p.cents)) + '</span></button>' +
    '</div>';
  }

  function viewItems() {
    var m = L.readMonth(state, ui.month);
    var rates = L.ratesForMonth(state, ui.month);
    var c = L.computeMonth(m, rates);
    var sections = [
      { type: 'income', title: 'Einnahmen', add: '+ Einnahme hinzufügen', sum: c.income },
      { type: 'fixed', title: 'Fixkosten', add: '+ Fixkosten hinzufügen', sum: c.fixed },
      { type: 'rate', title: 'Raten (Später zahlen)', add: '+ Ratenzahlung hinzufügen', sum: c.installments },
      { type: 'variable', title: 'Variable Posten', add: '+ Posten hinzufügen', sum: c.variable }
    ];
    var h = pageHead('Posten') + warnings() + monthNav();
    sections.forEach(function (s) {
      var rows = s.type === 'rate' ? rates.map(rateRow) : m.items.filter(function (i) { return i.type === s.type; }).map(itemRow);
      h += '<div class="card"><div class="row" style="border:0;padding:0 2px 6px"><span class="section-title" style="margin:0">' + s.title + '</span><span class="v">' + esc(money(s.sum)) + '</span></div>';
      h += rows.join('');
      h += s.type === 'rate'
        ? '<button class="add-btn" data-action="add-plan">' + s.add + '</button></div>'
        : '<button class="add-btn" data-action="add" data-type="' + s.type + '">' + s.add + '</button></div>';
    });
    h += '<div class="card"><div class="row" style="border:0;padding:0 2px 6px"><span class="section-title" style="margin:0">Rücklagen</span><span class="v">' + esc(money(c.reserve)) + '</span></div>';
    h += c.pots.map(potRow).join('');
    h += '<button class="add-btn" data-action="add-pot">+ Rücklage hinzufügen</button></div>';
    return h;
  }

  function viewPots() {
    var cur = L.currentPeriodKey(state, new Date());
    var m = L.readMonth(state, cur);
    var c = L.computeMonth(m, L.ratesForMonth(state, cur));
    var h = pageHead('Rücklagen') + warnings();
    if (!c.pots.length) {
      return h + '<div class="card empty"><h2>Noch keine Rücklage</h2><p>Lege einen Topf an, zum Beispiel „Urlaub" oder „Notgroschen", trag den aktuellen Stand ein, und B2Finance rechnet ihn jeden Monat weiter.</p>' +
        '<button class="btn" data-action="add-pot" data-now="1">Rücklage hinzufügen</button></div>';
    }
    var infos = c.pots.map(function (p) { return { pot: p, b: L.potBalance(state, p.id, cur) }; });
    var total = infos.reduce(function (a, i) { return a + i.b.balance; }, 0);
    h += '<div class="card hero"><div class="eyebrow">Gesamt in Rücklagen</div><div class="big">' + esc(money(total)) + '</div>' +
      '<div class="sub">Stand bis ' + esc(L.monthLabel(cur)) + ' · gezählt werden Monate, in denen „eingezahlt" abgehakt ist</div></div>';
    infos.forEach(function (i) {
      var p = i.pot, b = i.b;
      var hist = b.history.slice(-6).reverse();
      var now = hist.length && hist[0].key === cur ? hist[0] : null;
      var plan = now ? now.own + now.partner : 0;
      var split = p.shared && now && now.partner ? ' (du ' + money(now.own) + ' · Partner ' + money(now.partner) + ')' : '';
      h += '<div class="card"><div class="row" style="border:0;padding:0 2px 4px"><div><div class="pot-name">' + esc(p.name) + '</div>' +
        '<div class="small">' + (p.shared ? 'Gemeinsamer Topf' : 'Nur für mich') + '</div></div>' +
        '<button class="icon-btn" data-action="edit-pot" data-now="1" data-id="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' bearbeiten"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button></div>' +
        '<div class="pot-balance">' + esc(money(b.balance)) + '</div>';
      if (b.start.cents > 0) h += '<div class="small">Startstand ' + esc(money(b.start.cents)) + ' · ab ' + esc(L.monthLabel(b.start.month || cur)) + '</div>';
      h += '<div class="pot-month ' + (now && now.paid ? 'done' : '') + '"><div class="pot-month-text"><b>' + esc(L.monthLabel(cur)) + '</b>' +
        '<div class="pot-plan">+ ' + esc(money(plan)) + '</div>' +
        '<div class="small">' + (now && now.paid ? 'eingezahlt' : 'noch offen') + (split ? ' · ' + esc(split.trim().replace(/^\(|\)$/g, '')) : '') + '</div></div>' +
        '<button class="btn secondary pot-btn" data-action="pot-paid" data-id="' + esc(p.id) + '">' + (now && now.paid ? 'Rückgängig' : 'Eingezahlt') + '</button></div>';
      if (hist.length > 1 || (hist.length === 1 && !now)) {
        h += '<details class="table-view"><summary>Einzahlungen der letzten Monate</summary><div class="rows">' + hist.map(function (x) {
          return '<div class="row"><span class="k">' + esc(L.monthLabel(x.key)) + (x.paid ? '' : ' · offen') + '</span><span class="v">+ ' + esc(money(x.own + x.partner)) + '</span></div>';
        }).join('') + '</div></details>';
      }
      h += '</div>';
    });
    h += '<button class="add-btn" data-action="add-pot" data-now="1">+ Rücklage hinzufügen</button>';
    return h;
  }

  function viewSettings() {
    var s = state.settings;
    var known = L.CURRENCIES.some(function (c) { return c.code === s.currency; });
    var opts = L.CURRENCIES.map(function (c) {
      return '<option value="' + c.code + '"' + (c.code === s.currency ? ' selected' : '') + '>' + esc(c.code + ' – ' + c.name) + '</option>';
    }).join('') + '<option value="__other"' + (known ? '' : ' selected') + '>Andere …</option>';

    var backupInfo = s.lastBackup
      ? 'Letztes Backup: ' + new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(s.lastBackup))
      : 'Noch kein Backup erstellt.';
    var hasData = Object.keys(state.months).length > 0 || state.plans.length > 0;
    var staleDays = s.lastBackup ? (Date.now() - Date.parse(s.lastBackup)) / 864e5 : Infinity;
    var backupWarn = hasData && staleDays > 30;

    var h = '<h1>Einstellungen</h1>' + warnings();
    h += '<div class="card"><div class="section-title">Geld</div>' +
      '<label class="field"><span>Währung</span><select class="input" data-change="currency">' + opts + '</select></label>' +
      (known ? '' : '<label class="field"><span>Eigener Währungscode (3 Buchstaben)</span><input class="input" data-change="currency-custom" value="' + esc(s.currency) + '" maxlength="3" autocapitalize="characters"></label>') +
      '<label class="field"><span>Standard-Zahltag (Tag im Monat)</span><input class="input" type="number" inputmode="numeric" min="1" max="31" data-change="payday" value="' + s.paydayDay + '"></label>' +
      '<p class="small" style="margin:0">Ein Monat läuft von Zahltag zu Zahltag. Kam das Gehalt mal am 26. oder 28., ändere den Zahltag direkt beim Monat (Übersicht oder Posten, unter dem Monatsnamen).</p></div>';

    h += '<div class="card"><div class="section-title">Darstellung</div><div class="seg" role="group" aria-label="Darstellung">' +
      [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']].map(function (t) {
        return '<button data-action="theme" data-theme="' + t[0] + '" class="' + (s.theme === t[0] ? 'active' : '') + '">' + t[1] + '</button>';
      }).join('') + '</div></div>';

    h += '<div class="card"><div class="section-title">Backup</div>' +
      '<p class="small" style="margin-top:0">Deine Daten liegen nur auf diesem iPhone. Mit dem Backup kannst du sie sichern, z. B. in „Dateien" oder iCloud, und bei einem neuen Handy wieder einspielen.</p>' +
      (backupWarn ? '<div class="notice warn">Dein letztes Backup ist älter als 30 Tage.</div>' : '') +
      '<p class="small">' + esc(backupInfo) + '</p>' +
      '<button class="btn" data-action="export">Backup exportieren</button>' +
      '<button class="btn secondary" data-action="import">Backup importieren</button>' +
      '<input type="file" id="import-file" accept="application/json,.json" hidden></div>';

    h += '<p class="small" style="text-align:center">B2Finance · Version 0.7 · Alle Daten bleiben auf deinem Gerät.</p>';
    return h;
  }

  var TYPE_LABELS = { income: 'Einnahme', fixed: 'Fixkosten', variable: 'Variabler Posten', rate: 'Ratenzahlung' };
  var MONTH_SHORT = function (key) {
    var p = key.split('-').map(Number);
    return new Intl.DateTimeFormat('de-DE', { month: 'short', year: 'numeric' }).format(new Date(p[0], p[1] - 1, 1));
  };

  function viewSearch() {
    return '<h1>Suche</h1>' + warnings() +
      '<label class="field"><span class="sr-only">Suchbegriff</span><input class="input" id="search-input" type="search" placeholder="Name, Anbieter oder Betrag …" autocomplete="off" autocapitalize="off" value="' + esc(ui.query) + '"></label>' +
      '<div id="search-results">' + searchResultsHtml() + '</div>';
  }

  function searchResultsHtml() {
    var q = ui.query.trim();
    if (!q) return '<div class="empty"><p>Such in allen Monaten nach Posten, Raten oder Beträgen, zum Beispiel „Miete" oder „Klarna".</p></div>';
    var res = L.searchAll(state, q);
    if (!res.length) return '<div class="empty"><h2>Nichts gefunden</h2><p>Zu „' + esc(q) + '" gibt es keinen Eintrag.</p></div>';
    return res.map(function (g) {
      var go = g.kind === 'plan' ? g.months[0] : g.last.key;
      var sub = TYPE_LABELS[g.type] + ' · ' + (g.kind === 'plan'
        ? g.count + ' Raten, ' + MONTH_SHORT(g.months[0]) + ' – ' + MONTH_SHORT(g.months[g.months.length - 1]) + (g.provider ? ' · ' + g.provider : '')
        : g.months.length + (g.months.length === 1 ? ' Monat' : ' Monate') + ', zuletzt ' + MONTH_SHORT(g.last.key));
      return '<button class="card result" data-action="goto" data-month="' + go + '">' +
        '<span class="result-main"><span class="name">' + esc(g.name) + '</span><span class="small">' + esc(sub) + '</span></span>' +
        '<span class="result-amt"><b>' + esc(money(g.total)) + '</b><span class="small">insgesamt</span></span></button>';
    }).join('');
  }

  /* ---------- Diagramme ---------- */
  function monthValues(key) {
    var m = L.readMonth(state, key);
    var c = L.computeMonth(m, L.ratesForMonth(state, key));
    return { income: c.income, fixed: c.fixed, rate: c.installments, variable: c.variable, reserve: c.reserve, free: c.free };
  }
  function hasNumbers(v) { return v.income + v.fixed + v.rate + v.variable + v.reserve > 0; }

  function chartMonths() {
    var list = [];
    for (var i = 5; i >= 0; i--) {
      var key = L.shiftMonth(ui.month, -i);
      var p = key.split('-').map(Number), d = new Date(p[0], p[1] - 1, 1);
      list.push({
        key: key, values: monthValues(key), full: L.monthLabel(key),
        label: new Intl.DateTimeFormat('de-DE', { month: 'short' }).format(d).replace('.', '')
      });
    }
    while (list.length && !hasNumbers(list[0].values)) list.shift(); // Monate vor dem ersten Eintrag weglassen
    return list;
  }

  function viewCharts() {
    var h = pageHead('Diagramme') + warnings() + monthNav();
    var v = monthValues(ui.month);
    h += '<div class="card"><div class="section-title">Wohin geht das Geld?</div>' +
      '<div class="small" style="margin:-4px 0 6px">' + esc(L.monthLabel(ui.month)) + ' – Aufteilung der Einnahmen</div>' +
      (hasNumbers(v) ? B2Charts.splitHtml(v, money) : '<p class="small">Für diesen Monat gibt es noch keine Zahlen.</p>') + '</div>';

    var months = chartMonths();
    h += '<div class="card"><div class="section-title">Verlauf über die Monate</div>';
    if (months.length < 2) {
      h += '<p class="small">Der Verlauf erscheint, sobald mindestens zwei Monate Zahlen enthalten. Blättere oben in einen Folgemonat, dort werden Fixkosten, Gehalt und Raten automatisch übernommen.</p>';
    } else {
      var sel = months.some(function (m) { return m.key === ui.chartSel; }) ? ui.chartSel : (months.some(function (m) { return m.key === ui.month; }) ? ui.month : months[months.length - 1].key);
      h += '<div id="chart-columns">' + B2Charts.columnsHtml(months, sel, money) + '</div>';
    }
    return h + '</div>';
  }

  function render() {
    var html = ui.tab === 'items' ? viewItems() : ui.tab === 'settings' ? viewSettings() : ui.tab === 'search' ? viewSearch() : ui.tab === 'charts' ? viewCharts() : ui.tab === 'pots' ? viewPots() : viewOverview();
    view.innerHTML = html;
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === ui.tab);
      if (b.getAttribute('data-tab') === ui.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }

  /* ---------- Eingabefenster (Sheets) ---------- */
  function openSheet(html, setup) {
    closeSheet();
    var bd = document.createElement('div');
    bd.className = 'backdrop';
    bd.innerHTML = '<div class="sheet" role="dialog" aria-modal="true">' + html + '</div>';
    bd.addEventListener('click', function (e) { if (e.target === bd) closeSheet(); });
    sheetRoot.appendChild(bd);
    if (setup) setup(bd);
    var first = bd.querySelector('input:not([type=hidden]), select');
    if (first) first.focus();
    return bd;
  }
  function closeSheet() { sheetRoot.innerHTML = ''; }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });

  var TYPE_NAMES = { income: 'Einnahme', fixed: 'Fixkosten', variable: 'Variabler Posten' };

  function openItemSheet(type, id) {
    var m = L.readMonth(state, ui.month);
    var item = id ? m.items.filter(function (i) { return i.id === id; })[0] : null;
    if (id && !item) return;
    var h = '<h2>' + (item ? TYPE_NAMES[item.type] + ' bearbeiten' : TYPE_NAMES[type] + ' hinzufügen') + '</h2>' +
      '<div id="sheet-error"></div>' +
      '<label class="field"><span>Name</span><input class="input" id="f-name" maxlength="80" autocomplete="off" placeholder="' + (type === 'income' ? 'z. B. Gehalt' : type === 'fixed' ? 'z. B. Miete' : 'z. B. Einkauf') + '" value="' + (item ? esc(item.name) : '') + '"></label>' +
      '<label class="field"><span>Betrag (' + esc(state.settings.currency) + ')</span><input class="input" id="f-amount" inputmode="decimal" autocomplete="off" placeholder="0,00" value="' + (item ? L.centsToInput(item.cents) : '') + '"></label>' +
      '<div id="dupe"></div>' +
      '<button class="btn" id="f-save">Speichern</button>' +
      (item ? '<button class="btn danger" id="f-delete">Löschen</button>' : '') +
      '<button class="btn secondary" id="f-cancel">Abbrechen</button>';
    openSheet(h, function (bd) {
      var t = item ? item.type : type;
      function err(msg) { bd.querySelector('#sheet-error').innerHTML = '<div class="error">' + esc(msg) + '</div>'; }
      bd.querySelector('#f-cancel').onclick = closeSheet;
      bd.querySelector('#f-save').onclick = function () {
        var name = bd.querySelector('#f-name').value.trim();
        var cents = L.parseAmountToCents(bd.querySelector('#f-amount').value);
        if (!name) return err('Bitte gib einen Namen ein.');
        if (cents === null || cents <= 0) return err('Bitte gib einen gültigen Betrag größer als 0 ein, z. B. 37,50.');
        var mm = L.ensureMonth(state, ui.month);
        if (item) {
          var it = mm.items.filter(function (i) { return i.id === item.id; })[0];
          it.name = name; it.cents = cents;
        } else {
          mm.items.push({ id: uid(), type: t, name: name, cents: cents, paid: false });
        }
        save(); closeSheet(); render();
      };
      var del = bd.querySelector('#f-delete');
      if (del) del.onclick = function () {
        if (!confirm('„' + item.name + '" wirklich löschen?')) return;
        var mm = L.ensureMonth(state, ui.month);
        mm.items = mm.items.filter(function (i) { return i.id !== item.id; });
        save(); closeSheet(); render();
      };
      // Hinweis, wenn ein Posten mit gleichem Namen in diesem Monat schon existiert
      if (!item) bd.querySelector('#f-name').addEventListener('input', function (e) {
        var v = e.target.value.trim().toLowerCase();
        var hit = v && m.items.filter(function (i) { return i.name.trim().toLowerCase() === v; })[0];
        var rate = !hit && v && L.ratesForMonth(state, ui.month).filter(function (r) { return r.name.trim().toLowerCase() === v; })[0];
        var found = hit ? { name: hit.name, kind: TYPE_NAMES[hit.type], cents: hit.cents } : rate ? { name: rate.name, kind: 'Ratenzahlung', cents: rate.cents } : null;
        bd.querySelector('#dupe').innerHTML = found ? '<div class="notice">Achtung: „' + esc(found.name) + '" gibt es in diesem Monat schon (' + esc(found.kind) + ', ' + esc(money(found.cents)) + ').</div>' : '';
      });
    });
  }

  var PROVIDERS = ['Klarna', 'PayPal', 'Ratepay', 'Afterpay', 'Santander', 'Amazon', 'Otto', 'Zalando'];

  function openPlanSheet(id) {
    var plan = id ? state.plans.filter(function (p) { return p.id === id; })[0] : null;
    if (id && !plan) return;
    var startOpts = [];
    var base = plan ? plan.start : ui.month;
    for (var d = -6; d <= 18; d++) {
      var k = L.shiftMonth(base, d);
      startOpts.push('<option value="' + k + '"' + (d === 0 ? ' selected' : '') + '>' + esc(L.monthLabel(k)) + '</option>');
    }
    var cur = esc(state.settings.currency);
    var h = '<h2>' + (plan ? 'Ratenzahlung bearbeiten' : 'Ratenzahlung hinzufügen') + '</h2>' +
      '<div id="sheet-error"></div>' +
      '<label class="field"><span>Wofür?</span><input class="input" id="p-name" maxlength="80" autocomplete="off" placeholder="z. B. Kopfhörer" value="' + (plan ? esc(plan.name) : '') + '"></label>' +
      '<label class="field"><span>Anbieter (optional)</span><input class="input" id="p-provider" maxlength="40" list="providers" autocomplete="off" placeholder="z. B. Klarna" value="' + (plan ? esc(plan.provider) : '') + '"></label>' +
      '<datalist id="providers">' + PROVIDERS.map(function (p) { return '<option value="' + p + '">'; }).join('') + '</datalist>' +
      '<label class="field"><span>Betrag pro Rate (' + cur + ')</span><input class="input" id="p-cents" inputmode="decimal" autocomplete="off" placeholder="37,50" value="' + (plan ? L.centsToInput(plan.cents) : '') + '"></label>' +
      '<label class="field"><span>Anzahl Raten</span><input class="input" id="p-count" type="number" inputmode="numeric" min="1" max="120" placeholder="4" value="' + (plan ? plan.count : '') + '"></label>' +
      '<label class="field"><span>Rate 1 gehört zum Monat</span><select class="input" id="p-start">' + startOpts.join('') + '</select></label>' +
      '<label class="field"><span>Davon schon bezahlt (Anzahl Raten)</span><input class="input" id="p-paid" type="number" inputmode="numeric" min="0" max="120" placeholder="0" value="' + (plan ? L.planPaidCount(plan) : '') + '">' +
      '<span class="small" style="font-weight:400;margin-top:6px">Beispiel: Die erste Rate ist schon vom Dezember-Gehalt abgegangen → 1 eintragen. Dann steht im Januar die zweite Rate offen an.</span></label>' +
      '<label class="field"><span>Zinsen/Gebühren pro Rate (optional, ' + cur + ')</span><input class="input" id="p-fee" inputmode="decimal" autocomplete="off" placeholder="0,00" value="' + (plan && plan.feeCents ? L.centsToInput(plan.feeCents) : '') + '"></label>' +
      '<label class="field"><span>Einmalgebühr (optional, kommt auf die erste Rate, ' + cur + ')</span><input class="input" id="p-setup" inputmode="decimal" autocomplete="off" placeholder="0,00" value="' + (plan && plan.setupCents ? L.centsToInput(plan.setupCents) : '') + '"></label>' +
      '<div id="p-preview" class="notice" hidden></div>' +
      '<button class="btn" id="p-save">Speichern</button>' +
      (plan ? '<button class="btn danger" id="p-delete">Löschen</button>' : '') +
      '<button class="btn secondary" id="p-cancel">Abbrechen</button>';
    openSheet(h, function (bd) {
      function $(s) { return bd.querySelector(s); }
      function read() {
        var cents = L.parseAmountToCents($('#p-cents').value);
        var count = parseInt($('#p-count').value, 10);
        var feeRaw = $('#p-fee').value.trim(), setupRaw = $('#p-setup').value.trim();
        var fee = feeRaw ? L.parseAmountToCents(feeRaw) : 0, setup = setupRaw ? L.parseAmountToCents(setupRaw) : 0;
        var paidRaw = $('#p-paid').value.trim();
        var paid = paidRaw === '' ? 0 : Number(paidRaw);
        if (!Number.isInteger(paid) || paid < 0) paid = NaN;
        return { cents: cents, count: count, fee: fee, setup: setup, start: $('#p-start').value, paid: paid };
      }
      var initialPaid = plan ? L.planPaidCount(plan) : 0;
      function preview() {
        var v = read(), box = $('#p-preview');
        if (!v.cents || !(v.count >= 1 && v.count <= 120) || v.fee === null || v.setup === null) { box.hidden = true; return; }
        var p = { cents: v.cents, feeCents: v.fee, setupCents: v.setup, count: v.count, start: v.start, paid: {} };
        box.hidden = false;
        var text = v.count + ' × ' + money(v.cents + v.fee) + (v.setup ? ' + ' + money(v.setup) + ' Einmalgebühr' : '') + ' = ' + money(L.planTotal(p)) + ' insgesamt · letzte Rate im ' + L.monthLabel(L.planEndMonth(p));
        if (v.paid >= 1 && v.paid <= v.count) {
          L.setPlanPaidCount(p, v.paid);
          var open = L.planOpen(p);
          text += '. Schon bezahlt: ' + v.paid + ' · noch offen: ' + open.count + (open.count === 1 ? ' Rate' : ' Raten') + ' über ' + money(open.cents);
        }
        box.textContent = text;
      }
      Array.prototype.forEach.call(bd.querySelectorAll('input, select'), function (el) { el.addEventListener('input', preview); el.addEventListener('change', preview); });
      preview();
      function err(msg) { $('#sheet-error').innerHTML = '<div class="error">' + esc(msg) + '</div>'; }
      $('#p-cancel').onclick = closeSheet;
      $('#p-save').onclick = function () {
        var name = $('#p-name').value.trim(), v = read();
        if (!name) return err('Bitte gib an, wofür die Ratenzahlung ist.');
        if (v.cents === null || v.cents <= 0) return err('Bitte gib einen gültigen Betrag pro Rate ein, z. B. 37,50.');
        if (!(v.count >= 1 && v.count <= 120)) return err('Bitte gib eine Anzahl Raten zwischen 1 und 120 ein.');
        if (v.fee === null || v.setup === null) return err('Zinsen/Gebühren bitte als Betrag eingeben, z. B. 1,50 – oder leer lassen.');
        if (isNaN(v.paid) || v.paid > v.count) return err('„Schon bezahlt" muss eine ganze Zahl zwischen 0 und ' + v.count + ' sein.');
        var data = { name: name, provider: $('#p-provider').value.trim(), cents: v.cents, count: v.count, start: v.start, feeCents: v.fee, setupCents: v.setup };
        if (plan) {
          Object.keys(data).forEach(function (k) { plan[k] = data[k]; });
          if (v.paid !== initialPaid) L.setPlanPaidCount(plan, v.paid); // nur wenn du die Zahl geändert hast, sonst bleiben deine Haken
        } else {
          data.id = uid(); data.paid = {}; L.setPlanPaidCount(data, v.paid); state.plans.push(data);
        }
        save(); closeSheet(); render();
      };
      var del = $('#p-delete');
      if (del) del.onclick = function () {
        if (!confirm('„' + plan.name + '" mit allen ' + plan.count + ' Raten löschen?\n\nDie Ratenzahlung verschwindet dann aus ALLEN Monaten, auch aus vergangenen.')) return;
        state.plans = state.plans.filter(function (p) { return p.id !== plan.id; });
        save(); closeSheet(); render();
      };
    });
  }

  var POT_NAMES = ['Rücklage', 'Urlaub', 'Notgroschen', 'Auto', 'Geschenke'];

  function openPotSheet(id) {
    var m = L.readMonth(state, ui.month);
    var pot = id ? L.potsOf(m).filter(function (p) { return p.id === id; })[0] : null;
    if (id && !pot) return;
    var type = pot ? pot.type : 'fixed';
    var shared = pot ? pot.shared === true : false;
    var newId = uid();
    var startInfo = pot ? L.potStartInfo(state, pot.id) : { cents: 0, month: null };
    var h = '<h2>' + (pot ? 'Rücklage bearbeiten' : 'Rücklage hinzufügen') + '</h2><div id="sheet-error"></div>' +
      '<label class="field"><span>Name</span><input class="input" id="r-name" maxlength="40" list="pot-names" autocomplete="off" placeholder="z. B. Urlaub" value="' + (pot ? esc(pot.name) : '') + '"></label>' +
      '<datalist id="pot-names">' + POT_NAMES.map(function (n) { return '<option value="' + n + '">'; }).join('') + '</datalist>' +
      '<div class="field"><span>Für wen?</span><div class="seg" role="group"><button data-who="own">Für mich</button><button data-who="shared">Gemeinsam</button></div>' +
      '<span id="r-who-note" class="small" style="font-weight:400;margin-top:-4px"></span></div>' +
      '<div class="field"><span>Wie wird eingezahlt?</span><div class="seg" role="group" style="margin-bottom:0"><button data-rtype="fixed">Fester Betrag</button><button data-rtype="percent">Prozent</button></div></div>' +
      '<label class="field"><span id="r-label"></span><input class="input" id="r-value" inputmode="decimal" autocomplete="off"></label>' +
      '<label class="field" id="r-partner-field"><span>Betrag deines Partners / deiner Partnerin pro Monat (optional)</span><input class="input" id="r-partner" inputmode="decimal" autocomplete="off" placeholder="0,00" value="' + (pot && pot.partner ? L.centsToInput(pot.partner) : '') + '">' +
      '<span class="small" style="font-weight:400;margin-top:6px">Wird nicht von deinem Budget abgezogen, sondern nur im Stand des Topfes mitgezählt. Gibt einer mal mehr dazu, änderst du den Betrag einfach für diesen Monat.</span></label>' +
      '<label class="field"><span>Startstand im Topf (optional)</span><input class="input" id="r-start" inputmode="decimal" autocomplete="off" placeholder="0,00" value="' + (startInfo.cents ? L.centsToInput(startInfo.cents) : '') + '">' +
      '<span class="small" style="font-weight:400;margin-top:6px">Wie viel ist VOR den Einzahlungen im ' + esc(L.monthLabel(startInfo.month || ui.month)) + ' schon im Topf?</span></label>' +
      '<p class="small" style="margin-top:-4px">Gilt für diesen Monat und für neue Folgemonate. Monate, in denen schon Zahlen stehen, bleiben unverändert.</p>' +
      '<button class="btn" id="r-save">Speichern</button>' +
      (pot ? '<button class="btn danger" id="r-delete">Löschen</button>' : '') +
      '<button class="btn secondary" id="r-cancel">Abbrechen</button>';
    openSheet(h, function (bd) {
      function $(s) { return bd.querySelector(s); }
      var input = $('#r-value');
      function paint() {
        Array.prototype.forEach.call(bd.querySelectorAll('[data-rtype]'), function (b) { b.classList.toggle('active', b.getAttribute('data-rtype') === type); });
        Array.prototype.forEach.call(bd.querySelectorAll('[data-who]'), function (b) { b.classList.toggle('active', (b.getAttribute('data-who') === 'shared') === shared); });
        $('#r-label').textContent = type === 'percent' ? 'Prozent der Einnahmen' : 'Betrag pro Monat (' + state.settings.currency + ')';
        $('#r-partner-field').hidden = !shared;
        $('#r-who-note').textContent = shared ? 'Trag hier DEINEN Anteil ein. Zahlt ihr zusammen 100 € ein und jeder die Hälfte, ist das bei dir 50 €.' : '';
      }
      input.value = pot ? (pot.type === 'percent' ? String(pot.value).replace('.', ',') : L.centsToInput(pot.value)) : '';
      paint();
      Array.prototype.forEach.call(bd.querySelectorAll('[data-rtype]'), function (b) {
        b.onclick = function () {
          var next = b.getAttribute('data-rtype');
          if (next !== type) { type = next; input.value = type === 'percent' ? '10' : ''; paint(); }
        };
      });
      Array.prototype.forEach.call(bd.querySelectorAll('[data-who]'), function (b) { b.onclick = function () { shared = b.getAttribute('data-who') === 'shared'; paint(); }; });
      function err(msg) { $('#sheet-error').innerHTML = '<div class="error">' + esc(msg) + '</div>'; }
      $('#r-cancel').onclick = closeSheet;
      $('#r-save').onclick = function () {
        var name = $('#r-name').value.trim(), val;
        if (!name) return err('Bitte gib einen Namen ein, z. B. Urlaub.');
        if (type === 'percent') {
          var n = L.parseAmountToCents(input.value); // 10,5 -> 1050 -> 10,5 %
          val = n === null ? null : n / 100;
          if (val === null || val > 100) return err('Bitte gib einen Prozentwert zwischen 0 und 100 ein.');
        } else {
          val = L.parseAmountToCents(input.value);
          if (val === null) return err('Bitte gib einen gültigen Betrag ein, z. B. 100,00.');
        }
        var partnerRaw = $('#r-partner').value.trim(), startRaw = $('#r-start').value.trim();
        var partner = shared && partnerRaw ? L.parseAmountToCents(partnerRaw) : 0;
        if (partner === null) return err('Bitte gib den Betrag deines Partners als Zahl ein, z. B. 100,00 – oder lass das Feld leer.');
        var startC = startRaw ? L.parseAmountToCents(startRaw) : null;
        if (startRaw && startC === null) return err('Bitte gib den Startstand als Zahl ein, z. B. 500,00 – oder lass das Feld leer.');
        var mm = L.ensureMonth(state, ui.month);
        var pid = pot ? pot.id : newId;
        if (pot) {
          var p = mm.reserves.filter(function (x) { return x.id === pot.id; })[0];
          p.name = name; p.shared = shared; p.type = type; p.value = val; p.partner = partner;
        } else {
          if (mm.reserves.length >= 20) return err('Mehr als 20 Rücklagen sind nicht möglich.');
          mm.reserves.push({ id: newId, name: name, shared: shared, type: type, value: val, paid: false, partner: partner });
        }
        if (startC !== null) state.potStarts[pid] = { cents: startC, month: startInfo.month || ui.month };
        else if (state.potStarts[pid]) state.potStarts[pid].cents = 0;
        save(); closeSheet(); render();
      };
      var del = $('#r-delete');
      if (del) del.onclick = function () {
        if (!confirm('Rücklage „' + pot.name + '" für diesen Monat entfernen?\n\nIn neuen Folgemonaten kommt sie dann nicht mehr vor.')) return;
        var mm = L.ensureMonth(state, ui.month);
        mm.reserves = mm.reserves.filter(function (x) { return x.id !== pot.id; });
        save(); closeSheet(); render();
      };
    });
  }

  function openPaydaySheet() {
    var cur = L.paydayDayFor(state, ui.month);
    var std = state.settings.paydayDay;
    var h = '<h2>Zahltag für ' + esc(L.monthLabel(ui.month)) + '</h2>' +
      '<p class="small" style="text-align:center;margin-top:-8px">An welchem Tag im ' + esc(L.monthLabel(L.shiftMonth(ui.month, -1))) + ' kam (oder kommt) das Gehalt für diesen Monat? Der Monat beginnt an diesem Tag.</p>' +
      '<div id="sheet-error"></div>' +
      '<div class="seg" role="group">' + [26, 27, 28].map(function (d) { return '<button data-day="' + d + '">' + d + '.</button>'; }).join('') + '</div>' +
      '<label class="field"><span>Oder anderer Tag (1–31)</span><input class="input" id="p-day" type="number" inputmode="numeric" min="1" max="31" value="' + cur + '"></label>' +
      '<button class="btn" id="p-save">Speichern</button>' +
      (L.readMonth(state, ui.month).payday ? '<button class="btn secondary" id="p-reset">Auf Standard (' + std + '.) zurücksetzen</button>' : '') +
      '<button class="btn secondary" id="p-cancel">Abbrechen</button>';
    openSheet(h, function (bd) {
      var input = bd.querySelector('#p-day');
      function paint() {
        Array.prototype.forEach.call(bd.querySelectorAll('[data-day]'), function (b) { b.classList.toggle('active', b.getAttribute('data-day') === String(parseInt(input.value, 10))); });
      }
      paint();
      input.addEventListener('input', paint);
      Array.prototype.forEach.call(bd.querySelectorAll('[data-day]'), function (b) { b.onclick = function () { input.value = b.getAttribute('data-day'); paint(); }; });
      bd.querySelector('#p-cancel').onclick = closeSheet;
      var reset = bd.querySelector('#p-reset');
      if (reset) reset.onclick = function () { L.ensureMonth(state, ui.month).payday = null; save(); closeSheet(); render(); };
      bd.querySelector('#p-save').onclick = function () {
        var n = parseInt(input.value, 10);
        if (!(n >= 1 && n <= 31)) { bd.querySelector('#sheet-error').innerHTML = '<div class="error">Bitte gib einen Tag zwischen 1 und 31 ein.</div>'; return; }
        L.ensureMonth(state, ui.month).payday = n === std ? null : n;
        save(); closeSheet(); render();
      };
    });
  }

  /* ---------- Backup ---------- */
  function exportBackup() {
    var payload = JSON.stringify({ app: 'B2Finance', exportedAt: new Date().toISOString(), data: state }, null, 2);
    var d = new Date();
    var name = 'B2Finance-Backup-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
    function done() { state.settings.lastBackup = new Date().toISOString(); save(); render(); }
    var file;
    try { file = new File([payload], name, { type: 'application/json' }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'B2Finance Backup' }).then(done).catch(function (e) {
        if (e && e.name !== 'AbortError') downloadFallback();
      });
    } else downloadFallback();
    function downloadFallback() {
      var url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
      var a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      done();
    }
  }

  function importBackup(file) {
    var reader = new FileReader();
    reader.onerror = function () { alert('Die Datei konnte nicht gelesen werden.'); };
    reader.onload = function () {
      var next;
      try { next = L.sanitizeState(JSON.parse(String(reader.result))); }
      catch (e) { alert('Import nicht möglich: ' + (e && e.message ? e.message : 'Die Datei ist nicht lesbar.')); return; }
      var count = Object.keys(next.months).length;
      var have = Object.keys(state.months).length + state.plans.length;
      var msg = 'Backup mit ' + count + ' Monat(en) gefunden.' +
        (have ? '\n\nACHTUNG: Deine aktuellen Daten (' + have + ' Monat(e)) werden dadurch ersetzt. Hast du vorher ein Backup davon gemacht?' : '') +
        '\n\nJetzt importieren?';
      if (!confirm(msg)) return;
      state = next; save(); applyTheme(); render();
      alert('Backup wurde eingespielt.');
    };
    reader.readAsText(file);
  }

  /* ---------- Klicks & Eingaben ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    if (a === 'tab') { ui.tab = el.getAttribute('data-tab'); render(); window.scrollTo(0, 0); }
    else if (a === 'month') { ui.month = L.shiftMonth(ui.month, Number(el.getAttribute('data-delta'))); render(); }
    else if (a === 'month-today') { ui.month = L.currentPeriodKey(state, new Date()); render(); }
    else if (a === 'payday') openPaydaySheet();
    else if (a === 'chart-month') {
      ui.chartSel = el.getAttribute('data-month'); render();
      var again = document.querySelector('[data-action="chart-month"][data-month="' + ui.chartSel + '"]'); if (again) again.focus({ preventScroll: true });
    }
    else if (a === 'goto') { ui.month = el.getAttribute('data-month'); ui.tab = 'items'; render(); window.scrollTo(0, 0); }
    else if (a === 'add') openItemSheet(el.getAttribute('data-type'));
    else if (a === 'edit') openItemSheet(null, el.getAttribute('data-id'));
    else if (a === 'add-pot') { if (el.getAttribute('data-now')) ui.month = L.currentPeriodKey(state, new Date()); openPotSheet(); }
    else if (a === 'edit-pot') { if (el.getAttribute('data-now')) ui.month = L.currentPeriodKey(state, new Date()); openPotSheet(el.getAttribute('data-id')); }
    else if (a === 'pot-paid') {
      var cm = L.ensureMonth(state, L.currentPeriodKey(state, new Date()));
      var cp = cm.reserves.filter(function (p) { return p.id === el.getAttribute('data-id'); })[0];
      if (cp) { cp.paid = !cp.paid; save(); render(); }
    }
    else if (a === 'toggle-pot') {
      var mp = L.ensureMonth(state, ui.month);
      var pt = mp.reserves.filter(function (p) { return p.id === el.getAttribute('data-id'); })[0];
      if (pt) { pt.paid = !pt.paid; save(); render(); }
    }
    else if (a === 'add-plan') openPlanSheet();
    else if (a === 'edit-plan') openPlanSheet(el.getAttribute('data-id'));
    else if (a === 'toggle-rate') {
      var pl = state.plans.filter(function (p) { return p.id === el.getAttribute('data-id'); })[0];
      if (pl) { if (pl.paid[ui.month]) delete pl.paid[ui.month]; else pl.paid[ui.month] = true; save(); render(); }
    }
    else if (a === 'toggle') {
      var m = L.ensureMonth(state, ui.month);
      var it = m.items.filter(function (i) { return i.id === el.getAttribute('data-id'); })[0];
      if (it) { it.paid = !it.paid; save(); render(); }
    }
    else if (a === 'theme') { state.settings.theme = el.getAttribute('data-theme'); save(); applyTheme(); render(); }
    else if (a === 'export') exportBackup();
    else if (a === 'import') { var f = document.getElementById('import-file'); if (f) f.click(); }
  });

  // Diagramm: Mauszeiger über einer Säule zeigt deren Zahlen (am Handy reicht Antippen)
  document.addEventListener('mouseover', function (e) {
    var hit = e.target.closest && e.target.closest('.hit');
    if (!hit) return;
    var key = hit.getAttribute('data-month');
    if (key && key !== ui.chartSel) { ui.chartSel = key; render(); }
  });

  // Suche: nur die Ergebnisliste neu zeichnen, damit die Tastatur offen bleibt
  document.addEventListener('input', function (e) {
    if (e.target.id !== 'search-input') return;
    ui.query = e.target.value;
    var box = document.getElementById('search-results');
    if (box) box.innerHTML = searchResultsHtml();
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'import-file') { if (t.files && t.files[0]) importBackup(t.files[0]); t.value = ''; return; }
    var what = t.getAttribute('data-change');
    if (!what) return;
    var s = state.settings;
    if (what === 'currency') {
      if (t.value === '__other') { renderCustomCurrency(); return; } // Währung bleibt, bis ein Code eingegeben wird
      s.currency = t.value;
    } else if (what === 'currency-custom') {
      var v = t.value.trim().toUpperCase();
      if (/^[A-Z]{3}$/.test(v)) s.currency = v; else { alert('Bitte gib einen Währungscode mit genau 3 Buchstaben ein, z. B. AUD.'); return; }
    } else if (what === 'payday') {
      var n = parseInt(t.value, 10);
      if (n >= 1 && n <= 31) s.paydayDay = n; else { alert('Bitte gib einen Tag zwischen 1 und 31 ein.'); t.value = s.paydayDay; return; }
    }
    save(); render();
  });

  function renderCustomCurrency() {
    // Zeigt das Eingabefeld für einen eigenen Währungscode, ohne die gespeicherte Währung zu ändern.
    if (document.getElementById('custom-cur')) return;
    var sel = document.querySelector('[data-change="currency"]');
    var wrap = document.createElement('label');
    wrap.className = 'field'; wrap.id = 'custom-cur';
    wrap.innerHTML = '<span>Eigener Währungscode (3 Buchstaben)</span><input class="input" data-change="currency-custom" maxlength="3" autocapitalize="characters" placeholder="z. B. AUD">';
    sel.closest('.field').after(wrap);
    wrap.querySelector('input').focus();
  }

  /* ---------- Start ---------- */
  applyTheme();
  render();
  if (window.matchMedia) {
    var mq = matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', applyTheme);
  }
  if (navigator.storage && navigator.storage.persist) { try { navigator.storage.persist(); } catch (e) { /* nichts */ } }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* offline-Modus nicht verfügbar */ }); });
  }
})();
