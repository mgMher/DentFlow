import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsMongoId, IsOptional, IsString, Max, Min } from 'class-validator';
import { Gender, PatientStatus } from '../patient.schema';

export const BIRTHDAY_WINDOWS = ['today', 'week', 'month'] as const;
export type BirthdayWindow = (typeof BIRTHDAY_WINDOWS)[number];

export const PATIENT_SORT_FIELDS = [
    'lastName',
    'firstName',
    'createdAt',
    'lastVisit',
    'dateOfBirth',
] as const;

export class QueryPatientDto {
    @ApiPropertyOptional({ description: 'Page number', default: 1, minimum: 1 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number = 1;

    @ApiPropertyOptional({ description: 'Items per page', default: 20, minimum: 1, maximum: 100 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    limit?: number = 20;

    @ApiPropertyOptional({
        description: 'Search by name, patronymic, phone or email',
    })
    @IsOptional()
    @IsString()
    search?: string;

    @ApiPropertyOptional({ enum: Gender, description: 'Filter by gender' })
    @IsOptional()
    @IsEnum(Gender)
    gender?: Gender;

    @ApiPropertyOptional({ enum: PatientStatus, description: 'Filter by patient status' })
    @IsOptional()
    @IsEnum(PatientStatus)
    status?: PatientStatus;

    @ApiPropertyOptional({ description: 'Legacy filter by active status' })
    @IsOptional()
    @Transform(({ value }) => {
        if (value === true || value === 'true') return true;
        if (value === false || value === 'false') return false;
        return undefined;
    })
    @IsBoolean()
    isActive?: boolean;

    @ApiPropertyOptional({ description: 'F21: treating dentist' })
    @IsOptional()
    @IsMongoId()
    dentistId?: string;

    @ApiPropertyOptional({ description: 'F21: only patients who owe money (open invoices beyond their credit); billing viewers only' })
    @IsOptional()
    @Transform(({ value }) => value === true || value === 'true')
    @IsBoolean()
    debt?: boolean;

    @ApiPropertyOptional({ description: 'F21: recall — last visit over 6 months ago and nothing booked' })
    @IsOptional()
    @Transform(({ value }) => value === true || value === 'true')
    @IsBoolean()
    recall?: boolean;

    @ApiPropertyOptional({ enum: BIRTHDAY_WINDOWS, description: "F21: birthday today, in the next 7 days, or this month (clinic's calendar)" })
    @IsOptional()
    @IsIn(BIRTHDAY_WINDOWS as unknown as string[])
    birthday?: BirthdayWindow;

    @ApiPropertyOptional({ enum: PATIENT_SORT_FIELDS, default: 'lastName' })
    @IsOptional()
    @IsIn(PATIENT_SORT_FIELDS as unknown as string[])
    sortBy?: string = 'lastName';

    @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
    @IsOptional()
    @IsIn(['asc', 'desc'])
    sortOrder?: 'asc' | 'desc' = 'asc';
}
