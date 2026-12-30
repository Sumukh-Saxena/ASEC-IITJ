const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const { createRequire } = require('node:module');
const path = require('node:path');

const web = __dirname;
const androidApp = path.resolve(web, '..');
const toolchain = process.env.ASEC_WEB_TOOLCHAIN || web;
const dependencies = path.join(toolchain, 'node_modules');
const browserRequire = createRequire(path.join(toolchain, 'package.json'));
const { build } = browserRequire('esbuild');
const dist = path.resolve(process.env.ASEC_WEB_DIST || path.join(web, 'dist'));

const aliases = {
  'react-native': path.join(web, 'platform/reactNative.js'),
  'react-dom/client': browserRequire.resolve('react-dom/client'),
  'react-dom': browserRequire.resolve('react-dom'),
  'react-native-keychain': path.join(web, 'platform/keychain.js'),
  '@react-navigation/native-stack': path.join(web, 'platform/nativeStack.jsx'),
  '../auth/googleSignIn': path.join(web, 'platform/google.js'),
  '../config': path.join(web, 'platform/config.js'),
};

const browserPlatform = {
  name: 'asec-browser-platform',
  setup(context) {
    context.onResolve({ filter: /.*/ }, ({ path: name, importer }) => {
      if (name === 'react' || name.startsWith('react/')) {
        return { path: require.resolve(name, { paths: [androidApp] }) };
      }
      if (Object.hasOwn(aliases, name) && (!name.startsWith('.') || importer.startsWith(androidApp))) {
        return { path: aliases[name] };
      }
      return undefined;
    });
  },
};

const common = {
  absWorkingDir: web, bundle: true, platform: 'browser', format: 'iife',
  target: ['safari16.4', 'chrome110'], nodePaths: [dependencies], minify: true,
  plugins: [browserPlatform], define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"' },
  resolveExtensions: ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
};

async function main() {
  const assets = path.join(dist, 'assets');
  await fs.mkdir(assets, { recursive: true });
  const { metafile } = await build({
    ...common, entryPoints: ['index.jsx'], outdir: assets, entryNames: 'app-[hash]',
    loader: { '.png': 'dataurl' }, metafile: true,
  });
  const files = Object.keys(metafile.outputs).map((file) => `assets/${path.basename(file)}`);
  const script = files.find((file) => file.endsWith('.js'));
  const css = files.find((file) => file.endsWith('.css'));
  const iconFiles = ['icon-192.png', 'icon-512.png'];
  const staticFiles = [...files, ...iconFiles, 'manifest.webmanifest'];
  const html = `<!doctype html>
<html lang="en">
<head>
 <meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">
 <meta name="theme-color" content="#18212e">
 <meta name="apple-mobile-web-app-capable" content="yes">
 <title>ASEC</title>
 <link rel="manifest" href="__ASEC_ROOT__manifest.webmanifest">
 <link rel="apple-touch-icon" href="__ASEC_ROOT__icon-192.png">
 <link rel="stylesheet" href="__ASEC_ROOT__${css}">
 <script defer src="__ASEC_ROOT__${script}"></script>
</head>
<body><div id="root"></div><noscript>ASEC requires JavaScript.</noscript></body>
</html>`;
  const publicFiles = [...iconFiles, 'manifest.webmanifest'];
  const versionHash = createHash('sha256').update(html);
  for (const file of ['sw.js', ...publicFiles.map((name) => path.join('public', name))]) {
    versionHash.update(await fs.readFile(path.join(web, file)));
  }
  const version = versionHash.digest('hex').slice(0, 16);
  const shell = `assets/shell-${version}.html`;
  await Promise.all([
    fs.writeFile(path.join(dist, shell), html, 'utf8'),
    ...publicFiles.map((file) =>
      fs.copyFile(path.join(web, 'public', file), path.join(dist, file))),
  ]);
  await build({
    ...common, entryPoints: ['sw.js'], outfile: path.join(dist, 'sw-next.js'),
    define: {
      ...common.define, __ASEC_VERSION__: JSON.stringify(version),
      __ASEC_ASSETS__: JSON.stringify(staticFiles), __ASEC_SHELL__: JSON.stringify(shell),
    },
  });
  await fs.writeFile(path.join(dist, 'index-next.html'), html, 'utf8');
  await fs.rename(path.join(dist, 'index-next.html'), path.join(dist, 'index.html'));
  await fs.rename(path.join(dist, 'sw-next.js'), path.join(dist, 'sw.js'));
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
