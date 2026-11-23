import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AppointmentsModule } from '../appointments/appointments.module';
import { BillingModule } from '../billing/billing.module';
import { Invoice, InvoiceSchema } from '../billing/invoice.schema';
import { TreatmentEntry, TreatmentEntrySchema } from '../dental-records/treatment-entry.schema';
import { TreatmentPlan, TreatmentPlanSchema } from '../dental-records/treatment-plan.schema';
import { Patient, PatientSchema } from '../patients/patient.schema';
import { NoteTemplate, NoteTemplateSchema } from './note-template.schema';
import { VisitNote, VisitNoteSchema } from './visit-note.schema';
import { NoteTemplatesController, VisitsController } from './visits.controller';
import { VisitsService } from './visits.service';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: VisitNote.name, schema: VisitNoteSchema },
            { name: NoteTemplate.name, schema: NoteTemplateSchema },
            { name: TreatmentEntry.name, schema: TreatmentEntrySchema },
            { name: TreatmentPlan.name, schema: TreatmentPlanSchema },
            { name: Invoice.name, schema: InvoiceSchema },
            { name: Patient.name, schema: PatientSchema },
        ]),
        AppointmentsModule,
        BillingModule,
    ],
    controllers: [VisitsController, NoteTemplatesController],
    providers: [VisitsService],
})
export class VisitsModule {}
