// Shared with the existing outbound tile. Keep transfer/shipment semantics identical.
export const OUTBOUND_READY_MUTATION = `#graphql
mutation CreateTransferReady($input: InventoryTransferCreateAsReadyToShipInput!) {
 inventoryTransferCreateAsReadyToShip(input: $input) { inventoryTransfer { id status } userErrors { field message } }
}`;
export const OUTBOUND_SHIPMENT_MUTATION = `#graphql
mutation ShipmentCreateDraft($input: InventoryShipmentCreateInput!) {
 inventoryShipmentCreate(input: $input) { inventoryShipment { id status } userErrors { field message } }
}`;
// @idempotent を付けた形（docs/IDEMPOTENT_MIGRATION.md 2 章の O）。Admin API 2026-04 からは付けないとエラーになる。
// 今はサーバーの出庫依頼（app/utils/outbound-requests.server.ts）だけが使う。
// POS 出庫のタイルは P6 でこちらに移し、上の付けていない 2 つを消す（それまで付け忘れの見張りの PENDING に 2 か所）。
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
