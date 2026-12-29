'use strict';

const assert = require('node:assert/strict');
const {spawn,spawnSync} = require('node:child_process');
const {createInterface} = require('node:readline');
const {once} = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const PanelClient = require('../../homey-app/lib/native/PanelClient');
const {prepareDesign} = require('../../homey-app/lib/native/DesignDelta');
const {compileDesign} = require('../../homey-app/lib/native/CompileDesign');
const ColorPalette = require('../../homey-app/settings/color-palette');

async function run() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),'bp-studio-design-'));
    let firmware;
    try {
        const base = ['-std=c11','-Itests/host','-Imain'];
        function cc(args) {
            const result = spawnSync('cc',[...base,...args],{cwd:path.join(__dirname,'..'),encoding:'utf8'});
            assert.equal(result.status,0,result.stderr);
        }
        const stubs = path.join(dir,'stubs.o'), binary = path.join(dir,'firmware');
        cc(['-Dmain=toggle_test','-c','tests/button-toggle.c','-o',stubs]);
        cc(['tests/design-firmware.c','main/panel_design.c','main/panel_design_format.c','main/panel_http_design.c','main/main_views.c','main/main_view_format.c','main/panel_clock.c','main/button_views.c','main/button_view_format.c',
            'main/panel_core.c','main/panel_navigation.c','main/panel_buttons.c','main/panel_pin.c','main/panel_lighting.c','main/panel_device_page.c','main/panel_media_overview.c','main/panel_incidents.c','main/panel_notifications.c','main/panel_incidents_render.c','main/panel_http_incidents.c','main/startup_lights.c','main/panel_sleep.c','main/panel_model.c','main/shared_values.c','main/font_fit.c','tests/host/design-store-stub.c',stubs,'-lm',...(process.platform==='darwin'?[]:['-lcrypto']),'-o',binary]);
        firmware = spawn(binary, {cwd:path.join(__dirname,'..'),stdio:['pipe','pipe','inherit']});
        const output = createInterface({input:firmware.stdout});
        const replies = output[Symbol.asyncIterator]();
        async function call(op, bytes = Buffer.alloc(0)) {
            firmware.stdin.write(`${op} ${bytes.toString('hex')}\n`);
            const response = await replies.next();
            assert(!response.done, `Firmware stopped while processing ${op}`);
            return Buffer.from(response.value,'hex');
        }
        // Exercise both editors against the real firmware decoder and emitted light frame.
        if(process.argv.includes('--status-ranges')){
            const status={source:'sensor|power',numeric:true,matches:[
                {value:'0',colorId:'bright-blue'},
                {op:'between',value:'-2,5',to:'10',colorId:'bright-red',brightness:20},
                {op:'ge',value:'10',colorId:'bright-green',brightness:80}],
                fallback:{colorId:'bright-blue',brightness:40}};
            const data={version:1,screens:[{id:'s',name:'Screen',elements:[]}],
                modules:[{id:'m',name:'Button',left:'Test',right:'',actions:['none','none'],ledColors:[{status},null]}],
                panels:[{id:'a',name:'Panel',count:1,pages:[{id:'p',name:'Home',enabled:true,screen:'s',modules:['m']}]}]};
            const hw={info:{firmware:'0.3.397',connectors:[{id:0,type:2},{id:1,type:1}]}};
            const {wire,values}=await compileDesign(data,'a',hw);
            const desktop=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            assert.deepEqual((await desktop.compileDesign(data,'a',hw)).wire,wire);
            const token=Buffer.of(1,2,3,4),id=values.find(v=>v.source===status.source).id;
            assert.deepEqual(await call('S',Buffer.concat([token,wire])),Buffer.of(0));
            assert.equal((await call('C',token))[4],0);
            for(const [v,...rgb] of [['-3',0,0,102],['-2.5',51,0,0],['0',0,0,255],['9,99',51,0,0],['10',0,204,0],['—',0,0,0],['10 W',0,0,0]]){
                const bytes=Buffer.from(v);
                assert.deepEqual(await call('V',Buffer.concat([Buffer.of(id,bytes.length),bytes])),Buffer.of(id,0));
                assert.deepEqual([...(await call('%')).subarray(15,18)],rgb);
            }
            console.log('Status ranges: Studio → firmware LED frames passed');
            return;
        }
        const cfg = {version:1,palette:ColorPalette.defaults(),
            screens:[{id:'s',name:'Klimaat',elements:[
                {type:'value',source:'sensor|measure_temperature',x:10,y:10,unit:'°C',width:40,textAlign:'right'},
                {type:'image',x:55,y:40,width:32,svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 5"><rect width="10" height="5" fill="#00ff00"/></svg>'},
                {type:'text',text:'Losse tekst',x:10,y:35,width:50,underline:true,textAlign:'center',colorId:'bright-green',
                    textIcon:'next',textIconPosition:'after',iconColorId:'bright-red'},
            ]}],
            modules:[{id:'m',name:'Licht',actions:['toggle|lamp|onoff','next'],left:'Licht',right:'Volgende',
                buttonLayouts:[{type:5,size:'auto',objects:[
                    {type:'value',source:'sensor|measure_temperature',unit:'°C',decimals:1,
                        x:4,y:10,width:100,height:34,size:24,textAlign:'left',colorId:'bright-white',
                        colorScale:{stops:[{value:20,colorId:'bright-blue'},{value:24,colorId:'bright-red'}]}},
                    {type:'text',text:'Test',x:4,y:48,width:100,height:22,size:18,colorId:'bright-white',
                        textIcon:'next',textIconPosition:'before',iconColorId:'bright-blue'},
                ]},null]}],
            panels:[{id:'a',name:'Studio',count:1,pages:[1,2].map(n=>({id:`p${n}`,name:`P${n}`,
                modules:['m'],screen:'s',enabled:true}))}]};
        const hw = {info:{firmware:'0.3.71',connectors:[{id:0,type:2},{id:1,type:1}]}};
        // Place the complete upper boundary through the real wire validator and reload persisted levels.
        if(process.argv.includes('--pages64')){
            const draft=structuredClone(cfg),panel=draft.panels[0];
            const base=panel.pages[0];
            panel.pages=Array.from({length:64},(_,i)=>({...base,id:'p'+(i+1),name:'P'+(i+1)}));
            panel.pages[0].navigation={1:{page:'p64',gesture:'click'}};
            hw.info.firmware='0.3.383';
            await assert.rejects(compileDesign(draft,'a',hw),/0[.]3[.]384/);
            hw.info.firmware='0.3.384';
            const {wire}=await compileDesign(draft,'a',hw);
            const desktop=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            assert.deepEqual((await desktop.compileDesign(draft,'a',hw)).wire,wire);
            const token=Buffer.of(1,2,3,4);
            assert.deepEqual(await call('S',Buffer.concat([token,wire])),Buffer.of(0));
            assert.equal((await call('C',token))[4],0);
            assert.deepEqual(await call('~'),Buffer.of(64));
            for(const page of [1,16,17,32,33,63,64]){
                await call('P',Buffer.of(page));
                assert.equal((await call('P'))[0],page);
                await call('A',Buffer.of(0));
            }
            await call('B',Buffer.of(47));
            await call('R');
            assert.deepEqual(await call('~'),Buffer.of(64));
            await call('P',Buffer.of(64));
            assert.equal((await call('B'))[0],47);
            panel.pages.push({...base,id:'p65'});
            await assert.rejects(compileDesign(draft,'a',hw),/64/);
            console.log('64-page placement, display, persistence and bounds passed');
            return;
        }
        if(process.argv.includes('--page-brightness')){
            const desktop=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            const panel=cfg.panels[0];
            panel.brightness=80;
            panel.deviceSettings={autoBrightnessEnabled:true};
            const template=panel.pages[0];
            panel.pages=[undefined,100,0,23,undefined].map((brightness,i)=>({...template,id:'p'+i,brightness}));
            panel.pages.splice(2,0,{...template,id:'skip',brightness:55,enabled:false});
            hw.info.firmware='0.3.402';
            await assert.rejects(compileDesign(cfg,'a',hw),/403/);
            hw.info.firmware='0.3.403';
            const {wire}=await compileDesign(cfg,'a',hw);
            assert.deepEqual((await desktop.compileDesign(cfg,'a',hw)).wire,wire);
            const offset=wire.indexOf(Buffer.of(31,0,0,5,0,0,0,0,101,1,24,0));
            assert.ok(offset>=0);
            let sequence=1;
            // Validate every candidate through the real persistent design commit.
            async function install(bytes,ok){
                const token=Buffer.of(sequence++,2,3,4);
                assert.deepEqual(await call('S',Buffer.concat([token,bytes])),Buffer.of(0));
                assert.equal((await call('C',token))[4]===0,ok);
            }
            await install(wire,true);
            for(const [page,scale,main,mini] of [[1,40,32,20],[2,40,100,100],[3,80,0,0],
                [4,10,23,23],[5,60,48,30],[2,10,100,100],[1,100,80,50]])
                assert.deepEqual(await call('!',Buffer.of(page,scale)),Buffer.of(1,main,mini,35));
            const bad=Buffer.from(wire);
            bad[offset+7]=102;
            await install(bad,false);
            await call('R');
            assert.deepEqual(await call('!',Buffer.of(4,75)),Buffer.of(1,23,23,35));
            for(const page of panel.pages)delete page.brightness;
            hw.info.firmware='0.3.402';
            panel.deviceSettings.autoBrightnessEnabled=false;
            await install((await compileDesign(cfg,'a',hw)).wire,true);
            assert.deepEqual(await call('!',Buffer.of(2,10)),Buffer.of(0,80,50,35));
            console.log('Page brightness, automatic restoration, unchanged LEDs and reboot passed');
            return;
        }
        if(process.argv.includes('--wifi')){
            const desktop=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            const draft=structuredClone(cfg);
            const panel=draft.panels[0];
            const record=Buffer.of(29,0,0,1,0,0,0,0);
            for(const root of ['../../homey-app','../../standalone-studio/vendor/studio']){
                const config=require(root+'/lib/StudioConfiguration');
                assert.equal(config.schema.find(f=>f.id==='wifiAutoReconnect').value,true);
                assert.throws(()=>config.validatePanel({deviceSettings:{wifiAutoReconnect:'false'}}));
                config.validatePanel({deviceSettings:{wifiAutoReconnect:false}});
            }
            let sequence=1;
            // Commit through the same staging route as the controller.
            async function place(wire,valid=true){
                const token=Buffer.of(sequence++,2,3,4);
                assert.deepEqual(await call('S',Buffer.concat([token,wire])),Buffer.of(0));
                assert.equal((await call('C',token))[4]===0,valid);
            }
            for(const [build,value,expected] of [[356,false,1],[357,undefined,1],[357,false,0],[357,true,1]]){
                hw.info.firmware='0.3.'+build;
                panel.deviceSettings=value===undefined?{}:{wifiAutoReconnect:value};
                const {wire}=await compileDesign(draft,'a',hw);
                assert.deepEqual((await desktop.compileDesign(draft,'a',hw)).wire,wire);
                assert.equal(wire.includes(record),!expected);
                await place(wire);
                assert.equal((await call('w'))[0],expected);
                if(!expected){
                    const bad=Buffer.from(wire);
                    bad[wire.indexOf(record)+7]=2;
                    await place(bad,false);
                    assert.equal((await call('w'))[0],0);
                }
            }
            console.log('Nightly Wi-Fi timing, threshold, compatibility and design validation passed');
            return;
        }
        if(process.argv.includes('--text-fit')){
            const draft=structuredClone(cfg);
            const [reading,,label]=draft.screens[0].elements;
            reading.textFit={mode:'shrink',min:10};
            label.textFit={mode:'wrap',lines:3};
            label.text='Korte\ntekst';
            const [value,fixed]=draft.modules[0].buttonLayouts[0].objects;
            value.textFit={mode:'wrapShrink',lines:2,min:9};
            fixed.textFit={mode:'ellipsis'};
            fixed.text='Één\nTwee';
            const module=draft.modules[0];
            module.topLabels=['','Test'];
            module.buttonLayouts[1]={type:4,size:20,textFit:{mode:'wrap'},labelFit:{mode:'ellipsis'}};
            const desktop=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            const token=Buffer.of(1,2,3,4);
            hw.info.firmware='0.3.349';
            await assert.rejects(compileDesign(draft,'a',hw),/0\.3\.350/);
            hw.info.firmware='0.3.350';
            const {wire}=await compileDesign(draft,'a',hw);
            assert.deepEqual((await desktop.compileDesign(draft,'a',hw)).wire,wire);
            assert(wire.includes(Buffer.from('Korte\ntekst')));
            assert(wire.includes(Buffer.from('Één\nTwee')));
            assert.deepEqual(await call('S',Buffer.concat([token,wire])),Buffer.of(0));
            assert.equal((await call('C',token))[4],0);
            console.log('Fitted main, bound and button text accepted by firmware');
            return;
        }
        if (process.argv.includes('--pin')) {
            const desktop=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            const Pin=require('../../homey-app/lib/native/PinPrompt');
            const Flows=require('../../homey-app/lib/StudioFlows');
            const pages=require('../../homey-app/settings/device-pages');
            const {createHash}=require('node:crypto');
            const salt='b0'.repeat(16);
            const hash=createHash('sha256').update(Buffer.from(salt,'hex')).update('1280').digest('hex');
            const panel={id:'a',name:'Test panel',count:3,pinSettings:{instruction:'Code voor toegang',
                credentials:[{name:'Matthijs',length:4,salt,hash}]},pages:[
                {id:'home',name:'Home',enabled:true,screen:null,modules:[],
                    navigation:{1:{page:'heat',gesture:'click',pin:{templateId:'pin'}}}},
                {id:'heat',name:'Verwarming',enabled:true,screen:null,modules:[]},
            ]};
            const input={version:1,screens:[],modules:[],palette:ColorPalette.defaults(),
                pageTemplates:[{id:'pin',kind:'pin',name:'PIN test route'}],panels:[panel]};
            assert.equal(pages.check(input),'');
            assert(pages.templateIdsForPanel(input,'a').has('pin'));
            assert(pages.pinCodesValid(['012','987654']));
            assert(!pages.pinCodesValid(['1234','1234']));
            assert(!pages.pinCodesValid([1234]));
            const settings=panel.pinSettings;
            const model=require('../../homey-app/lib/StudioDesignModel');
            assert.equal(pages.panelPinLength(settings),4);
            assert.equal(pages.panelPinLength({length:6,credentials:[]}),6);
            assert.throws(()=>model.validateState({...input,panels:[{...panel,pinSettings:{...settings,length:3}}]}),
                /Ongeldige paneelpincodes/);
            const other={name:'Gast',length:3,salt,hash};
            const mixed={...panel,pinSettings:{...settings,credentials:[...settings.credentials,other]}};
            const older={...input,panels:[mixed]};
            assert.equal(pages.panelPinLength(mixed.pinSettings),undefined);
            model.validateState(older);
            await assert.rejects(compileDesign(older,'a',{info:{firmware:'0.3.305',connectors:[
                {id:0,type:2},...Array.from({length:3},(_,i)=>({id:i+1,type:1})),
            ]}}),/één PIN-lengte/);
            panel.pinSettings={...settings,length:4};
            const hardware={info:{firmware:'0.3.299',connectors:[{id:0,type:2},...Array.from({length:3},(_,i)=>({id:i+1,type:1}))]}};
            await assert.rejects(compileDesign(input,'a',{info:{...hardware.info,firmware:'0.3.298'}}),/0\.3\.299/);
            const protectedTemplate=input.pageTemplates[0];
            Object.assign(protectedTemplate,{pinAttempts:2,pinLockoutMinutes:1});
            await assert.rejects(compileDesign(input,'a',hardware),/0\.3\.305/);
            hardware.info.firmware='0.3.305';
            const first=await compileDesign(input,'a',hardware);
            const second=await desktop.compileDesign(input,'a',hardware);
            assert.deepEqual(first.wire,second.wire);
            assert(!first.wire.includes(Buffer.from('1280')));
            assert(first.warnings.some(warning=>warning.includes('Volgende')));
            const token=Buffer.of(1,2,3,4);
            assert.deepEqual(await call('S',Buffer.concat([token,first.wire])),Buffer.of(0));
            assert.equal((await call('C',token))[4],0);
            // Reject retired record 10 without replacing the active PIN routes.
            const retiredToken=Buffer.of(5,6,7,8);
            const retiredRecord=Buffer.of(10,0,0,20,0,0,0,1,4,0,1,1,0,0,0,255,0,0,0,255,0,0,0,3,2,0,0);
            assert.equal((await call('S',Buffer.concat([retiredToken,first.wire,retiredRecord])))[0],0);
            assert.notEqual((await call('C',retiredToken))[4],0);
            let time=100;
            const edge=async (button,kind,delay)=>{
                const data=Buffer.of(button,kind,0,0,0,0);
                data.writeUInt32LE(time+=delay,2);
                return (await call('E',data))[0];
            };
            const click=async button=>{
                await edge(button,0,20);
                await edge(button,1,80);
                return edge(button,2,350);
            };
            const double=async button=>{
                await edge(button,0,20);
                await edge(button,1,60);
                await edge(button,0,80);
                return edge(button,1,60);
            };
            const finishDigits=async bars=>{
                await click(3);
                await double(3);
                if(bars<3)await click(2);
                await double(bars===3?6:bars===2?3:4);
                if(bars===1)await click(2);
                return double(bars===3?7:bars===2?4:3);
            };
            await edge(1,2,1);
            for (const bars of [1,2,3]) {
                await call('m',Buffer.of(bars));
                if (bars>1) await call('P',Buffer.of(1));
                assert.equal(await click(1),1);
                assert.equal((await call('o')).subarray(1).toString(),'Code voor toegang');
                assert.equal(await click(1),1);
                assert.deepEqual(await call('o'),Buffer.of(0));
                assert.equal(await click(1),1);
                if(bars===3){
                    assert.equal(await click(2),1);
                    assert((await call('o'))[0]>0);
                    assert.deepEqual(await call('r'),Buffer.alloc(0));
                }
                if(bars===1){
                    await click(2);await click(2);
                    assert.match((await call('k',Buffer.of(3))).toString(),/^9/);
                    assert.equal((await call('k',Buffer.of(4))).toString(),'Wissen');
                    await click(3);await click(4);await click(2);
                }
                assert.equal(await finishDigits(bars),2);
                assert.deepEqual(Pin.result(await call('r')),{id:'',outcome:'accepted',name:'Matthijs',title:'Verwarming'});
            }
            const testPanel={firmwareVersion:'0.3.305',nativeId:'aabbcc',getData:()=>({id:'panel-1'})};
            let client;
            client=new PanelClient({publishBinary:async (topic,payload)=>{
                assert.equal(topic,'buttonplus/aabbcc/core/pin/open');
                client.receive('buttonplus/aabbcc/core/pin/ack',await call('p',payload),false);
            }});
            const flows=new Flows({homey:{i18n:{getLanguage:()=>'en'}},runtime:{native:client}});
            flows.definitions=require('../../homey-app/app.json').flow;
            const results=[];
            flows.cards.set('pin_prompt_result',{trigger:async (panel,tokens,state)=>{
                assert.equal(panel,testPanel);
                assert.deepEqual(state,{device:'panel-1'});
                results.push(tokens);
            }});
            const args={device:testPanel,request_id:'alarm-trial',title:'Alarm',instruction:'Alarm uitschakelen',
                icon:'lock',seconds:10,codes:'[{"code":"1280","name":"Matthijs"},{"code":"098765","name":"Gast"}]'};
            await flows.action('open_pin_prompt',{...args,icon:{id:'lock',name:'Locked'}});
            assert.equal((await call('o')).subarray(1).toString(),'Alarm uitschakelen');
            await assert.rejects(flows.action('open_pin_prompt',{...args,request_id:'busy'}),/niet openen/);
            assert.equal(await finishDigits(3),2);
            await flows.pinResult(testPanel,await call('r'));
            await flows.action('open_pin_prompt',{...args,request_id:'expired',allow_cancel:'no',seconds:2});
            await click(1);
            assert((await call('o'))[0]>0);
            await edge(1,2,2001);
            await flows.pinResult(testPanel,await call('r'));
            await flows.action('open_pin_prompt',{...args,request_id:'cancel'});
            await click(1);
            await flows.pinResult(testPanel,await call('r'));
            assert.deepEqual(results,[{request_id:'alarm-trial',outcome:'accepted',name:'Matthijs',title:'Alarm'},
                {request_id:'expired',outcome:'expired',name:'',title:'Alarm'},
                {request_id:'cancel',outcome:'cancelled',name:'',title:'Alarm'}]);
            const malformed=Pin.request({id:'invalid',title:'Test',codes:['012']});
            malformed[malformed.length-2]=31;
            assert.equal((await call('p',malformed))[0],1);
            assert.deepEqual(await call('o'),Buffer.of(0));
            const open=async (id,code)=>Pin.result(await call('r'))===null&&
                (await call('p',Pin.request({id,title:'Alarm',codes:[{name:'Gast',code}],seconds:180})))[0]===0;
            assert(await open('short','012'));
            await double(7);await click(3);await double(3);
            assert.deepEqual(Pin.result(await call('r')),{id:'short',outcome:'accepted',name:'Gast',title:'Alarm'});
            assert(await open('long','012345'));
            await double(7);await click(3);await double(3);await click(4);await double(4);await click(5);
            assert.deepEqual(Pin.result(await call('r')),{id:'long',outcome:'accepted',name:'Gast',title:'Alarm'});
            const slotState=()=>call('o',Buffer.of(1));
            const wrong=async digits=>{
                for(let digit=0;digit<digits;digit++)await click(3);
                await edge(1,2,1000);
            };
            for(const digits of [3,4,5,6]){
                assert(await open('length','012345'.slice(0,digits)));
                assert.deepEqual(await slotState(),Buffer.of(digits,0,39));
                await click(1);
                assert.equal(Pin.result(await call('r')).outcome,'cancelled');
            }
            assert(await open('default','012'));
            for(let attempt=0;attempt<4;attempt++){
                await wrong(3);
                assert.deepEqual(await slotState(),Buffer.of(3,0,39));
            }
            await wrong(3);
            assert.deepEqual(await slotState(),Buffer.of(3,3,39));
            await edge(1,2,60000);
            assert.deepEqual(await slotState(),Buffer.of(3,0,39));
            await click(1);
            assert.equal(Pin.result(await call('r')).outcome,'cancelled');

            await flows.action('open_pin_prompt',{...args,request_id:'locked',codes:'012345',seconds:25,
                attempts:2,lockout_minutes:2,allow_cancel:'no'});
            for(let cycle=0;cycle<2;cycle++){
                await wrong(6);
                assert.deepEqual(await slotState(),Buffer.of(6,0,39));
                await wrong(6);
                assert.deepEqual(await slotState(),Buffer.of(6,6,39));
                assert(!await open('blocked','012'));
                await click(1);await click(2);await click(3);
                assert.deepEqual(await call('k',Buffer.of(3)),Buffer.alloc(0));
                assert.deepEqual(await call('r'),Buffer.alloc(0));
                await edge(1,2,60000);
                assert.deepEqual(await slotState(),Buffer.of(6,6,39));
                await edge(1,2,60000);
                assert.deepEqual(await slotState(),Buffer.of(6,0,39));
            }
            await edge(1,2,25000);
            assert.deepEqual(Pin.result(await call('r')),{id:'locked',outcome:'expired',name:'',title:'Alarm'});

            await call('P',Buffer.of(1));
            await click(1);
            await wrong(4);
            assert.deepEqual(await slotState(),Buffer.of(4,0,39));
            await wrong(4);
            assert.deepEqual(await slotState(),Buffer.of(4,4,39));
            await click(1);
            assert.deepEqual(await slotState(),Buffer.of(4,4,39));
            await edge(1,2,60000);
            assert.deepEqual(await slotState(),Buffer.of(4,0,39));
            assert.equal(await finishDigits(3),2);
            assert.equal(Pin.result(await call('r')).outcome,'accepted');
            const attention={...args,attention:'yes',allow_cancel:'yes',seconds:1,attempts:1,codes:'1280'};
            await assert.rejects(flows.action('open_pin_prompt',attention),/0\.3\.386/);
            testPanel.firmwareVersion='0.3.386';
            const normal=await call('%');
            await flows.action('open_pin_prompt',attention);
            for(const row of [0,1,2,3,-1,0]){
                const expected=Buffer.alloc(normal.length);
                expected.set([1,100,100]);
                if(row>=0)for(let i=0;i<4;i++)expected[3+row*12+3*i]=255;
                assert.deepEqual(await call('%'),expected);
                await edge(1,2,180);
            }
            await click(1);
            await wrong(4);
            assert.deepEqual(await slotState(),Buffer.of(4,4,39));
            assert.equal((await call('%'))[0],1);
            await edge(1,2,61000);
            assert.deepEqual(await call('r'),Buffer.alloc(0));
            await finishDigits(3);
            assert.equal(Pin.result(await call('r')).outcome,'accepted');
            assert.deepEqual(await call('%'),normal);

            panel.pages[0].navigation[1].pin.attention=true;
            await assert.rejects(compileDesign(input,'a',hardware),/0\.3\.386/);
            hardware.info.firmware='0.3.386';
            const placed=await compileDesign(input,'a',hardware);
            assert.deepEqual(placed.wire,(await desktop.compileDesign(input,'a',hardware)).wire);
            const updated=Buffer.of(4,3,2,1);
            assert.equal((await call('S',Buffer.concat([updated,placed.wire])))[0],0);
            assert.equal((await call('C',updated))[4],0);
            await call('P',Buffer.of(1));
            await click(1);
            await click(1);
            await call('P',Buffer.of(2));
            await edge(1,2,31000);
            await call('P',Buffer.of(1));
            assert.equal((await call('%'))[0],1);
            assert.equal(await finishDigits(3),2);
            assert.equal((await call('%'))[0],0);
            assert.equal(Pin.result(await call('r')).outcome,'accepted');
            console.log('PIN prompts: placed navigation, both compilers, firmware, Homey action and correlated outcomes passed.');
            return;
        }
        if (process.argv.includes('--extended-bars')) {
            const desktop=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            const Pages=require('../../homey-app/settings/device-pages');
            const devices=Pages.heatDevices(Array.from({length:9},(_,index)=>({
                id:'thermostat-'+index,name:'Room '+(index+1),capabilities:[
                    {id:'target_temperature',type:'number',units:'°C',getable:true,setable:true,step:.5},
                    {id:'measure_temperature',type:'number',units:'°C',getable:true},
                ],
            })));
            const panel={id:'a',name:'Extended',count:0,barSlots:[],pages:[
                {id:'home',name:'Home',enabled:true,screen:null,modules:[]},
                {id:'heat',templateId:'heat',name:'Heating',enabled:true,screen:null,modules:[],returnPage:'home',devices},
                {id:'fixed',name:'Fixed',enabled:true,screen:null,modules:[]},
            ]};
            const state={version:1,screens:[],modules:[],
                pageTemplates:[{id:'heat',kind:'heat',name:'Heating'}],panels:[panel]};
            let time=100;
            const input=async (button,edge,delay)=>{
                const packet=Buffer.of(button,edge,0,0,0,0);
                packet.writeUInt32LE(time+=delay,2);
                await call('E',packet);
            };
            const click=async button=>{
                for(const [edge,delay] of [[0,20],[1,80],[2,350]]) await input(button,edge,delay);
            };
            const read=async index=>(await call('Z',Buffer.of(index))).subarray(2).toString();
            let serial=0;
            for(const barSlots of [[1,2,3,4],[1,2,3,4,5],[1,3,4,5],[4,5],[5]]){
                Object.assign(panel,{count:barSlots.length,barSlots});
                const {select,next,back}=Pages.layout(panel);
                panel.pages[0].navigation={[back]:'heat',[select[0]]:'fixed'};
                panel.pages[2].navigation={[back]:'home'};
                const info={firmware:'0.3.214',connectors:[{id:0,type:2},...barSlots.map(id=>({id,type:1}))]};
                const design=await compileDesign(state,'a',{info});
                assert.deepEqual((await desktop.compileDesign(state,'a',{info})).wire,design.wire);
                await assert.rejects(compileDesign(state,'a',{info:{...info,firmware:'0.3.213'}}),/0.3.214/);
                const token=Buffer.of(++serial,0,0,0);
                assert.equal((await call('S',Buffer.concat([token,design.wire])))[0],0);
                assert.equal((await call('C',token))[4],0);
                await input(1,2,1);
                await click(back);
                assert.equal((await call('P'))[0],2);
                const total=Math.ceil(devices.length/select.length);
                assert.equal(await read(1),'1 / '+total);
                if(next>2){
                    const icons=require('../../homey-app/lib/native/catalog.json').icons;
                    assert.deepEqual((await call('U',Buffer.of(next))).subarray(0,2),Buffer.of(2,icons.indexOf('next')));
                }
                const lastButton=select.at(-1);
                await click(lastButton);
                assert.equal(await read(1),'Room '+select.length);
                await click(back);
                assert.equal(await read(1),'1 / '+total);
                for(let sheet=2;sheet<=total;++sheet){
                    await click(next);
                    assert.equal(await read(1),sheet+' / '+total);
                }
                await click(next);
                assert.equal(await read(1),'1 / '+total);
                await click(back);
                assert.equal((await call('P'))[0],1);
            }
            const slots=[1,2,3,4,5];
            const layout={count:slots.length,barSlots:slots};
            const {next,back}=Pages.layout(layout);
            const bar=(id,label)=>({id,name:label,left:label,right:'',actions:['none','none'],
                buttonLayouts:[{type:5,size:'auto',objects:[
                    {type:'text',text:label,x:4,y:10,width:100,height:25,size:18,color:'#FFFFFF'},
                ]},null]});
            const base=bar('base','Base bar');
            const newBar=bar('new','New bar');
            const replacement={id:'replace',kind:'switch',name:'Change last bar',screen:null,modules:[null,null,null,null,'new']};
            const swapped={...state,modules:[base,newBar],pageTemplates:[replacement],panels:[{
                ...panel,...layout,
                pages:[{id:'home',name:'Home',enabled:true,screen:null,modules:[null,null,null,null,'base'],navigation:{[next]:'replace'}},
                    {...replacement,templateId:'replace',enabled:true,navigation:{[next]:'home'}}],
            }]};
            const info={firmware:'0.3.214',connectors:[{id:0,type:2},...slots.map(id=>({id,type:1}))]};
            const {wire}=await compileDesign(swapped,'a',{info});
            assert.deepEqual((await desktop.compileDesign(swapped,'a',{info})).wire,wire);
            const token=Buffer.of(++serial,0,0,0);
            assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
            assert.equal((await call('C',token))[4],0);
            await input(1,2,1);
            const label=async key=>(await call('F',Buffer.of(key))).subarray(3).toString();
            assert.equal(await label(next),'Base bar');
            await click(next);
            assert.equal(await label(next),'New bar');
            await click(next);
            assert.equal(await label(next),'Base bar');
            console.log('Extended bars: Homey and Desktop designs, sparse slots, paging, final selections, Back and swaps passed.');
            return;
        }
        if (process.argv.includes('--page-parts')) {
            const screen=(id,text)=>({id,name:text,elements:[{type:'text',text,x:10,y:10,width:85,fontSize:1}]});
            const module=(id,label,action='none')=>({id,name:label,left:label,right:'',actions:[action,'none'],
                buttonLayouts:[{type:5,size:'auto',objects:[{type:'text',text:label,x:4,y:10,width:100,height:25,size:18,color:'#FFFFFF'}]},null]});
            const fixed={id:'home',name:'Home',enabled:true,screen:'base',modules:['top','middle','bottom'],
                navigation:{2:'bars',5:{page:'bars',gesture:'double'}}};
            const swap=(id,screen,modules,navigation)=>({
                id,name:id+' template',kind:'switch',screen,modules,
                placement:{id,name:id,templateId:id,enabled:true,screen,modules,...(navigation?{navigation}:{})}
            });
            const bars=swap('bars',null,['new-top','new-middle',null],{2:'all',7:{page:'screen',gesture:'double'}});
            const main=swap('screen','detail',[null,null,null],{1:'home'});
            const all=swap('all',null,['new-top','new-middle','new-bottom'],{2:'home'});
            const other={id:'other',name:'Other',enabled:true,screen:'other',modules:['top','middle','bottom']};
            const state={version:1,palette:ColorPalette.defaults(),
                screens:[screen('base','Base'),screen('detail','Detail'),screen('other','Other')],
                modules:[module('top','Top','switch|bars'),module('middle','Middle'),module('bottom','Bottom','next'),
                    module('new-top','New top','switch|screen'),module('new-middle','New middle','switch|all'),
                    module('new-bottom','New bottom','switch|screen')],
                pageTemplates:[bars,main,all].map(({placement,...template})=>template),
                panels:[{id:'a',name:'Test',count:3,pages:[fixed,bars.placement,main.placement,all.placement,other]}]};
            const hardware={info:{firmware:'0.3.213',connectors:[{id:0,type:2},...[1,2,3].map(id=>({id,type:1}))]}};
            await assert.rejects(compileDesign(state,'a',{info:{...hardware.info,firmware:'0.3.211'}}),/0.3.212/);
            await assert.rejects(compileDesign(state,'a',{info:{...hardware.info,firmware:'0.3.212'}}),/0.3.213/);
            const mismatched=structuredClone(state);
            mismatched.pageTemplates[0].modules.pop();
            await assert.rejects(compileDesign(mismatched,'a',hardware),/hetzelfde aantal knopmodules/);
            const invalid=structuredClone(state);
            const pageModel=require('../../homey-app/settings/device-pages');
            const unsupported={id:'lamp',templateId:'lamp',enabled:true};
            invalid.pageTemplates.push({id:'lamp',kind:'lamp'});
            assert.equal(pageModel.canConnect(invalid,unsupported,bars.placement),false);
            assert.equal(pageModel.canConnect(invalid,bars.placement,unsupported),false);
            assert.equal(pageModel.canConnect(state,bars.placement,main.placement),true);

            let time=1000;
            async function edge(button,kind,delay){
                const input=Buffer.of(button,kind,0,0,0,0);
                input.writeUInt32LE(time+=delay,2);
                return call('E',input);
            }
            async function click(button,twice=false){
                await edge(button,0,50);
                await edge(button,1,50);
                if(twice){
                    await edge(button,0,50);
                    await edge(button,1,50);
                }
                await edge(button,2,400);
            }
            async function expectLayout(page,text,labels){
                const shown=await call('E');
                assert.equal(shown[0],page);
                assert.equal(shown.subarray(1).toString(),text);
                for(const [index,label] of labels.entries()){
                    const rendered=await call('F',Buffer.of(3+2*index));
                    assert.equal(rendered.subarray(3).toString(),label);
                }
            }
            const compilers=[compileDesign,require('../../standalone-studio/vendor/studio/lib/native/CompileDesign').compileDesign];
            for(const [edition,compile] of compilers.entries()){
                const {wire}=await compile(state,'a',hardware);
                const token=Buffer.of(9+edition,0,0,0);
                assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
                assert.equal((await call('C',token))[4],0);
                await expectLayout(1,'Base',['Top','Middle','Bottom']);
                await edge(1,2,10);
                await click(2);
                await expectLayout(1,'Base',['New top','New middle','Bottom']);
                await click(2);
                await expectLayout(1,'Base',['New top','New middle','New bottom']);
                assert.deepEqual(await call('J'),Buffer.of(2,2,2));
                await click(2);
                await expectLayout(1,'Base',['Top','Middle','Bottom']);
                await click(5,true);
                await expectLayout(1,'Base',['New top','New middle','Bottom']);
                await click(3);
                await expectLayout(1,'Detail',['New top','New middle','Bottom']);
                assert.deepEqual((await call('J')).subarray(0,3),Buffer.of(2,3,2));
                await click(5);
                await expectLayout(1,'Detail',['New top','New middle','New bottom']);
                await click(1);
                await expectLayout(1,'Base',['Top','Middle','Bottom']);
                await click(3);
                await expectLayout(1,'Base',['New top','New middle','Bottom']);
                await click(7);
                await expectLayout(5,'Other',['Top','Middle','Bottom']);
                await call('P',Buffer.of(1));
                await expectLayout(1,'Base',['Top','Middle','Bottom']);
                await call('P',Buffer.of(2));
                await expectLayout(1,'Base',['Top','Middle','Bottom']);
                await click(3);
                assert.deepEqual(await call('O'),Buffer.of(0,1,1));
                await expectLayout(1,'Base',['Top','Middle','Bottom']);
            }
            // Exercise the same physical lower-left key through two extra sheets and back to the main page.
            const sheet=(id,top,middle)=>({id,name:id,buttonSheetOf:'home',enabled:true,screen:null,modules:[top,middle,null]});
            const group={...state,pageTemplates:[],modules:['top','middle','new-top','new-middle'].map(id=>module(id,id)),
                panels:[{id:'a',name:'Test',count:3,pages:[
                    {...fixed,modules:['top','middle',null],navigation:undefined,
                     buttonSheetAppearance:{icon:'sun',colorId:'soft-green',labelColorId:'soft-red'}},
                    sheet('second','new-top','new-middle'),sheet('third','new-top','middle'),{...other,modules:[null,null,null]}
                ]}]};
            for(const [edition,compile] of compilers.entries())for(const linked of [false,true])for(const caption of ['', 'Meer']){
                const parent=group.panels[0].pages[0];
                group.pageTemplates=linked?[{id:'starter',kind:'fixed',name:'Home',screen:parent.screen,modules:parent.modules}]:[];
                // Only free pages have an implicit next action on the right main key.
                parent.navigation=linked?{2:'other'}:undefined;
                if(linked)parent.templateId='starter';
                else delete parent.templateId;
                const current={info:{...hardware.info,firmware:'0.3.371'}};
                const appearance=group.panels[0].pages[0].buttonSheetAppearance;
                if(caption)appearance.label=caption;
                else delete appearance.label;
                const {wire}=await compile(group,'a',current);
                const token=Buffer.of(22+2*edition+Number(Boolean(caption)),0,0,0);
                assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
                assert.equal((await call('C',token))[4],0);
                await edge(1,2,10);
                for(const [index,labels] of [['top','middle'],['new-top','new-middle'],['new-top','middle']].entries()){
                    await expectLayout(1,'Base',labels);
                    const next=await call('u',Buffer.of(7,1));
                    assert.equal(next[0],3);
                    assert.equal(next[1],require('../../homey-app/lib/native/catalog.json').icons.indexOf('sun'));
                    assert.equal(next.subarray(3,6).toString('hex'),'7f9e87');
                    assert.equal(next.subarray(7).toString('hex'),'b87570');
                    assert.equal(next[6],caption?caption.charCodeAt(0):49+index);
                    await click(7);
                }
                await expectLayout(1,'Base',['top','middle']);
                await click(2);
                await expectLayout(4,'Other',[]);
            }
            // Main and button sheets must wrap independently, even with an existing page shortcut.
            for(const [edition,compile] of compilers.entries()){
                const slides=structuredClone(group);
                slides.screens.push(screen('third-display','Third'));
                const root=slides.panels[0].pages[0];
                root.mainSheets=['detail','third-display'];
                await assert.rejects(compile(slides,'a',{info:{...hardware.info,firmware:'0.3.403'}}),/0.3.404/);
                const {wire}=await compile(slides,'a',{info:{...hardware.info,firmware:'0.3.404'}});
                const token=Buffer.of(66+edition,0,0,0);
                assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
                assert.equal((await call('C',token))[4],0);
                await edge(1,2,10);
                await click(1);
                await expectLayout(1,'Third',['top','middle']);
                await click(7);
                await expectLayout(1,'Third',['new-top','new-middle']);
                for(const name of ['Base','Detail','Third','Base']){
                    await click(2);
                    await expectLayout(1,name,['new-top','new-middle']);
                }
                // Camera artwork is scoped to the alternate rather than covering the base.
                const image=structuredClone(slides);
                image.screens.find(s=>s.id==='detail').elements.push({type:'artwork',preference:'camera',
                    source:'gate|camera.snapshot',x:0,y:0,width:100,boxHeight:240,pause:false,fit:'fit',fallback:'hide',radius:0});
                const camera=await compile(image,'a',{info:{...hardware.info,firmware:'0.3.404'}});
                assert.ok(camera.values.some(v=>v.mediaArt?.preference==='camera'));
                const cameraToken=Buffer.of(70+edition,0,0,0);
                assert.equal((await call('S',Buffer.concat([cameraToken,camera.wire])))[0],0);
                assert.equal((await call('C',cameraToken))[4],0);
                const malformed=Buffer.from(wire);
                let record=1;
                while(record<malformed.length&&malformed[record]!==32)record+=7+malformed.readUInt32LE(record+3);
                assert.ok(record<malformed.length);
                malformed[record+7]=255;
                assert.equal((await call('S',Buffer.concat([token,malformed])))[0],0);
                assert.notEqual((await call('C',token))[4],0);
                root.mainSheetsPaused=true;
                const paused=await compile(slides,'a',{info:{...hardware.info,firmware:'0.3.403'}});
                assert.deepEqual(paused.wire,(await compile(group,'a',{info:{...hardware.info,firmware:'0.3.403'}})).wire);
            }
            // Move both sheets into the high range. Page 64 remains a normal destination.
            const large=structuredClone(group);
            const list=large.panels[0].pages;
            list.splice(1,0,...Array.from({length:60},(_,i)=>({...list[3],id:'pad'+i,name:'Pad '+i})));
            for(const [edition,compile] of compilers.entries()){
                const token=Buffer.of(40+edition,0,0,0);
                const {wire}=await compile(large,'a',{info:{...hardware.info,firmware:'0.3.384'}});
                assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
                assert.equal((await call('C',token))[4],0);
                await edge(1,2,10);
                await click(7);
                await expectLayout(1,'Base',['new-top','new-middle']);
                await click(7);
                await expectLayout(1,'Base',['new-top','middle']);
                await click(7);
                await click(2);
                await expectLayout(64,'Other',[]);
            }
            console.log('Panel firmware and both compilers: partial, chained, full-bar and screen swaps, reset, and resolved buttons passed.');
            return;
        }
        if (process.argv.includes('--coverings')) {
            const Pages=require('../../homey-app/settings/device-pages');
            const {encodeValueId}=require('../../homey-app/lib/native/value-id.cjs');
            const caps=[
                {id:'windowcoverings_state',type:'enum',getable:true,setable:true,values:['up','down','idle'].map(id=>({id}))},
                ...['windowcoverings_set','windowcoverings_tilt_set'].map(id=>({id,type:'number',getable:true,setable:true,min:0,max:1})),
            ];
            const devices=Pages.coverDevices([{id:'cover-a',name:'Office blind',class:'blinds',capabilities:caps}]);
            const panel={id:'a',name:'Panel',count:3,pages:[
                {id:'home',name:'Home',enabled:true,screen:null,modules:[]},
                {id:'c',name:'Coverings',enabled:true,screen:null,modules:[],templateId:'cover',devices,returnPage:'home'},
            ]};
            const state={version:1,screens:[],modules:[],pageTemplates:[{id:'cover',kind:'cover',name:'Coverings'}],panels:[panel]};
            const {wire,values}=await compileDesign(state,'a',{info:{firmware:'0.3.210',connectors:[
                {id:0,type:2},...[1,2,3].map(id=>({id,type:1})),
            ]}});
            const token=Buffer.of(9,0,0,0);
            assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
            assert.equal((await call('C',token))[4],0);
            await call('P',Buffer.of(2));
            const value=async(binding,text)=>{
                const bytes=Buffer.from(text);
                await call('V',Buffer.concat([encodeValueId(binding.id),Buffer.of(bytes.length),bytes]));
            };
            const status=values.find(row=>row.source.startsWith('studio-cover|')&&row.raw);
            await value(values.find(row=>row.valueMedia?.text?.fallback==='100%'),'100%');
            await value(status,'closed');
            const closed=(await call('N',Buffer.of(2))).subarray(5,8);
            await value(status,'opening');
            const moving=(await call('N',Buffer.of(2))).subarray(5,8);
            assert.notDeepEqual(closed,moving);
            await value(values.find(row=>row.source.endsWith('|windowcoverings_set')),'65%');
            await value(values.find(row=>row.source.endsWith('|windowcoverings_tilt_set')),'30%');

            let time=1000;
            const edge=async(button,kind,elapsed)=>{
                const packet=Buffer.of(button,kind,0,0,0,0);
                packet.writeUInt32LE(time+=elapsed,2);
                await call('E',packet);
            };
            const tap=async button=>{
                await edge(button,0,100);
                await edge(button,1,60);
                await edge(button,2,375);
            };
            const event=(key,code)=>Buffer.of(2,key,code,0,0);
            await edge(1,2,1);
            await tap(3);
            assert.equal((await call('E')).subarray(1).toString(),'Office blind');
            await tap(5);
            assert.deepEqual(await call('j'),event(5,2));
            await tap(2);
            assert.deepEqual(await call('j'),event(2,10));
            await tap(7);
            assert.deepEqual(await call('j'),Buffer.alloc(5));
            await edge(2,0,100);
            assert.deepEqual(await call('j'),event(2,12));
            await edge(2,2,1000);
            assert.deepEqual(await call('j'),event(2,23));
            await edge(2,2,500);
            assert.deepEqual(await call('j'),event(2,23));
            await edge(2,1,20);
            assert.deepEqual(await call('j'),Buffer.alloc(5));
            await tap(8);
            assert.equal((await call('E')).subarray(1).toString(),'Coverings');
            console.log('Coverings firmware: live tile colours, position, tilt, hold repetition and navigation verified.');
            return;
        }
        if (process.argv.includes('--wide-main-images')) {
            const {encodeMain}=require('../../homey-app/lib/native/encode-views');
            const {compileDesign:compileDesktop}=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            const elements=Array.from({length:39},(_,index)=>({
                type:'image',x:3*(index%10),y:4*Math.floor(index/10),width:3,height:4,
                svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1" fill="#${(index*401371).toString(16).padStart(6,'0')}"/></svg>`,
            }));
            elements.push({...elements.at(-1),x:45,y:45});
            const test={...cfg,screens:[{id:'s',name:'Images',elements}],modules:[]};
            test.panels[0].pages=test.panels[0].pages.slice(0,1).map(page=>({...page,modules:[]}));
            const compile=compiler=>compiler(test,'a',{info:{...hw.info,firmware:'0.3.210'}});
            const design=await compile(compileDesign);
            assert.deepEqual(design.wire,(await compile(compileDesktop)).wire);
            await assert.rejects(compileDesign(test,'a',{info:{...hw.info,firmware:'0.3.209'}}),/32 hoofdschermbeelden/);
            const records=[];
            for(let offset=1;offset<design.wire.length;){
                const bytes=design.wire.readUInt32LE(offset+3);
                records.push({kind:design.wire[offset],page:design.wire[offset+1],offset,
                    payload:design.wire.subarray(offset+7,offset+7+bytes),bytes});
                offset+=bytes+7;
            }
            assert.equal(records.filter(record=>record.kind===4&&record.page===0).length,32);
            const pool=records.find(record=>record.kind===21);
            assert.equal(pool.payload.readUInt16LE(),7);
            const token=Buffer.of(6,0,0,0);
            assert.equal((await call('S',Buffer.concat([token,design.wire])))[0],0);
            assert.equal((await call('C',token))[4],0);
            const last=await call('i',Buffer.of(38));
            assert.equal(last.readUInt16LE(),262);
            assert.deepEqual(await call('i',Buffer.of(39)),last);
            assert.notDeepEqual(await call('i',Buffer.of(32)),last);
            await call('R');
            assert.deepEqual(await call('i',Buffer.of(38)),last);

            const dynamic=encodeMain(1,{objects:[{id:1,type:'mediaMap',x:0,y:0,width:12,height:12,
                size:'auto',color:'#FFFFFF',valueId:42,fallback:{imageId:256},
                options:[{value:'alternate',imageId:262}]}]});
            const header=Buffer.of(2,1,0,0,0,0,0);
            header.writeUInt32LE(dynamic.length,3);
            const pageRecord=records.find(record=>record.kind===2&&record.page===1);
            const updated=Buffer.concat([design.wire.subarray(0,pageRecord.offset),header,dynamic,
                design.wire.subarray(pageRecord.offset+7+pageRecord.bytes)]);
            const nextToken=Buffer.of(7,0,0,0);
            assert.equal((await call('S',Buffer.concat([nextToken,updated])))[0],0);
            assert.equal((await call('C',nextToken))[4],0);
            assert.equal((await call('i',Buffer.of(0))).readUInt16LE(),256);
            const choice=Buffer.from('alternate');
            await call('V',Buffer.concat([Buffer.of(42,choice.length),choice]));
            assert.deepEqual(await call('i',Buffer.of(0)),last);

            const corrupt=Buffer.from(updated);
            const poolOffset=pool.offset+dynamic.length-pageRecord.bytes;
            corrupt.writeUInt32LE(1,poolOffset+7+2); // Offset must follow the complete index.
            const invalidToken=Buffer.of(8,0,0,0);
            assert.equal((await call('S',Buffer.concat([invalidToken,corrupt])))[0],0);
            assert.notEqual((await call('C',invalidToken))[4],0);
            assert.deepEqual(await call('i',Buffer.of(0)),last);
            console.log('Thirty-nine unique main images, deduplicated repeats, palette switches and corruption protection verified.');
            return;
        }
        if (process.argv.includes('--starter-temperature')) {
            const {templates}=require('../../homey-app/settings/screen-objects');
            const elements=templates.find(t=>t.id==='calendar-clock-columns').elements;
            const panel={id:'a',name:'Panel',count:1,pages:[
                {id:'home',name:'Home',screen:'calendar',modules:[],enabled:true},
            ]};
            const state={version:1,screens:[{id:'calendar',name:'Calendar',elements}],modules:[],panels:[panel]};
            const {wire,values}=await compileDesign(state,'a',{info:{...hw.info,firmware:'0.3.204'}});
            const id=values.find(row=>row.source==='studio-system|panel_temperature').id;
            const token=Buffer.of(1,0,0,0);
            assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
            assert.equal((await call('C',token))[4],0);
            const display=require('../../homey-app/settings/display-model');
            const temperature=elements.find(e=>e.source==='studio-system|panel_temperature');
            const box=display.mainBox(temperature);
            const iconWidth=display.valueIconWidth(box);
            await call('Z',Buffer.of(3));
            assert.deepEqual((await call('N',Buffer.of(2))).subarray(2,4),Buffer.of(iconWidth,box.height));
            assert.deepEqual((await call('N',Buffer.of(3))).subarray(2,4),Buffer.of(box.width-iconWidth,box.height));
            const rgb=(object)=>object.subarray(5,8);
            for(const [value,color] of [['-4,0 °C','#4A86FF'],['17,0 °C','#64DE91'],
                ['23,0 °C','#FF692B'],['25,0 °C','#FF0000'],['33,0 °C','#FF0000']]){
                const text=Buffer.from(value);
                assert.deepEqual(await call('V',Buffer.concat([Buffer.of(id,text.length),text])),Buffer.of(id,0));
                assert.equal((await call('Z',Buffer.of(3))).subarray(2).toString(),value);
                for(const index of [2,3]){
                    assert.deepEqual(rgb(await call('N',Buffer.of(index))),Buffer.from(color.slice(1),'hex'));
                }
            }
            console.log('Starter temperature: the icon and Celsius text share one scale, including comma values and both bounds.');
            return;
        }
        if (process.argv.includes('--heating')) {
            const Pages=require('../../homey-app/settings/device-pages');
            const devices=Pages.heatDevices(Array.from({length:5},(_,index)=>({
                id:'watts-'+index,name:'Room '+(index+1),capabilities:[
                    {id:'target_temperature',type:'number',units:'°C',getable:true,setable:true,step:.5},
                    {id:'measure_temperature',type:'number',units:'°C',getable:true},
                    ...(index===4?[]:[{id:'watts_program_mode',type:'enum',getable:true,setable:true,
                        values:['comfort','schedule','eco','defrost','off'].map(id=>({id,title:id}))}]),
                ],
            })));
            const panel={id:'a',name:'Panel',count:3,pages:[
                {id:'heat',templateId:'heat',name:'Heating',enabled:true,screen:null,modules:[],returnPage:'home',devices},
                {id:'home',name:'Home',enabled:true,screen:null,modules:[]},
                {id:'other',name:'Other',enabled:true,screen:null,modules:[],navigation:{3:'heat'}},
            ]};
            const state={version:1,screens:[],modules:[],pageTemplates:[{id:'heat',kind:'heat',name:'Heating'}],panels:[panel]};
            const info={connectors:[0,1,2,3].map(id=>({id,type:id===0?2:1})),firmware:'0.3.187'};
            const {validateState}=require('../../homey-app/lib/StudioCompiler');
            assert.doesNotThrow(()=>validateState(structuredClone(state)));
            await assert.rejects(compileDesign(state,'a',{info:{...info,firmware:'0.3.186'}}),/0\.3\.187/);
            const {wire,pageCount,values}=await compileDesign(state,'a',{info});
            const ValueLayouts=require('../../homey-app/settings/value-layouts');
            const meter=values.find(({source,valueMedia})=>source===devices[0].target&&valueMedia?.meter);
            assert.deepEqual(meter.valueMedia.meter,{min:15,max:25});
            for(const [value,level] of [[null,'—'],[15,'0'],[20,'5'],[25,'10'],[29,'10']])
                assert.equal(ValueLayouts.bindingValue(meter.valueMedia,{value}),level);
            const range=Pages.heatMeter('°C');
            assert.match(ValueLayouts.meterSvg(0,190,113,Pages.heatAccent,range,Pages.heatMeterColors),/#539CFF/i);
            assert.match(ValueLayouts.meterSvg(10,190,113,Pages.heatAccent,range,Pages.heatMeterColors),/#FF514F/i);
            assert.deepEqual([Pages.heatMeter('°F').min,Pages.heatMeter('°F').max],[59,77]);
            const desktop=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            assert.deepEqual((await desktop.compileDesign(state,'a',{info})).wire,wire);
            assert.equal(pageCount,3);
            const styled=structuredClone(state);
            styled.pageTemplates[0].appearance={background:'#123456',text:'#ADDED0',card:'#345678',cardOn:'#654321',
                on:'#12AB34',off:'#AB1234',icon:'sun',iconOn:'heart',iconOff:'moon'};
            const customized=await compileDesign(styled,'a',{info});
            assert.deepEqual((await desktop.compileDesign(styled,'a',{info})).wire,customized.wire);
            assert.notDeepEqual(customized.wire,wire);
            const token=Buffer.of(1,0,0,0);
            assert.equal((await call('S',Buffer.concat([token,customized.wire])))[0],0);
            assert.equal((await call('C',token))[4],0);
            let now=100;
            async function press(button,edge,delay){
                const packet=Buffer.of(button,edge,0,0,0,0);
                packet.writeUInt32LE(now+=delay,2);
                await call('E',packet);
            }
            async function tap(button){
                await press(button,0,20);
                await press(button,1,80);
                await press(button,2,350);
            }
            const read=async index=>(await call('Z',Buffer.of(index))).subarray(2).toString();
            async function write(source,value,bindings=customized.values){
                const id=bindings.find(entry=>entry.source===source).id;
                const bytes=Buffer.from(value);
                assert.deepEqual(await call('V',Buffer.concat([Buffer.of(id,bytes.length),bytes])),Buffer.of(id,0));
            }
            await press(1,2,1);
            assert.deepEqual(await call('b'),Buffer.from('123456','hex'));
            assert.equal(await read(1),'1 / 2');
            const overviewIcon=require('../../homey-app/lib/native/catalog.json').icons.indexOf('sun');
            assert.deepEqual(await call('U',Buffer.of(3,0,0)),Buffer.of(2,overviewIcon,0x12,0xab,0x34,2,5,21,21,7,21));
            const name=await call('U',Buffer.of(3,0,1));
            assert.equal(name[0],1);
            assert.deepEqual(name.subarray(2),Buffer.of(0xad,0xde,0xd0,2,35,41,30,4,152));
            const inactiveCard=await call('N',Buffer.of(2));
            let cardPixels;
            for(let offset=1;offset<customized.wire.length;){
                const length=customized.wire.readUInt32LE(offset+3);
                if(customized.wire[offset]===4&&customized.wire[offset+1]===0&&customized.wire[offset+2]===inactiveCard[1]){
                    cardPixels=customized.wire.subarray(offset+7,offset+7+length);
                    break;
                }
                offset+=7+length;
            }
            assert(cardPixels,'Overview card has a compiled image');
            const height=cardPixels.readUInt16LE(2);
            for(const reading of Pages.heatCardReadings){
                const color=Pages.templateStyle(styled.pageTemplates[0],styled)[reading.color].slice(1);
                const [r,g,b]=Buffer.from(color,'hex');
                const rgb565=(r>>3)<<11|(g>>2)<<5|(b>>3);
                let exactPixels=0;
                for(let x=reading.x;x<reading.x+Pages.heatCardIconSize;x++)
                    for(let y=reading.y;y<reading.y+Pages.heatCardIconSize;y++)
                        if(cardPixels.readUInt16BE(4+2*(x*height+height-1-y))===rgb565)exactPixels++;
                assert(exactPixels>10,`${reading.id} symbol has a visible colored core`);
            }
            await write(devices[0].modes[0].source,'comfort');
            assert.notDeepEqual(await call('N',Buffer.of(2)),inactiveCard);
            await write(devices[0].modes[0].source,'off');
            assert.deepEqual(await call('N',Buffer.of(2)),inactiveCard);
            await write(devices[0].measured,'19.5 °C');
            await write(devices[0].target,'20.5 °C');
            assert.equal(await read(5),'19.5 °C');
            assert.equal(await read(6),'20.5 °C');
            await tap(3);
            assert.deepEqual(await call('b'),Buffer.from('123456','hex'));
            assert.equal(await read(1),'Room 1');
            assert.equal(await read(4),'20.5 °C');
            assert.equal(await read(6),'19.5 °C');
            assert.equal((await call('N',Buffer.of(7)))[4],Pages.heatAdjustments[0].width);
            assert.equal((await call('N',Buffer.of(8)))[4],Pages.heatAdjustments[1].width);
            const emptyArc=await call('N',Buffer.of(2));
            const arcId=customized.values.find(({source,valueMedia})=>source===devices[0].target&&valueMedia?.meter).id;
            const changeArc=async level=>await call('V',Buffer.of(arcId,level.length,...Buffer.from(level)));
            await changeArc('0');
            const coldArc=await call('N',Buffer.of(2));
            await changeArc('10');
            const warmArc=await call('N',Buffer.of(2));
            assert.notDeepEqual(coldArc,emptyArc);
            assert.notDeepEqual(warmArc,coldArc);
            await tap(2);
            assert.deepEqual(await call('J',Buffer.of(1)),Buffer.of(193,82,28));
            assert.equal(Pages.action(panel,101,2,1,28),'adjust|watts-0|target_temperature|0.5');
            await tap(5);
            assert.deepEqual(await call('J',Buffer.of(1)),Buffer.of(193,85,2));
            assert.equal(Pages.action(panel,101,5,1,2),'heat-mode|watts-0|watts_program_mode|eco');
            await tap(8);
            await tap(7);
            assert.equal(await read(1),'2 / 2');
            await tap(3);
            assert.equal(await read(1),'Room 5');
            assert.equal(Pages.action(panel,105,4,1,2),null);
            await tap(8);
            assert.equal(await read(1),'2 / 2');
            await tap(8);
            assert.equal((await call('P'))[0],2);
            await call('P',Buffer.of(3));
            await tap(3);
            assert.equal((await call('P'))[0],1);
            await tap(3);
            await tap(8);
            assert.equal((await call('P'))[0],1);
            await tap(8);
            assert.equal((await call('P'))[0],3);
            const defaultsToken=Buffer.of(2,0,0,0);
            assert.equal((await call('S',Buffer.concat([defaultsToken,wire])))[0],0);
            assert.equal((await call('C',defaultsToken))[4],0);
            await press(1,2,1);
            await call('P',Buffer.of(1));
            await tap(3);
            const snow=require('../../homey-app/lib/native/catalog.json').icons.indexOf('snow');
            const frostButton=Pages.heatKeys(panel)[devices[0].modes.findIndex(mode=>mode.value==='defrost')];
            assert.deepEqual(await call('U',Buffer.of(frostButton)),Buffer.of(2,snow,0x78,0xad,0xda));
            await write(devices[0].modes[0].source,'defrost',values);
            assert.deepEqual(await call('U',Buffer.of(frostButton)),Buffer.of(2,snow,0x9b,0xcd,0xff));
            await tap(frostButton);
            assert.deepEqual(await call('J',Buffer.of(1)),Buffer.of(193,86,2));
            assert.equal(Pages.action(panel,101,frostButton,1,2),'heat-mode|watts-0|watts_program_mode|defrost');
            const localInfo={...info,firmware:'0.3.'+Pages.HEAT_LOCAL_BUILD};
            const localState=structuredClone(styled);
            Object.assign(localState.panels[0].pages[0].devices[0],{min:18,max:22,step:.25});
            const local=await compileDesign(localState,'a',{info:localInfo});
            assert.deepEqual((await desktop.compileDesign(localState,'a',{info:localInfo})).wire,local.wire);
            const localTarget=local.values.find(row=>row.source===devices[0].target);
            assert.equal(localTarget.item.rounding,'2');
            assert.equal(local.values.filter(row=>row.source===devices[0].target).length,1);
            const localToken=Buffer.of(3,0,0,0);
            assert.equal((await call('S',Buffer.concat([localToken,local.wire])))[0],0);
            assert.equal((await call('C',localToken))[4],0);
            await press(1,2,1);
            await call('P',Buffer.of(1));
            await tap(3);
            assert.equal(await read(1),'Room 1');
            const target=value=>write(devices[0].target,value,local.values);
            const tapTarget=async button=>{
                await press(button,0,20);
                assert.deepEqual(await call('J',Buffer.of(1)),Buffer.of(193,80+button,28));
                await press(button,1,80);
                assert.deepEqual(await call('J',Buffer.of(1)),Buffer.alloc(3));
            };
            // A missing source still emits the action and leaves the meter inactive.
            await target('—');
            await tapTarget(2);
            assert.equal(await read(4),'—');
            await target('19,25 °C');
            const startArc=await call('N',Buffer.of(2));
            await tapTarget(2);
            assert.equal(await read(4),'19,50 °C');
            assert.notDeepEqual(await call('N',Buffer.of(2)),startArc);
            await tapTarget(2);
            await tapTarget(1);
            assert.equal(await read(4),'19,50 °C');
            await target('19,50 °C');
            await target('19,75 °C');
            assert.equal(await read(4),'19,50 °C');
            await target('19,50 °C');
            await target('21,75 °C');
            await target('—');
            assert.equal(await read(4),'19,50 °C');
            await press(2,2,20000);
            assert.equal(await read(4),'19,50 °C');
            await tapTarget(2);
            assert.equal(await read(4),'19,75 °C');
            await target('21,75 °C');
            await press(2,2,29919);
            assert.equal(await read(4),'19,75 °C');
            await press(2,2,1);
            assert.equal(await read(4),'21,75 °C');
            await tapTarget(2);
            await tapTarget(2);
            assert.equal(await read(4),'22,00 °C');
            await tapTarget(1);
            assert.equal(await read(4),'21,75 °C');
            await target('19,00 °C');
            await press(2,2,29919);
            assert.equal(await read(4),'21,75 °C');
            await press(2,2,1);
            assert.equal(await read(4),'19,00 °C');
            assert.equal(Pages.action(localState.panels[0],101,2,1,28),'adjust|watts-0|target_temperature|0.25');
            console.log('Heating: immediate press, arc, limits and 30-second hold after the latest adjustment confirmed.');
            console.log('Heating: navigation and blue frost-protection button confirmed.');
            return;
        }
        if (process.argv.includes('--media-group-detail')) {
            const pages=require('../../homey-app/settings/device-pages');
            const favorite=(id,name)=>({id,name,category:'stations'});
            const catalog=[[favorite('radio-a','Radio Twee')],[],[favorite('radio-b','  radio  twee '),favorite('jazz','Jazz')],[],[],[]];
            const devices=Array.from({length:6},(_,i)=>({
                id:'player-'+i,name:'Speler '+i,status:'player-'+i+'|speaker_playing',icon:'speaker',
                level:'player-'+i+'|volume_set',playingStatus:true,playback:true,favorites:catalog[i],
                actions:['toggle|player-'+i+'|speaker_playing',null,'on|player-'+i+'|speaker_previous','on|player-'+i+'|speaker_next',null,
                    'adjust|player-'+i+'|volume_set|-'+(i+1),'adjust|player-'+i+'|volume_set|'+(i+1)],
                groups:[{id:'peer',name:'Andere kamer'}],
            }));
            const panel={id:'a',name:'Panel',count:3,pages:[
                {id:'audio',templateId:'media',name:'Audio',enabled:true,screen:null,modules:[],returnPage:'home',devices},
                {id:'home',name:'Home',enabled:true,screen:null,modules:[]},
            ]};
            const input={version:1,screens:[],modules:[],pageTemplates:[{id:'media',kind:'media',name:'Audio'}],panels:[panel]};
            const hw={info:{firmware:'0.3.349',connectors:[{id:0,type:2},{id:1,type:1},{id:2,type:1},{id:3,type:1}]}};
            const compiled=await compileDesign(input,'a',hw);
            const desktop=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            assert.deepEqual((await desktop.compileDesign(input,'a',hw)).wire,compiled.wire);
            const token=Buffer.of(1,0,0,0);
            assert.deepEqual(await call('S',Buffer.concat([token,compiled.wire])),Buffer.of(0));
            assert.equal((await call('C',token))[4],0);
            // The first wide entry follows the 14-byte list header and 12-byte prefix.
            let record=1;
            while(compiled.wire[record]!==15)record+=7+compiled.wire.readUInt32LE(record+3);
            const firstStep=record+7+14+13;
            assert.equal(compiled.wire[firstStep],1);
            for(const step of [0,101]){
                const invalid=Buffer.from(compiled.wire);
                invalid[firstStep]=step;
                const invalidToken=Buffer.of(step+3,0,0,0);
                assert.deepEqual(await call('S',Buffer.concat([invalidToken,invalid])),Buffer.of(0));
                assert.notEqual((await call('C',invalidToken))[4],0);
            }
            let now=100;
            const edge=async(button=1,kind=2,delay=1)=>{
                const data=Buffer.of(button,kind,0,0,0,0);
                data.writeUInt32LE(now+=delay,2);
                return call('E',data);
            };
            const tap=async button=>{await edge(button,0,50);await edge(button,1,80);await edge(button,2,350);};
            const label=async index=>(await call('Z',Buffer.of(index))).subarray(2).toString();
            const value=async(source,text)=>{
                const {id}=compiled.values.find(value=>value.source===source);
                const ref=id<=255?Buffer.of(id):Buffer.of(0,id&255,id>>>8);
                await call('V',Buffer.concat([ref,Buffer.of(Buffer.byteLength(text)),Buffer.from(text)]));
            };
            const event=(button,kind,index,group)=>Buffer.of(1,button,kind,index,group?128:0);
            await edge();
            assert.equal(await label(1),'1 / 2');
            for(const [index,group] of [1,2,1,1,2,0].entries()){
                await value(pages.mediaGroupSource(devices[index].status),group?'1:'+group:'0');
                await value(devices[index].level,[20,10,40,60,30,50][index]+'%');
            }
            await edge();
            assert.equal(await label(1),'1 / 1');
            assert.equal((await call('M',Buffer.of(6)))[0],0);
            await tap(3);
            assert.deepEqual(await call('j'),event(3,29,0,true));
            assert.equal(await label(0),'Speler 0');
            assert.equal(await label(4),'40%');
            await tap(2);
            assert.deepEqual(await call('j'),event(2,28,0,true));
            assert.equal(await label(4),'41%');
            await edge(2,0,50);
            assert.deepEqual(await call('j'),event(2,28,0,true));
            await edge(2,2,1000);
            assert.deepEqual(await call('j'),event(2,pages.MEDIA_VOLUME_REPEAT,0,true));
            assert.equal(await label(4),'43%');
            await edge(2,1,80);
            await value(devices[0].level,'23%');
            await edge(2,2,2000);
            assert.equal(await label(4),'41%');
            const {icons}=require('../../homey-app/lib/native/catalog.json');
            assert.deepEqual(await call('u',Buffer.of(7)),Buffer.of(2,icons.indexOf('next'),48,74,134,232,0));
            assert.equal((await call('U',Buffer.of(5)))[1],icons.indexOf('skip-back'));
            assert.equal((await call('U',Buffer.of(6)))[1],icons.indexOf('skip-next'));
            await tap(5);
            assert.deepEqual(await call('j'),event(5,2,0,true));
            await tap(6);
            assert.deepEqual(await call('j'),event(6,2,0,true));

            await tap(4);
            assert.equal(await label(2),'Radio Twee');
            assert.equal(await label(5),'1/2');
            await tap(2);
            assert.equal(await label(2),'Jazz');
            await tap(3);
            assert.deepEqual(await call('j'),event(3,65,2,true));
            await tap(8);
            await tap(7);
            assert.equal(await label(0),'Speler 0');
            assert.equal((await call('U',Buffer.of(6)))[1],icons.indexOf('audio-link'));
            await tap(6);
            assert.deepEqual(await call('j'),event(3,30,0,false));
            assert.equal((await call('U',Buffer.of(3)))[1],icons.indexOf('audio-unlink'));
            await tap(3);
            assert.deepEqual(await call('j'),event(3,192,0,false));
            // An unconfirmed write leaves the action based on the last known reading.
            assert.equal((await call('U',Buffer.of(3)))[1],icons.indexOf('audio-unlink'));
            await value(pages.mediaGroupSource(devices[0].status),'0:1');
            assert.equal((await call('U',Buffer.of(3)))[1],icons.indexOf('audio-link'));
            await tap(3);
            assert.deepEqual(await call('j'),event(3,32,0,false));
            await value(pages.mediaGroupSource(devices[0].status),'1:1');
            await tap(8);
            await tap(4);
            assert.deepEqual(await call('j'),event(4,29,2,false));
            assert.equal(await label(0),'Speler 2');
            assert.equal(await label(4),'40%');
            await tap(1);
            assert.deepEqual(await call('j'),event(1,28,2,false));
            assert.equal(await label(4),'37%');
            await tap(8);
            assert.equal(await label(0),'Speler 0');
            await tap(8);
            assert.equal(await label(0),'Speler 0');
            await tap(8);
            await tap(4);
            assert.equal(await label(0),'Speler 1');

            // A single bar uses the member menu to browse group favorites.
            panel.count=1;
            await call('m',Buffer.of(1));
            const compact=await compileDesign(input,'a',{info:{...hw.info,connectors:hw.info.connectors.slice(0,2)}});
            const compactToken=Buffer.of(2,0,0,0);
            assert.deepEqual(await call('S',Buffer.concat([compactToken,compact.wire])),Buffer.of(0));
            assert.equal((await call('C',compactToken))[4],0);
            compiled.values=compact.values;
            for(const i of [0,2])await value(pages.mediaGroupSource(devices[i].status),'1:1');
            await edge();
            await tap(3);
            await edge(3,0,50);
            await edge(3,2,1100);
            await edge(3,1,80);
            await edge(3,2,350);
            assert.equal(await label(0),'Speler 0');
            await edge(4,0,50);
            await edge(4,2,1100);
            await edge(4,1,80);
            await edge(4,2,350);
            assert.equal(await label(2),'Radio Twee');
            assert.equal(await label(5),'1/2');
            await tap(4);
            await edge(3,0,50);
            await edge(3,2,1100);
            await edge(3,1,80);
            await edge(3,2,350);
            await tap(2);
            await tap(2);
            assert.equal((await call('U',Buffer.of(3)))[1],icons.indexOf('audio-link'));
            await tap(3);
            assert.deepEqual(await call('j'),event(3,30,0,false));
            assert.equal((await call('U',Buffer.of(3)))[1],icons.indexOf('audio-unlink'));
            await value(pages.mediaGroupSource(devices[0].status),'0');
            await edge();
            assert.equal((await call('U',Buffer.of(3)))[1],icons.indexOf('audio-link'));
            await tap(3);
            assert.deepEqual(await call('j'),event(3,32,0,false));
            console.log('Audio groups: group volume, deduplicated favorites, member detail and room linking on the member screen confirmed.');
            return;
        }
        if (process.argv.includes('--media-overview')) {
            const pages=require('../../homey-app/settings/device-pages');
            const desktop=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            const devices=Array.from({length:12},(_,i)=>({
                id:'player-'+i,name:'Speler '+i,status:'player-'+i+'|speaker_playing',icon:'speaker',
                playingStatus:true,playback:true,actions:['toggle|player-'+i+'|speaker_playing',...Array(6).fill(null)],
                groups:[{id:'peer',name:'Andere kamer'}],
            }));
            const panel={id:'a',name:'Panel',count:3,pages:[
                {id:'audio',templateId:'media',name:'Audio',enabled:true,screen:null,modules:[],returnPage:'home',devices},
                {id:'home',name:'Home',enabled:true,screen:null,modules:[]},
            ]};
            const input={version:1,screens:[],modules:[],pageTemplates:[{id:'media',kind:'media',name:'Audio'}],panels:[panel]};
            const token=Buffer.of(1,0,0,0);
            let now=100;
            const tick=async(button=1,edge=2,delay=1)=>{
                const data=Buffer.of(button,edge,0,0,0,0);
                data.writeUInt32LE(now+=delay,2);
                return call('E',data);
            };
            const tap=async button=>{
                await tick(button,0,40);
                await tick(button,1,80);
                await tick(button,2,350);
            };
            const label=async index=>(await call('Z',Buffer.of(index))).subarray(2).toString();
            const upload=async(wire,txn)=>{
                assert.deepEqual(await call('S',Buffer.concat([txn,wire])),Buffer.of(0));
                assert.equal((await call('C',txn))[4],0);
                await tick();
            };
            const compile=async (count,version)=>{
                panel.count=count;
                await call('m',Buffer.of(count));
                const hardware={info:{...hw.info,firmware:version,
                    connectors:[{id:0,type:2},...Array.from({length:count},(_,i)=>({id:i+1,type:1}))]}};
                const homey=await compileDesign(input,'a',hardware);
                const mac=await desktop.compileDesign(input,'a',hardware);
                assert.deepEqual(homey.wire,mac.wire);
                assert.deepEqual(homey.values,mac.values);
                return homey;
            };
            const changeGroups=async(values,groups)=>{
                for(const [index,device] of devices.entries()){
                    const {id}=values.find(value=>value.source===pages.mediaGroupSource(device.status));
                    const identifier=id<=255?Buffer.of(id):Buffer.of(0,id&255,id>>>8);
                    const value=Buffer.from(groups[index]?'1:'+groups[index]:'0');
                    await call('V',Buffer.concat([identifier,Buffer.of(value.length),value]));
                }
                await tick();
            };
            const palette=['a6422f','287045','794078','8b6419','97345c'];
            const backgrounds=async expected=>{
                // Resolve the actual main-screen scene, including the group background and its label.
                const count=(await call('q'))[0];
                const painted=[];
                for(let i=0;i<count;i++){
                    const object=await call('N',Buffer.of(i));
                    if(object[0]===240)painted.push(object.subarray(5,8).toString('hex'));
                }
                assert.deepEqual(painted,expected);
            };
            const groups=[1,2,3,4,5,0,1,2,3,4,5,0];
            const original=await compile(3,'0.3.328');
            await upload(original.wire,token);
            await changeGroups(original.values,groups);
            await backgrounds([]);

            const compact=await compile(3,'0.3.329');
            const oldRecord=Buffer.from(compact.wire);
            const listRecord=(wire)=>{
                for(let offset=1;offset+7<wire.length;offset+=7+wire.readUInt32LE(offset+3))
                    if(wire[offset]===15)return offset+7;
                throw Error('Missing device list');
            };
            oldRecord.writeUInt16LE(devices.length+2,listRecord(oldRecord)+12);
            const badToken=Buffer.of(2,0,0,0);
            assert.deepEqual(await call('S',Buffer.concat([badToken,oldRecord])),Buffer.of(0));
            assert.notEqual((await call('C',badToken))[4],0);
            await upload(compact.wire,Buffer.of(3,0,0,0));
            assert.equal(await label(1),'1 / 3');
            await changeGroups(compact.values,groups);
            await backgrounds([palette[0],palette[0],palette[1],palette[1]]);
            await tap(4);
            assert.deepEqual(await call('j'),Buffer.of(1,4,29,6,0));
            assert.equal(await label(0),'Speler 6');
            await tap(8);
            await tap(2);
            await backgrounds([palette[2],palette[2],palette[3],palette[3]]);
            await tap(2);
            await backgrounds([palette[4],palette[4]]);
            await changeGroups(compact.values,[1,2,3,4,1,2,3,4,1,2,3,4]);
            assert.equal(await label(1),'3 / 4');
            await tap(2);
            assert.equal(await label(1),'4 / 4');
            await backgrounds(Array(3).fill(palette[3]));
            await changeGroups(compact.values,[]);
            assert.equal(await label(1),'3 / 3');
            await backgrounds([]);
            await tap(3);
            assert.deepEqual(await call('j'),Buffer.of(1,3,29,8,0));
            await tap(8);
            await changeGroups(compact.values,[1,2,1,2,1,2,1,2,1,2,2,0]);
            await backgrounds(Array(4).fill(palette[1]));
            await tap(1);
            await backgrounds([palette[0],palette[1],palette[1]]);
            await tap(1);
            await backgrounds(Array(4).fill(palette[0]));

            const expanded=await compile(5,'0.3.329');
            await upload(expanded.wire,Buffer.of(4,0,0,0));
            await changeGroups(expanded.values,Array(12).fill(1));
            assert.equal(await label(1),'1 / 2');
            await backgrounds(Array(8).fill(palette[0]));
            await tap(10);
            assert.deepEqual(await call('j'),Buffer.of(1,10,29,7,0));
            await tap(12);
            await tap(2);
            await backgrounds(Array(4).fill(palette[0]));

            const one=await compile(1,'0.3.329');
            await upload(one.wire,Buffer.of(5,0,0,0));
            await changeGroups(one.values,groups);
            assert.equal(await label(1),'1 / 12');
            await tap(2);
            await backgrounds([palette[0]]);
            await tap(3);
            assert.deepEqual(await call('j'),Buffer.of(1,3,29,6,0));
            console.log('Audio overview: live regrouping, five colors, input identity, overflow, old layouts and one/four/eight keys confirmed.');
            return;
        }
        if (process.argv.includes('--media-groups')) {
            const DevicePages=require('../../homey-app/settings/device-pages');
            const status='player|speaker_playing',title='player|speaker_track',artist='player|speaker_artist',volume='player|volume_set';
            const state={version:1,screens:[],modules:[],pageTemplates:[{id:'media',kind:'media',name:'Audio'}],
                panels:[{id:'a',name:'Panel',count:3,pages:[
                    {id:'audio',templateId:'media',name:'Audio',enabled:true,screen:null,modules:[],returnPage:'home',
                        devices:[{id:status,name:'Bluesound woonkamer',status,title,artist,level:volume,playingStatus:true,icon:'speaker',playback:true,
                            actions:['toggle|player|speaker_playing',null,'toggle|player|previous','toggle|player|next',null,'adjust|player|volume_set|-5','adjust|player|volume_set|5'],
                            favorites:[{id:'preset',name:'Radio'}],groups:[{id:'p1',name:'Kitchen'},{id:'p2',name:'Bedroom'}]}]},
                    {id:'home',name:'Home',enabled:true,screen:null,modules:[]},
                ]}]};
            const info={...hw.info,connectors:[...hw.info.connectors,{id:2,type:1},{id:3,type:1}]};
            const before=await compileDesign(state,'a',{info:{...info,firmware:'0.3.178'}});
            assert(!before.values.some(value=>value.source===DevicePages.mediaGroupSource(status)));
            const hardware={info:{...info,firmware:'0.3.194'}};
            const {wire,values}=await compileDesign(state,'a',hardware);
            const desktop=require('../../standalone-studio/vendor/studio/lib/native/CompileDesign');
            const compiled=await desktop.compileDesign(state,'a',hardware);
            assert.deepEqual(compiled.wire,wire);
            assert.deepEqual(compiled.values,values);
            const token=Buffer.of(1,0,0,0);
            assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
            assert.equal((await call('C',token))[4],0);
            {
                let now=100;
                async function press(button,edge,delay){
                    const packet=Buffer.of(button,edge,0,0,0,0);
                    packet.writeUInt32LE(now+=delay,2);
                    await call('E',packet);
                }
                async function tap(button){
                    await press(button,0,20);
                    await press(button,1,80);
                    await press(button,2,350);
                }
                await press(1,2,1);
                const groupId=values.find(value=>value.source===DevicePages.mediaGroupSource(status)).id;
                const readGroup=async index=>(await call('Z',Buffer.of(index)));
                const setGroup=async value=>call('V',Buffer.of(groupId,value.length,...Buffer.from(value)));
                const overviewBadge=6+DevicePages.mediaOverviewCardLabel('Bluesound woonkamer').lines.length;
                assert.deepEqual(await readGroup(overviewBadge),Buffer.of(0,groupId));
                await setGroup('10:12');
                assert.deepEqual(await readGroup(overviewBadge),Buffer.of(1,groupId,49,50));
                const {icons}=require('../../homey-app/lib/native/catalog.json');
                const mediaStyle=DevicePages.templateStyle({kind:'media'});
                const rgb=hex=>Buffer.from(hex.slice(1),'hex');
                const overviewObject=index=>call('U',Buffer.of(3,0,index));
                assert.deepEqual(await overviewObject(0),Buffer.of(2,icons.indexOf('speaker'),...rgb(DevicePages.mediaOverviewButtonFace('speaker',false,mediaStyle).color),3,5,21,21,7,21));
                for(const [line,y] of [[1,28],[2,52]]){
                    const label=await overviewObject(line);
                    assert.equal(label[0],1);
                    assert.deepEqual(label.subarray(2),Buffer.of(...rgb(mediaStyle.text),3,y,24,25,4,152));
                }
                await tap(3);
                assert.deepEqual(await readGroup(11),Buffer.of(1,groupId,49,50));
                await setGroup('00');
                assert.deepEqual(await readGroup(11),Buffer.of(0,groupId));
                const statusId=values.find(value=>value.source===status).id;
                const buttonIcon=async()=>(await call('U',Buffer.of(3)))[1];
                const setPlayback=async text=>call('V',Buffer.concat([Buffer.of(statusId,Buffer.byteLength(text)),Buffer.from(text)]));
                const mediaFace=async (button,symbol,expectedColor=symbol==='back'?mediaStyle.back:mediaStyle.accent)=>{
                    const color=rgb(expectedColor);
                    assert.deepEqual(await call('U',Buffer.of(button,1)),
                        Buffer.of(2,icons.indexOf(symbol),...color,1,0,80,60));
                };
                for(const [button,symbol,color] of [[3,'play'],[4,'heart','#FF0000'],[5,'skip-back','#00FF00'],
                    [6,'skip-next','#00FF00'],[7,'audio-link'],[8,'back']]){
                    await mediaFace(button,symbol,color);
                }
                for(const [source,object] of [[title,2],[artist,3]]){
                    const longLabel=source===title?'W'.repeat(192):'Één naam met veel woorden en voldoende lang om de tweede audioregel te laten bewegen';
                    const bytes=Buffer.from(longLabel);
                    const field=values.find(value=>value.source===source).id;
                    assert.deepEqual(await call('V',Buffer.concat([Buffer.of(field,bytes.length),bytes])),Buffer.of(field,0));
                    assert.equal((await call('Z',Buffer.of(object))).subarray(2).toString(),longLabel);
                }
                await setPlayback('Playing');
                await mediaFace(3,'pause');
                await tap(3);
                assert.deepEqual(await call('J',Buffer.of(1)),Buffer.of(193,83,2));
                await setPlayback('Paused');
                assert.equal(await buttonIcon(),icons.indexOf('play'));
                const volumeId=values.find(value=>value.source===volume).id;
                const setVolume=async text=>call('V',Buffer.of(volumeId,text.length,...Buffer.from(text)));
                const readVolume=async()=>(await call('Z',Buffer.of(5))).subarray(2).toString();
                await setVolume('40%');
                assert.equal(await readVolume(),'40%');
                for(const button of [2,2,1]){
                    await press(button,0,20);
                    await press(button,1,80);
                    assert.equal(await readVolume(),'40%');
                    assert.deepEqual(await call('J',Buffer.of(1)),Buffer.of(193,80+button,28));
                }
                await setVolume('45%');
                await setVolume('50%');
                assert.equal(await readVolume(),'50%');
                await press(1,2,20000);
                assert.equal(await readVolume(),'50%');
                assert.equal((await call('U',Buffer.of(7)))[1],icons.indexOf('audio-link'));
                await tap(7);
                assert.deepEqual(await call('J',Buffer.of(1)),Buffer.of(193,87,30));
                await mediaFace(3,'audio-link');
                await mediaFace(8,'back');
                const id=values.find(value=>value.source===DevicePages.mediaGroupSource(status)).id;
                assert.deepEqual(await setGroup('10:12'),Buffer.of(id,0));
                const read=async index=>(await call('Z',Buffer.of(index))).subarray(2).toString();
                assert.equal(await read(2),'Kitchen');
                assert.equal(await read(3),'Grouped');
                await tap(3);
                assert.deepEqual(await call('J',Buffer.of(1)),Buffer.of(193,83,192));
                await tap(2);
                assert.equal(await read(2),'Bedroom');
                assert.equal(await read(3),'Unlinked');
                await tap(3);
                assert.deepEqual(await call('J',Buffer.of(1)),Buffer.of(193,83,33));
                await tap(8);
                await tap(4);
                assert.equal(await read(2),'Radio');
                await mediaFace(3,'play');
                await mediaFace(8,'back');
            }
            console.log('Media rooms: Homey and Desktop layouts, overview and detail badges, join/leave and favorites confirmed.');
            return;
        }
        if (process.argv.includes('--weather-page')) {
            const Weather = require('../../homey-app/settings/weather-templates');
            const OpenMeteo = require('../../homey-app/lib/OpenMeteo');
            const place = OpenMeteo.location({name:'Test',latitude:52.29,longitude:6.15,timeZone:'Europe/Amsterdam'});
            const forecast = Weather.pageSource(Weather.sources({devices:[{id:place.id,name:place.name,
                driverId:'open-meteo:forecast',capabilities:OpenMeteo.capabilities(null,place,Date.now())} ]})[0]);
            const radar = {id:'studio-buienradar-gps:test',name:'Test',driverId:'buienradar-gps:forecast',capabilities:[]};
            const state = {version:1,screens:[],modules:[{id:'back-key',name:'Back keys',actions:['back','none']}],pageTemplates:[{
                id:'weather',name:'Weather',kind:'weather',today:'today-horizon',forecast,radar,
            },{id:'fixed',name:'Fixed',kind:'fixed',screen:null,modules:[]}],panels:[{id:'a',name:'Test',count:2,startPageId:'weather-page',pages:[
                {id:'first',name:'First',enabled:true,screen:null,modules:[],templateId:'fixed',navigation:{3:{page:'weather-page',gesture:'click'}}},
                {id:'weather-page',name:'Weather',enabled:true,screen:null,modules:[],templateId:'weather'},
                {id:'second',name:'Second',enabled:true,screen:null,modules:['back-key'],navigation:{4:{page:'weather-page',gesture:'click'}}},
            ]}]};
            // The host runs current firmware, with subordinate weather views above the page origin.
            const {wire} = await compileDesign(state,'a',{info:{...hw.info,firmware:'0.3.212',
                connectors:[...hw.info.connectors,{id:2,type:1}]}});
            const token = Buffer.of(1,0,0,0);
            assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
            assert.equal((await call('C',token))[4],0);
            let time = 100;
            const press = async (button,edge,after) => {
                const packet = Buffer.of(button,edge,0,0,0,0);
                packet.writeUInt32LE(time+=after,2);
                await call('E',packet);
            };
            const tap = async button => {
                await press(button,0,20);
                await press(button,1,80);
                await press(button,2,350);
            };
            const text = async index => (await call('Z',Buffer.of(index))).subarray(2).toString();
            const currentPage = async () => (await call('P'))[0];
            await press(1,2,1);
            assert.equal(await currentPage(),2);
            assert.equal(await text(1),'Today');
            await tap(4);
            assert.equal(await text(0),'Next 5 days');
            await tap(5);
            assert.match(await text(0),/Buienradar GPS/);
            await tap(6);
            assert.equal(await text(1),'Today');
            for (const key of [1,2]) {
                await tap(key);
                assert.equal(await currentPage(),2);
            }
            await call('P',Buffer.of(1));
            for (const key of [1,2]) {
                await tap(key);
                assert.equal(await currentPage(),1);
            }
            for (const [origin,button] of [[1,3],[3,4]]) {
                await call('P',Buffer.of(origin));
                await tap(button);
                assert.equal(await currentPage(),2);
                await tap(4);
                await tap(5);
                await tap(6);
                assert.equal(await currentPage(),2);
                assert.equal(await text(1),'Today');
                await tap(6);
                assert.equal(await currentPage(),origin);
            }
            await call('P',Buffer.of(1));
            await call('P',Buffer.of(3));
            await tap(3);
            assert.equal(await currentPage(),1);
            console.log('Weather views, inactive side keys, Back to either source and assignable Back confirmed.');
            return;
        }
        if (process.argv.includes('--lamp-hold')) {
            const DevicePages = require('../../homey-app/settings/device-pages');
            const state = {version:1,screens:[],modules:[],pageTemplates:[],panels:[{
                id:'a',name:'Test',count:2,pages:[{id:'lights',name:'Lights',enabled:true,screen:null,modules:[],
                    templateId:'lamps',returnPage:'home'},{id:'home',name:'Home',enabled:true,screen:null,modules:[]}],
            }]};
            const [page] = state.panels[0].pages;
            const template = {id:'lamps',name:'Lights',kind:'lamp',overview:'status',controls:DevicePages.defaultLampControls,
                fields:DevicePages.defaultLampFields};
            state.pageTemplates.push(template);
            page.devices = DevicePages.lampDevices(template,[{id:'d',name:'Dimmer',status:'d|onoff',level:'d|dim',actions:['toggle|d|onoff',null,null]}]);
            let time = 100;
            const zeros = Buffer.alloc(3);
            const event = (button, kind) => Buffer.of(193,80 + button,kind);
            const readEvent = () => call('J',Buffer.of(1));
            async function press(button, edge, after) {
                time += after;
                const packet = Buffer.of(button, edge, 0, 0, 0, 0);
                packet.writeUInt32LE(time,2);
                return call('E',packet);
            }
            async function tap(button) {
                await press(button,0,20);
                await press(button,1,90);
                return press(button,2,350);
            }
            for (const build of [173,174]) {
                const {wire,values} = await compileDesign(state,'a',{info:{...hw.info,firmware:'0.3.'+build,
                    connectors:[...hw.info.connectors,{id:2,type:1}]}});
                const token = Buffer.alloc(4);
                token.writeUInt32LE(build);
                assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
                assert.equal((await call('C',token))[4],0);
                assert.equal((await call('P'))[0],1);
                await press(1,2,10); // Process configuration before sending input.
                const {icons}=require('../../homey-app/lib/native/catalog.json');
                const look=DevicePages.templateStyle(template);
                const id=values.find(value=>value.source==='d|onoff').id;
                for(const [state,icon,color] of [['Off','bulb',look.off],['On','bulb-on',look.on],['Off','bulb',look.off]]){
                    const text=Buffer.from(state);
                    assert.deepEqual(await call('V',Buffer.concat([Buffer.of(id,text.length),text])),Buffer.of(id,0));
                    assert.deepEqual(await call('U',Buffer.of(3,0,0)),
                        Buffer.of(2,icons.indexOf(icon),...Buffer.from(color.slice(1),'hex'),2,2,34,34,5,34));
                }
                const label=await call('U',Buffer.of(3,0,1));
                assert.equal(label[0],1);
                assert.deepEqual(label.subarray(5),Buffer.of(2,36,40,30,4,152));
                await tap(3); // Open the first lamp.
                assert.match((await call('Z',Buffer.of(2))).subarray(2).toString(),/Dimmer/i);
                await press(2,0,20);
                assert.deepEqual(await readEvent(),event(2,10));
                await press(2,2,1500);
                await press(2,1,20);
                assert.deepEqual(await readEvent(),zeros); // Holding On/Off sends just the initial action.
                await tap(4); // Choose Dim.
                for (const [index,symbol] of [[7,'−'],[8,'+']]) {
                    assert.equal((await call('Z',Buffer.of(index))).subarray(2).toString(),symbol);
                    assert.deepEqual((await call('N',Buffer.of(index))).subarray(2,5),Buffer.of(97,44,42));
                }
                await tap(2);
                assert.deepEqual(await readEvent(),event(2,12));
                await press(1,0,20);
                assert.deepEqual(await readEvent(),event(1,11));
                await press(1,2,999);
                assert.deepEqual(await readEvent(),zeros);
                await press(1,2,1);
                assert.deepEqual(await readEvent(),build===174?event(1,20):zeros);
                await press(1,2,499);
                assert.deepEqual(await readEvent(),zeros);
                await press(1,2,1);
                assert.deepEqual(await readEvent(),build===174?event(1,20):zeros);
                await press(1,1,10);
                await press(1,2,1000);
                assert.deepEqual(await readEvent(),zeros); // No extra tap or repeat after release.
            }
            // Exercise the real compiled key map, unsupported roles and the physical Back key.
            for(const edition of ['homey-app','standalone-studio/vendor/studio']){
                const compile=require(`../../${edition}/lib/native/CompileDesign`).compileDesign;
                for(const count of [1,2,3]){
                    state.panels[0].count=count;
                    const connectors=[{id:0,type:2},...Array.from({length:count},(_,i)=>({id:i+1,type:1}))];
                    template.lampLayout={slots:['dim','hue','on',null,'tint'],start:'last'};
                    await assert.rejects(compile(state,'a',{info:{...hw.info,connectors,firmware:'0.3.349'}}),/0.3.353/);
                    const {wire}=await compile(state,'a',{info:{...hw.info,connectors,firmware:'0.3.353'}});
                    const token=Buffer.of(count,edition.length,1,1);
                    assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
                    assert.equal((await call('C',token))[4],0);
                    await press(1,2,10);
                    await tap(3);
                    await tap(2);
                    assert.equal((await call('j'))[2],12);
                    if(count>1){
                        await tap(4);
                        assert.deepEqual(await call('j'),Buffer.alloc(5));
                        await tap(5);
                        assert.equal((await call('j'))[2],19);
                        await tap(2+2*count);
                        await tap(3);
                        await tap(2);
                        assert.equal((await call('j'))[2],10);
                    }
                    page.devices[0].scenes=['Reading','Evening'].map((name,i)=>({name,id:'mood:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee'+i}));
                    template.lampLayout={slots:['scenes','dim','on',null,null],start:'scenes'};
                    await assert.rejects(compile(state,'a',{info:{...hw.info,connectors,firmware:'0.3.353'}}),/0.3.354/);
                    const sceneDesign=await compile(state,'a',{info:{...hw.info,connectors,firmware:'0.3.354'}});
                    const sceneToken=Buffer.of(count,edition.length,2,1);
                    assert.equal((await call('S',Buffer.concat([sceneToken,sceneDesign.wire])))[0],0);
                    assert.equal((await call('C',sceneToken))[4],0);
                    await press(1,2,10);
                    await tap(3);
                    await tap(2);
                    assert.deepEqual(await call('j'),Buffer.alloc(5));
                    await tap(3);
                    assert.equal((await call('j'))[2],65);
                    await tap(2+2*count);
                    delete page.devices[0].scenes;
                    const old=page.devices[0];
                    const status='studio-light-room:living|onoff';
                    page.devices[0]={...old,id:status,status,power:'toggle|'+status};
                    for(const custom of [true,false]){
                        const layout=template.lampLayout;
                        if(!custom)delete template.lampLayout;
                        const live=await compile(state,'a',{sceneController:'Home Assistant',info:{...hw.info,connectors,firmware:'0.3.354'}});
                        const version=Buffer.of(count,edition.length,3,custom?1:2);
                        assert.equal((await call('S',Buffer.concat([version,live.wire])))[0],0);
                        assert.equal((await call('C',version))[4],0);
                        await press(1,2,10);
                        await tap(3);
                        assert.equal((await call('j'))[2],228);
                        const header=Buffer.concat([version,Buffer.alloc(8,4),Buffer.of(255,1,0,0,6,0,0,0,2)]);
                        assert.equal((await call('@',Buffer.concat([header,Buffer.of(1,65,0)])))[0],1);
                        header[18]=3;
                        header[4]=2;
                        assert.equal((await call('@',Buffer.concat([header,Buffer.of(1,66,0)])))[0],0);
                        header[4]=4;
                        assert.equal((await call('@',Buffer.concat([header,Buffer.of(1,66,0)])))[0],1);
                        if(!custom){
                            if(count===1){
                                await press(3,0,20);await press(3,2,1100);await press(3,1,90);await press(3,2,400);
                            }else await tap(4);
                        }
                        await tap(2);
                        assert.deepEqual(await call('j'),Buffer.alloc(5));
                        await tap(3);
                        assert.equal((await call('j'))[2],65);
                        template.lampLayout=layout;
                    }
                    page.devices[0]=old;
                }
            }
            console.log('Lamp: short press, hold threshold, repeat, release and legacy design all verified.');
            return;
        }
        if (process.argv.includes('--start-page')) {
            const deploy = async (wire, revision) => {
                const token = Buffer.alloc(4);
                token.writeUInt32LE(revision);
                assert.equal((await call('S',Buffer.concat([token,wire])))[0],0);
                return (await call('C',token))[4];
            };
            for (const edition of ['homey-app','standalone-studio/vendor/studio']) {
                const {compileDesign:compile}=require(`../../${edition}/lib/native/CompileDesign`);
                const selected = structuredClone(cfg);
                selected.panels[0].startPageId = 'p2';
                await assert.rejects(compile(selected,'a',{info:{...hw.info,firmware:'0.3.169'}}),/0.3.170/);
                const hardware = {info:{...hw.info,firmware:'0.3.170'}};
                const startup = await compile(selected,'a',hardware);
                await call('P',Buffer.of(1));
                assert.equal(await deploy(startup.wire,101),0);
                assert.deepEqual(await call('P'),Buffer.of(2));
                await call('P',Buffer.of(1));
                const retry = Buffer.alloc(4);
                retry.writeUInt32LE(101);
                assert.equal((await call('C',retry))[4],0);
                assert.deepEqual(await call('P'),Buffer.of(1));
                assert.deepEqual(await call('W'),Buffer.of(2));
                const invalid = Buffer.from(startup.wire);
                const section = Buffer.from([17,0,0,1,0,0,0,2]);
                const offset = invalid.indexOf(section);
                assert(offset > 0);
                invalid[offset+7] = 3;
                await call('P',Buffer.of(1));
                assert.notEqual(await deploy(invalid,102),0);
                assert.deepEqual(await call('P'),Buffer.of(1));
                assert.deepEqual(await call('W'),Buffer.of(2));
                delete selected.panels[0].startPageId;
                const fallback = await compile(selected,'a',hardware);
                assert.deepEqual(startup.wire, Buffer.concat([fallback.wire.subarray(0,offset),section,fallback.wire.subarray(offset)]));
                const delta = prepareDesign(fallback.wire,{token:'65000000',sections:prepareDesign(startup.wire).sections},'65000000');
                assert.equal(delta.payload[0],2);
                assert.equal(await deploy(delta.payload,103),0);
                assert.deepEqual(await call('P'),Buffer.of(1));
                await call('P',Buffer.of(2));
                assert.deepEqual(await call('W'),Buffer.of(1));
                console.log(`${edition}: startpagina na deploy en opstarten, herhaalde bevestiging, afgekeurde deploy en fallback geverifieerd.`);
            }
            return;
        }
        await assert.rejects(compileDesign(cfg,'a',{info:{...hw.info,firmware:'0.3.66'}}),/0.3.67/);
        await assert.rejects(compileDesign(cfg,'a',{info:{...hw.info,firmware:'0.3.67'}}),/0.3.68/);
        await assert.rejects(compileDesign(cfg,'a',{info:{...hw.info,firmware:'0.3.70'}}),/0.3.71/);
        const design = await compileDesign(cfg,'a',hw);
        assert.equal(design.values.length,2);
        const reading = design.values.find(value => value.measurement);
        assert.equal(reading.source,'sensor|measure_temperature');
        assert.equal(design.switches.length,2);
        const id = 'a1b2c3', root = `buttonplus/${id}/core/`;
        const requests = {
            'design/commit':['C','design/ack'], 'design/get':['G','design/state'], 'values/set':['V','values/ack'],
        };
        let lostCommitReply = false;
        const transfers = [];
        // Exercise the current PanelClient transport contract against the C placement entry points.
        const client = new PanelClient({
            async uploadBulk(panelId, kind, buffers, progress) {
                assert.equal(panelId, id);
                assert.equal(kind, 'design');
                const body = Buffer.concat(buffers);
                transfers.push(['bulk', body.subarray(4)]);
                progress(body.length, body.length);
                assert.equal((await call('s', body))[0], 0);
                return {receiveMs: 1};
            },
            async publishBinary(topic, bytes) {
                assert(topic.startsWith(root));
                const route = topic.slice(root.length);
                assert(requests[route], `Unexpected panel command: ${route}`);
                const [operation, reply] = requests[route];
                const response = await call(operation, bytes);
                transfers.push([route, response]);
                if (lostCommitReply && route === 'design/commit') {
                    lostCommitReply = false;
                    return;
                }
                client.receive(root + reply, response, false);
            },
            replyTimeout: () => 500,
        });
        const progressUpdates = [];
        const initial = await client.deploy(id,design.wire,design.wire.length,progress=>progressUpdates.push(progress));
        assert.deepEqual(progressUpdates[0],{stage:'sending',sent:0,total:design.wire.length});
        assert(progressUpdates.slice(1).some(entry=>entry.stage==='sending'&&entry.sent>0));
        assert.deepEqual(progressUpdates.at(-1),{stage:'confirming',sent:design.wire.length,total:design.wire.length});
        await call('P',Buffer.from([2]));
        await client.value(id,design.values[0].id,'21,6 °C');
        assert.deepEqual([...(await call('D'))],[2,1,1,2]);
        const button = Buffer.from([3]);
        for (const [value, color] of [['20,0 °C',[0,0,255]],['22,0 °C',[128,0,128]],['24,0 °C',[255,0,0]]]) {
            await client.value(id,reading.id,value);
            const field = await call('F',button);
            assert.equal(field.subarray(3).toString(),value);
            assert.deepEqual([...field.subarray(0,3)],color);
        }
        const mainRight = await call('A',Buffer.of(0));
        const buttonLeft = await call('A',button);
        assert.equal(mainRight[0],3);
        assert.equal(mainRight[2],126);
        assert.equal(buttonLeft[0],1);
        assert(buttonLeft[1] < 6);
        const staticCenter = await call('T',Buffer.of(2));
        assert.deepEqual([...staticCenter.subarray(0,5)],[2,1,0,255,0]);
        assert(Math.abs(staticCenter[5]+staticCenter[6]-160)<=2);
        assert.deepEqual([...staticCenter.subarray(7)],[2,1,255,0,0]);
        assert.deepEqual([...(await call('I',button))],[1,1,0,0,255,22]);
        const previousState = await call('G');
        const initialToken = Buffer.from(initial, 'hex');
        assert.equal(previousState.readUInt32LE(4), design.wire.length);
        assert.deepEqual(await call('C', initialToken), Buffer.concat([initialToken, Buffer.of(0)]));
        assert.deepEqual(await call('C', initialToken.subarray(0, 3)), Buffer.of(0, 0, 0, 0, 1));
        assert.deepEqual(await call('G'), previousState);

        const interrupted = Buffer.alloc(4);
        interrupted.writeUInt32LE(99);
        assert.equal((await call('s', Buffer.concat([interrupted, design.wire])))[0], 0);
        assert.equal((await call('c', interrupted)).length, 0); // Trial mode does not dispatch the commit.
        assert.deepEqual(await call('G'), previousState);
        await call('X'); // A disconnect invalidates the staged upload.
        assert.deepEqual(await call('C', interrupted), Buffer.concat([interrupted, Buffer.of(1)]));
        assert.deepEqual(await call('G'), previousState);
        assert.deepEqual([...(await call('D'))],[2,1,1,2]);
        const invalid = Buffer.from(design.wire); invalid[0] = 0;
        await assert.rejects(client.deploy(id,invalid),/weigerde/);
        assert.equal((await call('G')).subarray(0,4).toString('hex'),initial);
        const baseline = prepareDesign(design.wire);
        cfg.screens[0].elements[0].x = 13;
        cfg.screens[0].elements[0].textAlign = 'center';
        cfg.screens[0].elements[2].textAlign = 'right';
        cfg.screens[0].elements[2].underline = false;
        cfg.modules[0].buttonLayouts[0].objects[0].textAlign = 'right';
        cfg.palette.find(color=>color.id==='bright-red').color='#00FF00';
        const next = await compileDesign(cfg,'a',hw,design.values);
        const delta = prepareDesign(next.wire,{sections:baseline.sections,token:initial},initial);
        assert.equal(delta.payload[0],2);
        assert(delta.payload.length < next.wire.length / 2);
        for (const payload of [next.wire, delta.payload]) {
            const failedToken = Buffer.from('03010000', 'hex');
            assert.equal((await call('s', Buffer.concat([failedToken, payload])))[0], 0);
            await call('z');
            assert.deepEqual(await call('C', failedToken), Buffer.concat([failedToken, Buffer.of(2)]));
            assert.deepEqual(await call('G'), previousState);
            await call('R');
            assert.deepEqual(await call('G'), previousState);
        }
        await call('P', Buffer.of(2));
        transfers.length = 0;
        lostCommitReply = true;
        const replacement = await client.deploy(id, delta.payload, next.wire.length);
        assert.deepEqual(transfers.map(([route]) => route), ['bulk', 'design/commit', 'design/get']);
        assert.deepEqual(transfers[0][1], delta.payload);
        assert.equal(transfers[1][1][4], 0);
        assert.notEqual(replacement,initial);
        const mainCenter = await call('A',Buffer.of(0));
        const buttonRight = await call('A',button);
        assert.equal(mainCenter[0],2);
        assert(mainCenter[1]<mainRight[1] && Math.abs(mainCenter[1]+mainCenter[2]-128)<=2);
        assert.equal(buttonRight[0],3);
        assert(buttonRight[1]>buttonLeft[1]);
        assert.equal(buttonRight[2],98);
        const staticRight = await call('T',Buffer.of(2));
        assert.deepEqual([...staticRight.subarray(0,5)],[3,0,0,255,0]);
        assert(staticRight[5]>staticCenter[5] && staticRight[6]>=155);
        const recolored = await call('F',button);
        assert.equal(recolored.subarray(3).toString(),'24,0 °C');
        assert.deepEqual([...recolored.subarray(0,3)],[0,255,0]);
        assert.deepEqual(await call('P'), Buffer.of(1)); // Activating a design selects its home page.
        await call('P', Buffer.of(2));
        assert.deepEqual([...(await call('D'))],[2,1,1,2]);
        await call('B',Buffer.from([37]));
        await call('R');
        assert.equal((await call('G')).subarray(0,4).toString('hex'),replacement);
        assert.deepEqual(await call('P'), Buffer.of(1)); // A restart selects the design's home page.
        await call('P', Buffer.of(2));
        assert.deepEqual(await call('B'), Buffer.of(37));
        assert.deepEqual([...(await call('D'))],[2,1,1,2]);
        // A recoverable editor archive and its executable design commit as one revision.
        const Archive=require('../../homey-app/lib/native/ConfigurationArchive');
        const envelope=Archive.create(cfg,'a',{controller:{kind:'homey',id:'host-test',broker:{url:'mqtt://192.0.2.1',port:49877}},bindings:{values:next.values,switches:next.switches,pageCount:next.pageCount}});
        const source=Archive.encode(envelope,1,replacement);
        const archived=Archive.append(next.wire,source),owner=Buffer.alloc(4);owner.writeUInt32LE(200);
        assert.equal((await call('S',Buffer.concat([owner,archived])))[0],0);
        const competitor=Buffer.alloc(4);competitor.writeUInt32LE(201);
        assert.notEqual((await call('S',Buffer.concat([competitor,archived])))[0],0);
        assert.equal((await call('C',owner))[4],0);
        assert.deepEqual(await call('Q'),source);
        const readback = Buffer.of(0, 1, 2, 3, 4, 0, 0, 0, 0);
        const archiveReply = await call('g', readback);
        assert.deepEqual(archiveReply.subarray(0, 9), readback);
        assert.equal(archiveReply.readUInt32LE(9), source.length);
        assert.deepEqual(archiveReply.subarray(13), source);
        readback.writeUInt32LE(1, 5);
        assert.deepEqual((await call('g', readback)).subarray(13), source.subarray(1));
        await call('X');
        assert.equal((await call('g', readback)).length, 0);
        const current=(await call('G')).subarray(0,4).toString('hex');
        const stale=Archive.append(next.wire,Archive.encode(envelope,2,replacement));
        assert.equal((await call('S',Buffer.concat([competitor,stale])))[0],0);
        assert.deepEqual(await call('C',competitor), Buffer.concat([competitor, Buffer.of(2)]));
        assert.equal((await call('G')).subarray(0,4).toString('hex'),current);
        // An old client cannot silently remove the only recoverable source copy.
        assert.equal((await call('S',Buffer.concat([competitor,next.wire])))[0],0);
        assert.notEqual((await call('C',competitor))[4],0);
        await call('R');assert.deepEqual(await call('Q'),source);
        assert.equal(Archive.decode(await call('Q')).revision,1);

        // The optional display pulse shares the 600ms lifetime, including toggle buttons.
        cfg.modules[0].ledColors=[{pulse:true,pulseScreen:true,pulseColor:'bright-yellow'},{}];
        await assert.rejects(compileDesign(cfg,'a',{info:{...hw.info,firmware:'0.3.118'}}),/0.3.119/);
        const pulsed=await compileDesign(cfg,'a',{info:{...hw.info,firmware:'0.3.119'}});
        const pulseArchive=Archive.append(pulsed.wire,Archive.encode(Archive.create(cfg,'a',{controller:{kind:'homey'},bindings:{values:pulsed.values,switches:pulsed.switches,pageCount:pulsed.pageCount}}),2,current));
        const pulseToken=Buffer.alloc(4);pulseToken.writeUInt32LE(203);
        assert.equal((await call('S',Buffer.concat([pulseToken,pulseArchive])))[0],0);
        assert.equal((await call('C',pulseToken))[4],0);await call('P',Buffer.of(1));
        const color=ColorPalette.resolve(cfg,'bright-yellow').slice(1).match(/../g).map(x=>parseInt(x,16));
        const edge=async(button,kind,time)=>{const bytes=Buffer.alloc(6);bytes[0]=button;bytes[1]=kind;bytes.writeUInt32LE(time,2);return [...await call('H',bytes)];};
        assert.equal((await edge(3,2,900))[0],0);
        assert.deepEqual(await edge(3,0,1000),[1,...color,...color]);
        assert.equal((await edge(4,2,1001))[0],0); // Other button stays unchanged.
        assert.equal((await edge(3,1,1030))[0],1);
        assert.equal((await edge(3,2,1599))[0],1);
        assert.equal((await edge(3,2,1600))[0],0);
        assert.equal((await edge(3,2,1601))[0],0);
        console.log('Studio-compiler en PanelClient → firmwarecode: ontwerp met SVG, live meetwaarde op het hoofdscherm en een vrije knop met kleurenschaal, tekstuitlijning, onderbroken en ongeldige upload, actieve pagina, delta zonder nieuwe afbeeldingsupload en terugladen geslaagd.');
    } finally {
        firmware?.stdin.end();
        if (firmware && firmware.exitCode === null) await once(firmware,'exit');
        fs.rmSync(dir,{force:true,recursive:true});
    }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
