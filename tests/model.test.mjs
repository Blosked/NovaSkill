import {test} from 'node:test';
import assert from 'node:assert/strict';
import {months,funnels,calculate,staffPlan} from '../dist/model.mjs';
test('исходные данные и воронки',()=>{
  assert.deepEqual(months.map(m=>[m.warm,m.hot]),[[92,9],[127,14],[176,18]]);
  assert.deepEqual(funnels.warm.counts,[100,64,18,7]);
  assert.deepEqual(funnels.hot.counts,[100,82,61,43]);
});
test('дефицит, баланс и резерв для обычной смены',()=>{
  assert.equal(calculate(6).status,'deficit');
  assert.equal(calculate(7).status,'balance');
  assert.equal(calculate(8).status,'reserve');
  assert.equal(calculate(7).capacity,49);
  assert.equal(calculate(7).delta,1);
});
test('расчёт штата и альтернативный график',()=>{
  assert.deepEqual(staffPlan(),{minimum:7,weekly:49,base:10,reserve:13});
  assert.equal(staffPlan(48,6).base,9);
});
test('условная нагрузка в дни запуска',()=>{
  assert.equal(calculate(7,'launch').minimum,17);
  assert.equal(calculate(7,'peak').minimum,27);
  assert.equal(calculate(7,'peak').status,'deficit');
});
test('валидация количества менеджеров',()=>{
  assert.throws(()=>calculate(0), RangeError);
  assert.throws(()=>calculate(30.5), RangeError);
});
