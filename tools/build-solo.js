// Builds dist/hikayat-amuk-solo.html: the whole game in one file (solo play works anywhere).
'use strict';
const fs = require('fs'), path = require('path');
const pub = path.join(__dirname, '..', 'public');
let html = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
html = html.replace('<link rel="stylesheet" href="css/style.css">', () => '<style>\n' + fs.readFileSync(path.join(pub, 'css/style.css'), 'utf8') + '\n</style>');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  const js = fs.readFileSync(path.join(pub, src), 'utf8');
  if (/<\/script/i.test(js)) throw new Error('script tag inside ' + src);
  return '<script>\n' + js + '\n</script>';
});
fs.mkdirSync(path.join(__dirname, '..', 'dist'), { recursive: true });
const out = path.join(__dirname, '..', 'dist', 'hikayat-amuk-solo.html');
fs.writeFileSync(out, html);
console.log('wrote', out, (html.length / 1024).toFixed(0) + ' KB');
