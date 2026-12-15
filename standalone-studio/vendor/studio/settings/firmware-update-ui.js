/* global api, esc, studioT, toast, refreshPanelMetadata, configurationCard, configurationPanel, state, panelId */
'use strict';

function firmwareTransportLabel() {
  return studioT("Studio verstuurt het pakket via de beveiligde paneelverbinding.");
}

function firmwareNetworkAvailable(live) {
  const build = Number(/^0\.3\.(\d+)$/.exec(live?.firmware || '')?.[1] || 0);
  return Boolean(live && !live.missing && live.available !== false && build >= 138);
}

function firmwareNetworkBackupControls() {
  return `<p>${studioT("Bewaar vóór de netwerkupdate desgewenst je Studio-ontwerpen en instellingen. Voor een volledige paneelback-up heb je Studio Desktop en een USB-kabel nodig.")}</p>
    <div class="backup-actions"><button type="button" data-action="export-designs">${studioT("Studio-reservekopie opslaan")}</button></div>`;
}

function firmwareRecoveryHelp() {
  return `<button type="button" data-firmware-recovery aria-controls="firmware-recovery-help" aria-expanded="false">${studioT("Firmware herstellen")}</button>
    <div id="firmware-recovery-help" hidden>
      <p>${studioT("Open Studio Desktop → Configuratie → Firmware → Firmware herstellen en sluit het paneel aan met een USB-datakabel.")}</p>
      <ul><li>${studioT("Terug naar de leveranciersversie")}</li><li>${studioT("Button+ Studio installeren via USB")}</li><li>${studioT("USB-paneelback-up terugzetten")}</li></ul>
    </div>`;
}

document.addEventListener('click',event=>{
  const button=event.target.closest('[data-firmware-recovery]');
  if(!button)return;
  const help=document.getElementById('firmware-recovery-help');
  if(!help)return;
  help.hidden=!help.hidden;
  button.setAttribute('aria-expanded',String(!help.hidden));
});

function firmwareUpdateControls(selected) {
  return `<div data-firmware-upgrade-controls data-panel="${esc(selected.id)}">
    ${firmwareNetworkBackupControls()}
    ${selected.peerId?'':`<label class="field"><span>${studioT("Firmwarepakket")}</span>
      <select id="firmware-source">
        <option value="bundled">${studioT("Meegeleverde firmware")}</option>
        <option value="file">${studioT("Eigen firmwarepakket kiezen")}</option>
      </select></label>`}
    <div id="firmware-file-field" ${selected.peerId?'':'hidden'}><label class="field"><span>${studioT("Firmwarepakket")}</span>
      <input type="file" id="firmware-package" accept=".bpf"></label></div>
    <p class="muted" id="firmware-transport">${firmwareTransportLabel()}</p>
    <p class="muted">${studioT("Het scherm kan tijdens de herstart ongeveer een minuut zwart blijven. Laat het paneel aan en houd deze pagina open tot Studio de update bevestigt.")}</p>
    <button type="button" class="primary" data-action="firmware-update-start" data-value="${esc(selected.id)}">${studioT("Bijwerken")}</button>
    <p role="status" id="firmware-progress" data-firmware-upgrade-progress></p>
    <div data-firmware-upgrade-backup hidden><label class="field">
      <span>${studioT("Kies de map met de oorspronkelijke leveranciersback-up van dit paneel.")}</span>
      <input type="file" webkitdirectory>
    </label></div>
  </div>`;
}

