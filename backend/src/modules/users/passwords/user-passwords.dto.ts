import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class ResetUrlDto {
  @ApiProperty({ example: 'http://localhost:5173/reset-password/abc' })
  resetUrl: string;
}

export class AdminSetPasswordDto {
  /** USER-4: the same length rule as activating an account. */
  @ApiProperty({ minLength: 8, maxLength: 128, example: 'mat-khau-moi-123' })
  @IsString()
  @Matches(/^[\s\S]{8,128}$/)
  password: string;
}
