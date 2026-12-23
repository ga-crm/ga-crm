import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Role } from '../../../common/rbac.js';

export class StartHubSignInDto {
  @ApiProperty({
    description: 'Giá trị ngẫu nhiên của Hub, CRM trả lại nguyên văn',
    maxLength: 512,
  })
  @IsString()
  @MinLength(8)
  @MaxLength(512)
  state: string;

  @ApiProperty({ description: 'PKCE S256: base64url(SHA-256(codeVerifier))' })
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  codeChallenge: string;
}

export class HubSignInUrlDto {
  @ApiProperty({ description: 'Địa chỉ của Hub, kèm code và state' })
  url: string;
}

export class ExchangeHubCodeDto {
  @ApiProperty()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  code: string;

  @ApiProperty({ description: 'Giá trị gốc của codeChallenge (RFC 7636)' })
  @Matches(/^[A-Za-z0-9._~-]{43,128}$/)
  codeVerifier: string;
}

class HubGaDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  name: string;
}

/** Who signed in. No email, phone or password: the hub needs none of them. */
export class HubPersonDto {
  @ApiProperty({ description: 'Không đổi, kể cả khi đổi tên hay mã đại lý' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: Role, isArray: true })
  roles: Role[];

  @ApiProperty({ nullable: true, type: String })
  agentCode: string | null;

  @ApiProperty()
  ga: HubGaDto;
}
