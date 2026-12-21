/**
 * #1049: the project notes from lagowski/lagovault-specific
 * (ClaudeAutoPM/docs/vault/) live byte for byte under docs/vault/.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const VAULT = path.join(__dirname, '..', '..', 'docs', 'vault');

// sha256 of each file in lagowski/lagovault-specific ClaudeAutoPM/docs/vault/ (2026-12-21)
const EXPECTED = {
  '00 - Vision General.md': '57ad12e13d6f3b25554ea4176cde0b89b742ed6530475d7a09a4ce696032e891',
  '01 - Instalacion.md': 'f8f40b10dd633a1ff08de777df7898c0413c85f565182454825c76b3ad25ac5a',
  '02 - La carpeta .claude.md': 'ba57825af421e1de23fa1cfe339b8d747cb9cd9a3a0651d55d6e46730c9b749e',
  '03 - Comandos PM.md': 'a16d7c9d834fffc4216c6cc3751869ea85ef21abbd894ca8c7db5b4420f5c1d7',
  '04 - Las 4 piezas.md': '90aaed43a7f1027721cd17ff2c313d2eb223cd64bf6afbc459c0fef66cccfff2',
  '05 - Comandos personalizados.md': '89d36b8570d314ad44fe7f0a8c598c6a37951d87eb303671f9a6411b261d29b2',
  '06 - Workflows.md': 'd026bdb85e20adf7687d39061147e00ab4857a6cee4a7e4332aa7524bb30aa7e',
  '07 - Formacion.md': '7d923fcdc5e788ec33e6783eecb938ea331a0a0efb085e7886f2fb7a8f8964b7',
  '_attachments/DEMO-GUION.md': '1b2f102331a814c7f5d7fce243471e0f8c577dc172377e01f4b422e9b506f77b',
  'brief-ClaudeAutoPM.md': '048caeee7c86f644780a3c153cdaddb6301135fac5e2032bda71578b0143ce47',
};

describe('docs/vault project notes (#1049)', () => {
  test.each(Object.entries(EXPECTED))('%s matches the vault copy', (name, sha) => {
    const file = path.join(VAULT, name);
    expect(fs.existsSync(file)).toBe(true);
    const actual = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    expect(actual).toBe(sha);
  });
});
