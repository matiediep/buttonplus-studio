const STUDIO_URL = '/buttonplus_studio_assets/index.html';
class ButtonPlusNativeStudio extends HTMLElement {
  set hass(hass) { this._hass=hass; }
  connectedCallback() {
    if(!this.frame){
      const shadow=this.attachShadow({mode:'open'});
      const style=document.createElement('style');
      style.textContent=':host{display:flex;min-height:100%;height:100dvh;flex-direction:column}iframe{border:0;flex:1;width:100%;min-height:0}';
      const frame=document.createElement('iframe');
      frame.title='Button+ Studio';
      frame.src=STUDIO_URL;
      shadow.append(style,frame);
      this.frame=frame;
    }
    this.read=(event)=>{
      if(event.origin!==location.origin||event.source!==this.frame.contentWindow||event.data?.channel!=='buttonplus-native-request')return;
      const {id,method,route,body}=event.data;
      if(!Number.isSafeInteger(id)||!this._hass)return;
      const reply=value=>event.source.postMessage({channel:'buttonplus-native-response',id,...value},location.origin);
      if(method==='GET'&&route==='/desktop/quick-start-languages'){
        const result=[this._hass.locale?.language,this._hass.language].filter(language=>typeof language==='string');
        reply({result});
        return;
      }
      this._hass.callWS({type:'buttonplus_studio/request',method,route,body:body??{}}).then(result=>reply({result}),error=>reply({error:error?.message||'De Studio-aanvraag is mislukt.'}));
    };
    window.addEventListener('message',this.read);
  }
  disconnectedCallback(){window.removeEventListener('message',this.read);}
}
if(!customElements.get('buttonplus-native-studio'))customElements.define('buttonplus-native-studio',ButtonPlusNativeStudio);