async function verifyFirmwareVendorBackup(files) {
  const full = [...files].find(file => file.name === 'flash-full.bin');
  const relative = file => file.webkitRelativePath.slice(0, -file.name.length);
  const related = name => [...files].find(file => file.name === name && full && relative(file) === relative(full));
  const invalid = () => new Error(studioT("De gekozen map bevat geen geldige, oorspronkelijke leveranciersback-up."));
  if (!full || full.size !== 0x1000000) throw invalid();
  const readMetadata = async (name, limit) => {
    const file = related(name);
    if (!file || file.size > limit) throw invalid();
    return file.text();
  };
  let mac, sha256;
  if (related('manifest.json')) {
    let manifest;
    try { manifest = JSON.parse(await readMetadata('manifest.json', 1000000)); }
    catch { throw invalid(); }
    ({mac, backupSha256:sha256} = manifest || {});
    if (['unsupported','backup-only'].includes(manifest?.status)) throw invalid();
  } else {
    mac = (await readMetadata('mac.txt', 1024)).trim();
    sha256 = (await readMetadata('flash-full.bin.sha256', 1024)).trim().split(/\s+/)[0];
  }
  const bytes = new Uint8Array(await full.arrayBuffer());
  // Match the six entries of the supported original vendor partition table.
  const layout = globalThis.firmwareBackupHash(bytes.subarray(0x8000, 0x80c0));
  if (layout !== '894568aabd501d27b061cb698f28e1568e5dc2a2f779dcaa37d0aeb08196296e' ||
      bytes[0] !== 0xe9 || bytes[0x10000] !== 0xe9 || bytes[0x80c0] === 0xaa ||
      typeof mac !== 'string' || !/^(?:[a-f0-9]{2}:){5}[a-f0-9]{2}$/i.test(mac) ||
      globalThis.firmwareBackupHash(bytes) !== sha256) throw invalid();
  return {mac:mac.toLowerCase(),sha256};
}

/** Wait for the existing controller updater to confirm the installed firmware. */
async function waitForFirmwareUpdate(status, read, report) {
  const operationId = status.operationId;
  let failures = 0;
  while (status.status === 'running') {
    const message = {
      sending:"Verstuurd naar paneel · ⟦0⟧%",
      retrying:"Firmwareblok opnieuw versturen · ⟦0⟧%",
      flashing:"Firmware controleren en naar flash schrijven…",
      verifying:"Proefstart controleren…",
      migrating:"Flashindeling aanpassen · het paneel herstart automatisch…"
    }[status.phase] || "Proefstart controleren…";
    report(studioT(message,{0:status.percent}));
    await new Promise(resolve=>setTimeout(resolve,1500));
    try { status = await read(operationId); failures = 0; }
    catch (error) { if (++failures >= 10) throw error; }
  }
  if (status.status !== 'succeeded') throw new Error(status.error || studioT("De firmware-update is mislukt."));
  return studioT("Firmware ⟦0⟧ is actief en bevestigd.",{0:status.result.firmware});
}

/** Start the bundled update through the existing plan, backup and confirmation routes. */
async function installBundledFirmware(id, report, files, expectedVersion) {
  const request = (action, data={}) => api('POST','/studio/firmware/releases',{action,panelId:id,...data});
  report(studioT("Paneel controleren…"));
  let plan = await request('upgrade-plan');
  if (expectedVersion && plan.version !== expectedVersion)
    throw new Error(studioT('De aangeboden versie is gewijzigd. Controleer opnieuw.'));
  if (!plan.available) return {message: plan.installed > Number(plan.version?.split('.').at(-1))
    ? studioT("De actieve paneelfirmware is nieuwer dan het meegeleverde pakket (⟦0⟧).",{0:plan.version})
    : studioT("Dit paneel heeft de meegeleverde firmware al.")};
  if (plan.requiresBackup && files?.length) {
    const receipt = await verifyFirmwareVendorBackup(files);
    plan = await request('upgrade-backup',receipt);
  }
  if (plan.requiresBackup) return {requiresBackup:true};
  const status = await request('upgrade-start');
  if (!status.started) return {requiresBackup:true};
  return {installed:true,message:await waitForFirmwareUpdate(status,
    operationId=>request('upgrade-status',{operationId}),report)};
}

