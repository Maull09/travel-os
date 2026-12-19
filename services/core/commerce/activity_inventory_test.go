package commerce

import (
	"context"
	"errors"
	"testing"
	"time"

	"travelos/core/catalog"
)

func TestPostgresActivityHolds(t *testing.T) {
	db := disposableDB(t)
	f := setupCatalog(t, db)
	var partner, activity, slot string
	sqlScan(t, db, `INSERT INTO public.partners(name,kind) VALUES('Checkout Test Activity','activity') RETURNING id`, &partner)
	sqlScan(t, db, `INSERT INTO public.catalog_offers(partner_id,kind,state) VALUES($1,'activity','published') RETURNING id`, &activity, partner)
	t.Cleanup(func() { sqlExec(t, db, `UPDATE public.catalog_offers SET state='archived' WHERE id=$1`, activity) })
	sqlExec(t, db, `INSERT INTO public.activities(id,name,destination,category,format,timezone,venue,meeting_point,description,operating_hours,image_key)
		VALUES($1,'Checkout Walk','XQB','nature','fixed_date','Asia/Makassar','Test venue','Entrance','A walk','14:00 to 15:00','test')`, activity)
	sqlScan(t, db, `INSERT INTO public.activity_slots(id,activity_id,timezone,format,starts_at,ends_at,capacity)
		VALUES(gen_random_uuid(),$1,'Asia/Makassar','fixed_date',($2::date+time '14:00') AT TIME ZONE 'Asia/Makassar',
		($2::date+time '15:00') AT TIME ZONE 'Asia/Makassar',1) RETURNING id`, &slot, activity, f.start)
	activityLine := quoteLine{Kind: "activity", Quantity: 1, Activity: &catalog.ActivityEstimate{Slot: slot}}
	activityLine.Selection.Package = "standard"
	plus := activityLine
	plus.Selection.Package = "plus"
	both, err := inventoryFor([]quoteLine{activityLine, plus})
	if err != nil || len(both) != 1 || both[0].Quantity != 2 {
		t.Fatalf("packages did not share the slot pool: %+v %v", both, err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	first, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer first.Rollback()
	if err := acquire(ctx, first, []resource{{"activity", slot, "", 1}}); err != nil {
		t.Fatal(err)
	}
	started := make(chan struct{})
	result := make(chan error, 1)
	go func() {
		second, err := db.BeginTx(ctx, nil)
		if err == nil {
			defer second.Rollback()
			close(started)
			err = acquire(ctx, second, []resource{{"airline", f.flight, "economy", 1},
				{"hotel", f.room, f.start.Format(localDate), 1}, {"activity", slot, "", 1}})
			_ = second.Rollback()
		}
		result <- err
	}()
	select {
	case <-started:
	case err := <-result:
		t.Fatalf("create competing transaction: %v", err)
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	if err := first.Commit(); err != nil {
		t.Fatal(err)
	}
	if err := <-result; !errors.Is(err, conflict("offer_unavailable")) {
		t.Fatalf("second checkout did not lose the last slot: %v", err)
	}
	var held int
	sqlScan(t, db, `SELECT (SELECT held FROM public.flight_inventory WHERE flight_instance_id=$1)+
		(SELECT sum(held) FROM public.room_night_inventory WHERE room_type_id=$2)`, &held, f.flight, f.room)
	if held != 0 {
		t.Fatalf("late activity failure leaked %d flight or hotel holds", held)
	}
}
