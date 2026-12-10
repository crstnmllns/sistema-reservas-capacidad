import { Transform } from 'class-transformer';
import { IsEmail, IsUUID } from 'class-validator';

export class CreateReservationDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  customerEmail!: string;

  @IsUUID('4')
  reservationToken!: string;
}
