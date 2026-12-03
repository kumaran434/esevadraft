/**
 * scripts/generate_brand_icons.js
 * Generates the official eSevaDraft "eD" Monogram Badge across:
 *   - desktop/build/icon.ico (multi-size 16..256px Windows ICO)
 *   - desktop/build/icon.png (512px)
 *   - desktop/build/icon.svg (master vector)
 *   - public/favicon.ico (16/32/48px)
 *   - public/favicon.svg
 *   - public/icon-192.png & public/icon-512.png
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');

// Master 512x512 Pure-Vector "eD" Monogram Badge (100% font-independent geometric paths)
const MASTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="48%" stop-color="#064e3b"/>
      <stop offset="100%" stop-color="#059669"/>
    </linearGradient>
    <linearGradient id="rimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#6ee7b7" stop-opacity="0.72"/>
      <stop offset="50%" stop-color="#10b981" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.65"/>
    </linearGradient>
    <linearGradient id="dGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#a7f3d0"/>
      <stop offset="55%" stop-color="#34d399"/>
      <stop offset="100%" stop-color="#10b981"/>
    </linearGradient>
    <radialGradient id="topGlow" cx="25%" cy="15%" r="65%">
      <stop offset="0%" stop-color="#34d399" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#34d399" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <!-- Rounded Squircle Badge -->
  <rect x="20" y="20" width="472" height="472" rx="112" fill="url(#bgGrad)"/>
  <rect x="20" y="20" width="472" height="472" rx="112" fill="url(#topGlow)"/>
  <rect x="27" y="27" width="458" height="458" rx="105" fill="none" stroke="url(#rimGrad)" stroke-width="14"/>

  <!-- Optically Centered Monogram Group -->
  <g transform="translate(256, 246) scale(0.94) translate(-256, -264)">
    <!-- Geometric Bold Lowercase "e" (Pure White) -->
    <path fill="#ffffff" fill-rule="evenodd" d="
      M 157 182
      C 104 182 66 220 66 276
      C 66 334 105 372 162 372
      C 198 372 225 357 240 332
      L 204 310
      C 195 324 181 332 162 332
      C 134 332 115 316 112 290
      L 246 290
      C 247 284 248 277 248 271
      C 248 218 212 182 157 182 Z
      M 113 256
      C 117 232 134 218 157 218
      C 182 218 198 232 201 256 Z
    "/>

    <!-- Geometric Bold Uppercase "D" (Luminous Mint-Emerald Gradient) -->
    <path fill="url(#dGrad)" fill-rule="evenodd" d="
      M 274 140
      L 348 140
      C 414 140 452 183 452 256
      C 452 329 414 372 348 372
      L 274 372 Z
      M 322 184
      L 322 328
      L 346 328
      C 385 328 404 303 404 256
      C 404 209 385 184 346 184 Z
    "/>

    <!-- Subtle Precision Accent Underline Bar -->
    <rect x="74" y="400" width="164" height="16" rx="8" fill="#ffffff" fill-opacity="0.24"/>
    <rect x="274" y="400" width="166" height="16" rx="8" fill="#34d399" fill-opacity="0.88"/>
  </g>
</svg>
`;

/**
 * Packs an array of { size, buffer } PNG images into a spec-compliant Windows .ICO file.
 * Uses PNG-in-ICO format supported natively by Windows Vista/7/8/10/11, Electron, and all browsers.
 */
function buildIcoBuffer(entries) {
    const count = entries.length;
    const header = Buffer.alloc(6);
    header.writeUInt16LE(0, 0);      // Reserved (0)
    header.writeUInt16LE(1, 2);      // Image type: 1 = ICO
    header.writeUInt16LE(count, 4);  // Number of images

    const dirEntries = [];
    let offset = 6 + count * 16;

    for (const { size, buffer } of entries) {
        const dir = Buffer.alloc(16);
        dir.writeUInt8(size >= 256 ? 0 : size, 0); // Width (0 = 256)
        dir.writeUInt8(size >= 256 ? 0 : size, 1); // Height (0 = 256)
        dir.writeUInt8(0, 2);                      // Color palette
        dir.writeUInt8(0, 3);                      // Reserved
        dir.writeUInt16LE(1, 4);                   // Color planes
        dir.writeUInt16LE(32, 6);                  // Bits per pixel
        dir.writeUInt32LE(buffer.length, 8);       // Size of image data
        dir.writeUInt32LE(offset, 12);             // Offset to image data
        dirEntries.push(dir);
        offset += buffer.length;
    }

    return Buffer.concat([header, ...dirEntries, ...entries.map(e => e.buffer)]);
}

async function main() {
    const svgBuf = Buffer.from(MASTER_SVG, 'utf8');

    const desktopBuildDir = path.join(ROOT, 'desktop', 'build');
    const publicDir = path.join(ROOT, 'public');
    fs.mkdirSync(desktopBuildDir, { recursive: true });
    fs.mkdirSync(publicDir, { recursive: true });

    // Save Master SVGs
    fs.writeFileSync(path.join(desktopBuildDir, 'icon.svg'), MASTER_SVG, 'utf8');
    fs.writeFileSync(path.join(publicDir, 'favicon.svg'), MASTER_SVG, 'utf8');

    // Render crisp multi-resolution PNGs
    const sizes = [16, 24, 32, 48, 64, 128, 192, 256, 512];
    const rendered = {};
    for (const sz of sizes) {
        rendered[sz] = await sharp(svgBuf, { density: 300 })
            .resize(sz, sz, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
            .png({ compressionLevel: 9 })
            .toBuffer();
    }

    // Desktop icons
    fs.writeFileSync(path.join(desktopBuildDir, 'icon.png'), rendered[512]);
    const desktopIco = buildIcoBuffer([16, 24, 32, 48, 64, 128, 256].map(sz => ({ size: sz, buffer: rendered[sz] })));
    fs.writeFileSync(path.join(desktopBuildDir, 'icon.ico'), desktopIco);

    // Public web icons & favicons
    const webFaviconIco = buildIcoBuffer([16, 32, 48].map(sz => ({ size: sz, buffer: rendered[sz] })));
    fs.writeFileSync(path.join(publicDir, 'favicon.ico'), webFaviconIco);
    fs.writeFileSync(path.join(publicDir, 'icon-192.png'), rendered[192]);
    fs.writeFileSync(path.join(publicDir, 'icon-512.png'), rendered[512]);

    console.log('✅ Generated eSevaDraft "eD" brand icons:');
    console.log('   - desktop/build/icon.ico (' + desktopIco.length + ' bytes, 7 sizes 16..256px)');
    console.log('   - desktop/build/icon.png (512x512)');
    console.log('   - public/favicon.ico (' + webFaviconIco.length + ' bytes, 16/32/48px)');
    console.log('   - public/favicon.svg, public/icon-192.png, public/icon-512.png');
}

main().catch(err => {
    console.error('❌ Icon generation failed:', err);
    process.exit(1);
});
