'use strict';

// Each weather location gets its own refresh. Providers own their cache and retry intervals.
class PanelWeather {
  constructor() { this.pending = new Map(); }

  refresh(sources, read, accept, observe, onError) {
    const groups = new Map();
    for (const source of sources) {
      const separator = source.indexOf('|');
      if (separator < 0) continue;
      const location = source.slice(0, separator);
      if (!groups.has(location)) groups.set(location, new Set());
      groups.get(location).add(source);
    }
    for (const [location, group] of groups) {
      if (this.pending.has(location)) continue;
      const kind = location.split(':')[0];
      const started = Date.now();
      const job = Promise.resolve().then(() => read([...group])).then(values => {
        accept(new Map([...values].filter(([source]) => group.has(source))));
      }).catch(error => onError(error)).finally(() => {
        this.pending.delete(location);
        observe(kind, Date.now() - started);
      });
      this.pending.set(location, job);
    }
  }
}

module.exports = PanelWeather;
