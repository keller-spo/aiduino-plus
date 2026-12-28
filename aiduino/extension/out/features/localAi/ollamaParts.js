/*
 * AI.duino Plus - Ollama without an installer
 *
 * Licensed under the Apache License, Version 2.0
 *
 * Its makers also offer it as a plain .zip (docs.ollama.com/windows, "Standalone CLI"). Nearly all
 * of its 1.8 GB are for NVIDIA cards. Every PC gets all of it, so that all PCs have the same and a card
 * can be added later. With everything: false only the files that this PC needs are read (a .zip has a
 * list of its files at the end), about 40 MB without such a card. They go into a folder of Arduino IDE,
 * there is no window that somebody could close, and nothing is added to Windows.
 *
 * What has arrived stays: after a lost connection or a restart it goes on where it stopped.
 * Every program in it has to be signed by Ollama, else none of them is started.
 */

"use strict";

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');
const { Transform } = require('stream');
const { execFile } = require('child_process');
const { open } = require('./engines');
const { stubborn, alone } = require('./stubborn');

const FROM = 'https://github.com/ollama/ollama/releases/latest/download/';
const MAIN = 'ollama-windows-amd64.zip', RADEON = 'ollama-windows-amd64-rocm.zip';
const PAGE_URL = 'https://ollama.com/download';
const TAIL = 65600;                     // the list of a .zip is found in here
const GAP = 262144;                     // files that lie closer together are read in one go
const PROGRESS_MS = 200;
const NVIDIA = /nvidia|geforce|quadro|tesla|\b[rg]tx\b/i, AMD = /radeon|\bamd\b/i;

/** Where the program of somebody who has installed Ollama himself is */
function installed(platform = process.platform, env = process.env) {
    if (platform === 'win32') return [env.LOCALAPPDATA, env.AIDUINO_PC_LOCAL, env.ProgramFiles].filter(Boolean).flatMap(base => [path.join(base, 'Programs', 'Ollama', 'ollama.exe'), path.join(base, 'Ollama', 'ollama.exe')]);
    if (platform === 'darwin') return ['/Applications/Ollama.app', path.join(os.homedir(), 'Applications/Ollama.app')].map(app => path.join(app, 'Contents', 'Resources', 'ollama'));
    return ['/usr/local/bin/ollama', '/usr/bin/ollama', path.join(os.homedir(), '.local/bin/ollama')];
}

/** Our own copy, if it is complete */
function own(folder) {
    const program = path.join(folder, 'engine', 'ollama.exe');
    return fs.existsSync(path.join(folder, 'engine', 'ready.json')) && fs.existsSync(program) ? program : null;
}

/** All that can be started, the best first */
const programs = (folder, platform, env) => [own(folder), ...installed(platform, env).filter(file => fs.existsSync(file))].filter(Boolean);

const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(data, crc = 0) { crc = ~crc; for (let i = 0; i < data.length; i++) crc = TABLE[(crc ^ data[i]) & 255] ^ (crc >>> 8); return ~crc >>> 0; }

const broken = text => Object.assign(new Error(text), { again: false });

/** One answer for a part of a file on the web */
async function ask(url, from, to, signal) {
    const answer = await open(url, { Range: `bytes=${from}-${to}` }, signal), size = Number(answer.headers['content-range']?.split('/')[1]);
    if (answer.statusCode === 206 && size) return { answer, size };
    answer.destroy();
    if ([401, 403, 407, 451].includes(answer.statusCode)) throw broken('This network blocks the download of Ollama from github.com.');
    if (answer.statusCode === 200) throw broken('This network changes the download, so it was not used. Try another network.');
    throw new Error(`The download of Ollama answers with ${answer.statusCode}`);
}
async function read(url, from, to, signal) {
    const { answer, size } = await ask(url, from, to, signal), parts = [];
    for await (const part of answer) parts.push(part);
    const data = Buffer.concat(parts);
    if (data.length !== to - from + 1) throw new Error('The download stopped too early');
    return { data, size };
}

