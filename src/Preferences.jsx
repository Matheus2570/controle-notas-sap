import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Check, Download, Upload, RotateCcw, Monitor, Moon, Sun, Palette, SlidersHorizontal, LayoutDashboard, HardDrive, AlertCircle} from 'lucide-react';
import {PROCESSES, PROCESS_NAMES, STATUSES, STATUS_NAMES} from './domain.js';
import {defaults, loadPreferences, parsePreferences, serializePreferences, preferencesKey, textLimits, numberLimits, validNumber, themeVariables} from './preferences.js';

export const Preferences = React.createContext(defaults);

export function usePreferences() {
  const [{values, warning}, setState] = useState(loadPreferences);
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const dark = values.theme === 'dark' || (values.theme === 'system' && systemDark);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const changed = () => setSystemDark(media.matches);
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = dark ? 'dark' : 'light';
    for (const [key, value] of Object.entries(themeVariables(values, dark)))
      root.style.setProperty(key, value);
    document.title = values.name + ' | ' + values.team;
  }, [values, dark]);

  function save(next) {
    try {
      localStorage.setItem(preferencesKey, serializePreferences(next));
      setState({values: next, warning: ''});
    } catch {
      setState({values: next, warning: 'Sem acesso ao armazenamento local. As mudanças valem apenas nesta sessão.'});
    }
  }
  return {values, dark, warning, save};
}

const palettes = [
  ['Azul', defaults.accent], ['Índigo', '#694bdb'], ['Turquesa', '#00847f'],
  ['Verde', '#168348'], ['Laranja', '#d45b12'], ['Rosa', '#c03277'],
];
const tabs = [['style', 'Aparência', Palette], ['routine', 'Rotina e notas', SlidersHorizontal], ['home', 'Painel e textos', LayoutDashboard]];

function InputSetting({label, field, value, change, hint}) {
  const numeric = field in numberLimits;
  const [min, max, step = 1] = numberLimits[field] || [];
  const [draft, setDraft] = useState(null);
  const invalid = draft !== null && (numeric ? !draft || !validNumber(field, Number(draft)) : !draft.trim());
  function edit(raw) {
    setDraft(raw);
    if (numeric ? raw && validNumber(field, Number(raw)) : raw.trim()) change(field, numeric ? Number(raw) : raw.trim());
  }
  return <label className="field">
    <span className="field-label">{label}</span>
    <input {...(numeric ? {type:'number', min, max, step} : {maxLength:textLimits[field]})}
      value={draft ?? value} onChange={e => edit(e.target.value)} onBlur={() => setDraft(null)} aria-invalid={invalid}/>
    {invalid ? <span className="error-text">{numeric ? 'Use um valor entre ' + min + ' e ' + max + (step === 1 ? ', sem decimais.' : ', com até 3 decimais.') : 'Preencha este campo.'}</span>
      : hint && <span className="field-hint">{hint}</span>}
  </label>;
}

