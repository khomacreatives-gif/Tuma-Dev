const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const cliRoot = path.join(root, 'node_modules', 'netlify-cli');

const replacements = [
  {
    file: path.join(cliRoot, 'dist', 'utils', 'proxy.js'),
    from: 'primaryServer.listen({ port: settings.port });',
    to: "primaryServer.listen({ port: settings.port, host: '127.0.0.1' });",
  },
  {
    file: path.join(cliRoot, 'dist', 'utils', 'proxy.js'),
    from: 'secondaryServer.listen({ port: secondaryServerPort });',
    to: "secondaryServer.listen({ port: secondaryServerPort, host: '127.0.0.1' });",
  },
  {
    file: path.join(cliRoot, 'dist', 'lib', 'functions', 'server.js'),
    from: 'server.listen(settings.functionsPort, () => {',
    to: "server.listen(settings.functionsPort, '127.0.0.1', () => {",
  },
  {
    file: path.join(cliRoot, 'dist', 'utils', 'static-server.js'),
    from: 'await server.listen({ port: settings.frameworkPort });',
    to: "await server.listen({ port: settings.frameworkPort, host: '127.0.0.1' });",
  },
];

if (!fs.existsSync(cliRoot)) {
  console.log('[NetlifyLoopbackPatch] netlify-cli is not installed yet; skipping.');
  process.exit(0);
}

for (const replacement of replacements) {
  if (!fs.existsSync(replacement.file)) {
    throw new Error(`[NetlifyLoopbackPatch] Missing expected file: ${replacement.file}`);
  }
  const original = fs.readFileSync(replacement.file, 'utf8');
  if (original.includes(replacement.to)) continue;
  if (!original.includes(replacement.from)) {
    throw new Error(`[NetlifyLoopbackPatch] Expected source pattern not found in ${replacement.file}`);
  }
  fs.writeFileSync(replacement.file, original.replace(replacement.from, replacement.to));
  console.log(`[NetlifyLoopbackPatch] Patched ${path.relative(root, replacement.file)}.`);
}
