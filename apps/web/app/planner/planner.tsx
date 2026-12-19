"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent, type SetStateAction } from "react";
import { PreferencesForm } from "./preferences-form";
import { Proposals } from "./proposals";
import type { PlanEvent, Preferences, Proposal } from "./types";
import styles from "./planner.module.css";

const empty: Preferences = { origin: "", destination: "", departure: "", return_date: "",
  adults: null, rooms: 1, budget: null, cabin: "economy", nonstop: false,
  include_activity:false,activity_date:"",activity_category:"",activity_children:0 };

const messages = {
  clarify: "A few more details will help me find the right itinerary.",
  confirm: "Review your preferences, then search when you’re ready.",
  ready: "Here are the trips that fit your preferences.",
  unknown: "We couldn’t verify a matching itinerary. Try again or change your preferences.",
  constraints: "No available combination fits your budget, cabin or traveler preferences. Edit your preferences to search again.",
  schedule: "The available flight times don’t fit the hotel stay. Try different travel dates.",
  unavailable: "Flights or rooms are unavailable for these dates. Try different travel dates.",
  transfer_review: "Airport-to-venue travel time is unverified for this day. Pick a day between your arrival and departure, or review the route in your trip.",
  activity_unavailable: "There are no available activity slots for this date and group. Try another date or category.",
  activity_conflict: "The available activities don’t fit the itinerary and budget together. Edit your date or budget to search again.",
};

function payload(preferences: Preferences) {
  return { ...preferences, origin: preferences.origin || null, destination: preferences.destination || null,
    departure: preferences.departure || null, return_date: preferences.return_date || null,
    activity_date:preferences.activity_date||null };
}

async function readEvents(body: ReadableStream<Uint8Array>, receive: (event: PlanEvent) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let complete = false;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      pending += decoder.decode(chunk.value, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines.filter(Boolean)) {
        const event: PlanEvent = JSON.parse(line);
        receive(event);
        if (event.kind === "result") complete = true;
      }
    }
    if (!complete) throw new Error("Search interrupted");
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

type Turn = { question: string; answer: string; questions?: string[] };
const intro = "Tell me where you’d like to go, when, who’s traveling and your total budget.";

