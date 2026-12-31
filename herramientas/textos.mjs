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

// El HTML lleva el español escrito, para pintarlo sin esperar a nadie, y
// es.js es la referencia. Cada data-t, data-t-aria y data-t-title debe
// decir exactamente lo mismo que su clave, y la clave existir en los dos
// idiomas. Un elemento con data-t tiene un solo trozo de texto propio; a su
// lado puede llevar iconos y otros elementos.
export function checkMarkup(html, { es, en } = catalogs) {
  const problems = [];
  const known = (key) => {
    if (!(key in es)) problems.push('Falta en es.js: ' + key);
    else if (!(key in en)) problems.push('Falta en en.js: ' + key);
    return key in es;
  };
  const same = (what, key, text) => {
    if (known(key) && text !== es[key])
      problems.push(what + ' de ' + key + ': «' + text + '» y en es.js «' + es[key] + '»');
  };
  // Los elementos abiertos, con los trozos de texto que cuelgan de cada uno.
  const open = [];
  const close = (name) => {
    while (open.length) {
      const el = open.pop();
      if (el.key) same('texto', el.key, el.own.join(' | '));
      if (el.name === name) return;
    }
  };
  for (const [token, slash, name, attributes] of html.matchAll(
    /<!--[\s\S]*?-->|<(\/?)([a-z][\w-]*)\b((?:"[^"]*"|[^">])*)>|[^<]+/gi
  )) {
    if (!name) {
      const text = token.startsWith('<') ? '' : decode(token.replace(/\{\{\w+\}\}/g, '')).trim();
      if (text) open.at(-1)?.own.push(text);
      continue;
    }
    if (slash) {
      close(name);
      continue;
    }
    const attr = (mark) => {
      const found = new RegExp('\\s' + mark + '="([^"]*)"').exec(attributes);
      return found && decode(found[1]);
    };
    for (const [mark, target] of [
      ['data-t-aria', 'aria-label'],
      ['data-t-title', 'title'],
    ])
      if (attr(mark)) same(target, attr(mark), attr(target));
    if (!VOID.has(name) && !attributes.endsWith('/')) open.push({ name, key: attr('data-t'), own: [] });
  }
  return problems;
}
