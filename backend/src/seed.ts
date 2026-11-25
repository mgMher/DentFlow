/**
 * Demo data: one clinic ("Ararat Dental") with staff, patients and a treatment
 * catalogue.
 *
 * Safe to re-run: it replaces only the demo clinic's own data. It used to
 * `deleteMany({})` every clinic, user and patient in the database, and wrote
 * staff into the wrong collections (logins went to `auths`, which the app
 * never reads), so seeded users could not sign in.
 *
 * Uses the app's real schemas so the seed cannot drift from them again.
 */
import * as mongoose from 'mongoose';
import * as bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';
import { Clinic, ClinicSchema } from './modules/clinics/clinic.schema';
import { User, UserSchema } from './modules/auth/auth.schema';
import { UserProfile, UserProfileSchema } from './modules/users/user.schema';
import { Patient, PatientSchema } from './modules/patients/patient.schema';
import { Treatment, TreatmentSchema } from './modules/treatments/treatment.schema';
import { TreatmentCategory, TreatmentCategorySchema } from './modules/treatments/treatment-category.schema';
import { DEFAULT_CATALOG, DEFAULT_SECTIONS, namesFor } from './modules/treatments/default-catalog';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/dentflow';
const DEMO_CLINIC_EMAIL = 'info@ararat-dental.am';
const PASSWORD_COST = 12;

/** Remove the previous demo clinic and everything that points at it, in every collection. */
async function removeDemoClinic(ClinicModel: mongoose.Model<any>) {
    const previous = await ClinicModel.findOne({ email: DEMO_CLINIC_EMAIL }).select('_id').lean<{ _id: mongoose.Types.ObjectId }>();
    if (!previous) return;

    const collections = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray();
    for (const { name } of collections) {
        if (name.startsWith('system.')) continue;
        await mongoose.connection.db.collection(name).deleteMany({ clinicId: previous._id });
    }
    await ClinicModel.deleteOne({ _id: previous._id });
    console.log('Removed the previous demo clinic and its data.');
}

