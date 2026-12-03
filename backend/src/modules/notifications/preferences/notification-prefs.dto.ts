import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  ValidateNested,
} from 'class-validator';
import { NOTIFICATION_TYPES } from '../shared/notification.rules.js';
import type { NotificationType } from '../shared/notification.rules.js';

/** NTF-3: one event and channel turned on or off. */
export class NotificationPrefDto {
  @ApiProperty({ enum: NOTIFICATION_TYPES })
  @IsIn(NOTIFICATION_TYPES)
  type: NotificationType;

  @ApiProperty()
  @IsBoolean()
  inApp: boolean;
}

export class NotificationPrefsDto {
  @ApiProperty({ type: [NotificationPrefDto] })
  @IsArray()
  @ArrayMaxSize(NOTIFICATION_TYPES.length)
  @ValidateNested({ each: true })
  @Type(() => NotificationPrefDto)
  items: NotificationPrefDto[];
}
