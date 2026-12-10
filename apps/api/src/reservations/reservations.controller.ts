import {
  Body,
  Controller,
  createParamDecorator,
  Delete,
  ExecutionContext,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CreateReservationDto } from './create-reservation.dto.js';
import { ReservationsService } from './reservations.service.js';

const IdempotencyKey = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | undefined => {
    const headers = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
    }>().headers;
    const value = headers['idempotency-key'];

    return Array.isArray(value) ? value[0] : value;
  },
);

const ReservationToken = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | undefined => {
    const headers = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
    }>().headers;
    const value = headers['reservation-token'];
    return Array.isArray(value) ? value[0] : value;
  },
);

@Controller()
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Get('sessions/:sessionId/availability')
  getAvailability(
    @Param('sessionId', new ParseUUIDPipe({ version: '4' })) sessionId: string,
  ) {
    return this.reservationsService.getAvailability(sessionId);
  }

  @Post('sessions/:sessionId/reservations')
  createHold(
    @Param('sessionId', new ParseUUIDPipe({ version: '4' })) sessionId: string,
    @IdempotencyKey(new ParseUUIDPipe({ version: '4' }))
    idempotencyKey: string,
    @Body() request: CreateReservationDto,
  ) {
    return this.reservationsService.createHold(
      sessionId,
      request.customerEmail,
      idempotencyKey,
      request.reservationToken,
    );
  }

  @Post('reservations/:reservationId/confirm')
  confirm(
    @Param('reservationId', new ParseUUIDPipe({ version: '4' }))
    reservationId: string,
    @ReservationToken(new ParseUUIDPipe({ version: '4' }))
    reservationToken: string,
  ) {
    return this.reservationsService.confirm(reservationId, reservationToken);
  }

  @Delete('reservations/:reservationId')
  cancel(
    @Param('reservationId', new ParseUUIDPipe({ version: '4' }))
    reservationId: string,
    @ReservationToken(new ParseUUIDPipe({ version: '4' }))
    reservationToken: string,
  ) {
    return this.reservationsService.cancel(reservationId, reservationToken);
  }
}
