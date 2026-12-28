// Every model gets the same instructions, also one whose template has no place for them
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { Ollama, OpenAiServer } = require('../out/features/localAi/engines');

const MESSAGES = [{ role: 'system', content: 'RULES' }, { role: 'user', content: 'one' }, { role: 'assistant', content: 'two' }, { role: 'user', content: 'three' }];
const serve = answer => new Promise(done => {
    const server = http.createServer((request, response) => { let text = ''; request.on('data', part => text += part).on('end', () => answer(request.url, text ? JSON.parse(text) : null, response)); });
    server.listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } }));
});

for (const [name, template, inQuestion] of [
    ['a place for them', '{{ if .System }}<s>{{ .System }}{{ end }}{{ .Prompt }}', false],
    ['every role', '{{ range .Messages }}<{{ .Role }}>{{ .Content }}{{ end }}', false],
    ['no place for them', '<user>{{ .Prompt }}<model>{{ .Response }}', true]
]) test(`Ollama, template with ${name}`, async () => {
    let asked;
    const server = await serve((url, body, response) => {
        if (url === '/api/tags') return response.end(JSON.stringify({ models: [{ name: 'some-model:latest', digest: 'x', size: 1e9 }] }));
        if (url === '/api/show') return response.end(JSON.stringify({ template, capabilities: ['completion'] }));
        asked = body.messages; response.end(`${JSON.stringify({ message: { content: 'hey' }, done: true })}\n`);
    });
    const ollama = new Ollama(server.url); ollama.url = server.url;
    const [model] = await ollama.models();
    await ollama.chat({ model, messages: MESSAGES, temperature: 0, context: 4096, onText: () => { } });
    server.close();
    assert.deepEqual(asked.map(message => message.role), inQuestion ? ['user', 'assistant', 'user'] : ['system', 'user', 'assistant', 'user']);
    assert.equal(asked[0].content, inQuestion ? 'RULES\n\none' : 'RULES');
});

test('LM Studio: a model that refuses the instructions gets them in the question', async () => {
    const asked = [];
    const server = await serve((url, body, response) => {
        asked.push(body.messages.map(message => message.role).join());
        if (body.messages[0].role === 'system') { response.statusCode = 400; return response.end(JSON.stringify({ error: { message: 'System role not supported' } })); }
        response.end('data: {"choices":[{"delta":{"content":"hey"}}]}\n\ndata: [DONE]\n\n');
    });
    const studio = new OpenAiServer('LM Studio', server.url); studio.url = server.url;
    let text = '';
    for (let i = 0; i < 2; i++) await studio.chat({ model: { id: 'm' }, messages: MESSAGES, temperature: 0, onText: words => text += words });
    server.close();
    assert.equal(text, 'heyhey');
    assert.deepEqual(asked, ['system,user,assistant,user', 'user,assistant,user', 'user,assistant,user']);
});
