(() => {
  // src/usb-renderer.js
  var usbBusy = false;
  var usbCanCancel = false;
  var usbBridge = window.desktopStudio;
  usbBridge.onUsbProgress((message) => {
    if (!usbBusy) return;
    const element = document.querySelector("#modal[open] #desktop-usb-progress");
    if (element) element.textContent = message;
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
