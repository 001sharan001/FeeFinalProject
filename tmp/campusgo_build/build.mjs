import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const workspaceDir = 'D:/SKSK-main';
const buildDir = path.join(workspaceDir, 'tmp/campusgo_build');
const sourceDir = path.join(workspaceDir, 'tmp/source_pdf_hi');
const outDir = path.join(workspaceDir, 'output/presentations');
const finalPath = path.join(outDir, 'CampusGo_In_Progress.pptx');
const artifactToolPath = 'C:/Users/LENOVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs';
const { Presentation, PresentationFile } = await import(pathToFileURL(artifactToolPath).href);

async function imageBytes(file) {
  const b = await fs.readFile(file);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
}
async function addImage(slide, file, position, alt) {
  slide.images.add({ blob: await imageBytes(file), contentType: 'image/png', alt, fit: 'contain', position });
}
function addText(slide, text, position, style, name) {
  const shape = slide.shapes.add({
    geometry: 'textbox', name,
    position,
    fill: 'none',
    line: { style: 'solid', fill: 'none', width: 0 },
  });
  shape.text = text;
  shape.text.style = style;
  return shape;
}

const presentation = Presentation.create({ slideSize: { width: 960, height: 720 } });

// The original PDF pages remain in sequence. The two new slides follow the existing
// live tracking page and precede the architecture and technology overview.
for (let i = 1; i <= 8; i++) {
  const slide = presentation.slides.add();
  await addImage(slide, path.join(sourceDir, `slide-${String(i).padStart(2, '0')}.png`),
    { left: 0, top: 0, width: 960, height: 720 }, `Original CampusGo PDF page ${i}`);
}

const header = path.join(sourceDir, 'header.png');
const footer = path.join(sourceDir, 'footer.png');
const navy = '#243F8F';
const orange = '#F45112';
const pale = '#EEF2FB';
const border = '#D8E0F0';
const body = '#27313F';
const muted = '#6C7789';

function addFeatureCard(slide, x, y, title, description) {
  slide.shapes.add({
    geometry: 'roundRect', name: `feature-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    position: { left: x, top: y, width: 421, height: 170 },
    fill: pale,
    line: { style: 'solid', fill: border, width: 1 },
    borderRadius: 'rounded-xl',
  });
  addText(slide, title,
    { left: x + 20, top: y + 17, width: 381, height: 28 },
    { fontFamily: 'Arial', fontSize: 20, bold: true, color: navy }, `${title}-heading`);
  addText(slide, description,
    { left: x + 20, top: y + 52, width: 381, height: 103 },
    { fontFamily: 'Arial', fontSize: 15, color: body, lineSpacing: 1.08, verticalAlignment: 'top' }, `${title}-description`);
}
function addSectionSlide(title, subtitle, pageNumber, features, implementation) {
  const slide = presentation.slides.add();
  slide.background.fill = 'white';
  addImage(slide, header, { left: 0, top: 0, width: 960, height: 92 }, 'Chitkara University orange header and logo');
  addImage(slide, footer, { left: 0, top: 708, width: 960, height: 12 }, 'Orange footer rule');
  addText(slide, title,
    { left: 48, top: 123, width: 860, height: 43 },
    { fontFamily: 'Arial', fontSize: 31, bold: true, color: navy }, `slide-title-${pageNumber}`);
  addText(slide, `IN PROGRESS  •  ${subtitle}`,
    { left: 49, top: 183, width: 862, height: 32 },
    { fontFamily: 'Arial', fontSize: 18, bold: true, color: orange }, `section-label-${pageNumber}`);
  const coords = [[48, 231], [491, 231], [48, 421], [491, 421]];
  features.forEach((f, i) => addFeatureCard(slide, ...coords[i], f[0], f[1]));
  addText(slide, implementation,
    { left: 49, top: 625, width: 862, height: 37 },
    { fontFamily: 'Arial', fontSize: 14, bold: true, color: navy }, `implementation-direction-${pageNumber}`);
  addText(slide, String(pageNumber),
    { left: 890, top: 681, width: 36, height: 18 },
    { fontFamily: 'Arial', fontSize: 11, color: muted, alignment: 'right' }, `page-number-${pageNumber}`);
  return slide;
}

addSectionSlide('Student Experience', 'Rewards, availability, and repeat ordering', 9, [
  ['Smart Coupons & Rewards', 'Earn Campus Coins on orders, redeem points, and review redemption history. Use coupon rules such as CAMPUS10 with a minimum order and maximum discount; feature daily student deals.'],
  ['Live Stock Availability', 'Show in-stock, low-stock, and out-of-stock status. Update inventory after confirmed orders and let students request restock alerts.'],
  ['Quick Reorder & Wishlist', 'Buy again from order history, save favorite products, add saved items to the cart together, and get alerts when an item returns.'],
  ['CampusGo AI Assistant', 'Find products with requests such as “notebooks under ₹100,” get preference-based suggestions, order FAQs, and alternatives for unavailable items.'],
], 'Build direction: React state first; persist rewards and stock updates through the backend.');

addSectionSlide('Campus Operations', 'Tracking, shared orders, and service management', 10, [
  ['Live Order Tracking', 'Follow each order from placed to accepted, preparing, out for delivery, and delivered. Show an ETA, delivery partner details, and status updates.'],
  ['Student Buy & Sell', 'List textbooks, lab coats, calculators, and stationery with photos and prices. Browse by category, contact sellers in-app, and mark items sold.'],
  ['Group Ordering', 'Create a shared order, invite others with a link or code, let each student add their items, and calculate everyone’s share.'],
  ['Smart Admin Dashboard', 'Review daily and weekly sales, popular products, low-stock alerts, order status, coupon usage, and student feedback.'],
], 'Build direction: simulate tracking first; add backend validation and Socket.IO for live updates.');

for (let i = 9; i <= 10; i++) {
  const slide = presentation.slides.add();
  await addImage(slide, path.join(sourceDir, `slide-${String(i).padStart(2, '0')}.png`),
    { left: 0, top: 0, width: 960, height: 720 }, `Original CampusGo PDF page ${i}`);
  // The source PDF's printed page numbers need to advance by two after insertion.
  slide.shapes.add({
    geometry: 'rect', name: `cover-old-page-number-${i}`,
    position: { left: 890, top: 679, width: 42, height: 24 },
    fill: 'white', line: { style: 'solid', fill: 'none', width: 0 },
  });
  addText(slide, String(i + 2),
    { left: 890, top: 681, width: 36, height: 18 },
    { fontFamily: 'Arial', fontSize: 11, color: muted, alignment: 'right' }, `page-number-${i + 2}`);
}

await fs.mkdir(buildDir, { recursive: true });
await fs.mkdir(outDir, { recursive: true });
for (const [index, slide] of presentation.slides.items.entries()) {
  if (index === 8 || index === 9) {
    const png = await presentation.export({ slide, format: 'png', scale: 1.5 });
    await fs.writeFile(path.join(buildDir, `preview-${index + 1}.png`), new Uint8Array(await png.arrayBuffer()));
  }
}
const pptx = await PresentationFile.exportPptx(presentation);
const draftPath = path.join(buildDir, 'CampusGo_In_Progress_draft.pptx');
await pptx.save(draftPath);
console.log(JSON.stringify({ draftPath, finalPath, slideCount: presentation.slides.items.length }));

