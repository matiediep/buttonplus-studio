'use strict';

// Homey's Socket.IO 2 / Engine.IO 3 clients expect the old parseuri field names
// and a CommonJS function. Do not change their wire protocol to fix URI parsing.
const {parseUri} = require('parseuri-modern');

module.exports = function parseuri(input) {
  const rooted=input.startsWith('/');
  const parsed=parseUri(rooted ? `http://uri-compat.invalid${input}` : input,'friendly');
  if(rooted)for(const key of ['protocol','authority','userinfo','username','password','hostname','port'])parsed[key]='';
  const lastSlash=parsed.pathname.lastIndexOf('/');
  const tail=parsed.pathname.slice(lastSlash+1);
  const dot=tail.lastIndexOf('.');
  const file=dot>=0 && dot<tail.length-1 ? tail : '';
  const directory=file ? parsed.pathname.slice(0,lastSlash+1) : parsed.pathname;
  const bracketed=parsed.hostname.startsWith('[') && parsed.hostname.endsWith(']');
  const host=bracketed ? parsed.hostname.slice(1,-1) : parsed.hostname;
  const queryKey={};
  for(const pair of parsed.query.split('&')) {
    const separator=pair.indexOf('=');
    const key=separator<0 ? pair : pair.slice(0,separator);
    if(key)Object.defineProperty(queryKey,key,{value:separator<0?'':pair.slice(separator+1),writable:true,enumerable:true,configurable:true});
  }
  const result={source:input,protocol:parsed.protocol,authority:bracketed ? parsed.authority.replace('[','').replace(']','') : parsed.authority,
    userInfo:parsed.userinfo,user:parsed.username,password:parsed.password,host,port:parsed.port,relative:parsed.resource,
    path:parsed.pathname,directory,file,query:parsed.query,anchor:parsed.fragment,
    pathNames:parsed.pathname.split('/').filter(Boolean),queryKey};
  if(bracketed)result.ipv6uri=true;
  return result;
};
