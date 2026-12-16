import type { Dispatch, FormEvent, SetStateAction } from "react";
import type { Preferences } from "./types";
import styles from "./planner.module.css";

export function PreferencesForm({ preferences, setPreferences, busy, search }: {
  preferences: Preferences;
  setPreferences: Dispatch<SetStateAction<Preferences>>;
  busy: boolean;
  search: () => void;
}) {
  function update<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setPreferences(previous => ({ ...previous, [key]: value }));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    search();
  }
  return <form onSubmit={submit} className={styles.panel} id="trip-preferences">
    <h2>Trip preferences</h2>
    <fieldset disabled={busy} className={styles.fields} aria-label="Trip preferences">
      <label>From <input placeholder="CGK" maxLength={3} pattern="[A-Z]{3}" value={preferences.origin}
        onChange={event => update("origin", event.target.value.toUpperCase())} /></label>
      <label>To <input placeholder="DPS" maxLength={3} pattern="[A-Z]{3}" value={preferences.destination}
        onChange={event => update("destination", event.target.value.toUpperCase())} /></label>
      <label>Departure <input type="date" value={preferences.departure}
        onChange={event => update("departure", event.target.value)} /></label>
      <label>Return <input type="date" value={preferences.return_date}
        onChange={event => update("return_date", event.target.value)} /></label>
      <label>Travelers <input type="number" min={1} max={9} placeholder="Add travelers" value={preferences.adults ?? ""}
        onChange={event => update("adults", event.target.value ? Number(event.target.value) : null)} /></label>
      <label>Rooms <select value={preferences.rooms} onChange={event => update("rooms", Number(event.target.value))}>
        {Array.from({ length: 8 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
      </select></label>
      <label className={styles.full}>Total budget (IDR) <input type="number" min={1} max={1000000000000}
        placeholder="Add a budget" value={preferences.budget ?? ""}
        onChange={event => update("budget", event.target.value ? Number(event.target.value) : null)} /></label>
      <label>Cabin <select value={preferences.cabin}
        onChange={event => update("cabin", event.target.value === "business" ? "business" : "economy")}>
        <option value="economy">Economy</option><option value="business">Business</option>
      </select></label>
      <label className={styles.checkbox}><input type="checkbox" checked={preferences.nonstop}
        onChange={event => update("nonstop", event.target.checked)} /> Nonstop only</label>
      <label className={`${styles.checkbox} ${styles.full}`}><input type="checkbox" checked={preferences.include_activity}
        onChange={event => update("include_activity", event.target.checked)} /> Include an activity</label>
      {preferences.include_activity && <>
        <label>Activity date <input type="date" value={preferences.activity_date}
          onChange={event=>update("activity_date",event.target.value)} /></label>
        <label>Category <select value={preferences.activity_category}
          onChange={event=>update("activity_category",event.target.value as Preferences["activity_category"])}>
          <option value="">Any category</option><option value="nature">Nature</option>
          <option value="culture">Culture</option><option value="sightseeing">Sightseeing</option>
        </select></label>
        <label className={styles.full}>Children in the activity group <input type="number" min={0} max={8} value={preferences.activity_children}
          onChange={event=>update("activity_children",Number(event.target.value))} /></label>
      </>}
      <button className={styles.full} type="submit">{preferences.include_activity ? "Search flights, stays and activities" : "Search flights and stays"}</button>
    </fieldset>
  </form>;
}
