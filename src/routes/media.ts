import { Router, type Request, type Response } from 'express';
import { SEED_PRODUCTS, SEED_RECIPES, SEED_USERS } from '../data/seedData.ts';

const mediaRouter = Router();

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

mediaRouter.get('/:type/:file', (req: Request, res: Response) => {
  const type = req.params.type;
  const match = /^(\d+)\.svg$/.exec(req.params.file);
  if (!match) {
    res.status(404).send('Not found');
    return;
  }

  const id = Number.parseInt(match[1], 10);
  let label = '';
  let sublabel = '';
  let accent = '#4F46E5';
  let bg = '#EEF2FF';

  if (type === 'products') {
    const item = SEED_PRODUCTS.find((p) => p.id === id);
    if (!item) {
      res.status(404).send('Not found');
      return;
    }
    label = item.brand;
    sublabel = item.category;
    accent = '#4F46E5';
    bg = '#EEF2FF';
  } else if (type === 'users') {
    const item = SEED_USERS.find((u) => u.id === id);
    if (!item) {
      res.status(404).send('Not found');
      return;
    }
    label = `${item.firstName[0]}${item.lastName[0]}`;
    sublabel = item.role;
    accent = '#0F172A';
    bg = '#F1F5F9';
  } else if (type === 'recipes') {
    const item = SEED_RECIPES.find((r) => r.id === id);
    if (!item) {
      res.status(404).send('Not found');
      return;
    }
    label = item.cuisine;
    sublabel = item.difficulty;
    accent = '#0D9488';
    bg = '#F0FDFA';
  } else {
    res.status(404).send('Not found');
    return;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240" role="img" aria-label="${escapeXml(label)}">
  <rect width="320" height="240" rx="12" fill="${bg}" />
  <rect x="16" y="16" width="288" height="208" rx="8" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1" />
  <text x="160" y="114" text-anchor="middle" font-family="system-ui, sans-serif" font-size="26" font-weight="700" fill="${accent}">${escapeXml(label)}</text>
  <text x="160" y="144" text-anchor="middle" font-family="monospace" font-size="13" fill="#64748B">${escapeXml(sublabel)}</text>
</svg>`;

  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(svg);
});

export default mediaRouter;
