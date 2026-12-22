import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { KakaoPlace, PlaceSearchData } from "@/shared/journey";
import { placeQueryMaxLength, placeQueryMinLength } from "@/shared/journey";
import styles from "./JourneyFlow.module.css";
import { withBasePath } from "@/shared/base-path";

type SearchState =
  | { kind: "idle" | "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; places: KakaoPlace[] };

type Props = {
  label: string;
  floating?: boolean;
  place: KakaoPlace | null;
  onChange: (place: KakaoPlace | null) => void;
};

function popupPosition(anchor: HTMLElement) {
  const { top, bottom } = anchor.getBoundingClientRect();
  const viewport = window.visualViewport;
  const viewportTop = viewport?.offsetTop ?? 0;
  const viewportHeight = viewport?.height ?? window.innerHeight;
  const maxHeight = Math.min(220, Math.floor(viewportHeight * 0.42));
  const above = top - viewportTop - 5;
  const below = viewportTop + viewportHeight - bottom - 5;
  const opensAbove = below < maxHeight && above > below;
  const space = opensAbove ? above : below;
  return { opensAbove, maxHeight: Math.max(44, Math.min(maxHeight, space)) };
}

export function PlacePicker({ label, floating, place, onChange }: Props) {
  const id = useId();
  const [query, setQuery] = useState(place?.name ?? "");
  const [search, setSearch] = useState<SearchState>({ kind: "idle" });
  const [position, setPosition] = useState<ReturnType<typeof popupPosition>>();
  const pending = useRef<AbortController | null>(null);
  const composing = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const popupOpen = Boolean(floating && search.kind !== "idle");

  useEffect(() => () => pending.current?.abort(), []);

  function clearSearch() {
    pending.current?.abort();
    pending.current = null;
    setSearch({ kind: "idle" });
  }

  useEffect(() => {
    if (!popupOpen) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) clearSearch();
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [popupOpen]);

  function updateQuery(value: string) {
    clearSearch();
    setQuery(value);
    if (place) onChange(null);
  }

  async function searchPlaces(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (composing.current || pending.current) return;
    if (floating && picker.current) setPosition(popupPosition(picker.current));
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
      const response = await fetch(withBasePath("/api/places"), {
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
    <div
      ref={picker}
      className={popupOpen ? styles.popupAnchor : styles.picker}
      onBlur={(event) => {
        if (popupOpen && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) clearSearch();
      }}
      onKeyDown={(event) => {
        if (popupOpen && event.key === "Escape" && !composing.current && !event.nativeEvent.isComposing) {
          event.preventDefault();
          clearSearch();
          input.current?.focus();
        }
      }}
    >
      <form onSubmit={searchPlaces} role="search" aria-label={`${label} 검색`}>
        <label className={floating ? `${styles.label} ${styles.floatingLabel}` : styles.label} htmlFor={id}>
          <span>{label}</span>
          {floating && place && (
            <>
              <span aria-hidden="true" className={styles.selected}>선택됨</span>
              {place.address && <span aria-hidden="true" className={styles.selectedAddress}>{place.address}</span>}
            </>
          )}
        </label>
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
          <button
            className={styles.secondary}
            type="submit"
            disabled={!floating && search.kind === "loading"}
            aria-disabled={floating && search.kind === "loading" ? true : undefined}
            aria-expanded={floating ? popupOpen : undefined}
            aria-controls={floating ? `${id}-results` : undefined}
          >
            검색
          </button>
        </div>
      </form>
      <div
        id={`${id}-results`}
        className={popupOpen ? styles.popup : undefined}
        data-above={popupOpen && position?.opensAbove ? "" : undefined}
        style={popupOpen && position ? { maxHeight: position.maxHeight } : undefined}
      >
        <div id={`${id}-status`} role="status" className={floating && !popupOpen ? styles.screenReaderOnly : styles.hint}>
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
    </div>
  );
}
