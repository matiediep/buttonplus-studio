# Homey realtime URI compatibility

The Homey Web API SDK currently uses Socket.IO 2 and Engine.IO 3. Both expect the old `parseuri` CommonJS function and field names. Directly overriding it with modern parseUri breaks those clients: modern parseUri exports an ESM named function and uses `hostname`, `pathname`, and other renamed fields.

This package replaces the old parser with the maintained `parseuri-modern` npm alias for parseUri 3.0.2. The adapter maps its results to the fields expected by the existing clients. It preserves explicit ports, IPv6, raw query values and the legacy directory/file convention. The MQTT and Socket.IO wire protocols are unchanged.

`package.json` declares the adapter as the direct `parseuri` dependency and uses the npm override `parseuri: $parseuri`, so both realtime clients resolve this implementation. No installed dependency files are patched and no install lifecycle scripts are required. Keep this directory in the app package: npm installs the local adapter as a link.

`tests/uri-security.test.js` covers field compatibility, dependency resolution, prototype-like query names and the advisory's long-URL ReDoS case in a subprocess with a timeout. The reference fixture stores the old parser's outputs for representative addresses, without embedding its vulnerable expression.

Security advisory: https://github.com/advisories/GHSA-6fx8-h7jm-663j
Maintained parser: https://github.com/slevithan/parseuri

The adapter is Studio code under GPL-3.0-only. The maintained parser is a separate MIT dependency and retains its own license.