/** The list of files in a .zip on the web */
async function listOf(url, signal) {
    const { size } = await read(url, 0, 0, signal), start = Math.max(0, size - TAIL), { data: tail } = await read(url, start, size - 1, signal);
    const end = tail.lastIndexOf('PK\x05\x06', undefined, 'latin1');
    if (end < 0) throw broken('The file of Ollama looks different from what was expected.');
    const length = tail.readUInt32LE(end + 12), at = tail.readUInt32LE(end + 16);
    const list = at >= start ? tail.subarray(at - start, at - start + length) : (await read(url, at, at + length - 1, signal)).data, files = [];
    for (let p = 0; p + 46 <= list.length && list.readUInt32LE(p) === 0x02014b50;) {
        const names = list.readUInt16LE(p + 28), next = p + 46 + names + list.readUInt16LE(p + 30) + list.readUInt16LE(p + 32);
        files.push({ name: list.toString('utf8', p + 46, p + 46 + names).replace(/\\/g, '/'), method: list.readUInt16LE(p + 10), crc: list.readUInt32LE(p + 16), packed: list.readUInt32LE(p + 20), bytes: list.readUInt32LE(p + 24), at: list.readUInt32LE(p + 42) });
        p = next;
    }
    files.sort((a, b) => a.at - b.at);
    files.forEach((file, i) => { file.end = files[i + 1]?.at ?? at; });
    return { size, files: files.filter(file => !file.name.endsWith('/')) };
}

/** Files that lie beside each other are one download */
function runsOf(files) {
    const runs = [];
    for (const file of files) { const last = runs.at(-1); if (last && file.at - last.end <= GAP) { last.end = file.end; last.files.push(file); } else runs.push({ at: file.at, end: file.end, files: [file] }); }
    return runs;
}

/** Goes on after the bytes that are there already */
async function fetchRun(url, size, run, file, { signal, moved, onBytes }) {
    const total = run.end - run.at, there = fs.existsSync(file) ? fs.statSync(file).size : 0;
    if (there > total) { fs.rmSync(file); throw new Error('The download has to start again after it stopped'); }
    onBytes(there);
    if (there === total) return;
    const { answer, size: now } = await ask(url, run.at + there, run.end - 1, signal);
    if (now !== size) { answer.destroy(); throw Object.assign(new Error('There is a new version'), { again: true, changed: true }); }
    let done = there;
    await pipeline(answer, new Transform({ transform(part, _, next) { done += part.length; moved(); onBytes(done); next(null, part); } }), fs.createWriteStream(file, { flags: 'a' }), { signal });
    if (done !== total) throw new Error('The download stopped too early');
}

async function unpack(source, run, file, folder) {
    const target = path.resolve(folder, file.name), head = Buffer.alloc(30), from = file.at - run.at;
    if (!target.startsWith(path.resolve(folder) + path.sep) || ![0, 8].includes(file.method)) throw broken('The file of Ollama looks different from what was expected.');
    const handle = await fs.promises.open(source); await handle.read(head, 0, 30, from); await handle.close();
    const start = from + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    let crc = 0;
    const check = new Transform({ transform(part, _, next) { crc = crc32(part, crc); next(null, part); } });
    if (!file.packed) await fs.promises.writeFile(target, '');
    else await pipeline(fs.createReadStream(source, { start, end: start + file.packed - 1 }), ...file.method ? [zlib.createInflateRaw()] : [], check, fs.createWriteStream(target)).catch(error => { if (error.code?.startsWith('Z_')) crc = -1; else throw error; });
    return crc === file.crc;
}

// Started from PowerShell 7, the old one would look for its commands in the wrong folders
const plainEnv = more => ({ ...Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== 'psmodulepath')), ...more });

/** Windows knows who signed a program. @returns {Promise<string[]>} "Status|who|file" for each .exe and .dll */
function signatures(folder) {
    const command = "Get-ChildItem -LiteralPath $env:AIDUINO_FOLDER -Recurse -File | Where-Object { $_.Extension -in '.exe', '.dll' } | ForEach-Object { $s = Get-AuthenticodeSignature -LiteralPath $_.FullName; \"$($s.Status)|$($s.SignerCertificate.Subject)|$($_.Name)\" }";
    return new Promise(resolve => execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', command], { env: plainEnv({ AIDUINO_FOLDER: folder }), windowsHide: true, timeout: 300000, maxBuffer: 1e7 },
        (error, text) => resolve(error ? [] : String(text).split(/\r?\n/).filter(Boolean))));
}
const isFromOllama = line => /^Valid\|[^|]*\bO=\\?"?(?:Ollama|NVIDIA Corporation|Microsoft Corporation|Advanced Micro Devices)\b/i.test(line);

