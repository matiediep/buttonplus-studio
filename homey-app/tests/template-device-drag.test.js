'use strict';

const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const test=require('node:test');

const source=readFileSync(join(__dirname,'../settings/device-pages-ui.js'),'utf8');
const context={DevicePages:{},document:{addEventListener(){}}};
vm.runInNewContext(source,context);
const {templateDeviceDropTarget}=context;

/** Represents the row and ancestor geometry used by the drag hit test. */
function block(kind,top,bottom,parent){
 return {
  parent,
  matches(selector){return selector===kind;},
  closest(selector){return this.matches(selector)?this:parent?.closest(selector)||null;},
  getBoundingClientRect(){return {top,bottom,height:bottom-top};},
 };
}

const rows=block('.page-device-rows',0,402);
rows.contains=function(element){
 for(let current=element;current;current=current.parent)if(current===this)return true;
 return false;
};
const first=block('.page-device-card',0,70,rows);
const second=block('.page-device-card',82,152,rows);
const group=block('.page-device-group',164,402,rows);
const header=block('.page-device-group-title',176,202,group);
const members=block('.page-device-group-members',214,390,group);
const member=block('.page-device-card',214,294,members);
const otherMember=block('.page-device-card',306,390,members);
members.children=[member,otherMember];
rows.children=[first,second,group];
rows.lastElementChild=group;

/** Checks both the destination element and how Studio will interpret the drop. */
function expectTarget(row,hit,y,grouping,target,edge){
 const result=templateDeviceDropTarget(rows,row,hit,y,grouping);
 assert.equal(result?.target,target);
 assert.equal(result?.edge,edge);
}

test('device centres group while edges and gaps insert into the list',()=>{
 expectTarget(first,second,115,true,second,'inside');
 expectTarget(first,second,85,true,second,'before');
 expectTarget(first,second,149,true,second,'after');
 expectTarget(first,rows,157,true,group,'before');
 expectTarget(first,first,30,true,undefined,undefined);
 expectTarget(first,null,30,true,undefined,undefined);
});

test('the same row drag sorts an overview without grouped controls',()=>{
 expectTarget(first,second,115,false,second,'before');
 expectTarget(first,second,120,false,second,'after');
});

test('dropping on a group member or header joins the group',()=>{
 expectTarget(first,header,192,true,group,'inside');
 expectTarget(first,member,230,true,group,'inside');
 expectTarget(first,group,398,true,group,'after');
});

test('a group moves as a block and its own members can reorder or leave',()=>{
 expectTarget(group,second,100,true,second,'before');
 expectTarget(group,member,230,true,undefined,undefined);
 expectTarget(member,header,192,true,undefined,undefined);
 expectTarget(member,otherMember,310,true,otherMember,'before');
 expectTarget(member,members,300,true,otherMember,'before');
 expectTarget(member,otherMember,385,true,otherMember,'after');
 expectTarget(member,group,398,true,group,'after');
});

test('both Studio editors group by dragging without a separate selection step',()=>{
 for(const editor of [source,readFileSync(join(__dirname,'../../standalone-studio/vendor/studio/settings/device-pages-ui.js'),'utf8')]){
  assert.doesNotMatch(editor,/data-group-choose|data-group-add/);
  assert.match(editor,/bindTemplateDeviceDrag\(rows,dropRow,grouping,row=>/);
  assert.match(editor,/data-group-extract/);
  assert.match(editor,/data-group-dissolve/);
 }
});
