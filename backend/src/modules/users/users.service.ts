import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import { Role } from 'src/common/decorators';
import { errorBody, escapeRegex } from 'src/common/utils';
import { User, UserDocument } from '../auth/auth.schema';
import { SessionsService } from '../auth/sessions.service';
import { Clinic, ClinicDocument } from '../clinics/clinic.schema';
import { UpcomingAppointmentsService } from 'src/common/clinic-refs';
import { AuthService, PASSWORD_HASH_COST } from '../auth/auth.service';
import { randomBytes } from 'crypto';
import { ResetPasswordDto } from '../auth/dto';
import { UserProfile, UserProfileDocument } from './user.schema';
import {
    CreateUserDto,
    QueryUserDto,
    UpdateAvailabilityDto,
    UpdateUserDto,
} from './dto';
import { TwoFactorService } from '../auth/two-factor.service';

export interface PaginatedResult<T> {
    data: T[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}

/**
 * Availability is stored one entry per weekday, so a day the user switched off
 * is simply absent. Overlapping or zero-length ranges are rejected rather than
 * stored, because the scheduler reads these as bookable windows.
 */
const assertValidAvailability = (
    days: { dayOfWeek: number; startTime: string; endTime: string }[],
) => {
    const seen = new Set<number>();
    for (const day of days) {
        if (seen.has(day.dayOfWeek)) {
            throw new BadRequestException(
                errorBody('duplicateAvailabilityDay', `Day ${day.dayOfWeek} is listed twice`),
            );
        }
        seen.add(day.dayOfWeek);

        if (day.startTime >= day.endTime) {
            throw new BadRequestException(
                errorBody(
                    'availabilityEndBeforeStart',
                    `Day ${day.dayOfWeek}: end time must be after start time`,
                ),
            );
        }
    }
};

@Injectable()
export class UsersService {
    constructor(
        @InjectModel(UserProfile.name) private readonly userProfileModel: Model<UserProfileDocument>,
        @InjectModel(User.name) private readonly authModel: Model<UserDocument>,
        private readonly sessions: SessionsService,
        @InjectModel(Clinic.name) private readonly clinicModel: Model<ClinicDocument>,
        private readonly upcoming: UpcomingAppointmentsService,
        private readonly twoFactor: TwoFactorService,
        private readonly auth: AuthService,
    ) {}

    /**
     * Create a new user within a clinic.
     * Creates both the auth record (User) and the profile record (UserProfile).
     */
    async create(clinicId: string, dto: CreateUserDto): Promise<Record<string, unknown>> {
        const email = dto.email.toLowerCase();

        // Check for existing auth record with the same email
        const existingAuth = await this.authModel.findOne({ email }).lean();
        if (existingAuth) {
            throw new ConflictException(
                errorBody('staffEmailTaken', 'A user with this email already exists'),
            );
        }

        // Check for existing profile within this clinic
        const existingProfile = await this.userProfileModel
            .findOne({ clinicId: new Types.ObjectId(clinicId), email })
            .lean();
        if (existingProfile) {
            throw new ConflictException(
                errorBody('staffEmailTaken', 'A user with this email already exists in this clinic'),
            );
        }

        // Without hours a new dentist had no bookable time until an admin set
        // them. Start from the clinic's opening hours; they can be edited later.
        const availability = dto.defaultAvailability ?? (await this.clinicOpeningHours(clinicId));
        assertValidAvailability(availability);

        // F22: without a password the member is invited and chooses their own; nobody knows this one.
        const invite = !dto.password;
        const hashedPassword = await bcrypt.hash(dto.password || randomBytes(32).toString('base64url'), PASSWORD_HASH_COST);

        // Create the auth record
        const authRecord = await this.authModel.create({
            email,
            password: hashedPassword,
            clinicId: new Types.ObjectId(clinicId),
            role: dto.role,
            firstName: dto.firstName,
            lastName: dto.lastName,
            patronymic: dto.patronymic || '',
            isActive: true,
        });

        let profile: UserProfileDocument;
        try {
            profile = await this.userProfileModel.create({
                clinicId: new Types.ObjectId(clinicId),
                authId: authRecord._id,
                firstName: dto.firstName,
                lastName: dto.lastName,
                patronymic: dto.patronymic || '',
                email,
                phone: dto.phone || '',
                role: dto.role,
                specialization: dto.role === Role.DENTIST ? dto.specialization || '' : '',
                licenseNumber: dto.licenseNumber || '',
                avatar: dto.avatar || '',
                isActive: true,
                invitedAt: invite ? new Date() : undefined,
                schedule: { defaultAvailability: availability },
            });
        } catch (err) {
            // Without a transaction the auth record would otherwise survive as a
            // login with no profile, permanently blocking that email address.
            await this.authModel.findByIdAndDelete(authRecord._id);
            throw err;
        }
        if (!invite) return profile.toObject();
        const link = await this.auth.sendPasswordLink(authRecord, 'staff');
        return { ...profile.toObject(), invite: { sent: link.sent, url: link.link, expiresAt: link.expiresAt } };
    }

