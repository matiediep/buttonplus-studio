'use strict';

const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../main/panel_http.c'), 'utf8');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-heartbeat-'));
const executable = path.join(directory, 'test');

// Compile the actual worker and HTTP handling with deterministic time, queue and controller substitutes.
function compileWorker() {
  const functions = ['panel_http_send', 'callback', 'send_event', 'set_http_ready', 'event_worker'];
  const fragments = functions.map(name => {
    const pattern = new RegExp('^(?:static )?(?:void|bool|int) ' + name + '\\([^\\n]*\\) \\{\\n[\\s\\S]*?^\\}', 'm');
    const match = source.match(pattern);
    assert.ok(match, name);
    return match[0];
  });
  fs.writeFileSync(path.join(directory, 'worker.inc'), fragments.join('\n'));
  execFileSync('cc', ['-std=c11', '-I', directory, path.join(__dirname, 'panel-heartbeat.c'), '-o', executable]);
}

// Collect POST completion times in milliseconds, including unacknowledged responses.
function attempts(boot, outage, latency, failures, mode = 0) {
  const args = [boot, outage, latency, failures, mode].map(String);
  const output = execFileSync(executable, args, {encoding: 'utf8', timeout: 5000});
  return output.split('\n').filter(line => line.includes('probe/availability')).map(line => line.split(' ', 2).map(Number));
}

try {
  compileWorker();
  // Same boot, connection failures and slow startup queue as the HA pairing regression.
  for (const [name, boot, outage, latency, failures, mode, expected] of [
    ['normal', 14180, 0, 40, 0, 0, 14230],
    ['single 503', 14180, 0, 40, 1, 0, 15280],
    ['one TCP timeout', 14180, 3000, 40, 0, 0, 17230],
    ['four TCP timeouts', 14180, 12000, 40, 0, 0, 26230],
    ['slow POST after 12s', 14180, 12000, 1600, 0, 0, 27790],
    ['slow POST after 6s', 14180, 6000, 2000, 0, 0, 24190],
    ['late boot', 26000, 0, 40, 1, 0, 27100],
    ['two 503s', 14180, 0, 40, 2, 0, 17340],
    ['refused', 14180, 1000, 40, 0, 1, 15250],
    ['slow', 14180, 0, 2400, 0, 0, 16590],
    ['blocked', 14180, 60000, 40, 0, 0, undefined],
    ['slow 503', 14180, 0, 2400, 1, 0, 21400],
    ['two short refusals', 14180, 50, 40, 0, 2, 15240],
    ['slow queue', 14180, 50, 2400, 0, 1, 19090],
    ['one short refusal', 14180, 50, 40, 0, 1, 15240],
  ]) {
    const posts = attempts(boot, outage, latency, failures, mode);
    assert.equal(posts.find(([, status]) => status === 200)?.[0], expected, name);
  }
  // Response time and the next scheduler tick are additional to each backoff interval.
  const times = (failures, mode) => attempts(14180, 0, 40, failures, mode).map(([time]) => time);
  assert.deepEqual(times(5, 0).slice(0, 7), [14230, 15280, 17340, 21400, 29460, 37520, 52570]);
  assert.deepEqual(times(0, 3).slice(0, 4), [14230, 14270, 15320, 30370]);
  assert.deepEqual(times(0, 4).slice(0, 3), [14230, 15280, 30330]);
  assert.deepEqual(times(0, 5).slice(0, 3), [14230, 15030, 30080]);
  // A reconnect during an in-flight POST must survive a full queue and run before queued state.
  assert.deepEqual(attempts(14180, 0, 1600, 0, 6).slice(0, 2), [[15790, 200], [17400, 200]]);
  console.log('Panel heartbeat timing checks passed.');
} finally {
  fs.rmSync(directory, {recursive: true, force: true});
}
