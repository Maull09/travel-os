UPDATE public.flight_inventory i
SET held=2,sold=3,version=i.version+1
FROM public.flight_instances f JOIN public.catalog_offers o ON o.id=f.id
WHERE i.flight_instance_id=f.id AND f.flight_number='TR310' AND o.state='published'
  AND o.partner_id='11111111-1111-4111-8111-111111111111';
