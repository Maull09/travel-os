package aitools

import (
	"context"
	"net/http"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type approvedBooking struct {
	QuoteID        string `json:"quote_id"`
	ApprovalID     string `json:"approval_id"`
	IdempotencyKey string `json:"idempotency_key"`
}

type approvedCancellation struct {
	BookingID      string `json:"booking_id"`
	ApprovalID     string `json:"approval_id"`
	IdempotencyKey string `json:"idempotency_key"`
}

func (api caller) registerApproved(s *mcp.Server) {
	tool(s, "confirm_booking", "Submit an owned quote with its existing checkout approval and stable operation key.", false, api.confirmBooking)
	tool(s, "cancel_booking", "Execute an already approved cancellation with its bound operation key.", false, api.cancelBooking)
}

func (api caller) confirmBooking(ctx context.Context, in approvedBooking) (any, error) {
	if !validID(in.QuoteID) || !validID(in.ApprovalID) || !validOperationKey(in.IdempotencyKey) {
		return nil, invalid()
	}
	out, err := api.request(ctx, http.MethodPost, "/bookings",
		map[string]string{"quote_id": in.QuoteID, "approval_id": in.ApprovalID}, in.IdempotencyKey)
	return selectFields(out, "id", "status", "holdStatus", "paymentStatus", "statusUrl", "totalIDR"), err
}

func (api caller) cancelBooking(ctx context.Context, in approvedCancellation) (any, error) {
	if !validID(in.BookingID) || !validID(in.ApprovalID) || !validOperationKey(in.IdempotencyKey) {
		return nil, invalid()
	}
	out, err := api.request(ctx, http.MethodPost, "/bookings/"+in.BookingID+"/approved-cancellations",
		map[string]string{"approvalId": in.ApprovalID}, in.IdempotencyKey)
	return selectFields(out, "id", "status", "holdStatus", "paymentStatus", "statusUrl", "totalIDR"), err
}

func validOperationKey(key string) bool {
	// The shared endpoint enforces the full key alphabet. Reject control
	// characters at the adapter too because the key is an HTTP header.
	if len(key) < 8 || len(key) > 128 {
		return false
	}
	for i := range len(key) {
		if key[i] <= ' ' || key[i] >= 127 {
			return false
		}
	}
	return true
}
