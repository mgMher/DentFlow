import { Body, Controller, Delete, Get, Patch, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AllowWhenReadOnly, CurrentUser, Roles, Role } from 'src/common/decorators';
import { ClinicsService } from './clinics.service';
import { UpdateClinicDto, UpdateWorkingHoursDto, UpdateSettingsDto, UpdateClosedDatesDto } from './dto';
import { DismissSetupDto, HolidaysQueryDto } from './dto/setup.dto';
import { SupportAccessDto } from './dto/support-access.dto';

@ApiTags('Clinics')
@ApiBearerAuth()
@Controller('clinics')
export class ClinicsController {
    constructor(private readonly clinicsService: ClinicsService) {}

    @Get('current')
    @ApiOperation({ summary: 'Get the current clinic' })
    @ApiResponse({ status: 200, description: 'Current clinic returned' })
    async getCurrent(@CurrentUser('clinicId') clinicId: string) {
        return this.clinicsService.getClinic(clinicId);
    }

    @Patch('current')
    @Roles(Role.CLINIC_ADMIN)
    @ApiOperation({ summary: 'Update the current clinic' })
    @ApiResponse({ status: 200, description: 'Clinic updated' })
    @ApiResponse({ status: 404, description: 'Clinic not found' })
    async updateCurrent(
        @CurrentUser('clinicId') clinicId: string,
        @Body() dto: UpdateClinicDto,
    ) {
        return this.clinicsService.updateClinic(clinicId, dto);
    }

    @Patch('current/working-hours')
    @Roles(Role.CLINIC_ADMIN)
    @ApiOperation({ summary: 'Update the working hours of the current clinic' })
    @ApiResponse({ status: 200, description: 'Working hours updated' })
    @ApiResponse({ status: 404, description: 'Clinic not found' })
    async updateWorkingHours(
        @CurrentUser('clinicId') clinicId: string,
        @Body() dto: UpdateWorkingHoursDto,
    ) {
        return this.clinicsService.updateWorkingHours(clinicId, dto);
    }

    @Patch('current/settings')
    @Roles(Role.CLINIC_ADMIN)
    @ApiOperation({ summary: 'Update clinic settings (language, currency, timezone)' })
    @ApiResponse({ status: 200, description: 'Settings updated' })
    @ApiResponse({ status: 404, description: 'Clinic not found' })
    async updateSettings(
        @CurrentUser('clinicId') clinicId: string,
        @Body() dto: UpdateSettingsDto,
    ) {
        return this.clinicsService.updateSettings(clinicId, dto);
    }

    /**
     * F13: let DentFlow support look at the clinic, read-only, for a few
     * hours. Also when the clinic is read-only (that is when help is needed).
     */
    @Put('current/support-access')
    @Roles(Role.CLINIC_ADMIN)
    @AllowWhenReadOnly()
    @ApiOperation({ summary: 'Allow DentFlow support to view the clinic (read-only) for 1–72 hours' })
    grantSupportAccess(@CurrentUser() user: { clinicId: string; userId: string }, @Body() dto: SupportAccessDto) {
        return this.clinicsService.grantSupportAccess(user.clinicId, user.userId, dto.hours);
    }

    @Delete('current/support-access')
    @Roles(Role.CLINIC_ADMIN)
    @AllowWhenReadOnly()
    @ApiOperation({ summary: 'Withdraw support access now (open support views end)' })
    revokeSupportAccess(@CurrentUser('clinicId') clinicId: string) {
        return this.clinicsService.revokeSupportAccess(clinicId);
    }

    // ── F22 ─────────────────────────────────────────────────────────────

    @Put('current/closed-dates')
    @Roles(Role.CLINIC_ADMIN)
    @ApiOperation({ summary: 'F22: replace the days the clinic is closed; lists those that already have visits booked' })
    updateClosedDates(@CurrentUser('clinicId') clinicId: string, @Body() dto: UpdateClosedDatesDto) {
        return this.clinicsService.updateClosedDates(clinicId, dto);
    }

    @Get('current/holidays')
    @Roles(Role.CLINIC_ADMIN)
    @ApiOperation({ summary: "F22: Armenia's public holidays of a year, to add as closed days" })
    holidays(@CurrentUser('clinicId') clinicId: string, @Query() query: HolidaysQueryDto) {
        return this.clinicsService.holidays(clinicId, query.year);
    }

    @Get('current/setup')
    @Roles(Role.CLINIC_ADMIN)
    @ApiOperation({ summary: 'F22: the new-clinic setup checklist' })
    setup(@CurrentUser('clinicId') clinicId: string) {
        return this.clinicsService.setupChecklist(clinicId);
    }

    @Patch('current/setup')
    @Roles(Role.CLINIC_ADMIN)
    @ApiOperation({ summary: 'F22: hide (or show again) the setup checklist' })
    dismissSetup(@CurrentUser('clinicId') clinicId: string, @Body() dto: DismissSetupDto) {
        return this.clinicsService.dismissSetup(clinicId, dto.dismissed);
    }
}
