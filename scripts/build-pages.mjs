// No package installation, environment secrets or project-wide copies.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
for (const file of ['app.js','admin.js','catalog.js','order-config.js']) {
  execFileSync(process.execPath, ['--check', file], {stdio:'inherit'});
}
execFileSync(process.execPath, ['tests/catalog-parity.cjs'], {stdio:'inherit'});
const files = ['index.html','admin.html','privacy.html','404.html','app.js','admin.js',
  'catalog.js','order-config.js','styles.css','robots.txt','sitemap.xml','_headers'];
const config = readFileSync('order-config.js','utf8');
assert(!/service_role|sb_secret_|RESEND_API_KEY|BEGIN PRIVATE KEY/i.test(config));
const url = new URL(config.match(/supabaseUrl:\s*'([^']+)'/)[1]);
assert.equal(url.protocol, 'https:');
assert(readFileSync('_headers','utf8').includes(url.origin));
for (const item of readdirSync('assets', {withFileTypes:true})) {
  assert(item.isFile() && /^[a-zA-Z0-9_-]+\.(svg|png|jpe?g|webp|avif|ico)$/i.test(item.name),
    'Review asset before publication: ' + item.name);
  files.push('assets/' + item.name);
}
rmSync('dist',{force:true,recursive:true});
mkdirSync('dist/assets',{recursive:true});
for (const file of files) {
  const target='dist/'+file;
  if (file === 'privacy.html') {
    const html = readFileSync(file,'utf8');
    const {writeFileSync} = await import('node:fs');
    writeFileSync(target,html.replace('hosted with GitHub Pages','hosted with Cloudflare Pages')
      .replace('https://www.cakesbysharn.co.uk/privacy.html','https://www.cakesbysharn.co.uk/privacy'));
  } else cpSync(file,target);
}
for (const page of files.filter(name=>name.endsWith('.html'))) {
  for (const [,link] of readFileSync('dist/'+page,'utf8').matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (/^(?:#|https?:|mailto:|tel:)/.test(link)) continue;
    const asset=link.split(/[?#]/)[0].replace(/^\//,'');
    assert(!asset.includes('..') && existsSync('dist/'+asset), 'Missing link ' + link);
  }
}
console.log('Cloudflare package ready in dist (' + files.length + ' allow-listed files).');
