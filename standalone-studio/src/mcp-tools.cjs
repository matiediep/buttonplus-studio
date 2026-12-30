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
  text:string(250), source:idAction(), icon:id, x:number(-100,100), y:number(-100,100), width:number(1,100),
  preference:choice('camera','auto','cover','station'),fit:choice('fit','fill'),pause:boolean,fallback:choice('hide','music'),
  radius:integer(0,120),boxHeight:integer(1,240),imageAssetId:id,fontFamily:choice('inter','inter-tight'),
  fontPixels:{oneOf:[choice('auto'),integer(1,320)]},underlineColorId:id,fontBoxHeight:integer(1,240),trendChart:boolean,rainChart:boolean,chartStyle:choice('range'),valueFormat:choice('raw','local-time','grid-power','grid-positive','grid-negative','solar-today','media-time'),valueIcon:id,valueIconPosition:choice('before','after','above','below'),
  textFit:object({mode:choice('shrink','wrap','wrapShrink','ellipsis'),lines:choice(0,2,3,4),min:integer(1,320)}),
  fontSize:integer(1,5), align:integer(1,9), textAlign:choice('left','center','right'),
  colorId:id, iconColorId:id, unit:string(32), showUnit:boolean, showLabel:boolean, rounding:integer(0,6),
};
const edits = {
  add:object({op:choice('add'), type:choice('text','value','icon','image','artwork','rectangle','circle'), ...elementFields}, ['op','type','x','y']),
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
const buttonObject=object({...elementFields,type:choice('text','value','icon','artwork','rectangle','circle'),
  size:{oneOf:[choice('auto'),integer(1,160)]},decimals:integer(0,6),x:integer(0,159),y:integer(0,79),width:integer(1,160),height:integer(1,80)},
  ['type','x','y','width','height']);
const changes = [
  object({op:choice('screen'),pageId:id,changes:mutation,backgroundId:id},['op','pageId']),
  object({op:choice('shared'),changes:mutation},['op','changes']),
  object({op:choice('palette'),id,name,color:string(7)},['op','id','name','color']),
  object({op:choice('addPage'),newPageId:id,name},['op','newPageId','name']),
  object({op:choice('duplicatePage'),pageId:id,newPageId:id,name},['op','pageId','newPageId','name']),
  object({op:choice('panel'),startPageId:id,name,room:string(80),brightness:integer(0,100),homeReturnSeconds:integer(0,86400),mainColorId:id,
    standby:object({scheduled:boolean,idle:boolean,start:string(5),end:string(5)},['scheduled','idle','start','end'])},['op']),
  object({op:choice('setting'),key:id,value:{oneOf:[boolean,number(-100000,200000),string(80)]}},['op','key','value']),
  object({op:choice('page'),pageId:id,name,enabled:boolean,brightness:integer(0,100),buttonLabelPosition:choice('top','bottom'),
    position:integer(1,100),screenId:id},['op','pageId']),
  object({op:choice('link'),pageId:id,bar:integer(0,10),side,to:id,gesture:choice('click','double','triple','longpress')},['op','pageId','bar','side','to']),
  object({op:choice('module'),pageId:id,bar:integer(1,10),moduleId:string(100)},['op','pageId','bar','moduleId']),
  object({op:choice('button'),pageId:id,bar:integer(0,10),side,label:string(80),topLabel:string(80),textOn:string(80),
    icon:string(100),iconOn:string(100),iconColor:string(7),iconColorOn:string(7),faceColor:id,faceColorOn:id,
    frontColorId:id,rearColorId:id,glow:boolean,ledOn:id,ledOff:id,pulse:boolean,pulseColor:id,click:idAction(),double:idAction(),triple:idAction(),longpress:idAction(),
    layout:integer(1,5),backgroundId:id,objects:{type:'array',items:buttonObject,minItems:1,maxItems:40},source:idAction(),unit:string(16),decimals:integer(0,6),holdStep:number(0.001,100000)},['op','pageId','bar','side']),
];
/** Allow device and capability identifiers in one action. */
function idAction(){return {...id,maxLength:520};}
const panelRequest = {drafts:{type:'array',minItems:1,maxItems:40,items:object({draftId:id,draftRevision:id},['draftId','draftRevision'])},panelId:id,revision:id,draftId:id,draftRevision:id,changes:{type:'array',items:{oneOf:changes},minItems:0,maxItems:80}};
const chatTools = [
  tool('preview_panel','Show a real PNG of the Studio panel preview in chat, including the main display, buttons and LEDs. Use panelId and pageId from list_panels. For a concept include its draftId, otherwise the saved page is rendered. Camera views show placeholders. No camera photo, save or placement.',object({...target,draftId:id},['panelId','pageId'])),
  tool('set_page_camera','Add a live camera view to a page or a new page draft. Read get_screen first and use its pageId and revision. Supply camera by exact name or find_sources camera ID. Set replaceIndex to replace one object such as placeholder text. Omit it to append. Defaults to full screen. Mode check validates only, draft updates the preview. To adopt use configure_panel with the returned draftId and draftRevision. No photo is shared.',object({
    ...target,revision:id,camera:idAction(),replaceIndex:integer(0,39),fit:choice('fit','fill'),
    x:number(0,100),y:number(0,100),width:number(1,100),boxHeight:integer(8,240),mode:choice('check','draft')
  },['panelId','pageId','revision','camera','mode']),false),
  tool('camera_snapshot','To put a camera on a screen use set_page_camera instead. Share exactly one JPEG from a find_sources camera ID with this chat. Studio asks the user before fetching each image.',object({source:idAction()},['source']),false),
  tool('run_action','Really operate a device or run a flow from find_actions once. Requires confirmation in Studio for each action. Never retry automatically.',object({action:idAction()},['action']),false),
  tool('studio_task','Open a local Studio workflow. The user completes it there, including file choice, credentials and confirmation. Never report completion from opened.',object({task:choice('panel-firmware-open','restart-panel','remove-panel','panel-wifi-diagnostics','panel-wifi-open','reconnect-panel','export-designs','restore','colors','icons','backgrounds','connections','mqtt','dateTime','appUpdates','manage'),panelId:id},['task']),false),
  tool('list_homes','Read home names, installations and the active installation.',object({})),
  tool('select_home','Switch the active Studio editor to an installation after pairing. Read the panel again afterwards.',object({id,expected:id},['id','expected']),false),
  tool('get_panel','Read saved panel settings, pages, screen and module library IDs, palette and revision. Supply pageId for button, LED and screen details. Bar 1 is the first module, bar 0 the main screen.',object(target,['panelId'])),
  tool('find_actions','Find writable device capabilities and flows. Use the returned actions verbatim, replacing <number> with an amount in display units.',object({query:string(100),offset:integer(0,10000)})),
  tool('configure_panel','Check, save or save and place one panel. Read get_panel first. Adopt multiple drafts together via drafts. Use op screen for direct object changes on a page including newly adopted drafts, shared for all screens, duplicatePage for a copy, addPage for a blank page. Palette creates or updates a shared color by ID and hex color. Background IDs come from assets, none clears. Layout 5 uses objects in 160x80 pixels. For a full camera use add type artwork, source from find_sources, preference camera, x 0 y 0 width 100 boxHeight 240 fit fit or fill. Include draftId and draftRevision from a screen draft to adopt it. Changes run in order. Bar 0 supports gestures and frontColorId, rearColorId, glow. Use palette IDs for LEDs and faces, none to clear, #RRGGBB for icons. Layouts 1 text, 2 icon, 3 icon with top label, 4 text with top label. Use a find_sources ID for a measurement, none to clear. Use link to set a page shortcut by destination ID or none. Actions include none, previous, next, back, page|ID or find_actions results. Batch related changes in one call. Save without further prompts. Only place asks for confirmation in Studio. Check placement status separately.',object({...panelRequest,mode:choice('check','save','place')},['panelId','revision','changes','mode']),false),
  tool('placement_status','Check a placement by operation ID. Only succeeded confirms completion.',object({operationId:id},['operationId'])),
];
// Configuration can overwrite saved designs. Switching the active editor preserves them.
for(const tool of chatTools)if(['configure_panel','run_action','studio_task'].includes(tool.name))tool.annotations.destructiveHint=true;
const tools = [
  ...chatTools,
  tool('list_panels', 'List Button+ panels, pages and their Studio draft IDs. Includes the current controller mode.', object({})),
  tool('get_screen', 'Use set_page_camera to put a camera on this page. Read a page and its current draft, palette and editable objects. Use the returned revision when editing. Shared objects are visible in Studio and are outside this page edit.', object(target, Object.keys(target))),
  tool('find_sources', 'Search Studio sources by device, capability or zone. Use set_page_camera to add camera views. Set kind camera for cameras or player for album art. Use their IDs as artwork source. Default value. Use a returned source ID for a value object.', object({kind:choice('camera','player','value','all'),query:string(100), offset:integer(0,10000)})),
  tool('find_icons', 'Search the built-in and custom Studio icon library. Use a returned icon ID when adding an icon.', object({query:string(100)})),
  tool('edit_screen_draft', 'Save changes to a single Button+ page as a separate Studio concept and open its preview. Coordinates and width are in percent. Indices start at zero and follow operations in order. Use an existing source ID for live values. Use configure_panel to adopt. Artwork uses camera or player source, boxHeight in pixels.', object({
    ...target, revision:id, pageName:name, changes:mutation,
  }, ['panelId','pageId','revision','changes']), false),
  tool('create_page_draft', 'Create and preview a new page with a dedicated screen. The page is enabled when adopted in Studio. Previous/next buttons move through enabled pages in order.', object({
    panelId:id, pageName:name, changes:mutation,
  }, ['panelId','pageName','changes']), false),
  tool('show_draft_preview', 'Open a previously saved draft preview in Studio Desktop.', object({draftId:id}, ['draftId']), false),
];

// Explicit workspace ownership prevents a secondary panel from falling through to Homey.
for(const tool of tools)if(['preview_panel','get_panel','get_screen','configure_panel','find_sources','find_actions','run_action','camera_snapshot','find_icons'].includes(tool.name)){
  Object.assign(tool.inputSchema.properties,{panelId:id,controller:choice('home-assistant','desktop')});
  tool.description+=' For a secondary workspace pass controller and panelId from list_panels. Use direct screen changes there.';
}
module.exports = tools;
