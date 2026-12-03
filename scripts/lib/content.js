// Datos "de sitio" (no de proyecto): site.json y las páginas about/contact
// en Markdown con front-matter. Los proyectos y categorías salen de la
// carpeta proyectos/ (ver projects.js).
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import yaml from 'js-yaml';

const CONTENT_DIR = path.resolve(import.meta.dirname, '../../content');

export class ContentError extends Error {}

function parseFrontmatter(raw, sourceLabel) {
  const match = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (!match) throw new ContentError(`${sourceLabel}: falta el front-matter (---\\n...\\n---).`);
  const [, fm, body] = match;
  const data = yaml.load(fm) || {};
  return { data, body: body.trim() };
}

// --- Markdown mínimo: párrafos, **negrita**, *cursiva*, enlaces sueltos ---
function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderInline(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
}

export function renderMarkdownBody(body) {
  return (body || '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${renderInline(p)}</p>`)
    .join('\n');
}

export async function loadSite() {
  const raw = await readFile(path.join(CONTENT_DIR, 'site.json'), 'utf8');
  return JSON.parse(raw);
}

export async function loadMarkdownPage(name) {
  const raw = await readFile(path.join(CONTENT_DIR, name), 'utf8');
  const { data, body } = parseFrontmatter(raw, name);
  return { ...data, bodyHtml: renderMarkdownBody(body) };
}