    /**
     * F22: a fresh invite link for someone who hasn't joined yet — emailed
     * again, and returned so the admin can pass it on another way. The
     * earlier link stops working.
     */
    async resendInvite(clinicId: string, userId: string) {
        const profile = await this.userProfileModel.findOne({ _id: new Types.ObjectId(userId), clinicId: new Types.ObjectId(clinicId) }).lean();
        if (!profile) throw new NotFoundException(errorBody('staffNotFound', 'User not found'));
        if (!profile.invitedAt) throw new BadRequestException(errorBody('alreadyJoined', 'This member has already chosen a password'));
        if (!profile.isActive) throw new BadRequestException(errorBody('staffInactive', 'This member is deactivated'));
        const auth = await this.authModel.findById(profile.authId).select('email firstName clinicId').lean();
        if (!auth) throw new NotFoundException(errorBody('staffNotFound', 'User not found'));
        await this.userProfileModel.updateOne({ _id: profile._id }, { $set: { invitedAt: new Date() } });
        const link = await this.auth.sendPasswordLink(auth, 'staff');
        return { email: auth.email, sent: link.sent, url: link.link, expiresAt: link.expiresAt };
    }

    private async clinicOpeningHours(clinicId: string) {
        const clinic = await this.clinicModel.findById(clinicId).select('workingHours').lean();
        return (clinic?.workingHours ?? [])
            .filter((day) => day.isOpen !== false && day.endTime > day.startTime)
            .map(({ dayOfWeek, startTime, endTime }) => ({ dayOfWeek, startTime, endTime }));
    }

