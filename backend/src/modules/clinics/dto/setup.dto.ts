import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';

export class HolidaysQueryDto {
    @ApiProperty({ example: 2027 })
    @Type(() => Number)
    @IsInt()
    @Min(2000)
    @Max(2100)
    year: number;
}

export class DismissSetupDto {
    @ApiProperty({ example: true })
    @IsBoolean()
    dismissed: boolean;
}