async function seed() {
    if (process.env.MODE === 'PROD') {
        throw new Error('Refusing to seed demo data when MODE=PROD');
    }

    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log(`Connected to "${mongoose.connection.name}".`);

    const Clinic_ = mongoose.model(Clinic.name, ClinicSchema);
    const Auth = mongoose.model(User.name, UserSchema);
    const User_ = mongoose.model(UserProfile.name, UserProfileSchema);
    const Patient_ = mongoose.model(Patient.name, PatientSchema);
    const Treatment_ = mongoose.model(Treatment.name, TreatmentSchema);
    const TreatmentCategory_ = mongoose.model(TreatmentCategory.name, TreatmentCategorySchema);

    await removeDemoClinic(Clinic_);

    // Create clinic
    const clinic = await Clinic_.create({
        name: '\u0531\u0580\u0561\u0580\u0561\u057F \u0531\u057F\u0561\u0574\u0576\u0561\u0562\u0578\u0582\u056A\u0561\u0580\u0561\u0576',
        address: {
            street: '\u0544\u0561\u0577\u057F\u0578\u0581\u056B 42',
            city: '\u0535\u0580\u0587\u0561\u0576',
            state: '\u0535\u0580\u0587\u0561\u0576',
            zipCode: '0010',
            country: '\u0540\u0561\u0575\u0561\u057D\u057F\u0561\u0576',
        },
        phone: '+37410123456',
        email: 'info@ararat-dental.am',
        workingHours: [
            { dayOfWeek: 0, startTime: '00:00', endTime: '00:00', isOpen: false },
            { dayOfWeek: 1, startTime: '09:00', endTime: '18:00', isOpen: true },
            { dayOfWeek: 2, startTime: '09:00', endTime: '18:00', isOpen: true },
            { dayOfWeek: 3, startTime: '09:00', endTime: '18:00', isOpen: true },
            { dayOfWeek: 4, startTime: '09:00', endTime: '18:00', isOpen: true },
            { dayOfWeek: 5, startTime: '09:00', endTime: '18:00', isOpen: true },
            { dayOfWeek: 6, startTime: '10:00', endTime: '15:00', isOpen: true },
        ],
        timezone: 'Asia/Yerevan',
        language: 'hy',
        currency: 'AMD',
        subscription: { plan: 'professional', status: 'active', expiresAt: new Date('2027-01-01') },
    });
    console.log('Created clinic:', clinic.name);

    // Create admin user
    const adminPassword = await bcrypt.hash('admin123', PASSWORD_COST);
    const adminAuth = await Auth.create({
        email: 'admin@ararat-dental.am',
        password: adminPassword,
        clinicId: clinic._id,
        role: 'clinic_admin',
        firstName: '\u0531\u0580\u0574\u0561\u0576',
        lastName: '\u054A\u0565\u057F\u0580\u0578\u057D\u0575\u0561\u0576',
        isActive: true,
    });
    await User_.create({
        clinicId: clinic._id,
        authId: adminAuth._id,
        firstName: '\u0531\u0580\u0574\u0561\u0576',
        lastName: '\u054A\u0565\u057F\u0580\u0578\u057D\u0575\u0561\u0576',
        email: 'admin@ararat-dental.am',
        phone: '+37491123456',
        role: 'clinic_admin',
        isActive: true,
    });
    console.log('Created admin:', adminAuth.email);

    // Create dentists
    const dentists = [
        {
            firstName: '\u0531\u0576\u056B',
            lastName: '\u0540\u0561\u0575\u0580\u0561\u057A\u0565\u057F\u0575\u0561\u0576',
            patronymic: '\u054D\u0565\u0580\u0563\u0565\u0575\u056B',
            email: 'ani.hayrapetyan@ararat-dental.am',
            phone: '+37493123456',
            specialization: 'general_dentistry',
            licenseNumber: 'DL-2024-001',
        },
        {
            firstName: '\u0531\u0580\u057F\u0561\u056F',
            lastName: '\u0542\u0580\u056B\u0563\u0578\u0580\u0575\u0561\u0576',
            patronymic: '\u0540\u0561\u0575\u056F\u056B',
            email: 'artak.grigoryan@ararat-dental.am',
            phone: '+37494123456',
            specialization: 'orthodontics',
            licenseNumber: 'DL-2024-002',
        },
        {
            firstName: '\u0544\u0561\u0580\u056B\u0561\u0574',
            lastName: '\u054D\u0561\u0580\u0563\u057D\u0575\u0561\u0576',
            patronymic: '\u0531\u0580\u0574\u0565\u0576\u056B',
            email: 'mariam.sargsyan@ararat-dental.am',
            phone: '+37495123456',
            specialization: 'pediatric_dentistry',
            licenseNumber: 'DL-2024-003',
        },
    ];

    for (const d of dentists) {
        const pass = await bcrypt.hash('dentist123', PASSWORD_COST);
        const auth = await Auth.create({
            email: d.email,
            password: pass,
            clinicId: clinic._id,
            role: 'dentist',
            firstName: d.firstName,
            lastName: d.lastName,
            patronymic: d.patronymic,
            isActive: true,
        });
        await User_.create({
            clinicId: clinic._id,
            authId: auth._id,
            firstName: d.firstName,
            lastName: d.lastName,
            patronymic: d.patronymic,
            email: d.email,
            phone: d.phone,
            role: 'dentist',
            specialization: d.specialization,
            licenseNumber: d.licenseNumber,
            isActive: true,
            schedule: {
                defaultAvailability: [
                    { dayOfWeek: 1, startTime: '09:00', endTime: '18:00' },
                    { dayOfWeek: 2, startTime: '09:00', endTime: '18:00' },
                    { dayOfWeek: 3, startTime: '09:00', endTime: '18:00' },
                    { dayOfWeek: 4, startTime: '09:00', endTime: '18:00' },
                    { dayOfWeek: 5, startTime: '09:00', endTime: '18:00' },
                ],
            },
        });
        console.log('Created dentist:', d.email);
    }

    // Create receptionist
    const recPass = await bcrypt.hash('reception123', PASSWORD_COST);
    const recAuth = await Auth.create({
        email: 'reception@ararat-dental.am',
        password: recPass,
        clinicId: clinic._id,
        role: 'receptionist',
        firstName: '\u053C\u0578\u0582\u057D\u056B\u0576\u0565',
        lastName: '\u0531\u057E\u0565\u057F\u056B\u057D\u0575\u0561\u0576',
        isActive: true,
    });
    await User_.create({
        clinicId: clinic._id,
        authId: recAuth._id,
        firstName: '\u053C\u0578\u0582\u057D\u056B\u0576\u0565',
        lastName: '\u0531\u057E\u0565\u057F\u056B\u057D\u0575\u0561\u0576',
        email: 'reception@ararat-dental.am',
        phone: '+37496123456',
        role: 'receptionist',
        isActive: true,
    });
    console.log('Created receptionist');

    // Create patients
    const patients = [
        {
            firstName: '\u0533\u0561\u0563\u056B\u056F',
            lastName: '\u054A\u0578\u0572\u0578\u057D\u0575\u0561\u0576',
            patronymic: '\u054D\u0565\u0580\u0563\u0565\u0575\u056B',
            dateOfBirth: new Date('1985-03-15'),
            gender: 'male',
            phone: '+37477111111',
            email: 'gagik@example.com',
        },
        {
            firstName: '\u0531\u0576\u0561\u0570\u056B\u057F',
            lastName: '\u0544\u056B\u0576\u0561\u057D\u0575\u0561\u0576',
            patronymic: '\u0531\u0580\u0574\u0565\u0576\u056B',
            dateOfBirth: new Date('1990-07-22'),
            gender: 'female',
            phone: '+37477222222',
            email: 'anahit@example.com',
        },
        {
            firstName: '\u0540\u0561\u0575\u056F',
            lastName: '\u0531\u057E\u0561\u0563\u0575\u0561\u0576',
            patronymic: '\u054E\u0561\u0570\u0561\u0576\u056B',
            dateOfBirth: new Date('1978-11-08'),
            gender: 'male',
            phone: '+37477333333',
            email: 'hayk@example.com',
        },
        {
            firstName: '\u0546\u0561\u0580\u0565',
            lastName: '\u0540\u0561\u056F\u0578\u0562\u0575\u0561\u0576',
            dateOfBirth: new Date('2000-01-30'),
            gender: 'female',
            phone: '+37477444444',
            email: 'nare@example.com',
        },
        {
            firstName: '\u054E\u0561\u0570\u0561\u0576',
            lastName: '\u0533\u0561\u057D\u057A\u0561\u0580\u0575\u0561\u0576',
            patronymic: '\u054A\u0565\u057F\u0580\u0578\u057D\u056B',
            dateOfBirth: new Date('1965-05-12'),
            gender: 'male',
            phone: '+37477555555',
        },
        {
            firstName: '\u0531\u0576\u056B',
            lastName: '\u054D\u056B\u0574\u0578\u0576\u0575\u0561\u0576',
            dateOfBirth: new Date('1995-09-03'),
            gender: 'female',
            phone: '+37477666666',
        },
        {
            firstName: '\u0531\u0580\u0574\u0565\u0576',
            lastName: '\u053F\u0561\u0580\u0561\u057A\u0565\u057F\u0575\u0561\u0576',
            patronymic: '\u0540\u0561\u0575\u056F\u056B',
            dateOfBirth: new Date('1988-12-25'),
            gender: 'male',
            phone: '+37477777777',
        },
        {
            firstName: '\u0544\u0561\u0580\u056B\u0561\u0574',
            lastName: '\u054A\u0565\u057F\u0580\u0578\u057D\u0575\u0561\u0576',
            dateOfBirth: new Date('2010-04-18'),
            gender: 'female',
            phone: '+37477888888',
        },
    ];

    for (const p of patients) {
        await Patient_.create({
            clinicId: clinic._id,
            ...p,
            address: { city: '\u0535\u0580\u0587\u0561\u0576', country: '\u0540\u0561\u0575\u0561\u057D\u057F\u0561\u0576' },
            medicalHistory: { conditions: [], allergies: [], medications: [], notes: '' },
            status: 'active',
            isActive: true,
        });
    }
    console.log(`Created ${patients.length} patients`);

    // F19: the default catalogue, in Armenian, with the clinic's own categories.
    const sectionIds = new Map<string, mongoose.Types.ObjectId>();
    for (const [order, section] of DEFAULT_SECTIONS.entries()) {
        const category = await TreatmentCategory_.create({ clinicId: clinic._id, name: namesFor(section.names, 'hy').name, order, key: section.key });
        sectionIds.set(section.key, category._id as mongoose.Types.ObjectId);
    }
    const treatments = DEFAULT_CATALOG;
    for (const item of treatments) {
        await Treatment_.create({
            clinicId: clinic._id,
            ...namesFor(item.names, 'hy'),
            categoryId: sectionIds.get(item.section),
            code: item.code,
            unit: item.unit,
            duration: item.duration,
            toothStatus: item.toothStatus,
            isCustom: false,
            price: { amount: item.price, currency: 'AMD' },
        });
    }
    console.log(`Created ${treatments.length} treatments`);

    console.log('\n--- Seed Complete ---');
    console.log('Admin login: admin@ararat-dental.am / admin123');
    console.log('Dentist login: ani.hayrapetyan@ararat-dental.am / dentist123');
    console.log('Reception login: reception@ararat-dental.am / reception123');

    await mongoose.disconnect();
    process.exit(0);
}

seed().catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
});
