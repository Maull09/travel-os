import { value, type SearchParams } from "../marketplace";

export function PartyFields({ params }: { params: SearchParams }) {
  return <>
    <label>Visit date <input type="date" name="date" defaultValue={value(params, "date")} /></label>
    <label>Adults <input type="number" name="adults" min={1} max={9} defaultValue={value(params, "adults", "1")} /></label>
    <label>Children <input type="number" name="children" min={0} max={8} defaultValue={value(params, "children", "0")} /></label>
  </>;
}
