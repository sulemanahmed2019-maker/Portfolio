// What the dashboard may touch. Shared by the local server and the hosted (Vercel) API.

export const PAGES = ['index.html', 'about.html', 'skills.html', 'contact.html', '404.html'];

export const ASSETS = {
  'Suleman_Ahmed_Cheema_CV.pdf': { kind: 'pdf', label: 'CV (PDF)' },
  'og-image.png': { kind: 'png', label: 'Link preview image' },
  'apple-touch-icon.png': { kind: 'png', label: 'Apple touch icon' },
  'favicon-192.png': { kind: 'png', label: 'Favicon 192px' },
  'favicon-32.png': { kind: 'png', label: 'Favicon 32px' },
  'favicon-16.png': { kind: 'png', label: 'Favicon 16px' },
  'favicon.ico': { kind: 'ico', label: 'Favicon .ico' },
};

export const MAGIC = {
  pdf: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  ico: (b) => b.length > 4 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0,
};

export const MAX_ASSET_BYTES = 3.5 * 1024 * 1024; // Vercel caps request bodies at 4.5 MB (base64 adds a third)

export function commitTitle(files) {
  const names = files.map((f) => f.replace(/\.html$/, '').replace(/^index$/, 'home'));
  return `Update ${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and more' : ''} content`;
}
