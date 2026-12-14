#pragma once

// Runs on the supervisor so Wi-Fi and pairing share the existing state machines.
bool usb_setup_tick(bool wifi_ready, bool pairing_allowed);
