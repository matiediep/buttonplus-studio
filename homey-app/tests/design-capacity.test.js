'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {Worker} = require('node:worker_threads');
const {compileDesign} = require('../lib/native/CompileDesign');

test('SVG compilation releases the worker both on success and when a legacy design exceeds storage', async t => {
  const stopWorker=t.mock.method(Worker.prototype,'terminate');
  const elements = Array.from({length:8}, (_, index) => ({
    type:'image', x:0, y:0, width:100, height:100,
    svg:`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="#${(index * 32).toString(16).padStart(2,'0')}0000"/></svg>`,
  }));
  const state = {version:1,screens:[{id:'s',name:'Scherm',elements}],modules:[],
    panels:[{id:'p',name:'Paneel',count:0,pages:[{id:'q',name:'Pagina',screen:'s',modules:[],enabled:true}]}]};
  const hardware = {info:{firmware:'0.3.114',connectors:[{id:0,type:2}]}};
  await compileDesign({...state,screens:[{id:'s',name:'Scherm',elements:[]}]},'p',hardware);
  assert.equal(stopWorker.mock.callCount(),0);
  await assert.rejects(compileDesign(state,'p',hardware),/opslaggrens.*0\.3\.115/);
  assert.equal(stopWorker.mock.callCount(),1);
  hardware.info.firmware = '0.3.115';
  const {wire} = await compileDesign(state,'p',hardware);
  assert(wire.length > 1024 * 1024 && wire.length < 1536 * 1024);
  assert.equal(stopWorker.mock.callCount(),2);
  assert.equal(require.cache[require.resolve('@resvg/resvg-wasm')],undefined);
});