/** Run the bundled update from the single-panel firmware controls. */
async function runFirmwareUpgradeControls(root, files) {
  const button = root.querySelector('[data-action=firmware-update-start]');
  const progress = root.querySelector('[data-firmware-upgrade-progress]');
  const backup = root.querySelector('[data-firmware-upgrade-backup]');
  const input = backup.querySelector('input');
  button.disabled = true;
  input.disabled = true;
  backup.hidden = true;
  try {
    const result = await installBundledFirmware(root.dataset.panel,
      message=>{progress.textContent=message;},files);
    backup.hidden = !result.requiresBackup;
    progress.textContent = result.message || '';
    if (result.installed) {
      await refreshPanelMetadata();
      toast(result.message);
    }
  } catch (error) {
    progress.textContent = error.message || studioT("De firmware-update is mislukt.");
  } finally {
    button.disabled = false;
    input.disabled = false;
    input.value = '';
  }
}

document.addEventListener('change',event=>{
  if(event.target.id==='firmware-source'){
    document.getElementById('firmware-file-field').hidden=event.target.value!=='file';
    const root=event.target.closest('[data-firmware-upgrade-controls]');
    root.querySelector('[data-firmware-upgrade-backup]').hidden=true;
    root.querySelector('[data-firmware-upgrade-progress]').textContent='';
  }
  const backup=event.target.closest('[data-firmware-upgrade-backup]');
  if(backup&&event.target.files?.length)
    backup.closest('[data-firmware-upgrade-controls]').querySelector('[data-action=firmware-update-start]').click();
});

function firmwareNetworkUpdateCard(panels, recoveryHelp = '', selection) {
  const card = body => configurationCard('↥',studioT("Bijwerken via netwerk"),
    studioT("Installeer een nieuwer, ondertekend Studio-firmwarepakket (.bpf) via het netwerk."),body+recoveryHelp);
  if (!panels.length)
    return card(`<p>${studioT("Koppel eerst een paneel via Panelen.")}</p>`);
  if (!selection && !panels.some(panel => panel.id === panelId)) panelId = panels[0].id;
  const selected = selection?.target || panels.find(panel => panel.id === panelId);
  const live = selected.peerId ? selected : configurationPanel();
  const online = live && !live.missing && live.available !== false;
  const delegated = selected.peerId && Number(/^0\.3\.(\d+)$/.exec(live?.firmware || '')?.[1]) < 242;
  const status = delegated ? studioT("Rechtstreeks bijwerken via Home Assistant vereist paneelfirmware 0.3.242 of nieuwer.") :
    firmwareNetworkAvailable(live) ? '' : !online ? studioT("Paneel niet bereikbaar") :
    studioT("Installeer eerst de Studio-firmware met updatefunctie via USB.");
  const upload = status ? `<p role="status">${status}</p>` : firmwareUpdateControls(selected);
  return card(`<label class="field"><span>${studioT("Paneel kiezen")}</span><select id="${selection?.selector || 'configuration-panel'}">
      ${panels.map(p=>`<option value="${esc(p.id)}" ${p.id===selected.id?'selected':''}>${esc(p.peerId?p.name+' · Homey':p.name)}</option>`).join('')}
    </select></label>
    <p id="firmware-current">${studioT("Geïnstalleerde paneelfirmware")} · ${esc(live?.firmware || studioT("onbekend"))}</p>${upload}`);
}

function firmwareConfigurationView() {
  return `<div class="configuration-section-heading"><h2>Firmware</h2></div>` +
    firmwareNetworkUpdateCard(state.panels, firmwareRecoveryHelp());
}

