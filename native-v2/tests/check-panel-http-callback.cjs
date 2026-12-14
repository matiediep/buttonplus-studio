'use strict';

const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Compile the firmware callback with a deterministic ESP-IDF transport.
const source = fs.readFileSync(process.argv[2] || path.join(__dirname, '../main/panel_http.c'), 'utf8');
const callback = source.match(/^static int callback\([^\n]*\n[\s\S]*?^\}/m)?.[0];
if (!callback) throw new Error('Firmware callback not found');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-http-callback-'));
try {
  const fixture = path.join(directory, 'test.c');
  const executable = path.join(directory, 'test');
  fs.writeFileSync(fixture, `
#include <assert.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum { ESP_OK, ESP_ERR_HTTP_CONNECT, ESP_ERR_ESP_TLS_CONNECTION_TIMEOUT,
       ESP_ERR_HTTP_EAGAIN, ESP_ERR_ESP_TLS_FAILED_CONNECT_TO_HOST, HTTP_METHOD_GET, HTTP_METHOD_POST };
typedef int esp_err_t;
typedef int esp_http_client_handle_t;
typedef struct { char text[80]; size_t size; } response_body;
typedef struct {
    const char *url;
    int timeout_ms, buffer_size, buffer_size_tx, method;
    bool disable_auto_redirect;
    void *event_handler, *user_data;
} esp_http_client_config_t;

#define BUTTONPLUS_HTTP_CALLBACK_PATH "/callback/"
#define ESP_LOGW(...) ((void)0)
#define ESP_LOGI(...) ((void)0)
static const struct { const char *host; unsigned port; } active = {"192.0.2.1", 80};
static const char panel_id[] = "abcdef";
static void *collect_response;
static int responses[2], transport_error, calls, cleanup_calls, requests_sent;
static int timeout_ms, method;

static esp_http_client_handle_t esp_http_client_init(const esp_http_client_config_t *config) {
    assert(strcmp(config->url, "http://192.0.2.1:80/callback/abcdef") == 0);
    timeout_ms = config->timeout_ms;
    method = config->method;
    return 1;
}

static void esp_http_client_set_header(int client, const char *key, const char *value) {
    assert(client == 1 && strcmp(key, "Content-Type") == 0 && strcmp(value, "application/json") == 0);
}

static void esp_http_client_set_post_field(int client, const char *data, size_t size) {
    assert(client == 1 && size == 2 && memcmp(data, "{}", size) == 0);
}

static int esp_http_client_perform(int client) {
    assert(client == 1 && calls < 2);
    const int result = responses[calls++];
    if (result != ESP_ERR_HTTP_CONNECT) ++requests_sent;
    return result;
}

static int esp_http_client_get_and_clear_last_tls_error(int client, int *code, int *flags) {
    assert(client == 1 && !code && !flags);
    return transport_error;
}

static int esp_http_client_get_status_code(int client) { assert(client == 1); return 200; }
static void esp_http_client_cleanup(int client) { assert(client == 1); ++cleanup_calls; }
static int64_t esp_timer_get_time(void) { return calls * 1000000; }

${callback}

static void check(bool post, int first, int detail, int second, int status, int attempts, int sent) {
    response_body body = {0};
    responses[0] = first;
    responses[1] = second;
    transport_error = detail;
    calls = cleanup_calls = requests_sent = 0;
    assert(callback(post, post ? "{}" : NULL, &body) == status);
    assert(calls == attempts && requests_sent == sent && cleanup_calls == 1);
    assert(timeout_ms == 3000 && method == (post ? HTTP_METHOD_POST : HTTP_METHOD_GET));
}

int main(void) {
    check(true, ESP_ERR_HTTP_CONNECT, ESP_ERR_ESP_TLS_CONNECTION_TIMEOUT, ESP_OK, 200, 2, 1);
    check(false, ESP_ERR_HTTP_CONNECT, ESP_ERR_ESP_TLS_CONNECTION_TIMEOUT, ESP_OK, 200, 2, 1);
    check(true, ESP_ERR_HTTP_CONNECT, ESP_ERR_ESP_TLS_CONNECTION_TIMEOUT, ESP_ERR_HTTP_CONNECT, 0, 2, 0);
    check(true, ESP_ERR_HTTP_CONNECT, ESP_ERR_ESP_TLS_CONNECTION_TIMEOUT, ESP_ERR_HTTP_EAGAIN, 0, 2, 1);
    check(true, ESP_ERR_HTTP_EAGAIN, ESP_OK, ESP_OK, 0, 1, 1);
    check(true, ESP_ERR_HTTP_CONNECT, ESP_ERR_ESP_TLS_FAILED_CONNECT_TO_HOST, ESP_OK, 0, 1, 0);
    check(false, ESP_OK, ESP_OK, ESP_OK, 200, 1, 1);
}
`);
  execFileSync(process.env.CC || 'cc', ['-std=c11', fixture, '-o', executable], {stdio: 'inherit'});
  execFileSync(executable, {stdio: 'inherit'});
  console.log('Panel HTTP callback transport checks passed.');
} finally {
  fs.rmSync(directory, {recursive: true, force: true});
}
