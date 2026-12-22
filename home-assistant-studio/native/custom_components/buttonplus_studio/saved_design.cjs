'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const readline = require('node:readline');

const web = path.join(__dirname, 'www');
const baseURI = pathToFileURL(web + path.sep);
const assets = new Set([
  new URL('rasterizer.wasm', baseURI).href,
  new URL('fonts/inter_text_semibold.ttf', baseURI).href,
]);
globalThis.document = {baseURI};
globalThis.fetch = async url => {
  const local = new URL(url);
  if (!assets.has(local.href)) throw new Error('Unsupported asset in the panel compiler.');
  const bytes = await fs.readFile(local);
  return new Response(bytes);
};

const StarterDesign = require('./www/starter-design');
const DevicePages = require('./www/device-pages');
const DisplayModel = require('./www/display-model');
const MqttModel = require('./www/mqtt-model');
const {preparePlacement} = require('./www/home-assistant-starter');
require('./www/native-compiler.js');
const {compileDesign, compileSavedDesign, validateState, setCustomIcons} = globalThis.buttonPlusCompiler;

const input = readline.createInterface({input: process.stdin, crlfDelay: Infinity});
const lines = input[Symbol.asyncIterator]();
const send = message => new Promise((resolve, reject) => {
  process.stdout.write(JSON.stringify(message) + '\n', error => error ? reject(error) : resolve());
});

async function receive() {
  const line = await lines.next();
  if (line.done) throw new Error('The saved design compiler input ended unexpectedly.');
  return JSON.parse(line.value);
}

async function call(method, route, body) {
  await send({request: {method, route, body}});
  const response = await receive();
  if (response.error) throw new Error(response.error);
  return response.result;
}

async function main() {
  try {
    const request = await receive();
    if (request.state) {
      setCustomIcons(request.customIcons);
      const design=request.separatePages===true?require('./www/page-ownership').separate(request.state):request.state;
      await send({validatedState:validateState(design)});
      return;
    }
    const {snapshot, inventory, panel} = request;
    setCustomIcons(snapshot.customIcons);
    const placement = await preparePlacement(call, snapshot, inventory, {panelId: panel}, snapshot.syncRevision, {
      StarterDesign, DevicePages, DisplayModel, MqttModel,
      compileDesign:snapshot.validated===true?compileSavedDesign:compileDesign,
      b64: wire => Buffer.from(wire).toString('base64'),
    });
    await send({placement});
  } catch (error) {
    await send({error: error.message || 'The saved design could not be compiled.'});
  } finally {
    input.close();
    process.stdin.destroy();
  }
}

void main();
