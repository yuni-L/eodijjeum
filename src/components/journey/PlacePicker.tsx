import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { KakaoPlace, PlaceSearchData } from "@/shared/journey";
import { placeQueryMaxLength, placeQueryMinLength } from "@/shared/journey";
import styles from "./JourneyFlow.module.css";

type SearchState =
  | { kind: "idle" | "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; places: KakaoPlace[] };

type Props = {
  label: string;
  place: KakaoPlace | null;
  onChange: (place: KakaoPlace | null) => void;
};

export function PlacePicker({ label, place, onChange }: Props) {
  const id = useId();
  const [query, setQuery] = useState(place?.name ?? "");
  const [search, setSearch] = useState<SearchState>({ kind: "idle" });
  const pending = useRef<AbortController | null>(null);
  const composing = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => pending.current?.abort(), []);

  function updateQuery(value: string) {
    pending.current?.abort();
    pending.current = null;
    setQuery(value);
    setSearch({ kind: "idle" });
    if (place) onChange(null);
  }

  async function searchPlaces(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (composing.current || pending.current) return;
    const keyword = query.trim();
    if (keyword.length < placeQueryMinLength) {
      setSearch({ kind: "error", message: "검색어를 입력해 주세요." });
      return;
    }

    const request = new AbortController();
    pending.current = request;
    if (place) onChange(null);
    setSearch({ kind: "loading" });
    try {
      const response = await fetch("/api/places", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: keyword }),
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      if (!response.ok) {
        const message = response.status === 429
          ? "장소 검색 한도에 도달했어요. 잠시 후 다시 시도해 주세요."
          : response.status === 504
            ? "장소 검색 시간이 길어졌어요. 다시 시도해 주세요."
            : "장소를 검색할 수 없어요. 다시 시도해 주세요.";
        setSearch({ kind: "error", message });
        return;
      }
      const data: PlaceSearchData = await response.json();
      if (!request.signal.aborted) setSearch({ kind: "ready", places: data.places });
    } catch {
      if (!request.signal.aborted) {
        setSearch({ kind: "error", message: "장소를 검색할 수 없어요. 다시 시도해 주세요." });
      }
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }

  function selectPlace(selection: KakaoPlace) {
    setQuery(selection.name);
    setSearch({ kind: "idle" });
    onChange(selection);
    input.current?.focus();
  }

  return (
    <div className={styles.picker}>
      <form onSubmit={searchPlaces} role="search" aria-label={`${label} 검색`}>
        <label className={styles.label} htmlFor={id}>{label}</label>
        <div className={styles.searchRow}>
          <input
            ref={input}
            id={id}
            value={query}
            onChange={(event) => updateQuery(event.target.value)}
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={() => { composing.current = false; }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (composing.current || event.nativeEvent.isComposing)) {
                event.preventDefault();
              }
            }}
            autoComplete="off"
            maxLength={placeQueryMaxLength}
            placeholder="역, 주소 또는 장소 이름"
            aria-describedby={`${id}-status`}
          />
          <button className={styles.secondary} type="submit" disabled={search.kind === "loading"}>
            검색
          </button>
        </div>
      </form>
      <div id={`${id}-status`} role="status" className={styles.hint}>
        {search.kind === "loading" && "장소를 찾고 있어요."}
        {search.kind === "error" && search.message}
        {search.kind === "ready" && (search.places.length
          ? `검색 결과 ${search.places.length}곳`
          : "검색 결과가 없어요. 다른 이름으로 검색해 주세요.")}
        {place && <><strong>{place.name} 선택됨</strong>{place.address && <span> · {place.address}</span>}</>}
      </div>
      {search.kind === "ready" && search.places.length > 0 && (
        <ul className={styles.places} aria-label={`${label} 검색 결과`}>
          {search.places.map((result) => (
            <li key={result.id}>
              <button type="button" onClick={() => selectPlace(result)}>
                <strong>{result.name}</strong>
                {result.address && <small>{result.address}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
