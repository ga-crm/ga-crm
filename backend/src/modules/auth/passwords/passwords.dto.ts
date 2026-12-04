import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  currentPassword: string;

  /** USER-4: the same length rule as activating an account. */
  @ApiProperty({ minLength: 8, maxLength: 128, example: 'mat-khau-moi-123' })
  @IsString()
  @Matches(/^[\s\S]{8,128}$/)
  newPassword: string;
}

export class ResetPasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  token: string;

  @ApiProperty({ minLength: 8, maxLength: 128, example: 'mat-khau-moi-123' })
  @IsString()
  @Matches(/^[\s\S]{8,128}$/)
  password: string;
}

export class PasswordResetInfoDto {
  @ApiProperty({ example: 'fc1@ga1.gacrm.local' })
  email: string;
}