export function Planner() {
  const [preferences, setPreferences] = useState<Preferences>(empty);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [message, setMessage] = useState("");
  const [progress, setProgress] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(false);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [applying, setApplying] = useState(false);
  const [draft, setDraft] = useState("");
  const controller = useRef<AbortController | null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const resultPanel = useRef<HTMLHeadingElement>(null);
  const applyingRequest = useRef(false);
  const [last, setLast] = useState({ text: "", search: true });
  const busy = Boolean(progress);

  function editPreferences(value: SetStateAction<Preferences>) {
    setPreferences(value);
    setProposals([]);
    setRetry(false);
    setNotice("");
  }

  async function run(text: string, search: boolean, retrying = false) {
    if (controller.current || applyingRequest.current) return;
    const request = new AbortController();
    controller.current = request;
    setLast({ text, search });
    setProgress(search ? "Checking your preferences" : "Reading your message");
    setProposals([]);
    setNotice("");
    setRetry(false);
    setDraft("");
    if (text && !retrying) setTurns(previous => [...previous, { question: text, answer: "" }]);
    try {
      const response = await fetch("/api/planner/plan", {
        method: "POST", signal: request.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferences: payload(preferences), message: text, search }),
      });
      if (response.status === 401) {
        setNotice("Sign in again to continue planning.");
        return;
      }
      if (response.status === 422) {
        setNotice("Check your airport codes, dates and traveler counts.");
        return;
      }
      if (!response.ok || !response.body) throw new Error("Planner unavailable");
      await readEvents(response.body, event => {
        if (controller.current !== request) return;
        if (event.kind === "progress") {
          setProgress(event.stage === "search" ? (preferences.include_activity ? "Checking flights, stays and activities" :
            "Checking outbound flights, return flights and stays") : "Comparing dates and prices");
          return;
        }
        setPreferences({ ...preferences, ...event.preferences,
          origin: event.preferences.origin ?? "", destination: event.preferences.destination ?? "",
          departure: event.preferences.departure ?? "", return_date: event.preferences.return_date ?? "",
          rooms: event.preferences.rooms ?? 1, cabin: event.preferences.cabin ?? "economy", nonstop: event.preferences.nonstop ?? false,
          include_activity:event.preferences.include_activity??false, activity_date:event.preferences.activity_date??"",
          activity_category:event.preferences.activity_category??"", activity_children:event.preferences.activity_children??0 });
        const reply = { question: text, answer: messages[event.status], questions: event.questions };
        setTurns(previous => text ? [...previous.slice(0, -1), reply] : [...previous, reply]);
        setProposals(event.proposals);
        setRetry(event.retryable);
      });
    } catch {
      if (request.signal.aborted) return;
      setNotice("The planner is unavailable right now. You can retry or continue with manual search.");
      setRetry(true);
    } finally {
      if (controller.current === request) {
        controller.current = null;
        setProgress("");
      }
    }
  }

  function stop() {
    controller.current?.abort();
    controller.current = null;
    setProgress("");
    setNotice("Planning stopped.");
    setRetry(true);
    composer.current?.focus();
  }

  function reset() {
    setMessage("");
    setTurns([]);
    editPreferences(empty);
    setDraft("");
    composer.current?.focus();
  }

  function send(event: FormEvent) {
    event.preventDefault();
    const text = message.trim();
    if (!text) return;
    setMessage("");
    void run(text, false);
  }

  async function apply(option: Proposal) {
    if (applyingRequest.current) return;
    applyingRequest.current = true;
    setApplying(true);
    setNotice("");
    try {
      const response = await fetch("/api/planner/apply", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferences: payload(preferences), outbound: option.outbound.id, inbound: option.inbound.id,
          hotel: option.stay.id, room: option.stay.roomID, total: option.total,
          activity_package:option.activity?.package,activity_slot:option.activity?.slot }),
      });
      if (response.status === 409) {
        setProposals([]);
        setRetry(true);
        setNotice("The price or availability changed. Search again for current options.");
        return;
      }
      if (!response.ok) throw new Error("Draft unavailable");
      const { id } = await response.json();
      if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id)) throw new Error("Invalid draft");
      setDraft(id);
      setProposals([]);
      requestAnimationFrame(() => resultPanel.current?.focus());
    } catch {
      setNotice("We couldn’t confirm your draft. Check My trips before trying again.");
      setProposals([]);
    } finally {
      applyingRequest.current = false;
      setApplying(false);
    }
  }

  return <>
    <div className={styles.workspace}>
      <section className={styles.panel} aria-labelledby="conversation-title">
        <div className={styles.sectionHeader}>
          <h2 id="conversation-title">Conversation</h2>
          <button className="secondary-button" type="button" onClick={reset} disabled={busy || applying}>New conversation</button>
        </div>
        <div role="log" aria-label="Planner conversation" className={styles.conversation}>
          <p className={styles.reply}>{intro}</p>
          {turns.map((turn, index) => <div key={index} className={styles.turn}>
            {turn.question && <p className={styles.question}>{turn.question}</p>}
            {turn.answer && <div className={styles.reply}>
              <p>{turn.answer}</p>
              {!!turn.questions?.length && <ul>{turn.questions.map(question => <li key={question}>{question}</li>)}</ul>}
            </div>}
          </div>)}
        </div>
        <form className={styles.composer} onSubmit={send}>
          <label htmlFor="planner-message">Message</label>
          <textarea ref={composer} id="planner-message" value={message} maxLength={800} rows={3}
            onChange={event => setMessage(event.target.value)} placeholder="From Jakarta to Bali, 2 adults, budget Rp 5 million" />
          <div className={styles.actions}>
            <button type="submit" disabled={!message.trim() || busy || applying}>Send</button>
            {busy && <button type="button" className="secondary-button" onClick={stop}>Stop planning</button>}
          </div>
        </form>
        <div role="status" className={styles.status}>{progress || (applying ? "Rechecking offers and saving your draft" : notice)}</div>
        {retry && !busy && <button type="button" className="secondary-button"
          onClick={() => void run(last.text, last.search, true)}>Retry {last.search ? "search" : "message"}</button>}
        <nav className={styles.manual} aria-label="Manual trip planning">
          <Link href="/flights">Browse flights</Link><Link href="/hotels">Browse hotels</Link><Link href="/trips">My trips</Link>
        </nav>
      </section>
      <PreferencesForm preferences={preferences} setPreferences={editPreferences} busy={busy || applying}
        search={() => void run("", true)} />
    </div>
    {proposals.length > 0 && <Proposals items={proposals} preferences={preferences} applying={applying} apply={apply} />}
    {draft && <section className={styles.draft}>
      <h2 ref={resultPanel} tabIndex={-1}>Trip draft ready</h2>
      <p>Review or edit your itinerary before checkout.</p>
      <div className={styles.actions}>
        <Link className="market-button primary" href={`/trips/${draft}/checkout`}>Review checkout</Link>
        <Link className="market-button" href={`/trips/${draft}`}>Edit trip</Link>
      </div>
    </section>}
  </>;
}
