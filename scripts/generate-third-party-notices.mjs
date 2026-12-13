import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const noticesPath = path.join(repositoryRoot, 'THIRD_PARTY_NOTICES.md');
const startMarker = '<!-- bundled font notices start -->';
const endMarker = '<!-- bundled font notices end -->';
const fonts = [
  {
    name: 'Pixelify Sans',
    version: 'Google Fonts v3',
    file: 'packages/studio-client/src/assets/fonts/PixelifySans.woff2',
    license: 'packages/studio-client/src/assets/fonts/licenses/PixelifySans-OFL.txt',
    source: 'https://github.com/google/fonts/tree/main/ofl/pixelifysans',
    licenseSource: 'https://github.com/google/fonts/blob/main/ofl/pixelifysans/OFL.txt'
  },
  {
    name: 'M PLUS Rounded 1c',
    version: 'Google Fonts v22',
    files: [
      'packages/studio-client/src/assets/fonts/MPlusRounded1c-Regular-Latin.woff2',
      'packages/studio-client/src/assets/fonts/MPlusRounded1c-Bold-Latin.woff2'
    ],
    license: 'packages/studio-client/src/assets/fonts/licenses/RoundedMplus1c-OFL.txt',
    source: 'https://github.com/google/fonts/tree/main/ofl/roundedmplus1c',
    licenseSource: 'https://github.com/google/fonts/blob/main/ofl/roundedmplus1c/OFL.txt'
  }
];

const hashFile = (filePath) => createHash('sha256').update(fs.readFileSync(path.join(repositoryRoot, filePath))).digest('hex');
const fontSections = fonts.map((font) => {
  const files = font.files || [font.file];
  const fileDetails = files.map((file) => `- ${file} (SHA-256: \`${hashFile(file)}\`)`).join('\n');
  const licenseText = fs.readFileSync(path.join(repositoryRoot, font.license), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
  return `### ${font.name}\n\nVersion: ${font.version}\n\nSource: ${font.source}\n\nLicense source: ${font.licenseSource}\n\nBundled files:\n\n${fileDetails}\n\nLicense: SIL Open Font License, Version 1.1.\n\n\`\`\`text\n${licenseText}\n\`\`\``;
});
const generatedSection = `${startMarker}\n## Bundled fonts\n\n${fontSections.join('\n\n')}\n${endMarker}`;
const currentNotices = fs.readFileSync(noticesPath, 'utf8');
const startIndex = currentNotices.indexOf(startMarker);
const endIndex = currentNotices.indexOf(endMarker);
let nextNotices;

if (startIndex >= 0 && endIndex < startIndex) throw new Error('Found an unmatched bundled font notices marker.');
if (startIndex >= 0) {
  nextNotices = `${currentNotices.slice(0, startIndex)}${generatedSection}${currentNotices.slice(endIndex + endMarker.length)}`;
} else {
  nextNotices = `${currentNotices.trimEnd()}\n\n${generatedSection}\n`;
}

if (nextNotices !== currentNotices) fs.writeFileSync(noticesPath, nextNotices, 'utf8');
process.stdout.write(`Updated bundled font notices for ${fonts.map((font) => font.name).join(', ')}.\n`);
