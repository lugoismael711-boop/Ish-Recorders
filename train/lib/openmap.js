/* Reads one part of the country from open map data: Parquet files on Amazon S3, new every month. */
const { zstdDecompressSync } = require("zlib");

const OVERTURE = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/"; // Overture Maps
const OPEN_POIS = "https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop"; // OpenStreetMap's places, from openpois.org
const AT_ONCE = 12;

const inBatches = async (list, work) => {
  const queue = [...list];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (queue.length) await work(queue.shift()); }));
};

// The files whose names start with prefix: [[address, size], ...]
async function filesIn(get, bucket, prefix) {
  const list = await get(`${bucket}?list-type=2&prefix=${encodeURIComponent(prefix)}`, (res) => res.text());
  return [...list.matchAll(/<Key>([^<]+)<\/Key>.*?<Size>(\d+)<\/Size>/gs)].map(([, key, size]) => [`${bucket.replace(/\/$/, "")}/${key.split("/").map(encodeURIComponent).join("/")}`, Number(size)]);
}

// get: fetches an address and retries. area: [west, south, east, north]. onRows gets one block of rows at a time, as { column: its values }.
async function readFiles(get, files, area, columns, onRows) {
  const { parquetMetadataAsync, parquetRead } = await import("hyparquet");
  const blocks = [];
  await inBatches(files, async ([url, size]) => {
    const file = { byteLength: size, slice: (start, end = size) => get(url, (res) => res.arrayBuffer(), { Range: `bytes=${start}-${end - 1}` }) };
    const metadata = await parquetMetadataAsync(file);
    let rowStart = 0;
    for (const { columns: chunks, num_rows: rows } of metadata.row_groups) {
      const rowEnd = rowStart + Number(rows);
      const edge = (name, side) => chunks.find((c) => c.meta_data.path_in_schema.join(".") === `bbox.${name}`).meta_data.statistics[side];
      if (edge("xmin", "min_value") < area[2] && edge("xmax", "max_value") > area[0] && edge("ymin", "min_value") < area[3] && edge("ymax", "max_value") > area[1]) blocks.push({ file, metadata, rowStart, rowEnd });
      rowStart = rowEnd;
    }
  });
  await inBatches(blocks, async (block) => {
    const rows = {};
    await parquetRead({ ...block, columns, compressors: { ZSTD: (input) => zstdDecompressSync(input) }, onChunk: ({ columnName, columnData }) => { rows[columnName] = (rows[columnName] || []).concat(Array.from(columnData)); } });
    onRows(rows);
  });
}

// type: such as "places/type=place"
async function readArea(get, type, ...rest) {
  const releases = await get(`${OVERTURE}?list-type=2&prefix=release/&delimiter=/`, (res) => res.text());
  return readFiles(get, await filesIn(get, OVERTURE, `${releases.match(/release\/[\d.-]+\//g).at(-1)}theme=${type}/`), ...rest);
}

// tag: "amenity" or "shop", for example
const readStreetMap = async (get, tag, ...rest) => readFiles(get, await filesIn(get, OPEN_POIS, `henryspatialanalysis/openpois/latest/osm-parquet/primary_tag=${tag}/`), ...rest);

module.exports = { readArea, readStreetMap };
