import { Schema, model, Types } from "mongoose";
import { tenantScopePlugin } from "./plugins/tenantScope.plugin";

export const COLLECTION_FIELDS = ["category", "tag", "title", "price_below", "price_above", "discounted"] as const;
export type CollectionField = (typeof COLLECTION_FIELDS)[number];
export const MAX_COLLECTIONS = 100;
export const MAX_CHOSEN = 500;
export const MAX_RULES = 10;

/** One condition. `value` is a category id, a tag, words, or a price; nothing for "discounted". */
export interface CollectionRule {
  field: CollectionField;
  value?: string;
}

/** Products shown together, such as "Winter": picked one by one, or every product that fits the rules. */
export interface CollectionDocument {
  storeId: string;
  title: string;
  description: string;
  image?: string;
  kind: "chosen" | "rules";
  productIds: Types.ObjectId[];
  match: "all" | "any";
  rules: CollectionRule[];
  /** A hidden collection is only seen by the shop's team. */
  visible: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const collectionSchema = new Schema<CollectionDocument>(
  {
    storeId: { type: String, required: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: "", maxlength: 1000 },
    image: { type: String, maxlength: 2000 },
    kind: { type: String, enum: ["chosen", "rules"], required: true },
    productIds: { type: [Schema.Types.ObjectId], default: [] },
    match: { type: String, enum: ["all", "any"], default: "all" },
    rules: { type: [new Schema({ field: { type: String, enum: COLLECTION_FIELDS, required: true }, value: { type: String, maxlength: 100 } }, { _id: false })], default: [] },
    visible: { type: Boolean, default: true },
  },
  // `match` is a rule setting here, not a query helper.
  { timestamps: true, suppressReservedKeysWarning: true }
);
collectionSchema.index({ storeId: 1, title: 1 });
collectionSchema.plugin(tenantScopePlugin);

export const Collection = model<CollectionDocument>("Collection", collectionSchema);
