'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,createCipheriv}=require('node:crypto');
const store=new Map();
const settings={get:k=>store.get(k),set:(k,v)=>store.set(k,v)};
const key='studioPanelWorkspacePeers';
const id='studio';
const grant=randomBytes(16).toString('hex'), secret=randomBytes(32);
const token=randomBytes(32).toString('hex');
let handler;
const file=require.resolve('../lib/StudioFetch');
require.cache[file]={exports:(...args)=>handler(...args)};
const peers=require('../lib/StudioPanelPeers');
const Bridge=require('../lib/StudioDesktopBridge');
const bridge=new Bridge({homey:{settings}},{});
const send=(address,auth=token)=>bridge.request({method:'POST',route:'/studio/controller/peer-address',token:auth,payload:{address}});

/** Emulate the authenticated reply from the previously paired controller. */
function answer(url,{body}){
 assert.equal(url,'http://192.168.1.25:49880/api/buttonplus_studio/peer/'+grant);
 const nonce=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',secret,nonce);
 cipher.setAAD(Buffer.concat([Buffer.from('buttonplus-studio-peer/v1/'+grant+'/response/'),body.subarray(0,12)]));
 const packet=Buffer.concat([nonce,cipher.update(JSON.stringify({result:{panels:[]}})),cipher.final(),cipher.getAuthTag()]);
 return {ok:true,arrayBuffer:async()=>packet};
}

test('Only an existing peer with a verified response can move its address',async()=>{
 peers.install(settings,{id,url:'http://192.168.1.20:49880',inboundKey:token,outboundKey:secret.toString('hex'),outboundGrant:grant});
 const previous=store.get(key)[id];
 for(const invalid of ['127.0.0.1','169.254.169.254','8.8.8.8','192.168.1.25:9000','::1'])await assert.rejects(send(invalid),/lokale adres|Ongeldig/);
 await assert.rejects(send('192.168.1.25','invalid'),/Geen toegang/);
 handler=()=>({ok:true,arrayBuffer:async()=>Buffer.alloc(64)});
 await assert.rejects(send('192.168.1.25'));
 assert.deepEqual(store.get(key)[id],previous);
 handler=answer;
 assert.deepEqual(await send('192.168.1.25'),{verified:true});
 assert.deepEqual(store.get(key)[id],{...previous,url:'http://192.168.1.25:49880'});
 handler=(...args)=>{peers.revoke(settings,id);return answer(...args);};
 await assert.rejects(send('192.168.1.25'),/gewijzigd/);
 assert.equal(store.get(key)[id],undefined);
});
