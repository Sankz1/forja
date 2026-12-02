// Estado compartido de la interfaz (portado de ART/app.js:11, sin db/edhSubs).
// deckText sustituye a leer #deck del DOM: la vista Lista puede no estar montada.
// cmdVals/cmdInvalid guardan lo que muestran los campos Comandante/Partner.
export const state = {
  texts: null, textsLoading: false, textsStale: false,
  bracket: 3, budget: 0, total: 0, src: 'min',
  plan: null, edh: {},
  gameplan: null, gameplanSlug: '', themes: null, cmdSyn: null, pinsKey: '',
  rep: null, parsed: null,
  adds: new Set(), cuts: new Set(),
  comboFilter: 'all', undo: [],
  cmdOverride: null, cmdTyped: false, lastText: null, cmdBad: '',
  sim: null, hand: [], lib: [],
  deckText: '', sample: false,
  cmdVals: ['', ''], cmdInvalid: [false, false],
  notes: [],
};

// localStorage con prefijo forja:; sin almacenamiento no rompe nada
export const store = {
  get(k) { try { return localStorage.getItem('forja:' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('forja:' + k, v); } catch { /* sin almacenamiento */ } },
  del(k) { try { localStorage.removeItem('forja:' + k); } catch { /* sin almacenamiento */ } },
};
