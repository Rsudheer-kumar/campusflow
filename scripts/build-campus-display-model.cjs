// Generate the small-screen campus model while preserving geometry and materials.
const fs = require("node:fs/promises");
const path = require("node:path");
const models = path.resolve(__dirname, "../frontend/public/models");
const sharp = require(require.resolve("sharp", { paths: [path.resolve(__dirname, "../frontend")] }));

async function build() {
  const input = await fs.readFile(path.join(models, "ic.glb"));
  const jsonEnd = 20 + input.readUInt32LE(12);
  const model = JSON.parse(input.toString("utf8", 20, jsonEnd));
  const binary = input.subarray(jsonEnd + 8);
  const images = new Set(model.images.map(image => image.bufferView));
  const chunks = [];
  let offset = 0;
  for (const [index, view] of model.bufferViews.entries()) {
    const start = view.byteOffset || 0;
    let data = binary.subarray(start, start + view.byteLength);
    if (images.has(index)) {
      data = await sharp(data).resize(256, 256, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 86, alphaQuality: 100 }).toBuffer();
    }
    view.byteOffset = offset;
    view.byteLength = data.length;
    const padding = (4 - data.length % 4) % 4;
    chunks.push(data, Buffer.alloc(padding));
    offset += data.length + padding;
  }
  model.buffers[0].byteLength = offset;
  const json = Buffer.from(JSON.stringify(model));
  const paddedJson = Buffer.alloc(Math.ceil(json.length / 4) * 4, 0x20);
  json.copy(paddedJson);
  const header = Buffer.from(input.subarray(0, 20));
  header.writeUInt32LE(28 + paddedJson.length + offset, 8);
  header.writeUInt32LE(paddedJson.length, 12);
  const binaryHeader = Buffer.from(input.subarray(jsonEnd, jsonEnd + 8));
  binaryHeader.writeUInt32LE(offset, 0);
  await fs.writeFile(path.join(models, "ic-display.glb"), Buffer.concat([header, paddedJson, binaryHeader, ...chunks]));
}

build().catch(error => { console.error(error); process.exitCode = 1; });
