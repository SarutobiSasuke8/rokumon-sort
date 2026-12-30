/** Rokumon hub manifest checks. Objects in, findings out. No filesystem access. */
const DEFAULT_STATUS = ['prototype', 'alpha', 'beta', 'released'];
const VISIBILITY = ['public', 'unlisted', 'private'];
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const filled = (v) => typeof v === 'string' && v.trim() !== '';
const hit = (code, field, detail) => ({ code, field, detail });
export function checkHubManifest(manifest, opts = {}) {
  try {
    const o = plain(opts) ? opts : {};
    if (!plain(manifest)) {
      return { ok: false, findings: [hit('invalid-manifest', '', 'Manifest must be a plain object.')] };
    }
    const findings = [];
    const push = (code, field, detail) => findings.push(hit(code, field, detail));
    const legacy = ['id', 'category', 'entry'].filter((k) => Object.prototype.hasOwnProperty.call(manifest, k));
    if (legacy.length && manifest.status == null && manifest.visibility == null) {
      push('legacy-manifest-shape', legacy[0], `Older game-repo shape via top-level ${legacy.join(', ')}. Hub schema requires status and visibility.`);
    }
    for (const key of ['slug', 'title', 'description', 'version']) {
      if (!filled(manifest[key])) push('missing-field', key, `${key} must be a non-empty string.`);
    }
    const allowed = Array.isArray(o.allowedStatus) ? o.allowedStatus.filter((s) => typeof s === 'string') : DEFAULT_STATUS;
    if (manifest.status == null || manifest.status === '') push('missing-field', 'status', `status must be one of: ${allowed.join(', ')}.`);
    else if (typeof manifest.status !== 'string' || !allowed.includes(manifest.status)) push('invalid-status', 'status', `status "${String(manifest.status)}" is not allowed.`);
    if (o.labCandidate === true && manifest.status === 'released') {
      push('lab-status-mismatch', 'status', 'Lab candidates must use prototype until stage checks pass, not released.');
    }
    if (manifest.visibility == null || manifest.visibility === '') push('missing-field', 'visibility', 'visibility must be one of: public, unlisted, private.');
    else if (typeof manifest.visibility !== 'string' || !VISIBILITY.includes(manifest.visibility)) push('invalid-visibility', 'visibility', `visibility "${String(manifest.visibility)}" is not allowed.`);
    const runtime = plain(manifest.runtime) ? manifest.runtime : null;
    if (!runtime || !filled(runtime.kind)) push('missing-field', 'runtime.kind', 'runtime.kind must be a non-empty string.');
    if (!runtime || !filled(runtime.entry)) push('missing-field', 'runtime.entry', 'runtime.entry must be a non-empty string.');
    const bridge = plain(manifest.bridge) ? manifest.bridge : null;
    if (!bridge || bridge.version === undefined) push('missing-field', 'bridge.version', 'bridge.version must be the number 1.');
    else if (bridge.version !== 1) push('invalid-field', 'bridge.version', 'bridge.version must be the number 1.');
    if (!bridge || bridge.capabilities === undefined) push('missing-field', 'bridge.capabilities', 'bridge.capabilities must be an array.');
    else if (!Array.isArray(bridge.capabilities)) push('invalid-field', 'bridge.capabilities', 'bridge.capabilities must be an array.');
    const declared = [];
    if (bridge && bridge.events !== undefined) {
      const events = bridge.events;
      if (Array.isArray(events)) {
        events.forEach((event, i) => {
          if (!plain(event) || !filled(event.name)) {
            push('invalid-event', `bridge.events[${i}]`, 'Each event must be an object with a non-empty string name.');
            return;
          }
          if (event.properties !== undefined && !plain(event.properties)) {
            push('invalid-event', `bridge.events[${i}].properties`, 'Event properties must be a plain object when present.');
          }
          declared.push(event.name);
        });
      } else if (plain(events)) {
        push('legacy-events-shape', 'bridge.events', 'bridge.events is an object. Hub schema expects an array of { name, properties? }.');
        declared.push(...Object.keys(events));
      } else {
        push('invalid-field', 'bridge.events', 'bridge.events must be an array of { name, properties? } when present.');
      }
    }
    if (Array.isArray(o.emittedEvents)) {
      const known = new Set(declared);
      const emitted = new Set(o.emittedEvents.filter((n) => typeof n === 'string'));
      for (const name of emitted) if (!known.has(name)) push('undeclared-event', 'bridge.events', `Emitted event "${name}" is not declared in bridge.events.`);
      for (const name of known) if (!emitted.has(name)) push('unused-event', 'bridge.events', `Declared event "${name}" is never emitted.`);
    }
    return { ok: findings.length === 0, findings };
  } catch {
    return { ok: false, findings: [hit('checker-error', '', 'Checker failed closed without throwing.')] };
  }
}

export function summariseManifestChecks(results) {
  const summary = { checked: 0, ok: 0, withFindings: 0, byCode: {} };
  if (!Array.isArray(results)) return summary;
  for (const row of results) {
    summary.checked += 1;
    const result = plain(row) ? row.result : undefined;
    const findings = plain(result) && Array.isArray(result.findings) ? result.findings : [];
    if (plain(result) && result.ok === true) summary.ok += 1;
    if (!findings.length) continue;
    summary.withFindings += 1;
    for (const item of findings) {
      const code = plain(item) && typeof item.code === 'string' && item.code ? item.code : 'unknown';
      summary.byCode[code] = (summary.byCode[code] || 0) + 1;
    }
  }
  return summary;
}
