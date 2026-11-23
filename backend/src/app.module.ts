import {Module} from '@nestjs/common';
import {ConfigModule} from '@nestjs/config';
import {getDatabaseConfig} from './config';
import {MongooseModule} from '@nestjs/mongoose';
import {ThrottlerModule} from '@nestjs/throttler';
import {APP_GUARD} from '@nestjs/core';
import {AuthGuard, ClinicGuard, RolesGuard} from 'src/common';
import {ClinicRefsModule} from 'src/common/clinic-refs';
import {MigrationsModule} from 'src/common/migrations/migrations.module';
import {AuthModule} from './modules/auth/auth.module';
import {ClinicsModule} from './modules/clinics/clinics.module';
import {UsersModule} from './modules/users/users.module';
import {PatientsModule} from './modules/patients/patients.module';
import {AppointmentsModule} from './modules/appointments/appointments.module';
import {TreatmentsModule} from './modules/treatments/treatments.module';
import {DentalRecordsModule} from './modules/dental-records/dental-records.module';
import {BillingModule} from './modules/billing/billing.module';
import {ScheduleModule} from './modules/schedule/schedule.module';
import {NotificationsModule} from './modules/notifications/notifications.module';
import {ReportsModule} from './modules/reports/reports.module';
import {SettingsModule} from './modules/settings/settings.module';
import {RemindersModule} from './modules/reminders/reminders.module';
import {DocumentsModule} from './modules/documents/documents.module';
import {PerioModule} from './modules/perio/perio.module';
import {PlatformModule} from './modules/platform/platform.module';
import {VisitsModule} from './modules/visits/visits.module';
import {AuditModule} from './modules/audit/audit.module';
import {MailModule} from './common/mail/mail.module';
import {ExportsModule} from './modules/exports/exports.module';

@Module({
    imports: [
        ConfigModule.forRoot({isGlobal: true}),
        // forRootAsync so ConfigModule has loaded .env before the URI is read.
        MongooseModule.forRootAsync({useFactory: getDatabaseConfig}),
        MigrationsModule,
        ClinicRefsModule,
        AuditModule,
        MailModule,
        // Applied per route (auth endpoints), not globally.
        ThrottlerModule.forRoot({ttl: 60, limit: 100}),
        AuthModule,
        ClinicsModule,
        UsersModule,
        PatientsModule,
        AppointmentsModule,
        TreatmentsModule,
        DentalRecordsModule,
        BillingModule,
        ScheduleModule,
        NotificationsModule,
        ReportsModule,
        SettingsModule,
        RemindersModule,
        DocumentsModule,
        PerioModule,
        PlatformModule,
        VisitsModule,
        ExportsModule,
    ],
    providers: [
        {provide: APP_GUARD, useClass: AuthGuard},
        {provide: APP_GUARD, useClass: RolesGuard},
        {provide: APP_GUARD, useClass: ClinicGuard},
    ],
})
export class AppModule {
}
