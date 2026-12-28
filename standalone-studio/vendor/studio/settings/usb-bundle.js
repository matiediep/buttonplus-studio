(() => {
  // src/usb-renderer.js
  var usbBusy = false;
  var usbCanCancel = false;
  var usbBridge = window.desktopStudio;
  usbBridge.onUsbProgress((message) => {
    if (!usbBusy) return;
    const element = document.querySelector("#modal[open] #desktop-usb-progress");
    if (!element) return;
    const percent = !usbCanCancel && / · (\d{1,3})%$/.exec(message);
    if (!percent) {
      element.textContent = message;
      return;
    }
    let meter = element.querySelector("progress");
    if (!meter) {
      element.textContent = message;
      meter = document.createElement("progress");
      meter.max = 100;
      meter.setAttribute("aria-hidden", "true");
      element.append(meter);
    } else element.firstChild.textContent = message;
    meter.value = Number(percent[1]);
  });
  async function usbOperation(method, options, cancelable) {
    if (usbBusy) throw new Error("Wait for USB to finish.");
    usbBusy = true;
    usbCanCancel = cancelable;
    try {
      return await usbBridge[method](options);
    } finally {
      usbBusy = false;
      usbCanCancel = false;
    }
  }
  globalThis.StudioUsb = {
    connect: (options) => usbOperation("usbConnect", options, true),
    install: (selection) => usbOperation("usbInstall", selection, false),
    cancel: () => usbBridge.usbCancel(),
    disconnect: () => usbBridge.usbDisconnect(),
    isBusy: () => usbBusy,
    canCancel: () => usbCanCancel
  };
  usbBridge.usbStatus().then((status) => {
    usbBusy = status.busy;
    usbCanCancel = status.canCancel;
  }).catch(() => {
  });
})();
