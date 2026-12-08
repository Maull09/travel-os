import {catalogRequest,type Destination} from "../../../marketplace";
import {partnerData,workspace,WorkspaceHeader,type CatalogDetail} from "../../workspace";
import {OfferEditor} from "../offer-editor";

export const metadata={title:"Edit partner offer | TravelOS"};
export default async function EditOffer({params,searchParams}:PageProps<"/partner/catalog/[id]">){
  const [query,{id}]=await Promise.all([searchParams,params]);
  const {tenant,memberships}=await workspace(query);
  const [detail,destinations]=await Promise.all([
    partnerData<CatalogDetail>(tenant,`/catalog/${encodeURIComponent(id)}`,"/partner/catalog"),
    catalogRequest<Destination[]>("/destinations"),
  ]);
  return <main className="marketplace results-page">
    <WorkspaceHeader tenant={tenant} memberships={memberships} title={detail.state==="draft"?"Edit draft offer":"Offer details"} />
    <OfferEditor key={detail.version} tenant={tenant} destinations={destinations??[]} offer={detail} />
  </main>;
}