    /**
     * List users in a clinic with pagination, search and role/status filters.
     * Search matches firstName, lastName, email, phone and specialization.
     */
    async findAll(
        clinicId: string,
        filters?: QueryUserDto,
    ): Promise<PaginatedResult<UserProfileDocument>> {
        const page = Math.max(1, filters?.page || 1);
        const limit = Math.min(100, Math.max(1, filters?.limit || 20));
        const skip = (page - 1) * limit;

        const query: Record<string, any> = {
            clinicId: new Types.ObjectId(clinicId),
        };

        // `all` is the only value that lists deactivated accounts alongside active ones.
        const status = filters?.status || 'active';
        if (status !== 'all') {
            query.isActive = status === 'active';
        }

        if (filters?.role) {
            query.role = filters.role;
        }

        const search = filters?.search?.trim();
        if (search) {
            const searchRegex = new RegExp(escapeRegex(search), 'i');
            query.$or = [
                { firstName: searchRegex },
                { lastName: searchRegex },
                { patronymic: searchRegex },
                { email: searchRegex },
                { phone: searchRegex },
                { specialization: searchRegex },
            ];
        }

        const [data, total] = await Promise.all([
            this.userProfileModel
                .find(query)
                .sort({ lastName: 1, firstName: 1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            this.userProfileModel.countDocuments(query),
        ]);

        return {
            data: data as UserProfileDocument[],
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit) || 1,
        };
    }

    /**
     * Find a single user by ID within a clinic.
     */
    async findById(clinicId: string, userId: string): Promise<UserProfileDocument> {
        const profile = await this.userProfileModel
            .findOne({
                _id: new Types.ObjectId(userId),
                clinicId: new Types.ObjectId(clinicId),
            })
            .lean();

        if (!profile) {
            throw new NotFoundException(errorBody('staffNotFound', 'User not found'));
        }

        return profile as UserProfileDocument;
    }

    /**
     * Update a user's profile within a clinic.
     * Also syncs relevant fields back to the auth record.
     */
    async update(
        clinicId: string,
        userId: string,
        dto: UpdateUserDto,
    ): Promise<UserProfileDocument> {
        const existingProfile = await this.userProfileModel.findOne({
            _id: new Types.ObjectId(userId),
            clinicId: new Types.ObjectId(clinicId),
        });

        if (!existingProfile) {
            throw new NotFoundException(errorBody('staffNotFound', 'User not found'));
        }

        // If changing email, check for uniqueness across logins and within the clinic
        if (dto.email && dto.email !== existingProfile.email) {
            const [authTaken, profileTaken] = await Promise.all([
                this.authModel
                    .findOne({ email: dto.email, _id: { $ne: existingProfile.authId } })
                    .lean(),
                this.userProfileModel
                    .findOne({
                        clinicId: new Types.ObjectId(clinicId),
                        email: dto.email,
                        _id: { $ne: existingProfile._id },
                    })
                    .lean(),
            ]);
            if (authTaken || profileTaken) {
                throw new ConflictException(
                    errorBody('staffEmailTaken', 'A user with this email already exists'),
                );
            }
        }

        const nextRole = dto.role ?? existingProfile.role;

        if (dto.role && dto.role !== existingProfile.role) {
            await this.assertNotLastAdmin(clinicId, existingProfile, 'roleChange');
        }

        if (dto.defaultAvailability) {
            assertValidAvailability(dto.defaultAvailability);
        }

        // Build profile update payload
        const profileUpdate: Record<string, any> = {};
        if (dto.firstName !== undefined) profileUpdate.firstName = dto.firstName;
        if (dto.lastName !== undefined) profileUpdate.lastName = dto.lastName;
        if (dto.patronymic !== undefined) profileUpdate.patronymic = dto.patronymic;
        if (dto.email !== undefined) profileUpdate.email = dto.email;
        if (dto.phone !== undefined) profileUpdate.phone = dto.phone;
        if (dto.role !== undefined) profileUpdate.role = dto.role;
        if (dto.licenseNumber !== undefined) profileUpdate.licenseNumber = dto.licenseNumber;
        if (dto.avatar !== undefined) profileUpdate.avatar = dto.avatar;
        if (dto.defaultAvailability !== undefined) {
            profileUpdate['schedule.defaultAvailability'] = dto.defaultAvailability;
        }
        // Specialization only means something for a dentist; demoting someone out
        // of that role clears it so the list column cannot go stale.
        if (nextRole !== Role.DENTIST) {
            profileUpdate.specialization = '';
        } else if (dto.specialization !== undefined) {
            profileUpdate.specialization = dto.specialization;
        }

        const updatedProfile = await this.userProfileModel
            .findOneAndUpdate(
                { _id: new Types.ObjectId(userId), clinicId: new Types.ObjectId(clinicId) },
                { $set: profileUpdate },
                { new: true, runValidators: true },
            )
            .lean();

        if (!updatedProfile) {
            throw new NotFoundException(errorBody('staffNotFound', 'User not found'));
        }

        // Sync fields that also live on the auth record
        const authUpdate: Record<string, any> = {};
        if (dto.firstName !== undefined) authUpdate.firstName = dto.firstName;
        if (dto.lastName !== undefined) authUpdate.lastName = dto.lastName;
        if (dto.patronymic !== undefined) authUpdate.patronymic = dto.patronymic;
        if (dto.email !== undefined) authUpdate.email = dto.email;
        if (dto.role !== undefined) authUpdate.role = dto.role;

        if (Object.keys(authUpdate).length > 0) {
            await this.authModel.findByIdAndUpdate(existingProfile.authId, { $set: authUpdate });
        }

        return updatedProfile as UserProfileDocument;
    }

    /**
     * Activate or deactivate a user, keeping the auth record in step so a
     * deactivated member can no longer log in.
     */
    async setActive(
        clinicId: string,
        userId: string,
        isActive: boolean,
        actingAuthId: string,
        cancelUpcomingAppointments = false,
    ): Promise<UserProfileDocument & { cancelledAppointments?: number }> {
        const profile = await this.userProfileModel
            .findOne({
                _id: new Types.ObjectId(userId),
                clinicId: new Types.ObjectId(clinicId),
            })
            .lean();

        if (!profile) {
            throw new NotFoundException(errorBody('staffNotFound', 'User not found'));
        }

        if (!isActive && profile.authId?.toString() === actingAuthId) {
            throw new BadRequestException(
                errorBody('cannotDeactivateSelf', 'You cannot deactivate your own account'),
            );
        }

        if (profile.isActive === isActive) {
            return profile as UserProfileDocument;
        }

        if (!isActive) {
            await this.assertNotLastAdmin(clinicId, profile, 'deactivate');
        }

        const [updated] = await Promise.all([
            this.userProfileModel
                .findByIdAndUpdate(profile._id, { $set: { isActive } }, { new: true })
                .lean(),
            this.authModel.findByIdAndUpdate(profile.authId, { $set: { isActive } }),
            // Signed-in devices go too, so reactivating later doesn't revive old sessions.
            !isActive && profile.authId && this.sessions.revokeAllForUser(profile.authId),
        ]);

        // Appointments reference the dentist's auth id.
        const cancelledAppointments =
            !isActive && cancelUpcomingAppointments && profile.authId
                ? await this.upcoming.cancel(clinicId, { dentistId: profile.authId }, 'Dentist deactivated', actingAuthId)
                : undefined;

        return { ...(updated as UserProfileDocument), cancelledAppointments } as UserProfileDocument & {
            cancelledAppointments?: number;
        };
    }

    /** Booked appointments still ahead for this member (as dentist), for the deactivate dialog. */
    async countUpcomingAppointments(clinicId: string, userId: string): Promise<{ count: number }> {
        const profile = await this.userProfileModel
            .findOne({ _id: new Types.ObjectId(userId), clinicId: new Types.ObjectId(clinicId) })
            .select('authId')
            .lean();
        if (!profile) throw new NotFoundException(errorBody('staffNotFound', 'User not found'));
        return { count: profile.authId ? await this.upcoming.count(clinicId, { dentistId: profile.authId }) : 0 };
    }

    /**
     * An admin sets a new password for a staff member who forgot theirs. All
     * of that member's devices are signed out. Your own password goes through
     * change-password, which asks for the current one.
     */
    async resetPassword(
        clinicId: string,
        userId: string,
        actingAuthId: string,
        dto: ResetPasswordDto,
    ): Promise<{ message: string }> {
        const profile = await this.userProfileModel
            .findOne({ _id: new Types.ObjectId(userId), clinicId: new Types.ObjectId(clinicId) })
            .select('authId')
            .lean();

        if (!profile?.authId) {
            throw new NotFoundException(errorBody('staffNotFound', 'User not found'));
        }
        if (profile.authId.toString() === actingAuthId) {
            throw new BadRequestException(
                errorBody('useChangePassword', 'Use "Change password" for your own account'),
            );
        }

        await this.authModel.updateOne(
            { _id: profile.authId, clinicId: new Types.ObjectId(clinicId) },
            {
                $set: { password: await bcrypt.hash(dto.newPassword, PASSWORD_HASH_COST), failedLoginAttempts: 0 },
                // F22: an invite still out stops working; the member has a password now.
                $unset: { lockedUntil: 1, resetTokenHash: 1, resetTokenExpiresAt: 1 },
            },
        );
        await this.userProfileModel.updateOne({ _id: profile._id }, { $unset: { invitedAt: 1 } });
        await this.sessions.revokeAllForUser(profile.authId);
        await this.twoFactor.forgetTrustedDevices(profile.authId);

        return { message: 'Password reset' };
    }

    /** F9: sign a staff member out of every device (and forget their trusted devices). */
    async signOutEverywhere(clinicId: string, userId: string) {
        const authId = await this.authIdOf(clinicId, userId);
        await this.sessions.revokeAllForUser(authId);
        await this.twoFactor.forgetTrustedDevices(authId);
        return { signedOut: true };
    }

    /**
     * F9: a lost phone and lost backup codes. Two-factor is switched off for
     * them and they are signed out; where it is required for their role they
     * set it up again at their next sign-in. Not for your own account.
     */
    async resetTwoFactor(clinicId: string, userId: string, actingAuthId: string) {
        const authId = await this.authIdOf(clinicId, userId);
        if (authId.toString() === actingAuthId) {
            throw new BadRequestException(errorBody('useOwnTwoFactor', 'Change your own two-factor in your account settings'));
        }
        await this.twoFactor.clear(authId);
        await this.sessions.revokeAllForUser(authId);
        return { reset: true };
    }

    private async authIdOf(clinicId: string, userId: string): Promise<Types.ObjectId> {
        const profile = await this.userProfileModel
            .findOne({ _id: new Types.ObjectId(userId), clinicId: new Types.ObjectId(clinicId) })
            .select('authId')
            .lean();
        if (!profile?.authId) throw new NotFoundException(errorBody('staffNotFound', 'User not found'));
        return profile.authId;
    }

    /**
     * Replace a member's weekly availability. Days the user switched off are
     * simply absent from the array.
     */
    async updateAvailability(
        clinicId: string,
        userId: string,
        dto: UpdateAvailabilityDto,
    ): Promise<UserProfileDocument> {
        assertValidAvailability(dto.defaultAvailability);

        const updated = await this.userProfileModel
            .findOneAndUpdate(
                { _id: new Types.ObjectId(userId), clinicId: new Types.ObjectId(clinicId) },
                { $set: { 'schedule.defaultAvailability': dto.defaultAvailability } },
                { new: true, runValidators: true },
            )
            .lean();

        if (!updated) {
            throw new NotFoundException(errorBody('staffNotFound', 'User not found'));
        }

        return updated as UserProfileDocument;
    }

    /**
     * Soft-delete a user by setting isActive to false.
     * Also deactivates the corresponding auth record.
     */
    async deactivate(
        clinicId: string,
        userId: string,
        actingAuthId: string,
    ): Promise<{ message: string }> {
        const profile = await this.userProfileModel
            .findOne({
                _id: new Types.ObjectId(userId),
                clinicId: new Types.ObjectId(clinicId),
            })
            .lean();

        if (!profile) {
            throw new NotFoundException(errorBody('staffNotFound', 'User not found'));
        }

        if (!profile.isActive) {
            throw new BadRequestException(
                errorBody('staffAlreadyInactive', 'User is already deactivated'),
            );
        }

        await this.setActive(clinicId, userId, false, actingAuthId);

        return { message: 'User deactivated successfully' };
    }

    /**
     * Find all active dentists within a clinic.
     */
    async findDentists(clinicId: string): Promise<UserProfileDocument[]> {
        const dentists = await this.userProfileModel
            .find({
                clinicId: new Types.ObjectId(clinicId),
                role: Role.DENTIST,
                isActive: true,
            })
            .sort({ lastName: 1, firstName: 1 })
            .lean();

        return dentists as UserProfileDocument[];
    }

    /** Resolves the profile behind a login, so a member can act on their own record. */
    async findByAuthId(clinicId: string, authId: string): Promise<UserProfileDocument | null> {
        return this.userProfileModel
            .findOne({
                clinicId: new Types.ObjectId(clinicId),
                authId: new Types.ObjectId(authId),
            })
            .lean() as Promise<UserProfileDocument | null>;
    }

    /**
     * A clinic with no active administrator can no longer manage its own staff,
     * so the last one cannot demote or deactivate themselves out of the role.
     */
    private async assertNotLastAdmin(
        clinicId: string,
        profile: Pick<UserProfileDocument, '_id' | 'role'>,
        action: 'roleChange' | 'deactivate',
    ): Promise<void> {
        if (profile.role !== Role.CLINIC_ADMIN) return;

        const remainingAdmins = await this.userProfileModel.countDocuments({
            clinicId: new Types.ObjectId(clinicId),
            role: Role.CLINIC_ADMIN,
            isActive: true,
            _id: { $ne: profile._id },
        });

        if (remainingAdmins === 0) {
            throw new ForbiddenException(
                errorBody(
                    'lastClinicAdmin',
                    action === 'deactivate'
                        ? 'The clinic must keep at least one active administrator'
                        : 'The last clinic administrator cannot change their own role',
                ),
            );
        }
    }
}
