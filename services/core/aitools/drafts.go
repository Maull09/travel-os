package aitools

import (
	"context"
	"encoding/json"
	"net/http"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"travelos/core/catalog"
)

type createDraft struct {
	Title     string             `json:"title"`
	Travelers int                `json:"travelers"`
	Selection *catalog.Selection `json:"selection,omitempty"`
}

type itineraryEdit struct {
	TripID    string             `json:"trip_id"`
	Revision  int64              `json:"expected_revision"`
	Operation string             `json:"operation" jsonschema:"add, replace or remove"`
	ItemID    string             `json:"item_id,omitempty"`
	Selection *catalog.Selection `json:"selection,omitempty"`
}

type quoteInput struct {
	TripID   string `json:"trip_id"`
	Revision int64  `json:"revision"`
}

func (api caller) registerDrafts(s *mcp.Server) {
	tool(s, "create_trip_draft", "Create an editable owned draft with an optional first selection.", false, api.createDraft)
	tool(s, "update_itinerary", "Add, replace or remove one draft item using its expected revision.", false, api.updateItinerary)
	tool(s, "calculate_trip_quote", "Record immutable draft pricing. Customer checkout collects traveler details and creates its own quote.", false, api.calculateQuote)
}

func (api caller) createDraft(ctx context.Context, in createDraft) (any, error) {
	if in.Travelers < 1 || in.Travelers > 9 {
		return nil, invalid()
	}
	out, err := api.request(ctx, http.MethodPost, "/trips", in, "")
	return tripResult(out, err)
}

func (api caller) updateItinerary(ctx context.Context, in itineraryEdit) (any, error) {
	if !validID(in.TripID) || in.Revision < 1 {
		return nil, invalid()
	}
	method, path := http.MethodPost, "/trips/"+in.TripID+"/items"
	switch in.Operation {
	case "add":
		if in.ItemID != "" || in.Selection == nil {
			return nil, invalid()
		}
	case "replace", "remove":
		if !validID(in.ItemID) || (in.Operation == "replace") != (in.Selection != nil) {
			return nil, invalid()
		}
		path += "/" + in.ItemID
		method = http.MethodPut
		if in.Operation == "remove" {
			method = http.MethodDelete
		}
	default:
		return nil, invalid()
	}
	body := struct {
		Revision  int64              `json:"revision"`
		Selection *catalog.Selection `json:"selection,omitempty"`
	}{in.Revision, in.Selection}
	out, err := api.request(ctx, method, path, body, "")
	return tripResult(out, err)
}

func tripResult(out object, err error) (any, error) {
	if err != nil {
		return nil, err
	}
	items, err := projectList(out["items"], 30, "id", "kind", "starts", "ends", "amountIDR", "selection")
	if err != nil {
		return nil, err
	}
	projected := selectFields(out, "id", "revision", "travelers", "totalIDR")
	projected["items"], err = json.Marshal(items)
	return projected, err
}

func (api caller) calculateQuote(ctx context.Context, in quoteInput) (any, error) {
	if !validID(in.TripID) || in.Revision < 1 {
		return nil, invalid()
	}
	out, err := api.request(ctx, http.MethodPost, "/trips/"+in.TripID+"/quote-previews", map[string]int64{"revision": in.Revision}, "")
	if err != nil {
		return nil, err
	}
	return selectFields(out, "id", "tripId", "tripRevision", "totalIDR", "currency", "expiresAt", "lines"), nil
}
