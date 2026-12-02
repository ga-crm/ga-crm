import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

/** LEAD-21: one assignment takes at most this many leads. */
export const MAX_ASSIGN = 200;

export class AssigneesQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class AssignLeadsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ASSIGN)
  @IsUUID(undefined, { each: true })
  leadIds: string[];

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'null là hủy phân công',
  })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  agentCode: string | null;
}
