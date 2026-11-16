// skin 的对话区标层逻辑自测：把 client.js 里真正的 markChatMain 抠出来，
// 喂给一棵假 DOM，验证"从 centerCol 往下、只顺着装着会话内容的子树走"这条路。
// 跑法：node test/mark-layers.test.mjs
//
// 覆盖：0.2.2-rc.3（centerCol > mainPanel > ConversationRoot）、0.2.1（无 mainPanel）、
// 空会话 hero、多层同色包裹、composerSeat 雾带（渐变，不该被收）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8');

function extract(name) {
  const start = src.indexOf(`function ${name}()`);
  if (start === -1) throw new Error(`client.js 里找不到 ${name}()`);
  let depth = 0;
  let i = src.indexOf('{', start);
  for (; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`${name}() 的大括号没闭合`);
}

const fnSrc = extract('markChatMain');
const anchors = src.match(/const CHAT_ANCHORS = ('[^']*');/);
if (anchors === null) throw new Error('client.js 里找不到 CHAT_ANCHORS');
const CHAT_ANCHORS = anchors[1].slice(1, -1);

// ---- 假 DOM：只实现 markChatMain 用到的那几个方法 ----
function matchSel(el, sel) {
  for (const raw of sel.split(',')) {
    const token = raw.trim();
    const m = token.match(/^\[([a-z-]+)(?:="([^"]*)")?\]$/);
    if (m === null) throw new Error(`不支持的伪选择器：${token}`);
    const [, attr, value] = m;
    if (el.attrs[attr] === undefined) continue;
    if (value !== undefined && el.attrs[attr] !== value) continue;
    return true;
  }
  return false;
}

function el(name, { bg = 'rgba(0, 0, 0, 0)', cls = '', attrs = {} } = {}) {
  return {
    name,
    className: cls,
    attrs: { ...attrs },
    bg,
    children: [],
    style: { removeProperty() {}, setProperty() {} },
    append(...kids) { for (const kid of kids) { kid.parent = this; this.children.push(kid); } return this; },
    matches(sel) { return matchSel(this, sel); },
    querySelector(sel) {
      for (const child of this.children) {
        if (matchSel(child, sel)) return child;
        const deep = child.querySelector(sel);
        if (deep !== null) return deep;
      }
      return null;
    },
    setAttribute(key, value) { this.attrs[key] = value; },
    removeAttribute(key) { delete this.attrs[key]; },
    get isConnected() { return true; },
  };
}

const BASE = 'rgb(255, 255, 255)';

function makeDoc() {
  const body = el('body');
  const all = (root, pred) => {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) { if (pred(child)) out.push(child); walk(child); }
    };
    walk(root);
    return out;
  };
  return {
    body,
    querySelector(sel) {
      if (sel === '[class*="centerCol"]') {
        return all(body, (node) => typeof node.className === 'string' && node.className.includes('centerCol'))[0] ?? null;
      }
      return body.querySelector(sel);
    },
    querySelectorAll(sel) {
      if (sel !== '[data-ys-chat-main]') throw new Error(`不支持的 querySelectorAll：${sel}`);
      return all(body, (node) => node.attrs['data-ys-chat-main'] !== undefined);
    },
  };
}

function run(fnBody, doc) {
  const factory = new Function('ctx', `
    const { document, getComputedStyle, CHAT_ANCHORS, computedBaseColor } = ctx;
    let chatNodesCache = [];
    ${fnBody}
    markChatMain();
    return chatNodesCache;
  `);
  return factory({ document: doc, getComputedStyle: (node) => ({ backgroundColor: node.bg }), CHAT_ANCHORS, computedBaseColor: () => BASE });
}

let failed = 0;

function scenario(title, build, expected) {
  const doc = makeDoc();
  doc.body.append(build().frame);
  const names = run(fnSrc, doc).map((node) => node.name);
  const ok = JSON.stringify(names) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${title}: ${JSON.stringify(names)}`);
  if (!ok) console.log(`      期望 ${JSON.stringify(expected)}`);
}

scenario('0.2.2-rc.3（centerCol > mainPanel > ConversationRoot）', () => {
  const frame = el('frame');
  const center = el('centerCol', { bg: BASE, cls: 'PIRFFq_centerCol' });
  const mainPanel = el('mainPanel', { cls: 'PIRFFq_mainPanel' });
  const root = el('root', { bg: BASE, cls: 'kiGsTW_root' });
  const scroll = el('scroll', { attrs: { 'data-conversation-scroll': '' } });
  scroll.append(el('turn', { attrs: { 'data-chat-turn': '0' } }));
  root.append(el('header'), scroll);
  mainPanel.append(root);
  center.append(mainPanel);
  frame.append(center);
  return { frame };
}, ['centerCol', 'root']);

scenario('0.2.1（没有 mainPanel）', () => {
  const frame = el('frame');
  const center = el('centerCol', { bg: BASE, cls: 'pI_x6G_centerCol' });
  const root = el('root', { bg: BASE, cls: 'abc123_root' });
  root.append(el('scroll', { attrs: { 'data-conversation-scroll': '' } }));
  center.append(root);
  frame.append(center);
  return { frame };
}, ['centerCol', 'root']);

scenario('空会话 hero（只有输入框）', () => {
  const frame = el('frame');
  const center = el('centerCol', { bg: BASE, cls: 'PIRFFq_centerCol' });
  const mainPanel = el('mainPanel');
  const heroRoot = el('heroRoot', { bg: BASE, cls: 'kiGsTW_root' });
  heroRoot.append(el('editor', { attrs: { contenteditable: 'true' } }));
  mainPanel.append(heroRoot);
  center.append(mainPanel);
  frame.append(center);
  return { frame };
}, ['centerCol', 'heroRoot']);

scenario('多层同色包裹', () => {
  const frame = el('frame');
  const center = el('centerCol', { bg: BASE, cls: 'X_centerCol' });
  const wrap = el('wrap', { bg: BASE });
  const root = el('root', { bg: BASE, cls: 'kiGsTW_root' });
  root.append(el('scroll', { attrs: { 'data-conversation-scroll': '' } }));
  wrap.append(root);
  center.append(wrap);
  frame.append(center);
  return { frame };
}, ['centerCol', 'wrap', 'root']);

scenario('composerSeat 雾带（渐变）不该被收', () => {
  const frame = el('frame');
  const center = el('centerCol', { bg: BASE, cls: 'X_centerCol' });
  const root = el('root', { bg: BASE, cls: 'kiGsTW_root' });
  const seat = el('composerSeat', { cls: 'kiGsTW_composerSeat' });
  seat.append(el('dock', { attrs: { 'data-composer-seat': '' } }));
  root.append(el('scroll', { attrs: { 'data-conversation-scroll': '' } }), seat);
  center.append(root);
  frame.append(center);
  return { frame };
}, ['centerCol', 'root']);

if (failed > 0) {
  console.log(`\n${failed} 项失败`);
  process.exit(1);
}
console.log('\n全部通过');
