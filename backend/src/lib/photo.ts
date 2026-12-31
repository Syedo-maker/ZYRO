import sharp from "sharp";
import { Errors } from "../errors/AppError";
import { getStorage, newKey } from "./storage";

// A phone photo can be 12,000 pixels wide; more than this is not a photo but an attempt to use up memory.
const MAX_PIXELS = 60_000_000;
/** The product page, and the grids. */
const LARGE = 1600;
const SMALL = 600;

sharp.cache(false);

/**
 * Stores a public photo in the two sizes shops show it in, `<name>-l.webp` and `<name>-s.webp`, and returns
 * the key of the large one. A 5 MB phone photo becomes about 200 KB and 40 KB. It is turned the right
 * way up, and everything else a phone writes into a photo, such as where it was taken, is left out.
 */
export async function storePhoto(bytes: Buffer, storeId: string): Promise<string> {
  const at = (side: number, quality: number) =>
    sharp(bytes, { limitInputPixels: MAX_PIXELS }).rotate().resize({ width: side, height: side, fit: "inside", withoutEnlargement: true }).webp({ quality }).toBuffer();
  const [large, small] = await Promise.all([at(LARGE, 82), at(SMALL, 76)]).catch(() => {
    throw Errors.validation("This picture could not be read. Try another one, or save it again as a JPEG.");
  });
  const key = newKey("products", storeId, "-l.webp");
  // The small one first: an address is only given out once both are there.
  await getStorage().put(key.replace(/-l\.webp$/, "-s.webp"), small, "image/webp");
  await getStorage().put(key, large, "image/webp");
  return key;
}
