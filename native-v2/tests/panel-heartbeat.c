
#include <assert.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum {
    ESP_OK,
    ESP_ERR_HTTP_CONNECT,
    ESP_ERR_ESP_TLS_CONNECTION_TIMEOUT,
    ESP_ERR_HTTP_EAGAIN,
    ESP_ERR_ESP_TLS_FAILED_CONNECT_TO_HOST,
    HTTP_METHOD_GET,
    HTTP_METHOD_POST
};
typedef int esp_err_t;
typedef int esp_http_client_handle_t;
typedef struct {
    char text[80];
    size_t size;
} response_body;
typedef struct {
    const char *url;
    int timeout_ms, buffer_size, buffer_size_tx, method;
    bool disable_auto_redirect;
    void *event_handler, *user_data;
} esp_http_client_config_t;

#define BUTTONPLUS_HTTP_CALLBACK_PATH "/callback/"
#define ESP_LOGW(...) ((void)0)
#define ESP_LOGI(...) ((void)0)

#include <setjmp.h>
#include <stdatomic.h>
#include <stdlib.h>
#define MAX_PAYLOAD 8192
#define HTTP_IV_BYTES 12
#define HTTP_TAG_BYTES 16
#define pdPASS 1
#define portMAX_DELAY 0
#define heap_caps_malloc(sz, cap) calloc(1, sz)
#define mbedtls_platform_zeroize(p, n) memset(p, 0, n)
static const struct {
    const char *host;
    unsigned port;
} active = {"127.0.0.1", 49880};
static const char panel_id[] = "abc123";
static void *collect_response;
enum { TIMEOUT, REFUSED, TWO_REFUSALS, RETRY_TWICE, INVALID_CHALLENGE, RECONNECT, FULL_QUEUE };
static int now, boot, cutoff, latency, loss, attempts, posts, mode, high, errors;
static void advance(int t);
static int64_t esp_timer_get_time(void) { return (int64_t)now * 1000; }
static atomic_bool callback_ok, ready, heartbeat_reset;
static bool panel_http_ready(void) { return atomic_load(&ready); }
typedef int TickType_t;
#define esp_random() 123
#define pdMS_TO_TICKS(t) (t)
static bool heartbeat;
typedef struct {
    char path[49];
    size_t size;
    uint32_t token, generation;
    uint8_t bytes[];
} packet;
static packet *fifo[16], *current;
static int count, outgoing;
static jmp_buf done;
// Normal events use the bounded FIFO. The worker checks its own heartbeat deadline.
static int xQueueSend(int q, packet **ptr, int timeout) {
    if (count == 16)
        return 0;
    fifo[count++] = *ptr;
    if (count > high)
        high = count;
    assert(strcmp((*ptr)->path, "probe/availability") != 0);
    return 1;
}
static int xQueueSendToFront(int q, packet **ptr, int timeout) {
    if (count == 16)
        return 0;
    memmove(fifo + 1, fifo, count * sizeof(packet *));
    fifo[0] = *ptr;
    count++;
    return 1;
}
// Advance the virtual clock until a packet, a deadline or the test limit wakes the worker.
static int xQueueReceive(int q, packet **out, int timeout) {
    int end = now + timeout;
    while (!count && now < 65000 && (!timeout || now < end))
        advance(now + 10);
    if (now >= 65000)
        longjmp(done, 1);
    if (!count)
        return 0;
    current = *out = fifo[0];
    memmove(fifo, fifo + 1, --count * sizeof(packet *));
    return 1;
}
static int status, tls;
static esp_http_client_config_t config;
static int esp_http_client_init(const esp_http_client_config_t *c) {
    config = *c;
    return 1;
}
static void esp_http_client_set_header(int c, const char *k, const char *v) {}
static void esp_http_client_set_post_field(int c, const char *d, int n) {
    heartbeat = strstr(d, ".probe/availability.") != NULL;
}
static int esp_http_client_get_status_code(int c) { return status; }
static int esp_http_client_get_and_clear_last_tls_error(int c, void *a, void *b) { return tls; }
static void esp_http_client_cleanup(int c) {}
// Inject connection failures before HTTP, then apply latency and optional HTTP errors.
static int esp_http_client_perform(int c) {
    bool post = config.method == HTTP_METHOD_POST;
    bool hb = post && heartbeat;
    tls = 0;
    attempts++;
    if (now < cutoff || (mode == TWO_REFUSALS && now >= boot + 15000 && now < boot + 15100)) {
        errors++;
        if (mode != TIMEOUT) {
            advance(now + 10);
            return ESP_ERR_HTTP_CONNECT;
        }
        advance(now + config.timeout_ms);
        tls = ESP_ERR_ESP_TLS_CONNECTION_TIMEOUT;
        return ESP_ERR_HTTP_CONNECT;
    }
    if (post)
        posts++;
    status = 200;
    if (post && hb && loss > 0) {
        loss--;
        errors++;
        status = 503;
    }
    advance(now + (post ? latency : 10));
    if (post)
        printf("%d %s %s %d\n", now, status == 200 ? "200" : "503", hb ? "probe/availability" : current->path,
               count);
    return ESP_OK;
}
// Isolate scheduling from cryptography. Simulate challenge validation and server retry requests below.
#define esp_fill_random(a, b) ((void)0)
typedef int mbedtls_gcm_context;
#define mbedtls_gcm_init(a) ((void)0)
#define mbedtls_gcm_free(a) ((void)0)
#define mbedtls_gcm_setkey(...) 0
#define mbedtls_gcm_crypt_and_tag(...) 0
#define mac(...) true
#define hex_encode(...) ((void)0)
static bool next_challenge(const response_body *r, char n[33], bool *retry) {
    if (retry && heartbeat && mode == RETRY_TWICE && posts <= 2)
        *retry = true;
    if (retry && heartbeat && mode == INVALID_CHALLENGE && posts == 1)
        return false;
    memset(n, 'a', 32);
    n[32] = 0;
    return true;
}

#include "worker.inc"
// Model a network transition and the ordinary startup burst.
static void tick(void) {
    if (mode == RECONNECT && now == boot + 500)
        set_http_ready(false);
    if (mode == RECONNECT && now == boot + 800)
        set_http_ready(true);
    if (mode == FULL_QUEUE && now == boot + 100) {
        while (panel_http_send("core/page/state", "xx", 2)) {}
        assert(count == 16);
        set_http_ready(false);
        set_http_ready(true);
    }
    // Startup order from the earlier Panel 1 capture, without optional Ethernet report.
    static const char *other[] = {"switch-sync", "button",   "page",       "sources",     "sleep",
                                  "brightness",  "auto-dim", "rear-light", "illuminance", "temperature"};
    static int enqueued;
    while (enqueued < 10 && now >= boot + 100 + enqueued * 50) {
        char path[49];
        snprintf(path, sizeof(path), "core/%s/%s", other[enqueued], enqueued == 1 ? "states" : "state");
        panel_http_send(path, "xx", 2);
        enqueued++;
    }
}
static void advance(int end) {
    while (now < end) {
        now += 10;
        tick();
    }
}
// Run one scenario per process so the simulated controller starts clean.
int main(int argc, char **argv) {
    assert(argc == 6);
    boot = atoi(argv[1]);
    cutoff = boot + atoi(argv[2]);
    latency = atoi(argv[3]);
    loss = atoi(argv[4]);
    mode = atoi(argv[5]);
    now = boot;
    set_http_ready(true);
    tick();
    if (!setjmp(done))
        event_worker(NULL);
    printf("stats %d %d %d\n", attempts, errors, high);
}
