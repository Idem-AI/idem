import { execFileSync } from 'child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseProxyReach, proxyReachScript } from '../../../api/services/proxy-reach.service';

/**
 * A fake `docker`: the app container `site-1` is on the `ideploy` network only once `network connect` ran
 * (state kept in a file), and the proxy's wget fails like busybox while it is not.
 */
function fakeDocker(dir: string, opts: { startsConnected: boolean; connectWorks: boolean; httpError?: boolean; proxyDown?: boolean }) {
  const state = join(dir, 'connected');
  if (opts.startsConnected) writeFileSync(state, '1');
  const script = `#!/bin/sh
case "$1" in
  ps) ${opts.proxyDown ? 'exit 0' : 'echo abc123'} ;;
  exec)
    if [ -f ${state} ]; then ${opts.httpError ? 'echo "wget: server returned error: HTTP/1.1 503 Service Unavailable" >&2; exit 1' : 'exit 0'}; fi
    echo "wget: bad address 'site-1:80'" >&2; exit 1 ;;
  inspect)
    if [ "$4" = "site-1" ] && [ ! -f ${state} ]; then echo "bridge "; else echo "ideploy "; fi ;;
  network) ${opts.connectWorks ? `touch ${state}` : 'echo "Error: cannot connect" >&2; exit 1'} ;;
esac
`;
  const bin = join(dir, 'docker');
  writeFileSync(bin, script);
  chmodSync(bin, 0o755);
}

function run(dir: string): string {
  return execFileSync('sh', ['-c', proxyReachScript('site-1', 80, 'ideploy').replace(/sleep 0\.5/g, 'true')], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
    encoding: 'utf8',
  });
}

describe('proxy reach', () => {
  let dir = '';
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  it('ok when the proxy already reaches the container', () => {
    dir = mkdtempSync(join(tmpdir(), 'reach-'));
    fakeDocker(dir, { startsConnected: true, connectWorks: true });
    expect(parseProxyReach(run(dir))).toEqual({ status: 'ok', repaired: false });
  });

  it('an HTTP error (sleep page, 404) still proves the proxy reaches it', () => {
    dir = mkdtempSync(join(tmpdir(), 'reach-'));
    fakeDocker(dir, { startsConnected: true, connectWorks: true, httpError: true });
    expect(parseProxyReach(run(dir))).toEqual({ status: 'ok', repaired: false });
  });

  it('reconnects a container left off the shared network', () => {
    dir = mkdtempSync(join(tmpdir(), 'reach-'));
    fakeDocker(dir, { startsConnected: false, connectWorks: true });
    expect(parseProxyReach(run(dir))).toEqual({ status: 'ok', repaired: true });
  });

  it('unreachable, with the networks, when the repair fails', () => {
    dir = mkdtempSync(join(tmpdir(), 'reach-'));
    fakeDocker(dir, { startsConnected: false, connectWorks: false });
    const result = parseProxyReach(run(dir));
    expect(result.status).toBe('unreachable');
    expect(result.status === 'unreachable' && result.detail).toMatch(/bad address[\s\S]*app networks: bridge/);
  });

  it('unknown when the proxy is not running: never fails a deployment on a guess', () => {
    dir = mkdtempSync(join(tmpdir(), 'reach-'));
    fakeDocker(dir, { startsConnected: true, connectWorks: true, proxyDown: true });
    expect(parseProxyReach(run(dir)).status).toBe('unknown');
  });
});
