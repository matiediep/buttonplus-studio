'use strict';

/** Renders Desktop setup instructions with optional fixed, application-owned links. */
function desktopConnectionGuide(title,description,links=''){
 return `<div class="connection-guide">
  ${title?`<strong>${esc(studioT(title))}</strong>`:''}
  ${links}<p>${esc(studioT(description))}</p>
 </div>`;
}

/** Keeps the status region in place across attempts, including the initial empty state. */
function desktopConnectionNotice(id,message='',state='progress'){
 return `<p id="${id}" class="connection-notice ${state}" role="status" aria-atomic="true">${esc(message)}</p>`;
}

/** Displays untrusted messages as plain text and replaces the previous status on retry. */
function desktopConnectionFeedback(output,message,state='progress'){
 output.className='connection-notice '+state;
 output.textContent=message;
}

/** Clear unsaved credentials even when a closed modal remains in the document. */
function clearDesktopConnectionSecret(event){
 if(event.target.open)return;
 const secret=event.target.querySelector('[data-connection-secret]');
 if(secret)secret.value='';
}
