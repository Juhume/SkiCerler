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

// El HTML lleva el español escrito, para pintarlo sin esperar a nadie, y
// es.js es la referencia. Cada data-t, data-t-aria y data-t-title debe
// decir exactamente lo mismo que su clave, y la clave existir en los dos
// idiomas. Un elemento con data-t sólo puede llevar texto.
export function checkMarkup(html, { es, en } = catalogs) {
  const problems = [];
  const known = (key) => {
    if (!(key in es)) problems.push('Falta en es.js: ' + key);
    else if (!(key in en)) problems.push('Falta en en.js: ' + key);
    return key in es;
  };
  for (const tag of html.match(/<[a-z][\w-]*\b[^>]*>/gi) ?? []) {
    const attr = (name) => {
      const found = new RegExp('\\s' + name + '="([^"]*)"').exec(tag);
      return found && decode(found[1]);
    };
    for (const [mark, name] of [
      ['data-t-aria', 'aria-label'],
      ['data-t-title', 'title'],
    ]) {
      const key = attr(mark);
      if (key && known(key) && attr(name) !== es[key])
        problems.push(name + ' de ' + key + ': «' + attr(name) + '» y en es.js «' + es[key] + '»');
    }
  }
  const marked = html.match(/\sdata-t="/g)?.length ?? 0;
  let simple = 0;
  for (const [, , key, text] of html.matchAll(
    /<([a-z][\w-]*)\b[^>]*\sdata-t="([^"]+)"[^>]*>([^<]*)<\/\1>/gi
  )) {
    simple++;
    if (known(key) && decode(text) !== es[key])
      problems.push(key + ': «' + decode(text) + '» y en es.js «' + es[key] + '»');
  }
  if (simple !== marked)
    problems.push('Hay ' + (marked - simple) + ' elementos data-t con otros elementos dentro');
  return problems;
}
