import { ApiPropertyOptional, ApiProperty, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

const TEXT_MAX = 5000;

/** The five parts of a clinical note; each optional, an empty string clears it. */
export class NoteTextDto {
    @ApiPropertyOptional({ example: 'Pain on cold in the lower left' })
    @IsOptional()
    @IsString()
    @MaxLength(TEXT_MAX)
    complaint?: string;

    @ApiPropertyOptional({ example: 'Deep caries 36 OD, percussion negative' })
    @IsOptional()
    @IsString()
    @MaxLength(TEXT_MAX)
    findings?: string;

    @ApiPropertyOptional({ example: 'K02.1 Caries of dentine, 36' })
    @IsOptional()
    @IsString()
    @MaxLength(TEXT_MAX)
    diagnosis?: string;

    @ApiPropertyOptional({ example: 'Anaesthesia, preparation, composite filling OD' })
    @IsOptional()
    @IsString()
    @MaxLength(TEXT_MAX)
    treatment?: string;

    @ApiPropertyOptional({ example: 'No hot food for 2 hours; check-up in 6 months' })
    @IsOptional()
    @IsString()
    @MaxLength(TEXT_MAX)
    recommendations?: string;
}

export class SaveVisitNoteDto extends NoteTextDto {}

export class FinishVisitDto {
    @ApiPropertyOptional({
        default: false,
        description:
            "Bill today's unbilled work: issued when an admin or receptionist finishes, a draft for reception when a dentist does",
    })
    @IsOptional()
    @IsBoolean()
    createInvoice?: boolean;
}

export class CreateNoteTemplateDto extends NoteTextDto {
    @ApiProperty({ example: 'Caries treatment' })
    @IsNotEmpty()
    @IsString()
    @MaxLength(100)
    name: string;

    @ApiPropertyOptional({ default: false, description: 'Your own template; otherwise a clinic template (admins only)' })
    @IsOptional()
    @IsBoolean()
    personal?: boolean;
}

export class UpdateNoteTemplateDto extends PartialType(CreateNoteTemplateDto) {}
