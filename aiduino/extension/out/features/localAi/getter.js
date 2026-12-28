/*
 * AI.duino Plus - Ollama and the models, from nothing to ready
 *
 * Licensed under the Apache License, Version 2.0
 *
 * Used by the Local AI page and by the setup (setupModel.js). It looks what is there already and
 * only gets the rest. If Ollama is closed in between, it is started again and the download goes on.
 */

"use strict";

const fs = require('fs');
const path = require('path');
const ollamaParts = require('./ollamaParts');
const { stubborn } = require('./stubborn');
const { freeDisk } = require('./hardware');

const NEW_MODEL = /newer version of ollama|requires a newer|unknown model architecture|unsupported model/i;

class Getter {
    /** @param {Object} options - {power, ollama, folder, openPage, platform, from, look} */
    constructor({ power, ollama, folder, openPage = null, platform = process.platform, ...more }) {
        Object.assign(this, { power, ollama, folder, openPage, platform, more });
    }

    /** Ollama answers afterwards. fresh: get it again, also if it is there. */
    async engine({ gpus, signal, onProgress, fresh = false }) {
        if (!fresh) {
            onProgress({ done: 0, total: 0, text: 'Starting Ollama' });
            if (await this.power.server(signal)) return;
            signal?.throwIfAborted();
        }
        if (this.platform !== 'win32') {
            if (ollamaParts.programs(this.folder, this.platform).length) throw new Error(`Ollama is installed but does not start.${this.why()}`);
            this.openPage?.(ollamaParts.PAGE_URL);
            onProgress({ done: 0, total: 0, text: 'Install Ollama from the page that opened. This goes on by itself afterwards' });
            for (const until = Date.now() + 15 * 60000; Date.now() < until;) {
                if (await this.power.server(signal)) return;
                signal?.throwIfAborted();
                await new Promise(resolve => setTimeout(resolve, 1500));
            }
            throw new Error('Ollama did not start. Install it from ollama.com, then try again.');
        }
        if (this.power.isOurs()) await this.power.stop();       // its files cannot be replaced while it runs
        signal?.throwIfAborted();
        await ollamaParts.get(this.folder, { gpus, signal, onProgress, ...this.more });
        onProgress({ done: 0, total: 0, text: 'Starting Ollama' });
        if (await this.power.server(signal)) return;
        signal?.throwIfAborted();
        throw new Error(`Ollama is there but does not start.${this.why()}`);
    }

    why() {
        const text = this.power.lastWords();
        return text ? ` It says: ${text}` : '';
    }

    /** One model. Already there: nothing to do. */
    async model(one, options) {
        const { signal, onProgress } = options, parts = path.join(this.folder, 'models.part');
        let renewed = false, most = 0;
        await stubborn(async moved => {
            if (!await this.ollama.version()) await this.engine(options);
            if ((await this.ollama.models().catch(() => [])).some(model => model.id === one.id)) return;
            const spareGB = await freeDisk(this.folder) || 0;
            const progress = part => { if (part.done > most) { most = part.done; moved(); } onProgress(part); };
            try {
                await this.ollama.download(one.id, { signal, onProgress: progress, folder: parts, spareGB }, one);
            } catch (error) {
                if (renewed || signal?.aborted || this.platform !== 'win32' || !NEW_MODEL.test(error.message) || !this.power.isOurs()) throw error;
                renewed = true;
                await this.engine({ ...options, fresh: true });
                throw Object.assign(error, { again: true });
            }
        }, { signal, onWait: error => onProgress({ done: 0, total: 0, text: /ECONNREFUSED|ECONNRESET|socket hang up|EPIPE/i.test(`${error.code} ${error.message}`) ? 'Ollama was closed. It is started again' : 'No connection. It goes on by itself' }) });
        try { fs.rmdirSync(parts); } catch { /* not empty, or never made */ }
    }
}

module.exports = { Getter };
