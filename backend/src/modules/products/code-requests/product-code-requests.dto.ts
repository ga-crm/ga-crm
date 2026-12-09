import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PRODUCT_KEY, PRODUCT_ROLES } from '../shared/product.constants.js';
import { REQUEST_STATUSES } from '../shared/product-code-request.entities.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const DECISIONS = ['ADD', 'MERGE', 'SKIP'] as const;
export type Decision = (typeof DECISIONS)[number];

export class ListProductCodeRequestsDto {
  @ApiPropertyOptional({ enum: REQUEST_STATUSES, default: 'PENDING' })
  @IsOptional()
  @IsIn(REQUEST_STATUSES)
  status?: (typeof REQUEST_STATUSES)[number];
}

/**
 * Decided 09/12/2026. ADD puts a NEW code in the shared catalogue as a draft, with the name and
 * role given here or as the file wrote them. MERGE makes it stand for a code the catalogue has.
 * SKIP leaves the catalogue as it is (the only answer to a DIFFERENT request).
 */
export class DecideProductCodeDto {
  @ApiProperty({ enum: DECISIONS })
  @IsIn(DECISIONS)
  action: Decision;

  @ApiPropertyOptional({
    description: 'ADD: tên sản phẩm (mặc định theo file)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  productName?: string;

  @ApiPropertyOptional({ enum: PRODUCT_ROLES })
  @IsOptional()
  @IsIn(PRODUCT_ROLES)
  productRole?: (typeof PRODUCT_ROLES)[number];

  @ApiPropertyOptional({ description: 'MERGE: mã đã có trong danh mục' })
  @ValidateIf((dto: DecideProductCodeDto) => dto.action === 'MERGE')
  @Transform(trim)
  @Matches(PRODUCT_KEY)
  mergeInto?: string;
}