/** Which files this PC needs */
const needed = (gpus = [], everything = false) => { const nvidia = everything || gpus.some(gpu => NVIDIA.test(gpu.name)); return name => nvidia || !/(^|\/)(cuda|mlx)[^/]*\//i.test(name); };
const zips = (gpus = []) => [MAIN, ...gpus.some(gpu => gpu.usable && AMD.test(gpu.name)) ? [RADEON] : []];

/**
 * Download it, or only what is still missing
 * @param {string} folder - of the local AI
 * @param {Object} options - {gpus, signal, onProgress, from, look}
 */
function get(folder, { gpus = [], everything = true, signal, onProgress, from = FROM, look = signatures } = {}) {
    const parts = path.join(folder, 'engine.part'), fresh = path.join(folder, 'engine.new'), target = path.join(folder, 'engine');
    const waits = () => onProgress({ done: 0, total: 0, text: 'No connection. It goes on by itself' });
    const fetchAll = moved => (async () => {
        const jobs = [];
        for (const zip of zips(gpus)) { const { size, files } = await listOf(from + zip, signal); jobs.push({ url: from + zip, size, runs: runsOf(files.filter(file => needed(gpus, everything)(file.name))) }); }
        if (!jobs[0].runs.some(run => run.files.some(file => file.name === 'ollama.exe'))) throw broken('The file of Ollama looks different from what was expected.');
        const all = jobs.flatMap(({ url, size, runs }, i) => runs.map(run => ({ url, size, run, file: path.join(parts, `${i}-${size}-${run.at}-${run.end}`) }))), total = all.reduce((sum, { run }) => sum + run.end - run.at, 0);
        await fs.promises.mkdir(parts, { recursive: true });
        // Parts of an older version are of no use
        for (const name of await fs.promises.readdir(parts)) if (!all.some(one => path.basename(one.file) === name)) await fs.promises.rm(path.join(parts, name), { force: true });
        let before = 0, shown = 0;
        for (const { url, size, run, file } of all) {
            await fetchRun(url, size, run, file, { signal, moved, onBytes: done => { if (Date.now() - shown > PROGRESS_MS) { shown = Date.now(); onProgress({ done: before + done, total, text: 'Downloading Ollama' }); } } });
            before += run.end - run.at;
        }
        onProgress({ done: 0, total: 0, text: 'Unpacking Ollama' });
        await fs.promises.rm(fresh, { recursive: true, force: true });
        for (const { run, file } of all) for (const one of run.files) {
            signal?.throwIfAborted();
            if (!await unpack(file, run, one, fresh)) { await fs.promises.rm(file, { force: true }); throw Object.assign(new Error('A part of the download was damaged'), { again: true }); }
        }
    })();
    return alone(path.join(folder, 'engine.lock'), async () => {
        await stubborn(fetchAll, { signal, onWait: waits });
        onProgress({ done: 0, total: 0, text: 'Checking who signed it' });
        const lines = await look(fresh);
        if (!lines.length || !lines.every(isFromOllama)) {
            await fs.promises.rm(fresh, { recursive: true, force: true });
            const bad = lines.filter(line => !isFromOllama(line)); if (bad.length) console.error('[AI.duino] Signatures:', bad.join('\n'));
            throw broken(lines.length ? `The download is not signed by Ollama, so it was not started (${bad[0].split('|').at(-1)}: ${bad[0].split('|')[0]}).` : 'Windows could not check who signed Ollama, so it was not started.');
        }
        await fs.promises.writeFile(path.join(fresh, 'ready.json'), JSON.stringify({ when: new Date().toISOString() }));
        await fs.promises.rm(target, { recursive: true, force: true, maxRetries: 8, retryDelay: 500 });
        await fs.promises.rename(fresh, target);
        await fs.promises.rm(parts, { recursive: true, force: true }).catch(() => { });
        if (!own(folder)) throw broken('Ollama disappeared right after the download. The virus scanner of this PC may have removed it.');
    }, { signal, onWait: () => onProgress({ done: 0, total: 0, text: 'Another window of Arduino IDE is downloading Ollama' }) });
}

module.exports = { get, own, programs, installed, needed, zips, listOf, runsOf, isFromOllama, crc32, PAGE_URL };
