import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class AcceptInviteDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  token: string;

  /** USER-4 */
  @ApiProperty({ minLength: 8, maxLength: 128, example: 'mat-khau-moi-123' })
  @IsString()
  @Matches(/^[\s\S]{8,128}$/)
  password: string;
}

export class InviteInfoDto {
  @ApiProperty()
  email: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  tenantName: string | null;
}
