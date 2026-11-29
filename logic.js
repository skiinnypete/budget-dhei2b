/* B2Finance – Rechenlogik (ohne Oberfläche, deshalb gut testbar)
   Alle Geldbeträge werden als ganze Cent-Zahlen gespeichert, damit es keine Rundungsfehler gibt. */
(function (root) {
  'use strict';

  // Neue Währungen einfach hier ergänzen. Außerdem kann man in den Einstellungen einen eigenen 3-Buchstaben-Code eingeben.
  var CURRENCIES = [
    { code: 'EUR', name: 'Euro' },
    { code: 'USD', name: 'US-Dollar' },
    { code: 'CHF', name: 'Schweizer Franken' },
    { code: 'GBP', name: 'Britisches Pfund' },
    { code: 'PLN', name: 'Polnischer Złoty' },
    { code: 'CZK', name: 'Tschechische Krone' },
    { code: 'SEK', name: 'Schwedische Krone' },
    { code: 'NOK', name: 'Norwegische Krone' },
    { code: 'DKK', name: 'Dänische Krone' },
    { code: 'HUF', name: 'Ungarischer Forint' },
    { code: 'TRY', name: 'Türkische Lira' },
    { code: 'JPY', name: 'Japanischer Yen' }
  ];

  var TYPES = ['income', 'fixed', 'variable'];
  var MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
  var MAX_CENTS = 100000000000; // 1 Milliarde

  function pad2(n) { return String(n).padStart(2, '0'); }

  function defaultState() {
    return {
      version: 1,
      settings: { currency: 'EUR', paydayDay: 27, theme: 'dark', lastBackup: null },
      months: {},
      plans: [], // Ratenzahlungen ("Später zahlen")
      potStarts: {} // Startstand je Rücklagen-Topf: { topfId: { cents, month } }
    };
  }

  /* ---------- Monate ---------- */
  function monthKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }

  function shiftMonth(key, delta) {
    var p = key.split('-').map(Number);
    return monthKey(new Date(p[0], p[1] - 1 + delta, 1));
  }

  function monthLabel(key) {
    var p = key.split('-').map(Number);
    try {
      return new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(new Date(p[0], p[1] - 1, 1));
    } catch (e) { return key; }
  }

  /* ---------- Beträge ---------- */
  // "37,50" -> 3750 | "1.234,5" -> 123450 | "37.5" -> 3750 | Unsinn -> null
  function parseAmountToCents(input) {
    if (typeof input !== 'string') return null;
    var s = input.trim().replace(/\s/g, '').replace(/[€$£]/g, '');
    if (!s || !/\d/.test(s) || !/^[\d.,]+$/.test(s)) return null;
    if (s.indexOf(',') !== -1) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, '');
    }
    if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
    var n = parseFloat(s);
    if (!isFinite(n)) return null;
    var cents = Math.round(n * 100);
    if (cents < 0 || cents > MAX_CENTS) return null;
    return cents;
  }

  function formatMoney(cents, currency) {
    try {
      return new Intl.NumberFormat('de-DE', { style: 'currency', currency: currency }).format(cents / 100);
    } catch (e) {
      return (cents / 100).toFixed(2).replace('.', ',') + ' ' + currency;
    }
  }

  function centsToInput(cents) { return (cents / 100).toFixed(2).replace('.', ','); }

  /* ---------- Monatsdaten ---------- */
  // Der nächstfrühere gespeicherte Monat (oder null)
  function previousMonth(state, key) {
    var keys = Object.keys(state.months).filter(function (k) { return k < key; }).sort();
    return keys.length ? state.months[keys[keys.length - 1]] : null;
  }

  // Rücklagen-Töpfe eines Monats, z. B. "Rücklage" (für uns) und "Urlaub" (gemeinsam).
  // Ältere Daten kannten nur EINE Rücklage (m.reserve); die wird hier als ein Topf behandelt.
  function potsOf(m) {
    if (Array.isArray(m.reserves)) return m.reserves;
    if (m.reserve && m.reserve.value > 0) return [{ id: 'rl', name: 'Rücklage', shared: false, type: m.reserve.type, value: m.reserve.value, paid: false }];
    return [];
  }

  function potCents(pot, incomeCents) {
    return pot.type === 'percent' ? Math.round(incomeCents * pot.value / 100) : pot.value;
  }


  function incomeOf(m) {
    return m.items.filter(function (i) { return i.type === 'income'; }).reduce(function (a, i) { return a + i.cents; }, 0);
  }

  // Startstand eines Topfes: gespeicherter Wert, sonst 0 ab dem ersten Monat, in dem der Topf vorkommt.
  function potStartInfo(state, id) {
    if (state.potStarts && state.potStarts[id]) return state.potStarts[id];
    var keys = Object.keys(state.months).sort();
    for (var i = 0; i < keys.length; i++) {
      if (potsOf(state.months[keys[i]]).some(function (p) { return p.id === id; })) return { cents: 0, month: keys[i] };
    }
    return { cents: 0, month: null };
  }

  // Stand eines Topfes bis einschließlich Monat uptoKey.
  // Gezählt werden nur Monate, in denen "eingezahlt" abgehakt ist: dein Betrag PLUS der Betrag des Partners.
  function potBalance(state, id, uptoKey) {
    var st = potStartInfo(state, id);
    var keySet = {};
    Object.keys(state.months).forEach(function (k) { if (k <= uptoKey) keySet[k] = true; });
    keySet[uptoKey] = true;
    var total = st.cents, history = [];
    Object.keys(keySet).sort().forEach(function (k) {
      if (st.month && k < st.month) return;
      var m = readMonth(state, k);
      var p = potsOf(m).filter(function (x) { return x.id === id; })[0];
      if (!p) return;
      var own = potCents(p, incomeOf(m)), partner = p.partner || 0, paid = p.paid === true;
      history.push({ key: k, own: own, partner: partner, paid: paid });
      if (paid) total += own + partner;
    });
    var last = history.length ? history[history.length - 1] : null;
    var open = last && last.key === uptoKey && !last.paid ? last.own + last.partner : 0;
    return { start: st, balance: total, history: history, open: open };
  }

  // Liest einen Monat, ohne etwas zu speichern.
  // Ein Monat, den es noch nicht gibt, übernimmt Rücklage und Fixkosten vom letzten vorhandenen Monat
  // (Fixkosten als "nicht bezahlt"). Laufende Raten kommen ohnehin automatisch über die Ratenpläne.
  function readMonth(state, key) {
    if (state.months[key]) return state.months[key];
    var prev = previousMonth(state, key);
    if (!prev) return { items: [], reserves: [], payday: null };
    return {
      items: prev.items.filter(function (i) { return i.type === 'fixed' || i.type === 'income'; })
        .map(function (i) { return { id: i.id, type: i.type, name: i.name, cents: i.cents, paid: false }; }),
      reserves: JSON.parse(JSON.stringify(potsOf(prev))).map(function (p) { p.paid = false; return p; }),
      payday: null
    };
  }

  // Legt den Monat an, falls er noch nicht existiert (zum Schreiben).
  function ensureMonth(state, key) {
    if (!state.months[key]) state.months[key] = readMonth(state, key);
    return state.months[key];
  }

  /* ---------- Raten ("Später zahlen") ----------
     Ein Ratenplan gilt automatisch für die Folgemonate: Plan "4 × ab Dezember" taucht im Dezember
     als Rate 1 von 4 auf, im Januar als Rate 2 von 4 usw. Der Plan wird nur einmal gespeichert. */
  function monthsBetween(fromKey, toKey) {
    var a = fromKey.split('-').map(Number), b = toKey.split('-').map(Number);
    return (b[0] - a[0]) * 12 + (b[1] - a[1]);
  }

  // Betrag der Rate Nr. index (1-basiert): Rate + Gebühr/Zinsen pro Rate (+ Einmalgebühr bei der ersten Rate)
  function rateAmount(plan, index) {
    return plan.cents + plan.feeCents + (index === 1 ? plan.setupCents : 0);
  }

  function ratesForMonth(state, key) {
    var out = [];
    state.plans.forEach(function (p) {
      var index = monthsBetween(p.start, key) + 1;
      if (index < 1 || index > p.count) return;
      out.push({
        id: p.id, name: p.name, provider: p.provider, index: index, count: p.count,
        cents: rateAmount(p, index), paid: p.paid[key] === true
      });
    });
    return out;
  }

  function planTotal(plan) {
    return plan.cents * plan.count + plan.feeCents * plan.count + plan.setupCents;
  }

  function planEndMonth(plan) { return shiftMonth(plan.start, plan.count - 1); }

  // Wie viele Raten sind schon abgehakt?
  function planPaidCount(plan) {
    var n = 0;
    for (var i = 0; i < plan.count; i++) if (plan.paid[shiftMonth(plan.start, i)] === true) n++;
    return n;
  }

  // Markiert die ersten n Raten als bezahlt und alle späteren als offen.
  function setPlanPaidCount(plan, n) {
    var paid = {};
    for (var i = 0; i < Math.min(n, plan.count); i++) paid[shiftMonth(plan.start, i)] = true;
    plan.paid = paid;
  }

  // Summe der Raten, die noch nicht bezahlt sind
  function planOpen(plan) {
    var cents = 0, count = 0;
    for (var i = 1; i <= plan.count; i++) {
      if (plan.paid[shiftMonth(plan.start, i - 1)] === true) continue;
      cents += rateAmount(plan, i); count++;
    }
    return { cents: cents, count: count };
  }

  // Was nach diesem Monat noch an Raten kommt (Summe und Anzahl)
  function futureRates(state, key) {
    var total = 0, count = 0;
    state.plans.forEach(function (p) {
      var from = Math.max(monthsBetween(p.start, key) + 2, 1); // erste Rate NACH diesem Monat
      for (var i = from; i <= p.count; i++) { total += rateAmount(p, i); count++; }
    });
    return { total: total, count: count };
  }

  // Suche über alle Monate. Gleiche Posten (gleicher Name und Typ) werden zusammengefasst.
  function searchAll(state, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    var cents = parseAmountToCents(q);
    var groups = {};
    function hit(name, extra, amount) {
      if ((name + ' ' + extra).toLowerCase().indexOf(q) !== -1) return true;
      return cents !== null && cents > 0 && amount === cents;
    }
    Object.keys(state.months).sort().forEach(function (key) {
      state.months[key].items.forEach(function (i) {
        if (!hit(i.name, '', i.cents)) return;
        var g = 'i|' + i.type + '|' + i.name.trim().toLowerCase();
        if (!groups[g]) groups[g] = { kind: 'item', type: i.type, name: i.name, provider: '', months: [], total: 0, last: null };
        groups[g].months.push(key); groups[g].total += i.cents; groups[g].last = { key: key, cents: i.cents }; groups[g].name = i.name;
      });
    });
    state.plans.forEach(function (p) {
      if (!hit(p.name, p.provider, p.cents + p.feeCents)) return;
      var months = [];
      for (var i = 0; i < p.count; i++) months.push(shiftMonth(p.start, i));
      groups['p|' + p.id] = { kind: 'plan', type: 'rate', name: p.name, provider: p.provider, months: months, total: planTotal(p), last: { key: months[months.length - 1], cents: p.cents }, count: p.count };
    });
    return Object.keys(groups).map(function (k) { return groups[k]; })
      .sort(function (a, b) { return a.last.key < b.last.key ? 1 : a.last.key > b.last.key ? -1 : 0; })
      .slice(0, 100);
  }

  function computeMonth(m, rates) {
    rates = rates || [];
    function sum(t) {
      return m.items.filter(function (i) { return i.type === t; }).reduce(function (a, i) { return a + i.cents; }, 0);
    }
    var income = sum('income'), fixed = sum('fixed'), variable = sum('variable');
    var installments = rates.reduce(function (a, r) { return a + r.cents; }, 0);
    var pots = potsOf(m).map(function (p) { return { id: p.id, name: p.name, shared: p.shared === true, type: p.type, value: p.value, paid: p.paid === true, partner: p.partner || 0, cents: potCents(p, income) }; });
    var reserve = pots.reduce(function (a, p) { return a + p.cents; }, 0);
    var expenses = m.items.filter(function (i) { return i.type !== 'income'; }).concat(rates, pots);
    var paid = expenses.filter(function (i) { return i.paid; });
    return {
      income: income, fixed: fixed, installments: installments, variable: variable, reserve: reserve, pots: pots,
      free: income - fixed - installments - variable - reserve,
      expenseCount: expenses.length,
      expensePaidCount: paid.length,
      openCents: expenses.filter(function (i) { return !i.paid; }).reduce(function (a, i) { return a + i.cents; }, 0)
    };
  }

  /* ---------- Zahltag & Tagesbudget ---------- */
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

  // Ein Monat ist nach dem Monat benannt, FÜR den das Gehalt gedacht ist:
  // "Dezember" läuft vom Zahltag im November (z. B. 27.11.) bis zum Tag vor dem Zahltag im Dezember (26.12.).
  // Der Zahltag ist standardmäßig der 27. und lässt sich pro Monat anpassen (z. B. 26. oder 28.).
  function paydayDayFor(state, key) {
    var m = state.months[key];
    return m && Number.isInteger(m.payday) ? m.payday : state.settings.paydayDay;
  }

  // Erster Tag des Monats = Zahltag im Vormonat
  function periodStart(state, key) {
    var p = shiftMonth(key, -1).split('-').map(Number);
    var dim = new Date(p[0], p[1], 0).getDate();
    return new Date(p[0], p[1] - 1, Math.min(paydayDayFor(state, key), dim));
  }

  // start = erster Tag, end = Zahltag des nächsten Monats (der erste Tag danach)
  function periodRange(state, key) {
    return { start: periodStart(state, key), end: periodStart(state, shiftMonth(key, 1)) };
  }

  // Welcher Monat läuft heute gerade?
  function currentPeriodKey(state, today) {
    var t = startOfDay(today);
    var k = shiftMonth(monthKey(t), 1);
    for (var i = 0; i < 3 && t < periodStart(state, k); i++) k = shiftMonth(k, -1);
    for (var j = 0; j < 3 && t >= periodStart(state, shiftMonth(k, 1)); j++) k = shiftMonth(k, 1);
    return k;
  }

  function daysUntil(today, target) {
    return Math.round((startOfDay(target) - startOfDay(today)) / 86400000);
  }

  function dailyBudget(freeCents, days) {
    return Math.trunc(freeCents / Math.max(1, days));
  }

  /* ---------- Prüfen von gespeicherten / importierten Daten ---------- */
  function sanitizeState(raw) {
    if (raw && typeof raw === 'object' && raw.app === 'B2Finance' && raw.data) raw = raw.data; // Backup-Datei
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Das ist keine B2Finance-Datei.');
    if (typeof raw.version === 'number' && raw.version > 1) throw new Error('Die Datei stammt aus einer neueren App-Version.');
    if (!raw.months || typeof raw.months !== 'object' || Array.isArray(raw.months)) throw new Error('Die Datei enthält keine Monatsdaten.');

    var out = defaultState();
    var s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    if (typeof s.currency === 'string' && /^[A-Z]{3}$/.test(s.currency)) out.settings.currency = s.currency;
    if (Number.isInteger(s.paydayDay) && s.paydayDay >= 1 && s.paydayDay <= 31) out.settings.paydayDay = s.paydayDay;
    if (['auto', 'light', 'dark'].indexOf(s.theme) !== -1) out.settings.theme = s.theme;
    if (typeof s.lastBackup === 'string' && !isNaN(Date.parse(s.lastBackup))) out.settings.lastBackup = s.lastBackup;

    Object.keys(raw.months).forEach(function (key) {
      if (!MONTH_RE.test(key)) return;
      var m = raw.months[key];
      if (!m || typeof m !== 'object') return;
      var items = [];
      (Array.isArray(m.items) ? m.items : []).forEach(function (i, idx) {
        if (!i || TYPES.indexOf(i.type) === -1) return;
        if (!Number.isInteger(i.cents) || i.cents < 0 || i.cents > MAX_CENTS) return;
        items.push({
          id: typeof i.id === 'string' && i.id ? i.id.slice(0, 64) : 'i' + key + idx,
          type: i.type,
          name: String(i.name == null ? '' : i.name).slice(0, 80),
          cents: i.cents,
          paid: i.paid === true
        });
      });
      var reserves = [];
      function addPot(p, idx) {
        if (!p || typeof p !== 'object' || reserves.length >= 20) return;
        var ok = p.type === 'fixed' ? (Number.isInteger(p.value) && p.value >= 0 && p.value <= MAX_CENTS)
          : p.type === 'percent' ? (typeof p.value === 'number' && p.value >= 0 && p.value <= 100) : false;
        if (!ok) return;
        reserves.push({
          id: typeof p.id === 'string' && p.id ? p.id.slice(0, 64) : 'r' + key + idx,
          name: String(p.name == null ? '' : p.name).slice(0, 40), shared: p.shared === true, type: p.type, value: p.value, paid: p.paid === true,
          partner: Number.isInteger(p.partner) && p.partner >= 0 && p.partner <= MAX_CENTS ? p.partner : 0
        });
      }
      if (Array.isArray(m.reserves)) m.reserves.forEach(addPot);
      else if (m.reserve && typeof m.reserve === 'object' && m.reserve.value > 0) addPot({ id: 'rl', name: 'Rücklage', shared: false, type: m.reserve.type, value: m.reserve.value, paid: false }, 0);
      var payday = Number.isInteger(m.payday) && m.payday >= 1 && m.payday <= 31 ? m.payday : null;
      out.months[key] = { items: items, reserves: reserves, payday: payday };
    });

    if (raw.potStarts && typeof raw.potStarts === 'object' && !Array.isArray(raw.potStarts)) {
      Object.keys(raw.potStarts).slice(0, 50).forEach(function (id) {
        var v = raw.potStarts[id];
        if (v && Number.isInteger(v.cents) && v.cents >= 0 && v.cents <= MAX_CENTS && typeof v.month === 'string' && MONTH_RE.test(v.month)) out.potStarts[id.slice(0, 64)] = { cents: v.cents, month: v.month };
      });
    }

    (Array.isArray(raw.plans) ? raw.plans : []).forEach(function (p, idx) {
      if (!p || typeof p !== 'object') return;
      var money = function (v) { return Number.isInteger(v) && v >= 0 && v <= MAX_CENTS; };
      if (!money(p.cents) || p.cents === 0) return;
      if (!Number.isInteger(p.count) || p.count < 1 || p.count > 120) return;
      if (typeof p.start !== 'string' || !MONTH_RE.test(p.start)) return;
      var paid = {};
      if (p.paid && typeof p.paid === 'object') Object.keys(p.paid).forEach(function (k) { if (MONTH_RE.test(k) && p.paid[k] === true) paid[k] = true; });
      out.plans.push({
        id: typeof p.id === 'string' && p.id ? p.id.slice(0, 64) : 'p' + idx,
        name: String(p.name == null ? '' : p.name).slice(0, 80),
        provider: String(p.provider == null ? '' : p.provider).slice(0, 40),
        cents: p.cents, count: p.count, start: p.start,
        feeCents: money(p.feeCents) ? p.feeCents : 0,
        setupCents: money(p.setupCents) ? p.setupCents : 0,
        paid: paid
      });
    });
    return out;
  }

  var api = {
    CURRENCIES: CURRENCIES, TYPES: TYPES,
    defaultState: defaultState, monthKey: monthKey, shiftMonth: shiftMonth, monthLabel: monthLabel,
    parseAmountToCents: parseAmountToCents, formatMoney: formatMoney, centsToInput: centsToInput,
    potsOf: potsOf, potCents: potCents, potStartInfo: potStartInfo, potBalance: potBalance, incomeOf: incomeOf, readMonth: readMonth, ensureMonth: ensureMonth, computeMonth: computeMonth,
    paydayDayFor: paydayDayFor, periodStart: periodStart, periodRange: periodRange, currentPeriodKey: currentPeriodKey,
    daysUntil: daysUntil, dailyBudget: dailyBudget,
    planPaidCount: planPaidCount, setPlanPaidCount: setPlanPaidCount, planOpen: planOpen, futureRates: futureRates, searchAll: searchAll, ratesForMonth: ratesForMonth, rateAmount: rateAmount, planTotal: planTotal, planEndMonth: planEndMonth, monthsBetween: monthsBetween,
    sanitizeState: sanitizeState
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.B2Logic = api;
})(typeof window !== 'undefined' ? window : this);
