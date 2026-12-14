const libraryGroupTypes={
 screens:{
  key:'screenGroups',ids:'screenIds',grid:'librarygrid',
  empty:"Sleep een hoofdscherm hierheen.",
  removed:"De hoofdschermen uit deze groep gaan terug naar het algemene overzicht in je bibliotheek.",
 },
 modules:{
  key:'moduleGroups',ids:'moduleIds',grid:'librarygrid librarygrid--modules',
  empty:"Sleep een knopscherm hierheen.",
  removed:"De knopschermen uit deze groep gaan terug naar het algemene overzicht in je bibliotheek.",
 },
};

function libraryGroups(kind) {
 return state[libraryGroupTypes[kind].key] || [];
}

function libraryGroupFor(kind,id) {
 const {ids}=libraryGroupTypes[kind];
 return libraryGroups(kind).find(group=>group[ids].includes(id));
}

function removeLibraryGroupMember(kind,id) {
 const group=libraryGroupFor(kind,id);
 const {ids}=libraryGroupTypes[kind];
 if (group) group[ids]=group[ids].filter(itemId=>itemId!==id);
}

function duplicateLibraryGroupMember(kind,originalId,copyId) {
 const group=libraryGroupFor(kind,originalId);
 if (group) group[libraryGroupTypes[kind].ids].push(copyId);
}

function libraryGroupGrid(kind,card) {
 const {ids,grid,empty}=libraryGroupTypes[kind];
 const groups=libraryGroups(kind);
 if (!groups.length) return `<div class="${grid}">${state[kind].map(item=>card(item)).join('')}</div>`;
 const membership=new Map(groups.flatMap(group=>group[ids].map(id=>[id,group.id])));
 const grouped=new Map([...groups.map(group=>[group.id,[]]),['',[]]]);
 for (const item of state[kind]) grouped.get(membership.get(item.id) || '').push(item);
 return `<div class="library-groups">${[...groups,{id:'',name:studioT("Zonder groep")}].map(group=>{
  const items=grouped.get(group.id);
  return `<section class="library-group" data-library-group-drop="${esc(group.id)}" aria-label="${esc(group.name)}">
   <header class="library-group-heading"><h3>${esc(group.name)}</h3>
    ${group.id?`<div class="library-group-tools">
     <button type="button" class="small quiet" data-library-group-action="rename" data-value="${esc(group.id)}">${studioT("Naam wijzigen")}</button>
     <button type="button" class="small quiet danger" data-library-group-action="remove" data-value="${esc(group.id)}">${studioT("Groep verwijderen")}</button>
    </div>`:''}
   </header>
   ${items.length?`<div class="${grid}">${items.map(item=>card(item,group.id)).join('')}</div>`:
    `<p class="library-group-empty">${studioT(empty)}</p>`}
  </section>`;
 }).join('')}</div>`;
}

function libraryGroupControl(kind,item,current) {
 if (current===undefined) return '';
 const label=studioT("Groep voor ⟦0⟧",{0:item.name});
 return `<label class="library-group-select"><span>${studioT("Groep")}</span>
  <select aria-label="${esc(label)}" data-library-group-select="${esc(item.id)}">
   ${actionOption('',studioT("Zonder groep"),current)}
   ${libraryGroups(kind).map(group=>actionOption(group.id,group.name,current)).join('')}
  </select></label>`;
}

function moveLibraryGroupMember(kind,id,targetId) {
 const {ids}=libraryGroupTypes[kind];
 const target=libraryGroups(kind).find(group=>group.id===targetId);
 if ((targetId && !target) || !state[kind].some(item=>item.id===id)) return false;
 if (libraryGroupFor(kind,id)===target) return false;
 removeLibraryGroupMember(kind,id);
 if (target) target[ids].push(id);
 persist({immediate:true});
 render();
 return true;
}

function editLibraryGroup(kind,group) {
 const title=studioT(group?"Naam wijzigen":"Groep toevoegen");
 modal(title,'',`<form id="library-group-form" data-kind="${kind}" data-group-id="${esc(group?.id)}">
  <label class="field"><span>${studioT("Groepsnaam")}</span>
   <input name="groupName" required maxlength="80" value="${esc(group?.name)}" autofocus>
  </label></form>`,
  `<button type="button" data-action="close">${studioT("Annuleren")}</button>
   <button type="submit" form="library-group-form" class="primary">${studioT(group?"Opslaan":"Groep toevoegen")}</button>`);
}

