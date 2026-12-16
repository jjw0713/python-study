// 브라우저 안에서 파이썬(Pyodide)을 돌리는 작업자
importScripts('https://cdn.jsdelivr.net/pyodide/v0.28.3/full/pyodide.js');
let py = null, buf = '', last = 0, ctl = null, data = null;
const dec = new TextDecoder(), dec2 = new TextDecoder();
function flush() { if (buf) { postMessage({ t: 'out', m: buf }); buf = ''; } last = Date.now(); }
function sleep(s) {
  flush();
  const ms = Math.max(0, Number(s) * 1000 || 0);
  if (typeof SharedArrayBuffer !== 'undefined' && self.crossOriginIsolated) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } else { const end = Date.now() + ms; while (Date.now() < end) {} }
}
const ready = loadPyodide().then(p => {
  py = p;
  py.registerJsModule('_web_sleep', { sleep });
  py.runPython('import time, _web_sleep\ntime.sleep = _web_sleep.sleep');
  postMessage({ t: 'ready' });
}).catch(e => postMessage({ t: 'fail', m: String(e) }));

onmessage = async e => {
  const d = e.data;
  if (d.t === 'sab') { ctl = new Int32Array(d.sab, 0, 2); data = new Uint8Array(d.sab, 8); return; }
  await ready; if (!py) return;
  const lines = d.stdin === '' ? [] : d.stdin.split('\n'); let i = 0;
  py.setStdout({ write: b => { buf += dec.decode(b, { stream: true }); if (buf.length > 4000 || (buf.includes('\n') && Date.now() - last > 40)) flush(); return b.length; } });
  py.setStderr({ write: b => { flush(); postMessage({ t: 'err', m: dec2.decode(b, { stream: true }) }); return b.length; } });
  py.setStdin({ stdin: () => {
    flush();
    if (i < lines.length) { const v = lines[i++]; postMessage({ t: 'in', m: v + '\n' }); return v; }
    if (ctl) {
      Atomics.store(ctl, 0, 0); postMessage({ t: 'ask' }); Atomics.wait(ctl, 0, 0);
      if (Atomics.load(ctl, 0) === 2) { postMessage({ t: 'eof' }); return null; }
      const n = ctl[1], c = new Uint8Array(n); c.set(data.subarray(0, n));
      const v = new TextDecoder().decode(c); postMessage({ t: 'in', m: v + '\n' }); return v;
    }
    postMessage({ t: 'eof' }); return null;
  } });
  const g = py.globals.get('dict')();
  try { await py.runPythonAsync(d.code, { globals: g, filename: 'main.py' }); flush(); postMessage({ t: 'done' }); }
  catch (err) { flush(); postMessage({ t: 'error', m: String(err && err.message || err) }); }
  finally { try { g.destroy(); } catch (_) {} }
};
