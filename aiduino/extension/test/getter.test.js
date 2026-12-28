const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn } = require('child_process');
const parts = require('../out/features/localAi/ollamaParts');
const { stubborn, passes } = require('../out/features/localAi/stubborn');
const { Getter } = require('../out/features/localAi/getter');
const { Power } = require('../out/features/localAi/power');
const { Ollama } = require('../out/features/localAi/engines');

const skip = process.platform === 'win32' && 'the stand-in is a script';
let port = 8760;

// Stands in for ollama.exe. The model has 10 steps, and what is done stays, as in the real one. It is closed after step 4.
const FAKE = `#!${process.execPath}
const http = require('http'), fs = require('fs'), at = process.env.FAKE_STATE, log = text => fs.appendFileSync(at + '.log', text + '\\n'), step = () => { try { return Number(fs.readFileSync(at, 'utf8')); } catch { return 0; } };
log('start');
http.createServer(async (question, answer) => { for await (const _ of question);
    if (question.url === '/api/tags') return answer.end(JSON.stringify({ models: step() >= 10 ? [{ name: 'small', digest: 'x', size: 1 }] : [] }));
    if (question.url === '/api/pull') { log('pull from ' + step()); for (let i = step() + 1; i <= 10; i++) { fs.writeFileSync(at, String(i)); answer.write(JSON.stringify({ status: 'pulling', digest: 'x', completed: i, total: 10 }) + '\\n'); await new Promise(r => setTimeout(r, 40)); if (i === 4) process.exit(1); } return answer.end(JSON.stringify({ status: 'success' }) + '\\n'); }
    answer.end(JSON.stringify({ version: '1' })); }).listen(Number(process.env.FAKE_PORT), '127.0.0.1');`;

function zipOf(files) {
    const body = [], list = []; let at = 0;
    for (const [name, data] of Object.entries(files)) {
        const title = Buffer.from(name), packed = zlib.deflateRawSync(data), head = Buffer.alloc(30), entry = Buffer.alloc(46);
        head.writeUInt32LE(0x04034b50); head.writeUInt16LE(8, 8); head.writeUInt16LE(title.length, 26);
        entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(parts.crc32(data), 16); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(title.length, 28); entry.writeUInt32LE(at, 42);
        body.push(head, title, packed); list.push(entry, title); at += 30 + title.length + packed.length;
    }
    const all = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(all.length, 12); end.writeUInt32LE(at, 16);
    return Buffer.concat([...body, all, end]);
}

