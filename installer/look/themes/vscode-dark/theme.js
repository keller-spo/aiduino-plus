/*
 * VS Code Dark
 * Not a design, only the plain look of a modern editor: panels with thin edges and quiet colours.
 * The colours of the window and of the code, the size of the letters, the cursor and the selection. The edges are in installer/look/aiduino-look.css.
 */
AIduinoThemes.define({
    id: 'vscode-dark', name: 'VS Code Dark', type: 'dark', group: 'Simple', words: 'plain simple vs code visual studio dark black', mood: 'Panels with thin edges, dark', layers: ['ui', 'syntax', 'codeFont', 'caret', 'selection'],
    // Measured in VS Code with 15 points: letters 8.25 wide, lines 26 high. Relative to the 14 of Arduino IDE, so the size in the preferences still counts.
    fonts: { code: { family: 'Consolas', fallback: "'Cascadia Mono', 'Droid Sans Mono', monospace", size: 15 / 14, line: 26 / 15 } },
    caret: { cursorStyle: 'block', cursorBlinking: 'blink', cursorSmoothCaretAnimation: 'off' },
    selection: { renderLineHighlight: 'none', renderWhitespace: 'selection' },
    // Everything lies on one colour, as in VS Code. The lines are all that parts the panels, so they can be soft.
    colors: {
        text: '#cecbcc', dim: '#969394', lines: '#666464', line: '#2c2b2b', editor: '#181818', frame: '#181818', panel: '#181818', raised: '#2e2c2c', popup: '#1f1f1f', input: '#212020', terminal: '#181818', terminalText: '#cecbcc',
        accent: '#f6c89f', accentHover: '#ffd9b8', onAccent: '#101010', link: '#f6c89f', selected: '#ffffff', selectedHint: '#f6c89f', selection: '#3a3a3a', caret: '#87faa5', error: '#ec8683', warning: '#f6b963', ok: '#8efbe5', status: '#a9a6a7'
    },
    syntax: { text: '#ffffff', comment: '#858384', keyword: '#a9a6a7', type: '#f6c89f', call: '#f6c89f', string: '#8efbe5', number: '#f6c89f', macro: '#a9a6a7', name: '#ffffff', mark: '#cecbcc' }
});
