import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

/** USER-16: what the Platform Admin decides for every GA at once. */
export class PlatformSettingsDto {
  @ApiProperty({
    description:
      'false: không ai bị buộc cài xác thực hai lớp; người đã bật vẫn phải nhập mã.',
  })
  @IsBoolean()
  mfaEnforced: boolean;
}
