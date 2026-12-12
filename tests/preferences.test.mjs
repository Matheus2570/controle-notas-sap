import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults, parsePreferences, serializePreferences, exceedsLimit, themeVariables} from '../src/preferences.js';

test('preferências versionadas aceitam apenas campos conhecidos e valores válidos', () => {
  const p = {...defaults, quantity: 1.375, theme:'system', site:'site-20'};
  const json = serializePreferences({...p, materials:[1], colors:{...p.colors,extra:'x'}});
  assert.deepEqual(parsePreferences(json), p);
  for (const bad of [{pageSize:0}, {recent:2.5}, {invoiceLimit:-1}, {quantity:0.0008}, {quantity:'1'},
    {name:'  '}, {showSite:1}, {colors:{}}, {accent:'url(x)'}, {theme:'blue'}, {status:'nota_recebida'}]) {
    assert.throws(() => parsePreferences(serializePreferences({...p,...bad})));
  }
  assert.throws(() => parsePreferences('{}'));
  assert.throws(() => parsePreferences('not JSON'));
  assert.throws(() => parsePreferences(json.replace('"version": 1','"version": 2')));
});

test('limite local permite preservar ou reduzir notas anteriores, sem substituir vínculos acima do limite', () => {
  const original = ['a','b','c'];
  assert.equal(exceedsLimit(0,original),false);
  assert.equal(exceedsLimit(2,original),true);
  assert.equal(exceedsLimit(2,original,original),false);
  assert.equal(exceedsLimit(1,['a','c'],original),false);
  assert.equal(exceedsLimit(1,['a','d'],original),true);
  assert.equal(exceedsLimit(2,['a','d'],original),false);
});

test('cores extremas são adaptadas para leitura sem alterar a preferência', () => {
  const light = themeVariables({...defaults,accent:'#ffffff'},false);
  const dark = themeVariables({...defaults,accent:'#000000'},true);
  assert.notEqual(light['--primary'],'rgb(255,255,255)');
  assert.notEqual(dark['--link'],'rgb(0,0,0)');
  assert.equal(dark['--accent'],'#000000');
});
