/**
 * The tenant guard on every store-owned Mongo collection (models/plugins/tenantScope.plugin.ts): a query
 * without a storeId filter is refused before it reaches the database. Mongoose 9 changed how pre hooks
 * reject (no next(), they throw), so this pins the behaviour itself, for every guarded query kind.
 *
 * No database: the test model never connects and does not buffer, so a query the guard lets through fails
 * on the missing connection instead, with a different message.
 */
import mongoose, { Schema } from "mongoose";
import { tenantScopePlugin } from "../../src/models/plugins/tenantScope.plugin";

const GUARD = "Tenant-scoped query is missing a required storeId filter.";

const schema = new Schema({ storeId: String, title: String }, { bufferCommands: false });
schema.plugin(tenantScopePlugin);
const conn = mongoose.createConnection();
const Thing = conn.model("TenantGuardThing", schema);

async function failure(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
    return "no error";
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

const unscoped: [string, () => Promise<unknown>][] = [
  ["find", () => Thing.find({ title: "a" }).exec()],
  ["findOne", () => Thing.findOne({ title: "a" }).exec()],
  ["findOneAndUpdate", () => Thing.findOneAndUpdate({ title: "a" }, { $set: { title: "b" } }).exec()],
  ["findOneAndDelete", () => Thing.findOneAndDelete({ title: "a" }).exec()],
  ["findOneAndReplace", () => Thing.findOneAndReplace({ title: "a" }, { title: "b" }).exec()],
  ["countDocuments", () => Thing.countDocuments({ title: "a" }).exec()],
  ["updateOne", () => Thing.updateOne({ title: "a" }, { $set: { title: "b" } }).exec()],
  ["updateMany", () => Thing.updateMany({}, { $set: { title: "b" } }).exec()],
  ["deleteOne", () => Thing.deleteOne({ title: "a" }).exec()],
  ["deleteMany", () => Thing.deleteMany({}).exec()],
];

it.each(unscoped)("%s without a storeId is refused by the guard", async (_name, run) => {
  expect(await failure(run)).toBe(GUARD);
});

it.each([
  ["find", () => Thing.find({ storeId: "store-a" }).exec()],
  ["updateMany", () => Thing.updateMany({ storeId: "store-a" }, { $set: { title: "b" } }).exec()],
  ["deleteMany", () => Thing.deleteMany({ storeId: { $in: ["store-a"] } }).exec()],
] as [string, () => Promise<unknown>][])("%s with a storeId gets past the guard", async (_name, run) => {
  const message = await failure(run);
  // It still fails (there is no database), but not because of the guard.
  expect(message).not.toBe(GUARD);
  expect(message).not.toBe("no error");
});

afterAll(async () => {
  await conn.close();
});
