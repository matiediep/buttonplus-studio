'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createRequire} = require('node:module');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {studioPair} = require('../locales/nl.json');

const driverDirectory = path.join(__dirname, '../drivers/panel_hardware');
function loadHomeyClass(file, sdk) {
  const filename = path.join(driverDirectory, file);
  const requireLocal = createRequire(filename);
  const module = {exports:{}};
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module,
    require: id => id === 'homey' ? sdk : requireLocal(id),
  }, {filename});
  return module.exports;
}

test('repair publishes progress until Homey acknowledges device availability', async () => {
  const Driver = loadHomeyClass('driver.js', {Driver:class {}});
  const driver = new Driver();
  driver.homey = {};
  const handlers = new Map();
  let reportProgress, finishRepair;
  const completion = new Promise(resolve => { finishRepair = resolve; });
  await driver.onRepair({setHandler:(name,run)=>handlers.set(name,run)}, {
    repair:(_ip,_code,progress)=>{ reportProgress = progress; return completion; },
  });

  const status = () => handlers.get('set_ip_status')();
  assert.equal((await handlers.get('set_ip_connection')({ip:'192.0.2.10'})).stage, 'checking');
  reportProgress('waiting');
  assert.equal((await status()).stage, 'waiting');
  reportProgress('updating');
  assert.equal((await status()).pending, true);
  finishRepair({available:true});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await status()).stage, 'connected');
});

test('a running availability check does not skip the confirmed repair refresh', async () => {
  const Device = loadHomeyClass('device.js', {Device:class {}});
  const device = new Device();
  device.homey = {app:{runtime:{pairPanel:async(_ip,_code,verify)=>{
    verify({id:'a63fe4',mac:'b8:1f:3f:a6:3f:e4'});
    return {info:{id:'a63fe4',mac:'b8:1f:3f:a6:3f:e4'}};
  }}}};
  device.nativeId = 'a63fe4';
  device.buttonId = 'btn_a63fe4';
  device.getSetting = key => key==='mac'?'b8:1f:3f:a6:3f:e4':'';
  device.setStoreValue = async () => {};
  device.setSettings = async () => {};
  device.bindings = {stop:async()=>{}};
  let failOld;
  const old = new Promise((_resolve,reject) => { failOld = reject; });
  device.refreshPanel = async config => {
    if (!config) return old;
    assert.equal(config.info.id, 'btn_a63fe4');
    return true;
  };
  const background = device.refresh();
  const stages = [];
  const repair = device.repair('192.0.2.10','7K3PX', stage => stages.push(stage));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(stages, ['waiting','updating']);
  const priorFailure = assert.rejects(background, /offline/);
  failOld(new Error('offline'));
  await priorFailure;
  assert.equal((await repair).available, true);
});

test('the repair screen keeps instructions visible, shows status below Connect and closes only on Gereed', async () => {
  const html = fs.readFileSync(path.join(driverDirectory,'repair/set_ip.html'),'utf8');
  assert.match(html, /id="repair-instructions"[\s\S]*id="connect"[\s\S]*id="status"[\s\S]*id="repair-wait"/);
  const elements = new Map();
  let submit, closed = false;
  const requests = [];
  const statuses = [];
  const document = {getElementById(id){
    if (!elements.has(id)) elements.set(id, {
      value:'',
      set textContent(value) { this.text = value; if (id === 'status-message') statuses.push(value); },
      addEventListener(_event,listener) { submit = listener; },
    });
    return elements.get(id);
  }};
  const Homey = {
    __:key=>studioPair[key.split('.').at(-1)],
    setTitle(){},
    done(){ closed = true; },
    async emit(event) {
      requests.push(event);
      if (event === 'set_ip_setup') return '192.0.2.10';
      if (event === 'set_ip_connection') {
        assert.equal(elements.get('connect').disabled, true);
        assert.equal(elements.get('connect').text, 'Verbinden');
        assert.equal(elements.get('address').readOnly, true);
        assert.equal(elements.get('address').value, '192.0.2.10');
        assert.equal(elements.get('repair-instructions')?.hidden, undefined);
        assert.equal(elements.get('repair-wait').hidden, false);
        assert.equal(elements.get('status-label').text, 'Status: ');
        return {stage:'waiting',pending:true};
      }
      return requests.length === 3 ? {stage:'updating',pending:true} : {stage:'connected'};
    },
  };
  vm.runInNewContext(html.match(/<script>([\s\S]+)<\/script>/)[1], {document, Homey, setTimeout:fn=>fn()});
  await new Promise(resolve => setImmediate(resolve));
  const event = {preventDefault(){}};
  await submit(event);
  assert.deepEqual(statuses, [studioPair.repairChecking,studioPair.repairWaiting,studioPair.repairUpdating,studioPair.repairConnected]);
  assert.equal(elements.get('connect').text, 'Gereed');
  assert.equal(elements.get('connect').disabled, false);
  assert.equal(elements.get('repair-instructions')?.hidden, undefined);
  assert.equal(elements.get('repair-wait').hidden, true);
  assert.equal(closed, false);
  await submit(event);
  assert.equal(closed, true);
  assert.equal(requests.filter(eventName => eventName === 'set_ip_connection').length, 1);
});

test('repair rejects a different MAC even when the short panel ID matches', async () => {
  const Device = loadHomeyClass('device.js', {Device:class {}});
  const device = new Device();
  device.nativeId = 'a63fe4';
  device.getSetting = () => 'b8:1f:3f:a6:3f:e4';
  device.homey = {app:{runtime:{pairPanel:async(_address,_code,verify)=>{
    verify({id:device.nativeId,mac:'01:02:03:a6:3f:e4'});
    assert.fail('Repair should verify the full MAC before provisioning');
  }}}};
  await assert.rejects(device.repair('192.0.2.10','7K3PX'),/ander paneel/);
  assert.equal(device.repairing,false);
});
