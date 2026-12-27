(() => {
    'use strict';
    const part = (layer, build) => AIduinoThemes.part('chrome-dragon', layer, build); let dragon = null;
    const put = (node, x, y, w, h) => Object.assign(node.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    part('art', tools => {
        tools.picture('<div class="ai-picture"></div>');
        // Over the frames, under every letter. He is as tall as the window and holds on to the right edge of the editor.
        const layer = tools.layerNode('cd-dragon', { under: true, z: -2, html: '<div></div>' }); dragon = layer.firstElementChild; tools.onDispose(() => { dragon = null; });
        tools.onPlaces(({ main: m }) => { layer.style.display = m ? '' : 'none'; if (!m) return; const s = Math.min(innerHeight, innerWidth * .56, (m.w + 60) * .82), w = s * .9851; put(dragon, m.x + m.w + 31 + s * .03 - w, (innerHeight - s) * .3 - s * .1303, w, w * 2818 / 2200); });
    });
    part('frame', tools => {
        const names = ['side', 'main', 'bottom', 'right'], boxes = tools.layerNode('cd-boxes', { under: true, z: -3, html: names.map(name => `<div class="cd-box ${name}"></div>`).join('') });
        tools.onPlaces(places => names.forEach((name, i) => { const r = places[name], node = boxes.children[i]; node.style.display = r ? '' : 'none'; if (r) put(node, r.x - 9, r.y - 9, r.w + 18, r.h + 18); }));
    });
})();
