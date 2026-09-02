/**
 * Create proper Windows icon for DentCare
 *
 * Run with: node scripts/create-icon.js
 */

const { PNG } = require('pngjs');
const fs = require('fs');
const path = require('path');
const pngToIco = require('png-to-ico').default || require('png-to-ico');

const SIZE = 256;
const buildDir = path.join(__dirname, '..', 'build');
const publicDir = path.join(__dirname, '..', 'public');

async function createIcon() {
  console.log('Creating DentCare icon...\n');

  // Create a new PNG image
  const png = new PNG({ width: SIZE, height: SIZE });

  // Draw the icon
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const idx = (SIZE * y + x) << 2;

      // Check if inside rounded rectangle
      const cornerRadius = SIZE * 0.18;
      const inRect = isInsideRoundedRect(x, y, SIZE, SIZE, cornerRadius);

      if (inRect) {
        // Create diagonal gradient effect (indigo to purple)
        const gradientPos = (x + y) / (SIZE * 2);
        const r = Math.round(99 + (139 - 99) * gradientPos);   // 6366F1 -> 8B5CF6
        const g = Math.round(102 + (92 - 102) * gradientPos);
        const b = Math.round(241 + (246 - 241) * gradientPos);

        png.data[idx] = r;
        png.data[idx + 1] = g;
        png.data[idx + 2] = b;
        png.data[idx + 3] = 255;
      } else {
        // Transparent
        png.data[idx] = 0;
        png.data[idx + 1] = 0;
        png.data[idx + 2] = 0;
        png.data[idx + 3] = 0;
      }
    }
  }

  // Draw a bold "D" letter
  drawLetterD(png, SIZE);

  // Save the main PNG
  const pngPath = path.join(buildDir, 'icon.png');

  // Get buffer from PNG
  const buffer = PNG.sync.write(png);
  fs.writeFileSync(pngPath, buffer);
  console.log('✓ Created:', pngPath);

  // Copy to public folder
  const publicPngPath = path.join(publicDir, 'icon.png');
  fs.writeFileSync(publicPngPath, buffer);
  console.log('✓ Created:', publicPngPath);

  // Convert to ICO
  try {
    console.log('\nConverting to ICO...');

    // Wait a bit for file to be written
    await new Promise(r => setTimeout(r, 500));

    const icoBuffer = await pngToIco(pngPath);

    fs.writeFileSync(path.join(buildDir, 'icon.ico'), icoBuffer);
    fs.writeFileSync(path.join(publicDir, 'icon.ico'), icoBuffer);

    console.log('✓ Created:', path.join(buildDir, 'icon.ico'));
    console.log('✓ Created:', path.join(publicDir, 'icon.ico'));
  } catch (error) {
    console.error('⚠ ICO conversion failed:', error.message);
    console.log('  Use https://convertico.com to convert manually');
  }

  console.log('\n✅ Icon generation complete!');
  console.log('\nNext steps:');
  console.log('1. Rebuild the app: npm run dist:win');
  console.log('2. Restart the app to see the new icon');
}

// Check if a point is inside a rounded rectangle
function isInsideRoundedRect(x, y, width, height, radius) {
  // Check corners
  if (x < radius && y < radius) {
    return Math.pow(x - radius, 2) + Math.pow(y - radius, 2) <= Math.pow(radius, 2);
  }
  if (x >= width - radius && y < radius) {
    return Math.pow(x - (width - radius), 2) + Math.pow(y - radius, 2) <= Math.pow(radius, 2);
  }
  if (x < radius && y >= height - radius) {
    return Math.pow(x - radius, 2) + Math.pow(y - (height - radius), 2) <= Math.pow(radius, 2);
  }
  if (x >= width - radius && y >= height - radius) {
    return Math.pow(x - (width - radius), 2) + Math.pow(y - (height - radius), 2) <= Math.pow(radius, 2);
  }
  return true;
}

// Draw a bold letter D
function drawLetterD(png, size) {
  const centerX = size / 2;
  const centerY = size / 2;
  const letterHeight = size * 0.55;
  const letterWidth = size * 0.4;
  const thickness = size * 0.13;

  // Set a white pixel with anti-aliasing
  function setWhite(x, y, alpha = 255) {
    if (x >= 0 && x < size && y >= 0 && y < size) {
      const idx = (size * Math.floor(y) + Math.floor(x)) << 2;
      // Only draw if we have background (inside rounded rect)
      if (png.data[idx + 3] > 0) {
        png.data[idx] = 255;
        png.data[idx + 1] = 255;
        png.data[idx + 2] = 255;
        png.data[idx + 3] = alpha;
      }
    }
  }

  // Vertical bar of D
  const barLeft = centerX - letterWidth / 2;
  const barTop = centerY - letterHeight / 2;
  const barBottom = centerY + letterHeight / 2;

  for (let y = barTop; y <= barBottom; y++) {
    for (let x = barLeft; x < barLeft + thickness; x++) {
      setWhite(x, y);
    }
  }

  // Top horizontal part
  for (let x = barLeft; x <= centerX - thickness * 0.2; x++) {
    for (let y = barTop; y < barTop + thickness; y++) {
      setWhite(x, y);
    }
  }

  // Bottom horizontal part
  for (let x = barLeft; x <= centerX - thickness * 0.2; x++) {
    for (let y = barBottom - thickness; y <= barBottom; y++) {
      setWhite(x, y);
    }
  }

  // Curved right side of D (semi-circle)
  const curveCenter = centerX - thickness * 0.3;
  const outerRadius = letterHeight / 2;
  const innerRadius = outerRadius - thickness;

  for (let angle = -Math.PI / 2; angle <= Math.PI / 2; angle += 0.005) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    // Draw thick arc
    for (let r = innerRadius; r <= outerRadius; r += 0.5) {
      const x = curveCenter + r * cos;
      const y = centerY + r * sin;
      setWhite(x, y);
    }
  }
}

createIcon().catch(console.error);
