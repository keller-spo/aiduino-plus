/*
 * AI.duino Plus - Downloads that do not give up
 *
 * Licensed under the Apache License, Version 2.0
 *
 * A lost connection, a PC that went to sleep or a program that was closed is no reason to start
 * again: wait a bit, then go on where it stopped.
 */

"use strict";

const fs = require('fs');
const path = require('path');
const { alive } = require('./guard');

const TRIES = 45;               // in a row without a single new byte: about ten minutes
const FIRST_MS = 1500, LONGEST_MS = 15000;

const pause = (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const end = () => { clearTimeout(timer); reject(signal.reason); }, timer = setTimeout(() => { signal?.removeEventListener('abort', end); resolve(); }, ms);
    signal?.addEventListener('abort', end, { once: true });
});

/** Can the same thing work a moment later? */
function passes(error) {
    if (error?.again !== undefined) return error.again;
    const text = `${error?.code || ''} ${error?.message || error}`;
    if (/ENOSPC|no space left|not enough space|EACCES|EPERM|unauthorized|gated|\b40[134]\b|\b407\b|\b451\b|not found|sharded|split gguf|newer version|requires a newer/i.test(text)) return /no such host/i.test(text);
    return /ENOTFOUND|EAI_AGAIN|ECONN|EPIPE|ENETUNREACH|EHOSTUNREACH|ENETDOWN|ETIMEDOUT|ERR_STREAM|timeout|timed out|deadline exceeded|getaddrinfo|socket|TLS|no such host|dial tcp|wsarecv|wsasend|connection|unreachable|\bEOF\b|reset by|aborted|too early|stopped|max retries|stalled|\b429\b|\b5\d\d\b/i.test(text);
}

/**
 * @param {Function} work - gets moved(), to be called whenever something new has arrived
 * @param {Object} options - {signal, onWait(error)}
 */
async function stubborn(work, { signal, onWait, tries = TRIES, first = FIRST_MS } = {}) {
    for (let failed = 0; ;) {
        try { return await work(() => { failed = 0; }); } catch (error) {
            if (signal?.aborted || !passes(error) || ++failed > tries) throw error;
            onWait?.(error);
            await pause(Math.min(LONGEST_MS, first * 1.6 ** (failed - 1)), signal);
        }
    }
}

/** Two windows of Arduino IDE must not write into the same file. The second one waits. */
async function alone(file, work, { signal, onWait } = {}) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    for (;;) {
        try { fs.writeFileSync(file, String(process.pid), { flag: 'wx' }); break; } catch (error) { if (error.code !== 'EEXIST') throw error; }
        let owner = 0; try { owner = Number(fs.readFileSync(file, 'utf8')); } catch { continue; }
        if (owner === process.pid || (owner && alive(owner))) { onWait?.(); await pause(1000, signal); } else fs.rmSync(file, { force: true });
    }
    try { return await work(); } finally { fs.rmSync(file, { force: true }); }
}

module.exports = { stubborn, passes, alone, pause };
