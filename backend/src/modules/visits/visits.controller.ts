import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { CurrentUser, Role, Roles } from 'src/common/decorators';
import { ParseObjectIdPipe } from 'src/common/pipes';
import { CreateNoteTemplateDto, FinishVisitDto, SaveVisitNoteDto, UpdateNoteTemplateDto } from './dto/visit.dto';
import { Viewer, VisitsService } from './visits.service';

/** Clinicians write the note; assistants often type it while the dentist works. */
const NOTE_WRITERS = [Role.SUPER_ADMIN, Role.CLINIC_ADMIN, Role.DENTIST, Role.ASSISTANT];
/** Who may end a visit (appointments.controller BOOKERS). */
const FINISHERS = [Role.SUPER_ADMIN, Role.CLINIC_ADMIN, Role.DENTIST, Role.RECEPTIONIST];

/** F15: the visit panel. Every staff member may open it, like the appointment. */
@ApiTags('Visits')
@ApiBearerAuth()
@Controller('visits')
export class VisitsController {
    constructor(private readonly visits: VisitsService) {}

    @Get(':appointmentId')
    @ApiOperation({ summary: "The visit: appointment, patient alerts and balance, today's work, what could be done, note, invoices" })
    summary(@CurrentUser() user: Viewer, @Param('appointmentId', ParseObjectIdPipe) appointmentId: Types.ObjectId) {
        return this.visits.summary(user, appointmentId);
    }

    @Put(':appointmentId/note')
    @Roles(...NOTE_WRITERS)
    @ApiOperation({ summary: 'Write or change the clinical note (complaint, findings, diagnosis, work done, recommendations)' })
    saveNote(
        @CurrentUser() user: Viewer,
        @Param('appointmentId', ParseObjectIdPipe) appointmentId: Types.ObjectId,
        @Body() dto: SaveVisitNoteDto,
    ) {
        return this.visits.saveNote(user, appointmentId, dto);
    }

    @Post(':appointmentId/finish')
    @Roles(...FINISHERS)
    @ApiOperation({ summary: "Finish the visit; optionally bill today's work (a draft when a dentist finishes)" })
    finish(
        @CurrentUser() user: Viewer,
        @Param('appointmentId', ParseObjectIdPipe) appointmentId: Types.ObjectId,
        @Body() dto: FinishVisitDto,
    ) {
        return this.visits.finish(user, appointmentId, dto);
    }
}

/** F15: clinical note templates — the clinic's (admins) and each clinician's own. */
@ApiTags('Visits')
@ApiBearerAuth()
@Controller('note-templates')
export class NoteTemplatesController {
    constructor(private readonly visits: VisitsService) {}

    @Get()
    @ApiOperation({ summary: 'Clinic templates and your own' })
    listNoteTemplates(@CurrentUser() user: Viewer) {
        return this.visits.listTemplates(user);
    }

    @Post()
    @Roles(...NOTE_WRITERS)
    @ApiOperation({ summary: 'A clinic template (admins) or your own (`personal: true`)' })
    createNoteTemplate(@CurrentUser() user: Viewer, @Body() dto: CreateNoteTemplateDto) {
        return this.visits.createTemplate(user, dto);
    }

    @Patch(':id')
    @Roles(...NOTE_WRITERS)
    @ApiOperation({ summary: 'Change a template: your own, or a clinic one (admins)' })
    updateNoteTemplate(@CurrentUser() user: Viewer, @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: UpdateNoteTemplateDto) {
        return this.visits.updateTemplate(user, id, dto);
    }

    @Delete(':id')
    @Roles(...NOTE_WRITERS)
    @ApiOperation({ summary: 'Remove a template: your own, or a clinic one (admins)' })
    removeNoteTemplate(@CurrentUser() user: Viewer, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
        return this.visits.removeTemplate(user, id);
    }
}
