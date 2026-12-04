import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class DevSwitchDto {
  @ApiProperty({ description: 'Id của tài khoản muốn đăng nhập' })
  @IsUUID()
  userId: string;
}