async function startFirmwareUpdate(id, button, source) {
  const root = button.closest('[data-firmware-upgrade-controls]');
  const input = root.querySelector('#firmware-package');
  const progress = root.querySelector('#firmware-progress');
  const selection = root.querySelector('#firmware-source');
  const backup = root.querySelector('[data-firmware-upgrade-backup]');
  const backupInput = backup.querySelector('input');
  const target = source?.control || document.querySelector('#configuration-panel');
  const controls = [button, input, selection, target, backupInput].filter(Boolean);
  if (button.disabled) return;
  if (selection?.value === 'bundled') {
    for (const control of [selection,target].filter(Boolean)) control.disabled = true;
    try {
      await runFirmwareUpgradeControls(root, backupInput.files);
    } finally {
      for (const control of [selection,target].filter(Boolean)) control.disabled = false;
    }
    return;
  }
  controls.forEach(control => { control.disabled = true; });
  // The Homey settings bridge can run in an insecure HTTP context.
  const operationId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  try {
    const file = source ? await source.load() : input?.files[0];
    if (!file || file.size < 333 || file.size > 0x300000 + 117) {
      toast(studioT("Kies een geldig Studio-firmwarepakket."));
      return;
    }
    if (backupInput.files.length) {
      const receipt = await verifyFirmwareVendorBackup(backupInput.files);
      await api('POST','/studio/firmware/releases',{action:'upgrade-backup',panelId:id,...receipt});
      backup.hidden = true;
    }
    for (let offset = 0; offset < file.size;) {
      const block = new Uint8Array(await file.slice(offset,offset+24*1024).arrayBuffer());
      const request = {panelId:id,operationId,size:file.size,offset,chunk:btoa(String.fromCharCode(...block)),
        ...(source?.peerId?{peerId:source.peerId}:{})};
      let status;
      try { status = await api('POST','/studio/firmware/upload',request); }
      catch { status = await api('POST','/studio/firmware/upload',request); }
      if (status.offset !== offset + block.length) throw new Error(studioT("De firmware-upload is onderbroken."));
      offset = status.offset;
      progress.textContent = studioT("Firmwarepakket klaarzetten · ⟦0⟧%",{0:Math.floor(offset/file.size*100)});
    }
    const url = '/studio/firmware/status/' + encodeURIComponent(operationId);
    let status;
    try { status = await api('POST','/studio/firmware/start',{operationId}); }
    catch (error) {
      status = await api('GET',url);
      if (status.status === 'uploading') throw error;
    }
    let failures = 0;
    while (status.status === 'running') {
      const message = {
        sending:"Verstuurd naar paneel · ⟦0⟧%",
        retrying:"Firmwareblok opnieuw versturen · ⟦0⟧%",
        flashing:"Firmware controleren en naar flash schrijven…",
        verifying:"Proefstart controleren…",
        migrating:"Flashindeling aanpassen · het paneel herstart automatisch…"
      }[status.phase] || "Proefstart controleren…";
      progress.textContent = studioT(message,{0:status.percent});
      await new Promise(resolve=>setTimeout(resolve,1000));
      try { status = await api('GET',url); failures = 0; }
      catch (error) { if (++failures >= 4) throw error; }
    }
    if (status.requiresBackup) {
      backup.hidden = false;
      progress.textContent = '';
      return;
    }
    if (status.status !== 'succeeded') throw new Error(status.error || studioT("De firmware-update is mislukt."));
    progress.textContent = studioT("Firmware ⟦0⟧ is actief en bevestigd.",{0:status.result.firmware});
    if (input) input.value = '';
    if(source?.onUpdated)source.onUpdated(status.result);
    else await refreshPanelMetadata();
    const current = document.querySelector('#firmware-current');
    if (current && (source?.peerId ? button.isConnected : panelId === id)) {
      current.textContent = studioT("Geïnstalleerde paneelfirmware") + ' · ' + status.result.firmware;
      const transport = document.querySelector('#firmware-transport');
      if (transport) transport.textContent = firmwareTransportLabel();
    }
  } catch (error) {
    progress.textContent = error.message;
    if(source?.onFailure)source.onFailure();
    else {
      const recovery=document.querySelector('[data-firmware-recovery]');
      const help=document.getElementById('firmware-recovery-help');
      if(recovery&&help){help.hidden=false;recovery.setAttribute('aria-expanded','true');}
    }
  } finally {
    controls.forEach(control => { control.disabled = false; });
    backupInput.value = '';
  }
}
