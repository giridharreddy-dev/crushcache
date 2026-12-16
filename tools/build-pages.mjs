import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const REPLACEMENTS = [
  ['<html lang="en">', '<html lang="en" data-hosting="browser-only">'],
  ['https://crushcache.netlify.app', 'https://giridharreddy-dev.github.io/crushcache/'],
  [
    "Enter your name and your crush's name to discover your true flame connection. Get a magical love percentage based on FLAMES + cosmic energy!",
    'A browser-only entertainment demo. Names stay in this tab; FLAMES scores are just a game, not a relationship prediction.',
  ],
  [
    '💖 CrushCache – Love Meter',
    'CrushCache — Browser-only entertainment demo',
  ],
  [
    '🔥 Trending now: Sneha ❤️ Rahul = 99%',
    'Example only: Sneha ❤️ Rahul = 99%',
  ],
  [
    '✨ Love note saved in the universe ✨',
    'Browser-only entertainment demo',
  ],
  [
    '🔥 Loading love count...',
    'Browser demo · no submissions collected',
  ],
  [
    'based on ancient FLAMES & cosmic vibrations • pure heart meter',
    'FLAMES-inspired entertainment • scores do not predict relationships',
  ],
];

export async function buildPages({
  rootDir = process.cwd(),
  outDir = path.join(rootDir, 'dist-pages'),
} = {}) {
  const indexPath = path.join(rootDir, 'index.html');
  let html = await readFile(indexPath, 'utf8');

  for (const [search, replacement] of REPLACEMENTS) {
    if (!html.includes(search)) {
      throw new Error(`Expected template marker missing from index.html: ${search}`);
    }
    html = html.replace(search, replacement);
  }

  const h1Pattern = /(<h1[^>]*>[\s\S]*?<\/h1>)/;
  if (!h1Pattern.test(html)) {
    throw new Error('Expected <h1> heading missing from index.html');
  }
  html = html.replace(
    h1Pattern,
    '$1<p style="font-size:.78rem;line-height:1.7;margin:14px 0;padding:12px;background:#fff8;border-radius:10px">Browser-only demo · use nicknames. Names are not sent to a server. Scores are for entertainment, not relationship predictions.</p>'
  );

  if (!html.includes('data-hosting="browser-only"')) {
    throw new Error('Browser demo marker missing.');
  }

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, 'index.html'), html, 'utf8');
  await writeFile(path.join(outDir, '.nojekyll'), '', 'utf8');
  await cp(path.join(rootDir, 'src'), path.join(outDir, 'src'), { recursive: true });

  return { outDir };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  await buildPages();
  console.log('Built browser-only entertainment demo. Netlify/Airtable/Redis are not deployed.');
}
