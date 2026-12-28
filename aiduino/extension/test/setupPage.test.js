// The page with the recommended models, with the numbers of a real laptop: 16 GB, no graphics card, both models installed
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const settings = {}, nothing = () => ({ dispose() { } });
const vscode = {
    workspace: { getConfiguration: () => ({ get: (name, other) => name in settings ? settings[name] : other, update: async () => { } }), onDidChangeConfiguration: nothing, onDidChangeTextDocument: nothing, onDidOpenTextDocument: nothing, onDidCloseTextDocument: nothing, onDidSaveTextDocument: nothing, textDocuments: [], workspaceFolders: [] },
    window: { onDidChangeActiveTextEditor: nothing, onDidChangeTextEditorSelection: nothing, visibleTextEditors: [] },
    languages: { onDidChangeDiagnostics: nothing, getDiagnostics: () => [] }, commands: { executeCommand: async () => { } }, extensions: { getExtension: () => null, all: [] },
    env: {}, Uri: { parse: text => text, file: text => text }, ConfigurationTarget: { Global: 1 }, EventEmitter: class { event = nothing; fire() { } }
};
const load = Module._load;
Module._load = function (name, ...rest) { return name === 'vscode' ? vscode : load.call(this, name, ...rest); };
const hardware = require('../out/features/localAi/hardware');
const { LocalAi } = require('../out/features/localAi/service');
LocalAi.prototype.begin = async () => { };       // only the page, nothing is started

const CHAT = 'hf.co/bartowski/Mellum2-12B-A2.5B-Instruct-GGUF:Mellum2-12B-A2.5B-Instruct-Q3_K_M.gguf';
const ENTRY = require('../out/features/localAi/ranking.json').suggestions.map(require('../out/features/localAi/ranking').read).find(model => /cellsense-fim-0\.5b/i.test(model.id));

for (const [name, getJson] of [['no connection', async () => { throw new Error('ENOTFOUND'); }], ['a slow connection', () => new Promise(() => { })]]) {
    test(`the recommended models are there at once with ${name}`, async () => {
        const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aiduino-'));
        hardware.detect = async () => ({ ramGB: 15.7, cores: 12, diskGB: 17, gpus: [], cpu: 'i5' });
        const known = new Map();
        const context = { globalStorageUri: { fsPath: home }, globalState: { get: (key, other) => known.has(key) ? known.get(key) : other, update: async (key, value) => known.set(key, value) }, subscriptions: [] };
        const service = new LocalAi(context, { home, getJson, ollama: { url: 'http://127.0.0.1:1', version: async () => null } });
        service.begun.catch(() => { });
        service.engine = 'running';
        service.models = [
            { id: ENTRY.id, name: 'cellsense-fim-0.5b Q5_K_M', engine: 'ollama', sizeGB: 0.42, suggest: true, chat: false },
            { id: CHAT, name: 'Mellum2-12B-A2.5B-Instruct Q3_K_M', engine: 'ollama', sizeGB: 6.179, suggest: false, chat: true }
        ];
        await service.checkPc();
        const names = () => service.setup.picks.map(model => model.name);
        assert.equal(names().length, 3);
        assert.match(names()[0], /Mellum2-12B/);
        assert.equal(service.setup.picks[0].id, CHAT);
        if (name === 'no connection') { await service.findPicks(); assert.match(names()[0], /Mellum2-12B/); assert.equal(service.setup.looking, false); }
        for (const one of context.subscriptions) one.dispose();
    });
}
