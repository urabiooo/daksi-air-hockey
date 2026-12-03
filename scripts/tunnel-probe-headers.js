'use strict';
// Serveo documents this header for automated API probes. It is deliberately
// absent from public/ and from Mini App links: visitors review the warning.
function tunnelProbeHeaders(value) {
  const url = value instanceof URL ? value : new URL(value);
  return url.protocol === 'https:' && /^[a-z0-9][a-z0-9-]*\.(serveo\.net|serveousercontent\.com)$/.test(url.hostname) ?
    { 'serveo-skip-browser-warning': 'true' } : {};
}
module.exports = { tunnelProbeHeaders };
