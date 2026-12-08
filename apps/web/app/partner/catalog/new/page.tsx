import {catalogRequest,type Destination} from "../../../marketplace";
import {workspace,WorkspaceHeader} from "../../workspace";
import {OfferEditor} from "../offer-editor";

export const metadata={title:"Create partner offer | TravelOS"};
export default async function NewOffer({searchParams}:PageProps<"/partner/catalog/new">){
  const {tenant,memberships}=await workspace(await searchParams);
  const places=await catalogRequest<Destination[]>("/destinations")??[];
  return <main className="marketplace results-page">
    <WorkspaceHeader tenant={tenant} memberships={memberships} title="Create offer" />
    <OfferEditor tenant={tenant} destinations={places} />
  </main>;
}
