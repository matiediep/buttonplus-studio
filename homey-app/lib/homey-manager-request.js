'use strict';
const fetch=require('./StudioFetch');

/** Use the Homey SDK and share one authenticated local session per manager client when required. */
module.exports=function managerRequest(sdk){
 let session;
 return async(method,path,body)=>{
   // Pairing is a session workflow. Use one Homey-issued session from start to cleanup.
   if(!/^\/manager\/drivers\/pairsession(?:\/|$)/.test(path)){
     try {
       return body===undefined ? await sdk[method](path) : await sdk[method](path,body);
     } catch(error) {
       if(!/^missing session$/i.test(error.message)) {
         if(!error.statusCode && typeof error.status==='number')error.statusCode=error.status;
         throw error;
       }
     }
   }
   // The session stays inside the Homey app. Desktop only supplies panel details.
   session??=Promise.all([sdk.getLocalUrl(),sdk.getOwnerApiToken()])
     .catch(failure=>{session=null;throw failure;});
   const pending=session;
   const [url,token]=await pending;
   const response=await fetch(new URL('/api'+path,url),{
     method:method.toUpperCase(),signal:AbortSignal.timeout(10000),redirect:'error',
     headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},
     ...(body===undefined?{}:{body:JSON.stringify(body)}),
   });
   if(response.status===204)return;
   const result=await response.json();
   if(!response.ok){
     if(response.status===401&&session===pending)session=null;
     throw Object.assign(new Error(result?.message||result?.error||response.statusText),{statusCode:response.status});
   }
   return result;
 };
};
