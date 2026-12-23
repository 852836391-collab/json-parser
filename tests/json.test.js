const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const html = require('node:fs').readFileSync('index.html', 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function page(value) {
    const nodes = {};
    const copied = [];
    const document = {
        getElementById(id) {
            return nodes[id] ??= {
                style: {}, addEventListener(event, fn) { this[event] = fn; }
            };
        },
        querySelector() { return null; },
        createElement() { return {style: {}}; },
        body: {appendChild() {}}
    };
    const clipboard = {async writeText(text) { copied.push(text); }};
    vm.runInNewContext(script, {document, navigator: {clipboard}, setTimeout() {}});
    nodes.jsonInput.value = value;
    return {...nodes, copied};
}

test('format, copy and compress retain exact numbers and duplicate keys', () => {
    const raw = '{"id":9007199254740993,"id":1e400,"x":-0}';
    const p = page(raw);
    p.parseBtn.click();
    assert.match(p.jsonInput.value, /\n  "id": 9007199254740993,/);
    p.copyResultBtn.click();
    assert.deepEqual(p.copied, [p.jsonInput.value]);
    p.compressBtn.click();
    assert.equal(p.jsonInput.value, raw);
});

test('preview preserves string content and highlights array values', () => {
    const raw = ['a:123', 'a:true', 'x" : null', 'a\\b', [], {}, true, null, 42];
    const p = page(JSON.stringify(raw));
    p.parseBtn.click();
    const preview = p.jsonPreview.innerHTML;
    assert.equal(preview.replace(/<\/?span[^>]*>/g, ''), JSON.stringify(raw, null, 2));
    assert.match(preview, /json-number">42/);
});

test('valid strings can contain status words', () => {
    const p = page('"无效"');
    p.copyResultBtn.click();
    assert.deepEqual(p.copied, ['"无效"']);
});

test('empty or malformed input never copies old preview', () => {
    const p = page('');
    p.jsonPreview.innerText = '123';
    p.copyResultBtn.click();
    p.jsonInput.value = '{';
    p.copyResultBtn.click();
    assert.deepEqual(p.copied, []);
    p.parseBtn.click();
    assert.ok(p.errorContainer.textContent.includes('解析错误'));
});

test('strings with markup, whitespace and delimiters stay intact', () => {
    const p = page(' [ "<b>, : ] &" ] ');
    p.compressBtn.click();
    assert.equal(p.jsonInput.value, '["<b>, : ] &"]');
    assert.match(p.jsonPreview.innerHTML, /&lt;b&gt;, : \] &amp;/);
});
