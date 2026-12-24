// Packs the page, code, pictures and shapes into one file that opens with a double click.
// Run through build.sh, which compiles the race first.
import { build } from 'esbuild';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const out = join(root, 'build', 'web');

// Lists every file in Assets, so new ones are picked up by themselves.
const files = {
  name: 'files',
  setup(b) {
    b.onResolve({ filter: /^\.\/files\.js$/ }, () => ({ path: 'files', namespace: 'files' }));
    b.onLoad({ filter: /.*/, namespace: 'files' }, () => {
      const all = ['Cars', 'Course'].flatMap((group) => readdirSync(join(root, 'Assets', group)).map((name) => join(root, 'Assets', group, name)));
      const list = (kinds) => all.filter((path) => kinds.includes(extname(path)))
        // The trees are shrunk by build.sh.
        .map((path) => `${JSON.stringify(basename(path, extname(path)))}: require(${JSON.stringify(basename(path) === 'T_Trees.png' ? join(out, 'T_Trees.webp') : path)})`);
      const contents = `export const pictures = {${list(['.jpg', '.png'])}};\nexport const models = {${list(['.glb'])}};`;
      return { contents, resolveDir: root };
    });
  },
};

const result = await build({
  entryPoints: [join(root, 'Web', 'src', 'main.js')],
  bundle: true, minify: true, write: false, format: 'iife', target: ['chrome100', 'safari15.4', 'firefox100'], charset: 'utf8',
  nodePaths: [join(root, 'Web', 'node_modules')],
  loader: { '.jpg': 'dataurl', '.png': 'dataurl', '.webp': 'dataurl', '.glb': 'binary', '.wasm': 'binary' },
  plugins: [files],
});
const code = result.outputFiles[0].text.replaceAll('</script', '<\\/script');
const page = readFileSync(join(root, 'Web', 'page.html'), 'utf8').replace('/*GAME*/', () => code);
writeFileSync(join(out, 'index.html'), page);
console.log(`index.html: ${(page.length / 1e6).toFixed(1)} MB`);
