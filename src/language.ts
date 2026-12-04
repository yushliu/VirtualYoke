import { english } from './english';

type Language = 'zh-CN' | 'en';
const preference = 'gestureflight.language';
const sources = new Map<Node, string>();
const attributes: { element: Element; name: string; source: string }[] = [];
const pickers: HTMLButtonElement[] = [];
const han = /\p{Script=Han}/u;
let language: Language = 'zh-CN';

const templates = Object.entries(english).filter(([source]) => source.includes('{0}')).map(([source, target]) => ({
  pattern: new RegExp('^' + source.split(/\{\d+\}/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)') + '$'),
  target,
}));

// Translate complete messages first. Compound readouts use the same messages on separate lines or fields.
function toEnglish(source: string): string {
  if (!han.test(source)) return source;
  const key = source.trim();
  let result = english[key];
  if (result === undefined) {
    const separator = key.includes('\n') ? '\n' : key.includes(' · ') ? ' · ' : '';
    if (separator) result = key.split(separator).map(toEnglish).join(separator);
    else {
      for (const { pattern, target } of templates) {
        const match = pattern.exec(key);
        if (match) {
          result = target.replace(/\{(\d+)\}/g, (_, i: string) => toEnglish(match[Number(i) + 1]!));
          break;
        }
      }
    }
  }
  return result === undefined ? source : source.replace(key, () => result!);
}
export function translate(source: string) {
  return language === 'en' ? toEnglish(source) : source;
}

// Retain source copy so a stopped camera, paused flight, or completed capture can switch immediately.
export function setText(node: Node, source: string) {
  if (sources.get(node) === source) return;
  if (han.test(source)) sources.set(node, source);
  else sources.delete(node);
  const value = translate(source);
  if (node.textContent !== value) node.textContent = value;
}

export function localizeMarkup(root: Element) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const source = node.textContent ?? '';
    if (han.test(source) && !node.parentElement?.closest('[data-language-picker],textarea,script,style')) setText(node, source);
  }
  for (const name of ['aria-label', 'placeholder', 'title']) {
    for (const element of root.querySelectorAll('[' + name + ']')) {
      const source = element.getAttribute(name)!;
      if (han.test(source)) {
        attributes.push({ element, name, source });
        element.setAttribute(name, translate(source));
      }
    }
  }
}

// Keep exported reports as snapshots. Only application-authored messages change language.
export function reportView(field: HTMLTextAreaElement, signal?: AbortSignal) {
  let snapshot = '';
  function render() {
    if (language !== 'en' || !snapshot) {
      field.value = snapshot;
      return;
    }
    field.value = JSON.stringify(JSON.parse(snapshot), (key, value: unknown) => {
      if ((key === 'reason' || key === 'action') && typeof value === 'string') return translate(value);
      if (key === 'interruptions' && Array.isArray(value)) return value.map(translate);
      return value;
    }, 2);
  }
  document.addEventListener('gestureflight-language', render, signal ? { signal } : undefined);
  return (report?: object) => {
    snapshot = report ? JSON.stringify(report, null, 2) : '';
    render();
  };
}

function renderLanguage() {
  document.documentElement.lang = language;
  for (const [node, source] of sources) {
    if (!node.isConnected) sources.delete(node);
    else node.textContent = translate(source);
  }
  for (const { element, name, source } of attributes) element.setAttribute(name, translate(source));
  for (const button of pickers) button.setAttribute('aria-pressed', String(button.lang === language));
  document.dispatchEvent(new Event('gestureflight-language'));
}
export function mountLanguage() {
  if (pickers.length) return;
  try { language = localStorage.getItem(preference) === 'en' ? 'en' : 'zh-CN'; } catch { /* Use Chinese for this session. */ }
  for (const group of document.querySelectorAll('[data-language-picker]')) {
    for (const [lang, label] of [['zh-CN', '中文'], ['en', 'English']] as const) {
      const button = document.createElement('button');
      button.type = 'button';
      button.lang = lang;
      button.textContent = label;
      button.addEventListener('click', () => {
        if (language === lang) return;
        language = lang;
        try { localStorage.setItem(preference, lang); } catch { /* The switch still works in memory. */ }
        renderLanguage();
      });
      group.append(button);
      pickers.push(button);
    }
  }
  localizeMarkup(document.documentElement);
  renderLanguage();
}
