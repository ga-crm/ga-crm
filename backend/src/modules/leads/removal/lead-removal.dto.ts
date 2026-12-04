import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** LEAD-40 + PDP-6: SOFT can be undone for 30 days; PDP erases personal fields for good. */
export const DELETE_MODES = ['SOFT', 'PDP'] as const;

export class DeleteLeadDto {
  @ApiProperty({ example: 'Tạo nhầm, trùng với lead khác' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;

  @ApiProperty({ enum: DELETE_MODES })
  @IsIn(DELETE_MODES)
  mode: (typeof DELETE_MODES)[number];
}

/** LEAD-41: `mergeId` folds into `keepId`. */
export class MergeLeadsDto {
  @ApiProperty()
  @IsUUID()
  keepId: string;

  @ApiProperty()
  @IsUUID()
  mergeId: string;
}