/** A website that sends at most "most" bytes of a file, then the connection breaks */
async function web(t, zip, most = Infinity) {
    const site = { sent: 0, most, asked: 0 };
    const server = http.createServer((question, answer) => {
        site.asked++;
        const [, from, to] = question.headers.range.match(/(\d+)-(\d+)/).map(Number), part = zip.subarray(from, to + 1);
        answer.writeHead(206, { 'Content-Range': `bytes ${from}-${to}/${zip.length}`, 'Content-Length': part.length });
        if (part.length > site.most) { site.sent += site.most; answer.write(part.subarray(0, site.most), () => setTimeout(() => answer.destroy(), 20)); } else { site.sent += part.length; answer.end(part); }
    });
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    t.after(() => server.close());
    site.from = `http://127.0.0.1:${server.address().port}/`;
    return site;
}
const FILES = { 'lib/ollama/cuda_v12/big.dll': crypto.randomBytes(3e6), 'lib/ollama/ggml.dll': crypto.randomBytes(400000), 'ollama.exe': Buffer.from(FAKE) };
const place = t => { const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'getter-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true })); return folder; };
const signed = async folder => { fs.chmodSync(path.join(folder, 'ollama.exe'), 0o755); return ['Valid|CN=Ollama Inc., O=Ollama Inc., L=Toronto|ollama.exe']; };
const quiet = () => { };

test('only what this PC needs is downloaded, and broken connections do not matter', { skip }, async t => {
    const site = await web(t, zipOf(FILES), 150000), folder = place(t);
    await parts.get(folder, { from: site.from, everything: false, look: signed, onProgress: quiet });
    assert.deepEqual(fs.readFileSync(path.join(folder, 'engine/lib/ollama/ggml.dll')), FILES['lib/ollama/ggml.dll']);
    assert.ok(!fs.existsSync(path.join(folder, 'engine/lib/ollama/cuda_v12')));
    assert.ok(site.sent < 700000, `${site.sent} bytes`);
    assert.ok(parts.own(folder));
    assert.ok(!fs.existsSync(path.join(folder, 'engine.part')) && !fs.existsSync(path.join(folder, 'engine.lock')));
});

test('with an NVIDIA card its files come too', { skip }, async t => {
    const site = await web(t, zipOf(FILES)), folder = place(t);
    await parts.get(folder, { from: site.from, look: signed, onProgress: quiet, gpus: [{ name: 'NVIDIA GeForce RTX 3060' }] });
    assert.equal(fs.statSync(path.join(folder, 'engine/lib/ollama/cuda_v12/big.dll')).size, 3e6);
});

test('stopped in the middle, it goes on where it was', { skip }, async t => {
    const site = await web(t, zipOf(FILES), 150000), folder = place(t), stop = new AbortController();
    await assert.rejects(parts.get(folder, { from: site.from, everything: false, look: signed, signal: stop.signal, onProgress: ({ text }) => /No connection/.test(text) && stop.abort() }));
    const kept = fs.readdirSync(path.join(folder, 'engine.part')).reduce((sum, name) => sum + fs.statSync(path.join(folder, 'engine.part', name)).size, 0);
    assert.ok(kept >= 140000, `${kept} kept`);
    site.sent = 0; site.most = Infinity;
    await parts.get(folder, { from: site.from, everything: false, look: signed, onProgress: quiet });
    assert.ok(site.sent < 480000, `${site.sent} bytes the second time`);
});

test('nothing is started that Ollama has not signed', { skip }, async t => {
    const site = await web(t, zipOf(FILES));
    for (const lines of [[], ['Valid|O=Ollama Inc.|a.dll', 'NotSigned||ollama.exe'], ['Valid|CN=Ollama, O=Somebody|ollama.exe']]) {
        const folder = place(t);
        await assert.rejects(parts.get(folder, { from: site.from, look: async () => lines, onProgress: quiet }), /not started/);
        assert.equal(parts.own(folder), null);
    }
});

test('from nothing to a model, also if Ollama is closed in between', { skip, timeout: 60000 }, async t => {
    const site = await web(t, zipOf(FILES)), folder = place(t), state = path.join(folder, 'state'), said = [];
    process.env.FAKE_PORT = String(++port); process.env.FAKE_STATE = state;
    const ide = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }), ollama = new Ollama(`http://127.0.0.1:${port}`);
    const power = new Power({ ollama, folder, program: () => parts.own(folder), models: async () => [], pid: ide.pid });
    t.after(async () => { power.close(); ide.kill('SIGKILL'); await new Promise(done => setTimeout(done, 2500)); });
    await power.open(false);
    const getter = new Getter({ power, ollama, folder, platform: 'win32', from: site.from, look: signed }), options = { gpus: [], onProgress: ({ text }) => said.at(-1) !== text && said.push(text) };
    await getter.engine(options);
    await getter.model({ id: 'small' }, options);
    const log = fs.readFileSync(`${state}.log`, 'utf8').trim().split('\n');
    assert.deepEqual(log, ['start', 'pull from 0', 'start', 'pull from 4'], said.join(', '));
    const asked = site.asked;
    await getter.engine(options); await getter.model({ id: 'small' }, options);
    assert.equal(site.asked, asked, 'everything is there, so nothing is downloaded');
});

test('waits only if waiting can help', async () => {
    for (const text of ['getaddrinfo ENOTFOUND huggingface.co', 'connect ECONNREFUSED 127.0.0.1:11434', 'read ECONNRESET', 'Get "https://huggingface.co": dial tcp: lookup huggingface.co: no such host', 'max retries exceeded: EOF', 'The download stopped. Try again, it goes on where it stopped.', 'pull model manifest: 503: ']) assert.ok(passes(new Error(text)), text);
    for (const text of ['write: no space left on device', 'pull model manifest: 401: gated', 'model requires a newer version of ollama', 'unknown model architecture']) assert.ok(!passes(new Error(text)), text);
    let runs = 0;
    await assert.rejects(stubborn(async () => { runs++; throw new Error('timeout'); }, { tries: 3, first: 1 }));
    assert.equal(runs, 4);
});
