import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsMongoId, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from 'src/common/decorators';

export class CreateCategoryDto {
    @ApiProperty({ example: 'Իմպլանտոլոգիա' })
    @Trim()
    @IsNotEmpty()
    @IsString()
    @MaxLength(80)
    name: string;
}

export class UpdateCategoryDto {
    @ApiPropertyOptional({ example: 'Իմպլանտոլոգիա' })
    @Trim()
    @IsOptional()
    @IsNotEmpty()
    @IsString()
    @MaxLength(80)
    name?: string;

    @ApiPropertyOptional({ description: 'Hidden categories are not offered for new treatments' })
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}

export class ReorderCategoriesDto {
    @ApiProperty({ type: [String], description: "Every one of the clinic's category ids, in the new order" })
    @IsArray()
    @ArrayMaxSize(200)
    @IsMongoId({ each: true })
    ids: string[];
}
