'use strict';

const id = {type:'string', minLength:1, maxLength:100};
const name = {...id, maxLength:80};
const number = (minimum, maximum) => ({type:'number', minimum, maximum});
const choice = (...values) => ({enum:values});
const object = (properties, required = []) => ({type:'object', properties, required, additionalProperties:false});
const string = maxLength => ({type:'string', maxLength});
const boolean = {type:'boolean'};
const integer = (minimum, maximum) => ({...number(minimum, maximum), type:'integer'});
const elementFields = {
  text:string(250), source:id, icon:id, x:number(-100,100), y:number(-100,100), width:number(1,100),
  fontSize:integer(1,5), align:integer(1,9), textAlign:choice('left','center','right'),
  colorId:id, iconColorId:id, unit:string(32), showUnit:boolean, showLabel:boolean, rounding:integer(0,6),
};
const edits = {
  add:object({op:choice('add'), type:choice('text','value','icon'), ...elementFields}, ['op','type','x','y']),
  update:object({op:choice('update'), index:integer(0,39), ...elementFields}, ['op','index']),
  remove:object({op:choice('remove'), index:integer(0,39)}, ['op','index']),
  navigation:object({op:choice('navigation'), side:choice('left','right'), action:choice('previous','next','none')}, ['op','side','action']),
};
const mutation = {type:'array', minItems:1, maxItems:40, items:{oneOf:Object.values(edits)}};
const target = {panelId:id, pageId:id};
const tool = (name, description, inputSchema, readOnlyHint = true) => ({
  name, description, inputSchema, annotations:{readOnlyHint, openWorldHint:false, destructiveHint:false},
});
const tools = [
  tool('list_panels', 'List Button+ panels, pages and their Studio draft IDs. Includes the current controller mode.', object({})),
  tool('get_screen', 'Read a page and its current draft, palette and editable objects. Use the returned revision when editing. Shared objects are visible in Studio and are outside this page edit.', object(target, Object.keys(target))),
  tool('find_sources', 'Search readable Studio data sources by device, capability or zone. Use a returned source ID for a value object.', object({query:string(100), offset:integer(0,10000)})),
  tool('find_icons', 'Search the built-in and custom Studio icon library. Use a returned icon ID when adding an icon.', object({query:string(100)})),
  tool('edit_screen_draft', 'Save changes to a single Button+ page as a separate Studio concept and open its preview. Coordinates and width are in percent. Indices start at zero and follow operations in order. Use an existing source ID for live values. Studio users can adopt the concept and place it manually.', object({
    ...target, revision:id, pageName:name, changes:mutation,
  }, ['panelId','pageId','revision','changes']), false),
  tool('create_page_draft', 'Create and preview a new page with a dedicated screen. The page is enabled when adopted in Studio. Previous/next buttons move through enabled pages in order.', object({
    panelId:id, pageName:name, changes:mutation,
  }, ['panelId','pageName','changes']), false),
  tool('show_draft_preview', 'Open a previously saved draft preview in Studio Desktop.', object({draftId:id}, ['draftId']), false),
];

module.exports = tools;
