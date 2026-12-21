'use strict';

const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Exercise the firmware supervisor with a simulated clock and Ethernet driver.
const source = fs.readFileSync(path.join(__dirname, '../main/panel_ethernet.c'), 'utf8');
const header = fs.readFileSync(path.join(__dirname, '../main/panel_ethernet.h'), 'utf8');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-ethernet-'));
try {
  const executable = path.join(directory, 'test');
  const fixture = `
#include <assert.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>
#define ESP_OK 0
#define ESP_LOGI(...)
#define ESP_LOGW(...)
typedef void esp_netif_t;
typedef int esp_err_t;
${header.slice(header.indexOf('typedef enum'))}
enum { ${source.slice(source.indexOf('PHY_LINK ='), source.indexOf('static const char'))}
static esp_netif_t *netif;
${source.slice(source.indexOf('static bool running'), source.indexOf('// Probes'))}
static int64_t now_us;
static unsigned starts;
static int64_t esp_timer_get_time(void) { return now_us; }
static int save_mode(panel_eth_mode mode) { return 0; }
// Record each driver restart without accessing a physical W5500.
static int start_mode(panel_eth_mode mode) {
    starts++;
    current_mode = mode;
    return ESP_OK;
}
${source.slice(source.indexOf('uint32_t panel_ethernet_ip('))}

// Check uninterrupted link loss, brief interruptions and recovery in every mode.
int main(void) {
    present = running = true;
    for (unsigned mode = 0; mode < PANEL_ETH_MODE_COUNT; ++mode) {
        current_mode = applied_mode = mode;
        starts = 0;
        link = true;
        panel_ethernet_tick();
        link = false;
        panel_ethernet_tick();
        now_us += 6000000;
        panel_ethernet_tick();
        assert(starts == 0 && current_mode == mode);
        link = true;
        panel_ethernet_tick();
        now_us += 60000000;
        panel_ethernet_tick();
        link = false;
        panel_ethernet_tick();
        now_us += 29999999;
        panel_ethernet_tick();
        assert(starts == 0);
        now_us++;
        panel_ethernet_tick();
        assert(starts == 1 && current_mode == mode);
        panel_ethernet_tick();
        assert(starts == 1);
        now_us += 30000000;
        panel_ethernet_tick();
        assert(starts == 2 && current_mode == mode);
    }
    // A pending owner trial gets its full 32 seconds before rollback.
    link = true;
    ipv4 = 1;
    starts = 0;
    assert(panel_ethernet_request(PANEL_ETH_AUTO, 1));
    now_us += 350000;
    panel_ethernet_tick();
    assert(starts == 1 && current_mode == PANEL_ETH_AUTO);
    link = false;
    now_us += 30000000;
    panel_ethernet_tick();
    assert(starts == 1);
    now_us += 2000000;
    panel_ethernet_tick();
    assert(starts == 2 && current_mode == PANEL_ETH_10_HALF);
    return 0;
}
`;
  execFileSync('cc', ['-std=c11', '-x', 'c', '-', '-o', executable], {input: fixture});
  execFileSync(executable, [], {cwd: directory, stdio: 'inherit'});
} finally {
  fs.rmSync(directory, {recursive: true, force: true});
}
