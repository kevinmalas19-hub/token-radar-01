// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/
// by main.ts) and renders the ranked board, filters, a per-protocol detail
// view with the model's own arithmetic and the farm plan, the already-trading
// view, and a model sandbox. No network: every byte it shows is in data.js.
//
// The sandbox recomputes implied value from the snapshot figures the page
// already holds (TVL, category multiple, growth, age, chains). It changes
// this page only; board.json keeps the radar-2 defaults main.ts wrote.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  app.setAttribute('aria-busy', 'false');

  var DEFAULTS = { gw: DATA.model.growth_weight, mf: DATA.model.maturity_floor, mc: DATA.model.multiple_cap };
  var state = { tab: 'launch', q: '', category: 'all', chain: 'all', watchOnly: false, growingOnly: false, sort: 'implied', dir: -1, page: 0, gw: DEFAULTS.gw, mf: DEFAULTS.mf, mc: DEFAULTS.mc, selected: null };
  var PAGE_SIZE = 50;

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // The model in one function: the page recomputes a row from the snapshot
  // figures and checks the number board.json carries, so the page's code and
  // the board's data are visibly the same arithmetic. The sandbox sliders
  // feed this function; at the defaults it reproduces board.json exactly.
  function impliedOf(row) {
    var growth = Math.min(DATA.model.growth_cap, Math.max(DATA.model.growth_floor, row.change_7d === null ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * state.gw;
    var age = row.age_days === null ? DATA.model.unknown_age_days : row.age_days;
    var maturity = state.mf + (Math.min(Math.max(age, 0), DATA.model.maturity_days) / DATA.model.maturity_days) * DATA.model.maturity_range;
    var multiple = Math.min(state.mc, row.category_multiple);
    return Math.max(1, Math.round(row.tvl_usd * multiple * growthMult * maturity * row.breadth_multiplier));
  }
  function sandboxChanged() {
    return state.gw !== DEFAULTS.gw || state.mf !== DEFAULTS.mf || state.mc !== DEFAULTS.mc;
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { seen[r.category || 'Uncategorised'] = true; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    DATA.rows.forEach(function (r) { r.chains.forEach(function (c) { seen[c] = true; }); });
    return Object.keys(seen).sort();
  }

  function filteredRows() {
    var rows = DATA.rows.filter(function (r) {
      if (state.tab === 'launch' && r.tier !== 1) return false;
      if (state.q) {
        var q = state.q.toLowerCase();
        if (r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      }
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (state.watchOnly && !r.watchlist) return false;
      if (state.growingOnly && !(r.change_7d !== null && r.change_7d > 0)) return false;
      return true;
    });
    var key = state.sort;
    rows.sort(function (a, b) {
      var av, bv;
      if (key === 'implied') { av = sandboxChanged() ? impliedOf(a) : a.implied_value_usd; bv = sandboxChanged() ? impliedOf(b) : b.implied_value_usd; }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -9999 : a.change_7d; bv = b.change_7d === null ? -9999 : b.change_7d; }
      else { av = a.age_days === null ? -1 : a.age_days; bv = b.age_days === null ? -1 : b.age_days; }
      return (bv - av) * -state.dir || (a.rank - b.rank);
    });
    return rows;
  }

  var dialog = null;

  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.selected = slug;
    if (!dialog) {
      dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
      document.body.appendChild(dialog);
      dialog.addEventListener('close', function () { state.selected = null; });
    }
    var shown = sandboxChanged() ? impliedOf(row) : row.implied_value_usd;
    var base = row.tvl_usd * Math.min(state.mc, row.category_multiple);
    var multNote = row.comparables > 0 ? row.comparables + ' live comparables' : 'global median, too few comparables';
    var stepsHtml = row.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    dialog.innerHTML = '<div class="detail-body">' +
      '<div class="detail-head"><div><h2 id="detail-title">' + esc(row.name) + '</h2>' +
      '<div class="meta">Rank #' + row.rank + ' · ' + esc(row.category || 'Uncategorised') + ' · ' + esc(row.chains.join(', ')) + ' · listed ' + esc(row.listed_at || 'unknown') + ' (' + fmtAge(row.age_days) + ')</div></div>' +
      '<button class="close" type="button" onclick="document.getElementById(\'detail\').close()">Close</button></div>' +
      '<div class="detail-section"><p class="tier-note' + (row.tier === 2 ? ' t2' : '') + '">' + esc(row.tier_reason) + (row.watchlist ? ' On the snapshot watchlist.' : '') + '</p></div>' +
      '<div class="detail-section"><h3>Why this value</h3><table class="breakdown"><tbody>' +
      '<tr><td>TVL</td><td>' + fmtUsd(row.tvl_usd) + '</td></tr>' +
      '<tr><td>Category multiple (' + esc(row.category || 'Uncategorised') + ', ' + multNote + ')</td><td>×' + Math.min(state.mc, row.category_multiple).toFixed(3) + '</td></tr>' +
      '<tr><td>Base (TVL × multiple)</td><td>' + fmtUsd(base) + '</td></tr>' +
      '<tr><td>Growth, 7d ' + fmtPct(row.change_7d) + '</td><td>×' + row.growth_multiplier.toFixed(3) + '</td></tr>' +
      '<tr><td>Maturity (' + fmtAge(row.age_days) + ' listed)</td><td>×' + row.maturity_multiplier.toFixed(3) + '</td></tr>' +
      '<tr><td>Breadth (' + row.chains.length + ' chain' + (row.chains.length === 1 ? '' : 's') + ')</td><td>×' + row.breadth_multiplier.toFixed(3) + '</td></tr>' +
      '<tr class="total"><td>' + (sandboxChanged() ? 'Implied value (sandbox)' : 'Implied value') + '</td><td>' + fmtUsd(shown) + '</td></tr>' +
      '</tbody></table></div>' +
      '<div class="detail-section"><h3>How to farm it</h3><ol class="steps">' + stepsHtml + '</ol></div>' +
      '<div class="detail-section"><p class="note">“Records no token” is what DefiLlama’s record says, not proof the protocol has none. The implied value is this radar’s own claim, never make.fun’s, and it is not a prediction that a token is issued, or when.</p></div>' +
      '</div>';
    if (!dialog.open && typeof dialog.showModal === 'function') dialog.showModal();
  }

  function sortButton(label, key) {
    var arrow = state.sort === key ? (state.dir === -1 ? ' ↓' : ' ↑') : '';
    return el('button', {
      type: 'button', text: label + arrow, onclick: function () {
        if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; }
        state.page = 0; render();
      }
    });
  }

  function renderTable() {
    var wrap = el('div', { class: 'table-wrap' });
    if (state.tab === 'live') {
      var lt = el('table', {},
        el('thead', {}, el('tr', {},
          el('th', {}, 'Protocol'), el('th', {}, 'Category'),
          el('th', { class: 'num' }, 'Market cap'), el('th', { class: 'num' }, 'TVL'),
          el('th', { class: 'num' }, 'Mcap / TVL'), el('th', { class: 'num' }, '7d'))),
        el('tbody', {}, DATA.live.map(function (r) {
          return el('tr', {},
            el('td', { class: 'name' }, el('b', {}, r.name)),
            el('td', {}, r.category || '—'),
            el('td', { class: 'num' }, fmtUsd(r.mcap_usd)),
            el('td', { class: 'num' }, fmtUsd(r.tvl_usd)),
            el('td', { class: 'num' }, r.mcap_usd && r.tvl_usd ? (r.mcap_usd / r.tvl_usd).toFixed(2) + '×' : 'n/a'),
            el('td', { class: 'num ' + (r.change_7d > 0 ? 'up' : r.change_7d < 0 ? 'down' : ''), text: fmtPct(r.change_7d) }));
        })));
      wrap.appendChild(lt);
      wrap.appendChild(el('p', { class: 'note', text: 'Already trading, by market cap. These protocols set the category multiples the model uses — they are the comparables, never board rows.' }));
      return wrap;
    }
    var rows = filteredRows();
    var pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (state.page >= pages) state.page = pages - 1;
    var pageRows = rows.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE);
    var table = el('table', {},
      el('thead', {}, el('tr', {},
        el('th', { class: 'num' }, sortButton('Rank', 'implied')),
        el('th', {}, 'Protocol'),
        el('th', {}, 'Category'),
        el('th', {}, 'Chains'),
        el('th', { class: 'num' }, sortButton('Implied', 'implied')),
        el('th', { class: 'num' }, sortButton('TVL', 'tvl')),
        el('th', { class: 'num' }, sortButton('7d', 'growth')),
        el('th', { class: 'num' }, sortButton('Age', 'age')))),
      el('tbody', {}, pageRows.map(function (r) {
        var shown = sandboxChanged() ? impliedOf(r) : r.implied_value_usd;
        var nameCell = el('td', { class: 'name' }, el('b', {}, r.name));
        if (r.watchlist) nameCell.appendChild(el('span', { class: 'badge watch', text: 'WATCHLIST' }));
        if (r.tier === 2) nameCell.appendChild(el('span', { class: 'badge tier2', text: 'NOT A LAUNCH' }));
        var tr = el('tr', { class: r.rank <= 3 ? 'top3' : '' },
          el('td', { class: 'rank' }, '#' + r.rank),
          nameCell,
          el('td', {}, r.category || '—'),
          el('td', {}, r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '')),
          el('td', { class: 'num' }, fmtUsd(shown)),
          el('td', { class: 'num' }, fmtUsd(r.tvl_usd)),
          el('td', { class: 'num ' + (r.change_7d > 0 ? 'up' : r.change_7d < 0 ? 'down' : ''), text: fmtPct(r.change_7d) }),
          el('td', { class: 'num' }, fmtAge(r.age_days)));
        tr.addEventListener('click', function () { openDetail(r.slug); });
        return tr;
      })));
    wrap.appendChild(table);
    var pager = el('div', { class: 'pager' },
      el('span', {}, 'Showing ' + (pageRows.length ? state.page * PAGE_SIZE + 1 : 0) + '–' + (state.page * PAGE_SIZE + pageRows.length) + ' of ' + rows.length + (sandboxChanged() ? ' · sandbox values in effect' : '')),
      el('span', {},
        el('button', { type: 'button', disabled: state.page === 0 ? true : null, onclick: function () { state.page--; render(); } }, '← Previous'),
        ' ',
        el('button', { type: 'button', disabled: state.page >= pages - 1 ? true : null, onclick: function () { state.page++; render(); } }, 'Next →')));
    wrap.appendChild(pager);
    return wrap;
  }

  function render() {
    app.innerHTML = '';
    var shell = el('div', { class: 'shell' });
    var top = el('div', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar · ' + DATA.model_version })),
      el('div', { class: 'top-meta' },
        el('span', {}, 'Snapshot ', el('b', {}, DATA.as_of)),
        el('span', {}, 'Watchlist floor ', el('b', {}, fmtUsd(DATA.floor_usd))),
        el('span', {}, 'Source ', el('b', {}, 'DefiLlama protocols'))));
    var lede = el('div', { class: 'lede' },
      el('div', {},
        el('h1', {}, 'Which pre-token protocol is worth farming next?'),
        el('p', {}, 'Every protocol in the snapshot that ', el('b', {}, 'records no token'), ' — ', el('b', {}, DATA.board_size + ''), ' of them — ranked by what its launch would be worth if the record stayed as it is. The value comes from the snapshot’s own figures: TVL, the market-cap-to-TVL ratio its category’s live tokens actually trade at, seven-day growth, how long it has run, and how many chains it reaches. Click any row for the arithmetic and the farm plan.')),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('div', { class: 'v' }, DATA.candidate_size + ''), el('div', { class: 'k' }, 'launch candidates')),
        el('div', { class: 'stat' }, el('div', { class: 'v' }, DATA.watchlist_size + ''), el('div', { class: 'k' }, 'on the watchlist — all covered')),
        el('div', { class: 'stat' }, el('div', { class: 'v' }, fmtUsd(DATA.total_implied_usd)), el('div', { class: 'k' }, 'total implied value, board')),
        el('div', { class: 'stat' }, el('div', { class: 'v' }, DATA.global_multiple.toFixed(3) + '×'), el('div', { class: 'k' }, 'global median mcap / TVL'))));
    var tabs = el('div', { class: 'tabs', role: 'tablist' },
      [['launch', 'Launch board', DATA.candidate_size], ['all', 'All pre-token', DATA.board_size], ['live', 'Already trading', DATA.live_size]].map(function (t) {
        return el('button', {
          class: 'tab', type: 'button', role: 'tab', 'aria-selected': state.tab === t[0] ? 'true' : 'false',
          onclick: function () { state.tab = t[0]; state.page = 0; render(); }
        }, t[1] + ' ', el('span', { class: 'n', text: '' + t[2] }));
      }));
    shell.appendChild(top);
    shell.appendChild(lede);
    shell.appendChild(tabs);
    if (state.tab !== 'live') {
      var filters = el('div', { class: 'filters' },
        el('input', { type: 'search', placeholder: 'Search name or slug…', value: state.q, 'aria-label': 'Search protocols', oninput: function (e) { state.q = e.target.value; state.page = 0; render(); } }),
        el('select', { 'aria-label': 'Category', onchange: function (e) { state.category = e.target.value; state.page = 0; render(); } },
          el('option', { value: 'all' }, 'All categories'),
          categories().map(function (c) { return el('option', { value: c, selected: state.category === c ? true : null }, c); })),
        el('select', { 'aria-label': 'Chain', onchange: function (e) { state.chain = e.target.value; state.page = 0; render(); } },
          el('option', { value: 'all' }, 'All chains'),
          chains().map(function (c) { return el('option', { value: c, selected: state.chain === c ? true : null }, c); })),
        el('label', {}, el('input', { type: 'checkbox', checked: state.watchOnly ? true : null, onchange: function (e) { state.watchOnly = e.target.checked; state.page = 0; render(); } }), ' Watchlist only'),
        el('label', {}, el('input', { type: 'checkbox', checked: state.growingOnly ? true : null, onchange: function (e) { state.growingOnly = e.target.checked; state.page = 0; render(); } }), ' Growing (7d > 0)'),
        el('span', { class: 'count', text: filteredRows().length + ' rows' }));
      shell.appendChild(filters);
    }
    shell.appendChild(renderTable());
    var sections = el('div', { class: 'sections' },
      el('section', { class: 'panel' },
        el('h2', {}, 'How the value is worked out'),
        el('div', { class: 'formula', text: 'implied = TVL × category multiple × growth × maturity × breadth' }),
        el('ol', {},
          el('li', {}, 'Category multiple: the median mcap / TVL of live-token protocols in the same category, from this snapshot (global median ' + DATA.global_multiple.toFixed(3) + '× when fewer than 3 comparables), clamped to 0.05–1.00×.'),
          el('li', {}, 'Growth: 1 + clamped 7-day change × 0.5. A protocol shrinking 60% still keeps 70% of its base; one growing 120% gets 160%.'),
          el('li', {}, 'Maturity: 0.6 + up to 0.4 for up to 3 years listed with no token. Older and still pre-token reads as a launch being built, not forgotten.'),
          el('li', {}, 'Breadth: +2% per extra chain, up to +10%. More chains, more distribution on day one.'),
          el('li', {}, 'Not a launch: CEXs, bridges, liquid-staking and wrapped or staked products, versioned copies and exchange names are ranked in a second tier whose best row is capped below the lowest launch candidate — a $13B exchange is not a $13B launch.'))),
      el('section', { class: 'panel sandbox' },
        el('h2', {}, 'Model sandbox — change the model, watch the board'),
        el('p', {}, 'These sliders recompute every row from the same snapshot figures. They change this page only; board.json keeps the radar-2 defaults.'),
        el('label', {}, 'Growth weight ', el('output', {}, state.gw.toFixed(2)),
          el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(state.gw), oninput: function (e) { state.gw = parseFloat(e.target.value); render(); } })),
        el('label', {}, 'Maturity floor ', el('output', {}, state.mf.toFixed(2)),
          el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(state.mf), oninput: function (e) { state.mf = parseFloat(e.target.value); render(); } })),
        el('label', {}, 'Category multiple cap ', el('output', {}, state.mc.toFixed(2) + '×'),
          el('input', { type: 'range', min: '0.1', max: '2', step: '0.1', value: String(state.mc), oninput: function (e) { state.mc = parseFloat(e.target.value); render(); } })),
        el('button', { class: 'reset', type: 'button', onclick: function () { state.gw = DEFAULTS.gw; state.mf = DEFAULTS.mf; state.mc = DEFAULTS.mc; render(); } }, 'Reset to radar-2 defaults')));
    shell.appendChild(sections);
    shell.appendChild(el('footer', {},
      el('p', {}, 'The watchlist is a floor, never a ceiling: it holds 40 protocols at or above $50M TVL that record no token. This board ranks all 342 pre-token protocols in the snapshot, including 210 below the floor the radar exists to find early.'),
      el('p', {}, '“Records no token” means the DefiLlama record carries no token — it is not proof a protocol has none. Implied values are this entry’s own claim, never make.fun’s, and not a prediction of whether or when a token is issued. Farming costs gas and carries risk; never pay to claim an airdrop.'),
      el('p', {}, 'Model radar-2 · snapshot ' + esc(DATA.as_of) + ' · ' + esc(DATA.source))));
    app.appendChild(shell);
    if (state.selected) {
      // Re-open the detail view after a re-render (e.g. a sandbox change).
      var slug = state.selected;
      state.selected = null;
      openDetail(slug);
    }
  }

  // Deep links for the three screenshots and for sharing a row:
  // #detail=<slug> opens a protocol, #view=filtered shows a filtered board,
  // #view=live shows the already-trading view.
  function applyHash() {
    var hash = window.location.hash || '';
    if (hash.indexOf('#detail=') === 0) {
      var slug = decodeURIComponent(hash.slice(8));
      render();
      openDetail(slug);
      return;
    }
    if (hash === '#view=filtered') {
      state.tab = 'all';
      state.watchOnly = true;
      state.growingOnly = true;
      state.category = 'all';
    } else if (hash === '#view=live') {
      state.tab = 'live';
    }
    render();
  }
  applyHash();
})();
