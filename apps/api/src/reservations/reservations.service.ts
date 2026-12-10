import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { DATABASE_POOL } from '../database/database.module.js';

type ReservationStatus = 'HELD' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';

export interface ReservationRow {
  id: string;
  sessionId: string;
  customerEmail: string;
  status: ReservationStatus;
  expiresAt: Date | null;
  createdAt: Date;
  accessTokenHash?: string;
}

interface SessionRow {
  id: string;
  capacity: number;
}

interface ReservationWithSessionStart extends ReservationRow {
  startsAt: Date;
  now: Date;
}

interface OccupancyRow {
  title: string;
  description: string | null;
  startsAt: Date;
  capacity: number;
  occupied: number;
}

@Injectable()
export class ReservationsService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async getAvailability(sessionId: string) {
    const result = await this.pool.query<OccupancyRow>(
      `
        SELECT
          e.title,
          e.description,
          s.starts_at AS "startsAt",
          s.capacity,
          COUNT(r.id) FILTER (
            WHERE r.status = 'CONFIRMED'
              OR (r.status = 'HELD' AND r.expires_at > statement_timestamp())
          )::integer AS occupied
        FROM sessions AS s
        INNER JOIN events AS e ON e.id = s.event_id
        LEFT JOIN reservations AS r ON r.session_id = s.id
        WHERE s.id = $1
        GROUP BY s.id, s.capacity, s.starts_at, e.title, e.description
      `,
      [sessionId],
    );

    const occupancy = result.rows[0];
    if (!occupancy) {
      throw new NotFoundException('No existe la sesión solicitada.');
    }

