/*
 * AI.duino Plus - The bridge between the themes and Arduino IDE (Apache License 2.0)
 *
 * Colour themes, editor options, verify and upload, the plotter window and the Themes tab.
 * Everything goes through the services of the IDE itself. Nothing is written into the settings of the user.
 */
(() => {
    'use strict';
    const themes = window.AIduinoThemes, stage = window.AIduinoStage;

    /** find and named: how aiduino-menu.js finds a service of the IDE. measure: lets the panels fit again. */
    themes.attach = async ({ find, can, named, measure, commands }) => {
        const service = find(can('setCurrentTheme', 'getThemes')), factory = find(can('registerParsedTheme')), registry = factory.monacoThemeRegistry;
        const plain = value => JSON.parse(JSON.stringify(value));

        // ----- Colours. A colour theme is put together from the window colours of one theme and the code colours of another. -----
        const OURS = 'aiduino-mix', configured = service.getConfiguredTheme;
        let number = 0, mine = null, drop = null, colourKey = '', users = null;
        service.getConfiguredTheme = function () { const own = configured.call(service); return mine && service.tryGetTheme(mine) || own; };
        const usersTheme = () => configured.call(service) ?? service.defaultTheme;
        function dataOf(theme) {
            // What the IDE has made of the theme of the user: rules like { token, foreground } and a list of colours
            const data = registry.getThemeData?.(theme.id) ?? registry.getThemeData?.(factory.constructor.toCssSelector?.(theme.id) ?? theme.id) ?? {};
            const colors = {}; for (const [name, value] of Object.entries(data.colors ?? {})) colors[name] = typeof value === 'string' ? value : value?.toString?.() ?? value;
            const tokenColors = (data.rules ?? []).filter(rule => rule.token !== undefined).map(rule => ({ scope: rule.token || undefined, settings: { ...(rule.foreground && { foreground: `#${String(rule.foreground).replace('#', '')}` }), ...(rule.fontStyle !== undefined && { fontStyle: rule.fontStyle }) } }));
            return { colors, tokenColors, type: theme.type === 'light' ? 'light' : 'dark' };
        }
        function colours(ui, syntax) {
            users = usersTheme();
            const key = JSON.stringify([ui, syntax, ui && syntax ? '' : users.id, themes.colours.key]);
            if (key === colourKey) return; colourKey = key;
            if (!ui && !syntax) { mine = null; service.setCurrentTheme(users.id, false); const old = drop; drop = null; old?.dispose(); return; }
            const stock = ui && syntax ? null : dataOf(users), look = ui ? themes.theme(ui) : null, code = syntax ? themes.theme(syntax) : null;
            const type = look ? look.type : stock.type, colors = { ...(look ? window.AIduinoColours.window(look) : stock.colors) };
            let tokenColors = plain(code ? window.AIduinoColours.code(code) : stock.tokenColors);
            if (ui !== syntax) {
                const back = String(colors['editor.background'] ?? (type === 'light' ? '#ffffff' : '#1f272a')).slice(0, 7);
                for (const rule of tokenColors) if (rule.settings?.foreground) rule.settings.foreground = themes.legible(rule.settings.foreground.slice(0, 7), back);
                if (code) colors['editor.foreground'] = themes.legible(code.syntax.text, back);
                else if (colors['editor.foreground']) colors['editor.foreground'] = themes.legible(String(colors['editor.foreground']).slice(0, 7), back);
            }
            const id = `${OURS}-${++number}`, old = drop;
            // Not with registerParsedTheme: that would keep the theme in the database of the IDE, which then finds it at the next start and takes it for a lost one
            const data = registry.register({ name: id, type, colors, tokenColors }, undefined, id, type === 'light' ? 'vs' : 'vs-dark');
            drop = service.register({ id, label: 'AI.duino Plus Themes', type: type === 'light' ? 'light' : 'dark', editorTheme: data.name });
            mine = id; service.setCurrentTheme(id, false); old?.dispose();
        }
        // Somebody picks another colour theme in the preferences: then that one counts. Not in the first seconds, when the IDE is still reading its settings.
        const preferences = find(named('PreferenceService')), started = performance.now(); let known;
        preferences.onPreferenceChanged?.(event => {
            if (event.preferenceName !== 'workbench.colorTheme') return;
            const value = preferences.get('workbench.colorTheme'), other = known !== undefined && value !== known; known = value;
            if (mine && other && performance.now() - started > 20000) themes.change(mix => { mix.layers.ui = false; mix.layers.syntax = false; });
        });
        known = preferences.get('workbench.colorTheme');

        // ----- The right side: Claude Code and Local AI in the colours of the design. -----
        // Nobody has to draw that for each design: the quiet colours of VS Code say how light or dark each part is, and the design says between which two colours. So everything stays as readable as it was.
        try {
            const quiet = Object.fromEntries(await Promise.all(['light', 'dark'].map(async type => [type, window.AIduinoColours.window(await themes.load(`vscode-${type}`))]))), name = id => id.replace(/\./g, '-');
            const rgb = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)), hex = parts => `#${parts.map(one => Math.round(Math.max(0, Math.min(255, one))).toString(16).padStart(2, '0')).join('')}`, light = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b, mix = (a, b, part) => a.map((one, i) => one + (b[i] - one) * part);
            const type = () => service.getCurrentTheme().type === 'light' ? 'light' : 'dark'; let key = '', made = null;
            const registry = find(can('getCurrentColor', 'getColors')), current = () => Object.fromEntries(['sideBar.background', 'editor.background', 'foreground', 'editor.foreground', 'focusBorder', 'button.background'].map(id => [id, solid((/^(focusBorder|button)/.test(id) && registry.getCurrentColor('arduino.toolbar.button.background')) || registry.getCurrentColor(id))]));
            const solid = value => { if (!value || /^#[0-9a-f]{6}/i.test(value)) return value; const parts = value.match(/^rgba?\(([^)]+)\)/)?.[1].split(/[ ,/]+/).map(Number); return parts ? hex(parts.slice(0, 3)) : undefined; };
            function palette() {
                const now = type(), plain = quiet[now], id = themes.source('ui') || service.getCurrentTheme().id, look = themes.source('ui') && themes.theme(id); if (/^vscode-/.test(id)) return plain;
                if (key === `${id}|${now}|${themes.colours.key}`) return made;
                // Without a design: the colours of Arduino IDE itself, or of any other theme that somebody has picked
                const own = look ? window.AIduinoColours.window(look) : current(), full = value => /^#[0-9a-f]{6}/i.test(value ?? ''), ground = rgb([own['sideBar.background'], own['editor.background'], plain['sideBar.background']].find(full)), text = rgb(themes.legible([own['foreground'], own['editor.foreground'], plain['foreground']].find(full).slice(0, 7), hex(ground), 7));
                const low = light(rgb(plain['sideBar.background'])), high = light(rgb(plain['foreground'])), end = now === 'light' ? [255, 255, 255] : [0, 0, 0], accent = [own['focusBorder'], own['button.background']].find(full) ?? hex(text);
                const result = {};
                for (const [what, value] of Object.entries(plain)) {
                    if (!full(value)) { result[what] = value; continue; }
                    const color = rgb(value), rest = value.slice(7), grey = Math.max(...color) - Math.min(...color) < 34;
                    if (!grey) { result[what] = /^(focusBorder|button\.|textLink|progressBar|badge\.|activityBarBadge|inputOption|list\.(active|focus|highlight)|tab\.|panelTitle)/.test(what) ? (/oreground/.test(what) ? themes.legible(accent.slice(0, 7), hex(ground)) : accent.slice(0, 7)) + rest : /oreground$/.test(what) && !rest ? themes.legible(value, hex(ground)) : value; continue; }
                    const part = (light(color) - low) / (high - low);
                    result[what] = hex(part < 0 ? mix(ground, end, Math.min(.35, -part * 2.5)) : part > 1 ? mix(text, end.map(one => 255 - one), Math.min(.5, part - 1)) : mix(ground, text, part)) + rest;
                    if (/oreground$/.test(what) && !rest && !/^(button|badge|activityBarBadge|inputOption)/.test(what)) result[what] = themes.legible(result[what], hex(ground), /disabled|placeholder|inactive/i.test(what) ? 3.2 : 4.5);
                }
                if (full(result['button.background'])) result['button.foreground'] = themes.contrast('#ffffff', result['button.background'].slice(0, 7)) >= 4.5 ? '#ffffff' : '#101010';
                key = `${id}|${now}|${themes.colours.key}`; return made = result;
            }
            const styles = document.createElement('style'), paint = () => { styles.textContent = `#theia-right-content-panel { ${Object.entries(palette()).map(([id, color]) => `--theia-${name(id)}: ${color};`).join(' ')} }`; };
            document.head.append(styles); paint(); service.onDidColorThemeChange?.(paint);
            // What is inside of them is a page of its own and gets its colours from here
            const pages = find(can('getThemeData', 'computeThemeData')), compute = pages.computeThemeData;
            pages.computeThemeData = function () { const data = compute.call(this), now = type(); for (const [id, color] of Object.entries(palette())) data.styles[`theia-${name(id)}`] = data.styles[`vscode-${name(id)}`] = color; return { ...data, activeThemeType: `vscode-${now}`, activeThemeName: `VS Code ${now === 'light' ? 'Light' : 'Dark'}` }; };
            pages.reset?.();
        } catch (error) { console.error('[AI.duino] Themes: right side', error); }

        // ----- Editors: font, cursor, selection. Options of the user are kept and come back. -----
        const editors = new Map(); let wanted = {};
        const OPTIONS = {
            font: theme => { const f = theme.fonts?.code; return f && { fontFamily: `"${f.family}", ${f.fallback ?? 'monospace'}`, fontLigatures: !!f.ligatures, letterSpacing: f.spacing ?? 0, fontWeight: String(f.weight ?? 'normal'), size: f.size ?? 1, lineHeight: f.line ?? 0 }; },
            caret: theme => theme.caret && { cursorStyle: 'line', cursorBlinking: 'smooth', cursorSmoothCaretAnimation: 'on', cursorWidth: 2, ...theme.caret },
            selection: theme => { const { text, ...options } = theme.selection ?? {}; void text; return { roundedSelection: true, renderLineHighlight: 'all', ...options }; }
        };
        const isOutput = editor => !!editor.getContainerDomNode?.()?.closest?.('#theia-bottom-content-panel');
        // The output has its own size as soon as somebody has changed one of the two with the wheel. Until then both follow the preferences.
        const OUT = 'aiduino.output.size'; let outSize = null; try { outSize = +localStorage.getItem(OUT) || null; } catch { /* then it follows the preferences */ }
        const keep = size => { outSize = size; try { localStorage.setItem(OUT, size); } catch { /* only for this time */ } };
        function dress(editor) {
            let own = editors.get(editor);
            if (!own) {
                own = { before: {}, set: {}, busy: false }; editors.set(editor, own);
                editor.onDidDispose(() => editors.delete(editor));
                // The IDE sets its options again after a change in the preferences
                editor.onDidChangeConfiguration(() => {
                    if (own.busy) return; const raw = editor.getRawOptions(); let changed = false;
                    for (const name of Object.keys(own.set)) if (raw[name] !== own.set[name]) { own.before[name] = raw[name]; changed = true; }
                    if (changed) dress(editor);
                });
            }
            const raw = editor.getRawOptions(), next = {};
            const user = name => name === 'fontSize' && outSize && isOutput(editor) ? outSize : name in own.before ? own.before[name] : raw[name]; if (outSize && isOutput(editor)) next.fontSize = outSize;
            for (const [kind, id] of Object.entries(wanted)) {
                const values = id && OPTIONS[kind](themes.theme(id)); if (!values || (kind !== 'font' && isOutput(editor))) continue;
                for (const [name, value] of Object.entries(values)) if (name !== 'size' && !(name === 'lineHeight' && !value)) next[name] = value;
                if (kind === 'font') { const size = user('fontSize') ?? 14; next.fontSize = Math.round(size * values.size * 2) / 2; if (values.lineHeight) next.lineHeight = Math.round(next.fontSize * values.lineHeight); }
            }
            const update = {};
            for (const name of Object.keys(own.set)) if (!(name in next)) { update[name] = own.before[name]; delete own.before[name]; }
            for (const [name, value] of Object.entries(next)) { if (!(name in own.before)) own.before[name] = raw[name]; if (raw[name] !== value) update[name] = value; }
            own.set = next;
            if (Object.keys(update).length) { own.busy = true; try { editor.updateOptions(update); } finally { own.busy = false; } }
        }
        // Selected letters in another colour, for themes that turn the selection around (like a terminal). The editor cannot do that by itself.
        const inverse = new WeakMap();
        function turn(editor) {
            if (!inverse.has(editor)) { inverse.set(editor, editor.createDecorationsCollection()); editor.onDidChangeCursorSelection(() => turn(editor)); editor.onDidDispose(() => inverse.delete(editor)); }
            const text = wanted.selection && themes.theme(wanted.selection)?.selection?.text, marks = inverse.get(editor);
            if (!text) { if (marks.length) marks.clear(); document.documentElement.style.removeProperty('--ai-selected'); return; }
            document.documentElement.style.setProperty('--ai-selected', text);
            marks.set((editor.getSelections() ?? []).filter(range => !range.isEmpty()).slice(0, 50).map(range => ({ range, options: { description: 'aiduino-selected', inlineClassName: 'ai-selected' } })));
        }

        // Where the code ends on the right. There the loud part of the picture starts (uEdge in stage.js) and the veil gets thinner (base.css).
        const measured = new WeakMap();
        function reach(editor) {
            const host = editor.getContainerDomNode?.()?.closest?.('.theia-editor'); if (!host || !document.documentElement.classList.contains('ai-art')) return;
            const model = editor.getModel(), info = editor.getLayoutInfo(); if (!model) return;
            // It ends behind the longest usual line of the whole file, so nothing moves while you scroll. Lines that reach into it get an outline (ai-over in base.css).
            const wide = editor.getOption(window.monaco.editor.EditorOption.fontInfo).typicalHalfwidthCharacterWidth, tab = model.getOptions().tabSize, count = Math.min(model.getLineCount(), 5000), long = [];
            const size = line => { const text = model.getLineContent(line); if (!text.includes('\t')) return text.length; let at = 0; for (const letter of text) at += letter === '\t' ? tab - at % tab : 1; return at; };
            const all = Array.from({ length: count }, (_, i) => size(i + 1)), sorted = all.filter(Boolean).sort((a, b) => a - b), usual = sorted[Math.floor((sorted.length - 1) * .96)] ?? 0, longest = sorted.at(-1) ?? 0;
            const edge = stage.code(host, info.contentLeft + (longest - usual < 9 || info.contentLeft + longest * wide < host.clientWidth * .5 ? longest : usual) * wide), part = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ai-out-wrap')) || .48, open = document.querySelector('#theia-right-content-panel')?.offsetWidth > 60, fits = Math.floor((Math.min(edge - 14, host.clientWidth * part * (open ? .86 : 1)) - info.contentLeft) / wide);
            host.style.setProperty('--ai-code-end', `${edge - 34}px`); all.forEach((n, i) => { if (n > fits && long.length < 400) { long.push({ range: new window.monaco.Range(i + 1, 1, i + 1, model.getLineMaxColumn(i + 1)), options: { description: 'aiduino-over', inlineClassName: 'ai-over' } }); } });
            if (!strips.has(editor)) strips.set(editor, editor.createDecorationsCollection()); const marks = strips.get(editor), key = long.map(one => `${one.range.startLineNumber}:${one.range.startColumn}:${one.range.endColumn}`).join(); if (marks.key !== key) { marks.key = key; long.length ? marks.set(long) : marks.clear(); }
        }
        const strips = new WeakMap(), wrapped = new WeakMap();
        // Lines in the output end a bit before the picture and go on in the next line. --ai-out-wrap: which part of the width is free for them.
        function wrap(editor) {
            const root = document.documentElement, part = root.classList.contains('ai-art') ? parseFloat(getComputedStyle(root).getPropertyValue('--ai-out-wrap')) || .48 : 0, open = part < .9 && document.querySelector('#theia-right-content-panel')?.offsetWidth > 60, before = wrapped.get(editor), info = editor.getLayoutInfo(); if (info.width < 60) return;
            if (!part) { if (before) { wrapped.delete(editor); editor.updateOptions(before.own); } return; }
            const wide = editor.getOption(window.monaco.editor.EditorOption.fontInfo).typicalHalfwidthCharacterWidth, columns = Math.max(36, Math.floor((info.width * part * (open ? .86 : 1) - info.contentLeft) / wide)); if (before?.columns === columns) return;
            const raw = editor.getRawOptions(); wrapped.set(editor, { columns, own: before?.own ?? { wordWrap: raw.wordWrap ?? 'off', wordWrapColumn: raw.wordWrapColumn ?? 80, wrappingIndent: raw.wrappingIndent ?? 'same' } });
            editor.updateOptions({ wordWrap: 'bounded', wordWrapColumn: columns, wrappingIndent: 'indent' });
        }
        function follow(editor) {
            if (measured.has(editor)) return; let timer = 0; const soon = () => { clearTimeout(timer); timer = setTimeout(() => { if (stage.moving) soon(); else if (isOutput(editor)) wrap(editor); else reach(editor); }, 140); }; measured.set(editor, soon);
            editor.onDidScrollChange(soon); editor.onDidChangeModelContent(soon); editor.onDidLayoutChange(soon); editor.onDidChangeModel(soon); soon();
        }
        async function editor(ids) {
            wanted = ids;
            const font = ids.font && themes.theme(ids.font)?.fonts?.code;
            // The letters have to be there before the editor measures them, otherwise the cursor stands beside the text
            if (font) { await Promise.all(['400', '700'].map(weight => document.fonts.load(`${weight} 16px "${font.family}"`).catch(() => { }))); window.monaco.editor.remeasureFonts(); }
            for (const one of window.monaco.editor.getEditors()) { dress(one); turn(one); follow(one); measured.get(one)(); }
        }
        window.monaco.editor.onDidCreateEditor(one => setTimeout(() => { follow(one); if (Object.values(wanted).some(Boolean) || (outSize && isOutput(one))) { dress(one); turn(one); } }));
        document.fonts.addEventListener?.('loadingdone', () => { if (wanted.font) window.monaco.editor.remeasureFonts(); });

        // ----- Verify and upload. The functions of the IDE run as always, we only listen. -----
        const busy = stage.busy, verify = find(can('verifySketch')), upload = find(can('uploadSketch'));
        let failed = false, uploading = false;
        for (const one of new Set([verify, upload])) { const handle = one.handleError; one.handleError = function (...all) { failed = true; return handle.apply(this, all); }; }
        const verifySketch = verify.verifySketch;
        verify.verifySketch = async function (...all) {
            if (uploading) return verifySketch.apply(this, all);
            failed = false; busy.set('running', 'verify');
            const result = await verifySketch.apply(this, all);
            busy.set(result ? 'success' : failed ? 'failure' : 'idle'); return result;
        };
        const uploadSketch = upload.uploadSketch, doWithProgress = upload.doWithProgress; let sent = false;
        upload.doWithProgress = async function (...all) { const result = await doWithProgress.apply(this, all); if (uploading && result) sent = true; return result; };
        upload.uploadSketch = async function (...all) {
            if (uploading) return uploadSketch.apply(this, all);
            uploading = true; failed = sent = false; busy.set('running', 'upload');
            try { return await uploadSketch.apply(this, all); } finally { uploading = false; busy.set(sent ? 'success' : failed ? 'failure' : 'idle'); }
        };
        try {
            const messages = find(can('reportProgress', 'showProgress')), report = messages.reportProgress;
            messages.reportProgress = function (id, update, ...more) { const work = update?.work; if (work?.total) busy.step(work.done / work.total); return report.call(this, id, update, ...more); };
        } catch { /* then the bars run without a number */ }

        // ----- The plotter is a window of its own. It gets the name of the theme with its address. -----
        try {
            const plotter = find(can('startPlotter'));
            const address = url => { const id = themes.source('plotter'); return id ? `${url}&aiduino=${id}${themes.options.calm ? '&calm=1' : ''}` : url; };
            Object.defineProperty(plotter, '_plotterUrl', { configurable: true, get() { return this.aiduinoUrl; }, set(url) { this.aiduinoUrl = url && address(url); } });
        } catch { /* the plotter stays as it is */ }

        // Ctrl and the wheel of the mouse: bigger or smaller letters, only where the mouse is. The size of the code is kept in the preferences.
        let goal = 0, later = 0;
        document.addEventListener('wheel', event => {
            if (!event.ctrlKey || !event.deltaY || !event.target.closest?.('.monaco-editor')) return; event.preventDefault(); event.stopPropagation();
            const code = preferences.get('editor.fontSize', 14), step = size => Math.max(8, Math.min(40, size - Math.sign(event.deltaY)));
            if (event.target.closest('#theia-bottom-content-panel')) { keep(step(outSize ?? code)); for (const one of window.monaco.editor.getEditors()) if (isOutput(one)) dress(one); return; }
            if (!outSize) keep(code);
            goal = step(goal || code);
            // At once, the preferences follow when they are written
            for (const one of window.monaco.editor.getEditors()) { if (isOutput(one) || !one.getContainerDomNode?.()?.closest?.('#theia-main-content-panel')) continue; const own = editors.get(one); if (own && 'fontSize' in own.set) { own.before.fontSize = goal; dress(one); } else one.updateOptions({ fontSize: goal }); }
            if (later) return;
            later = setTimeout(() => { const size = goal; later = 0; preferences.set('editor.fontSize', size, 1).finally(() => { if (!later) goal = 0; }); }, 50);
        }, { capture: true, passive: false });

        await themes.connect({ colours, editor, measure, users: () => dataOf(usersTheme()) });
    };
})();
