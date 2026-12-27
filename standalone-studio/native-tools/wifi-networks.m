#import <AppKit/AppKit.h>
#import <CoreLocation/CoreLocation.h>
#import <CoreWLAN/CoreWLAN.h>
#include <node_api.h>

static CLLocationManager *location;
static BOOL requestedAuthorization;

static napi_value authorization(napi_env env, napi_callback_info info) {
    if (!location) location = [CLLocationManager new];

    const char *state = "required";
    switch (location.authorizationStatus) {
        case kCLAuthorizationStatusAuthorizedAlways:
            state = "authorized";
            break;
        case kCLAuthorizationStatusNotDetermined:
            state = "undetermined";
            break;
        default:
            break;
    }

    napi_value value;
    napi_create_string_utf8(env, state, NAPI_AUTO_LENGTH, &value);
    return value;
}

static napi_value requestAuthorization(napi_env env, napi_callback_info info) {
    if (!location) location = [CLLocationManager new];
    // Core Location presents its system prompt only from a foreground app.
    BOOL started = !requestedAuthorization && NSApp.active &&
                   location.authorizationStatus == kCLAuthorizationStatusNotDetermined;
    if (started) {
        requestedAuthorization = YES;
        [location requestWhenInUseAuthorization];
    }

    napi_value value;
    napi_get_boolean(env, started, &value);
    return value;
}

typedef struct {
    napi_async_work work;
    napi_deferred completion;
    char *result;
} WifiScan;

// Keep names from every band, distinguishing networks seen on 2.4 GHz for automatic selection.
static void scanNetworks(napi_env env, void *data) {
    WifiScan *scan = data;
    @autoreleasepool {
        NSMutableArray<NSString *> *nearby = [NSMutableArray array];
        NSMutableArray<NSString *> *other = [NSMutableArray array];
        NSMutableArray<NSString *> *current = [NSMutableArray array];
        for (CWInterface *interface in [[CWWiFiClient sharedWiFiClient] interfaces]) {
            if (!interface.powerOn) continue;
            NSString *connected = interface.ssid;
            if (connected) [current addObject:connected];
            for (CWNetwork *network in [interface scanForNetworksWithSSID:nil error:NULL]) {
                NSMutableArray *names = network.wlanChannel.channelBand == kCWChannelBand2GHz ? nearby : other;
                NSString *name = network.ssid;
                if (name.length) [names addObject:name];
            }
        }
        NSDictionary *names = @{@"nearby": nearby, @"other": other, @"current": current};
        NSData *json = [NSJSONSerialization dataWithJSONObject:names options:0 error:NULL];
        NSString *text = [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
        if (text) scan->result = strdup(text.UTF8String);
    }
}

static void finishScan(napi_env env, napi_status status, void *data) {
    WifiScan *scan = data;
    napi_value value;
    napi_create_string_utf8(env, status == napi_ok && scan->result ? scan->result : "{}",
                            NAPI_AUTO_LENGTH, &value);
    napi_resolve_deferred(env, scan->completion, value);
    napi_delete_async_work(env, scan->work);
    free(scan->result);
    free(scan);
}

static napi_value scan(napi_env env, napi_callback_info info) {
    WifiScan *job = calloc(1, sizeof(*job));
    if (!job) {
        napi_throw_error(env, NULL, "Unable to initialize the Wi-Fi scan");
        return NULL;
    }
    napi_value promise, name;
    if (napi_create_promise(env, &job->completion, &promise) != napi_ok ||
        napi_create_string_utf8(env, "Wi-Fi scan", NAPI_AUTO_LENGTH, &name) != napi_ok ||
        napi_create_async_work(env, NULL, name, scanNetworks, finishScan, job, &job->work) != napi_ok ||
        napi_queue_async_work(env, job->work) != napi_ok) {
        if (job->work) napi_delete_async_work(env, job->work);
        free(job);
        napi_throw_error(env, NULL, "Unable to queue the Wi-Fi scan");
        return NULL;
    }
    return promise;
}

NAPI_MODULE_INIT() {
    const napi_property_descriptor methods[] = {
        {"authorization", NULL, authorization, NULL, NULL, NULL, napi_default, NULL},
        {"requestAuthorization", NULL, requestAuthorization, NULL, NULL, NULL, napi_default, NULL},
        {"scan", NULL, scan, NULL, NULL, NULL, napi_default, NULL}
    };
    napi_define_properties(env, exports, sizeof(methods) / sizeof(*methods), methods);
    return exports;
}