function finishLibraryGroupEdit() {
 $('#modal').close();
 persist({immediate:true});
 render();
 $('[data-library-group-action="add"]')?.focus({preventScroll:true});
}

document.addEventListener('click',event=>{
 const button=event.target.closest('[data-library-group-action]');
 if (!button) return;
 const kind=button.dataset.kind || tab;
 const {key,removed}=libraryGroupTypes[kind];
 const group=libraryGroups(kind).find(item=>item.id===button.dataset.value);
 switch (button.dataset.libraryGroupAction) {
 case 'add':
  editLibraryGroup(kind);
  break;
 case 'rename':
  if (group) editLibraryGroup(kind,group);
  break;
 case 'remove':
  if (group) modal(studioT("Groep verwijderen"),group.name,
   `<p>${studioT(removed)}</p>`,
   `<button type="button" data-action="close">${studioT("Annuleren")}</button>
    <button type="button" class="danger" data-library-group-action="confirm-remove" data-kind="${kind}" data-value="${esc(group.id)}">${studioT("Verwijderen")}</button>`);
  break;
 case 'confirm-remove':
  if (!group) return;
  state[key]=libraryGroups(kind).filter(item=>item!==group);
  if (!state[key].length) delete state[key];
  finishLibraryGroupEdit();
  break;
 }
});

document.addEventListener('submit',event=>{
 const form=event.target.closest('#library-group-form');
 if (!form) return;
 event.preventDefault();
 const input=form.elements.groupName;
 const name=input.value.trim();
 if (!name) {
  input.value='';
  input.reportValidity();
  return;
 }
 const kind=form.dataset.kind;
 const {key,ids}=libraryGroupTypes[kind];
 const groups=libraryGroups(kind);
 if (form.dataset.groupId) {
  const group=groups.find(item=>item.id===form.dataset.groupId);
  if (!group) return;
  group.name=name;
 } else {
  if (groups.length>=100) return;
  (state[key] ??= []).push({id:newStudioUuid(),name,[ids]:[]});
 }
 finishLibraryGroupEdit();
});

document.addEventListener('change',event=>{
 const input=event.target.closest('[data-library-group-select]');
 if (!input) return;
 const id=input.dataset.libraryGroupSelect;
 if (moveLibraryGroupMember(tab,id,input.value))
  [...document.querySelectorAll('[data-library-group-select]')].find(select=>select.dataset.libraryGroupSelect===id)?.focus();
});

let draggedLibraryDesign;
function clearLibraryGroupDrop() {
 draggedLibraryDesign=undefined;
 $('.library-group.is-drop-target')?.classList.remove('is-drop-target');
}
document.addEventListener('dragstart',event=>{
 const handle=event.target.closest('[data-library-group-drag]');
 if (!handle) return;
 const id=handle.dataset.libraryGroupDrag;
 draggedLibraryDesign={kind:tab,id};
 event.dataTransfer.setData('application/x-buttonplus-library-design',id);
 event.dataTransfer.effectAllowed='move';
});
document.addEventListener('dragover',event=>{
 if (draggedLibraryDesign?.kind!==tab) return;
 const target=event.target.closest('[data-library-group-drop]');
 const previous=$('.library-group.is-drop-target');
 if (previous!==target) previous?.classList.remove('is-drop-target');
 if (!target) return;
 event.preventDefault();
 event.dataTransfer.dropEffect='move';
 target.classList.add('is-drop-target');
});
document.addEventListener('drop',event=>{
 const target=event.target.closest('[data-library-group-drop]');
 if (!target || draggedLibraryDesign?.kind!==tab) return;
 event.preventDefault();
 const {kind,id}=draggedLibraryDesign;
 clearLibraryGroupDrop();
 moveLibraryGroupMember(kind,id,target.dataset.libraryGroupDrop);
});
document.addEventListener('dragend',clearLibraryGroupDrop);
