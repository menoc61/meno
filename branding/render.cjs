const sharp = require('sharp');
const path = require('node:path');
const root = __dirname;
async function render(input, output, width) {
  await sharp(path.join(root, input), { density: 240 }).resize({ width }).png().toFile(path.join(root, output));
}
(async () => {
  for (const surface of ['light', 'dark']) {
    for (const size of [1024, 512, 256, 128, 64, 32]) {
      await render(`meno-app-icon-${surface}.svg`, `meno-app-icon-${surface}-${size}.png`, size);
      await render(`meno-product-app-icon-${surface}.svg`, `meno-product-app-icon-${surface}-${size}.png`, size);
    }
    await render(`menocorp-lockup-${surface}.svg`, `menocorp-lockup-${surface}.png`, 2280);
    await render(`menocorp-header-${surface}.svg`, `menocorp-header-${surface}.png`, 1060);
  }
  for (const mode of ['colour', 'white', 'navy']) {
    await render(`menocorp-mark-${mode}.svg`, `menocorp-mark-${mode}.png`, 1024);
  }
  await render('meno-product-mark-colour.svg', 'meno-product-mark-colour.png', 1024);
})().catch(error => { console.error(error); process.exitCode = 1; });
