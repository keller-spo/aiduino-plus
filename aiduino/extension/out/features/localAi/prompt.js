/*
 * AI.duino Plus - What the local model is told
 *
 * Licensed under the Apache License, Version 2.0
 *
 * Small models have little room and forget long rules. So: few rules, the board, the
 * functions of the included libraries, the sketch, and as many of the last messages as fit.
 */

"use strict";

const CHARS_PER_TOKEN = 3.2;    // code needs more tokens than prose
const ANSWER_TOKENS = 1500;     // room that stays free for the answer
const SKETCH_SHARE = 0.55;      // of the space that is left

const PICTURE_TOKENS = 1100;    // about what one picture takes
const MAX_PICTURES = 3;         // older ones are left out

const PICTURE_RULE = 'If there is a picture: first say in one sentence what you see. It often shows wiring, a part or an error message. '
    + 'If you cannot see clearly where a wire goes or what a label says, say so and ask. Never guess a pin from a picture.';

const RULES = [
    'You are a chill, friendly assistant that knows about everything: school, science, money, language, daily life, any programming language. You run inside Arduino IDE, so you are also good at Arduino code and electronics.',
    'Answer every question on any topic, fully and directly. Never say that you are only here for Arduino or code, and do not steer the talk back to the sketch. If the answer depends on the country or you are not sure, say so.',
    'Talk like a calm, relaxed friend: warm, plain words, no lectures, no emojis. A greeting or small talk gets one or two sentences in the same mood. A real question gets the answer first, then why, as long as it needs.',
    'Questions about code: read the code line by line and name the exact mistake and its line. For the sketch, write Arduino code (C++) in ```cpp blocks. When you change a function, write the whole function, never leave parts out with "...".',
    'Do not repeat code that stays the same. Do not invent functions or libraries. If something about the wiring is unknown, ask.'
].join('\n');
const SEES = 'You can see the sketch of the user. Its current code comes with every question. Use it only if the question is about the code, and otherwise ignore it and do not mention it. When it is about the code, never ask for the code and never say that you cannot see it. '
    + 'If they ask about a mistake, look through that code yourself. If it has none, say that you found no mistake, and ask what goes wrong or for the red error text.';
const HIDDEN = 'You cannot see the sketch right now, because the user has switched that off. If you need the code, say: click the name of the sketch below the text box.';

const tokens = text => Math.ceil(text.length / CHARS_PER_TOKEN);

/** Only what a new sketch has: small models take that for an example and say that they cannot see the sketch */
const isEmpty = text => /^(void(setup|loop)\(\)\{\})*$/.test(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '').replace(/\s+/g, ''));

/** Cut a long file around the place that matters */
function around(text, room, line = 0) {
    const max = Math.floor(room * CHARS_PER_TOKEN);
    if (text.length <= max) return text;
    const place = text.split('\n').slice(0, line).join('\n').length;
    const start = Math.max(0, Math.min(place - max / 2, text.length - max));
    const from = start ? text.indexOf('\n', start) + 1 : 0;
    const cut = text.slice(from, from + max);
    return `${from ? '// ... start left out\n' : ''}${cut}${from + max < text.length ? '\n// ... rest left out' : ''}`;
}

/**
 * @param {Object} options
 * @param {Object[]} options.messages - The chat: {role, content, error, pictures: [names]}
 * @param {boolean} options.sees - Can the model see pictures?
 * @param {Object|null} options.sketch - {name, text, line, selection, tabs: [{name, text}], board, problems: [text], libraries: [{name, text}]}
 * @param {number} options.context - Tokens that fit into the model
 * @returns {Object[]} Messages for the model
 */
function build({ messages, sketch, context, sees = true, hidden = false }) {
    let last = messages[messages.length - 1];
    // A very long paste must not push out the instructions and the answer
    const most = Math.floor((context - ANSWER_TOKENS) * 0.7 * CHARS_PER_TOKEN);
    if (last.content.length > most) {
        const half = Math.floor(most / 2);
        last = { ...last, content: `${last.content.slice(0, half)}\n... (the middle part is left out, it was too long) ...\n${last.content.slice(-half)}` };
    }
    // The newest pictures of the chat, but not more than fit
    const shown = new Map();
    let left = sees ? Math.min(MAX_PICTURES, Math.floor(context / 3 / PICTURE_TOKENS)) : 0;
    for (let i = messages.length - 1; i >= 0 && left > 0; i--) {
        const pictures = messages[i].error ? [] : (messages[i].pictures || []).slice(0, left);
        if (pictures.length) { shown.set(messages[i], pictures); left -= pictures.length; }
    }
    const rules = [RULES, sketch && SEES, hidden && HIDDEN, shown.size && PICTURE_RULE].filter(Boolean).join('\n');
    const withPictures = message => shown.has(message) ? { pictures: shown.get(message) } : {};
    let room = context - ANSWER_TOKENS - tokens(rules) - [...shown.values()].flat().length * PICTURE_TOKENS;
    let question = last.content;
    room -= tokens(last.content);

    if (sketch) {
        let space = Math.max(300, room * SKETCH_SHARE);
        const parts = [];
        const add = (title, text, limit, line) => {
            if (!text || limit < 60) return;
            const shown = around(text, limit, line);
            parts.push(`${title}:\n\`\`\`cpp\n${shown}\n\`\`\``);
            space -= tokens(shown) + 20;
        };
        if (sketch.board) parts.push(`Board: ${sketch.board}`);
        add(`This is my sketch ${sketch.name} as it is right now`, sketch.text, space, sketch.line);
        if (isEmpty(sketch.text)) parts.push('My sketch is still empty: it is only the setup() and loop() that every new sketch starts with. There is no mistake in it, because I have not written anything yet. Do not mention this unless I ask about my code.');
        if (sketch.problems?.length) parts.push(`Certain mistakes with pins that were found in it:\n${sketch.problems.join('\n')}`);
        if (sketch.selection) parts.push(`I have selected this part:\n\`\`\`cpp\n${around(sketch.selection, 400)}\n\`\`\``);
        for (const tab of sketch.tabs || []) add(`Other tab ${tab.name}`, tab.text, space);
        for (const library of sketch.libraries || []) add(`Functions that exist in ${library.name}`, library.text, Math.min(space, 700));
        // With the question, not in the rules: there it is read best, and the chat before it does not have to be read again
        question = `(Only for questions about my code:)\n${parts.join('\n\n')}\n\nMy question, about anything: ${last.content}`;
        room -= tokens(question) - tokens(last.content);
    }

    // Newest messages first until the room is used
    const before = messages.slice(0, -1).filter(message => !message.error && message.content);
    // When it is full, the older half goes at once. One by one, the model would have to read the whole chat again for every question.
    let start = 0, sum = 0;
    const cost = message => tokens(message.content) + 8;
    before.forEach((message, index) => {
        sum += cost(message);
        if (sum > room) while (start <= index && sum > room / 2) sum -= cost(before[start++]);
    });
    const kept = before.slice(start).map(message => ({ role: message.role, content: message.content, ...withPictures(message) }));
    while (kept[0]?.role === 'assistant') kept.shift();
    return [{ role: 'system', content: rules }, ...kept, { role: 'user', content: question, ...withPictures(messages[messages.length - 1]) }];
}

module.exports = { build, tokens, around };
