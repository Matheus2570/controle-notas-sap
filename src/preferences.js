import {PROCESSES, STATUSES} from './domain.js';

export const preferencesKey = 'notaflow-preferencias-v1';
export const defaults = {
  name: 'NotaFlow',
  workspace: 'Wireframe',
  team: 'Torre de Manutenção',
  title: 'Visão geral',
  description: 'Acompanhe seus materiais, pedidos e notas fiscais.',
  theme: 'light',
  accent: '#315ee9',
  size: 'normal',
  colors: {
    rascunho: '#64748b', solicitado: '#dc890b', nota_recebida: '#3464de',
    concluido: '#079565', cancelado: '#d53d56',
  },
  pageSize: 25,
  recent: 8,
  invoiceLimit: 0,
  invoicePreview: 6,
  site: '',
  quantity: 1,
  process: 'indefinido',
  status: 'rascunho',
  group: true,
  showStats: true,
  showShortcuts: true,
  showSite: true,
  showProcess: true,
  showBlock: true,
  showTotal: true,
};

export const textLimits = {name: 28, workspace: 36, team: 42, title: 56, description: 140};
export const numberLimits = {
  pageSize: [1, 200], recent: [1, 50], invoiceLimit: [0, 99999], invoicePreview: [0, 100],
  quantity: [0.001, 999999999.999, 0.001],
};
export function validNumber(key, value) {
  const [min, max, step = 1] = numberLimits[key];
  return Number.isFinite(value) && value >= min && value <= max &&
    (step === 1 ? Number.isInteger(value) : Number(value.toFixed(3)) === value);
}

const isColor = v => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v);
const valid = {
  theme: v => ['light', 'dark', 'system'].includes(v),
  accent: isColor,
  size: v => ['small', 'normal', 'large'].includes(v),
  site: v => typeof v === 'string' && /^[\w-]{0,100}$/.test(v),
  process: v => PROCESSES.includes(v),
  status: v => ['rascunho', 'solicitado'].includes(v),
  colors: v => v && STATUSES.every(s => isColor(v[s])),
};

export function serializePreferences(values) {
  return JSON.stringify({version: 1, preferences: values}, null, 2);
}

export function parsePreferences(json) {
  const {version, preferences} = JSON.parse(json);
  if (version !== 1 || !preferences || typeof preferences !== 'object' || Array.isArray(preferences))
    throw new Error('Formato de preferências inválido.');
  // Only accept known settings. Never merge imported objects into application state.
  const result = {};
  for (const key of Object.keys(defaults)) {
    const v = preferences[key];
    const ok = valid[key] ? valid[key](v)
      : key in textLimits ? typeof v === 'string' && v.trim() && v.length <= textLimits[key]
      : key in numberLimits ? validNumber(key, v) : typeof v === 'boolean';
    if (!ok) throw new Error('Preferência inválida: ' + key);
    result[key] = key === 'colors' ? Object.fromEntries(STATUSES.map(s => [s, v[s]])) : v;
  }
  return result;
}

export function loadPreferences() {
  try {
    const json = localStorage.getItem(preferencesKey);
    return {values: json ? parsePreferences(json) : defaults, warning: ''};
  } catch {
    return {values: defaults, warning: 'Não foi possível ler as preferências locais. Usando os padrões.'};
  }
}

// Keep existing links editable even when a lower limit is set later.
export function exceedsLimit(limit, selected, original = []) {
  if (!limit || selected.length <= limit) return false;
  const existing = new Set(original);
  return selected.some(id => !existing.has(id));
}

// Move very pale or very dark picks towards the foreground until readable.
function readable(hex, dark) {
  const channels = hex.slice(1).match(/../g).map(x => parseInt(x, 16));
  const linear = n => n <= 10 ? n / 3294.6 : ((n / 255 + .055) / 1.055) ** 2.4;
  for (let i = 0; i <= 100; i++) {
    const rgb = channels.map(n => Math.round(n + ((dark ? 255 : 0) - n) * i / 100));
    const [r, g, b] = rgb.map(linear);
    const l = r * .2126 + g * .7152 + b * .0722;
    if (dark ? l >= .45 : l <= .15) return 'rgb(' + rgb.join(',') + ')';
  }
}

export function themeVariables(p, dark) {
  const vars = {
    '--accent': p.accent,
    '--primary': readable(p.accent, false),
    '--link': readable(p.accent, dark),
    '--font-size': {small: '14px', normal: '16px', large: '18px'}[p.size],
  };
  for (const status of STATUSES) {
    vars['--dot-' + status] = p.colors[status];
    vars['--text-' + status] = readable(p.colors[status], dark);
  }
  return vars;
}
