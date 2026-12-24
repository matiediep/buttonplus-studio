'use strict';
// Exercise the production TCP check against two sockets owned by this process.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const source = fs.readFileSync(path.join(__dirname, '../main/panel_http.c'), 'utf8');
const functions = source.slice(source.indexOf('static unsigned probe_port('),source.indexOf('// Check locally even'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'buttonplus-link-'));
try {
  const file = path.join(dir,'check.c');
  fs.writeFileSync(file, `
#include <arpa/inet.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <unistd.h>
#include <errno.h>
#include <fcntl.h>
#include <assert.h>
#include <stdio.h>
#include <stdbool.h>
#include <stdatomic.h>
#include <string.h>
static struct {char host[16]; uint16_t port, action_port;} active = {"127.0.0.1",0,0};
static atomic_uint link_report;
static uint16_t web_port;
${functions}
// Reserve a loopback port and optionally accept TCP connections.
static int reserve(uint16_t *port, bool accept_connections) {
    int fd = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    struct sockaddr_in addr = {.sin_family=AF_INET,.sin_addr.s_addr=htonl(INADDR_LOOPBACK)};
    socklen_t len = sizeof(addr);
    assert(fd >= 0 && !bind(fd,(struct sockaddr *)&addr,len));
    assert(!getsockname(fd,(struct sockaddr *)&addr,&len));
    *port = ntohs(addr.sin_port);
    if (accept_connections) assert(!listen(fd,4));
    return fd;
}
// Check unavailable, refused and open ports plus the display snapshot.
int main(void) {
    char row[64];
    int web = reserve(&web_port,true), http = reserve(&active.port,false);
    close(http);
    assert(check_ports()==0x021);
    assert(panel_http_diagnostic_row(1,row,sizeof(row)) && strstr(row,"refused"));
    active.action_port = web_port;
    web_port = 0;
    assert(check_ports()==0x120);
    assert(panel_http_diagnostic_row(2,row,sizeof(row)) && strstr(row,"open"));
    close(web);
}
`);
  execFileSync('cc',['-std=gnu11','-Wall','-Werror',file,'-o',path.join(dir,'check')]);
  execFileSync(path.join(dir,'check'));
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
