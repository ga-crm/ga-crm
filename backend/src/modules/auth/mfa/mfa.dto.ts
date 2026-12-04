import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class MfaCodeDto {
  @ApiProperty({
    example: '123456',
    description: 'Mã 6 số trong ứng dụng, hoặc một mã dự phòng',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  code: string;
}
