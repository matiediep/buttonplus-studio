'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

for (const [edition, request] of [
  ['Homey', require('../lib/StudioFetch')],
  ['Desktop', require('../../standalone-studio/vendor/studio/lib/StudioFetch')],
]) {
  test(edition + ' keeps HTTP deadlines, cancellation, redirects and size limits', async t => {
    const server = http.createServer((req, res) => {
      if (req.url === '/headers') return;
      if (req.url === '/body') return res.write('waiting');
      if (req.url === '/redirect') res.writeHead(302, {location: '/'});
      res.end('hello');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => { server.close(); server.closeAllConnections(); });
    const base = 'http://127.0.0.1:' + server.address().port;
    const [first, second] = await Promise.all([request(base, {timeout: 3000}), request(base)]);
    assert.notEqual(first, second);
    assert.deepEqual(await Promise.all([first.text(), second.text()]), ['hello', 'hello']);
    await assert.rejects(request(base + '/headers', {timeout: 100}), {type: 'request-timeout'});
    const response = await request(base + '/body', {timeout: 500});
    await assert.rejects(response.text(), {type: 'body-timeout'});
    await assert.rejects(request(base, {timeout: 500, signal: AbortSignal.abort()}), {type: 'aborted'});
    await assert.rejects(request(base + '/redirect', {redirect: 'error'}), {type: 'no-redirect'});
    await assert.rejects((await request(base, {size: 2})).text(), {type: 'max-size'});
  });
}
