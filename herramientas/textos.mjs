import { transform } from 'esbuild';
import { settleLanguage } from '../fuentes/idioma.js';
import catalogs from '../fuentes/textos/catalogo.js';

// Los dos idiomas viajan en cada página. El guion de la cabecera decide cuál
// antes de pintar; el de los textos va delante de la carga y lo comparten
// la maqueta y el juego, que se compilan con `sharedTexts` para no llevar
// cada uno su copia.
export async function languageScript() {
  const { code } = await transform('(' + settleLanguage + ')()', { minify: true, target: 'es2020' });
  return '<script>' + code.trim() + '</script>';
}

export function textsScript() {
  return (
    '<script>globalThis.cerlerTextos=' + JSON.stringify(catalogs).replaceAll('<', '\\u003c') + '</script>'
  );
}

export const sharedTexts = {
  name: 'textos',
  setup(build) {
    build.onResolve({ filter: /(^|\/)textos\/catalogo\.js$/ }, () => ({
      path: 'catalogo',
      namespace: 'textos',
    }));
    build.onLoad({ filter: /.*/, namespace: 'textos' }, () => ({
      contents: 'export default globalThis.cerlerTextos',
      loader: 'js',
    }));
  },
};

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0' };
const decode = (text) => text.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name) => entities[name]);

const VOID = new Set(['area', 'br', 'col', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);

// Los elementos del HTML según se cierran, cada uno con los trozos de texto
// que cuelgan de él y los id de donde está. Los iconos {{Nombre}} no son texto.
function* elements(html) {
  const open = [];
  for (const [token, slash, name, attributes] of html.matchAll(
    /<!--[\s\S]*?-->|<(\/?)([a-z][\w-]*)\b((?:"[^"]*"|[^">])*)>|[^<]+/gi
  )) {
    if (!name) {
      const text = token.startsWith('<') ? '' : decode(token.replace(/\{\{\w+\}\}/g, '')).trim();
      if (text) open.at(-1)?.own.push(text);
      continue;
    }
    if (slash) {
      while (open.length) {
        const el = open.pop();
        yield el;
        if (el.name === name) break;
      }
      continue;
    }
    const attr = (mark) => {
      const found = new RegExp('\\s' + mark + '="([^"]*)"').exec(attributes);
      return found && decode(found[1]);
    };
    const inside = [...(open.at(-1)?.inside ?? []), attr('id')].filter(Boolean);
    const el = { name, attr, inside, own: [] };
    if (VOID.has(name) || attributes.endsWith('/')) yield el;
    else open.push(el);
  }
}

const LABELS = [
  ['aria-label', 'data-t-aria'],
  ['title', 'data-t-title'],
];

// El HTML lleva el español escrito, para pintarlo sin esperar a nadie, y
// es.js es la referencia. Cada data-t, data-t-aria y data-t-title debe
// decir exactamente lo mismo que su clave, y la clave existir en los dos
// idiomas. Un elemento con data-t tiene un solo trozo de texto propio; a su
// lado puede llevar iconos y otros elementos.
export function checkMarkup(html, { es, en } = catalogs) {
  const problems = [];
  const same = (what, key, text) => {
    if (!(key in es)) problems.push('Falta en es.js: ' + key);
    else if (!(key in en)) problems.push('Falta en en.js: ' + key);
    if (key in es && text !== es[key])
      problems.push(what + ' de ' + key + ': «' + text + '» y en es.js «' + es[key] + '»');
  };
  for (const { attr, own } of elements(html)) {
    if (attr('data-t')) same('texto', attr('data-t'), own.join(' | '));
    for (const [label, mark] of LABELS) if (attr(mark)) same(label, attr(mark), attr(label));
  }
  return problems;
}

// Los textos y etiquetas del HTML que no tienen clave, con los id de donde
// están. No cuentan los nombres propios, lo que se pasa en `skip`, por id, ni
// lo que lleva su propio `lang`: ya está escrito en su idioma.
export function unmarked(html, { names = [], skip = [] } = {}) {
  const found = [];
  for (const { name, attr, inside, own } of elements(html)) {
    if (['script', 'style', 'title', 'noscript'].includes(name) || inside.some((id) => skip.includes(id))) continue;
    if (attr('lang')) continue;
    const loose = attr('data-t') ? [] : own;
    for (const [label, mark] of LABELS) if (attr(label) && !attr(mark)) loose.push(attr(label));
    if (attr('placeholder')) loose.push(attr('placeholder'));
    for (const text of loose)
      if (/\p{L}{2}/u.test(text) && !names.includes(text)) found.push(inside.join(' ') + ' · ' + text);
  }
  return found;
}
