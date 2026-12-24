'use strict';

// Reuse the loaded function only. No request, signal or response is shared.
let fetch;

/** Keep Studio deadlines, cancellation and retry classification with node-fetch 3. */
module.exports = async function studioFetch(url, {timeout, signal, ...options} = {}) {
  fetch ??= (await import('node-fetch')).default;
  if (!timeout) return fetch(url, {...options, signal});
  const deadline = AbortSignal.timeout(timeout);
  const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
  try {
    const response = await fetch(url, {...options, signal: combined});
    // node-fetch reports an abort after headers on the response stream.
    response.body?.prependOnceListener('error', error => {
      if (combined.reason === deadline.reason && deadline.aborted && error.type === 'aborted') {
        error.type = 'body-timeout';
      }
    });
    return response;
  } catch (error) {
    if (deadline.aborted && combined.reason === deadline.reason && error.type === 'aborted') {
      error.type = 'request-timeout';
    }
    throw error;
  }
};
