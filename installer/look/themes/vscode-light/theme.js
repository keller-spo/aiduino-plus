/*
 * VS Code Light
 * Not a design, only the plain look of a modern editor: panels with thin edges and quiet colours.
 * The colours of the window and of the code, the size of the letters, the cursor and the selection. The edges are in installer/look/aiduino-look.css.
 */
AIduinoThemes.define({
    id: 'vscode-light', name: 'VS Code Light', type: 'light', group: 'Simple', words: 'plain simple vs code visual studio light white', mood: 'Panels with thin edges, light', layers: ['ui', 'syntax', 'codeFont', 'caret', 'selection'],
    // Measured in VS Code with 15 points: letters 8.25 wide, lines 26 high. Relative to the 14 of Arduino IDE, so the size in the preferences still counts.
    fonts: { code: { family: 'Consolas', fallback: "'Cascadia Mono', 'Droid Sans Mono', monospace", size: 15 / 14, line: 26 / 15 } },
    caret: { cursorStyle: 'block', cursorBlinking: 'blink', cursorSmoothCaretAnimation: 'off' },
    selection: { renderLineHighlight: 'none', renderWhitespace: 'selection' },
    // Everything lies on one colour, as in VS Code. The lines are all that parts the panels, so they can be soft.
    colors: {
        text: '#33302f', dim: '#66615f', lines: '#8d8886', line: '#eae7e5', editor: '#fdfcfc', frame: '#fdfcfc', panel: '#fdfcfc', raised: '#f3e4d8', popup: '#ffffff', input: '#ffffff', terminal: '#fdfcfc', terminalText: '#33302f',
        accent: '#9c4f14', accentHover: '#b8611c', onAccent: '#ffffff', link: '#9c4f14', selected: '#2a1a0e', selectedHint: '#8a4310', selection: '#e6e6e6', caret: '#1f8a48', error: '#b3261e', warning: '#8a5a00', ok: '#0b6e5e', status: '#5c5755'
    },
    syntax: { text: '#1f1c1b', comment: '#746e6b', keyword: '#6b6562', type: '#9c4f14', call: '#9c4f14', string: '#0b6e5e', number: '#9c4f14', macro: '#6b6562', name: '#1f1c1b', mark: '#4a4543' }
});
