'use strict';

(function () {

  /* ══════════════════════════════════════════════════════════
     INJECT DYNAMIC STYLES (cursor, power sup, nth-root, tokens)
  ══════════════════════════════════════════════════════════ */
  const style = document.createElement('style');
  style.textContent = `
    .expr-cursor {
      display: inline-block;
      width: 2px;
      height: 1.1em;
      background: var(--cyan);
      margin-left: 1px;
      vertical-align: middle;
      border-radius: 1px;
      animation: blink-cur 0.9s step-end infinite;
      box-shadow: 0 0 6px var(--cyan);
    }
    @keyframes blink-cur { 50% { opacity: 0; } }

    .pow-exp {
      font-size: 0.7em;
      vertical-align: super;
      color: var(--violet);
      font-family: var(--mono);
    }

    .slot-ph {
      color: var(--dim);
      font-size: 0.8em;
    }

    .dim-zero { color: var(--dim); }

    .tok-fn    { color: var(--violet); }
    .tok-op    { color: var(--cyan); }
    .tok-pi    { color: var(--violet); }
    .tok-paren { color: var(--cyan); }

    /* nth-root construct (SHIFT + √) */
    .nth-root {
      display: inline-flex;
      align-items: flex-end;
      vertical-align: middle;
      margin: 0 2px;
    }
    .nth-root-index {
      font-size: 0.62em;
      color: var(--muted);
      margin-right: 1px;
      line-height: 1;
      transition: color 0.2s;
    }
    .expr-radical {
      font-family: var(--display);
      font-weight: 600;
      margin-right: 1px;
    }
    .nth-root-radicand {
      border-top: 1.5px solid currentColor;
      padding: 0 3px;
      transition: color 0.2s;
    }
    .root-active.phase-index .nth-root-index { color: var(--cyan); }
    .root-active.phase-radicand .nth-root-radicand { color: var(--cyan); }

    .expr-error { color: var(--pink) !important; font-size: 0.9rem; }

    @keyframes flash-result {
      0%   { opacity: 0.3; transform: scale(0.97); }
      100% { opacity: 1;   transform: scale(1); }
    }
    .result-flash { animation: flash-result 0.18s ease forwards; }
  `;
  document.head.appendChild(style);


  /* ══════════════════════════════════════════════════════════
     STATE
  ══════════════════════════════════════════════════════════ */
  /*
    tokens — array of committed, top-level token objects:
      { disp, comp, type }
        type: 'digit' | 'dot' | 'op' | 'fn' | 'paren' | 'pi' | 'root'
      'root' tokens carry .index and .radicand — each a full array
      of tokens (so a root's index/radicand can itself contain
      operators, functions, brackets, even a nested root).

    rootStack — a stack of *currently open / uncommitted* nth-root
      contexts, used while the user is actively typing a root via
      SHIFT + √:
        { index: [], radicand: [], phase: 'index' | 'radicand' }

      Control scheme (per spec):
        - SHIFT + √  -> opens a NEW root context (index phase),
                        nested inside whichever level is currently
                        active if one is already open.
        - Plain  √  while a root is open -> advances index -> radicand.
        - Backspace while radicand is empty -> back to index phase.
        - Backspace while index is empty -> cancels this root level.
        - )  while any root is open -> commits/closes the innermost
          root level (any still-unclosed literal brackets inside it
          are auto-closed at build time, same as top level).

    Plain '(' / ')' are literal tokens (type 'paren') pushed like any
    other character — no dedicated bracket stack is needed because
    unclosedParens() (character-counting) already tells us, at any
    moment, how many literal opens are outstanding in a given array.

    powerModeOpen — true while digits typed should extend the current
    exponent (after x^n). A second x^n press exits this (no operator
    needed before the next digit implies multiply). justExitedPower
    remembers that "just exited" state for exactly one next action —
    Backspace right after exiting undoes the exit and returns to
    typing the exponent, per spec.

    resultFormat — 'fraction' (default) or 'decimal', toggled by the
    a/b ⇄ .5 key. Only affects how a NUMERIC result is *displayed*;
    the underlying value is unchanged.

    afterEval — true right after = is pressed; next digit clears the
    expression and starts fresh (unless it's an operator, which
    carries lastResult forward).
  */
  let tokens          = [];
  let rootStack       = [];
  let isShift         = false;
  let isDeg           = true;
  let history         = [];
  let lastResult      = null;
  let afterEval       = false;
  let resultFormat    = 'fraction';   // 'fraction' | 'decimal'
  let powerModeOpen   = false;
  let justExitedPower = false;


  /* ══════════════════════════════════════════════════════════
     DOM REFS
  ══════════════════════════════════════════════════════════ */
  const $  = id => document.getElementById(id);
  const wrapper         = document.querySelector('.calc-wrapper');
  const exprEl          = $('expressionLine');
  const resultEl        = $('resultValue');
  const histListEl      = $('historyList');
  const histEmptyEl     = $('historyEmpty');
  const degBtnEl        = $('degBtn');
  const radBtnEl        = $('radBtn');
  const openParenBtnEl  = $('openParenBtn');
  const closeParenBtnEl = $('closeParenBtn');
  const piBtnEl         = $('piBtn');
  const formatBtnEl     = $('btnFormatToggle');


  /* ══════════════════════════════════════════════════════════
     HELPERS
  ══════════════════════════════════════════════════════════ */

  /* Escape HTML entities in display strings */
  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /* Format a number nicely */
  function fmtNum(n) {
    if (n === null || n === undefined) return '0';
    if (!isFinite(n)) return n > 0 ? '∞' : '-∞';
    if (Number.isNaN(n)) return 'Error';
    const cleaned = parseFloat(parseFloat(n).toPrecision(12));
    if (Math.abs(cleaned) < 1e15 && cleaned === Math.floor(cleaned)) {
      return cleaned.toLocaleString('fullwide', { useGrouping: false });
    }
    return String(cleaned);
  }

  /* Recursively build the JS-evaluable string from a token array */
  function buildComp(arr) {
    return arr
      .map(t => {
        if (t.type === 'root') {
          const n = buildComp(t.index) || '2';
          const x = buildComp(t.radicand) || '0';
          return `nthroot((${x}),(${n}))`;
        }
        return t.comp;
      })
      .join('');
  }

  /* Recursively build plain-text display string (for history) */
  function buildDispText(arr) {
    return arr
      .map(t => {
        if (t.type === 'root') {
          const n = buildDispText(t.index) || '2';
          const x = buildDispText(t.radicand) || '0';
          return `${n}√(${x})`;
        }
        return t.disp;
      })
      .join('');
  }

  /* Resolve the currently-open (uncommitted) root chain into a
     preview compute string, without mutating any state. */
  function resolvePendingRootStr(idx) {
    const ctx = rootStack[idx];
    let idxC = buildComp(ctx.index);
    let radC = buildComp(ctx.radicand);

    if (idx < rootStack.length - 1) {
      const childStr = resolvePendingRootStr(idx + 1);
      if (ctx.childSide === 'index') idxC += childStr;
      else radC += childStr;
    }

    if (!idxC) idxC = '2';
    if (!radC) radC = '0';
    return `nthroot((${radC}),(${idxC}))`;
  }

  function buildFullPreviewComp() {
    const base = buildComp(tokens);
    if (!rootStack.length) return base;
    return base + resolvePendingRootStr(0);
  }

  /* Count unmatched open parens in comp string */
  function unclosedParens(str) {
    let n = 0;
    for (const ch of str) {
      if (ch === '(') n++;
      else if (ch === ')') n--;
    }
    return Math.max(0, n);
  }


  /* ══════════════════════════════════════════════════════════
     SAFE EVALUATOR
  ══════════════════════════════════════════════════════════ */
  function safeEval(compStr) {
    if (!compStr.trim()) return null;
    try {
      /* eslint-disable no-new-func */
      const fn = new Function('__deg__', `
        "use strict";
        const _r  = x => __deg__ ? x * Math.PI / 180 : x;
        const _d  = x => __deg__ ? x * 180 / Math.PI : x;
        const sin  = x => Math.sin(_r(x));
        const cos  = x => Math.cos(_r(x));
        const tan  = x => Math.tan(_r(x));
        const asin = x => _d(Math.asin(x));
        const acos = x => _d(Math.acos(x));
        const atan = x => _d(Math.atan(x));
        const sqrt = x => Math.sqrt(x);
        const cbrt = x => Math.cbrt(x);
        const nthroot = (x, n) => {
          if (n === 0) return NaN;
          if (x < 0) {
            if (Math.abs(n % 2) === 1) return -Math.pow(-x, 1 / n);
            return NaN;
          }
          return Math.pow(x, 1 / n);
        };
        const log  = x => Math.log10(x);
        const ln   = x => Math.log(x);
        const abs  = x => Math.abs(x);
        const PI   = Math.PI;
        const E    = Math.E;
        try { return (${compStr}); } catch(_) { return null; }
      `);
      /* eslint-enable no-new-func */
      const r = fn(isDeg);
      if (r === undefined) return null;
      return r;
    } catch {
      return null;
    }
  }


  /* ══════════════════════════════════════════════════════════
     FRACTION-FORMAT RESULT RENDERING
  ══════════════════════════════════════════════════════════ */

  /* Rational approximation via continued fractions. Returns
     { num, den, neg } for a "clean" fraction within tolerance, or
     null if no such fraction exists within maxDen (e.g. irrational
     results like sqrt(2) correctly fall back to decimal). */
  function toFraction(x, tolerance = 1e-9, maxDen = 1000000) {
    const neg = x < 0;
    const ax = Math.abs(x);

    let h0 = 0, h1 = 1, k0 = 1, k1 = 0;
    let b = ax;
    let found = false;
    let rh = 0, rk = 1;

    for (let i = 0; i < 40; i++) {
      const a = Math.floor(b);
      const h = a * h1 + h0;
      const k = a * k1 + k0;
      if (k > maxDen) break;

      h0 = h1; h1 = h;
      k0 = k1; k1 = k;
      rh = h; rk = k;

      if (k !== 0 && Math.abs(ax - h / k) < tolerance) {
        found = true;
        break;
      }

      const frac = b - a;
      if (frac < 1e-12) break;
      b = 1 / frac;
    }

    if (!found) return null;
    return { num: Math.round(rh), den: Math.round(rk), neg };
  }

  /* Build the HTML to show for a numeric result, honoring
     resultFormat. Falls back to plain decimal for whole numbers
     and for values with no clean small-denominator fraction. */
  function formatResultHTML(r) {
    if (r === null || r === undefined || Number.isNaN(r)) return 'Error';
    if (!isFinite(r)) return r > 0 ? '∞' : '-∞';
    if (resultFormat === 'decimal') return esc(fmtNum(r));

    const rounded = Math.round(r);
    if (Math.abs(r - rounded) < 1e-9) return esc(fmtNum(r));

    const fr = toFraction(r);
    if (!fr || fr.den <= 1) return esc(fmtNum(r));

    const sign = fr.neg ? '−' : '';
    return `${sign}<span class="frac"><span class="frac-num">${fr.num}</span><span class="frac-den">${fr.den}</span></span>`;
  }


  /* ══════════════════════════════════════════════════════════
     RENDER
  ══════════════════════════════════════════════════════════ */

  /* Recursively render a token array to HTML (used for the
     top-level expression AND for any root's index/radicand) */
  function renderTokenArray(arr) {
    let html = '';
    let inPow = false;

    for (let i = 0; i < arr.length; i++) {
      const t = arr[i];

      if (inPow && t.type !== 'digit' && t.type !== 'dot' && t.type !== 'pi') {
        html += '</sup>';
        inPow = false;
      }

      if (t.type === 'root') {
        html += `<span class="nth-root">` +
                `<sup class="nth-root-index">${renderTokenArray(t.index)}</sup>` +
                `<span class="expr-radical">√</span>` +
                `<span class="nth-root-radicand">${renderTokenArray(t.radicand)}</span>` +
                `</span>`;

      } else if (t.type === 'op' && t.comp === '**') {
        html += '<sup class="pow-exp">';
        inPow = true;

      } else {
        const cls = t.type === 'fn'    ? 'tok-fn'    :
                    t.type === 'op'    ? 'tok-op'    :
                    t.type === 'pi'    ? 'tok-pi'    :
                    t.type === 'paren' ? 'tok-paren' : '';
        html += cls
          ? `<span class="${cls}">${esc(t.disp)}</span>`
          : esc(t.disp);
      }
    }

    if (inPow) html += '</sup>';
    return html;
  }

  /* Recursively render the chain of currently-open (uncommitted)
     root contexts, embedding a nested child root into whichever
     side (index/radicand) it was opened on. */
  function renderActiveRootChain(idx) {
    const ctx = rootStack[idx];
    const hasChild = idx < rootStack.length - 1;

    let idxHtml = renderTokenArray(ctx.index);
    let radHtml = renderTokenArray(ctx.radicand);

    if (hasChild) {
      const childHtml = renderActiveRootChain(idx + 1);
      if (ctx.childSide === 'index') idxHtml += childHtml;
      else radHtml += childHtml;
    }

    const childInIndex = hasChild && ctx.childSide === 'index';
    const childInRad   = hasChild && ctx.childSide === 'radicand';

    if (!ctx.index.length && !childInIndex) {
      idxHtml = '<span class="slot-ph">■</span>';
    }
    if (!ctx.radicand.length && !childInRad) {
      radHtml = '<span class="slot-ph">■</span>';
    }

    if (!hasChild) {
      if (ctx.phase === 'index') idxHtml += '<span class="expr-cursor"></span>';
      else radHtml += '<span class="expr-cursor"></span>';
    }

    const phaseClass = ctx.phase === 'index' ? 'phase-index' : 'phase-radicand';
    return `<span class="nth-root root-active ${phaseClass}">` +
           `<sup class="nth-root-index">${idxHtml}</sup>` +
           `<span class="expr-radical">√</span>` +
           `<span class="nth-root-radicand">${radHtml}</span>` +
           `</span>`;
  }

  function renderExpr() {
    if (!tokens.length && !rootStack.length) {
      exprEl.innerHTML = '<span class="dim-zero">0</span>';
      return;
    }

    let html = renderTokenArray(tokens);

    if (rootStack.length) {
      html += renderActiveRootChain(0);
    } else {
      html += '<span class="expr-cursor"></span>';
    }

    exprEl.innerHTML = html;

    const scrollEl = exprEl.closest('.expression-scroll');
    if (scrollEl) scrollEl.scrollLeft = scrollEl.scrollWidth;
  }

  /* Live result preview */
  function updateResult(flash = false) {
    const cs = buildFullPreviewComp();
    if (!cs.trim()) {
      resultEl.textContent = '0';
      resultEl.classList.remove('has-result', 'error');
      return;
    }

    const closed = cs + ')'.repeat(unclosedParens(cs));
    const r = safeEval(closed);

    if (r !== null && typeof r === 'number' && !Number.isNaN(r) && isFinite(r)) {
      resultEl.innerHTML = formatResultHTML(r);
      resultEl.classList.add('has-result');
      resultEl.classList.remove('error');
      lastResult = r;
    } else if (r === Infinity || r === -Infinity) {
      resultEl.textContent = r > 0 ? '∞' : '-∞';
      resultEl.classList.add('has-result');
      resultEl.classList.remove('error');
    } else {
      resultEl.textContent = cs.length > 1 ? '…' : '0';
      resultEl.classList.remove('has-result', 'error');
    }

    if (flash) {
      resultEl.classList.remove('result-flash');
      void resultEl.offsetWidth;
      resultEl.classList.add('result-flash');
    }
  }

  function refresh() {
    renderExpr();
    updateResult();
  }


  /* ══════════════════════════════════════════════════════════
     TOKEN PUSH HELPERS
  ══════════════════════════════════════════════════════════ */

  /* Returns the array that input should currently be pushed into:
     the innermost open root's active side, or top-level tokens if
     no root is being typed. */
  function activeArray() {
    if (rootStack.length) {
      const ctx = rootStack[rootStack.length - 1];
      return ctx.phase === 'index' ? ctx.index : ctx.radicand;
    }
    return tokens;
  }

  function pushToken(disp, comp, type) {
    activeArray().push({ disp, comp, type });
  }

  function prepareForInput(isOperator = false) {
    if (!afterEval) return;
    if (isOperator && lastResult !== null) {
      tokens = [{ disp: fmtNum(lastResult), comp: String(lastResult), type: 'digit' }];
    } else {
      tokens = [];
    }
    afterEval = false;
  }

  /* A token that represents a *finished* value (so pressing an
     opening construct like '(' / a function / π / a new root right
     after it should auto-multiply). Digits/dot count too, since a
     bracket/function/π immediately after a number always implies
     multiplication ("2(3+3)" -> 2*(3+3)). */
  function endsAsValue(tok) {
    if (!tok) return false;
    return tok.type === 'digit' || tok.type === 'dot' ||
           (tok.type === 'paren' && tok.comp === ')') ||
           tok.type === 'pi' || tok.type === 'root';
  }

  /* Narrower check used before a plain DIGIT press — a digit
     following another digit just extends the same number and must
     NOT multiply; only a truly closed value (a bracket, π, or a
     committed root) should trigger multiplication here. */
  function endsAsClosedValue(tok) {
    if (!tok) return false;
    return (tok.type === 'paren' && tok.comp === ')') ||
           tok.type === 'pi' || tok.type === 'root';
  }

  /* Used before pushing '(', a function-open, π, or a new root */
  function maybeInsertMultiplyBeforeOpen() {
    const arr = activeArray();
    const last = arr[arr.length - 1];
    if (justExitedPower || endsAsValue(last)) {
      arr.push({ disp: ' × ', comp: '*', type: 'op' });
    }
    justExitedPower = false;
    powerModeOpen = false;
  }

  /* Used before pushing a plain digit or dot */
  function maybeInsertMultiplyBeforeDigit() {
    const arr = activeArray();
    const last = arr[arr.length - 1];
    if (justExitedPower || endsAsClosedValue(last)) {
      arr.push({ disp: ' × ', comp: '*', type: 'op' });
    }
    justExitedPower = false;
  }


  /* ══════════════════════════════════════════════════════════
     ROOT (SHIFT + √) STATE MACHINE
  ══════════════════════════════════════════════════════════ */

  /* Commit the innermost open root context into its parent (either
     the root one level up, or top-level tokens). */
  function commitRootLevel() {
    const ctx = rootStack.pop();
    const parentArr = rootStack.length
      ? (rootStack[rootStack.length - 1].phase === 'index'
          ? rootStack[rootStack.length - 1].index
          : rootStack[rootStack.length - 1].radicand)
      : tokens;

    if (!ctx.index.length && !ctx.radicand.length) {
      return; // nothing was typed — discard silently
    }

    parentArr.push({
      type: 'root',
      index: ctx.index.length ? ctx.index : [{ disp: '2', comp: '2', type: 'digit' }],
      radicand: ctx.radicand.length ? ctx.radicand : [{ disp: '0', comp: '0', type: 'digit' }],
    });
  }


  /* ══════════════════════════════════════════════════════════
     ACTION HANDLERS
  ══════════════════════════════════════════════════════════ */

  function handleDigit(v) {
    prepareForInput();
    maybeInsertMultiplyBeforeDigit();
    pushToken(v, v, 'digit');
    refresh();
  }

  function handleDot() {
    prepareForInput();
    maybeInsertMultiplyBeforeDigit();
    const arr = activeArray();

    let segment = '';
    for (let i = arr.length - 1; i >= 0; i--) {
      const t = arr[i];
      if (t.type === 'op' || t.type === 'fn' || t.type === 'paren' ||
          t.type === 'pi' || t.type === 'root') break;
      segment = t.disp + segment;
    }
    if (segment.includes('.')) return;

    pushToken('.', '.', 'dot');
    refresh();
  }

  function handleOperator(v) {
    prepareForInput(true);
    powerModeOpen = false;
    justExitedPower = false;

    const arr = activeArray();
    const last = arr[arr.length - 1];
    if (last && last.type === 'op' && last.comp !== '**') {
      arr.pop();
    }

    const compMap = { '×': '*', '÷': '/', '+': '+', '−': '-' };
    pushToken(` ${v} `, compMap[v] ?? v, 'op');
    refresh();
  }

  function handleTrig(fn) {
    prepareForInput();
    maybeInsertMultiplyBeforeOpen();

    if (isShift) {
      const invMap = {
        sin: { disp: 'sin⁻¹(', comp: 'asin(' },
        cos: { disp: 'cos⁻¹(', comp: 'acos(' },
        tan: { disp: 'tan⁻¹(', comp: 'atan(' },
      };
      const { disp, comp } = invMap[fn];
      pushToken(disp, comp, 'fn');
    } else {
      pushToken(`${fn}(`, `${fn}(`, 'fn');
    }

    deactivateShift();
    refresh();
  }

  function handlePi() {
    prepareForInput();
    maybeInsertMultiplyBeforeOpen();
    pushToken('π', 'PI', 'pi');
    refresh();
  }

  function handleOpenParen() {
    prepareForInput();
    maybeInsertMultiplyBeforeOpen();
    pushToken('(', '(', 'paren');
    refresh();
  }

  function handleCloseParen() {
    prepareForInput();

    /* If a root is open, ')' closes/commits it (rule: close root
       with the ) bracket) rather than inserting a literal ')' */
    if (rootStack.length) {
      commitRootLevel();
      powerModeOpen = false;
      justExitedPower = false;
      refresh();
      return;
    }

    const arr = activeArray();
    const cs = buildComp(arr);
    if (unclosedParens(cs) > 0) {
      arr.push({ disp: ')', comp: ')', type: 'paren' });
      powerModeOpen = false;
      justExitedPower = false;
      refresh();
    }
    /* else: no open bracket to close — ignore the press */
  }

  function handleSqrt() {
    prepareForInput();

    /* Mid-typing an already-open root, plain press -> advance
       index phase to radicand phase */
    if (rootStack.length && !isShift) {
      const ctx = rootStack[rootStack.length - 1];
      if (ctx.phase === 'index') {
        ctx.phase = 'radicand';
      }
      refresh();
      return;
    }

    /* SHIFT + √ -> open a (possibly nested) nth-root editor */
    if (isShift) {
      maybeInsertMultiplyBeforeOpen();
      if (rootStack.length) {
        rootStack[rootStack.length - 1].childSide = rootStack[rootStack.length - 1].phase;
      }
      rootStack.push({ index: [], radicand: [], phase: 'index' });
      deactivateShift();
      refresh();
      return;
    }

    /* Plain √, no root open -> ordinary square root, same as V1 */
    maybeInsertMultiplyBeforeOpen();
    pushToken('√(', 'sqrt(', 'fn');
    refresh();
  }

  function handlePower() {
    if (powerModeOpen) {
      /* second press: exit exponent typing */
      powerModeOpen = false;
      justExitedPower = true;
      refresh();
      return;
    }

    prepareForInput(true);
    const arr = activeArray();
    const last = arr[arr.length - 1];
    if (!(last && last.comp === '**')) {
      pushToken('^', '**', 'op');
    }
    powerModeOpen = true;
    refresh();
  }

  function handleEquals() {
    /* Finalize any/all open root levels (innermost first) */
    while (rootStack.length) commitRootLevel();
    powerModeOpen = false;
    justExitedPower = false;

    const cs = buildComp(tokens);
    if (!cs.trim()) return;

    const closed = cs + ')'.repeat(unclosedParens(cs));
    const r = safeEval(closed);

    if (r !== null && typeof r === 'number' && !Number.isNaN(r)) {
      const dispText = buildDispText(tokens);

      saveHistory(dispText, r);

      resultEl.innerHTML = isFinite(r) ? formatResultHTML(r) : (r > 0 ? '∞' : '-∞');
      resultEl.classList.add('has-result');
      resultEl.classList.remove('error');
      resultEl.classList.remove('result-flash');
      void resultEl.offsetWidth;
      resultEl.classList.add('result-flash');

      lastResult = r;
      afterEval  = true;
    } else {
      resultEl.textContent = 'Math Error';
      resultEl.classList.add('error');
      resultEl.classList.remove('has-result');
      exprEl.style.animation = 'none';
      void exprEl.offsetWidth;
      exprEl.style.animation = '';
    }
  }

  function handleAC() {
    tokens          = [];
    rootStack       = [];
    afterEval       = false;
    lastResult      = null;
    powerModeOpen   = false;
    justExitedPower = false;
    resultEl.textContent = '0';
    resultEl.classList.remove('has-result', 'error', 'result-flash');
    renderExpr();
  }

  function handleBackspace() {
    afterEval = false;

    /* Undo a just-performed "exit exponent mode" press */
    if (justExitedPower) {
      powerModeOpen = true;
      justExitedPower = false;
      refresh();
      return;
    }

    if (rootStack.length) {
      const ctx = rootStack[rootStack.length - 1];

      if (ctx.phase === 'radicand') {
        if (ctx.radicand.length > 0) {
          ctx.radicand.pop();
        } else {
          ctx.phase = 'index'; // back to index editing
        }
      } else {
        if (ctx.index.length > 0) {
          ctx.index.pop();
        } else {
          rootStack.pop(); // cancel this (empty) root level entirely
          if (rootStack.length) delete rootStack[rootStack.length - 1].childSide;
        }
      }
      recalcPowerModeFromArray();
      refresh();
      return;
    }

    if (tokens.length > 0) {
      tokens.pop();
      recalcPowerModeFromArray();
      refresh();
    }
  }

  /* After any deletion, re-derive whether we're sitting right after
     a '^' — lets repeated Backspace presses naturally walk back into
     exponent-typing mode, per spec. */
  function recalcPowerModeFromArray() {
    const arr = activeArray();
    const last = arr[arr.length - 1];
    powerModeOpen = !!(last && last.type === 'op' && last.comp === '**');
  }

  function handleShift() {
    isShift = !isShift;
    wrapper.classList.toggle('shift-active', isShift);
  }

  function deactivateShift() {
    if (!isShift) return;
    isShift = false;
    wrapper.classList.remove('shift-active');
  }

  function setAngleMode(mode) {
    isDeg = (mode === 'deg');
    degBtnEl.classList.toggle('active', isDeg);
    radBtnEl.classList.toggle('active', !isDeg);
    updateResult();
  }

  function handleFormatToggle() {
    resultFormat = (resultFormat === 'fraction') ? 'decimal' : 'fraction';
    formatBtnEl.classList.toggle('is-decimal-mode', resultFormat === 'decimal');

    if (afterEval && lastResult !== null) {
      resultEl.innerHTML = isFinite(lastResult)
        ? formatResultHTML(lastResult)
        : (lastResult > 0 ? '∞' : '-∞');
      resultEl.classList.add('has-result');
      resultEl.classList.remove('error');
    } else {
      updateResult(true);
    }
  }

  function handleReset() {
    tokens          = [];
    rootStack       = [];
    isShift         = false;
    afterEval       = false;
    lastResult      = null;
    history         = [];
    isDeg           = true;
    resultFormat    = 'fraction';
    powerModeOpen   = false;
    justExitedPower = false;

    wrapper.classList.remove('shift-active');
    degBtnEl.classList.add('active');
    radBtnEl.classList.remove('active');
    formatBtnEl.classList.remove('is-decimal-mode');

    resultEl.textContent = '0';
    resultEl.classList.remove('has-result', 'error', 'result-flash');

    histListEl.querySelectorAll('.history-entry').forEach(e => e.remove());
    histEmptyEl.style.display = '';

    renderExpr();
  }


  /* ══════════════════════════════════════════════════════════
     HISTORY
  ══════════════════════════════════════════════════════════ */
  function saveHistory(expr, rawValue) {
    const html = isFinite(rawValue) ? formatResultHTML(rawValue) : (rawValue > 0 ? '∞' : '-∞');
    history.unshift({ expr, raw: rawValue, html });
    if (history.length > 40) history.pop();
    renderHistory();
  }

  function renderHistory() {
    histEmptyEl.style.display = history.length ? 'none' : '';

    histListEl.querySelectorAll('.history-entry').forEach(e => e.remove());

    history.forEach((item, i) => {
      const el = document.createElement('div');
      el.className = 'history-entry';
      el.title = 'Tap to recall result';
      el.innerHTML =
        `<span class="history-expr">${esc(item.expr)}</span>` +
        `<span class="history-result">= ${item.html}</span>`;
      el.addEventListener('click', () => recallHistory(i));
      histListEl.appendChild(el);
    });

    histListEl.parentElement.scrollTop = 0;
  }

  function recallHistory(i) {
    const item = history[i];
    if (item && typeof item.raw === 'number' && !Number.isNaN(item.raw)) {
      tokens          = [{ disp: fmtNum(item.raw), comp: String(item.raw), type: 'digit' }];
      rootStack       = [];
      lastResult      = item.raw;
      afterEval       = false;
      powerModeOpen   = false;
      justExitedPower = false;
      refresh();
    }
  }


  /* ══════════════════════════════════════════════════════════
     EVENT BINDING — KEYPAD BUTTONS
  ══════════════════════════════════════════════════════════ */
  document.querySelectorAll('.key').forEach(btn => {
    btn.addEventListener('pointerdown', () => btn.classList.add('pressing'));
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev =>
      btn.addEventListener(ev, () => btn.classList.remove('pressing'))
    );

    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      const value  = btn.dataset.value;

      switch (action) {
        case 'digit':        handleDigit(value);     break;
        case 'dot':          handleDot();             break;
        case 'operator':     handleOperator(value);   break;
        case 'sin':          handleTrig('sin');        break;
        case 'cos':          handleTrig('cos');        break;
        case 'tan':          handleTrig('tan');        break;
        case 'sqrt':         handleSqrt();            break;
        case 'power':        handlePower();           break;
        case 'equals':       handleEquals();          break;
        case 'allClear':     handleAC();              break;
        case 'backspace':    handleBackspace();       break;
        case 'shift':        handleShift();           break;
        case 'formatToggle': handleFormatToggle();    break;
        default: break;
      }
    });
  });

  /* Function bar — DEG / RAD / ( / ) / π */
  degBtnEl.addEventListener('click', () => setAngleMode('deg'));
  radBtnEl.addEventListener('click', () => setAngleMode('rad'));
  openParenBtnEl.addEventListener('click', handleOpenParen);
  closeParenBtnEl.addEventListener('click', handleCloseParen);
  piBtnEl.addEventListener('click', handlePi);

  /* Reset */
  document.getElementById('resetBtn').addEventListener('click', handleReset);


  /* ══════════════════════════════════════════════════════════
     KEYBOARD SUPPORT
  ══════════════════════════════════════════════════════════ */
  document.addEventListener('keydown', e => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

    const k = e.key;

    if (k >= '0' && k <= '9')             { handleDigit(k);          return; }
    if (k === '.')                         { handleDot();             return; }
    if (k === '+')                         { handleOperator('+');      return; }
    if (k === '-')                         { handleOperator('−');      return; }
    if (k === '*')                         { handleOperator('×');      return; }
    if (k === '/')       { e.preventDefault(); handleOperator('÷'); return; }
    if (k === '^')                         { handlePower();            return; }
    if (k === '(')                         { handleOpenParen();        return; }
    if (k === ')')                         { handleCloseParen();       return; }
    if (k === 'Enter' || k === '=')        { handleEquals();           return; }
    if (k === 'Backspace')                 { handleBackspace();        return; }
    if (k === 'Escape' || k === 'Delete')  { handleAC();              return; }
    if (k.toLowerCase() === 's')           { handleTrig('sin');        return; }
    if (k.toLowerCase() === 'c')           { handleTrig('cos');        return; }
    if (k.toLowerCase() === 't')           { handleTrig('tan');        return; }
    if (k.toLowerCase() === 'r')           { handleSqrt();            return; }
    if (k.toLowerCase() === 'p')           { handlePi();              return; }
    if (k === 'F1')     { e.preventDefault(); handleShift();          return; }
    if (k === 'F2')     { e.preventDefault(); setAngleMode(isDeg ? 'rad' : 'deg'); return; }
    if (k === 'F5')     { e.preventDefault(); handleReset();          return; }

    const keyMap = {
      '+': '[data-value="+"]',   '-': '[data-value="−"]',
      '*': '[data-value="×"]',   '/': '[data-value="÷"]',
    };
    const sel = keyMap[k];
    if (sel) {
      const el = document.querySelector(`.key${sel}`);
      if (el) {
        el.classList.add('pressing');
        setTimeout(() => el.classList.remove('pressing'), 120);
      }
    }
  });


  /* ══════════════════════════════════════════════════════════
     INIT
  ══════════════════════════════════════════════════════════ */
  degBtnEl.classList.add('active');
  radBtnEl.classList.remove('active');
  renderExpr();

})();