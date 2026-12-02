import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsUUID,
  Matches,
  ValidateIf,
} from 'class-validator';

/** ASG-1: one assignment takes at most this many clients. */
export const MAX_CLIENT_ASSIGN = 200;

/** ASG-1 to ASG-3: hand clients to one agent of the GA, or take the hand-made link away. */
export class AssignClientsDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_CLIENT_ASSIGN)
  @IsUUID('all', { each: true })
  clientIds: string[];

  /** Required, so a body that forgets it never unassigns by accident. */
  @ApiProperty({
    nullable: true,
    type: String,
    example: '00100004',
    description: 'null là bỏ phân công (chỉ xóa liên kết MANUAL, ASG-3)',
  })
  @ValidateIf((_, value) => value !== null)
  @Matches(/^\d{1,20}$/)
  agentCode: string | null;
}