export function PreferencesPanel({settings, sites, notify}) {
  const {values:p, save, warning} = settings;
  const [tab, setTab] = useState('style');
  const upload = useRef(null);
  const change = (field, value) => save({...p, [field]: value});
  const input = (field, label, hint) => <InputSetting {...{field, label, hint, change}} value={p[field]}/>;
  const select = (field, label, choices) => <label className="field">
    <span className="field-label">{label}</span>
    <select value={p[field]} onChange={e => change(field, e.target.value)}>
      {choices.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </label>;
  const toggle = (field, label) => <label className="pref-switch">
    <input type="checkbox" role="switch" checked={p[field]} onChange={e => change(field, e.target.checked)}/>{label}
  </label>;

  function exportFile() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([serializePreferences(p)], {type:'application/json'}));
    link.download = 'NotaFlow-preferencias.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  }
  async function importFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 32768) throw new Error();
      const next = parsePreferences(await file.text());
      const missing = next.site && !sites.some(site => site.id === next.site);
      if (missing) next.site = '';
      if (!window.confirm('Substituir as preferências deste navegador?' + (missing ? ' O site padrão não existe aqui. Será usado o primeiro disponível.' : ''))) return;
      save(next);
      notify('Preferências importadas.');
    } catch {
      notify('Arquivo inválido. Escolha um JSON de preferências exportado pelo NotaFlow.', true);
    }
  }
  function restore() {
    if (!window.confirm('Restaurar as preferências originais? Seus sites, materiais e notas serão preservados.')) return;
    save(defaults);
    notify('Preferências restauradas.');
  }

  return <section className="panel preferences" aria-label="Preferências locais">
    <div className="pref-top">
      <div className="pref-tabs">{tabs.map(([key, label, Icon]) =>
        <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}><Icon size={16}/>{label}</button>)}</div>
      <span className="pref-storage" role="status">{warning ? <><AlertCircle size={16}/>{warning}</> : <><HardDrive size={16}/>Salvo automaticamente neste navegador</>}</span>
    </div>
    {tab === 'style' && <div className="pref-content">
      <div className="pref-group">
        <h2>Tema e leitura</h2>
        <div className="theme-options">{[['light','Claro',Sun], ['dark','Escuro',Moon], ['system','Sistema',Monitor]].map(([key,label,Icon]) =>
          <button key={key} aria-pressed={p.theme === key} onClick={() => change('theme',key)}><Icon size={18}/>{label}</button>)}</div>
        {select('size','Tamanho da fonte',[['small','Pequena'],['normal','Padrão'],['large','Grande']])}
        <h3>Cor principal</h3>
        <div className="swatches">{palettes.map(([label,color]) =>
          <button key={color} aria-label={label} title={label} aria-pressed={color === p.accent} style={{background:color}} onClick={() => change('accent',color)}>{color === p.accent && <Check size={17}/>}</button>)}
          <label className="custom-swatch"><input type="color" aria-label="Cor personalizada" value={p.accent} onChange={e => change('accent',e.target.value)}/>{p.accent.toUpperCase()}</label>
        </div>
        <p>O contraste dos textos e botões se ajusta ao tema.</p>
      </div>
      <div className="pref-group">
        <h2>Cores das situações</h2>
        {STATUSES.map(s => <label key={s} className="status-setting">
          <span className={'status status-' + s}><span className="status-dot"/>{STATUS_NAMES[s]}</span>
          <span>{p.colors[s].toUpperCase()}</span>
          <input type="color" aria-label={'Cor de ' + STATUS_NAMES[s]} value={p.colors[s]} onChange={e => change('colors',{...p.colors,[s]:e.target.value})}/>
        </label>)}
      </div>
    </div>}
    {tab === 'routine' && <div className="pref-content">
      <div className="pref-group">
        <h2>Notas e listas</h2>
        {input('invoiceLimit','Limite de itens por nota','Zero deixa a seleção livre. Cada lançamento conta como um item. Notas existentes mantêm seus vínculos.')}
        {input('invoicePreview','Itens visíveis por nota','Acima deste número, a lista fica recolhida até você abrir.')}
        {input('pageSize','Registros por página','Em Lançamentos e Consulta SAP / Forms.')}
        {input('recent','Lançamentos na visão geral')}
      </div>
      <div className="pref-group">
        <h2>Novos lançamentos</h2>
        {select('site','Site padrão',[['','Primeiro disponível'],...sites.map(s => [s.id,s.name]), ...(p.site && !sites.some(s => s.id === p.site) ? [[p.site,'Site indisponível · selecione outro']] : [])])}
        {select('process','Processo padrão',PROCESSES.map(k => [k, PROCESS_NAMES[k]]))}
        {input('quantity','Quantidade padrão')}
        {select('status','Situação inicial',['rascunho','solicitado'].map(k => [k, STATUS_NAMES[k]]))}
        {toggle('group','Organizar em blocos automaticamente')}
        <p>Ao colar do Excel, o processo e a quantidade vêm da planilha.</p>
      </div>
    </div>}
    {tab === 'home' && <div className="pref-content">
      <div className="pref-group">
        <h2>Identidade do sistema</h2>
        {input('name','Nome do sistema')}{input('team','Nome da equipe')}{input('workspace','Área de trabalho')}
        {input('title','Título da visão geral')}{input('description','Descrição da visão geral')}
      </div>
      <div className="pref-group">
        <h2>Visão geral</h2>
        {toggle('showStats','Indicadores')}{toggle('showShortcuts','Acesso rápido')}
        <h3>Informações nas tabelas de materiais</h3>
        {toggle('showSite','Site')}{toggle('showProcess','Processo')}{toggle('showBlock','Nome do bloco')}{toggle('showTotal','Valor total')}
        <p>As exportações continuam com todas as colunas.</p>
      </div>
    </div>}
    <div className="preferences-footer">
      <button className="btn btn-secondary" onClick={exportFile}><Download size={16}/>Exportar preferências</button>
      <input hidden type="file" accept=".json,application/json" ref={upload} onChange={importFile} aria-label="Arquivo de preferências"/>
      <button className="btn btn-secondary" onClick={() => upload.current.click()}><Upload size={16}/>Importar preferências</button>
      <button className="btn btn-ghost" onClick={restore}><RotateCcw size={16}/>Restaurar padrões</button>
    </div>
  </section>;
}
