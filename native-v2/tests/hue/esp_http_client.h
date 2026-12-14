#pragma once
#include <stdbool.h>
typedef void *esp_http_client_handle_t;
typedef struct {int event_id,data_len;void *user_data,*data;} esp_http_client_event_t;
typedef struct {
    const char *url,*common_name,*cert_pem;
    unsigned timeout_ms;
    bool disable_auto_redirect;
    esp_err_t (*event_handler)(esp_http_client_event_t *);
    void *user_data;
} esp_http_client_config_t;
enum {HTTP_EVENT_ON_DATA,HTTP_METHOD_GET,HTTP_METHOD_PUT};
void *esp_http_client_init(const esp_http_client_config_t *);
int esp_http_client_set_url(void *,const char *);
int esp_http_client_set_method(void *,int);
int esp_http_client_set_post_field(void *,const char *,int);
int esp_http_client_set_header(void *,const char *,const char *);
int esp_http_client_perform(void *);
int esp_http_client_get_status_code(void *);
bool esp_http_client_is_complete_data_received(void *);
void esp_http_client_cleanup(void *);