    return {
      sessionId,
      title: occupancy.title,
      description: occupancy.description,
      startsAt: occupancy.startsAt,
      capacity: occupancy.capacity,
      occupied: occupancy.occupied,
      available: Math.max(occupancy.capacity - occupancy.occupied, 0),
    };
  }

  async createHold(
    sessionId: string,
    customerEmail: string,
    idempotencyKey: string,
    reservationToken: string,
  ): Promise<ReservationRow> {
    const accessTokenHash = this.hashToken(reservationToken);
    const client = await this.pool.connect();
    let transactionOpen = false;

    try {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      transactionOpen = true;

      const session = await client.query<SessionRow>(
        'SELECT id, capacity FROM sessions WHERE id = $1 FOR UPDATE',
        [sessionId],
      );
      if (!session.rows[0]) {
        throw new NotFoundException('No existe la sesión solicitada.');
      }

      // La fila de sesión serializa las solicitudes que compiten por sus cupos.
      await client.query(
        `
          UPDATE reservations
          SET status = 'EXPIRED', expires_at = NULL, updated_at = statement_timestamp()
          WHERE session_id = $1
            AND status = 'HELD'
            AND expires_at <= statement_timestamp()
        `,
        [sessionId],
      );

      const previous = await this.findByIdempotencyKey(
        client,
        sessionId,
        idempotencyKey,
      );
      if (previous) {
        if (
          previous.customerEmail !== customerEmail ||
          previous.accessTokenHash !== accessTokenHash
        ) {
          throw new ConflictException(
            'La clave de idempotencia ya fue usada con otros datos.',
          );
        }

        await client.query('COMMIT');
        transactionOpen = false;
        return this.toPublicReservation(previous);
      }

      const occupancy = await client.query<{ occupied: number }>(
        `
          SELECT COUNT(*)::integer AS occupied
          FROM reservations
          WHERE session_id = $1
            AND (
              status = 'CONFIRMED'
              OR (status = 'HELD' AND expires_at > statement_timestamp())
            )
        `,
        [sessionId],
      );

      if (occupancy.rows[0].occupied >= session.rows[0].capacity) {
        throw new ConflictException('No quedan cupos disponibles.');
      }

      const inserted = await client.query<ReservationRow>(
        `
          INSERT INTO reservations (
            session_id,
            customer_email,
            status,
            expires_at,
            idempotency_key,
            access_token_hash
          )
          SELECT
            $1,
            $2,
            'HELD',
            LEAST(statement_timestamp() + INTERVAL '10 minutes', sessions.starts_at),
            $3,
            $4
          FROM sessions
          WHERE sessions.id = $1
            AND sessions.starts_at > clock_timestamp()
          RETURNING
            id,
            session_id AS "sessionId",
            customer_email AS "customerEmail",
            status,
            expires_at AS "expiresAt",
            created_at AS "createdAt"
        `,
        [sessionId, customerEmail, idempotencyKey, accessTokenHash],
      );
      if (!inserted.rows[0]) {
        throw new ConflictException('La sesión ya comenzó.');
      }

      await client.query('COMMIT');
      transactionOpen = false;
      return inserted.rows[0];
    } catch (error) {
      if (transactionOpen) {
        await client.query('ROLLBACK').catch(() => undefined);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async confirm(
    reservationId: string,
    reservationToken: string,
  ): Promise<ReservationRow> {
    const accessTokenHash = this.hashToken(reservationToken);
    const confirmed = await this.pool.query<ReservationRow>(
      `
        UPDATE reservations
        SET status = 'CONFIRMED', expires_at = NULL, updated_at = statement_timestamp()
        WHERE id = $1
          AND access_token_hash = $2
          AND status = 'HELD'
          AND expires_at > clock_timestamp()
          AND EXISTS (
            SELECT 1
            FROM sessions
            WHERE sessions.id = reservations.session_id
              AND sessions.starts_at > clock_timestamp()
          )
        RETURNING
          id,
          session_id AS "sessionId",
          customer_email AS "customerEmail",
          status,
          expires_at AS "expiresAt",
          created_at AS "createdAt"
      `,
      [reservationId, accessTokenHash],
    );

    if (confirmed.rows[0]) {
      return confirmed.rows[0];
    }

    const expired = await this.pool.query<ReservationRow>(
      `
        UPDATE reservations
        SET status = 'EXPIRED', expires_at = NULL, updated_at = statement_timestamp()
        WHERE id = $1
          AND access_token_hash = $2
          AND status = 'HELD'
          AND expires_at <= clock_timestamp()
        RETURNING
          id,
          session_id AS "sessionId",
          customer_email AS "customerEmail",
          status,
          expires_at AS "expiresAt",
          created_at AS "createdAt"
      `,
      [reservationId, accessTokenHash],
    );
    if (expired.rows[0]) {
      throw new ConflictException('La reserva temporal expiró.');
    }

    const current = await this.pool.query<ReservationWithSessionStart>(
      `
        SELECT
          reservations.id,
          reservations.session_id AS "sessionId",
          reservations.customer_email AS "customerEmail",
          reservations.status,
          reservations.expires_at AS "expiresAt",
          reservations.created_at AS "createdAt",
          sessions.starts_at AS "startsAt",
          clock_timestamp() AS "now"
        FROM reservations
        INNER JOIN sessions ON sessions.id = reservations.session_id
        WHERE reservations.id = $1
          AND reservations.access_token_hash = $2
      `,
      [reservationId, accessTokenHash],
    );
    if (!current.rows[0]) {
      throw new NotFoundException('No existe la reserva solicitada.');
    }
    if (current.rows[0].status === 'CONFIRMED') {
      return this.toReservationRow(current.rows[0]);
    }
    if (current.rows[0].startsAt <= current.rows[0].now) {
      throw new ConflictException('La sesión ya comenzó.');
    }

    throw new ConflictException(
      `La reserva no se puede confirmar porque su estado es ${current.rows[0].status}.`,
    );
  }

  async cancel(
    reservationId: string,
    reservationToken: string,
  ): Promise<ReservationRow> {
    const accessTokenHash = this.hashToken(reservationToken);
    const client = await this.pool.connect();
    let transactionOpen = false;

    try {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      transactionOpen = true;

      const current = await client.query<ReservationRow>(
        `
          SELECT
            id,
            session_id AS "sessionId",
            customer_email AS "customerEmail",
            status,
            expires_at AS "expiresAt",
            created_at AS "createdAt"
          FROM reservations
          WHERE id = $1
            AND access_token_hash = $2
          FOR UPDATE
        `,
        [reservationId, accessTokenHash],
      );
      const reservation = current.rows[0];

      if (!reservation) {
        throw new NotFoundException('No existe la reserva solicitada.');
      }

      if (
        reservation.status === 'CANCELLED' ||
        reservation.status === 'EXPIRED'
      ) {
        await client.query('COMMIT');
        transactionOpen = false;
        return reservation;
      }

      const session = await client.query<{ startsAt: Date; now: Date }>(
        `
          SELECT starts_at AS "startsAt", clock_timestamp() AS now
          FROM sessions
          WHERE id = $1
        `,
        [reservation.sessionId],
      );

      if (
        reservation.status === 'HELD' &&
        reservation.expiresAt !== null &&
        reservation.expiresAt <= session.rows[0].now
      ) {
        const expired = await this.updateReservationStatus(
          client,
          reservationId,
          'EXPIRED',
        );
        await client.query('COMMIT');
        transactionOpen = false;
        return expired;
      }

      if (session.rows[0].startsAt <= session.rows[0].now) {
        throw new ConflictException(
          'No se puede cancelar una sesión que ya comenzó.',
        );
      }

      const cancelled = await this.updateReservationStatus(
        client,
        reservationId,
        'CANCELLED',
      );
      await client.query('COMMIT');
      transactionOpen = false;
      return cancelled;
    } catch (error) {
      if (transactionOpen) {
        await client.query('ROLLBACK').catch(() => undefined);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  private async updateReservationStatus(
    client: PoolClient,
    reservationId: string,
    status: 'CANCELLED' | 'EXPIRED',
  ): Promise<ReservationRow> {
    const result = await client.query<ReservationRow>(
      `
        UPDATE reservations
        SET status = $2, expires_at = NULL, updated_at = statement_timestamp()
        WHERE id = $1
        RETURNING
          id,
          session_id AS "sessionId",
          customer_email AS "customerEmail",
          status,
          expires_at AS "expiresAt",
          created_at AS "createdAt"
      `,
      [reservationId, status],
    );

    return result.rows[0];
  }

  private toReservationRow(
    reservation: ReservationWithSessionStart,
  ): ReservationRow {
    return {
      id: reservation.id,
      sessionId: reservation.sessionId,
      customerEmail: reservation.customerEmail,
      status: reservation.status,
      expiresAt: reservation.expiresAt,
      createdAt: reservation.createdAt,
    };
  }

  private toPublicReservation(reservation: ReservationRow): ReservationRow {
    return {
      id: reservation.id,
      sessionId: reservation.sessionId,
      customerEmail: reservation.customerEmail,
      status: reservation.status,
      expiresAt: reservation.expiresAt,
      createdAt: reservation.createdAt,
    };
  }

  private async findByIdempotencyKey(
    client: PoolClient,
    sessionId: string,
    idempotencyKey: string,
  ): Promise<ReservationRow | undefined> {
    const result = await client.query<ReservationRow>(
      `
        SELECT
          id,
          session_id AS "sessionId",
          customer_email AS "customerEmail",
          status,
          expires_at AS "expiresAt",
          created_at AS "createdAt"
          , access_token_hash AS "accessTokenHash"
        FROM reservations
        WHERE session_id = $1 AND idempotency_key = $2
      `,
      [sessionId, idempotencyKey],
    );

    return result.rows[0];
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
