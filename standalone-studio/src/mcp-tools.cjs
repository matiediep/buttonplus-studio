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
/** Panel edits are scoped to one page and one physical side. No raw controller requests. */
const side = choice('left','right');
const changes = [
  object({op:choice('panel'),startPageId:id,name,room:string(80),brightness:integer(0,100),homeReturnSeconds:integer(0,86400),mainColorId:id,
    standby:object({scheduled:boolean,idle:boolean,start:string(5),end:string(5)},['scheduled','idle','start','end'])},['op']),
  object({op:choice('setting'),key:id,value:{oneOf:[boolean,number(-100000,200000),string(80)]}},['op','key','value']),
  object({op:choice('page'),pageId:id,name,enabled:boolean,brightness:integer(0,100),buttonLabelPosition:choice('top','bottom'),
    position:integer(1,100),screenId:id},['op','pageId']),
  object({op:choice('module'),pageId:id,bar:integer(1,10),moduleId:string(100)},['op','pageId','bar','moduleId']),
  object({op:choice('button'),pageId:id,bar:integer(0,10),side,label:string(80),topLabel:string(80),textOn:string(80),
    icon:string(100),iconOn:string(100),iconColor:string(7),iconColorOn:string(7),faceColor:id,faceColorOn:id,
    frontColorId:id,rearColorId:id,glow:boolean,ledOn:id,ledOff:id,pulse:boolean,pulseColor:id,click:idAction(),double:idAction(),triple:idAction(),longpress:idAction(),
    layout:integer(1,4),source:idAction(),unit:string(16),decimals:integer(0,6),holdStep:number(0.001,100000)},['op','pageId','bar','side']),
];
/** Allow device and capability identifiers in one action. */
function idAction(){return {...id,maxLength:512};}
const panelRequest = {panelId:id,revision:id,draftId:id,draftRevision:id,changes:{type:'array',items:{oneOf:changes},minItems:0,maxItems:80}};
const chatTools = [
  tool('list_homes','Read home names, installations and the active installation.',object({})),
  tool('select_home','Switch the active Studio editor to an installation after pairing. Read the panel again afterwards.',object({id,expected:id},['id','expected']),false),
  tool('get_panel','Read saved panel settings, pages, screen and module library IDs, palette and revision. Supply pageId for button, LED and screen details. Bar 1 is the first module, bar 0 the main screen.',object(target,['panelId'])),
  tool('find_actions','Find writable device capabilities and flows. Use the returned actions verbatim, replacing <number> with an amount in display units.',object({query:string(100),offset:integer(0,10000)})),
  tool('configure_panel','Check, save or save and place one panel. Read get_panel first. Include draftId and draftRevision from a screen draft to adopt it. Changes run in order. Bar 0 supports gestures and frontColorId, rearColorId, glow. Use palette IDs for LEDs and faces, none to clear, #RRGGBB for icons. Layouts 1 text, 2 icon, 3 icon with top label, 4 text with top label. Use a find_sources ID for a measurement, none to clear. Actions include none, previous, next, back, page|ID or find_actions results. Batch related changes in one call. Save without further prompts. Only place asks for confirmation in Studio. Check placement status separately.',object({...panelRequest,mode:choice('check','save','place')},['panelId','revision','changes','mode']),false),
  tool('placement_status','Check a placement by operation ID. Only succeeded confirms completion.',object({operationId:id},['operationId'])),
];
// Configuration can overwrite saved designs. Switching the active editor preserves them.
chatTools.find(tool=>tool.name==='configure_panel').annotations.destructiveHint=true;
const tools = [
  ...chatTools,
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
