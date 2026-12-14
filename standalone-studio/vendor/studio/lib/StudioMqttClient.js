'use strict';

// Disable the number cache before loading the client or sending any packets.
require('mqtt-packet').writeToStream.cacheNumbers = false;
module.exports = require('mqtt').connect;
