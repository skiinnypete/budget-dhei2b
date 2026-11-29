/* B2Finance – Diagramme (reines SVG/HTML, keine Fremdbibliothek)
   Farben: feste Reihenfolge, jede Kategorie behält immer ihre Farbe (Fixkosten = Blau, Raten = Orange, ...). */
(function (root) {
  'use strict';

  // Reihenfolge = Stapelreihenfolge von unten nach oben
  var PARTS = [
    { key: 'fixed', name: 'Fixkosten', color: 'var(--s1)' },
    { key: 'rate', name: 'Raten', color: 'var(--s2)' },
    { key: 'variable', name: 'Variable Posten', color: 'var(--s3)' },
    { key: 'reserve', name: 'Rücklagen', color: 'var(--s4)' },
    { key: 'free', name: 'Frei verfügbar', color: 'var(--s5)' }
  ];

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }

  /* ---------- 1) Wohin geht das Geld? (ein Monat, aufgeteilt) ---------- */
  // values: { fixed, rate, variable, reserve, free } in Cent (free darf negativ sein, wird dann nicht gezeichnet)
  function splitHtml(values, fmt) {
    var parts = PARTS.map(function (p) { return { key: p.key, name: p.name, color: p.color, cents: Math.max(0, values[p.key] || 0) }; })
      .filter(function (p) { return p.cents > 0; });
    var total = parts.reduce(function (a, p) { return a + p.cents; }, 0);
    if (!total) return '<p class="small">Noch keine Zahlen für diesen Monat.</p>';
    var label = parts.map(function (p) { return p.name + ' ' + fmt(p.cents); }).join(', ');
    var bar = '<div class="split-bar" role="img" aria-label="' + esc(label) + '">' + parts.map(function (p) {
      return '<i style="flex:' + p.cents + ' 1 0;background:' + p.color + '"></i>';
    }).join('') + '</div>';
    var rows = parts.map(function (p) {
      var pct = Math.round(p.cents / total * 100);
      return '<div class="split-row"><span class="swatch" style="background:' + p.color + '"></span><span class="split-name">' + esc(p.name) + '</span>' +
        '<span class="split-amt">' + esc(fmt(p.cents)) + '</span><span class="split-pct">' + (pct < 1 ? '<1' : pct) + ' %</span></div>';
    }).join('');
    var over = (values.free || 0) < 0
      ? '<div class="notice warn" style="margin-top:12px">Die Ausgaben liegen um ' + esc(fmt(-values.free)) + ' über den Einnahmen. Das Diagramm zeigt nur die Ausgaben.</div>' : '';
    return bar + '<div class="split-list">' + rows + '</div>' + over;
  }

  /* ---------- 2) Verlauf über die Monate (gestapelte Säulen) ---------- */
  function niceMax(v) {
    if (v <= 0) return 100;
    var exp = Math.pow(10, Math.floor(Math.log10(v)));
    var steps = [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10]; // so wird die Achse nicht unnötig hoch, Teilstriche bleiben rund
    for (var i = 0; i < steps.length; i++) if (steps[i] * exp >= v) return steps[i] * exp;
    return 10 * exp;
  }

  function tickLabel(euros) {
    if (euros >= 10000) return Math.round(euros / 1000) + ' Tsd.';
    return new Intl.NumberFormat('de-DE').format(euros);
  }

  function topRounded(x, y, w, h, r) {
    r = Math.min(r, h, w / 2);
    return 'M' + x + ',' + (y + h) + 'L' + x + ',' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y +
      'L' + (x + w - r) + ',' + y + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'L' + (x + w) + ',' + (y + h) + 'Z';
  }

  // months: [{ key, label (kurz), full (lang), values: { income, fixed, rate, variable, reserve, free } }]
  function columnsHtml(months, selKey, fmt) {
    var W = 340, H = 210, L = 40, R = 6, T = 10, B = 26;
    var pw = W - L - R, ph = H - T - B;
    var maxCents = 0;
    months.forEach(function (m) {
      var t = PARTS.reduce(function (a, p) { return a + Math.max(0, m.values[p.key] || 0); }, 0);
      if (t > maxCents) maxCents = t;
    });
    var top = niceMax(maxCents / 100); // in Euro
    var scale = function (cents) { return cents / 100 / top * ph; };
    var base = T + ph;
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" role="group" aria-label="Verlauf über die Monate, gestapelte Säulen">';
    // Gitterlinien + Achsenbeschriftung (4 Intervalle)
    for (var i = 0; i <= 4; i++) {
      var v = top / 4 * i, y = base - v / top * ph;
      svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" class="' + (i === 0 ? 'axis' : 'grid') + '"/>' +
        '<text x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end" class="tick">' + tickLabel(v) + '</text>';
    }
    var slot = pw / months.length, bw = Math.min(24, slot * 0.6);
    months.forEach(function (m) {
      var idx = months.indexOf(m), cx = L + slot * idx + slot / 2, x = cx - bw / 2;
      var sel = m.key === selKey;
      if (sel) svg += '<rect x="' + (L + slot * idx + 2) + '" y="' + T + '" width="' + (slot - 4) + '" height="' + (ph + B - 2) + '" rx="10" class="col-sel"/>';
      var acc = 0, drawn = [];
      PARTS.forEach(function (p) { var c = Math.max(0, m.values[p.key] || 0); if (c > 0) drawn.push({ p: p, c: c }); });
      drawn.forEach(function (d, k) {
        var y0 = base - scale(acc), y1 = base - scale(acc + d.c);
        acc += d.c;
        var gap = k === 0 ? 0 : 2;              // 2 px Lücke in Flächenfarbe zwischen den Teilen
        var yb = y0 - gap, h = yb - y1;
        if (h < 1) return;
        if (k === drawn.length - 1) svg += '<path d="' + topRounded(x, y1, bw, h, 4) + '" fill="' + d.p.color + '"/>';
        else svg += '<rect x="' + x + '" y="' + y1 + '" width="' + bw + '" height="' + h + '" fill="' + d.p.color + '"/>';
      });
      svg += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" class="tick' + (sel ? ' tick-sel' : '') + '">' + esc(m.label) + '</text>';
      var desc = m.full + ': ' + PARTS.map(function (p) { return p.name + ' ' + fmt(m.values[p.key] || 0); }).join(', ');
      svg += '<rect x="' + (L + slot * idx) + '" y="' + T + '" width="' + slot + '" height="' + (H - T) + '" fill="transparent" class="hit" tabindex="0" role="button" ' +
        'aria-pressed="' + sel + '" data-action="chart-month" data-month="' + m.key + '" aria-label="' + esc(desc) + '"/>';
    });
    svg += '</svg>';

    var legend = '<div class="legend">' + PARTS.map(function (p) {
      return '<span><i class="swatch" style="background:' + p.color + '"></i>' + esc(p.name) + '</span>';
    }).join('') + '</div>';

    var selM = months.filter(function (m) { return m.key === selKey; })[0] || months[months.length - 1];
    var detail = '<div class="chart-detail" aria-live="polite"><div class="detail-title">' + esc(selM.full) + '</div>' +
      '<div class="detail-row"><span>Einnahmen</span><b>' + esc(fmt(selM.values.income || 0)) + '</b></div>' +
      PARTS.map(function (p) {
        return '<div class="detail-row"><span><i class="swatch" style="background:' + p.color + '"></i>' + esc(p.name) + '</span><b' + ((selM.values[p.key] || 0) < 0 ? ' class="neg"' : '') + '>' + esc(fmt(selM.values[p.key] || 0)) + '</b></div>';
      }).join('') + '</div>';

    var table = '<details class="table-view"><summary>Als Tabelle anzeigen</summary><div class="table-scroll"><table><thead><tr><th>Monat</th><th>Einnahmen</th>' +
      PARTS.map(function (p) { return '<th>' + esc(p.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      months.map(function (m) {
        return '<tr><th scope="row">' + esc(m.full) + '</th><td>' + esc(fmt(m.values.income || 0)) + '</td>' +
          PARTS.map(function (p) { return '<td>' + esc(fmt(m.values[p.key] || 0)) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></details>';

    return svg + legend + detail + table;
  }

  root.B2Charts = { splitHtml: splitHtml, columnsHtml: columnsHtml, PARTS: PARTS };
})(window);
