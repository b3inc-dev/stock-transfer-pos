// Shared with the existing outbound tile. Keep transfer/shipment semantics identical.
// Transfer（READY）と Shipment の作成は @idempotent を付けた形だけ（docs/IDEMPOTENT_MIGRATION.md 2 章の A・D・O）。
// Admin API 2026-04 からは付けないとエラーになる。キーは呼び出し側が作る（POS 出庫はチェックポイント、サーバーの出庫依頼は operationId）。
export const OUTBOUND_READY_IDEMPOTENT_MUTATION = `#graphql
mutation CreateTransferReadyIdempotent($input: InventoryTransferCreateAsReadyToShipInput!, $idempotencyKey: String!) {
 inventoryTransferCreateAsReadyToShip(input: $input) @idempotent(key: $idempotencyKey) { inventoryTransfer { id status } userErrors { field message } }
}`;
export const OUTBOUND_SHIPMENT_IDEMPOTENT_MUTATION = `#graphql
mutation ShipmentCreateDraftIdempotent($input: InventoryShipmentCreateInput!, $idempotencyKey: String!) {
 inventoryShipmentCreate(input: $input) @idempotent(key: $idempotencyKey) { inventoryShipment { id status } userErrors { field message } }
}`;
export const OUTBOUND_MARK_MUTATION = `#graphql
mutation MarkShipmentInTransit($id: ID!) {
 inventoryShipmentMarkInTransit(id: $id) { inventoryShipment { id status } userErrors { field message } }
}`;
export const OUTBOUND_TRACKING_MUTATION = `#graphql
mutation InvShpSetTrk($id: ID!, $tracking: InventoryShipmentTrackingInput!) {
 inventoryShipmentSetTracking(id: $id, tracking: $tracking) { inventoryShipment { id status } userErrors { field message } }
}`;
