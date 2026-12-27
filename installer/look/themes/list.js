/* AI.duino Plus - All themes, in the order of the Themes tab. Written by tools/themes/build.mjs. The files of a theme are only loaded when it is needed. */
AIduinoThemes.register([
    {"id":"vscode-light","name":"VS Code Light","group":"Simple","type":"light","words":"plain simple vs code visual studio light white","mood":"Panels with thin edges, light","only":["ui","syntax","codeFont","caret","selection"]},
    {"id":"vscode-dark","name":"VS Code Dark","group":"Simple","type":"dark","words":"plain simple vs code visual studio dark black","mood":"Panels with thin edges, dark","only":["ui","syntax","codeFont","caret","selection"]}
], {
    "vscode-dark": [{"name":"Classic","syntax":{"keyword":"#569cd6","type":"#4ec9b0","call":"#dcdcaa","string":"#ce9178","number":"#b5cea8","macro":"#b5cea8","text":"#d4d4d4","name":"#d4d4d4","mark":"#d4d4d4","comment":"#6a9955"},"colors":{"caret":"#aeafad","selection":"#264f78"}}],
    "vscode-light": [{"name":"Classic","syntax":{"keyword":"#0000ff","type":"#247a93","call":"#795e26","string":"#a31515","number":"#098154","macro":"#098154","text":"#1f1f1f","name":"#1f1f1f","mark":"#1f1f1f","comment":"#008000"},"colors":{"caret":"#000000","selection":"#add6ff"}}]
});
