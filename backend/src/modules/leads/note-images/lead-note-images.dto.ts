import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

const UPLOAD_PLACES = ['note', 'description'] as const;

/** Decided 26/12/2026: where the image will go, because who may add one differs. */
export class UploadLeadImageQueryDto {
  @ApiPropertyOptional({ enum: UPLOAD_PLACES, default: 'note' })
  @IsOptional()
  @IsIn(UPLOAD_PLACES)
  for?: (typeof UPLOAD_PLACES)[number];
}
