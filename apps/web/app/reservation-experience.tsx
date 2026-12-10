"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const SESSION_ID = "20000000-0000-4000-8000-000000000001";

type Availability = {
  sessionId: string;
  title: string;
  description: string | null;
  startsAt: string;
  capacity: number;
  occupied: number;
  available: number;
};

type Reservation = {
  id: string;
  sessionId: string;
  customerEmail: string;
  status: "HELD" | "CONFIRMED" | "CANCELLED" | "EXPIRED";
  expiresAt: string | null;
  createdAt: string;
};

type PendingAction = "reserve" | "confirm" | "cancel" | null;

async function responseError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    message?: unknown;
  } | null;

  if (Array.isArray(body?.message)) {
    return body.message.join(" ");
  }

  if (typeof body?.message === "string") {
    return body.message;
  }

  return `La solicitud no se pudo completar (${response.status}).`;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("es-CL", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Santiago",
  }).format(new Date(value));
}

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}

export function ReservationExperience() {
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [email, setEmail] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [reservationToken, setReservationToken] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAvailability = useCallback(async () => {
    setRefreshing(true);

    try {
      const response = await fetch(
        `${API_BASE_URL}/sessions/${SESSION_ID}/availability`,
        { cache: "no-store" },
      );

      if (!response.ok) {
        throw new Error(await responseError(response));
      }

      const data = (await response.json()) as Availability;
      setAvailability(data);
      setError(null);
    } catch {
      setError(
        "No pudimos consultar los cupos. Revisa que la API y PostgreSQL estén funcionando.",
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAvailability();
  }, [loadAvailability]);

  useEffect(() => {
    if (
      !reservation ||
      reservation.status !== "HELD" ||
      !reservation.expiresAt
    ) {
      return;
    }

    const updateCountdown = () => {
      const remaining = Math.max(
        0,
        Math.ceil((Date.parse(reservation.expiresAt!) - Date.now()) / 1000),
      );
      setSecondsLeft(remaining);

      if (remaining === 0) {
        setReservation((current) =>
          current?.id === reservation.id
            ? { ...current, status: "EXPIRED" }
            : current,
        );
        setNotice(
          "El tiempo de reserva terminó. Puedes revisar los cupos de nuevo.",
        );
        void loadAvailability();
      }
    };

    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [reservation, loadAvailability]);

  async function handleReserve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!availability || availability.available < 1 || pendingAction) {
      return;
    }

    setPendingAction("reserve");
    setError(null);
    setNotice(null);

    const key = idempotencyKey ?? crypto.randomUUID();
    const token = reservationToken ?? crypto.randomUUID();
    setIdempotencyKey(key);
    setReservationToken(token);

    try {
      const response = await fetch(
        `${API_BASE_URL}/sessions/${SESSION_ID}/reservations`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": key,
            "Reservation-Token": token,
          },
          body: JSON.stringify({
            customerEmail: email,
            reservationToken: token,
          }),
        },
      );

      if (!response.ok) {
        throw new Error(await responseError(response));
      }

      const data = (await response.json()) as Reservation;
      setReservation(data);
      setSecondsLeft(
        data.expiresAt
          ? Math.max(
              0,
              Math.ceil((Date.parse(data.expiresAt) - Date.now()) / 1000),
            )
          : 0,
      );
      setIdempotencyKey(null);
      setNotice("Tu cupo está apartado durante 10 minutos.");
      void loadAvailability();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "No pudimos crear la reserva. Inténtalo de nuevo.",
      );
    } finally {
      setPendingAction(null);
    }
  }

  async function handleConfirm() {
    if (!reservation || reservation.status !== "HELD" || pendingAction) {
      return;
    }

    setPendingAction("confirm");
    setError(null);

    try {
      const response = await fetch(
        `${API_BASE_URL}/reservations/${reservation.id}/confirm`,
        {
          method: "POST",
          headers: { "Reservation-Token": reservationToken ?? "" },
        },
      );

      if (!response.ok) {
        throw new Error(await responseError(response));
      }

      const confirmed = (await response.json()) as Reservation;
      setReservation(confirmed);
      setSecondsLeft(0);
      setNotice("Reserva confirmada. ¡Te esperamos!");
      void loadAvailability();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "No pudimos confirmar la reserva.",
      );
      void loadAvailability();
    } finally {
      setPendingAction(null);
    }
  }

  async function handleCancel() {
    if (
      !reservation ||
      (reservation.status !== "HELD" && reservation.status !== "CONFIRMED") ||
      pendingAction
    ) {
      return;
    }

    setPendingAction("cancel");
    setError(null);

    try {
      const response = await fetch(
        `${API_BASE_URL}/reservations/${reservation.id}`,
        {
          method: "DELETE",
          headers: { "Reservation-Token": reservationToken ?? "" },
        },
      );

      if (!response.ok) {
        throw new Error(await responseError(response));
      }

      const cancelled = (await response.json()) as Reservation;
      setReservation(cancelled);
      setSecondsLeft(0);
      setNotice(
        cancelled.status === "EXPIRED"
          ? "El plazo del apartado terminó; el cupo ya está disponible."
          : "Reserva cancelada. El cupo quedó disponible.",
      );
      void loadAvailability();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "No pudimos cancelar la reserva.",
      );
      void loadAvailability();
    } finally {
      setPendingAction(null);
    }
  }

  function startAnotherReservation() {
    setReservation(null);
    setIdempotencyKey(null);
    setReservationToken(null);
    setSecondsLeft(0);
    setError(null);
    setNotice(null);
  }

  const isHolding = reservation?.status === "HELD";
  const isConfirmed = reservation?.status === "CONFIRMED";
  const isSoldOut = availability !== null && availability.available === 0;

  return (
    <main className="min-h-screen overflow-hidden px-5 pb-10 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex items-center justify-between py-6 sm:py-8">
          <a
            href="#inicio"
            className="flex items-center gap-3"
            aria-label="Turno, inicio"
          >
            <span className="grid size-10 place-items-center rounded-2xl bg-[#293b32] text-lg font-semibold text-[#f3f0e7]">
              t.
            </span>
            <span className="text-xl font-semibold tracking-tight">turno</span>
          </a>
          <span className="hidden rounded-full border border-[#d9d8ce] px-4 py-2 text-xs font-medium uppercase tracking-[0.18em] text-[#5d6a60] sm:inline-flex">
            Experiencias locales
          </span>
          <a
            href="#reserva"
            className="rounded-full bg-[#e6eddb] px-4 py-2.5 text-sm font-semibold text-[#354b3c] transition hover:bg-[#d9e4cc]"
          >
            Reservar
          </a>
        </header>

        <section
          id="inicio"
          className="grid items-center gap-12 pb-12 pt-10 sm:gap-16 sm:pb-20 sm:pt-16 lg:grid-cols-[1.05fr_0.95fr]"
        >
          <div className="max-w-xl">
            <p className="mb-6 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-[#64806c]">
              <span className="size-2 rounded-full bg-[#e27855]" />
              Santiago · cupos limitados
            </p>
            <h1 className="text-balance text-5xl font-medium leading-[1.04] tracking-[-0.055em] text-[#24332a] sm:text-6xl lg:text-7xl">
              Haz espacio para algo{" "}
              <span className="text-[#789477]">nuevo.</span>
            </h1>
            <p className="mt-7 max-w-lg text-lg leading-8 text-[#68736a]">
              Encuentros pequeños, ideas frescas y tiempo para aprender. Reserva
              tu lugar en una experiencia hecha para disfrutar sin apuro.
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm text-[#56645a]">
              <span className="flex items-center gap-2">
                <span className="text-[#d87e5a]">✳</span> Reserva en segundos
              </span>
              <span className="flex items-center gap-2">
                <span className="text-[#d87e5a]">✳</span> Cupo protegido por 10
                min
              </span>
            </div>
          </div>

          <section
            id="reserva"
            aria-labelledby="experience-title"
            className="relative mx-auto w-full max-w-lg scroll-mt-8"
          >
            <div className="absolute -right-8 -top-10 size-36 rounded-full bg-[#e7d6b9] opacity-70 blur-2xl" />
            <div className="absolute -bottom-8 -left-10 size-40 rounded-full bg-[#cbd8bd] opacity-80 blur-2xl" />
            <div className="relative overflow-hidden rounded-[2rem] border border-white/70 bg-white/90 p-6 shadow-[0_28px_90px_-42px_rgba(43,57,46,0.32)] backdrop-blur sm:p-8">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-[#f3f1e9] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#68776a]">
                  Próxima sesión
                </span>
                <button
                  type="button"
                  onClick={() => void loadAvailability()}
                  disabled={refreshing}
                  className="rounded-full p-2 text-[#758176] transition hover:bg-[#f3f1e9] hover:text-[#293b32] disabled:opacity-50"
                  aria-label="Actualizar disponibilidad"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="none"
                    className={`size-4 ${refreshing ? "animate-spin" : ""}`}
                  >
                    <path
                      d="M16.2 8A6.5 6.5 0 0 0 4.4 5.5L3 7m0 0V3.8M3 7h3.2M3.8 12A6.5 6.5 0 0 0 15.6 14.5L17 13m0 0v3.2M17 13h-3.2"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </div>

              {availability ? (
                <>
                  <div className="mt-6">
                    <h2
                      id="experience-title"
                      className="text-2xl font-semibold tracking-tight text-[#293b32] sm:text-[1.75rem]"
                    >
                      {availability.title}
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-[#788078]">
                      {availability.description}
                    </p>
                  </div>

                  <div className="mt-6 flex items-center gap-3 rounded-2xl bg-[#f7f6f1] px-4 py-3.5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-[#71886e] shadow-sm">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        className="size-5"
                      >
                        <rect
                          x="3.5"
                          y="5"
                          width="17"
                          height="15.5"
                          rx="3"
                          stroke="currentColor"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                        />
                      </svg>
                    </span>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#92998f]">
                        Fecha y hora
                      </p>
                      <p className="mt-1 text-sm font-medium capitalize text-[#455349]">
                        {formatDate(availability.startsAt)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-2xl bg-[#edf2e7] px-4 py-4">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#71816f]">
                        Disponibilidad
                      </p>
                      <p className="mt-1 text-sm text-[#465a49]">
                        {availability.available > 0
                          ? "Aún puedes sumarte"
                          : "Se completaron los cupos"}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-3xl font-semibold tracking-tight text-[#354b3c]">
                        {availability.available}
                      </span>
                      <span className="ml-1 text-xs text-[#71816f]">
                        / {availability.capacity}
                      </span>
                    </div>
                  </div>

                  {error && (
                    <p
                      role="alert"
                      className="mt-4 rounded-xl bg-[#fff0eb] px-4 py-3 text-sm text-[#a54532]"
                    >
                      {error}
                    </p>
                  )}
                  {notice && !error && (
                    <p
                      role="status"
                      aria-live="polite"
                      className="mt-4 rounded-xl bg-[#eff5e9] px-4 py-3 text-sm text-[#466047]"
                    >
                      {notice}
                    </p>
                  )}

                  {isHolding && (
                    <div className="mt-5 rounded-2xl border border-[#eadfc8] bg-[#fcf8ef] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#98734a]">
                            Tu cupo está apartado
                          </p>
                          <p className="mt-1 text-sm text-[#73654f]">
                            Confirma antes de que termine el tiempo.
                          </p>
                        </div>
                        <span className="font-mono text-xl font-semibold tabular-nums text-[#8d6038]">
                          {formatCountdown(secondsLeft)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleConfirm()}
                        disabled={pendingAction !== null || secondsLeft === 0}
                        className="mt-4 flex h-12 w-full items-center justify-center rounded-xl bg-[#293b32] px-5 text-sm font-semibold text-white transition hover:bg-[#3a5144] disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        {pendingAction === "confirm"
                          ? "Confirmando…"
                          : "Confirmar mi reserva"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCancel()}
                        disabled={pendingAction !== null}
                        className="mt-3 flex h-10 w-full items-center justify-center rounded-xl border border-[#e7ddca] px-5 text-sm font-semibold text-[#806d50] transition hover:bg-[#f7f0e3] disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        {pendingAction === "cancel"
                          ? "Cancelando…"
                          : "Cancelar apartado"}
                      </button>
                    </div>
                  )}

                  {isConfirmed && (
                    <div className="mt-5 rounded-2xl border border-[#d6e4d0] bg-[#f3f8ef] p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#547353]">
                        Reserva confirmada
                      </p>
                      <p className="mt-1 break-all text-sm text-[#596b55]">
                        Código: {reservation.id}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
                        <button
                          type="button"
                          onClick={() => void handleCancel()}
                          disabled={pendingAction !== null}
                          className="text-sm font-semibold text-[#936249] underline decoration-[#d8b6a1] underline-offset-4 disabled:opacity-55"
                        >
                          {pendingAction === "cancel"
                            ? "Cancelando…"
                            : "Cancelar reserva"}
                        </button>
                        <button
                          type="button"
                          onClick={startAnotherReservation}
                          className="text-sm font-semibold text-[#48634a] underline decoration-[#a5b99c] underline-offset-4"
                        >
                          Hacer otra reserva
                        </button>
                      </div>
                    </div>
                  )}

                  {reservation?.status === "EXPIRED" && (
                    <p className="mt-4 rounded-xl bg-[#f7f3e9] px-4 py-3 text-sm text-[#806b48]">
                      La reserva temporal expiró. Puedes intentar reservar de
                      nuevo.
                    </p>
                  )}

                  {!isHolding && !isConfirmed && (
                    <form onSubmit={handleReserve} className="mt-5">
                      <label
                        htmlFor="customer-email"
                        className="mb-2 block text-xs font-semibold text-[#59665b]"
                      >
                        Tu correo electrónico
                      </label>
                      <input
                        id="customer-email"
                        type="email"
                        autoComplete="email"
                        required
                        maxLength={254}
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="nombre@correo.com"
                        className="h-12 w-full rounded-xl border border-[#e1e2d9] bg-white px-4 text-sm text-[#344239] outline-none transition placeholder:text-[#a2a69e] focus:border-[#839d7b] focus:ring-4 focus:ring-[#eaf0e5]"
                      />
                      <button
                        type="submit"
                        disabled={pendingAction !== null || isSoldOut}
                        className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#d97855] px-5 text-sm font-semibold text-white shadow-[0_8px_20px_-10px_rgba(184,89,60,0.8)] transition hover:bg-[#c96847] disabled:cursor-not-allowed disabled:bg-[#b9b9ae] disabled:shadow-none"
                      >
                        {pendingAction === "reserve"
                          ? "Apartando tu cupo…"
                          : isSoldOut
                            ? "Sin cupos disponibles"
                            : "Reservar mi cupo"}
                        {pendingAction !== "reserve" && !isSoldOut && (
                          <span aria-hidden="true">→</span>
                        )}
                      </button>
                    </form>
                  )}

                  <p className="mt-4 text-center text-[11px] leading-5 text-[#92988f]">
                    No se realiza ningún cobro. Tu cupo queda apartado por 10
                    minutos.
                  </p>
                </>
              ) : (
                <div
                  className="py-14 text-center"
                  role="status"
                  aria-live="polite"
                >
                  <span className="mx-auto grid size-11 place-items-center rounded-full bg-[#edf2e7] text-[#657d65]">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      fill="none"
                      className="size-5 animate-spin"
                    >
                      <circle
                        cx="12"
                        cy="12"
                        r="8"
                        stroke="currentColor"
                        strokeOpacity=".25"
                        strokeWidth="3"
                      />
                      <path
                        d="M20 12a8 8 0 0 0-8-8"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                  <p className="mt-4 text-sm font-medium text-[#59665b]">
                    Consultando disponibilidad…
                  </p>
                  {error && (
                    <p
                      role="alert"
                      className="mx-auto mt-4 max-w-xs text-sm text-[#a54532]"
                    >
                      {error}
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        </section>

        <footer className="flex flex-col gap-2 border-t border-[#deded4] py-5 text-xs text-[#899087] sm:flex-row sm:items-center sm:justify-between">
          <span>Turno · experiencias para compartir</span>
          <span>Una demostración de reservas con cupos limitados</span>
        </footer>
      </div>
    </main>
  );
}
