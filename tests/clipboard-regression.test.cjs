// Run with: node --test tests/clipboard-regression.test.cjs
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const makeHarness = function (html) {
  const elements = new Map();
  const writes = [];
  function element() {
    const handlers = {};
    let markup = '', plain = '';
    return {
      value: '', className: '', style: {},
      get innerHTML() { return markup; },
      set innerHTML(value) { markup = value; plain = value.replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt);/g, x => ({'&amp;':'&','&lt;':'<','&gt;':'>'}[x])); },
      get textContent() { return plain; },
      set textContent(value) { plain = value; markup = value; },
      addEventListener(type, fn) { (handlers[type] ??= []).push(fn); },
      dispatch(type, e = {}) { for (const fn of handlers[type] ?? []) fn(e); },
      click() { this.dispatch('click'); },
      remove() {}
    };
  }
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
    createElement: element,
    querySelector() { return null; },
    body: { appendChild() {} }
  };
  const navigator = {clipboard: {writeText(value) { writes.push(value); return Promise.resolve(); }}};
  const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
  new Function('document','navigator','setTimeout',script)(document,navigator,()=>{});
  const get = id => document.getElementById(id);
  const edit = value => { get('jsonInput').value = value; get('jsonInput').dispatch('input'); };
  const click = id => get(id).click();
  return {get,edit,click,writes,navigator};
};
const cases = [
  ["copy after edit refreshes preview without rewriting editor", h=>{
    h.edit('{"id":1}');h.click('parseBtn');h.edit('{"id":2}');
    if(h.get('statusBadge').className!=='neutral-status') throw Error('stale status');
    h.click('copyResultBtn');
    if(h.writes[0]!=='{\n  "id": 2\n}'||h.writes[0]!==h.get('jsonPreview').textContent||h.get('jsonInput').value!=='{"id":2}'||h.get('statusBadge').className!=='valid-status')throw Error('copy mismatch');
  }],
  ["invalid edit rejects copy and updates error", h=>{
    h.edit('{"id":1}');h.click('parseBtn');h.edit('{"id":');h.click('copyResultBtn');
    if(h.writes.length||h.get('statusBadge').className!=='invalid-status'||h.get('errorContainer').style.display!=='block'||h.get('statsInfo').textContent!=='')throw Error('invalid copied or stale');
  }],
  ["clear or whitespace never copies previous text", h=>{
    h.edit('true');h.click('parseBtn');h.edit('  ');h.click('copyResultBtn');
    if(h.writes.length||h.get('statusBadge').className!=='neutral-status')throw Error('empty copied');
    h.edit('true');h.click('parseBtn');h.click('clearBtn');h.click('copyResultBtn');
    if(h.writes.length||h.get('jsonInput').value!=='')throw Error('clear failed');
  }],
  ["large integers exponents escapes duplicates and markup preserved", h=>{
    const raw=String.raw`{"n":900719925474099312345,"e":1.2300e+04,"s":"\u0061\/<&>","d":1,"d":2}`;
    h.edit(raw);h.click('copyResultBtn');
    const expected=String.raw`{
  "n": 900719925474099312345,
  "e": 1.2300e+04,
  "s": "\u0061\/<&>",
  "d": 1,
  "d": 2
}`;
    if(h.writes[0]!==expected||h.get('jsonPreview').textContent!==expected)throw Error('tokens changed');
    h.click('compressBtn');if(h.get('jsonInput').value!==raw)throw Error('compact changed tokens');
    h.click('copyResultBtn');if(h.writes[1]!==expected)throw Error('copy after compression');
  }],
  ["clipboard unavailable still refreshes visible result", h=>{
    h.edit('1');h.click('parseBtn');h.edit('2');delete h.navigator.clipboard;h.click('copyResultBtn');
    if(h.get('jsonPreview').textContent!=='2'||h.get('statusBadge').className!=='valid-status'||h.writes.length)throw Error('preview did not refresh');
  }],
  ["sample and Ctrl+Enter still render valid input", h=>{
    h.click('sampleBtn');if(h.get('statusBadge').className!=='valid-status')throw Error('sample broken');
    h.edit('[1,2]');let prevented=false;h.get('jsonInput').dispatch('keydown',{ctrlKey:true,key:'Enter',preventDefault(){prevented=true}});
    if(!prevented||h.get('jsonInput').value!=='[\n  1,\n  2\n]'||h.get('statusBadge').className!=='valid-status')throw Error('shortcut broken');
  }]
];
for (const [name, run] of cases) test(name, () => run(makeHarness(html)));
