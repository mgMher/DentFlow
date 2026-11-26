import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Public } from 'src/common/decorators';
import { InvoiceShareService } from './invoice-share.service';

/** F22: the patient's invoice page, opened from the emailed or copied link (no sign-in). */
@ApiTags('Billing')
@Controller('public/invoices')
export class PublicInvoiceController {
    constructor(private readonly share: InvoiceShareService) {}

    @Public()
    @Get(':token')
    @UseGuards(ThrottlerGuard)
    @Throttle(60, 60)
    @ApiOperation({ summary: 'F22: an invoice by its private link — read-only, while the link works' })
    view(@Param('token') token: string) {
        return this.share.publicView(token);
    }
}
