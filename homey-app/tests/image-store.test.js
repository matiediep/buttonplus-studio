'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Images=require('../lib/StudioImageStore');
const Designs=require('../lib/StudioAppliedDesigns');
const {StudioBackup}=require('../lib/StudioBackup');
const key='studioImagePoolV1';
/** Mimic the SDK's independent reads and synchronous persistence. */
function fixture(){
 const entries=new Map(),settings={
  get:name=>structuredClone(entries.get(name)),
  set:(name,value)=>entries.set(name,structuredClone(value)),
  getKeys:()=>[...entries.keys()],unset:name=>entries.delete(name),
 };
 return {entries,settings};
}
/** A workspace with independently editable metadata sharing the same bytes. */
function workspace(data){
 return {panels:[{id:'p',pages:[]}],screens:[],modules:[],
  backgroundAssets:['a','b'].map(id=>({id,name:id,format:'svg',target:'image',data}))};
}
test('legacy versions and nested removal, import and handover copies share one verified image',async()=>{
 const {entries,settings}=fixture();
 const state=workspace('<svg>een</svg>');
 const version=Images.prefix+'a'.repeat(64);
 const original={
  [version]:state,
  studioBeforeImport:{data:{state,settings:{logEnabled:false}}},
  studioBeforePanelRemoval:{state,settings:{studioApplied:{p:{state}},studioNativePrevious:{p:state},studioPendingPlacement:{p:{snapshot:{state}}}}},
  studioDesktopHandoverDrafts:{p:state},
 };
 for(const [name,value] of Object.entries(original))settings.set(name,value);
 let migrations=0;
 await Images.migrate(settings,async()=>{migrations++;});
 assert.equal(migrations,4);
 assert.equal(Object.keys(entries.get(key)).length,1);
 for(const [name,value] of Object.entries(original))assert.deepEqual(Images.read(settings,name),value);
 const previous=new StudioBackup({homey:{settings}}).export(true);
 assert.deepEqual(previous,original.studioBeforeImport);
 assert(!JSON.stringify([...entries]).includes('<svg>een'));
 await Images.migrate(settings,async()=>assert.fail('rewritten'));
 settings.unset(version);
 for(const name of ['studioDesktopHandoverDrafts','studioBeforePanelRemoval'])Images.write(settings,name,{});
 assert.equal(Object.keys(entries.get(key)).length,1);
 Images.write(settings,'studioBeforeImport',{});
 assert(!entries.has(key));
});
test('failed migration preserves the original and resumes, damaged references fail closed',async()=>{
 const {entries,settings}=fixture();
 const name='studioBeforeImport',document={data:{state:workspace('keep')}};
 settings.set(name,document);
 const original=settings.set;
 settings.set=(k,v)=>{if(k===name)throw Error('interrupted');original(k,v);};
 await assert.rejects(Images.migrate(settings,async()=>{}),/interrupted/);
 assert.deepEqual(Images.read(settings,name),document);
 settings.set=original;
 await Images.migrate(settings,async()=>{});
 assert.deepEqual(Images.read(settings,name),document);
 const pool=entries.get(key);
 pool[Object.keys(pool)[0]]=require('node:zlib').deflateRawSync('wrong').toString('base64');
 assert.throws(()=>Images.read(settings,name),/beschadigd/);
 settings.unset(key);
 assert.throws(()=>Images.read(settings,name),/ontbreekt/);
});
test('placement, restart and independent edits preserve the pending and previous artwork',()=>{
 const {entries,settings}=fixture();
 const first=workspace('one'),second=workspace('two');
 const job=(state,token)=>({snapshot:{state,native:{token}}});
 Designs.saveDraft(settings,first);
 Designs.savePending(settings,'p',job(first,'11111111'));
 Designs.saveDraft(settings,second);
 Designs.activatePending(settings,'p');
 Designs.clearPending(settings,'p');
 assert.deepEqual(Designs.get(settings).p.state,first);
 Designs.savePending(settings,'p',job(second,'22222222'));
 Designs.activatePending(settings,'p');
 Designs.clearPending(settings,'p');
 assert.deepEqual(Designs.previous(settings,'p'),first);
 assert.deepEqual(Designs.draft(settings),second);
 assert.equal(Object.keys(entries.get(key)).length,2);
 const read=settings.get;
 settings.get=k=>{assert.notEqual(k,key);return read(k);};
 assert(!Designs.live(settings).p.state.backgroundAssets);
 assert(Designs.runtime(settings).p);
});
test('receipt requests immediate garbage collection even below the heap threshold',async()=>{
 const Runtime=require('../lib/StudioRuntime');
 const r=Object.create(Runtime.prototype);
 let received;
 r.collectEditorGarbage=async(...args)=>{received=args;};
 await r.placementMemoryCheckpoint('p','placement-after-upload',{total_physical_size:1,external_memory:0});
 assert.deepEqual(received,['placement-after-upload','p']);
});
test('the first compact layout upgrades once without reading or duplicating the image pool',async()=>{
 const {entries,settings}=fixture();
 const state=workspace('shared'),name=Images.prefix+'b'.repeat(64);
 Images.write(settings,name,state);
 const record=entries.get(name);
 const document=JSON.parse(require('node:zlib').inflateRawSync(Buffer.from(record.packed,'base64')));
 settings.set(name,{studioImageStorage:1,document,images:record.images});
 const original=entries.get(key);
 await Images.migrate(settings,async()=>{});
 assert(entries.get(name).packed);
 assert.equal(entries.get(key),original);
 assert.deepEqual(Images.read(settings,name),state);
 await Images.migrate(settings,async()=>assert.fail('second migration'));
});

test('incident and energy lookups skip the image pool and preserve the complete editor draft',()=>{
 const {settings}=fixture();
 const state={...workspace('<svg>layout</svg>'),incidentSources:[{id:'one'}],pageTemplates:[{kind:'incidents'}]};
 state.panels[0].dirty=true;
 Designs.saveDraft(settings,state);
 const get=settings.get;
 let reads=0;
 settings.get=name=>{if(name===key)reads++;return get(name);};
 const {backgroundAssets,...layout}=state;
 assert.deepEqual(Designs.draft(settings,{layoutOnly:true}),layout);
 assert.equal(reads,0);
 assert.deepEqual(Designs.draft(settings),state);
 assert.equal(reads,1);
 assert.ok(backgroundAssets.length);
});

test('confirming the panel name skips the image pool while a real rename preserves both designs',()=>{
 const {settings}=fixture();
 const draft=workspace('draft pixels'),placed=workspace('placed pixels');
 draft.panels[0].name=placed.panels[0].name='Panel';
 Designs.saveDraft(settings,draft);
 Designs.save(settings,{p:{state:placed}});
 const studio=new (require('../lib/Studio'))({homey:{settings}});
 const read=settings.get;
 let reads=0;
 settings.get=name=>{if(name===key)reads++;return read(name);};
 studio.renamePanel('p','Panel');
 assert.equal(reads,0);
 studio.renamePanel('p','Kitchen');
 draft.panels[0].name=placed.panels[0].name='Kitchen';
 assert.deepEqual(Designs.draft(settings),draft);
 assert.deepEqual(Designs.get(settings).p.state,placed);
});
