import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsUUID,
} from 'class-validator';
import { MEMBER_STATUSES } from '../shared/campaign.entities.js';
import type { MemberStatus } from '../shared/campaign.entities.js';

/** CMP-5: one assignment of seminar members takes at most this many leads. */
export const MAX_MEMBERS = 200;

/** CMP-2: invite or register leads for a seminar. */
export class AddMembersDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_MEMBERS)
  @IsUUID(undefined, { each: true })
  leadIds: string[];

  @ApiProperty({ enum: MEMBER_STATUSES })
  @IsIn(MEMBER_STATUSES)
  status: MemberStatus;
}

export class UpdateMemberDto {
  @ApiProperty({ enum: MEMBER_STATUSES })
  @IsIn(MEMBER_STATUSES)
  status: MemberStatus;
}
