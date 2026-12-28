// The real Ollama on a real Windows: download, signatures, start, a small model, one answer. Apache License 2.0
const path = require('path'), os = require('os'), at = path.resolve(__dirname, '../../aiduino/extension/out/features/localAi');
const { Getter } = require(`${at}/getter`), { Power } = require(`${at}/power`), { Ollama } = require(`${at}/engines`), { programs } = require(`${at}/ollamaParts`), { detect } = require(`${at}/hardware`);
(async () => {
    const folder = path.join(os.homedir(), '.arduinoIDE', 'aiduino-local-ai'), ollama = new Ollama(), power = new Power({ ollama, folder, program: () => programs(folder), models: async () => [] });
    const getter = new Getter({ power, ollama, folder }); let said = ''; const onProgress = ({ text, total }) => { if (text !== said) console.log(`  ... ${said = text} ${total || ''}`); };
    const { gpus } = await detect(), id = 'smollm:135m', started = Date.now(), options = { gpus, onProgress };
    await power.open(false);
    try {
        await getter.engine(options); console.log(`  ok      the real Ollama ${await ollama.version()} runs, after ${Math.round((Date.now() - started) / 1000)} s, ours: ${power.isOurs()}`);
        await getter.model({ id }, options);
        let text = ''; await ollama.chat({ model: { id }, messages: [{ role: 'user', content: 'Say hello' }], temperature: 0, context: 2048, onText: part => { text += part; } });
        console.log(`  ${text ? 'ok   ' : 'WRONG'}   it answers: ${text.slice(0, 60).replace(/\s+/g, ' ')}`); process.exitCode = text ? 0 : 1;
    } catch (error) { console.log(`  WRONG   ${error.message}`); process.exitCode = 1; }
    power.close(); setTimeout(() => process.exit(), 4000);
})();
