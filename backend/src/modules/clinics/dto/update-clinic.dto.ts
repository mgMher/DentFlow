import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
    ArrayMaxSize,
    IsArray,
    IsDateString,
    IsBoolean,
    IsEmail,
    IsEnum,
    IsInt,
    IsOptional,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
    ValidateIf,
    ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { IsTimeZone, TIME_OF_DAY, Trim } from 'src/common/decorators';
import { ARMENIAN_PHONE_E164, ARMENIAN_PHONE_MESSAGE, normalizeArmenianPhone } from 'src/common/utils';
import { SupportedLanguage } from '../clinic.schema';
import { Currency } from 'src/common/utils';

/** `''` means "clear this field", so it skips the format check. */
const unlessEmpty = ValidateIf((_, value) => value !== '');

export class UpdateAddressDto {
    @ApiPropertyOptional({ example: '15 Tumanyan St' })
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(200)
    street?: string;

    @ApiPropertyOptional({ example: 'Yerevan' })
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(100)
    city?: string;

    @ApiPropertyOptional({ example: 'Yerevan' })
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(100)
    state?: string;

    @ApiPropertyOptional({ example: '0001' })
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(100)
    zipCode?: string;

    @ApiPropertyOptional({ example: 'Armenia' })
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(100)
    country?: string;
}

export class UpdateWorkingHourDto {
    @ApiPropertyOptional({ example: 1, description: '0 = Sunday, 6 = Saturday' })
    @IsInt()
    @Min(0)
    @Max(6)
    dayOfWeek: number;

    @ApiPropertyOptional({ example: '09:00' })
    @Matches(TIME_OF_DAY, { message: 'startTime must be in HH:MM format' })
    startTime: string;

    @ApiPropertyOptional({ example: '18:00' })
    @Matches(TIME_OF_DAY, { message: 'endTime must be in HH:MM format' })
    endTime: string;

    @ApiPropertyOptional({ example: true })
    @IsOptional()
    @IsBoolean()
    isOpen?: boolean;

    @ApiPropertyOptional({ example: '13:00', description: "F22: the clinic's break that day; empty = none" })
    @IsOptional()
    @unlessEmpty
    @Matches(TIME_OF_DAY, { message: 'breakStart must be in HH:MM format' })
    breakStart?: string;

    @ApiPropertyOptional({ example: '14:00' })
    @IsOptional()
    @unlessEmpty
    @Matches(TIME_OF_DAY, { message: 'breakEnd must be in HH:MM format' })
    breakEnd?: string;
}

/** F22: a day the clinic is closed. */
export class ClosedDateDto {
    @ApiProperty({ example: '2027-01-06' })
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
    @IsDateString({ strict: true })
    date: string;

    @ApiPropertyOptional({ example: 'Christmas' })
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(100)
    title?: string;
}

export class UpdateClosedDatesDto {
    @ApiProperty({ type: [ClosedDateDto] })
    @IsArray()
    @ArrayMaxSize(400)
    @ValidateNested({ each: true })
    @Type(() => ClosedDateDto)
    closedDates: ClosedDateDto[];
}

/** F22: an uploaded logo (PNG/JPEG/WebP data URL, ~200 KB at most) or an https link. */
export const LOGO_PATTERN = /^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|https:\/\/\S+)$/;
export const MAX_LOGO_LENGTH = 300_000;
/** Letters (any script) and digits, as in INV or ԴՖ. */
export const INVOICE_PREFIX = /^[\p{L}\p{N}]{1,10}$/u;

export class UpdateClinicDto {
    @ApiPropertyOptional({ example: 'Bright Smile Dental' })
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(120)
    name?: string;

    @ApiPropertyOptional({ type: UpdateAddressDto })
    @IsOptional()
    @ValidateNested()
    @Type(() => UpdateAddressDto)
    address?: UpdateAddressDto;

    @ApiPropertyOptional({ example: '+374 10 123456' })
    @IsOptional()
    @Transform(({ value }) => normalizeArmenianPhone(value))
    @unlessEmpty
    @Matches(ARMENIAN_PHONE_E164, { message: `phone ${ARMENIAN_PHONE_MESSAGE}` })
    phone?: string;

    @ApiPropertyOptional({ example: 'info@brightsmile.am' })
    @IsOptional()
    @Trim()
    @unlessEmpty
    @IsEmail()
    @MaxLength(254)
    email?: string;

    @ApiPropertyOptional({ example: 'data:image/png;base64,…', description: 'F22: an uploaded image or an https link; empty removes it' })
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(MAX_LOGO_LENGTH)
    @unlessEmpty
    @Matches(LOGO_PATTERN, { message: 'logo must be a PNG/JPEG/WebP image or an https link' })
    logo?: string;

    @ApiPropertyOptional({ example: '«Սմայլ» ՍՊԸ', description: 'F22: the registered name on printed documents' })
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(200)
    legalName?: string;

    @ApiPropertyOptional({ example: '02512345', description: 'F22: ՀՎՀՀ, 8 digits' })
    @IsOptional()
    @Trim()
    @unlessEmpty
    @Matches(/^\d{8}$/, { message: 'taxId must be 8 digits' })
    taxId?: string;

    @ApiPropertyOptional({ example: 'Ameriabank' })
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(120)
    bankName?: string;

    @ApiPropertyOptional({ example: '1570012345670100', description: 'F22: the account number, digits (spaces allowed)' })
    @IsOptional()
    @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s+/g, '') : value))
    @unlessEmpty
    @Matches(/^[A-Z0-9]{8,34}$/, { message: 'bankAccount must be 8–34 digits or letters' })
    bankAccount?: string;

    @ApiPropertyOptional({ example: 'INV', description: 'F22: invoice numbers read <prefix>-<year>-<counter>' })
    @IsOptional()
    @Trim()
    @Matches(INVOICE_PREFIX, { message: 'invoicePrefix must be 1–10 letters or digits' })
    invoicePrefix?: string;

    @ApiPropertyOptional({ type: [UpdateWorkingHourDto] })
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => UpdateWorkingHourDto)
    workingHours?: UpdateWorkingHourDto[];

    @ApiPropertyOptional({ example: 'Asia/Yerevan' })
    @IsOptional()
    @IsTimeZone()
    timezone?: string;

    @ApiPropertyOptional({ enum: SupportedLanguage, example: SupportedLanguage.HY })
    @IsOptional()
    @IsEnum(SupportedLanguage)
    language?: SupportedLanguage;

    @ApiPropertyOptional({ enum: Currency, example: Currency.AMD })
    @IsOptional()
    @IsEnum(Currency)
    currency?: Currency;

    // `subscription` is deliberately absent: a clinic must not be able to
    // grant itself a plan. It belongs to a platform-admin path.
}

export class UpdateWorkingHoursDto {
    @ApiPropertyOptional({ type: [UpdateWorkingHourDto] })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => UpdateWorkingHourDto)
    workingHours: UpdateWorkingHourDto[];
}

export class UpdateSettingsDto {
    @ApiPropertyOptional({ enum: SupportedLanguage, example: SupportedLanguage.HY })
    @IsOptional()
    @IsEnum(SupportedLanguage)
    language?: SupportedLanguage;

    @ApiPropertyOptional({ enum: Currency, example: Currency.AMD })
    @IsOptional()
    @IsEnum(Currency)
    currency?: Currency;

    @ApiPropertyOptional({ example: 'Asia/Yerevan' })
    @IsOptional()
    @IsTimeZone()
    timezone?: string;
}
