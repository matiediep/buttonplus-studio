'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');

for(const root of ['..','../../standalone-studio/vendor/studio']){
  test(root+' defers screen templates and font metrics until the first layout',()=>{
    const settings=root+'/settings/';
    if(root==='..')require('../lib/StudioRuntime');
    const pages=require(settings+'device-pages');
    const starter=require(settings+'starter-design');
    const font=require.resolve(settings+'panel-font-metrics');
    assert.equal(starter.firmwareBuild('0.3.388'),388);
    assert.equal(require.cache[require.resolve(settings+'screen-objects')],undefined);
    assert.equal(require.cache[font],undefined);
    const first=pages.incidentCategoryLabel('Verlichting woonkamer',false);
    assert.ok(require.cache[font]);
    assert.ok(first.lines.length);
    assert.deepEqual(pages.incidentCategoryLabel('Verlichting woonkamer',false),first);
  });
}
