import { answer, parse, sendCsv } from "../../lib/http";
import { orderManagementService as orders } from "./order.management.service";
import {
  bulkSchema,
  createShipmentSchema,
  listOrdersQuerySchema,
  myOrdersQuerySchema,
  noteSchema,
  refundSchema,
  tagsSchema,
  updateShipmentSchema,
  updateStatusSchema,
} from "./order.validation";
import { MANUAL_TARGETS, ManualTarget } from "./order.rules";
import { Errors } from "../../errors/AppError";

export const orderController = {
  list: answer(async (req) => orders.list(req.params.storeId, parse(listOrdersQuerySchema, req.query))),

  export: answer(async (req, res) => sendCsv(res, "orders", await orders.export(req.params.storeId, parse(listOrdersQuerySchema, req.query)))),

  tags: answer(async (req) => ({ tags: await orders.tags(req.params.storeId) })),

  bulk: answer(async (req) => orders.bulk(req.params.storeId, req.userId!, parse(bulkSchema, req.body))),

  listMine: answer(async (req) => {
    const { limit, offset } = parse(myOrdersQuerySchema, req.query);
    return orders.listMine(req.params.storeId, req.userId!, limit, offset);
  }),

  get: answer(async (req) => orders.get(req.params.storeId, req.params.orderId, req.userId!)),

  updateStatus: answer(async (req) => {
    const target = parse(updateStatusSchema, req.body).status;
    if (!(MANUAL_TARGETS as readonly string[]).includes(target)) {
      throw Errors.validation(target === "REFUNDED" ? "Use POST /orders/{orderId}/refund to refund an order" : "Only fulfilled and cancelled can be set by hand");
    }
    return orders.updateStatus(req.params.storeId, req.params.orderId, target as ManualTarget, req.userId!);
  }),

  refund: answer(async (req) => orders.refund(req.params.storeId, req.params.orderId, req.userId!, parse(refundSchema, req.body ?? {}))),
  refundPreview: answer(async (req) => orders.refundPreview(req.params.storeId, req.params.orderId, parse(refundSchema, req.body ?? {}))),
  resumeRefund: answer(async (req) => orders.resumeRefund(req.params.storeId, req.params.orderId)),

  createShipment: answer(async (req) => orders.createShipment(req.params.storeId, req.params.orderId, req.userId!, parse(createShipmentSchema, req.body ?? {})), 201),
  updateShipment: answer(async (req) => orders.updateShipment(req.params.storeId, req.params.orderId, req.params.shipmentId, req.userId!, parse(updateShipmentSchema, req.body))),

  addNote: answer(async (req) => orders.addNote(req.params.storeId, req.params.orderId, req.userId!, parse(noteSchema, req.body).message), 201),
  setTags: answer(async (req) => orders.setTags(req.params.storeId, req.params.orderId, parse(tagsSchema, req.body).tags)),
};
