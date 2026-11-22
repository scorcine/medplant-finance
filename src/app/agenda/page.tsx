"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, EyeOff } from "lucide-react";
import { Field, SelectInput, TextInput } from "@/components/form-field";
import { ImportAgenda } from "@/components/import-agenda";
import type { Shift, ShiftLocation } from "@/lib/types";
import { loadLocations, saveLocations, todayKey } from "@/lib/records";
import {
  addShift,
  hideTitle,
  loadCalendars,
  loadHiddenTitles,
  loadImportedShifts,
  mergeShifts,
  rematchImportedShifts,
  saveImportedShifts,
  unhideTitle,
  type AgendaCalendar,
} from "@/lib/shifts-store";
import { cn, formatBRL } from "@/lib/utils";

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function buildMonthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const startPad = first.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < startPad; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export default function AgendaPage() {
  const today = todayKey();
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [agenda, setAgenda] = useState<Shift[]>([]);
  const [places, setPlaces] = useState<ShiftLocation[]>([]);
  const [calendars, setCalendars] = useState<AgendaCalendar[]>([]);
  const [focus, setFocus] = useState("juntos");
  const [selectedDay, setSelectedDay] = useState(today);
  const [draft, setDraft] = useState({ date: today, start: "19:00", end: "07:00", locationId: "" });
  const [notice, setNotice] = useState("");
  const [hidden, setHidden] = useState<string[]>([]);
  const [hiddenNotice, setHiddenNotice] = useState("");

  useEffect(() => {
    const loadedPlaces = loadLocations();
    setPlaces(loadedPlaces);
    setDraft((current) => ({ ...current, locationId: current.locationId || loadedPlaces[0]?.id || "" }));
    setCalendars(loadCalendars());
    setAgenda(mergeShifts(loadImportedShifts()));
    setHidden(loadHiddenTitles());
  }, []);

  function hideEvent(title: string) {
    hideTitle(title);
    const kept = loadImportedShifts();
    saveImportedShifts(kept);
    setAgenda(mergeShifts(kept));
    setHidden(loadHiddenTitles());
  }

  function showAgain(title: string) {
    unhideTitle(title);
    setHidden(loadHiddenTitles());
    setHiddenNotice(`“${title}” volta a aparecer quando você clicar em Atualizar nas agendas conectadas.`);
  }

  function placeOf(id: string) {
    return places.find((place) => place.id === id);
  }

  function labelOf(shift: Shift) {
    return placeOf(shift.locationId)?.name ?? shift.title ?? "Compromisso";
  }

  const grid = useMemo(
    () => buildMonthGrid(cursor.year, cursor.month),
    [cursor.year, cursor.month],
  );

  const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(
    new Date(cursor.year, cursor.month, 1),
  );

  function dateKey(day: number) {
    return `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  function shiftCursor(delta: number) {
    setCursor((current) => {
      const next = new Date(current.year, current.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  function assignLocation(shift: Shift, locationId: string) {
    if (!locationId) return;
    const code = shift.title?.trim();
    const nextPlaces = places.map((place) =>
      place.id === locationId && code && !(place.codes ?? []).some((item) => item.toLowerCase() === code.toLowerCase())
        ? { ...place, codes: [...(place.codes?.length ? place.codes : [place.name]), code] }
        : place,
    );
    saveLocations(nextPlaces);
    setPlaces(nextPlaces);
    const rematched = rematchImportedShifts(nextPlaces);
    const imported = rematched.map((item) =>
      item.id === shift.id ? { ...item, locationId, manualLocation: true } : item,
    );
    saveImportedShifts(imported);
    setAgenda(mergeShifts(imported));
  }

  const visible = focus === "juntos" ? agenda : agenda.filter((shift) => shift.calendarId === focus);
  const dayItems = visible
    .filter((shift) => shift.date === selectedDay)
    .sort((a, b) => a.start.localeCompare(b.start));
  const monthPrefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}`;
  const byPlace = (() => {
    const map = new Map<string, { place: ShiftLocation; count: number; total: number }>();
    for (const shift of visible) {
      if (!shift.date.startsWith(monthPrefix)) continue;
      const place = placeOf(shift.locationId);
      if (!place) continue;
      const current = map.get(place.id) ?? { place, count: 0, total: 0 };
      current.count += 1;
      current.total += place.defaultRate;
      map.set(place.id, current);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total || a.place.name.localeCompare(b.place.name));
  })();
  const receiveTotal = byPlace.reduce((sum, item) => sum + item.total, 0);
  const receiveCount = byPlace.reduce((sum, item) => sum + item.count, 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Agenda</h1>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            Compromissos de cada um e de todos juntos. O plantão ganha valor pelo local.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFocus("juntos")}
            className={cn(
              "rounded-xl px-4 py-2 text-sm font-medium",
              focus === "juntos" ? "bg-[var(--color-accent)] text-white" : "border border-[var(--color-border)] text-[var(--color-muted)]",
            )}
          >
            Juntos
          </button>
          {calendars.map((calendar) => (
            <button
              key={calendar.id}
              type="button"
              onClick={() => setFocus(calendar.id)}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium",
                focus === calendar.id ? "text-white" : "border border-[var(--color-border)] text-[var(--color-muted)]",
              )}
              style={focus === calendar.id ? { backgroundColor: calendar.color } : undefined}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: calendar.color }} aria-hidden />
              {calendar.name}
            </button>
          ))}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 md:p-5">
          <div className="mb-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => shiftCursor(-1)}
              className="rounded-lg p-2 text-[var(--color-muted)] hover:bg-[var(--color-surface-elevated)]"
              aria-label="Mês anterior"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <h2 className="text-lg font-semibold capitalize">{monthLabel}</h2>
            <button
              type="button"
              onClick={() => shiftCursor(1)}
              className="rounded-lg p-2 text-[var(--color-muted)] hover:bg-[var(--color-surface-elevated)]"
              aria-label="Próximo mês"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-[var(--color-muted)]">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-2">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {grid.map((day, index) => {
              if (day === null) return <div key={`empty-${index}`} className="min-h-[5rem] rounded-xl" />;
              const key = dateKey(day);
              const dayShifts = visible.filter((shift) => shift.date === key);
              return (
                <button
                  type="button"
                  key={key}
                  onClick={() => setSelectedDay(key)}
                  className={cn(
                    "min-h-[5rem] rounded-xl border p-1.5 text-left transition-colors hover:bg-[var(--color-surface-elevated)]",
                    key === selectedDay ? "border-[var(--color-accent)]" : "border-transparent",
                  )}
                >
                  <span className={cn("text-xs font-medium", key === today && "text-[var(--color-accent)]")}>{day}</span>
                  <div className="mt-1 space-y-0.5">
                    {dayShifts.slice(0, 3).map((shift) => (
                      <div
                        key={shift.id}
                        className="truncate rounded px-1 py-0.5 text-[10px] font-medium text-white"
                        style={{ backgroundColor: shift.color ?? placeOf(shift.locationId)?.color ?? "#64748b" }}
                        title={`${shift.ownerName ? `${shift.ownerName} · ` : ""}${labelOf(shift)}`}
                      >
                        {labelOf(shift)}
                      </div>
                    ))}
                    {dayShifts.length > 3 ? (
                      <p className="text-[10px] text-[var(--color-muted)]">+{dayShifts.length - 3}</p>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <h2 className="font-semibold">
              {new Date(selectedDay + "T12:00:00").toLocaleDateString("pt-BR", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </h2>
            <ul className="mt-4 space-y-3">
              {dayItems.length === 0 ? (
                <li className="text-sm text-[var(--color-muted)]">Nenhum compromisso neste dia.</li>
              ) : (
                dayItems.map((shift) => {
                  const location = placeOf(shift.locationId);
                  return (
                    <li key={shift.id} className="rounded-xl bg-[var(--color-surface-elevated)] p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="flex items-center gap-2 text-sm font-medium">
                            {shift.color ? (
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: shift.color }} aria-hidden />
                            ) : null}
                            {labelOf(shift)}
                          </p>
                          <p className="text-xs text-[var(--color-muted)]">
                            {shift.ownerName ? `${shift.ownerName} · ` : ""}
                            {shift.start}–{shift.end}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          {location ? <p className="text-sm font-semibold">{formatBRL(location.defaultRate)}</p> : null}
                          {shift.id.startsWith("gcal-") && shift.title ? (
                            <button
                              type="button"
                              onClick={() => hideEvent(shift.title ?? "")}
                              className="inline-flex items-center gap-1 text-xs text-[var(--color-muted)] hover:text-[var(--color-danger)]"
                              title={`Ocultar “${shift.title}” em todos os dias`}
                            >
                              <EyeOff className="h-3.5 w-3.5" aria-hidden />
                              Ocultar
                            </button>
                          ) : null}
                        </div>
                      </div>
                      {shift.id.startsWith("gcal-") && !location ? (
                        <div className="mt-2 space-y-2 text-xs text-[var(--color-muted)]">
                          {places.length > 0 ? (
                            <label className="block">
                              É plantão? Escolha qual
                              <select
                                className="mt-1 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1.5 text-sm text-[var(--color-foreground)]"
                                value=""
                                onChange={(event) => assignLocation(shift, event.target.value)}
                              >
                                <option value="">Não é plantão</option>
                                {places.map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {item.name} · {formatBRL(item.defaultRate)}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : null}
                          {shift.title ? (
                            <Link
                              href={`/locais?codigo=${encodeURIComponent(shift.title)}`}
                              className="inline-block text-[var(--color-accent)] hover:underline"
                            >
                              Cadastrar “{shift.title}” como novo plantão
                            </Link>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })
              )}
            </ul>
          </div>

          {hidden.length > 0 ? (
            <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
              <h2 className="font-semibold">Compromissos ocultos</h2>
              <p className="mt-1 text-xs text-[var(--color-muted)]">Não aparecem na agenda nem contam no balanço.</p>
              <ul className="mt-3 space-y-2">
                {hidden.map((title) => (
                  <li key={title} className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate">{title}</span>
                    <button
                      type="button"
                      onClick={() => showAgain(title)}
                      className="shrink-0 text-xs text-[var(--color-accent)] hover:underline"
                    >
                      Mostrar de novo
                    </button>
                  </li>
                ))}
              </ul>
              {hiddenNotice ? <p className="mt-3 text-xs text-[var(--color-muted)]">{hiddenNotice}</p> : null}
            </div>
          ) : hiddenNotice ? (
            <p className="text-xs text-[var(--color-muted)]">{hiddenNotice}</p>
          ) : null}

          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <h2 className="font-semibold">Plantões no mês por pessoa</h2>
            <ul className="mt-3 space-y-2">
              {calendars.map((calendar) => {
                const items = agenda.filter(
                  (shift) =>
                    shift.calendarId === calendar.id && shift.date.startsWith(monthPrefix) && placeOf(shift.locationId),
                );
                const total = items.reduce((sum, shift) => sum + (placeOf(shift.locationId)?.defaultRate ?? 0), 0);
                return (
                  <li key={calendar.id} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: calendar.color }} />
                      {calendar.name} · {items.length}
                    </span>
                    <span className="font-medium">{formatBRL(total)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>

      {places.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--color-border)] p-5 text-sm text-[var(--color-muted)]">
          Cadastre seus plantões com o código usado na agenda (por exemplo SAMU 19) e o valor. Também dá para clicar
          num dia e cadastrar direto pelo compromisso.{" "}
          <Link href="/locais" className="text-[var(--color-accent)] hover:underline">
            Cadastrar plantão
          </Link>
        </p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!draft.locationId) return;
            const saved = addShift({
              id: `manual-${crypto.randomUUID()}`,
              date: draft.date,
              start: draft.start,
              end: draft.end,
              locationId: draft.locationId,
              paid: false,
            });
            setAgenda(mergeShifts(saved));
            const place = placeOf(draft.locationId);
            setNotice(place ? `Plantão salvo com ${formatBRL(place.defaultRate)}.` : "Plantão salvo.");
          }}
          className="grid gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 md:grid-cols-4"
        >
          <h2 className="font-semibold md:col-span-4">Cadastrar plantão manualmente</h2>
          <Field label="Data">
            <TextInput type="date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} required />
          </Field>
          <Field label="Início">
            <TextInput type="time" value={draft.start} onChange={(event) => setDraft({ ...draft, start: event.target.value })} required />
          </Field>
          <Field label="Fim">
            <TextInput type="time" value={draft.end} onChange={(event) => setDraft({ ...draft, end: event.target.value })} required />
          </Field>
          <Field label="Local">
            <SelectInput value={draft.locationId} onChange={(event) => setDraft({ ...draft, locationId: event.target.value })}>
              {places.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name} · {formatBRL(place.defaultRate)}
                </option>
              ))}
            </SelectInput>
          </Field>
          <div className="md:col-span-4 flex flex-wrap items-center gap-3">
            <button type="submit" className="rounded-xl bg-[var(--color-accent)] px-4 py-2.5 text-sm font-semibold text-white">
              Cadastrar plantão
            </button>
            <p className="text-sm text-[var(--color-muted)]">
              Valor automático: {formatBRL(placeOf(draft.locationId)?.defaultRate ?? 0)}
            </p>
            {notice ? <p className="text-sm text-[var(--color-success)]">{notice}</p> : null}
          </div>
        </form>
      )}

      <ImportAgenda
        onImported={() => {
          setCalendars(loadCalendars());
          setAgenda(mergeShifts(loadImportedShifts()));
        }}
      />

      <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold">A receber no mês por local</h2>
            <p className="mt-1 text-sm text-[var(--color-muted)]">
              Soma dos plantões de {monthLabel}
              {focus === "juntos" ? "" : ` · ${calendars.find((calendar) => calendar.id === focus)?.name ?? ""}`}.
            </p>
          </div>
          {byPlace.length > 0 ? (
            <p className="text-sm font-semibold">
              {receiveCount} plantão{receiveCount === 1 ? "" : "ões"} · {formatBRL(receiveTotal)}
            </p>
          ) : null}
        </div>
        {byPlace.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--color-muted)]">
            Nenhum plantão com valor cadastrado neste mês. Associe os compromissos aos locais em{" "}
            <Link href="/locais" className="text-[var(--color-accent)] hover:underline">
              Plantões e valores
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--color-border)]">
            {byPlace.map(({ place, count, total }) => (
              <li key={place.id} className="flex items-center justify-between gap-3 py-3 text-sm first:pt-0 last:pb-0">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: place.color }} aria-hidden />
                  <span className="truncate font-medium">{place.name}</span>
                  <span className="shrink-0 text-[var(--color-muted)]">
                    · {count}× {formatBRL(place.defaultRate)}
                  </span>
                </span>
                <span className="shrink-0 font-semibold">{formatBRL(total)}</span>
              </li>
            ))}
            <li className="flex items-center justify-between gap-3 border-t border-[var(--color-border)] pt-3 text-sm font-semibold">
              <span>Total a receber</span>
              <span>{formatBRL(receiveTotal)}</span>
            </li>
          </ul>
        )}
      </section>
    </div>
  );
}
