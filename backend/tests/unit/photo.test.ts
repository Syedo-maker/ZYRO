import sharp from "sharp";
import { getStorage } from "../../src/lib/storage";
import { storePhoto } from "../../src/lib/photo";

// Shoppers are mostly on phones and mobile data: what a shop uploads is not what they should download.
describe("product photos", () => {
  const stored = new Map<string, Buffer>();
  beforeAll(() => {
    jest.spyOn(getStorage(), "put").mockImplementation(async (key, bytes) => void stored.set(key, bytes));
  });
  afterAll(() => jest.restoreAllMocks());

  it("keeps a large and a small one, the right way up, without where it was taken", async () => {
    const taken = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#884422" } })
      .withExif({ IFD0: { Make: "Phone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "31/1 30/1 0/1" } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const key = await storePhoto(taken, "shop1");
    expect(key).toMatch(/^products\/shop1\/[0-9a-f-]{36}-l\.webp$/);
    const large = await sharp(stored.get(key)!).metadata();
    const small = await sharp(stored.get(key.replace("-l.webp", "-s.webp"))!).metadata();
    // Orientation 6 is a phone held upright: 3000 by 2000 on disk, 2000 by 3000 to the eye.
    expect([large.width, large.height, small.width, small.height]).toEqual([1067, 1600, 400, 600]);
    expect([large.exif, large.orientation, large.format]).toEqual([undefined, undefined, "webp"]);
  });

  it("never enlarges a small picture, and keeps it see-through", async () => {
    const logo = await sharp({ create: { width: 80, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    const meta = await sharp(stored.get(await storePhoto(logo, "shop1"))!).metadata();
    expect([meta.width, meta.height, meta.hasAlpha]).toEqual([80, 40, true]);
  });

  it("refuses what is not a picture", async () => {
    await expect(storePhoto(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]), "shop1")).rejects.toMatchObject({ status: 400 });
  });
});
