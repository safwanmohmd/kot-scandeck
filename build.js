const esbuild = require('esbuild');
const JavaScriptObfuscator = require('javascript-obfuscator');
const fs = require('fs');
const path = require('path');

async function build() {
  fs.rmSync('dist', { recursive: true, force: true });
  fs.mkdirSync('dist', { recursive: true });

  // 1. Bundle all content scripts into a single IIFE
  const contentResult = await esbuild.build({
    entryPoints: ['src/entry.js'],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['chrome120'],
  });

  const rawContent = contentResult.outputFiles[0].text;
  const rawBg = fs.readFileSync('src/background.js', 'utf8');

  // 2. Obfuscate with Self-Defending (crashes if formatted or modified)
  const obfOptions = {
    compact: true,
    controlFlowFlattening: true,
    controlFlowFlatteningThreshold: 0.75,
    deadCodeInjection: true,
    deadCodeInjectionThreshold: 0.3,
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false,
    selfDefending: true,
    stringArray: true,
    stringArrayEncoding: ['rc4'],
    stringArrayThreshold: 0.85,
    disableConsoleOutput: true,
  };

  fs.writeFileSync('dist/bundle.js', JavaScriptObfuscator.obfuscate(rawContent, obfOptions).getObfuscatedCode());
  fs.writeFileSync('dist/background.js', JavaScriptObfuscator.obfuscate(rawBg, obfOptions).getObfuscatedCode());

  // 3. Copy audio assets
  for (const asset of ['alarm.mp3', 'cpd_alarm.mp3']) {
    if (fs.existsSync(path.join('src', asset))) {
      fs.copyFileSync(path.join('src', asset), path.join('dist', asset));
    }
  }

  // 4. Write dist/manifest.json pointing to the single bundle.js
  const manifest = JSON.parse(fs.readFileSync('src/manifest.json', 'utf8'));
  manifest.content_scripts[0].js = ['bundle.js'];
  fs.writeFileSync('dist/manifest.json', JSON.stringify(manifest, null, 2));

  console.log('✅ Protected build ready in /dist');
}

build();