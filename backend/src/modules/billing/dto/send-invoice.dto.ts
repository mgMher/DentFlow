import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, MaxLength } from 'class-validator';
import { Trim } from 'src/common/decorators';

export class SendInvoiceDto {
    @ApiPropertyOptional({ example: 'ani@example.am', description: "Defaults to the patient's email" })
    @IsOptional()
    @Trim()
    @IsEmail()
    @MaxLength(254)
    email?: string;
}
